import assert from "node:assert/strict";
import test from "node:test";
import { createCareerPersistence } from "../src/js/career-persistence.js";
import { findCompletedImport } from "../src/js/approved-import.js";
import { cleanupImportData } from "../src/js/import-cleanup.js";
import { provenanceItem } from "./provenance-fixture.js";

const day = 24 * 60 * 60 * 1000;
const start = "2025-04-20T14:30:00.000Z";
const commitAt = "2025-04-20T15:00:00.000Z";
const expiry = "2025-04-27T14:30:00.000Z";
const afterExpiry = "2025-04-28T00:00:00.000Z";
const valid = { status: "valid", errors: [], warnings: [] };
const locks = { request: (name, options, callback) => callback() };

function profileCandidate(id) {
  const reviewedData = { fullName: "Cleanup Candidate", headline: "", summary: "", skills: [] };
  return { id, category: "profile", originalData: {}, reviewedData, validation: valid,
    fieldProvenance: { fullName: [{ ...provenanceItem("Cleanup Candidate"), id: `${id}-p`, fieldPath: "fullName" }] },
    reviewStatus: "pending", possibleDuplicates: [] };
}
function session(id, createdAt = start) {
  return { id, status: "processing",
    sourceDocument: { id: `doc-${id}`, fileName: "private-name.pdf", mimeType: "application/pdf", language: "en",
      uploadedAt: createdAt, deleteBy: new Date(Date.parse(createdAt) + day).toISOString(), status: "uploaded" },
    createdAt, expiresAt: new Date(Date.parse(createdAt) + 7 * day).toISOString(), lastActivityAt: createdAt,
    currentCategory: null, candidates: [], reviewDecisions: [], processingAttempts: [] };
}
function setup({ lockProvider = locks, initial = null } = {}) {
  let bytes = initial;
  let failure = false;
  let writes = 0;
  const storage = {
    getItem: () => bytes,
    setItem(key, value) { if (failure) throw new Error("storage failure"); bytes = value; writes += 1; }
  };
  const open = (provider = lockProvider) => createCareerPersistence(storage, { locks: provider, secureContext: true });
  return { storage, open, bytes: () => bytes, writes: () => writes, fail: (value = true) => { failure = value; } };
}
async function reviewed(persistence, id, createdAt = start, { complete = false } = {}) {
  const state = persistence.state;
  await state.createImportSession(session(id, createdAt));
  await state.addImportCandidates(id, [profileCandidate(`${id}-c`)], createdAt);
  await state.transitionImportSession(id, "ready_for_review", createdAt);
  await state.transitionImportSession(id, "review_in_progress", createdAt);
  const item = state.getImportSession(id).candidates[0];
  const options = item.validation.status === "warning" ? { acknowledgeWarnings: true } : undefined;
  await state.decideImportCandidate(id, { candidateId: `${id}-c`, action: "add" }, createdAt, options);
  if (complete) {
    const revisions = persistence.getRevisions();
    let n = 0;
    const report = await persistence.commitApprovedImport({
      sessionId: id, expectedSnapshotRevision: revisions.snapshotRevision, expectedCareerRevision: revisions.careerRevision
    }, { createId: () => `record-${++n}`, now: () => commitAt });
    assert.equal(report.status, "completed");
    return report;
  }
  return null;
}
const clock = (value) => ({ now: () => value });

test("removes expired unfinished sessions and receipts without changing career data or careerRevision", async () => {
  const context = setup();
  const persistence = context.open();
  await reviewed(persistence, "old");
  await persistence.state.createImportSession(session("failed"));
  const before = persistence.state.getSnapshot();
  assert.equal(before.import.approvalReceipts.length, 1);
  const revisions = persistence.getRevisions();
  const result = await persistence.cleanupImportData(clock(afterExpiry));
  assert.equal(result.status, "cleaned");
  assert.deepEqual(result, { status: "cleaned", removedSessions: 2, removedReceipts: 1 });
  const after = persistence.state.getSnapshot();
  assert.deepEqual(after.import, { sessions: [], completedBatches: [], importReports: [], approvalReceipts: [] });
  for (const key of ["profile", "employmentRecords", "achievementRecords", "educationRecords", "certificationRecords", "jobs"]) {
    assert.deepEqual(after[key], before[key]);
  }
  assert.deepEqual(persistence.getRevisions(), { snapshotRevision: revisions.snapshotRevision + 1, careerRevision: revisions.careerRevision });
  assert.doesNotMatch(context.bytes(), /private-name\.pdf|Cleanup Candidate/);
});

