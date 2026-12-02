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
  const controller = createCvReviewController({ document, persistence, now });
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

test("invalid candidates can be skipped and warning candidates require acknowledgement", async () => {
  const warning = { status: "warning", errors: [], warnings: [{ code: "external", message: "Review this." }] };
  const context = await setup({ candidates: [candidate("skill", { value: "" }), candidate("achievement", values.achievement, warning)] });
  const f = fixture(context.persistence);
  await open(f, "skill");
  await f.click("Add");
  assert.match(f.message.textContent, /validation errors/);
  await f.click("Skip");
  assert.equal(context.persistence.state.getImportSession("session").candidates[0].reviewStatus, "rejected");
  await f.click("Achievements (1)");
  await f.click("Candidate 1: pending");
  assert.match(f.root.textContent, /Review this/);
  await f.click("Add");
  assert.match(f.message.textContent, /Acknowledge/);
  descendants(f.root).find((item) => item.tagName === "input" && item.type === "checkbox").checked = true;
  await f.click("Add");
  assert.equal(context.persistence.state.getImportSession("session").candidates[1].reviewStatus, "accepted");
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
