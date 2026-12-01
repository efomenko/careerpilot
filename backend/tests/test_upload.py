import asyncio
import io
import logging
import struct
import threading
import zipfile
import zlib

import pytest
from docx import Document
import httpx
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, EncodedStreamObject, NameObject, NumberObject

from backend.app import extraction
import backend.app.main as main_module
from backend.app.main import create_app
from backend.app.temp_storage import TemporaryStorage, TemporaryStorageError
from backend.app.upload import MAX_FILE_BYTES

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ENGLISH = (
    "I have worked as a software engineer for several years, building reliable "
    "applications and helping teams deliver useful products for their customers."
)
RUSSIAN = (
    "Я работаю инженером программного обеспечения и разрабатываю приложения "
    "для пользователей. Моя команда занимается улучшением качества продуктов."
)
FRENCH = (
    "Je travaille comme ingénieur logiciel depuis plusieurs années et je développe "
    "des applications pour les clients avec mon équipe de spécialistes."
)


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("CAREERPILOT_TEMP_DIR", str(tmp_path / "private"))
    return TestClient(create_app())


def pdf(text=ENGLISH, encrypted=False, image=False, nested=False, inline=False):
    document = PdfWriter()
    page = document.add_blank_page(width=600, height=800)
    resources = DictionaryObject()
    content_parts = []
    if text:
        font = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })
        resources[NameObject("/Font")] = DictionaryObject({NameObject("/F1"): font})
        content_parts.append(f"BT /F1 12 Tf 40 700 Td ({text}) Tj ET".encode("ascii"))
    if image:
        image_obj = DecodedStreamObject()
        image_obj.update({
            NameObject("/Type"): NameObject("/XObject"), NameObject("/Subtype"): NameObject("/Image"),
            NameObject("/Width"): NumberObject(1), NameObject("/Height"): NumberObject(1),
            NameObject("/ColorSpace"): NameObject("/DeviceGray"), NameObject("/BitsPerComponent"): NumberObject(8),
        })
        image_obj.set_data(b"\x00")
        resources[NameObject("/XObject")] = DictionaryObject({NameObject("/Im1"): document._add_object(image_obj)})
        content_parts.append(b"q 50 0 0 50 40 40 cm /Im1 Do Q")
        if nested:
            form = DecodedStreamObject()
            form.update({
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Form"),
                NameObject("/Resources"): resources,
            })
            form.set_data(b"/Im1 Do")
            resources = DictionaryObject({
                NameObject("/XObject"): DictionaryObject({NameObject("/Form1"): document._add_object(form)})
            })
    if inline:
        content_parts.append(b"q BI /W 1 /H 1 /CS /G /BPC 8 ID \x00 EI Q")
    if content_parts:
        stream = DecodedStreamObject()
        stream.set_data(b"\n".join(content_parts))
        page[NameObject("/Contents")] = document._add_object(stream)
    page[NameObject("/Resources")] = resources
    if encrypted:
        document.encrypt("secret")
    output = io.BytesIO()
    document.write(output)
    return output.getvalue()


def pdf_compression_bomb(size):
    document = PdfWriter()
    page = document.add_blank_page(width=600, height=800)
    stream = EncodedStreamObject()
    stream[NameObject("/Filter")] = NameObject("/FlateDecode")
    stream._data = zlib.compress(b" " * size)
    page[NameObject("/Contents")] = document._add_object(stream)
    output = io.BytesIO()
    document.write(output)
    return output.getvalue()


