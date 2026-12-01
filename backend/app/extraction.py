import io
import logging
import struct
import zlib
import zipfile
from contextvars import ContextVar
from dataclasses import dataclass

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from docx.table import Table
from docx.text.paragraph import Paragraph
from langdetect import DetectorFactory, LangDetectException
from langdetect.detector_factory import PROFILES_DIRECTORY
from lxml.etree import XMLSyntaxError
import pypdf.filters
from pypdf import Configuration, PdfReader, apply_configuration
from pypdf.errors import LimitReachedError, PdfReadError, PdfStreamError


class ImportErrorResponse(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message
        super().__init__(message)


def fail(status: int, code: str, message: str):
    raise ImportErrorResponse(status, code, message)


DOCX_MAX_EXPANDED_BYTES = 50 * 1024 * 1024
PDF_MAX_EXPANDED_BYTES = 32 * 1024 * 1024
PDF_MAX_STREAM_BYTES = 4 * 1024 * 1024
_LOCAL_FILE_HEADER = struct.Struct("<4s5H3I2H")
_ZIP_STORED = 0
_ZIP_DEFLATED = 8


class DocumentTooComplex(Exception):
    pass


@dataclass
class _PdfExpansionBudget:
    remaining: int

    def consume(self, size: int) -> None:
        self.remaining -= size
        if self.remaining < 0:
            raise DocumentTooComplex


_pdf_expansion_budget: ContextVar[_PdfExpansionBudget | None] = ContextVar(
    "careerpilot_pdf_expansion_budget", default=None
)
_decode_stream_data = pypdf.filters.decode_stream_data


def _decode_stream_data_with_budget(stream):
    decoded = _decode_stream_data(stream)
    budget = _pdf_expansion_budget.get()
    if budget is not None:
        budget.consume(len(decoded))
    return decoded


pypdf.filters.decode_stream_data = _decode_stream_data_with_budget


logging.getLogger("pypdf").setLevel(logging.CRITICAL + 1)
_factory = DetectorFactory()
_factory.load_profile(PROFILES_DIRECTORY)
_factory.seed = 0


def detect_language(text: str) -> str:
    letters = sum(char.isalpha() for char in text)
    if not letters:
        fail(422, "empty_document", "The document contains no linguistic text.")
    if letters < 50:
        return "und"
    try:
        detector = _factory.create()
        detector.append(text)
        detected = detector.get_probabilities()
    except LangDetectException:
        return "und"
    if not detected or detected[0].prob < 0.90:
        return "und"
    if detected[0].lang not in ("en", "ru"):
        fail(422, "unsupported_language", "The document language is not supported.")
    return detected[0].lang


def _has_image_resources(resources, visited: set[int]) -> bool:
    if resources is None:
        return False
    resources = resources.get_object()
    objects = resources.get("/XObject")
    if objects is None:
        return False
    for reference in objects.get_object().values():
        obj = reference.get_object()
        identity = id(obj)
        if identity in visited:
            continue
        visited.add(identity)
        if len(visited) > 2048:
            fail(422, "malformed_document", "The document is too complex to process.")
        if obj.get("/Subtype") == "/Image":
            return True
        if obj.get("/Subtype") == "/Form" and _has_image_resources(obj.get("/Resources"), visited):
            return True
    return False


def extract_pdf(data: bytes) -> str:
    if not data.startswith(b"%PDF-"):
        fail(415, "file_mismatch", "The file content does not match the declared format.")
    budget_token = _pdf_expansion_budget.set(_PdfExpansionBudget(PDF_MAX_EXPANDED_BYTES))
    configuration = Configuration(
        maximum_declared_stream_length=10 * 1024 * 1024,
        array_based_stream_maximum_output_length=PDF_MAX_STREAM_BYTES,
        array_maximum_element_count=10_000,
        dictionary_maximum_element_count=10_000,
        jbig2_maximum_output_length=PDF_MAX_STREAM_BYTES,
        lzw_maximum_output_length=PDF_MAX_STREAM_BYTES,
        run_length_maximum_output_length=PDF_MAX_STREAM_BYTES,
        zlib_maximum_output_length=PDF_MAX_STREAM_BYTES,
        zlib_maximum_recovery_input_length=2 * 1024 * 1024,
        image_maximum_buffer_size=PDF_MAX_STREAM_BYTES,
        stream_filters_maximum_length=8,
        stream_decoding_work_maximum_length=8 * 1024 * 1024,
        stream_parsing_work_maximum_count=500_000,
        page_tree_maximum_entries=200,
        page_tree_maximum_depth=50,
    )
    try:
        with apply_configuration(configuration):
            document = PdfReader(
                io.BytesIO(data),
                strict=True,
                root_object_recovery_limit=10_000,
                xref_stream_maximum_entries=100_000,
            )
            if document.is_encrypted:
                fail(422, "password_protected", "Password-protected documents are not supported.")
            if len(document.pages) > 200:
                raise DocumentTooComplex
            pages = [page.extract_text().strip() for page in document.pages]
            text = "\n\n".join(page for page in pages if page)
            if not text:
                for page in document.pages:
                    content = page.get_contents()
                    inline_image = content is not None and any(
                        operator == b"INLINE IMAGE" for _, operator in content.operations
                    )
                    if inline_image or _has_image_resources(page.get("/Resources"), set()):
                        fail(422, "scanned_pdf", "The PDF has no extractable text; OCR is not supported.")
    except (DocumentTooComplex, LimitReachedError):
        fail(422, "document_too_complex", "The document exceeds safe processing limits.")
    except (PdfReadError, PdfStreamError, RuntimeError, ValueError, KeyError, TypeError, IndexError):
        fail(422, "malformed_document", "The document is malformed.")
    finally:
        _pdf_expansion_budget.reset(budget_token)
    return text


def _docx_text(container) -> list[str]:
    result = []
    for item in container.iter_inner_content():
        if isinstance(item, Paragraph):
            if item.text.strip():
                result.append(item.text.strip())
        elif isinstance(item, Table):
            for row in item.rows:
                for cell in row.cells:
                    result.extend(_docx_text(cell))
    return result


def _bounded_entry_data(archive: zipfile.ZipFile, info: zipfile.ZipInfo, remaining: int) -> None:
    stream = archive.fp
    if stream is None:
        raise zipfile.BadZipFile("Missing archive stream")
    stream.seek(info.header_offset)
    header = stream.read(_LOCAL_FILE_HEADER.size)
    if len(header) != _LOCAL_FILE_HEADER.size:
        raise zipfile.BadZipFile("Truncated local header")
    (
        signature,
        _version,
        flags,
        compression,
        _time,
        _date,
        _crc,
        _compressed_size,
        _file_size,
        filename_length,
        extra_length,
    ) = _LOCAL_FILE_HEADER.unpack(header)
    if signature != b"PK\x03\x04" or flags != info.flag_bits or compression != info.compress_type:
        raise zipfile.BadZipFile("Inconsistent local header")
    if flags & 0x08:
        if (
            _crc not in (0, info.CRC)
            or _compressed_size not in (0, info.compress_size)
            or _file_size not in (0, info.file_size)
        ):
            raise zipfile.BadZipFile("Inconsistent local entry sizes")
    elif (_crc, _compressed_size, _file_size) != (info.CRC, info.compress_size, info.file_size):
        raise zipfile.BadZipFile("Inconsistent local entry sizes")
    filename = stream.read(filename_length)
    stream.seek(extra_length, io.SEEK_CUR)
    if stream.tell() + info.compress_size > archive.start_dir:
        raise zipfile.BadZipFile("Entry overlaps central directory")
    encoding = "utf-8" if flags & 0x800 else "cp437"
    if filename.decode(encoding) != info.orig_filename:
        raise zipfile.BadZipFile("Inconsistent archive entry name")
    if info.compress_type not in (_ZIP_STORED, _ZIP_DEFLATED):
        raise zipfile.BadZipFile("Unsupported compression method")
    if info.file_size > remaining:
        raise DocumentTooComplex
    compressed_left = info.compress_size
    crc = 0
    expanded = 0

    if info.compress_type == _ZIP_STORED:
        while compressed_left:
            chunk = stream.read(min(compressed_left, 64 * 1024))
            if not chunk:
                raise zipfile.BadZipFile("Truncated stored entry")
            compressed_left -= len(chunk)
            expanded += len(chunk)
            if expanded > remaining:
                raise DocumentTooComplex
            crc = zlib.crc32(chunk, crc)
    else:
        decompressor = zlib.decompressobj(-15)
        while compressed_left:
            chunk = stream.read(min(compressed_left, 64 * 1024))
            if not chunk:
                raise zipfile.BadZipFile("Truncated compressed entry")
            compressed_left -= len(chunk)
            pending = chunk
            while pending:
                output = decompressor.decompress(pending, remaining - expanded + 1)
                pending = decompressor.unconsumed_tail
                expanded += len(output)
                if expanded > remaining:
                    raise DocumentTooComplex
                crc = zlib.crc32(output, crc)
                if not pending and not decompressor.eof:
                    break
                if pending and not output:
                    raise zipfile.BadZipFile("Invalid compressed entry")
                if decompressor.unused_data:
                    raise zipfile.BadZipFile("Trailing compressed entry data")
        while not decompressor.eof:
            output = decompressor.decompress(b"", remaining - expanded + 1)
            if not output:
                raise zipfile.BadZipFile("Incomplete compressed entry")
            expanded += len(output)
            if expanded > remaining:
                raise DocumentTooComplex
            crc = zlib.crc32(output, crc)
    if expanded != info.file_size or crc != info.CRC:
        raise zipfile.BadZipFile("Archive entry size or checksum mismatch")


def extract_docx(data: bytes) -> str:
    if data.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        fail(422, "password_protected", "Encrypted or legacy Office documents are not supported.")
    if not data.startswith(b"PK\x03\x04"):
        fail(415, "file_mismatch", "The file content does not match the declared format.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            names = [entry.filename for entry in entries]
            if len(names) != len(set(names)) or len(names) > 2048:
                fail(422, "malformed_document", "The document is malformed.")
            if any(entry.flag_bits & 1 for entry in entries):
                fail(422, "password_protected", "Password-protected documents are not supported.")
            if sum(entry.file_size for entry in entries) > DOCX_MAX_EXPANDED_BYTES:
                raise DocumentTooComplex
            if not {"[Content_Types].xml", "_rels/.rels", "word/document.xml"}.issubset(names):
                fail(422, "malformed_document", "The document is malformed.")
            remaining = DOCX_MAX_EXPANDED_BYTES
            for entry in entries:
                _bounded_entry_data(archive, entry, remaining)
                remaining -= entry.file_size
        document = Document(io.BytesIO(data))
        return "\n\n".join(_docx_text(document))
    except DocumentTooComplex:
        fail(422, "document_too_complex", "The document exceeds safe processing limits.")
    except (
        zipfile.BadZipFile,
        zlib.error,
        KeyError,
        ValueError,
        RuntimeError,
        OSError,
        PackageNotFoundError,
        XMLSyntaxError,
    ):
        fail(422, "malformed_document", "The document is malformed.")


def extract(data: bytes, kind: str) -> dict[str, str]:
    text = extract_pdf(data) if kind == "pdf" else extract_docx(data)
    if not text.strip():
        fail(422, "empty_document", "The document contains no extractable text.")
    return {"text": text, "language": detect_language(text)}
