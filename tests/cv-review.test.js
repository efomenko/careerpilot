import assert from "node:assert/strict";
import test from "node:test";
import { createCareerPersistence } from "../src/js/career-persistence.js";
import { createCvReviewController, getMergeComparison } from "../src/js/cv-review.js";
import { provenanceItem } from "./provenance-fixture.js";

const start = "2025-04-20T14:30:00.000Z";
const later = "2025-04-20T15:00:00.000Z";
const valid = { status: "valid", errors: [], warnings: [] };
const values = {
  profile: { fullName: "Example", headline: "Engineer", summary: "Summary", skills: ["JS"] },
  employment: { employer: "Firm", roleTitle: "Engineer", startDate: { value: "2020", precision: "year" },
    endDate: null, isCurrent: true, responsibilities: ["Built tools"] },
  education: { institution: "School", qualification: "Degree", startDate: { value: "2010", precision: "year" },
    endDate: { value: "2012", precision: "year" }, isCurrent: false },
  certification: { name: "Cert", issuer: "Issuer", issuedDate: { value: "2020", precision: "year" },
    expirationDate: { value: "2025", precision: "year" } },
  skill: { value: "JS" },
  achievement: { title: "Improved tools", contribution: "Made them faster" }
};

function candidate(category, data = values[category], validation = valid) {
  return {
    id: category, category, originalData: structuredClone(data), reviewedData: structuredClone(data),
    fieldProvenance: Object.fromEntries(Object.keys(data).map((field) => [field, [{
      ...provenanceItem(data[field]), id: `${category}-${field}`, fieldPath: field,
      excerpt: "<synthetic source>"
    }]])),
    validation, reviewStatus: "pending", possibleDuplicates: []
  };
}

function session() {
  return {
    id: "session", status: "processing",
    sourceDocument: { id: "doc", fileName: "synthetic.pdf", mimeType: "application/pdf", language: "en",
      uploadedAt: start, deleteBy: "2025-04-21T14:30:00.000Z", status: "uploaded" },
    createdAt: start, expiresAt: "2025-04-27T14:30:00.000Z", lastActivityAt: start,
    currentCategory: null, candidates: [], reviewDecisions: [], processingAttempts: []
  };
}

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tagName = tag;
    this.children = [];
    this.attributes = new Map();
    this._text = "";
    this.value = "";
    this.checked = false;
    this.inert = false;
  }
  set textContent(value) { this._text = value; this.children = []; }
  get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this._text = ""; this.children = children; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
}

function descendants(element) {
  return [element, ...element.children.flatMap(descendants)];
}

function fixture(persistence, now = () => later) {
  const root = new Element("div");
  const message = new Element("p");
  const document = {
    querySelector: (selector) => selector === "#cv-review-content" ? root : message,
    createElement: (tag) => { const element = new Element(tag); element.ownerDocument = document; return element; },
    createTextNode: (text) => { const element = new Element("#text"); element.textContent = text; return element; }
  };
  let nextId = 0;
  const controller = createCvReviewController({ document, persistence, now, createId: () => `created-${++nextId}` });
  const find = (tag, text) => {
    const element = descendants(root).find((item) => item.tagName === tag && item._text === text);
    assert.ok(element, `Missing ${tag}: ${text}`);
    return element;
  };
  const click = async (text) => {
    find("button", text).dispatchEvent(new Event("click"));
    while (root.inert) await new Promise((resolve) => setTimeout(resolve, 1));
  };
  const select = (label, value) => {
    const input = find("label", label).children.find((child) => child.tagName === "select");
    input.value = value;
    input.dispatchEvent(new Event("change"));
    return input;
  };
  const edit = (field, value) => {
    const spaced = field.replace(/([a-z])([A-Z])/g, "$1 $2");
    const input = find("label", spaced[0].toUpperCase() + spaced.slice(1)).children.find((child) => child.tagName === "textarea");
    input.value = value;
    input.dispatchEvent(new Event("input"));
    return input;
  };
  const submit = async () => {
    descendants(root).find((item) => item.tagName === "form").dispatchEvent(new Event("submit", { cancelable: true }));
    while (root.inert) await new Promise((resolve) => setTimeout(resolve, 1));
  };
  return { root, message, document, controller, find, click, select, edit, submit };
}