def pdf_with_scanned_page():
    writer = PdfWriter()
    text_page = writer.add_blank_page(width=600, height=800)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    text_page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
    })
    text_stream = DecodedStreamObject()
    text_stream.set_data(f"BT /F1 12 Tf 40 700 Td ({ENGLISH}) Tj ET".encode("ascii"))
    text_page[NameObject("/Contents")] = writer._add_object(text_stream)

    image_page = writer.add_blank_page(width=600, height=800)
    image = DecodedStreamObject()
    image.update({
        NameObject("/Type"): NameObject("/XObject"),
        NameObject("/Subtype"): NameObject("/Image"),
        NameObject("/Width"): NumberObject(1),
        NameObject("/Height"): NumberObject(1),
        NameObject("/ColorSpace"): NameObject("/DeviceGray"),
        NameObject("/BitsPerComponent"): NumberObject(8),
    })
    image.set_data(b"\x00")
    image_ref = writer._add_object(image)
    image_page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/XObject"): DictionaryObject({NameObject("/Im1"): image_ref})
    })
    image_stream = DecodedStreamObject()
    image_stream.set_data(b"q 50 0 0 50 40 40 cm /Im1 Do Q")
    image_page[NameObject("/Contents")] = writer._add_object(image_stream)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def docx(text=ENGLISH, table=False):
    document = Document()
    if text:
        document.add_paragraph(text)
    if table:
        document.add_table(rows=1, cols=1).cell(0, 0).text = "A second paragraph in a table."
        document.add_paragraph("A final paragraph follows the table.")
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def docx_expansion_bomb(size):
    source = io.BytesIO(docx())
    output = io.BytesIO()
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(
        output, "w", compression=zipfile.ZIP_DEFLATED
    ) as archive:
        for info in original.infolist():
            archive.writestr(info.filename, original.read(info.filename))
        archive.writestr("word/padding.bin", b"A" * size)
    data = bytearray(output.getvalue())
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        info = archive.getinfo("word/padding.bin")
        struct.pack_into("<I", data, info.header_offset + 22, 1)
        struct.pack_into("<I", data, info.header_offset + 14, info.CRC)
        central_offset = data.rfind(b"word/padding.bin") - 46
        assert data[central_offset : central_offset + 4] == b"PK\x01\x02"
        struct.pack_into("<I", data, central_offset + 24, 1)
    return bytes(data)


def upload(client, data, name="cv.pdf", media=PDF):
    return client.post("/api/imports", files={"file": (name, data, media)})


def assert_error(response, status, code):
    assert response.status_code == status, response.text
    assert response.json()["error"]["code"] == code


def assert_clean(tmp_path):
    directory = tmp_path / "private"
    assert not directory.exists() or list(directory.iterdir()) == []


def test_extract_pdf_and_cleanup(client, tmp_path, caplog):
    with caplog.at_level(logging.DEBUG):
        response = upload(client, pdf())
    assert response.status_code == 200
    assert response.json()["language"] == "en"
    assert "software engineer" in response.json()["text"]
    assert ENGLISH not in caplog.text
    assert "software engineer" not in caplog.text
    assert_clean(tmp_path)


@pytest.mark.parametrize("text,language", [(ENGLISH, "en"), (RUSSIAN, "ru")])
def test_docx_language_and_document_order(client, tmp_path, text, language):
    response = upload(client, docx(text, table=True), "cv.docx", DOCX)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["language"] == language
    assert result["text"].index(text) < result["text"].index("A second") < result["text"].index("A final")
    assert "\n\n" in result["text"]
    assert_clean(tmp_path)


def test_uncertain_and_unsupported_languages(client, tmp_path):
    uncertain = upload(client, docx("Hello"), "cv.docx", DOCX)
    assert uncertain.status_code == 200
    assert uncertain.json()["language"] == "und"
    unsupported = upload(client, docx(FRENCH), "cv.docx", DOCX)
    assert_error(unsupported, 422, "unsupported_language")
    assert_clean(tmp_path)


def test_low_detector_confidence_returns_und(client, monkeypatch, tmp_path):
    class Guess:
        lang = "fr"
        prob = 0.89

    class Detector:
        def append(self, text):
            pass

        def get_probabilities(self):
            return [Guess()]

    monkeypatch.setattr(extraction._factory, "create", lambda: Detector())
    response = upload(client, docx(FRENCH), "cv.docx", DOCX)
    assert response.status_code == 200
    assert response.json()["language"] == "und"
    assert_clean(tmp_path)


@pytest.mark.parametrize("data,name,media,status,code", [
    (b"data", "resume.txt", "text/plain", 415, "unsupported_format"),
    (b"data", "resume.pdf", DOCX, 415, "file_mismatch"),
    (b"data", "resume.pdf", PDF, 415, "file_mismatch"),
    (b"data", "resume.docx", DOCX, 415, "file_mismatch"),
    (b"%PDF-not really a document", "resume.pdf", PDF, 422, "malformed_document"),
    (b"PK\x03\x04invalid", "resume.docx", DOCX, 422, "malformed_document"),
])
def test_invalid_files(client, tmp_path, data, name, media, status, code):
    assert_error(upload(client, data, name, media), status, code)
    assert_clean(tmp_path)


def test_invalid_ooxml_package(client, tmp_path):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("not-a-word-document.txt", "synthetic")
    assert_error(upload(client, buffer.getvalue(), "cv.docx", DOCX), 422, "malformed_document")
    assert_clean(tmp_path)


