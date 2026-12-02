import assert from "node:assert/strict";
import test from "node:test";
import { createCvImportController, validateCvFile } from "../src/js/cv-import.js";

const pdf = { name: "synthetic.pdf", type: "application/pdf", size: 1024 };
const docx = {
  name: "synthetic.DOCX",
  type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  size: 10 * 1024 * 1024
};

class Element extends EventTarget {
  constructor(id) {
    super();
    this.id = id;
    this.attributes = new Map();
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.files = [];
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); if (name === "value") this.value = ""; }
}

class Request extends EventTarget {
  constructor() {
    super();
    this.upload = new EventTarget();
    this.status = 0;
    this.responseText = "";
    this.aborted = false;
  }
  open(method, url) { this.method = method; this.url = url; }
  send(body) { this.body = body; }
  abort() { this.aborted = true; this.dispatchEvent(new Event("abort")); }
  respond(status, response) {
    this.status = status;
    this.responseText = typeof response === "string" ? response : JSON.stringify(response);
    this.dispatchEvent(new Event("load"));
  }
}

function fixture() {
  const names = ["form", "file", "error", "submit", "reset", "status", "progress", "preview", "language", "text"];
  const elements = Object.fromEntries(names.map((name) => [name, new Element(`cv-import-${name}`)]));
  const requests = [];
  const document = { querySelector: (selector) => elements[selector.slice("#cv-import-".length)] };
  const controller = createCvImportController({
    document,
    createRequest: () => { const request = new Request(); requests.push(request); return request; },
    createFormData: () => ({ entries: [], append(name, value) { this.entries.push([name, value]); } })
  });
  function choose(file) {
    elements.file.files = file ? [file] : [];
    elements.file.dispatchEvent(new Event("change"));
  }
  function submit() {
    const event = new Event("submit", { cancelable: true });
    elements.form.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  }
  return { elements, requests, controller, choose, submit };
}

test("validates file extension, MIME and exact 10 MiB boundary", () => {
  assert.equal(validateCvFile(pdf), "");
  assert.equal(validateCvFile(docx), "");
  assert.match(validateCvFile(null), /Choose one/);
  assert.match(validateCvFile({ ...pdf, name: "cv.txt" }), /PDF or DOCX/);
  assert.match(validateCvFile({ ...pdf, type: "" }), /type/);
  assert.match(validateCvFile({ ...pdf, type: docx.type }), /type/);
  assert.match(validateCvFile({ ...pdf, size: 10 * 1024 * 1024 + 1 }), /10 MiB/);
});

test("uploads exactly one multipart file and reports transfer progress then extraction", () => {
  const f = fixture();
  f.choose(pdf);
  f.submit();
  f.submit();
  assert.equal(f.requests.length, 1);
  const request = f.requests[0];
  assert.equal(request.method, "POST");
  assert.equal(request.url, "http://127.0.0.1:8001/api/imports");
  assert.deepEqual(request.body.entries, [["file", pdf]]);
  assert.equal(f.elements.status.textContent, "Uploading file...");
  assert.equal(f.elements.progress.hidden, false);
  const update = new Event("progress");
  Object.assign(update, { lengthComputable: true, loaded: 25, total: 100 });
  request.upload.dispatchEvent(update);
  assert.equal(f.elements.progress.value, 25);
  const unknown = new Event("progress");
  Object.assign(unknown, { lengthComputable: false, loaded: 1, total: 0 });
  request.upload.dispatchEvent(unknown);
  assert.equal(f.elements.progress.value, "");
  request.upload.dispatchEvent(new Event("load"));
  assert.equal(f.elements.status.textContent, "Extracting text...");
  assert.equal(f.elements.progress.hidden, true);
});

test("renders validated text literally and resets memory on reset or leaving", () => {
  const f = fixture();
  f.choose(pdf);
  f.submit();
  const content = "<img src=x onerror=alert(1)> synthetic CV";
  f.requests[0].respond(200, { text: content, language: "und" });
  assert.equal(f.elements.text.textContent, content);
  assert.equal(f.elements.language.textContent, "und");
  assert.equal(f.elements.preview.hidden, false);
  assert.equal(f.elements.status.textContent, "Text extraction complete.");
  f.controller.reset();
  assert.equal(f.elements.text.textContent, "");
  assert.equal(f.elements.language.textContent, "");
  assert.equal(f.elements.file.value, "");
  assert.equal(f.elements.preview.hidden, true);

  f.choose(pdf);
  f.submit();
  const active = f.requests[1];
  f.controller.reset();
  assert.equal(active.aborted, true);
  active.respond(200, { text: content, language: "en" });
  assert.equal(f.elements.text.textContent, "");
  assert.equal(f.elements.preview.hidden, true);
});

test("maps documented errors without reflecting response content and retries only on submit", () => {
  const cases = [
    ["invalid_request", "request"], ["file_too_large", "10 MiB"],
    ["unsupported_format", "PDF or DOCX"], ["file_mismatch", "type"],
    ["malformed_document", "could not be read"], ["password_protected", "Password-protected"],
    ["empty_document", "no extractable text"], ["scanned_pdf", "OCR"],
    ["unsupported_language", "English and Russian"], ["document_too_complex", "processing limits"],
    ["unknown", "Extraction failed"]
  ];
  for (const [code, message] of cases) {
    const f = fixture();
    f.choose(pdf);
    f.submit();
    f.requests[0].respond(422, { error: { code, message: "private synthetic text" } });
    assert.match(f.elements.error.textContent, new RegExp(message));
    assert.doesNotMatch(f.elements.error.textContent, /private synthetic text/);
    assert.equal(f.elements.file.getAttribute("aria-invalid"), "true");
    assert.equal(f.requests.length, 1);
    f.submit();
    assert.equal(f.requests.length, 2);
  }
});

test("handles malformed responses and network errors without logging or persisting contents", () => {
  const f = fixture();
  const writes = [];
  const logs = [];
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const methods = ["log", "info", "warn", "error", "debug"];
  const originalMethods = Object.fromEntries(methods.map((method) => [method, console[method]]));
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true, value: { setItem: (...args) => writes.push(args) }
  });
  for (const method of methods) console[method] = (...args) => logs.push(args);
  try {
    f.choose(pdf);
    f.submit();
    f.requests[0].respond(200, "private synthetic text");
    assert.match(f.elements.error.textContent, /invalid response/);
    f.submit();
    f.requests[1].respond(200, { text: "<private>", language: "unexpected" });
    assert.match(f.elements.error.textContent, /invalid response/);
    f.submit();
    f.requests[2].dispatchEvent(new Event("error"));
    assert.match(f.elements.error.textContent, /local backend/);
    f.submit();
    f.requests[3].respond(200, { text: "<private>", language: "ru" });
    assert.equal(f.elements.text.textContent, "<private>");
    f.submit();
    f.requests[4].respond(400, { error: { code: { toString: null, valueOf: null } } });
    assert.match(f.elements.error.textContent, /Extraction failed/);
    assert.deepEqual(writes, []);
    assert.deepEqual(logs, []);
  } finally {
    for (const method of methods) console[method] = originalMethods[method];
    if (storageDescriptor) Object.defineProperty(globalThis, "localStorage", storageDescriptor);
    else delete globalThis.localStorage;
  }
});

test("invalid files do not start a request", () => {
  const f = fixture();
  f.choose({ ...pdf, size: 10 * 1024 * 1024 + 1 });
  f.submit();
  assert.equal(f.requests.length, 0);
  assert.match(f.elements.error.textContent, /10 MiB/);
});