async function setup({ candidates = Object.keys(values).map((key) => candidate(key)), employment, profile } = {}) {
  let raw = null;
  let fail = false;
  const storage = {
    getItem: () => raw,
    setItem(key, value) { if (fail) throw new Error("synthetic write failure"); raw = value; }
  };
  const options = { locks: { request: (name, config, callback) => callback() }, secureContext: true,
    onUnexpectedError: () => {} };
  const persistence = createCareerPersistence(storage, options);
  if (employment) await persistence.state.addEmploymentRecord(employment, { id: "target", createdAt: start });
  if (profile) await persistence.state.createProfile(profile, { id: "profile-target", createdAt: start });
  await persistence.state.createImportSession(session());
  await persistence.state.addImportCandidates("session", candidates, start);
  await persistence.state.transitionImportSession("session", "ready_for_review", start);
  await persistence.state.transitionImportSession("session", "review_in_progress", start);
  return { persistence, storage, options, failWrites: (value) => { fail = value; }, bytes: () => raw };
}

async function open(f, category, count = 1) {
  f.controller.render();
  f.select("Review session ", "session");
  const names = { profile: "Profile", employment: "Employment", education: "Education",
    certification: "Certification", skill: "Skills", achievement: "Achievements" };
  await f.click(`${names[category]} (${count})`);
  await f.click("Candidate 1: pending");
}

test("empty review state and all categories show counts, statuses, and literal excerpts", async () => {
  const empty = createCareerPersistence({ getItem: () => null, setItem: () => {} });
  const first = fixture(empty);
  first.controller.render();
  assert.match(first.root.textContent, /No reviewable sessions/);
  const context = await setup();
  const f = fixture(context.persistence);
  await open(f, "profile");
  assert.equal(f.document.activeElement.tagName, "h3");
  assert.match(f.root.textContent, /<synthetic source>/);
  assert.equal(descendants(f.root).some((item) => item.tagName === "synthetic"), false);
  for (const [name, category] of [["Employment", "employment"], ["Education", "education"],
    ["Certification", "certification"], ["Skills", "skill"], ["Achievements", "achievement"]]) {
    await f.click(`${name} (1)`);
    assert.equal(f.document.activeElement._text, `${name} (1)`);
    await f.click("Candidate 1: pending");
    assert.match(f.root.textContent, /Candidate: pending/);
    assert.ok(descendants(f.root).some((item) => item.tagName === "textarea"));
  }
});

test("editing preserves sources and invalidates the decision and receipt", async () => {
  const context = await setup();
  const f = fixture(context.persistence);
  await open(f, "employment");
  await f.click("Add");
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts.length, 1);
  const input = f.edit("roleTitle", "Manager");
  assert.equal(f.controller.isNavigationBlocked(), true);
  await f.submit();
  const updated = context.persistence.state.getImportSession("session").candidates.find((item) => item.id === "employment");
  assert.equal(updated.originalData.roleTitle, "Engineer");
  assert.equal(updated.reviewedData.roleTitle, "Manager");
  assert.equal(updated.fieldProvenance.roleTitle[0].excerpt, "<synthetic source>");
  assert.equal(updated.fieldProvenance.roleTitle[0].associationStatus, "needs_review");
  assert.equal(updated.reviewStatus, "pending");
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts.length, 0);
  assert.equal(input.value, "Manager");
});

test("editing a valid candidate to invalid updates findings and blocks add and merge", async () => {
  const context = await setup({ candidates: [candidate("employment")], employment: values.employment });
  const f = fixture(context.persistence);
  await open(f, "employment");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].validation.status, "valid");
  f.edit("roleTitle", "");
  await f.submit();
  const updated = context.persistence.state.getImportSession("session").candidates[0];
  assert.equal(updated.validation.status, "invalid");
  assert.ok(updated.validation.errors.some((finding) => finding.code === "missing_roleTitle"));
  assert.match(f.root.textContent, /Required field 'roleTitle'/);
  await f.click("Add");
  assert.match(f.message.textContent, /validation errors/);
  f.select("Merge target ", "target");
  await f.click("Save merge decision");
  assert.match(f.message.textContent, /validation errors/);
  assert.deepEqual(context.persistence.state.getImportSession("session").reviewDecisions, []);
  assert.deepEqual(context.persistence.state.getSnapshot().import.approvalReceipts, []);
});