def test_protected_empty_and_scanned_documents(client, tmp_path):
    assert_error(upload(client, pdf(encrypted=True)), 422, "password_protected")
    assert_error(upload(client, b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"encrypted", "cv.docx", DOCX), 422, "password_protected")
    assert_error(upload(client, pdf(text="")), 422, "empty_document")
    assert_error(upload(client, pdf(text="", image=True)), 422, "scanned_pdf")
    assert_error(upload(client, pdf(text="", image=True, nested=True)), 422, "scanned_pdf")
    assert_error(upload(client, pdf(text="", inline=True)), 422, "scanned_pdf")
    assert_error(upload(client, docx(""), "cv.docx", DOCX), 422, "empty_document")
    assert_error(upload(client, docx("1234 --"), "cv.docx", DOCX), 422, "empty_document")
    assert_clean(tmp_path)


def test_pdf_with_selectable_text_and_images_is_allowed(client, tmp_path):
    response = upload(client, pdf(text=ENGLISH, image=True))
    assert response.status_code == 200
    assert response.json()["language"] == "en"
    assert "software engineer" in response.json()["text"]
    assert_clean(tmp_path)


def test_pdf_with_selectable_text_and_image_only_page_omits_image_text(client, tmp_path):
    response = upload(client, pdf_with_scanned_page())
    assert response.status_code == 200
    assert response.json()["text"].strip() == ENGLISH
    assert set(response.json()) == {"text", "language"}
    assert_clean(tmp_path)


def test_cancelled_request_waits_for_worker_cleanup(client, monkeypatch, tmp_path):
    entered = threading.Event()
    release = threading.Event()

    def blocked_extract(data, kind):
        entered.set()
        if not release.wait(timeout=10):
            raise TimeoutError("test extraction timed out")
        return {"text": ENGLISH, "language": "en"}

    monkeypatch.setattr(main_module, "extract", blocked_extract)

    async def run():
        transport = httpx.ASGITransport(app=client.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as async_client:
            request = asyncio.create_task(
                async_client.post(
                    "/api/imports",
                    files={"file": ("cv.pdf", pdf(), PDF)},
                )
            )
            assert await asyncio.to_thread(entered.wait, 5)
            request.cancel()
            await asyncio.sleep(0.05)
            assert not request.done()
            temporary_files = list((tmp_path / "private").iterdir())
            assert len(temporary_files) == 1
            release.set()
            with pytest.raises(asyncio.CancelledError):
                await request

    try:
        asyncio.run(run())
    finally:
        release.set()
    assert_clean(tmp_path)


def test_pdf_expanded_stream_limit(client, monkeypatch, tmp_path):
    monkeypatch.setattr(extraction, "PDF_MAX_STREAM_BYTES", 128 * 1024)
    response = upload(client, pdf_compression_bomb(256 * 1024))
    assert_error(response, 422, "document_too_complex")
    assert_clean(tmp_path)


def test_pdf_aggregate_decoded_stream_limit(client, monkeypatch, tmp_path):
    monkeypatch.setattr(extraction, "PDF_MAX_EXPANDED_BYTES", 128 * 1024)
    monkeypatch.setattr(extraction, "PDF_MAX_STREAM_BYTES", 96 * 1024)
    writer = PdfWriter()
    for _ in range(2):
        page = writer.add_blank_page(width=600, height=800)
        font = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
        })
        stream = EncodedStreamObject()
        stream[NameObject("/Filter")] = NameObject("/FlateDecode")
        stream._data = zlib.compress(
            b" " * (80 * 1024) + b"BT /F1 12 Tf 40 700 Td (Synthetic) Tj ET"
        )
        page[NameObject("/Contents")] = writer._add_object(stream)
    output = io.BytesIO()
    writer.write(output)
    response = upload(client, output.getvalue())
    assert_error(response, 422, "document_too_complex")
    assert_clean(tmp_path)


def test_docx_expansion_limit_uses_actual_decompressed_bytes(client, monkeypatch, tmp_path):
    monkeypatch.setattr(extraction, "DOCX_MAX_EXPANDED_BYTES", 128 * 1024)
    response = upload(client, docx_expansion_bomb(256 * 1024), "cv.docx", DOCX)
    assert_error(response, 422, "document_too_complex")
    assert_clean(tmp_path)


def test_corrupt_deflate_stream_has_stable_error_and_cleans_up(client, tmp_path):
    valid = bytearray(docx_expansion_bomb(32))
    with zipfile.ZipFile(io.BytesIO(valid)) as archive:
        info = archive.getinfo("word/padding.bin")
        offset = info.header_offset + 30 + len(info.filename.encode()) + len(info.extra)
        valid[offset] ^= 0xFF
    response = upload(client, bytes(valid), "cv.docx", DOCX)
    assert_error(response, 422, "malformed_document")
    assert_clean(tmp_path)


