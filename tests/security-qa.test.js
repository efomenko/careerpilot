import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const cvModules = [
  "src/js/cv-import.js", "src/js/cv-review.js", "src/js/import-cleanup.js",
  "src/js/approved-import.js", "src/js/import-candidate-validation.js",
  "src/js/import-duplicate-suggestions.js", "src/js/approval-receipt.js"
];

// CV content must never reach logs, URLs, HTML parsing, dynamic code or storage outside
// the coordinated persistence layer. A new use of these APIs requires an explicit review.
const forbidden = [
  [/\bconsole\s*\./, "console output"],
  [/\b(?:window\.)?location\b/, "location/URL access"],
  [/\bhistory\s*\./, "history access"],
  [/URLSearchParams/, "query-string construction"],
  [/\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|document\.write/, "HTML parsing sinks"],
  [/\beval\s*\(|new Function\s*\(/, "dynamic code"],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|document\.cookie/, "direct browser storage"],
  [/\bfetch\s*\(|sendBeacon|WebSocket|EventSource/, "unreviewed network channel"],
  [/\.set(?:Item)?\(["'`]?(?:careerpilot|cv)/i, "direct storage write"]
];

for (const path of cvModules) {
  test(`${path} avoids logging, URL, HTML and storage sinks`, () => {
    const source = read(path);
    for (const [pattern, label] of forbidden) {
      assert.doesNotMatch(source, pattern, `${path} must not use ${label}`);
    }
  });
}

test("upload module talks only to the configured local import endpoint", () => {
  const source = read("src/js/cv-import.js");
  assert.match(source, /127\.0\.0\.1:8001\/api\/imports/);
  assert.doesNotMatch(source, /openai|anthropic|googleapis|api[_-]?key|bearer/i);
});

test("client code ships no provider endpoints or credentials", () => {
  const files = [
    "index.html", ...cvModules, "src/js/app.js", "src/js/career-persistence.js"
  ];
  for (const path of files) {
    assert.doesNotMatch(read(path), /sk-[A-Za-z0-9_-]{20,}|OPENAI_API_KEY|api\.openai\.com|generativelanguage/i, path);
  }
});