test("expiry boundary is inclusive and unexpired sessions are kept with their receipts", async () => {
  const context = setup();
  const persistence = context.open();
  await reviewed(persistence, "later", "2025-04-25T10:00:00.000Z");
  const just = new Date(Date.parse(expiry) - 1).toISOString();
  await reviewed(persistence, "edge");
  assert.equal((await persistence.cleanupImportData(clock(just))).status, "unchanged");
  assert.equal(persistence.state.getImportSessions().length, 2);
  assert.equal((await persistence.cleanupImportData(clock(expiry))).removedSessions, 1);
  const snapshot = persistence.state.getSnapshot();
  assert.deepEqual(snapshot.import.sessions.map((item) => item.id), ["later"]);
  assert.deepEqual(snapshot.import.approvalReceipts.map((item) => item.sessionId), ["later"]);
});

test("completed imports keep only the report and marker, and idempotency survives cleanup and reload", async () => {
  const context = setup();
  const persistence = context.open();
  const report = await reviewed(persistence, "done", start, { complete: true });
  await reviewed(persistence, "other");
  const careerBefore = persistence.state.getSnapshot();
  const revisions = persistence.getRevisions();
  // Completed sessions are purged even before expiry; the unexpired unfinished one stays.
  const result = await persistence.cleanupImportData(clock("2025-04-21T00:00:00.000Z"));
  assert.equal(result.removedSessions, 1);
  const after = persistence.state.getSnapshot();
  assert.deepEqual(after.import.sessions.map((item) => item.id), ["other"]);
  assert.deepEqual(after.import.completedBatches, [{ type: "approved-import-v1", sessionId: "done" }]);
  assert.deepEqual(after.import.importReports, [report]);
  assert.deepEqual(after.import.approvalReceipts.map((item) => item.sessionId), ["other"]);
  assert.deepEqual(after.profile, careerBefore.profile);
  assert.equal(after.profile.verificationStatus, careerBefore.profile.verificationStatus);
  assert.equal(persistence.getRevisions().careerRevision, revisions.careerRevision);
  assert.doesNotMatch(context.bytes(), /"id":"done"|doc-done/);

  const reloaded = context.open();
  assert.deepEqual(findCompletedImport(reloaded.state.getSnapshot(), "done"), report);
  const bytes = context.bytes();
  const rev = reloaded.getRevisions();
  assert.deepEqual(await reloaded.commitApprovedImport({
    sessionId: "done", expectedSnapshotRevision: 0, expectedCareerRevision: 0
  }, { createId: () => "never", now: () => afterExpiry }), report);
  assert.equal(context.bytes(), bytes);
  assert.deepEqual(reloaded.getRevisions(), rev);
});

test("an unfinished session with the same ID as a completed marker is still rejected", () => {
  const snapshot = {
    import: {
      sessions: [session("dup")], approvalReceipts: [],
      completedBatches: [{ type: "approved-import-v1", sessionId: "dup" }],
      importReports: [{ type: "approved-import-v1", sessionId: "dup", status: "completed", completedAt: commitAt, records: [], skippedCandidateIds: [] }]
    }
  };
  assert.throws(() => findCompletedImport(snapshot, "dup"), { code: "invalid-batch" });
});

test("cleanup is idempotent and does not write when nothing changes", async () => {
  const context = setup();
  const persistence = context.open();
  await reviewed(persistence, "old");
  assert.equal((await persistence.cleanupImportData(clock(afterExpiry))).status, "cleaned");
  const writes = context.writes();
  const revisions = persistence.getRevisions();
  assert.equal((await persistence.cleanupImportData(clock(afterExpiry))).status, "unchanged");
  assert.equal(context.writes(), writes);
  assert.deepEqual(persistence.getRevisions(), revisions);
});

