import assert from "node:assert/strict";
import test from "node:test";
import {
  createDraftRecord,
  validateDraftRecord
} from "../src/js/draft-model.js";

const timestamp = "2025-04-20T14:30:00.000Z";

test("validates CV bullet drafts and cover-letter drafts", () => {
  const cv = createDraftRecord({
    type: "cv_bullet",
    jobId: null,
    title: "  CV bullet — Build improvement  ",
    content: "- Reduced build time",
    sourceAchievementIds: ["achievement-1"]
  }, { id: "draft-1", createdAt: timestamp });
  assert.deepEqual(cv, {
    id: "draft-1",
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet — Build improvement",
    content: "- Reduced build time",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  });

  const cover = createDraftRecord({
    type: "cover_letter",
    jobId: "job-1",
    title: "Cover letter — Engineer at Example",
    content: "",
    sourceAchievementIds: []
  }, { id: "draft-2", createdAt: timestamp });
  assert.equal(validateDraftRecord(cover).valid, true);
});

test("rejects blank titles, unsupported types, invalid associations, and invalid sources", () => {
  for (const draft of [
    {
      id: "draft", type: "unknown", jobId: null, title: "Title",
      content: "", sourceAchievementIds: ["achievement"], createdAt: timestamp, updatedAt: timestamp
    },
    {
      id: "draft", type: "cv_bullet", jobId: "job", title: "Title",
      content: "", sourceAchievementIds: ["achievement"], createdAt: timestamp, updatedAt: timestamp
    },
    {
      id: "draft", type: "cv_bullet", jobId: null, title: "Title",
      content: "", sourceAchievementIds: [], createdAt: timestamp, updatedAt: timestamp
    },
    {
      id: "draft", type: "cover_letter", jobId: null, title: "Title",
      content: "", sourceAchievementIds: [], createdAt: timestamp, updatedAt: timestamp
    },
    {
      id: "draft", type: "cover_letter", jobId: "job", title: "   ",
      content: "", sourceAchievementIds: [], createdAt: timestamp, updatedAt: timestamp
    }
  ]) {
    assert.equal(validateDraftRecord(draft).valid, false);
  }
});

test("createDraftRecord rejects unknown input and metadata fields", () => {
  const input = {
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet",
    content: "- Content",
    sourceAchievementIds: ["achievement-1"],
    unexpected: true
  };
  assert.throws(
    () => createDraftRecord(input, { id: "draft-1", createdAt: timestamp }),
    (error) => error instanceof TypeError
      && error.errors.some((item) => item.field === "unexpected")
  );
  assert.throws(
    () => createDraftRecord({
      type: "cv_bullet",
      jobId: null,
      title: "CV bullet",
      content: "- Content",
      sourceAchievementIds: ["achievement-1"]
    }, { id: "draft-1", createdAt: timestamp, unexpected: true }),
    (error) => error instanceof TypeError
      && error.errors.some((item) => item.field === "metadata.unexpected")
  );
});
