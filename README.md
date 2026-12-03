# CareerPilot — AI Job Search Copilot

CareerPilot is a portfolio project exploring how to organize a job search, maintain structured career evidence, assess job opportunities, and prepare accurate, tailored applications.

The project is being built incrementally using vanilla HTML, CSS, and JavaScript, with a manual MVP before AI integration.

> **Project status:** In development. Check the repository and GitHub issues to confirm which features are currently implemented.

## Vision

Help job seekers prepare relevant applications with less repetitive work while keeping every professional claim grounded in evidence and under the user's control.

## Planned Capabilities

The product roadmap includes:

- A responsive application dashboard and navigation.
- A reusable career profile and employment history.
- Achievement records with evidence and verification status.
- Job opportunity and requirement management.
- Transparent, rule-based job-fit assessment.
- Editable CV bullet and cover letter drafts.
- Application tracking and follow-up management.
- JSON export and validated import.
- Future AI-assisted job-description extraction and evidence-grounded drafting.

These are planned capabilities; their presence in this list does not confirm implementation.

## Product Principles

- **Evidence first:** never invent career facts, achievements, or metrics.
- **Human control:** generated content remains editable and requires user approval.
- **Transparency:** show the evidence and limitations behind assessments.
- **Incremental delivery:** implement and test one feature at a time.
- **Privacy:** use fictional data in public demonstrations and protect credentials.

## Technology

The initial technology direction is:

- HTML for structure.
- CSS for styling and responsive layout.
- Vanilla JavaScript for application behavior.
- JSON for data interchange.
- Automated tests for critical logic as the project evolves.

The persistence mechanism, test tooling, and future AI provider must be confirmed in the relevant technical decisions before being described as finalized.

## Getting Started

### Prerequisites

- Git.
- A code editor such as Visual Studio Code.
- A modern web browser.

### Run locally

The initial application is intended to be a lightweight browser application.

1. Clone the repository or download its contents, then open a terminal in the project root.
2. Start a static server. For example, with Python 3 installed:

   ```bash
   py -m http.server 8000 --bind 127.0.0.1
   ```

   On systems without the `py` launcher, use `python -m http.server 8000 --bind 127.0.0.1`.
3. Open `http://localhost:8000/index.html` for the application shell or
   `http://localhost:8000/validation-demo.html` for the standalone CP-003
   validation and feedback harness.
4. Open the browser developer tools and check the Console for errors.
5. Stop the server with `Ctrl+C` when finished.

Example Git commands:

```bash
git clone <your-repository-url>
cd careerpilot
```

Replace `<your-repository-url>` with the actual URL of your GitHub repository.

Both `index.html` and `validation-demo.html` load JavaScript ES modules. Serve
the pages over HTTP rather than opening the HTML files directly from the
filesystem.

### Local backend

The backend is a separate, local-only FastAPI service. Use Python 3.11 or later:

```powershell
py -m venv .venv
.\.venv\Scripts\python -m pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

On other platforms, use `python3 -m venv .venv` and the Python executable at
`.venv/bin/python`. The default temporary directory is `careerpilot` under
the system temporary directory. To override it, set `CAREERPILOT_TEMP_DIR`
to an absolute directory outside the repository, which is served as the
frontend tree. For example, in PowerShell:

```powershell
$env:CAREERPILOT_TEMP_DIR = Join-Path $env:TEMP "careerpilot"
```

Restart the backend after changing configuration. `GET /health` returns
HTTP 200 with `{"status":"ok"}`.

The CV Import screen sends one selected file to the local backend at
`http://127.0.0.1:8001/api/imports` for text extraction only, not to an AI
provider. The backend permits browser access only from
`http://localhost:8000` and `http://127.0.0.1:8000`; other frontend origins
are not configured. CORS controls browser response access, not authentication
or access by non-browser clients. Run both servers locally using the commands
above. The file and text preview remain in browser memory and are cleared on reset or
leaving the page. A reset or navigation does not guarantee that backend
processing stops or that temporary-file cleanup succeeds.

