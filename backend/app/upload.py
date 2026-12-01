import logging

from fastapi import Request
from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header

from .extraction import fail

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_OVERHEAD = 64 * 1024


async def receive_upload(request: Request) -> tuple[bytes, str]:
    media_type, options = parse_options_header(request.headers.get("content-type"))
    boundary = options.get(b"boundary")
    if media_type.lower() != b"multipart/form-data" or not boundary or len(boundary) > 200:
        fail(400, "invalid_request", "Expected one multipart file upload.")
    data = bytearray()
    header_name = bytearray()
    header_value = bytearray()
    headers = {}
    parts = 0
    done = False
    kind = None

    def begin():
        nonlocal parts
        parts += 1
        if parts != 1:
            fail(400, "invalid_request", "Expected one multipart file upload.")

    def field(chunk, start, end):
        header_name.extend(chunk[start:end])

    def value(chunk, start, end):
        header_value.extend(chunk[start:end])

    def header_end():
        key = bytes(header_name).lower()
        if key in headers:
            fail(400, "invalid_request", "Invalid multipart headers.")
        headers[key] = bytes(header_value)
        header_name.clear()
        header_value.clear()

    def headers_finished():
        nonlocal kind
        disposition, params = parse_options_header(headers.get(b"content-disposition"))
        filename = params.get(b"filename", b"").lower()
        media = headers.get(b"content-type", b"").lower()
        if disposition.lower() != b"form-data" or params.get(b"name") != b"file" or not filename:
            fail(400, "invalid_request", "Expected one multipart file upload.")
        formats = {
            b".pdf": (b"application/pdf", "pdf"),
            b".docx": (b"application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
        }
        selected = next((v for ext, v in formats.items() if filename.endswith(ext)), None)
        if selected is None:
            fail(415, "unsupported_format", "Only PDF and DOCX files are supported.")
        if media != selected[0]:
            fail(415, "file_mismatch", "The file type does not match its extension.")
        kind = selected[1]

    def body(chunk, start, end):
        if len(data) + end - start > MAX_FILE_BYTES:
            fail(413, "file_too_large", "The file exceeds the 10 MiB limit.")
        data.extend(chunk[start:end])

    def finish():
        nonlocal done
        done = True

    parser = MultipartParser(boundary, {
        "on_part_begin": begin,
        "on_header_field": field,
        "on_header_value": value,
        "on_header_end": header_end,
        "on_headers_finished": headers_finished,
        "on_part_data": body,
        "on_end": finish,
    })
    parser.logger = logging.Logger("private-multipart")
    parser.logger.addHandler(logging.NullHandler())
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > MAX_FILE_BYTES + MAX_OVERHEAD:
                fail(413, "file_too_large", "The file or multipart envelope is too large.")
            parser.write(chunk)
        parser.finalize()
    except MultipartParseError:
        fail(400, "invalid_request", "Invalid multipart upload.")
    if not done or parts != 1 or kind is None:
        fail(400, "invalid_request", "Expected one complete multipart file upload.")
    return bytes(data), kind
