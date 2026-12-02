import { clearFieldError, showFieldError } from "./feedback.js";

const endpoint = "http://127.0.0.1:8001/api/imports";
const maxBytes = 10 * 1024 * 1024;
const mediaTypes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
};
const errors = {
  invalid_request: "The upload request was invalid. Select a file and try again.",
  file_too_large: "The file exceeds 10 MiB. Choose a smaller file.",
  unsupported_format: "Choose a PDF or DOCX file.",
  file_mismatch: "The file type does not match its format. Choose a valid PDF or DOCX.",
  malformed_document: "The document could not be read. Choose a valid PDF or DOCX.",
  password_protected: "Password-protected documents are not supported. Choose an unlocked file.",
  empty_document: "The document contains no extractable text. Choose another file.",
  scanned_pdf: "This PDF has no selectable text. OCR is not supported; choose another file.",
  unsupported_language: "Only English and Russian are supported. Choose another document.",
  document_too_complex: "The document exceeds processing limits. Choose a simpler file."
};

export function validateCvFile(file) {
  if (!file) return "Choose one PDF or DOCX file.";
  if (typeof file.name !== "string" || typeof file.type !== "string"
    || !Number.isFinite(file.size) || file.size < 0) return "Choose a valid file.";
  const extension = file.name.toLowerCase().match(/\.(pdf|docx)$/)?.[1];
  if (!extension) return errors.unsupported_format;
  if (file.type.toLowerCase() !== mediaTypes[extension]) return errors.file_mismatch;
  if (file.size > maxBytes) return errors.file_too_large;
  return "";
}

export function createCvImportController({
  document,
  createRequest = () => new XMLHttpRequest(),
  createFormData = () => new FormData()
}) {
  const form = document.querySelector("#cv-import-form");
  const fileInput = document.querySelector("#cv-import-file");
  const error = document.querySelector("#cv-import-error");
  const submit = document.querySelector("#cv-import-submit");
  const resetButton = document.querySelector("#cv-import-reset");
  const status = document.querySelector("#cv-import-status");
  const progress = document.querySelector("#cv-import-progress");
  const preview = document.querySelector("#cv-import-preview");
  const language = document.querySelector("#cv-import-language");
  const text = document.querySelector("#cv-import-text");
  let request = null;
  let selectedFile = null;

  function clearPreview() {
    text.textContent = "";
    language.textContent = "";
    preview.hidden = true;
  }

  function setIdle() {
    fileInput.disabled = false;
    submit.disabled = false;
    progress.hidden = true;
    progress.removeAttribute("value");
  }

  function reset() {
    const active = request;
    request = null;
    selectedFile = null;
    if (active) active.abort();
    fileInput.value = "";
    clearFieldError(fileInput, error);
    clearPreview();
    status.textContent = "";
    setIdle();
  }

  function showError(message) {
    clearPreview();
    setIdle();
    status.textContent = "";
    showFieldError(fileInput, error, message);
  }

  function start(event) {
    event.preventDefault();
    if (request) return;
    selectedFile = fileInput.files?.[0] ?? null;
    const problem = validateCvFile(selectedFile);
    if (problem) {
      showError(problem);
      return;
    }
    clearFieldError(fileInput, error);
    clearPreview();
    fileInput.disabled = true;
    submit.disabled = true;
    status.textContent = "Uploading file...";
    progress.hidden = false;
    progress.removeAttribute("value");

    try {
      const current = createRequest();
      request = current;
      current.open("POST", endpoint);
      current.upload.addEventListener("progress", (event) => {
        if (request !== current) return;
        if (event.lengthComputable && event.total > 0) {
          progress.value = Math.min(100, Math.max(0, event.loaded / event.total * 100));
        } else {
          progress.removeAttribute("value");
        }
      });
      current.upload.addEventListener("load", () => {
        if (request !== current) return;
        progress.hidden = true;
        progress.removeAttribute("value");
        status.textContent = "Extracting text...";
      });
      current.addEventListener("load", () => {
        if (request !== current) return;
        request = null;
        let response;
        try {
          response = JSON.parse(current.responseText);
        } catch {
          showError("The backend returned an invalid response. Please retry.");
          return;
        }
        if (current.status !== 200) {
          const code = response?.error?.code;
          showError(typeof code === "string" && Object.hasOwn(errors, code)
            ? errors[code] : "Extraction failed. Check the local backend and retry.");
          return;
        }
        if (!response || typeof response.text !== "string" || !response.text.trim()
          || !["en", "ru", "und"].includes(response.language)) {
          showError("The backend returned an invalid response. Please retry.");
          return;
        }
        setIdle();
        language.textContent = response.language;
        text.textContent = response.text;
        preview.hidden = false;
        status.textContent = "Text extraction complete.";
      });
      current.addEventListener("error", () => {
        if (request !== current) return;
        request = null;
        showError("Could not reach the local backend. Check that it is running and retry.");
      });
      current.addEventListener("abort", () => {
        if (request !== current) return;
        request = null;
        showError("The upload was interrupted. You can retry.");
      });
      const body = createFormData();
      body.append("file", selectedFile);
      current.send(body);
    } catch {
      request = null;
      showError("The upload could not be started. Check the local backend and retry.");
    }
  }

  form.addEventListener("submit", start);
  resetButton.addEventListener("click", reset);
  fileInput.addEventListener("change", () => {
    selectedFile = fileInput.files?.[0] ?? null;
    clearPreview();
    clearFieldError(fileInput, error);
    status.textContent = "";
  });
  return { reset };
}