test("editing an invalid candidate to valid clears owned findings and permits add and merge", async () => {
  const data = { ...values.employment, roleTitle: "" };
  const context = await setup({ candidates: [candidate("employment", data)],
    employment: { ...values.employment, roleTitle: "Old role" } });
  const f = fixture(context.persistence);
  await open(f, "employment");
  const before = context.persistence.state.getImportSession("session").candidates[0];
  assert.equal(before.validation.status, "invalid");
  assert.ok(before.validation.errors.some((finding) => finding.code === "missing_roleTitle"));
  f.edit("roleTitle", "Engineer");
  await f.submit();
  const updated = context.persistence.state.getImportSession("session").candidates[0];
  assert.equal(updated.validation.status, "valid");
  assert.deepEqual(updated.validation.errors, []);
  assert.deepEqual(updated.validation.warnings, []);
  assert.doesNotMatch(f.root.textContent, /Required field 'roleTitle'/);
  await f.click("Add");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].reviewStatus, "accepted");
  f.select("Merge target ", "target");
  f.find("label", "Choose which value to keep ").children[0].value = "reviewed";
  await f.click("Save merge decision");
  const sessionAfterMerge = context.persistence.state.getImportSession("session");
  assert.equal(sessionAfterMerge.candidates[0].reviewStatus, "merged");
  assert.equal(sessionAfterMerge.reviewDecisions[0].action, "merge");
});

test("invalid candidates can be skipped", async () => {
  const context = await setup({ candidates: [candidate("skill", { value: "" })] });
  const f = fixture(context.persistence);
  await open(f, "skill");
  await f.click("Add");
  assert.match(f.message.textContent, /validation errors/);
  await f.click("Skip");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].reviewStatus, "rejected");
});

test("warning Add shows an accessible acknowledgement message and saves only after acknowledgement", async () => {
  const warning = { status: "warning", errors: [], warnings: [{ code: "external", message: "Review this." }] };
  const context = await setup({ candidates: [candidate("achievement", values.achievement, warning)] });
  const f = fixture(context.persistence);
  await open(f, "achievement");
  assert.match(f.root.textContent, /Review this/);
  await f.click("Add");
  const alert = descendants(f.root).find((item) => item.attributes.get("role") === "alert");
  assert.ok(alert);
  assert.equal(alert.hidden, false);
  assert.equal(alert.attributes.get("aria-live"), "assertive");
  assert.equal(alert.attributes.get("aria-atomic"), "true");
  assert.equal(alert.textContent, "Acknowledge the warnings before adding this candidate.");
  let review = context.persistence.state.getImportSession("session");
  assert.equal(review.candidates[0].reviewStatus, "pending");
  assert.deepEqual(review.reviewDecisions, []);
  assert.deepEqual(context.persistence.state.getSnapshot().import.approvalReceipts, []);

  descendants(f.root).find((item) => item.tagName === "input" && item.type === "checkbox").checked = true;
  await f.click("Add");
  review = context.persistence.state.getImportSession("session");
  assert.equal(review.candidates[0].reviewStatus, "accepted");
  assert.equal(review.reviewDecisions[0].action, "add");
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts.length, 1);
});

