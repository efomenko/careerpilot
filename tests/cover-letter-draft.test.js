import assert from "node:assert/strict";
import test from "node:test";
import { createCareerState } from "../src/js/career-state.js";
import {
  generateCoverLetterDraft,
  COVER_LETTER_SECTION_KEYS
} from "../src/js/cover-letter-draft.js";

const timestamp = "2025-04-20T14:30:00.000Z";

function job(overrides = {}) {
  return {
    id: "job-1",
    company: "Example Company",
    roleTitle: "Software Engineer",
    description: "",
    sourceUrl: "",
    notes: "",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function profile(overrides = {}) {
  return {
    id: "profile-1",
    fullName: "Example Person",
    headline: "Engineer",
    summary: "Builds reliable systems.",
    skills: ["JavaScript", "Testing"],
    provenance: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function employment(id, overrides = {}) {
  return {
    id,
    employer: "Example Firm",
    roleTitle: "Developer",
    startDate: { value: "2020", precision: "year" },
    endDate: null,
    isCurrent: true,
    responsibilities: ["Built tools"],
    provenance: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function achievement(id, overrides = {}) {
  return {
    id,
    title: "Build improvement",
    context: "",
    contribution: "Reduced build time",
    actions: [],
    outcome: "Cut build time by half.",
    potentialImpact: "This must not appear",
    metrics: [{
      name: "Build time",
      value: 10,
      unit: "hours",
      period: "Q2",
      basis: "measured"
    }],
    evidence: [],
    employmentId: null,
    provenance: [],
    verificationStatus: "verified",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function requirement(id, overrides = {}) {
  return {
    id,
    jobId: "job-1",
    description: "Build and test web applications",
    category: "skill",
    importance: "mandatory",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function mapping(id, requirementId, achievementId) {
  return {
    id,
    requirementId,
    achievementId,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

test("generates the five ordered sections with the exact fixed opening and closing", () => {
  const result = generateCoverLetterDraft({
    job: job(),
    profile: profile(),
    employmentRecords: [employment("employment-1")],
    achievements: [achievement("achievement-1")],
    requirements: [requirement("requirement-1")],
    mappings: [mapping("mapping-1", "requirement-1", "achievement-1")],
    selectedAchievementIds: ["achievement-1"]
  });

  assert.equal(result.status, "available");
  assert.equal(result.jobId, "job-1");
  assert.deepEqual(result.sections.map((section) => section.key), COVER_LETTER_SECTION_KEYS);
  assert.deepEqual(result.sections.map((section) => section.title), [
    "Opening",
    "Relevant Professional Background",
    "Relevant Achievements",
    "Position Alignment",
    "Closing"
  ]);
  assert.equal(result.sections[0].text,
    "Dear Hiring Manager,\nI am applying for the Software Engineer position at Example Company.");
  assert.equal(result.sections[4].text,
    "Thank you for considering my application. I would welcome the opportunity to discuss my experience.");
});

test("uses profile and employment facts in saved order and preserves achievement evidence", () => {
  const result = generateCoverLetterDraft({
    job: job(),
    profile: profile(),
    employmentRecords: [
      employment("employment-1", {
        employer: "First Firm",
        roleTitle: "Junior Developer",
        responsibilities: ["Built one tool", "Maintained two services"]
      }),
      employment("employment-2", {
        employer: "Second Firm",
        roleTitle: "Developer",
        startDate: { value: "2022-04", precision: "month" },
        endDate: { value: "2024-06-01", precision: "day" },
        isCurrent: false,
        responsibilities: []
      })
    ],
    achievements: [achievement("achievement-1")],
    requirements: [],
    mappings: [],
    selectedAchievementIds: ["achievement-1"]
  });

  const professional = result.sections[1].text;
  assert.ok(professional.indexOf("First Firm") < professional.indexOf("Second Firm"));
  assert.match(professional, /Headline: Engineer/);
  assert.match(professional, /Summary: Builds reliable systems/);
  assert.match(professional, /Skills: JavaScript, Testing/);
  assert.match(professional, /Responsibilities: Built one tool; Maintained two services/);

  const achievements = result.sections[2].text;
  assert.match(achievements, /Contribution: Reduced build time/);
  assert.match(achievements, /Outcome: Cut build time by half/);
  assert.match(achievements, /Metrics: Build time: 10 hours \(period: Q2\) \(basis: measured\)/);
  assert.doesNotMatch(achievements, /potentialImpact|Could save|This must not appear/);
});

test("includes only selected verified achievements and only maps selected evidence to requirements", () => {
  const verified = achievement("verified");
  const unverified = achievement("unverified", {
    title: "Unverified result",
    verificationStatus: "unverified"
  });
  const unselected = achievement("unselected");

  const result = generateCoverLetterDraft({
    job: job(),
    profile: null,
    employmentRecords: [],
    achievements: [verified, unverified, unselected],
    requirements: [
      requirement("supported"),
      requirement("unsupported", { description: "Operate a production system" })
    ],
    mappings: [
      mapping("mapping-supported", "supported", "verified"),
      mapping("mapping-unverified", "unsupported", "unverified"),
      mapping("mapping-unselected", "unsupported", "unselected")
    ],
    selectedAchievementIds: ["verified", "unverified"]
  });

  assert.match(result.sections[2].text, /Build improvement/);
  assert.doesNotMatch(result.sections[2].text, /Unverified result/);

  assert.match(result.sections[3].text, /Supporting Achievements: Build improvement/);
  assert.match(
    result.sections[3].text,
    /No selected verified Achievement is mapped to this requirement/
  );
});

test("uses exact empty placeholders and missing Job placeholders", () => {
  const result = generateCoverLetterDraft({
    job: job({ roleTitle: "", company: "" }),
    profile: null,
    employmentRecords: [],
    achievements: [],
    requirements: [],
    mappings: [],
    selectedAchievementIds: []
  });

  assert.equal(result.sections[0].text,
    "Dear Hiring Manager,\nI am applying for the [Not provided] position at [Not provided].");
  assert.equal(result.sections[1].text, "[Not provided]");
  assert.equal(result.sections[2].text, "[Not provided]");
  assert.equal(result.sections[3].text,
    "[No requirements have been recorded for this Job.]");
});

test("generation leaves CareerPilot state and revisions unchanged", () => {
  const state = createCareerState();
  state.createProfile({
    fullName: "Example Person",
    headline: "Engineer",
    summary: "Builds systems.",
    skills: ["Testing"]
  }, { id: "profile-1", createdAt: timestamp });
  state.addEmploymentRecord({
    employer: "Example Firm",
    roleTitle: "Developer",
    startDate: { value: "2020", precision: "year" },
    endDate: null,
    isCurrent: true,
    responsibilities: ["Built tools"]
  }, { id: "employment-1", createdAt: timestamp });
  state.createJob({
    id: "job-1",
    company: "Example Company",
    roleTitle: "Engineer",
    description: "",
    sourceUrl: "",
    notes: "",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp
  });
  state.addAchievementRecord({
    title: "Build improvement",
    context: "",
    contribution: "Reduced build time",
    actions: [],
    outcome: "Cut build time by half.",
    potentialImpact: "Not for the letter",
    metrics: [],
    evidence: [],
    employmentId: null
  }, { id: "achievement-1", createdAt: timestamp });
  state.updateAchievementVerificationStatus("achievement-1", "verified", timestamp);
  state.createRequirement({
    id: "requirement-1",
    jobId: "job-1",
    description: "Build systems",
    category: "skill",
    importance: "mandatory",
    createdAt: timestamp,
    updatedAt: timestamp
  });
  state.createAchievementMapping({
    id: "mapping-1",
    requirementId: "requirement-1",
    achievementId: "achievement-1",
    createdAt: timestamp,
    updatedAt: timestamp
  });

  const before = structuredClone(state.getSnapshot());
  const result = generateCoverLetterDraft({
    job: state.getJobs()[0],
    profile: state.getProfile(),
    employmentRecords: state.getEmploymentRecords(),
    achievements: state.getAchievementRecords(),
    requirements: state.getRequirements("job-1"),
    mappings: state.getAchievementMappingsForRequirement("requirement-1"),
    selectedAchievementIds: ["achievement-1"]
  });

  assert.equal(result.status, "available");
  assert.deepEqual(state.getSnapshot(), before);
});