def test_size_boundary_uses_actual_file_bytes(client, tmp_path):
    original = docx()
    empty = io.BytesIO(original)
    with zipfile.ZipFile(empty, "a") as archive:
        archive.writestr("padding.bin", b"")
    padding = MAX_FILE_BYTES - len(empty.getvalue())
    padded = io.BytesIO(original)
    with zipfile.ZipFile(padded, "a") as archive:
        archive.writestr("padding.bin", b"\0" * padding)
    exact = padded.getvalue()
    assert len(exact) == MAX_FILE_BYTES
    response = upload(client, exact, "cv.docx", DOCX)
    assert response.status_code == 200, response.text
    assert_error(upload(client, exact + b"\0", "cv.docx", DOCX), 413, "file_too_large")
    assert_clean(tmp_path)


@pytest.mark.parametrize("length", [None, "1"])
def test_missing_or_misleading_content_length(client, tmp_path, length):
    boundary = "synthetic-boundary"
    body = (
        b"--synthetic-boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"cv.pdf\"\r\n"
        b"Content-Type: application/pdf\r\n\r\n" + b"x" * (MAX_FILE_BYTES + 1)
        + b"\r\n--synthetic-boundary--\r\n"
    )
    request = client.build_request("POST", "/api/imports", content=body,
                                   headers={"content-type": f"multipart/form-data; boundary={boundary}"})
    if length is None:
        del request.headers["content-length"]
    else:
        request.headers["content-length"] = length
    assert_error(client.send(request), 413, "file_too_large")
    assert_clean(tmp_path)


def test_multiple_and_incomplete_requests_rejected(client, tmp_path):
    response = client.post("/api/imports", files=[
        ("file", ("one.pdf", pdf(), PDF)), ("file", ("two.pdf", pdf(), PDF))
    ])
    assert_error(response, 400, "invalid_request")
    response = client.post("/api/imports", content=b"--abc\r\n", headers={"content-type": "multipart/form-data; boundary=abc"})
    assert_error(response, 400, "invalid_request")
    assert_clean(tmp_path)


def test_malformed_pdf_does_not_log_document_contents(client, tmp_path, caplog):
    content = b"%PDF-1.7\nprivate fictional name and confidential extracted content\n%%EOF"
    with caplog.at_level(logging.DEBUG):
        response = upload(client, content, "fictional-person.pdf")
    assert_error(response, 422, "malformed_document")
    assert "private fictional name" not in caplog.text
    assert "confidential extracted content" not in caplog.text
    assert "fictional-person" not in caplog.text
    assert_clean(tmp_path)


def test_parser_failure_is_sanitized_and_cleans_up(client, tmp_path, monkeypatch, caplog):
    def fail(*args):
        raise RuntimeError("sensitive path and fictional document contents")

    monkeypatch.setattr(extraction, "extract_pdf", fail)
    with caplog.at_level(logging.DEBUG):
        response = upload(client, pdf(), "personal-name.pdf")
    assert response.status_code == 500
    assert "sensitive" not in response.text
    assert "personal-name" not in caplog.text
    assert "fictional document" not in caplog.text
    assert_clean(tmp_path)


@pytest.mark.parametrize("data,expected", [(pdf(), 200), (b"%PDF-not really a document", 422)])
def test_generated_temporary_file_is_used_and_deleted(client, tmp_path, monkeypatch, data, expected):
    seen = []
    original_save = TemporaryStorage.save
    original_delete = TemporaryStorage.delete

    def save(storage, contents):
        name = original_save(storage, contents)
        seen.append((name, (tmp_path / "private" / name).read_bytes()))
        return name

    def delete(storage, name):
        assert name == seen[0][0]
        original_delete(storage, name)

    monkeypatch.setattr(TemporaryStorage, "save", save)
    monkeypatch.setattr(TemporaryStorage, "delete", delete)
    response = upload(client, data, "../../private-name.pdf")
    assert response.status_code == expected
    assert len(seen) == 1
    assert len(seen[0][0]) == 68 and "private-name" not in seen[0][0]
    assert seen[0][1] == data
    assert_clean(tmp_path)


def test_cleanup_failure_does_not_report_success(client, monkeypatch, tmp_path):
    def fail(self, name):
        raise TemporaryStorageError("sensitive path")

    monkeypatch.setattr(TemporaryStorage, "delete", fail)
    response = upload(client, pdf())
    assert response.status_code == 500
    assert "sensitive" not in response.text
    files = list((tmp_path / "private").iterdir())
    assert len(files) == 1
    files[0].unlink()