test("warning Merge shows an accessible acknowledgement message and saves only after acknowledgement", async () => {
  const warning = { status: "warning", errors: [], warnings: [{ code: "external", message: "Review this." }] };
  const reviewed = { ...values.employment, roleTitle: "Reviewed role" };
  const existing = { ...values.employment, roleTitle: "Existing role" };
  const context = await setup({ candidates: [candidate("employment", reviewed, warning)], employment: existing });
  const f = fixture(context.persistence);
  await open(f, "employment");
  f.select("Merge target ", "target");
  f.find("label", "Choose which value to keep ").children[0].value = "reviewed";

  await f.click("Save merge decision");
  const alert = descendants(f.root).find((item) => item.attributes.get("role") === "alert");
  assert.ok(alert);
  assert.equal(alert.hidden, false);
  assert.equal(alert.attributes.get("aria-live"), "assertive");
  assert.equal(alert.attributes.get("aria-atomic"), "true");
  assert.equal(alert.textContent, "Acknowledge the warnings before merging this candidate.");
  let review = context.persistence.state.getImportSession("session");
  assert.equal(review.candidates[0].reviewStatus, "pending");
  assert.deepEqual(review.reviewDecisions, []);
  assert.deepEqual(context.persistence.state.getSnapshot().import.approvalReceipts, []);

  descendants(f.root).find((item) => item.tagName === "input" && item.type === "checkbox").checked = true;
  await f.click("Save merge decision");
  review = context.persistence.state.getImportSession("session");
  assert.equal(review.candidates[0].reviewStatus, "merged");
  assert.equal(review.reviewDecisions[0].action, "merge");
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts.length, 1);
});

test("duplicate suggestions can be dismissed independently without changing career data", async () => {
  const context = await setup({ candidates: [candidate("employment")], employment: values.employment });
  const f = fixture(context.persistence);
  await open(f, "employment");
  assert.ok(descendants(f.root).some((item) => item.tagName === "p"
    && item.textContent === "strong: employment.employer_exact, employment.role_title_exact; Existing record ID: target"));
  const career = context.persistence.state.getEmploymentRecords();
  await f.click("Dismiss suggestion");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].possibleDuplicates.length, 0);
  assert.deepEqual(context.persistence.state.getEmploymentRecords(), career);
});

test("merge comparison requires choices for nonempty conflicts without normalizing or combining arrays", () => {
  const compared = getMergeComparison({ category: "employment", reviewedData: {
    employer: "Firm", roleTitle: " Engineer ", responsibilities: ["new"], startDate: null, isCurrent: false
  } }, { employer: "Firm", roleTitle: "Engineer", responsibilities: ["old"], startDate: { value: "2020", precision: "year" }, isCurrent: true });
  assert.deepEqual(compared.map((item) => item.field), ["roleTitle", "isCurrent", "responsibilities"]);
  assert.ok(compared.every((item) => item.conflict));
  assert.equal(getMergeComparison({ category: "skill", reviewedData: { value: "js" } }, { skills: ["JS"] })[0].exact, false);
  assert.equal(getMergeComparison({ category: "skill", reviewedData: { value: "JS" } }, { skills: ["JS"] })[0].exact, true);
});

test("merge decisions require explicit conflict choices and refresh a stale target", async () => {
  const context = await setup({ candidates: [candidate("employment")],
    employment: { ...values.employment, roleTitle: "Old role", responsibilities: [] } });
  const f = fixture(context.persistence);
  await open(f, "employment");
  f.select("Merge target ", "target");
  await f.click("Save merge decision");
  assert.match(f.message.textContent, /Choose a value for Role Title/);
  const choice = f.find("label", "Choose which value to keep ").children[0];
  choice.value = "reviewed";
  await context.persistence.state.updateEmploymentRecord("target", { ...values.employment, roleTitle: "Newer role", responsibilities: [] }, later);
  await f.click("Save merge decision");
  assert.match(f.message.textContent, /comparison has been refreshed/);
  assert.match(f.root.textContent, /Newer role/);
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts.length, 0);
  f.find("label", "Choose which value to keep ").children[0].value = "reviewed";
  await f.click("Save merge decision");
  const receipt = context.persistence.state.getSnapshot().import.approvalReceipts[0];
  assert.equal(receipt.target.record.roleTitle, "Newer role");
  assert.equal(receipt.decision.fieldChoices.roleTitle, "reviewed");
  assert.equal(receipt.decision.fieldChoices.responsibilities, "reviewed");
});

test("failed writes preserve the editor input and do not announce success", async () => {
  const context = await setup({ candidates: [candidate("employment")] });
  const f = fixture(context.persistence);
  await open(f, "employment");
  const input = f.edit("roleTitle", "Unsaved");
  context.failWrites(true);
  await f.submit();
  assert.match(f.message.textContent, /Saving failed/);
  assert.equal(input.value, "Unsaved");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].reviewedData.roleTitle, "Engineer");
});

