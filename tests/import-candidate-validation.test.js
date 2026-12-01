import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateImportCandidateData } from "../src/js/import-candidate-validation.js";
import { provenanceItem } from "./provenance-fixture.js";

const valid = { status: "valid", errors: [], warnings: [] };
const supported = (data) => Object.fromEntries(
  Object.entries(data)
    .filter(([, value]) => value !== null && value !== "" && (!Array.isArray(value) || value.length > 0))
    .map(([field, value]) => [field, [{ ...provenanceItem(), fieldPath: field, extractedValue: value }]])
);
const parityCases = JSON.parse(readFileSync(new URL("./candidate-validation-parity.json", import.meta.url), "utf8"));

test("mirrors CV-011 partial category shapes and valid findings", () => {
  const cases = [
    ["profile", { fullName: "Ada Lovelace", headline: "", summary: "", skills: ["Math"] }],
    ["employment", {
      employer: "Analytical Engines", roleTitle: "Engineer",
      startDate: { value: "1842", precision: "year" }, endDate: null,
      isCurrent: true, responsibilities: ["Design"]
    }],
    ["education", {
      institution: "University", qualification: "Degree",
      startDate: { value: "2020", precision: "year" }, endDate: null, isCurrent: true
    }],
    ["certification", {
      name: "Credential", issuer: "Issuer",
      issuedDate: { value: "2020-01", precision: "month" },
      expirationDate: { value: "2030-01", precision: "month" }
    }],
    ["skill", { value: "Rust" }],
    ["achievement", { title: "Result", contribution: "Built a tool" }]
  ];

  for (const [category, data] of cases) {
    assert.deepEqual(
      validateImportCandidateData(category, data, supported(data), valid),
      valid,
      category
    );
  }
});

test("matches the shared CV-011 semantic-finding contract for every category", () => {
  for (const { category, data, sourcePaths, expected } of parityCases) {
    const fieldProvenance = Object.fromEntries(sourcePaths.map((fieldPath) => [
      fieldPath,
      [{ ...provenanceItem(), fieldPath, extractedValue: data[fieldPath] }]
    ]));
    assert.deepEqual(
      validateImportCandidateData(category, data, fieldProvenance, valid),
      expected,
      category
    );
  }
});

test("recomputes CV-011 semantic findings without discarding unrelated findings", () => {
  const data = {
    employer: "Firm",
    startDate: null,
    endDate: null,
    isCurrent: false,
    responsibilities: []
  };
  const previous = {
    status: "invalid",
    errors: [
      { code: "missing_roleTitle", message: "Required field 'roleTitle' was not extracted." },
      { code: "future_rule", message: "Retain this unrelated finding." }
    ],
    warnings: [{ code: "empty_responsibilities", message: "No values were extracted for 'responsibilities'." }]
  };
  const result = validateImportCandidateData("employment", data, supported(data), previous);

  assert.deepEqual(result.errors, [
    { code: "missing_roleTitle", message: "Required field 'roleTitle' was not extracted." },
    { code: "future_rule", message: "Retain this unrelated finding." }
  ]);
  assert.deepEqual(result.warnings.map((item) => item.code), [
    "empty_responsibilities", "unknown_startDate", "unknown_endDate"
  ]);
});

test("reports strict category-shape violations without mutating submitted values", () => {
  const data = {
    institution: "Institute",
    qualification: "Degree",
    startDate: "2021-01-01",
    unexpected: "preserve this value"
  };
  const before = structuredClone(data);
  const result = validateImportCandidateData("education", data, {}, valid);

  assert.deepEqual(data, before);
  assert.equal(result.status, "invalid");
  assert.deepEqual(result.errors.map((item) => item.code), [
    "unknown_field", "invalid_startDate", "missing_endDate", "missing_isCurrent",
    "missing_source_institution", "missing_source_qualification", "missing_source_startDate"
  ]);
});

test("validates nested dates, metrics, arrays, and credential URLs", () => {
  const malformed = validateImportCandidateData("employment", {
    employer: "Firm",
    roleTitle: "Role",
    startDate: { value: "2024-13", precision: "month" },
    endDate: null,
    isCurrent: "true",
    responsibilities: ["Valid", 4]
  }, supported({
    employer: "Firm",
    roleTitle: "Role",
    startDate: { value: "2024-13", precision: "month" },
    isCurrent: "true",
    responsibilities: ["Valid", 4]
  }), valid);
  assert.equal(malformed.status, "invalid");
  assert.deepEqual(malformed.errors.map((item) => item.code), [
    "invalid_startDate", "invalid_isCurrent", "invalid_responsibilities"
  ]);

  const achievement = validateImportCandidateData("achievement", {
    title: "Outcome",
    contribution: "Built",
    metrics: [{ name: "", value: 1, unit: "", basis: "estimated", extra: true }]
  }, supported({
    title: "Outcome",
    contribution: "Built",
    metrics: [{ name: "", value: 1, unit: "", basis: "estimated", extra: true }]
  }), valid);
  assert.equal(achievement.status, "invalid");
  assert.deepEqual(achievement.errors.map((item) => item.code), ["invalid_metrics", "invalid_metric"]);

  const certification = validateImportCandidateData("certification", {
    name: "Credential",
    issuer: "Issuer",
    credentialUrl: "javascript:alert(1)"
  }, {}, valid);
  assert.ok(certification.errors.some((item) => item.code === "invalid_credential_url"));
});

test("malformed Achievement metric field types produce findings instead of throwing", () => {
  const metrics = [
    { name: 7, value: 1, unit: "hours", basis: "measured" },
    { name: "Team size", value: 4, unit: null, basis: "estimated" }
  ];

  for (const metric of metrics) {
    const data = { title: "Result", contribution: "Improved a process", metrics: [metric] };
    const result = validateImportCandidateData("achievement", data, supported(data), valid);
    assert.equal(result.status, "invalid");
    assert.deepEqual(result.errors.map((item) => item.code), ["invalid_metrics"]);
  }

  const sparseMetrics = new Array(1);
  const sparseData = { title: "Result", contribution: "Improved a process", metrics: sparseMetrics };
  const sparseResult = validateImportCandidateData("achievement", sparseData, supported(sparseData), valid);
  assert.ok(sparseResult.errors.some((item) => item.code === "invalid_metrics"));
});

test("malformed provenance containers return findings instead of throwing", () => {
  const result = validateImportCandidateData("skill", { value: "Rust" }, null, valid);
  assert.ok(result.errors.some((item) => item.code === "invalid_field_path"));
});
