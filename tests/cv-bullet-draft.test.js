import assert from "node:assert/strict";
import test from "node:test";
import { createCareerState } from "../src/js/career-state.js";
import {
  generateCvBulletDraft,
  formatAchievementMetric
} from "../src/js/cv-bullet-draft.js";

const timestamp = "2025-04-20T14:30:00.000Z";
const later = "2025-05-01T09:15:00.000Z";

function achievement(overrides = {}) {
  return {
    id: "achievement-1",
    title: "Build improvement",
    context: "",
    contribution: "Reduced build time",
    actions: ["Automated a build pipeline"],
    outcome: "Cut synthetic build time by half.",
    potentialImpact: "Could save the whole team time.",
    metrics: [],
    evidence: [],
    employmentId: null,
    provenance: [],
    verificationStatus: "verified",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

test("generates an available CV bullet with source Achievement ID", () => {
  const result = generateCvBulletDraft(achievement());

  assert.deepEqual(result, {
    status: "available",
    achievementId: "achievement-1",
    bullet: "- Reduced build time — Cut synthetic build time by half."
  });
  assert.deepEqual(Object.keys(result), ["status", "achievementId", "bullet"]);
});

test("preserves exact metric order and formatting without inventing values", () => {
  const record = achievement({
    contribution: "  Reduced build time  ",
    outcome: "  Cut synthetic build time by half.  ",
    potentialImpact: "This must not appear",
    metrics: [
      {
        name: "Build time",
        value: 10,
        unit: "hours",
        period: "Q2",
        basis: "measured"
      },
      {
        name: "Requests",
        value: 0,
        unit: "requests",
        basis: "estimated"
      },
      {
        name: "Savings",
        value: -25,
        unit: "USD",
        period: "  ",
        basis: "measured"
      }
    ]
  });

  assert.equal(formatAchievementMetric(record.metrics[0]),
    "Build time: 10 hours (period: Q2) (basis: measured)");
  assert.equal(generateCvBulletDraft(record).bullet,
    "- Reduced build time — Cut synthetic build time by half. "
    + "Metrics: Build time: 10 hours (period: Q2) (basis: measured); "
    + "Requests: 0 requests (basis: estimated); "
    + "Savings: -25 USD (basis: measured)");
});

test("generates a bullet without outcome or metrics", () => {
  assert.deepEqual(
    generateCvBulletDraft(achievement({
      outcome: "   ",
      metrics: []
    })),
    {
      status: "available",
      achievementId: "achievement-1",
      bullet: "- Reduced build time"
    }
  );
});

test("returns achievement_not_verified before generation", () => {
  assert.deepEqual(
    generateCvBulletDraft(achievement({
      verificationStatus: "needs_confirmation"
    })),
    {
      status: "unavailable",
      reason: "achievement_not_verified"
    }
  );
  assert.deepEqual(
    generateCvBulletDraft(achievement({
      verificationStatus: "unverified"
    })),
    {
      status: "unavailable",
      reason: "achievement_not_verified"
    }
  );
});

test("returns insufficient_source_data for a blank contribution", () => {
  for (const contribution of ["", " ", "\t\n"]) {
    assert.deepEqual(
      generateCvBulletDraft(achievement({ contribution })),
      {
        status: "unavailable",
        reason: "insufficient_source_data"
      }
    );
  }
});

test("rejects malformed Achievement records clearly", () => {
  assert.throws(
    () => generateCvBulletDraft(achievement({
      metrics: [{
        name: "Requests",
        value: 1,
        unit: "",
        basis: "measured"
      }]
    })),
    (error) => error instanceof TypeError
      && Array.isArray(error.errors)
      && error.errors.some((item) => item.field === "metrics[0].unit")
  );
});

test("generation does not mutate an Achievement or CareerPilot state", () => {
  const state = createCareerState();
  const record = state.addAchievementRecord({
    title: "Build improvement",
    context: "",
    contribution: "Reduced build time",
    actions: ["Automated a build pipeline"],
    outcome: "Cut synthetic build time by half.",
    potentialImpact: "Could save the whole team time.",
    metrics: [{
      name: "Build time",
      value: 10,
      unit: "hours",
      period: "Q2",
      basis: "measured"
    }],
    evidence: [],
    employmentId: null
  }, {
    id: "achievement-1",
    createdAt: timestamp
  });
  state.updateAchievementVerificationStatus("achievement-1", "verified", later);

  const beforeAchievement = structuredClone(record);
  const beforeState = structuredClone(state.getSnapshot());
  const stateAchievement = state.getAchievementRecords()
    .find((item) => item.id === "achievement-1");
  assert.equal(stateAchievement.verificationStatus, "verified");
  const result = generateCvBulletDraft(stateAchievement);

  assert.equal(result.status, "available");
  assert.deepEqual(state.getSnapshot(), beforeState);
  assert.deepEqual(
    state.getAchievementRecords().find((item) => item.id === "achievement-1"),
    beforeState.achievementRecords[0]
  );
  assert.equal(beforeAchievement.verificationStatus, "unverified");
  assert.equal(beforeState.achievementRecords[0].verificationStatus, "verified");
});