test("structured field editing rejects malformed JSON without losing input", async () => {
  const context = await setup({ candidates: [candidate("employment")] });
  const f = fixture(context.persistence);
  await open(f, "employment");
  const input = f.edit("responsibilities", "[invalid");
  await f.submit();
  assert.match(f.message.textContent, /valid JSON/);
  assert.equal(input.value, "[invalid");
  assert.deepEqual(context.persistence.state.getImportSession("session").candidates[0].reviewedData.responsibilities, ["Built tools"]);
  f.edit("responsibilities", '["Edited"]');
  await f.submit();
  assert.deepEqual(context.persistence.state.getImportSession("session").candidates[0].reviewedData.responsibilities, ["Edited"]);
});

test("an expired session rejects edits without discarding the entered value", async () => {
  const context = await setup({ candidates: [candidate("employment")] });
  let time = later;
  const f = fixture(context.persistence, () => time);
  await open(f, "employment");
  const input = f.edit("roleTitle", "Unsaved");
  time = "2025-04-27T14:30:00.000Z";
  await f.submit();
  assert.match(f.message.textContent, /expired/);
  assert.equal(input.value, "Unsaved");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].reviewedData.roleTitle, "Engineer");
});

test("skill merge only offers an existing choice for an exact string", async () => {
  const context = await setup({ candidates: [candidate("skill", { value: "js" })],
    profile: { ...values.profile, skills: ["JS"] } });
  const f = fixture(context.persistence);
  await open(f, "skill");
  f.select("Merge target ", "profile-target");
  const choice = f.find("label", "Choose which value to keep ").children[0];
  assert.deepEqual(choice.children.map((item) => item.value), ["", "reviewed"]);
  await f.click("Save merge decision");
  assert.match(f.message.textContent, /Choose a value/);
  choice.value = "reviewed";
  await f.click("Save merge decision");
  assert.equal(context.persistence.state.getSnapshot().import.approvalReceipts[0].decision.fieldChoices.skills, "reviewed");
  assert.deepEqual(context.persistence.state.getProfile().skills, ["JS"]);
});

test("a stale cross-tab target refreshes before another explicit merge decision", async () => {
  const context = await setup({ candidates: [candidate("employment")],
    employment: { ...values.employment, roleTitle: "Old role" } });
  const second = createCareerPersistence(context.storage, context.options);
  const f = fixture(second);
  await open(f, "employment");
  f.select("Merge target ", "target");
  f.find("label", "Choose which value to keep ").children[0].value = "reviewed";
  await context.persistence.state.updateEmploymentRecord("target", { ...values.employment, roleTitle: "Changed elsewhere" }, later);
  await f.click("Save merge decision");
  assert.match(f.message.textContent, /comparison has been refreshed/);
  assert.match(f.root.textContent, /Changed elsewhere/);
  assert.equal(f.find("label", "Choose which value to keep ").children[0].value, "");
  assert.equal(second.state.getSnapshot().import.approvalReceipts.length, 0);
});

test("candidate contents are not logged during review or failure", async () => {
  const context = await setup({ candidates: [candidate("employment")] });
  const f = fixture(context.persistence);
  const original = Object.fromEntries(["log", "info", "warn", "error", "debug"].map((key) => [key, console[key]]));
  const logs = [];
  for (const key of Object.keys(original)) console[key] = (...args) => logs.push(args);
  try {
    await open(f, "employment");
    f.edit("roleTitle", "<private synthetic value>");
    context.failWrites(true);
    await f.submit();
    assert.deepEqual(logs, []);
  } finally {
    Object.assign(console, original);
  }
});

