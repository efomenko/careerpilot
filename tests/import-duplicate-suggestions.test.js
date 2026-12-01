import assert from "node:assert/strict";
import test from "node:test";
import { findImportDuplicateSuggestions } from "../src/js/import-duplicate-suggestions.js";

function snapshot(overrides = {}) {
  return {
    profile: null,
    employmentRecords: [],
    educationRecords: [],
    certificationRecords: [],
    achievementRecords: [],
    jobs: [{ id: "job", company: "Do not match jobs" }],
    requirements: [{ id: "requirement", description: "Do not match requirements" }],
    import: { sessions: [{ candidates: [{ id: "another-candidate" }] }] },
    ...overrides
  };
}

function candidate(category, reviewedData) {
  return { id: "candidate", category, reviewedData };
}

const year = (value) => ({ value: String(value), precision: "year" });

test("comparison keys apply NFKC, case folding, and whitespace without mutating either side", () => {
  const record = { id: "profile", fullName: "Ada Lovelace" };
  const item = candidate("profile", { fullName: "  ＡＤＡ\tLovelace  " });
  const career = snapshot({ profile: record });
  const before = structuredClone({ item, career });

  const result = findImportDuplicateSuggestions(item, career);
  assert.equal(result.length, 1);
  assert.equal(result[0].targetRecordId, "profile");
  assert.equal(result[0].matchLevel, "possible");
  assert.deepEqual(result[0].similaritySignals, ["profile.full_name_exact"]);
  assert.deepEqual({ item, career }, before);
  assert.deepEqual(Object.keys(result[0]).sort(), ["matchLevel", "similaritySignals", "targetRecordId"]);

  assert.equal(findImportDuplicateSuggestions(
    candidate("profile", { fullName: "Straße" }),
    snapshot({ profile: { id: "p", fullName: "STRASSE" } })
  ).length, 1);
  assert.equal(findImportDuplicateSuggestions(
    candidate("profile", { fullName: "Ᏸ" }),
    snapshot({ profile: { id: "p", fullName: "ᏸ" } })
  ).length, 1);
  assert.equal(findImportDuplicateSuggestions(
    candidate("profile", { fullName: "ΟΣ" }),
    snapshot({ profile: { id: "p", fullName: "ος" } })
  ).length, 1);
  assert.equal(findImportDuplicateSuggestions(
    candidate("profile", { fullName: "ῳ" }),
    snapshot({ profile: { id: "p", fullName: "ΩΙ" } })
  ).length, 1);
  assert.equal(findImportDuplicateSuggestions(
    candidate("profile", { fullName: "Ada, Lovelace" }),
    snapshot({ profile: { id: "p", fullName: "Ada Lovelace" } })
  ).length, 0);
});

test("Profile name-only matching is always possible, never strong", () => {
  const result = findImportDuplicateSuggestions(
    candidate("profile", { fullName: "Name" }),
    snapshot({ profile: { id: "profile", fullName: "name" } })
  );
  assert.equal(result[0].matchLevel, "possible");
});

test("Employment matches normalized employer and role and suppresses clearly disjoint dates", () => {
  const existing = {
    id: "employment",
    employer: "Example Corp",
    roleTitle: "Engineer",
    startDate: year(2018),
    endDate: year(2020),
    isCurrent: false
  };
  const sameRole = candidate("employment", {
    employer: "  EXAMPLE\tCorp ",
    roleTitle: "ENGINEER",
    startDate: year(2019),
    endDate: year(2020),
    isCurrent: false
  });
  const career = snapshot({ employmentRecords: [existing] });
  assert.equal(findImportDuplicateSuggestions(sameRole, career)[0].matchLevel, "strong");
  assert.deepEqual(findImportDuplicateSuggestions(
    candidate("employment", { employer: "Example Corp", roleTitle: "Designer" }), career
  ), []);
  assert.deepEqual(findImportDuplicateSuggestions(
    candidate("employment", {
      employer: "Example Corp", roleTitle: "Engineer",
      startDate: year(2021), endDate: year(2022), isCurrent: false
    }), career
  ), []);
  assert.equal(findImportDuplicateSuggestions(
    candidate("employment", { employer: "Example Corp", roleTitle: "Engineer" }), career
  ).length, 1, "missing dates do not suppress a match");
});

