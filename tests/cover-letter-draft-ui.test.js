import assert from "node:assert/strict";
import test from "node:test";
import { createCareerPersistence } from "../src/js/career-persistence.js";
import { createCoverLetterDraftController } from "../src/js/cover-letter-draft-ui.js";

const timestamp = "2025-04-20T14:30:00.000Z";

class Element extends EventTarget {
  constructor(tagName) {
    super();
    this.tagName = tagName;
    this.children = [];
    this.attributes = new Map();
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this._text = "";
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
  addEventListener(type, listener) {
    super.addEventListener(type, listener);
  }
  dispatch(type) {
    this.dispatchEvent(new Event(type));
  }
}

function createDocument() {
  const elements = new Map();
  const names = [
    "cover-letter-job-select",
    "cover-letter-achievement-list",
    "cover-letter-generate-button",
    "cover-letter-preview-status",
    "cover-letter-preview",
    "cover-letter-preview-content"
  ];
  names.forEach((name) => elements.set(`#${name}`, new Element(name)));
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

function descendants(element) {
  return [element, ...element.children.flatMap(descendants)];
}

test("Application Drafts cover-letter UI starts unselected and renders verified-only selection safely", async () => {
  let raw = null;
  const storage = {
    getItem: () => raw,
    setItem: (_key, value) => { raw = value; }
  };
  const persistence = createCareerPersistence(storage, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });

  await persistence.state.createProfile({
    fullName: "Example Person",
    headline: "Engineer",
    summary: "Builds systems.",
    skills: ["Testing"]
  }, { id: "profile-1", createdAt: timestamp });
  await persistence.state.createJob({
    id: "job-1",
    company: "<img src=x onerror=alert(1)>",
    roleTitle: "Engineer",
    description: "",
    sourceUrl: "",
    notes: "",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp
  });
  await persistence.state.addEmploymentRecord({
    employer: "Example Firm",
    roleTitle: "Developer",
    startDate: { value: "2020", precision: "year" },
    endDate: null,
    isCurrent: true,
    responsibilities: ["Built tools"]
  }, { id: "employment-1", createdAt: timestamp });
  await persistence.state.addAchievementRecord({
    title: "Verified achievement",
    context: "",
    contribution: "Reduced build time",
    actions: [],
    outcome: "Cut build time by half.",
    potentialImpact: "Not for the letter",
    metrics: [],
    evidence: [],
    employmentId: null
  }, { id: "achievement-verified", createdAt: timestamp });
  await persistence.state.updateAchievementVerificationStatus(
    "achievement-verified",
    "verified",
    "2025-04-21T14:30:00.000Z"
  );
  await persistence.state.addAchievementRecord({
    title: "Unverified achievement",
    context: "",
    contribution: "Needs confirmation",
    actions: [],
    outcome: "",
    potentialImpact: "",
    metrics: [],
    evidence: [],
    employmentId: null
  }, { id: "achievement-unverified", createdAt: timestamp });
  await persistence.state.createRequirement({
    id: "requirement-1",
    jobId: "job-1",
    description: "Build systems",
    category: "skill",
    importance: "mandatory",
    createdAt: timestamp,
    updatedAt: timestamp
  });
  await persistence.state.createAchievementMapping({
    id: "mapping-1",
    requirementId: "requirement-1",
    achievementId: "achievement-verified",
    createdAt: timestamp,
    updatedAt: timestamp
  });

  const document = createDocument();
  const controller = createCoverLetterDraftController({
    document,
    careerState: persistence.state
  });
  controller.render();

  const els = document.elements;
  const jobSelect = els.get("#cover-letter-job-select");
  const achievementList = els.get("#cover-letter-achievement-list");
  const generateButton = els.get("#cover-letter-generate-button");
  const preview = els.get("#cover-letter-preview");
  const previewContent = els.get("#cover-letter-preview-content");

  assert.equal(jobSelect.children.length, 2);
  const achievementCheckboxes = descendants(achievementList)
    .filter((element) => element.tagName === "input");
  assert.equal(achievementCheckboxes.length, 2);
  assert.equal(achievementCheckboxes[0].checked, false);
  assert.equal(achievementCheckboxes[1].checked, false);
  assert.equal(achievementCheckboxes[0].disabled, false);
  assert.equal(achievementCheckboxes[1].disabled, true);

  jobSelect.value = "job-1";
  jobSelect.dispatch("change");
  achievementCheckboxes[0].checked = true;
  achievementCheckboxes[0].dispatch("change");
  achievementCheckboxes[1].checked = true;
  achievementCheckboxes[1].dispatch("change");

  const beforeSnapshot = persistence.state.getSnapshot();
  const beforeRevisions = persistence.getRevisions();
  generateButton.dispatch("click");

  const result = controller.getPreviewResult();
  assert.equal(result.status, "available");
  assert.equal(result.jobId, "job-1");
  assert.equal(preview.hidden, false);
  assert.match(previewContent.textContent, /<img src=x onerror=alert\(1\)>/);
  assert.equal(previewContent.children.length, 10);
  assert.match(previewContent.textContent, /Supporting Achievements: Verified achievement/);
  assert.doesNotMatch(previewContent.textContent, /Unverified achievement/);
  assert.deepEqual(persistence.state.getSnapshot(), beforeSnapshot);
  assert.deepEqual(persistence.getRevisions(), beforeRevisions);

  const freshDocument = createDocument();
  const freshController = createCoverLetterDraftController({
    document: freshDocument,
    careerState: persistence.state
  });
  freshController.render();
  assert.equal(freshDocument.elements.get("#cover-letter-preview").hidden, true);
  assert.equal(freshController.getPreviewResult(), null);
});

test("cover-letter UI handles no Jobs and no Achievements", () => {
  const raw = null;
  const persistence = createCareerPersistence({
    getItem: () => raw,
    setItem: () => {}
  }, {
    locks: { request: (_name, _options, callback) => callback() },
    secureContext: true
  });
  const document = createDocument();
  const controller = createCoverLetterDraftController({
    document,
    careerState: persistence.state
  });
  controller.render();

  assert.equal(document.elements.get("#cover-letter-job-select").children.length, 1);
  assert.equal(document.elements.get("#cover-letter-generate-button").disabled, true);
  assert.match(
    document.elements.get("#cover-letter-achievement-list").textContent,
    /No Achievements/
  );
});