test("navigation remains blocked until a review write finishes", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  let release;
  const original = context.persistence.state.decideImportCandidate;
  const delayed = new Proxy(context.persistence, {
    get(target, property) {
      if (property !== "state") return target[property];
      return new Proxy(target.state, {
        get(state, key) {
          if (key !== "decideImportCandidate") return state[key];
          return (...args) => new Promise((resolve, reject) => {
            release = () => original(...args).then(resolve, reject);
          });
        }
      });
    }
  });
  const delayedFixture = fixture(delayed);
  await open(delayedFixture, "skill");
  delayedFixture.find("button", "Skip").dispatchEvent(new Event("click"));
  assert.equal(delayedFixture.controller.isNavigationBlocked(), true);
  release();
  while (delayedFixture.root.inert) await new Promise((resolve) => setTimeout(resolve, 1));
  assert.equal(delayedFixture.controller.isNavigationBlocked(), false);
});

test("empty and partially reviewed sessions cannot enter final confirmation", async () => {
  for (const candidates of [[], [candidate("achievement")]]) {
    const context = await setup({ candidates });
    const f = fixture(context.persistence);
    f.controller.render();
    f.select("Review session ", "session");
    assert.match(f.root.textContent, candidates.length ? /decide every candidate/ : /no candidates to import/);
    assert.equal(descendants(f.root).some((item) => item._text === "Review import"), false);
  }
});

test("all-skip requires confirmation and reports no changed records after reload", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  const before = context.bytes();
  const f = fixture(context.persistence);
  f.controller.render();
  f.select("Review session ", "session");
  assert.match(f.root.textContent, /Add: 0; Merge: 0; Skip: 1/);
  await f.click("Review import");
  assert.equal(context.bytes(), before);
  assert.match(f.root.textContent, /No career records will change/);
  assert.equal(f.document.activeElement._text, "Confirm import");
  await f.click("Confirm import");
  assert.match(f.root.textContent, /No career records changed/);
  assert.match(f.root.textContent, /Candidate ID: skill; skip/);
  const reloaded = fixture(createCareerPersistence(context.storage, context.options));
  reloaded.controller.render();
  reloaded.select("Review session ", "session");
  assert.match(reloaded.root.textContent, /Completed import/);
  assert.match(reloaded.root.textContent, /Candidate ID: skill; skip/);
});

test("completed report stays available after startup cleanup purges the session", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  const f = fixture(context.persistence);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await f.click("Confirm import");
  const purge = createCareerPersistence(context.storage, context.options);
  assert.equal((await purge.cleanupImportData({ now: () => start })).status, "cleaned");
  assert.deepEqual(purge.state.getImportSessions(), []);
  const reloaded = fixture(createCareerPersistence(context.storage, context.options));
  reloaded.controller.render();
  assert.doesNotMatch(reloaded.root.textContent, /No reviewable sessions/);
  reloaded.select("Review session ", "session");
  assert.match(reloaded.root.textContent, /Completed import/);
  assert.match(reloaded.root.textContent, /Candidate ID: skill; skip/);
  assert.match(reloaded.root.textContent, /next time CareerPilot runs/);
  assert.doesNotMatch(reloaded.root.textContent, /cv\.pdf/);
});

test("confirmed mixed import displays stored report safely and survives reload", async () => {
  const injected = candidate("achievement");
  injected.id = "<img src=x>";
  const context = await setup({
    candidates: [injected, candidate("employment"), candidate("skill")],
    employment: { ...values.employment, roleTitle: "Old role" }
  });
  const state = context.persistence.state;
  await state.decideImportCandidate("session", { candidateId: injected.id, action: "add" }, start);
  await state.decideImportCandidate("session", { candidateId: "employment", action: "merge",
    targetRecordId: "target", fieldChoices: { roleTitle: "reviewed" } }, start);
  await state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  const before = context.bytes();
  const f = fixture(context.persistence);
  f.controller.render();
  f.select("Review session ", "session");
  assert.match(f.root.textContent, /Add: 1; Merge: 1; Skip: 1/);
  await f.click("Review import");
  await f.click("Cancel import");
  assert.equal(context.bytes(), before);
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.root.textContent, /Candidate ID: <img src=x>; add; Record ID: created-1/);
  assert.match(f.root.textContent, /Candidate ID: employment; merge; Record ID: target/);
  assert.match(f.root.textContent, /Candidate ID: skill; skip/);
  assert.doesNotMatch(f.root.textContent, /<synthetic source>|Improved tools/);
  assert.equal(descendants(f.root).some((item) => item.tagName === "img"), false);
  const reloaded = fixture(createCareerPersistence(context.storage, context.options));
  reloaded.controller.render();
  reloaded.select("Review session ", "session");
  assert.match(reloaded.root.textContent, /Candidate ID: <img src=x>; add/);
  assert.equal(state.getEmploymentRecords()[0].roleTitle, "Engineer");
});

