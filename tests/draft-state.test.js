import assert from "node:assert/strict";
import test from "node:test";
import { createCareerState } from "../src/js/career-state.js";

const timestamp = "2025-04-20T14:30:00.000Z";
const later = "2025-05-01T09:15:00.000Z";

test("draft state supports create, changed save, no-op save, delete, and source preservation", () => {
  const state = createCareerState();
  state.createJob({
    id: "job-1",
    company: "Example",
    roleTitle: "Engineer",
    description: "",
    sourceUrl: "",
    notes: "",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp
  });
  state.addAchievementRecord({
    title: "Achievement",
    context: "",
    contribution: "Built tools",
    actions: [],
    outcome: "",
    potentialImpact: "",
    metrics: [],
    evidence: [],
    employmentId: null
  }, { id: "achievement-1", createdAt: timestamp });
  state.updateAchievementVerificationStatus("achievement-1", "verified", timestamp);

  const created = state.createDraft({
    id: "draft-1",
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet",
    content: "- Built tools",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  assert.equal(created.content, "- Built tools");
  assert.equal(state.getDrafts().length, 1);

  const unchanged = state.updateDraft("draft-1", {
    title: "CV bullet",
    content: "- Built tools"
  }, later);
  assert.equal(unchanged.updatedAt, timestamp);

  const changed = state.updateDraft("draft-1", {
    title: "  Revised bullet  ",
    content: ""
  }, later);
  assert.equal(changed.title, "Revised bullet");
  assert.equal(changed.content, "");
  assert.equal(changed.createdAt, timestamp);
  assert.equal(changed.updatedAt, later);

  state.deleteAchievementRecord("achievement-1");
  assert.equal(state.getDrafts()[0].sourceAchievementIds[0], "achievement-1");
  assert.equal(state.getDrafts()[0].content, "");

  state.deleteDraft("draft-1");
  assert.deepEqual(state.getDrafts(), []);
});