test("a failed write keeps the prior state, warns without details, and a later run retries", async () => {
  const context = setup();
  const persistence = context.open();
  await reviewed(persistence, "old");
  const bytes = context.bytes();
  const before = persistence.state.getSnapshot();
  const statuses = [];
  const watched = createCareerPersistence(context.storage, { locks, secureContext: true, onStatusChange: (value) => statuses.push(value) });
  context.fail();
  const result = await watched.cleanupImportData(clock(afterExpiry));
  assert.equal(result.status, "failed");
  assert.equal(context.bytes(), bytes);
  assert.deepEqual(watched.state.getSnapshot(), before);
  const warning = watched.getStatus().transientWarning;
  assert.equal(warning.kind, "cleanup-failed");
  assert.match(warning.message, /next time the application runs/);
  assert.doesNotMatch(JSON.stringify(statuses), /storage failure|Cleanup Candidate|private-name/);
  context.fail(false);
  const later = context.open();
  assert.equal((await later.cleanupImportData(clock(afterExpiry))).status, "cleaned");
  assert.deepEqual(later.state.getSnapshot().import.sessions, []);
});

test("unavailable coordination publishes nothing and is reported", async () => {
  const context = setup();
  await reviewed(context.open(), "old");
  const bytes = context.bytes();
  for (const provider of [null, { request: () => { throw new Error("lock denied"); } }]) {
    const persistence = context.open(provider);
    const result = await persistence.cleanupImportData(clock(afterExpiry));
    assert.equal(result.status, "failed");
    assert.equal(context.bytes(), bytes);
    assert.equal(persistence.state.getImportSessions().length, 1);
    assert.equal(persistence.getStatus().transientWarning.kind, "cleanup-failed");
  }
});

test("a stale tab does not overwrite newer data and cleans up after reload", async () => {
  const context = setup();
  const first = context.open();
  await reviewed(first, "old");
  const second = context.open();
  await first.state.createImportSession(session("newer", "2025-04-25T10:00:00.000Z"));
  const bytes = context.bytes();
  const result = await second.cleanupImportData(clock(afterExpiry));
  assert.deepEqual([result.status, result.reason], ["failed", "stale"]);
  assert.equal(context.bytes(), bytes);
  assert.equal(second.getStatus().transientWarning.kind, "cleanup-failed");
  const reloaded = context.open();
  await reloaded.cleanupImportData(clock(afterExpiry));
  assert.deepEqual(reloaded.state.getSnapshot().import.sessions.map((item) => item.id), ["newer"]);
});

test("concurrent startups under the shared lock never lose or double-apply cleanup", async () => {
  let queue = Promise.resolve();
  const serial = { request: (name, options, callback) => {
    const run = queue.then(callback);
    queue = run.catch(() => {});
    return run;
  } };
  const context = setup({ lockProvider: serial });
  const seed = context.open();
  await reviewed(seed, "old");
  const tabs = [context.open(), context.open()];
  const results = await Promise.all(tabs.map((tab) => tab.cleanupImportData(clock(afterExpiry))));
  assert.equal(results.filter((item) => item.status === "cleaned").length, 1);
  assert.ok(results.every((item) => ["cleaned", "failed"].includes(item.status)));
  const final = context.open();
  assert.deepEqual(final.state.getSnapshot().import.sessions, []);
  assert.equal((await final.cleanupImportData(clock(afterExpiry))).status, "unchanged");
});

test("cleanup is skipped when storage cannot be safely written", async () => {
  const context = setup({ initial: "{not json" });
  const persistence = context.open();
  const result = await persistence.cleanupImportData(clock(afterExpiry));
  assert.equal(result.status, "writes-disabled");
  assert.equal(context.bytes(), "{not json");
  assert.equal(context.writes(), 0);
});

test("uninterpretable sessions and invalid clocks are left untouched", () => {
  const broken = { id: "broken", status: "review_in_progress", expiresAt: "not a time" };
  const snapshot = { import: { sessions: [broken, null], completedBatches: [], importReports: [], approvalReceipts: [] } };
  assert.deepEqual(cleanupImportData(snapshot, afterExpiry), { removedSessions: 0, removedReceipts: 0 });
  assert.deepEqual(snapshot.import.sessions, [broken, null]);
  assert.throws(() => cleanupImportData(snapshot, "yesterday"), TypeError);
});