test("stale confirmation refreshes review without committing or retrying", async () => {
  const context = await setup({ candidates: [candidate("achievement")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "achievement", action: "add" }, start);
  const stale = createCareerPersistence(context.storage, context.options);
  const f = fixture(stale);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await context.persistence.state.decideImportCandidate("session", { candidateId: "achievement", action: "skip" }, later);
  const bytes = context.bytes();
  await f.click("Confirm import");
  assert.match(f.message.textContent, /session was refreshed/);
  assert.equal(context.bytes(), bytes);
  assert.equal(stale.state.getImportSession("session").reviewDecisions[0].action, "skip");
  assert.match(f.root.textContent, /Skip: 1/);
});

test("idempotent stale-tab retry refreshes local state and shows the previous report", async () => {
  const context = await setup({ candidates: [candidate("achievement")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "achievement", action: "add" }, start);
  const stale = createCareerPersistence(context.storage, context.options);
  const f = fixture(stale);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  const revisions = context.persistence.getRevisions();
  const first = await context.persistence.commitApprovedImport({ sessionId: "session",
    expectedSnapshotRevision: revisions.snapshotRevision, expectedCareerRevision: revisions.careerRevision
  }, { createId: () => "first-record", now: () => later });
  assert.equal(first.status, "completed");
  const bytes = context.bytes();
  await f.click("Confirm import");
  assert.match(f.root.textContent, /Record ID: first-record/);
  assert.equal(stale.state.getImportSession("session").status, "import_completed");
  assert.equal(context.bytes(), bytes);
  assert.equal(f.controller.isNavigationBlocked(), false);
});

test("missing receipt returns to review and requires a new decision", async () => {
  const context = await setup({ candidates: [candidate("achievement")] });
  const state = context.persistence.state;
  await state.decideImportCandidate("session", { candidateId: "achievement", action: "add" }, start);
  const snapshot = state.getSnapshot();
  snapshot.import.approvalReceipts = [];
  await state.restoreSnapshot(snapshot);
  const f = fixture(context.persistence);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.message.textContent, /needs review/);
  assert.match(f.root.textContent, /Save a new review decision/);
  await f.click("Achievements (1)");
  await f.click("Candidate 1: accepted");
  await f.click("Revalidate candidate");
  assert.equal(state.getImportSession("session").candidates[0].reviewStatus, "pending");
  await f.click("Add");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.root.textContent, /Completed import/);
});

test("changed merge target requires a fresh explicit approval after refresh", async () => {
  const context = await setup({ candidates: [candidate("employment")],
    employment: { ...values.employment, roleTitle: "Old role" } });
  const state = context.persistence.state;
  await state.decideImportCandidate("session", { candidateId: "employment", action: "merge",
    targetRecordId: "target", fieldChoices: { roleTitle: "reviewed" } }, start);
  const f = fixture(context.persistence);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await state.updateEmploymentRecord("target", { ...values.employment, roleTitle: "Changed elsewhere" }, later);
  await f.click("Confirm import");
  assert.match(f.message.textContent, /session was refreshed/);
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.message.textContent, /needs review/);
  await f.click("Employment (1)");
  await f.click("Candidate 1: merged");
  f.select("Merge target ", "target");
  f.find("label", "Choose which value to keep ").children[0].value = "reviewed";
  await f.click("Save merge decision");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.equal(state.getEmploymentRecords()[0].roleTitle, "Engineer");
  assert.match(f.root.textContent, /Completed import/);
});