`POST /api/imports` accepts multipart form data containing exactly one `file`
part: a PDF (`application/pdf`) or DOCX
(`application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
The file limit is 10 MiB (10,485,760 actual bytes), independent of
`Content-Length`; multipart framing is additionally limited to 64 KiB.
The response is `{"text":"...","language":"en"}`. Language is `en`, `ru`,
or `und` when linguistic text is present but detection is uncertain.
Confidently detected unsupported languages are rejected. Text is not
translated. Detection requires at least 50 letters and a detector probability
of at least 0.90; otherwise it returns `und`. OCR is not provided.
PDFs with selectable text and images are accepted, but only selectable text is
returned. Text in images, including image-only pages within an otherwise
text-bearing PDF, is omitted; the response does not include a per-page warning.

Errors use `{"error":{"code":"...","message":"..."}}`:

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | Missing, multiple, incomplete, or invalid multipart file |
| 413 | `file_too_large` | File or multipart framing exceeds its limit |
| 415 | `unsupported_format` | Extension is not PDF or DOCX |
| 415 | `file_mismatch` | Extension, declared media type, and signature do not agree |
| 422 | `malformed_document` | PDF or Word package cannot be safely parsed |
| 422 | `password_protected` | Encrypted PDF or encrypted/legacy Office file |
| 422 | `empty_document` | No extractable linguistic text |
| 422 | `scanned_pdf` | Image-only PDF; OCR is unavailable |
| 422 | `unsupported_language` | Confidently detected language is not English or Russian |
| 422 | `document_too_complex` | The document exceeds bounded parser or expansion limits |

Unexpected or temporary-storage failures return HTTP 500 with a sanitized
`{"detail":"Internal server error."}`. The service uses generated temporary
filenames and attempts request-scoped cleanup on success and failure. A
cleanup failure returns an error, not success, and the file may remain.
Abrupt process termination can bypass request cleanup. CV-016 adds an
opportunistic backend startup sweep: it removes only regular files in the
configured temporary directory that match the server-generated filename
pattern and are at least 24 hours old. At 24 hours, a file becomes eligible
for removal at a later backend startup; this is not a deletion deadline, and
no cleanup runs while the backend is closed. CV-016 also cleans expired
browser-persisted import sessions when the browser application next starts.
Seven days is the approval-validity boundary, not a deletion deadline; browser
data is not cleaned while the application is closed.

DOCX archives are preflight-decompressed with a 50 MiB total expanded-byte
budget and integrity checks before the document parser is invoked. PDF
processing uses pypdf decompression limits of 4 MiB per stream and 32 MiB
aggregate decoded data, plus document/page structure limits. These limits
bound document expansion but do not replace process-level CPU or memory
isolation for a publicly hosted service.

Run backend tests from the project root:

```powershell
.\.venv\Scripts\python -m pytest backend\tests -W error
```

Run existing frontend tests with `npm test`. The backend is intended for
local development only; it has no authentication or public deployment
protections. Do not expose it to a network; use synthetic or anonymized CVs
during development. The startup command disables access logging so request URLs are
not recorded by Uvicorn.

### LLM adapter configuration

The provider-neutral asynchronous text-generation adapter and its initial
OpenAI implementation are not connected to `POST /api/imports`. The backend
and `/health` continue to work without LLM credentials. Creating the adapter
requires all three server-side settings:

- `CAREERPILOT_LLM_PROVIDER=openai`
- `CAREERPILOT_LLM_MODEL` set to an explicitly selected model identifier; no
  model is selected or defaulted by the application.
- `OPENAI_API_KEY` supplied through the server environment or a secret
  manager. Never place the key in frontend code or tracked files.

The adapter keeps task instructions separate from submitted text, treats that
text as untrusted data, uses a 30-second timeout, and disables SDK retries.
It returns plain text only, with an 8,192-token request ceiling and a 64 KiB
UTF-8 response limit. Configuration, timeout, rate-limit, availability,
provider-rejection, and invalid-response errors use stable sanitized error
types. Provider prompts, document contents, secrets, and raw provider
responses are not logged. CV-specific prompts and structured candidate
extraction is handled by the disconnected CV-011 service described below. Do
not send real CV data to an external provider until the approved user-facing
disclosure flow and provider privacy review are in place.

### Structured extraction service

`backend.app.structured_extraction.extract_candidates` accepts CV-009's
extracted text and language, plus a provider-neutral `TextGenerator`. It is
not called by `POST /api/imports` and does not mutate career or session state.
The model returns strict JSON containing partial category data and exact
source excerpts; the service validates category fields and source substrings,
then builds pending candidate envelopes and provenance with server-generated
IDs and timestamps. Provenance accepts `en`, `ru`, or `und`. Invalid
structural output receives at most one corrective provider call; semantic
validation findings, timeouts, rate limits, and configuration/authentication
errors are not retried. Achievement evidence and Employment relationships are
not inferred, and skill values are preserved verbatim.

Run the structured extraction tests with the backend suite:

```powershell
.\.venv\Scripts\python -m pytest backend\tests\test_structured_extraction.py -W error
```

## Project Structure

The intended structure is:

```text
careerpilot/
├── tests/
│   └── career-model.test.js
├── docs/
│   ├── PRODUCT_VISION.md
│   ├── PRD.md
│   ├── USER_STORIES.md
│   ├── ROADMAP.md
│   ├── TECHNICAL_DESIGN.md
│   ├── AI_GUARDRAILS.md
│   ├── TEST_PLAN.md
│   └── DECISIONS.md
├── src/
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── app.js
│       ├── career-model.js
│       ├── feedback.js
│       ├── validation-demo.js
│       └── validation.js
├── index.html
├── package.json
├── validation-demo.html
├── README.md
└── .gitignore
```

Additional modules and test directories may be introduced as implementation grows.

## Roadmap

The project follows six milestones:

| Milestone | Focus |
| --- | --- |
| M1 | Foundation and application shell |
| M2 | Career knowledge base |
| M3 | Jobs and evidence-based fit |
| M4 | Application drafts and review |
| M5 | Application tracking and quality |
| M6 | AI integration and evaluation |

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the task-level plan and dependencies.

## Documentation

- [Product Vision](docs/PRODUCT_VISION.md)
- [Product Requirements Document](docs/PRD.md)
- [User Stories](docs/USER_STORIES.md)
- [Roadmap](docs/ROADMAP.md)
- [Technical Design](docs/TECHNICAL_DESIGN.md)
- [AI Guardrails](docs/AI_GUARDRAILS.md)
- [Test Plan](docs/TEST_PLAN.md)
- [Decision Log](docs/DECISIONS.md)

## Testing

The CP-010 model tests use Node.js's built-in test runner. Node.js 18 or later
is required to run them; the browser application itself remains a static
HTML/CSS/JavaScript application.

From the project root, run:

```bash
npm test
```

The test plan covers:

- Navigation and responsive layout.
- Input validation and record management.
- Evidence relationships and verification.
- Deterministic job-fit assessment.
- Draft editing and unsupported-claim checks.
- Application tracking.
- JSON import/export.
- Accessibility.
- Future AI grounding and evaluation.

Do not treat a test as passed until it has been executed and its result recorded.

## Privacy and Demo Data

Do not commit private CVs, personal contact details, API keys, or other sensitive information to a public repository.

Use fictional demo data for screenshots and public demonstrations. Before enabling an external AI service, document what data is transmitted and how credentials are protected.

## Contribution and Development Workflow

The project is developed incrementally through GitHub issues.

Recommended workflow:

1. Select an existing task.
2. Review its acceptance criteria and dependencies.
3. Implement the smallest complete change.
4. Test the relevant behavior.
5. Review the code diff.
6. Update documentation if needed.
7. Commit and push the change.
8. Update the GitHub issue with actual test results.

Preserve the established CP task IDs and milestone structure.

## Limitations

CareerPilot is a learning and portfolio project under development. It does not guarantee job-search outcomes, replace professional judgment, or automatically establish the truth of career claims.

AI features, once introduced, will require separate evaluation for factual grounding, privacy, reliability, and safe error handling.

## License

Add a license before redistributing the project publicly. No license is specified here because the intended licensing choice has not yet been confirmed.
