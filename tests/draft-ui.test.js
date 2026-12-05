import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createCareerState } from "../src/js/career-state.js";
import { createCareerPersistence } from "../src/js/career-persistence.js";
import { createDraftController } from "../src/js/draft-ui.js";

const timestamp = "2025-04-20T14:30:00.000Z";
const later = "2025-05-01T09:15:00.000Z";

class Element extends EventTarget {
  constructor(tagName = "div") {
    super();
    this.tagName = tagName;
    this.children = [];
    this.value = "";
    this.hidden = false;
    this._text = "";
    this.attributes = new Map();
    this.type = "";
    this.className = "";
  }
  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }
  get textContent() {
    return this._text + this.children.map((child) => child.textContent).join("");
  }
  append(...children) {
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = [...children];
    this._text = "";
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  addEventListener(type, listener) {
    super.addEventListener(type, listener);
  }
  dispatch(type) {
    this.dispatchEvent(new Event(type));
  }
  activateByKeyboard(key) {
    if (this.tagName === "button" && this.type === "button"
      && (key === "Enter" || key === "Space")) {
      this.dispatch("click");
    }
  }
  focus() {}
  isConnected = true;
  open = false;
  tabIndex = 0;
  contains() { return true; }
  close() { this.open = false; }
  showModal() { this.open = true; }
  matches() { return false; }
}

function documentFixture() {
  const elements = new Map();
  for (const id of [
    "draft-editor-dialog", "draft-editor-form", "draft-editor-title",
    "draft-editor-content", "draft-editor-title-error", "draft-editor-status",
    "draft-editor-source", "draft-editor-save", "draft-editor-discard",
    "draft-editor-delete", "draft-delete-dialog", "draft-delete-cancel",
    "draft-delete-confirm", "draft-navigation-dialog", "draft-navigation-status",
    "draft-navigation-save", "draft-navigation-discard", "draft-navigation-continue",
    "saved-drafts-empty", "saved-cv-bullet-list", "saved-cover-letter-list"
  ]) {
    elements.set(`#${id}`, new Element(id));
  }
  return {
    querySelector(selector) {
      return elements.get(selector) ?? null;
    },
    createElement(tagName) {
      return new Element(tagName);
    },
    elements
  };
}

function dialogFixture() {
  let active = null;
  return {
    open(dialog, options) {
      active = { dialog, options };
      dialog.open = true;
    },
    closeAfterMutation() {
      if (active) active.dialog.open = false;
      active = null;
    },
    isOpen: () => active !== null,
    getActive: () => active
  };
}

test("Save as draft creates unsaved UI state and only saves on explicit Save", async () => {
  const state = createCareerState();
  state.addAchievementRecord({
    title: "Build improvement",
    context: "",
    contribution: "Reduced build time",
    actions: [],
    outcome: "",
    potentialImpact: "",
    metrics: [],
    evidence: [],
    employmentId: null
  }, { id: "achievement-1", createdAt: timestamp });
  state.updateAchievementVerificationStatus("achievement-1", "verified", timestamp);

  const document = documentFixture();
  const dialogManager = dialogFixture();
  let nextId = 0;
  const controller = createDraftController({
    document,
    careerState: state,
    dialogManager,
    createId: () => `draft-${++nextId}`,
    now: () => timestamp
  });

  controller.openNew({
    type: "cv_bullet",
    title: "CV bullet — Build improvement",
    content: "- Reduced build time",
    jobId: null,
    sourceAchievementIds: ["achievement-1"],
    invoker: new Element("button")
  });

  assert.equal(state.getDrafts().length, 0);
  assert.equal(controller.isDirty(), true);
  assert.equal(document.elements.get("#draft-editor-title").value,
    "CV bullet — Build improvement");
  assert.equal(document.elements.get("#draft-editor-content").value,
    "- Reduced build time");

  assert.equal(await controller.saveDraft(), true);
  assert.equal(state.getDrafts().length, 1);
  assert.equal(state.getDrafts()[0].type, "cv_bullet");
  assert.equal(state.getDrafts()[0].jobId, null);
  assert.deepEqual(state.getDrafts()[0].sourceAchievementIds, ["achievement-1"]);
});