test("successful retry with failed refresh shows report and blocks further actions", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  const unrefreshable = new Proxy(context.persistence, {
    get(target, key) {
      if (key === "refreshReviewSnapshot") return async () => ({ status: "read-failed" });
      return target[key];
    }
  });
  const f = fixture(unrefreshable);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.root.textContent, /No career records changed/);
  assert.match(f.message.textContent, /Reload before continuing/);
  assert.equal(f.controller.isNavigationBlocked(), true);
});

test("a display failure after commit still reports completion and requires reload", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  let committed = false;
  const failingDisplay = new Proxy(context.persistence, {
    get(target, key) {
      if (key === "commitApprovedImport") return async (...args) => {
        const report = await target.commitApprovedImport(...args);
        committed = report.status === "completed";
        return report;
      };
      if (key === "getStatus") return () => {
        if (committed) throw new Error("synthetic display failure");
        return target.getStatus();
      };
      return target[key];
    }
  });
  const f = fixture(failingDisplay);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.root.textContent, /No career records changed/);
  assert.match(f.message.textContent, /Import completed.*Reload/);
  assert.equal(f.controller.isNavigationBlocked(), true);
});

test("failed stale refresh requires reload without another import attempt", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  let commits = 0;
  const unavailable = new Proxy(context.persistence, {
    get(target, key) {
      if (key === "commitApprovedImport") return async () => { commits += 1; return { status: "failed", reason: "stale" }; };
      if (key === "refreshReviewSnapshot") return async () => ({ status: "read-failed" });
      return target[key];
    }
  });
  const f = fixture(unavailable);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  await f.click("Confirm import");
  assert.match(f.message.textContent, /Reload before continuing/);
  assert.equal(f.controller.isNavigationBlocked(), true);
  assert.equal(commits, 1);
});

test("failed import and unavailable coordination do not publish or announce success", async () => {
  for (const mode of ["save", "coordination"]) {
    const context = await setup({ candidates: [candidate("achievement")] });
    await context.persistence.state.decideImportCandidate("session", { candidateId: "achievement", action: "add" }, start);
    const persistence = mode === "coordination"
      ? createCareerPersistence(context.storage, { ...context.options, locks: null }) : context.persistence;
    const f = fixture(persistence);
    f.controller.render();
    f.select("Review session ", "session");
    await f.click("Review import");
    const before = context.bytes();
    const snapshot = persistence.state.getSnapshot();
    if (mode === "save") context.failWrites(true);
    await f.click("Confirm import");
    assert.match(f.message.textContent, mode === "save" ? /could not be saved/ : /browser lock/);
    assert.doesNotMatch(f.message.textContent, /completed/i);
    assert.equal(context.bytes(), before);
    assert.deepEqual(persistence.state.getSnapshot(), snapshot);
  }
});

test("expired confirmation does not import", async () => {
  const context = await setup({ candidates: [candidate("achievement")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "achievement", action: "add" }, start);
  let time = later;
  const f = fixture(context.persistence, () => time);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  const before = context.bytes();
  time = "2025-04-27T14:30:00.000Z";
  await f.click("Confirm import");
  assert.match(f.message.textContent, /expired/);
  assert.equal(context.bytes(), before);
});

test("pending confirmation cannot be submitted twice or navigated away from", async () => {
  const context = await setup({ candidates: [candidate("skill")] });
  await context.persistence.state.decideImportCandidate("session", { candidateId: "skill", action: "skip" }, start);
  let release;
  let calls = 0;
  const delayed = new Proxy(context.persistence, {
    get(target, key) {
      if (key !== "commitApprovedImport") return target[key];
      return (...args) => {
        calls += 1;
        return new Promise((resolve, reject) => {
          release = () => target.commitApprovedImport(...args).then(resolve, reject);
        });
      };
    }
  });
  const f = fixture(delayed);
  f.controller.render();
  f.select("Review session ", "session");
  await f.click("Review import");
  const button = f.find("button", "Confirm import");
  button.dispatchEvent(new Event("click"));
  button.dispatchEvent(new Event("click"));
  assert.equal(calls, 1);
  assert.equal(f.controller.isNavigationBlocked(), true);
  release();
  while (f.root.inert) await new Promise((resolve) => setTimeout(resolve, 1));
  assert.match(f.root.textContent, /Completed import/);
});
