import assert from "node:assert/strict";
import test from "node:test";
import { createCareerPersistence } from "../src/js/career-persistence.js";
import { createCareerStorage } from "../src/js/career-storage.js";

const timestamp = "2025-04-20T14:30:00.000Z";
const later = "2025-05-01T09:15:00.000Z";

test("draft-only persistence advances snapshotRevision once and preserves careerRevision", async () => {
  let raw = null;
  const storage = {
    getItem: () => raw,
    setItem: (_key, value) => { raw = value; }
  };
  const persistence = createCareerPersistence(storage, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  await persistence.state.createJob({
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

  await persistence.state.addAchievementRecord({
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
  await persistence.state.updateAchievementVerificationStatus(
    "achievement-1",
    "verified",
    timestamp
  );
  const careerBeforeDraft = persistence.getRevisions();

  await persistence.state.createDraft({
    id: "draft-1",
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet",
    content: "- Built tools",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  const afterCreate = persistence.getRevisions();
  assert.equal(afterCreate.snapshotRevision, careerBeforeDraft.snapshotRevision + 1);
  assert.equal(afterCreate.careerRevision, careerBeforeDraft.careerRevision);

  await persistence.state.updateDraft("draft-1", {
    title: "CV bullet",
    content: "- Built tools"
  }, later);
  assert.deepEqual(persistence.getRevisions(), afterCreate);

  await persistence.state.updateDraft("draft-1", {
    title: "Revised CV bullet",
    content: "- Built more tools"
  }, later);
  const afterChange = persistence.getRevisions();
  assert.equal(afterChange.snapshotRevision, afterCreate.snapshotRevision + 1);
  assert.equal(afterChange.careerRevision, afterCreate.careerRevision);

  await persistence.state.deleteDraft("draft-1");
  const afterDelete = persistence.getRevisions();
  assert.equal(afterDelete.snapshotRevision, afterChange.snapshotRevision + 1);
  assert.equal(afterDelete.careerRevision, afterChange.careerRevision);

  const reloaded = createCareerPersistence(storage, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  assert.deepEqual(reloaded.state.getDrafts(), []);
});

test("saved drafts remain available after persistence reload", async () => {
  let raw = null;
  const storage = {
    getItem: () => raw,
    setItem: (_key, value) => { raw = value; }
  };
  const persistence = createCareerPersistence(storage, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  await persistence.state.createJob({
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
  await persistence.state.createDraft({
    id: "draft-1",
    type: "cover_letter",
    jobId: "job-1",
    title: "Cover letter",
    content: "Saved content",
    sourceAchievementIds: [],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  const reloaded = createCareerPersistence(storage, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  assert.equal(reloaded.state.getDrafts()[0].content, "Saved content");
  assert.equal(reloaded.state.getDrafts()[0].title, "Cover letter");
});

test("v7 snapshots migrate with an empty drafts collection and preserve revisions", () => {
  const snapshot = {
    profile: null,
    employmentRecords: [],
    achievementRecords: [],
    jobs: [],
    requirements: [],
    legacyRequirements: [],
    achievementMappings: [],
    educationRecords: [],
    certificationRecords: [],
    import: {
      sessions: [],
      completedBatches: [],
      importReports: [],
      approvalReceipts: []
    }
  };
  const raw = JSON.stringify({
    version: 7,
    snapshotRevision: 4,
    careerRevision: 2,
    ...snapshot
  });
  const storage = {
    getItem: () => raw,
    setItem: () => {}
  };
  const loaded = createCareerStorage(storage).load();
  assert.equal(loaded.status, "loaded");
  assert.equal(loaded.needsMigration, true);
  assert.deepEqual(loaded.snapshot.drafts, []);
  assert.equal(loaded.snapshotRevision, 4);
  assert.equal(loaded.careerRevision, 2);
});

test("malformed v8 snapshots without drafts are corrupt and are not migrated", () => {
  const snapshot = {
    profile: null,
    employmentRecords: [],
    achievementRecords: [],
    jobs: [],
    requirements: [],
    legacyRequirements: [],
    achievementMappings: [],
    educationRecords: [],
    certificationRecords: [],
    import: {
      sessions: [],
      completedBatches: [],
      importReports: [],
      approvalReceipts: []
    }
  };
  const raw = JSON.stringify({
    version: 8,
    snapshotRevision: 4,
    careerRevision: 2,
    ...snapshot
  });
  const storage = {
    getItem: () => raw,
    setItem: () => {}
  };
  const loaded = createCareerStorage(storage).load();
  assert.equal(loaded.status, "corrupt");
  assert.equal(loaded.writesDisabled, true);
});