test("Education matches institution and qualification and suppresses disjoint periods", () => {
  const existing = {
    id: "education",
    institution: "University",
    qualification: "Master of Science",
    startDate: year(2018),
    endDate: year(2020),
    isCurrent: false
  };
  const career = snapshot({ educationRecords: [existing] });
  const matching = candidate("education", {
    institution: " UNIVERSITY ",
    qualification: "Master of Science",
    startDate: year(2019),
    endDate: year(2020),
    isCurrent: false
  });
  assert.equal(findImportDuplicateSuggestions(matching, career)[0].matchLevel, "strong");
  assert.deepEqual(findImportDuplicateSuggestions(candidate("education", {
    institution: "University", qualification: "Bachelor of Arts",
    startDate: year(2018), endDate: year(2020), isCurrent: false
  }), career), []);
  assert.deepEqual(findImportDuplicateSuggestions(candidate("education", {
    institution: "University", qualification: "Master of Science",
    startDate: year(2021), endDate: year(2023), isCurrent: false
  }), career), []);
  assert.equal(findImportDuplicateSuggestions(candidate("education", {
    institution: "University", qualification: "Master of Science"
  }), career).length, 1);
});

test("Certification IDs are strong, conflicting IDs suppress, and no-ID pairs are possible", () => {
  const makeRecord = (id, credentialId) => ({
    id, name: "Cloud Engineer", issuer: "Provider", credentialId
  });
  const candidateData = { name: "Cloud Engineer", issuer: "Provider", credentialId: "ABC-1" };
  const matching = findImportDuplicateSuggestions(
    candidate("certification", candidateData),
    snapshot({ certificationRecords: [makeRecord("match", " abc-1 ")] })
  );
  assert.equal(matching[0].matchLevel, "strong");
  assert.deepEqual(findImportDuplicateSuggestions(
    candidate("certification", candidateData),
    snapshot({ certificationRecords: [makeRecord("conflict", "ABC-2")] })
  ), []);
  assert.deepEqual(findImportDuplicateSuggestions(
    candidate("certification", candidateData),
    snapshot({ certificationRecords: [makeRecord("missing", "")] })
  ), []);

  const noId = findImportDuplicateSuggestions(
    candidate("certification", { name: "Cloud Engineer", issuer: "Provider" }),
    snapshot({ certificationRecords: [makeRecord("no-id", "")] })
  );
  assert.equal(noId[0].matchLevel, "possible");
});

test("Achievement title and contribution are possible signals independent of evidence or verification", () => {
  const result = findImportDuplicateSuggestions(
    candidate("achievement", { title: "Reduced delays", contribution: "Automated intake" }),
    snapshot({ achievementRecords: [{
      id: "achievement", title: "Reduced Delays", contribution: "Automated intake",
      evidence: ["not a matching signal"], verificationStatus: "verified"
    }] })
  );
  assert.equal(result[0].matchLevel, "possible");
  assert.equal(result[0].targetRecordId, "achievement");
});

test("Skills distinguish exact text from normalized-only matches and return the Profile once", () => {
  const profile = { id: "profile", skills: ["JavaScript", " JAVASCRIPT "] };
  const exact = findImportDuplicateSuggestions(
    candidate("skill", { value: "JavaScript" }), snapshot({ profile })
  );
  assert.equal(exact.length, 1);
  assert.equal(exact[0].matchLevel, "strong");
  assert.deepEqual(exact[0].similaritySignals, ["skill.exact_text"]);

  const normalizedOnly = findImportDuplicateSuggestions(
    candidate("skill", { value: " javascript " }), snapshot({ profile })
  );
  assert.equal(normalizedOnly.length, 1);
  assert.equal(normalizedOnly[0].matchLevel, "possible");
  assert.deepEqual(normalizedOnly[0].similaritySignals, ["skill.normalized_text"]);
  assert.deepEqual(findImportDuplicateSuggestions(candidate("skill", { value: "Rust" }), snapshot()), []);
});

test("returns all targets once with strong-first, signal-count, and stable ID ordering", () => {
  const candidateRecord = candidate("certification", {
    name: "Credential", issuer: "Issuer", credentialId: "same-id"
  });
  const result = findImportDuplicateSuggestions(candidateRecord, snapshot({
    certificationRecords: [
      { id: "z", name: "Credential", issuer: "Issuer", credentialId: "same-id" },
      { id: "b", name: "Other", issuer: "Other issuer", credentialId: "same-id" },
      { id: "a", name: "Other", issuer: "Other issuer", credentialId: "same-id" }
    ]
  }));
  assert.deepEqual(result.map((item) => item.targetRecordId), ["z", "a", "b"]);
  assert.deepEqual(result.map((item) => item.similaritySignals.length), [3, 1, 1]);
  assert.ok(result.every((item) => item.matchLevel === "strong"));
});

test("does not compare import candidates, jobs, or requirements", () => {
  const result = findImportDuplicateSuggestions(candidate("skill", { value: "Rust" }), snapshot({
    import: { sessions: [{ candidates: [{ id: "other", category: "skill", reviewedData: { value: "Rust" } }] }] },
    jobs: [{ id: "job", title: "Rust Engineer" }],
    requirements: [{ id: "requirement", skill: "Rust" }]
  }));
  assert.deepEqual(result, []);
});