test("editing an existing draft does not mutate its immutable fields or change source records", () => {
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
  state.createDraft({
    id: "draft-1",
    type: "cover_letter",
    jobId: "job-1",
    title: "Cover letter",
    content: "Original",
    sourceAchievementIds: [],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  const before = structuredClone(state.getSnapshot());

  const changed = state.updateDraft("draft-1", {
    title: "Revised",
    content: "Revised content"
  }, later);
  assert.equal(changed.id, "draft-1");
  assert.equal(changed.type, "cover_letter");
  assert.equal(changed.jobId, "job-1");
  assert.deepEqual(changed.sourceAchievementIds, []);
  assert.equal(changed.createdAt, timestamp);
  assert.equal(changed.updatedAt, later);
  assert.equal(state.getJobs()[0].title, undefined);
  assert.notDeepEqual(state.getSnapshot(), before);
});

test("app initializes cover-letter Save-as-draft after querying it", () => {
  const source = readFileSync(new URL("../src/js/app.js", import.meta.url), "utf8");
  const declaration = source.indexOf(
    'const coverLetterSaveAsDraft = document.querySelector("#cover-letter-save-as-draft")'
  );
  const listener = source.indexOf(
    "coverLetterSaveAsDraft.addEventListener"
  );
  assert.ok(declaration >= 0);
  assert.ok(listener >= 0);
  assert.ok(declaration < listener);
  assert.match(source, /draftSaveAsDraft\.addEventListener\("click"/);
  assert.match(source, /coverLetterSaveAsDraft\.addEventListener\("click"/);
  assert.match(source, /draftController\.openNew/);
});

test("saved draft entries open their own saved values by mouse and keyboard without persistence", async () => {
  let raw = null;
  let writes = 0;
  const persistence = createCareerPersistence({
    getItem: () => raw,
    setItem: (_key, value) => {
      raw = value;
      writes += 1;
    }
  }, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  const state = persistence.state;
  await state.createJob({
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
  for (const [id, title] of [
    ["achievement-1", "Team Work Achievement"],
    ["achievement-2", "Second Achievement"],
    ["achievement-3", "Cover Letter Achievement"]
  ]) {
    await state.addAchievementRecord({
      title,
      context: "",
      contribution: "Made a measurable contribution",
      actions: [],
      outcome: "",
      potentialImpact: "",
      metrics: [],
      evidence: [],
      employmentId: null
    }, { id, createdAt: timestamp });
    await state.updateAchievementVerificationStatus(id, "verified", timestamp);
  }
  await state.createDraft({
    id: "draft-team-work",
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet — Team Work",
    content: "- Improved team workflows",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  await state.createDraft({
    id: "draft-second",
    type: "cv_bullet",
    jobId: null,
    title: "CV bullet — Second",
    content: "- Built a second solution",
    sourceAchievementIds: ["achievement-2"],
    createdAt: timestamp,
    updatedAt: later
  });
  await state.createDraft({
    id: "draft-cover-letter",
    type: "cover_letter",
    jobId: "job-1",
    title: "Cover letter — Engineer",
    content: "Opening\nRelevant experience",
    sourceAchievementIds: ["achievement-3"],
    createdAt: timestamp,
    updatedAt: later
  });

  const snapshotBeforeOpening = state.getSnapshot();
  const revisionsBeforeOpening = persistence.getRevisions();
  const writesBeforeOpening = writes;
  const document = documentFixture();
  const controller = createDraftController({
    document,
    careerState: state,
    dialogManager: dialogFixture(),
    createId: () => "unused",
    now: () => later
  });
  controller.renderDraftList();

  const cvButtons = document.elements.get("#saved-cv-bullet-list").children;
  const coverButton = document.elements.get("#saved-cover-letter-list").children[0];
  assert.equal(cvButtons.length, 2);
  assert.equal(coverButton.tagName, "button");
  assert.equal(coverButton.type, "button");
  assert.equal(coverButton.getAttribute("aria-label"), "Open draft: Cover letter — Engineer");

  const teamWorkButton = cvButtons.find((button) =>
    button.textContent.includes("CV bullet — Team Work")
  );
  const secondButton = cvButtons.find((button) =>
    button.textContent.includes("CV bullet — Second")
  );
  assert.ok(teamWorkButton);
  assert.ok(secondButton);
  assert.equal(teamWorkButton.tagName, "button");
  assert.equal(teamWorkButton.type, "button");
  assert.equal(teamWorkButton.getAttribute("aria-label"), "Open draft: CV bullet — Team Work");

  teamWorkButton.dispatch("click");
  assert.equal(document.elements.get("#draft-editor-title").value, "CV bullet — Team Work");
  assert.equal(document.elements.get("#draft-editor-content").value, "- Improved team workflows");
  assert.match(document.elements.get("#draft-editor-source").textContent, /Type: CV bullet/);
  assert.match(document.elements.get("#draft-editor-source").textContent,
    /Sources: Team Work Achievement/);

  secondButton.activateByKeyboard("Enter");
  assert.equal(document.elements.get("#draft-editor-title").value, "CV bullet — Second");
  assert.equal(document.elements.get("#draft-editor-content").value, "- Built a second solution");
  assert.match(document.elements.get("#draft-editor-source").textContent,
    /Sources: Second Achievement/);
  assert.doesNotMatch(document.elements.get("#draft-editor-source").textContent,
    /Team Work Achievement/);

  coverButton.activateByKeyboard("Space");
  assert.equal(document.elements.get("#draft-editor-title").value, "Cover letter — Engineer");
  assert.equal(document.elements.get("#draft-editor-content").value,
    "Opening\nRelevant experience");
  assert.match(document.elements.get("#draft-editor-source").textContent,
    /Type: Cover letter/);
  assert.match(document.elements.get("#draft-editor-source").textContent,
    /Job: Engineer at Example/);
  assert.match(document.elements.get("#draft-editor-source").textContent,
    /Sources: Cover Letter Achievement/);

  assert.deepEqual(state.getSnapshot(), snapshotBeforeOpening);
  assert.deepEqual(persistence.getRevisions(), revisionsBeforeOpening);
  assert.equal(writes, writesBeforeOpening);
});

test("draft editor heading and title input use distinct IDs", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /aria-labelledby="draft-editor-heading"/);
  assert.match(html, /<h2 id="draft-editor-heading">Draft editor<\/h2>/);
  assert.equal((html.match(/\bid="draft-editor-title"/g) ?? []).length, 1);
  const draftsViewStart = html.indexOf('data-page-view="drafts"');
  const editorPosition = html.indexOf('id="draft-editor-dialog"');
  const nextViewPosition = html.indexOf('data-page-view="applications"');
  assert.ok(draftsViewStart >= 0);
  assert.ok(editorPosition > draftsViewStart);
  assert.ok(nextViewPosition > editorPosition);
});

function draftNavigationFixture() {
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
  state.createDraft({
    id: "draft-1",
    type: "cover_letter",
    jobId: "job-1",
    title: "Saved cover letter",
    content: "Saved content",
    sourceAchievementIds: [],
    createdAt: timestamp,
    updatedAt: timestamp
  });

  const document = documentFixture();
  let controller;
  let destination = null;
  let currentView = "drafts";
  function renderRoute(viewName) {
    currentView = viewName;
    if (viewName !== "drafts") {
      controller.closeEditor();
    } else {
      controller.renderDraftList();
    }
  }
  const navigation = {
    completePendingNavigation() {
      renderRoute(destination);
      destination = null;
    },
    continueEditing() {
      destination = null;
    }
  };
  controller = createDraftController({
    document,
    careerState: state,
    dialogManager: dialogFixture(),
    createId: () => "unused",
    getNavigation: () => navigation,
    now: () => later
  });
  controller.renderDraftList();

  return {
    state,
    document,
    controller,
    get currentView() {
      return currentView;
    },
    requestNavigation(viewName) {
      destination = viewName;
      return controller.requestNavigation(viewName);
    },
    renderRoute
  };
}

test("Save and Discard navigation hide the editor and returning shows the draft list", async () => {
  const saved = draftNavigationFixture();
  saved.controller.openEditor(saved.state.getDrafts()[0]);
  saved.document.elements.get("#draft-editor-title").value = "Updated title";
  saved.document.elements.get("#draft-editor-content").value = "Updated content";
  assert.equal(saved.requestNavigation("dashboard"), false);
  saved.document.elements.get("#draft-navigation-save").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(saved.currentView, "dashboard");
  assert.equal(saved.document.elements.get("#draft-editor-dialog").hidden, true);
  assert.equal(saved.state.getDrafts()[0].content, "Updated content");

  saved.renderRoute("drafts");
  assert.equal(saved.document.elements.get("#draft-editor-dialog").hidden, true);
  assert.equal(saved.document.elements.get("#saved-cover-letter-list").children.length, 1);
  assert.equal(saved.document.elements.get("#draft-editor-title").value, "");

  const discarded = draftNavigationFixture();
  discarded.controller.openEditor(discarded.state.getDrafts()[0]);
  discarded.document.elements.get("#draft-editor-content").value = "Unsaved content";
  assert.equal(discarded.requestNavigation("achievements"), false);
  discarded.document.elements.get("#draft-navigation-discard").dispatch("click");
  assert.equal(discarded.currentView, "achievements");
  assert.equal(discarded.document.elements.get("#draft-editor-dialog").hidden, true);
  assert.equal(discarded.state.getDrafts()[0].content, "Saved content");
});

test("Continue editing keeps the Draft editor and unsaved content visible", () => {
  const fixture = draftNavigationFixture();
  fixture.controller.openEditor(fixture.state.getDrafts()[0]);
  fixture.document.elements.get("#draft-editor-content").value = "Unsaved content";
  assert.equal(fixture.requestNavigation("dashboard"), false);
  assert.equal(fixture.document.elements.get("#draft-navigation-dialog").open, true);
  fixture.document.elements.get("#draft-navigation-continue").dispatch("click");

  assert.equal(fixture.currentView, "drafts");
  assert.equal(fixture.document.elements.get("#draft-editor-dialog").hidden, false);
  assert.equal(fixture.document.elements.get("#draft-editor-content").value, "Unsaved content");
});

test("direct Discard changes restores a saved draft without closing the editor", () => {
  const fixture = draftNavigationFixture();
  fixture.controller.openEditor(fixture.state.getDrafts()[0]);
  fixture.document.elements.get("#draft-editor-content").value = "Unsaved content";
  fixture.document.elements.get("#draft-editor-discard").dispatch("click");

  assert.equal(fixture.document.elements.get("#draft-editor-dialog").hidden, false);
  assert.equal(fixture.document.elements.get("#draft-editor-title").value, "Saved cover letter");
  assert.equal(fixture.document.elements.get("#draft-editor-content").value, "Saved content");
  assert.equal(fixture.controller.isDirty(), false);
});

test("route renderer closes the editor when leaving Application Drafts", () => {
  const source = readFileSync(new URL("../src/js/app.js", import.meta.url), "utf8");
  assert.match(source, /if \(viewName !== "drafts"\) \{\s*draftController\.closeEditor\(\);\s*\}/);
});

test("failed Save keeps the existing draft editor and unsaved text", async () => {
  const draft = {
    id: "draft-1",
    type: "cv_bullet",
    jobId: "job-1",
    title: "Original",
    content: "Original content",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const careerState = {
    getDrafts: () => [draft],
    getAchievementRecords: () => [{
      id: "achievement-1",
      title: "Achievement"
    }],
    getJobs: () => [],
    updateDraft: async () => {
      throw new Error("synthetic write failure");
    }
  };
  const document = documentFixture();
  const controller = createDraftController({
    document,
    careerState,
    dialogManager: dialogFixture(),
    createId: () => "unused",
    now: () => later
  });
  controller.openEditor(draft, new Element("button"));
  document.elements.get("#draft-editor-title").value = "Unsaved title";
  document.elements.get("#draft-editor-content").value = "Unsaved content";
  const saved = await controller.saveDraft();
  assert.equal(saved, false);
  assert.equal(document.elements.get("#draft-editor-title").value, "Unsaved title");
  assert.equal(document.elements.get("#draft-editor-content").value, "Unsaved content");
  assert.match(document.elements.get("#draft-editor-status").textContent,
    /synthetic write failure/);
});

test("delete confirmation cancel and confirm preserve or remove only the selected draft", async () => {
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
  state.createDraft({
    id: "draft-1",
    type: "cover_letter",
    jobId: "job-1",
    title: "First",
    content: "One",
    sourceAchievementIds: [],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  state.createDraft({
    id: "draft-2",
    type: "cover_letter",
    jobId: "job-1",
    title: "Second",
    content: "Two",
    sourceAchievementIds: [],
    createdAt: timestamp,
    updatedAt: timestamp
  });
  const document = documentFixture();
  const dialogManager = dialogFixture();
  const deleteDraft = state.deleteDraft.bind(state);
  state.deleteDraft = async (id) => deleteDraft(id);
  const controller = createDraftController({
    document,
    careerState: state,
    dialogManager,
    createId: () => "unused",
    now: () => later
  });
  controller.renderDraftList();
  const first = state.getDrafts().find((draft) => draft.id === "draft-1");
  controller.openEditor(first, new Element("button"));

  document.elements.get("#draft-editor-delete").dispatch("click");
  const deleteDialog = document.elements.get("#draft-delete-dialog");
  assert.equal(deleteDialog.open, true);
  document.elements.get("#draft-delete-cancel").dispatch("click");
  assert.equal(deleteDialog.open, false);
  assert.equal(state.getDrafts().length, 2);

  document.elements.get("#draft-editor-delete").dispatch("click");
  document.elements.get("#draft-delete-confirm").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(state.getDrafts().map((draft) => draft.id), ["draft-2"]);
});

test("missing Job and Achievement sources are displayed without deleting drafts", () => {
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
  state.createDraft({
    id: "draft-1",
    type: "cover_letter",
    jobId: "job-1",
    title: "Cover letter",
    content: "Saved content",
    sourceAchievementIds: ["achievement-1"],
    createdAt: timestamp,
    updatedAt: timestamp
  });

  state.deleteJob("job-1");
  state.deleteAchievementRecord("achievement-1");
  const draft = state.getDrafts()[0];

  const document = documentFixture();
  const controller = createDraftController({
    document,
    careerState: state,
    dialogManager: dialogFixture(),
    createId: () => "unused",
    now: () => later
  });
  controller.openEditor(draft, new Element("button"));
  assert.match(
    document.elements.get("#draft-editor-source").textContent,
    /Job unavailable \(job-1\)/
  );
  assert.match(
    document.elements.get("#draft-editor-source").textContent,
    /Unavailable Achievement \(achievement-1\)/
  );
  assert.equal(state.getDrafts()[0].content, "Saved content");
  assert.deepEqual(state.getDrafts()[0].sourceAchievementIds, ["achievement-1"]);
});
