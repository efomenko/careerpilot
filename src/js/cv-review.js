import { equalJson } from "./snapshot-writer.js";

const fields = {
  profile: ["fullName", "headline", "summary", "skills"],
  employment: ["employer", "roleTitle", "startDate", "endDate", "isCurrent", "responsibilities"],
  education: ["institution", "qualification", "fieldOfStudy", "startDate", "endDate", "isCurrent"],
  certification: ["name", "issuer", "issuedDate", "expirationDate", "credentialId", "credentialUrl"],
  skill: ["value"],
  achievement: ["title", "context", "contribution", "actions", "outcome", "potentialImpact", "metrics"]
};
const structured = new Set(["skills", "startDate", "endDate", "issuedDate", "expirationDate",
  "isCurrent", "responsibilities", "actions", "metrics"]);
const collections = {
  employment: "employmentRecords", education: "educationRecords",
  certification: "certificationRecords", achievement: "achievementRecords"
};
const labels = {
  profile: "Profile", employment: "Employment", education: "Education",
  certification: "Certification", skill: "Skills", achievement: "Achievements"
};

function present(value) {
  return value !== undefined && value !== null
    && (typeof value !== "string" || value.trim() !== "")
    && (!Array.isArray(value) || value.length > 0)
    && (typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 0);
}

function describe(value) {
  if (value === undefined) return "(not supplied)";
  if (typeof value === "string") return value || "(empty)";
  return JSON.stringify(value);
}

function fieldLabel(field) {
  const spaced = field.replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced[0].toUpperCase() + spaced.slice(1);
}

export function getMergeComparison(candidate, target) {
  if (candidate.category === "skill") {
    return [{ field: "skills", existing: target.skills, reviewed: candidate.reviewedData.value,
      skill: true, exact: target.skills.includes(candidate.reviewedData.value) }];
  }
  return fields[candidate.category].filter((field) => present(candidate.reviewedData[field])
    && !equalJson(candidate.reviewedData[field], target[field]))
    .map((field) => ({
      field, existing: target[field], reviewed: candidate.reviewedData[field],
      conflict: present(target[field])
    }));
}

export function createCvReviewController({ document, persistence, now = () => new Date().toISOString() }) {
  const root = document.querySelector("#cv-review-content");
  const message = document.querySelector("#cv-review-message");
  let sessionId = null;
  let category = "profile";
  let candidateId = null;
  let dirty = false;
  let pending = false;
  let displayed = null;
  let comparison = null;
  let targetSelect = null;
  let currentCandidate = null;
  let editorValues = new Map();
  let choiceControls = new Map();

  function node(tag, text, parent) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (parent) parent.append(element);
    return element;
  }

  function button(text, parent, action) {
    const element = node("button", text, parent);
    element.type = "button";
    element.addEventListener("click", action);
    return element;
  }

  function notice(text) {
    message.textContent = text;
  }

  function reviewable(session) {
    return ["ready_for_review", "review_in_progress"].includes(session.status) && now() < session.expiresAt;
  }

  function guardDirty() {
    if (!dirty) return false;
    notice("Save or discard your unsaved edits before switching review items.");
    return true;
  }

  function failure(error) {
    if (error?.status === "stale" || error?.status === "stale-review") {
      return "Data changed in another tab. Copy your unsaved edits, then reload before retrying.";
    }
    if (error?.status === "coordination-unavailable" || error?.status === "coordination-failed") {
      return "Saving requires an available browser lock in a secure context. Check your browser and retry.";
    }
    if (error?.status === "save-failed") return "Saving failed. Check local storage and retry.";
    return "The review could not be saved. Check that the session is available and has not expired, then retry.";
  }

  async function save(action, success, after) {
    if (pending) return;
    pending = true;
    root.setAttribute("aria-busy", "true");
    root.inert = true;
    try {
      await action();
      notice(success);
      root.inert = false;
      if (after) after();
    } catch (error) {
      notice(failure(error));
    } finally {
      pending = false;
      root.inert = false;
      root.removeAttribute("aria-busy");
    }
  }

  function targets(snapshot, candidate) {
    return candidate.category === "skill" || candidate.category === "profile"
      ? [snapshot.profile].filter(Boolean) : snapshot[collections[candidate.category]];
  }

  function showComparison() {
    comparison.replaceChildren();
    choiceControls = new Map();
    displayed = null;
    if (!targetSelect.value) return;
    const snapshot = persistence.state.getSnapshot();
    const target = targets(snapshot, currentCandidate).find((item) => item.id === targetSelect.value);
    if (!target) {
      notice("The selected target is no longer available. Choose another target.");
      return;
    }
    displayed = { target, careerRevision: persistence.getRevisions().careerRevision };
    const differences = getMergeComparison(currentCandidate, target);
    if (!differences.length) node("p", "No non-empty reviewed fields differ from the target.", comparison);
    for (const item of differences) {
      const group = node("fieldset", undefined, comparison);
      node("legend", fieldLabel(item.field), group);
      node("p", `Existing: ${describe(item.existing)}`, group);
      node("p", `Reviewed: ${describe(item.reviewed)}`, group);
      if (!item.conflict && !item.skill) {
        node("p", "The reviewed value will fill the empty target field.", group);
        choiceControls.set(item.field, { value: "reviewed" });
        continue;
      }
      const label = node("label", "Choose which value to keep ", group);
      const select = node("select", undefined, label);
      node("option", "Choose a value", select).value = "";
      if (!item.skill || item.exact) node("option", "Keep existing", select).value = "existing";
      node("option", item.skill ? "Add reviewed skill" : "Use reviewed", select).value = "reviewed";
      choiceControls.set(item.field, select);
    }
  }

  function showSources(candidate) {
    node("h4", "Source excerpts", root);
    let hasSources = false;
    for (const [field, sources] of Object.entries(candidate.fieldProvenance)) {
      for (const source of sources) {
        hasSources = true;
        node("p", `${field} (${source.associationStatus}): ${source.excerpt}`, root);
      }
    }
    if (!hasSources) node("p", "No source excerpts are available.", root);
  }

  function renderCandidate(candidate, session, focusHeading) {
    currentCandidate = candidate;
    targetSelect = null;
    editorValues = new Map();
    const heading = node("h3", `Candidate: ${candidate.reviewStatus}`, root);
    heading.tabIndex = -1;
    if (focusHeading) heading.focus();
    node("p", `Validation: ${candidate.validation.status}`, root);
    for (const kind of ["errors", "warnings"]) {
      for (const finding of candidate.validation[kind]) node("p", `${kind === "errors" ? "Error" : "Warning"}: ${finding.message}`, root);
    }
    if (!candidate.reviewedData || typeof candidate.reviewedData !== "object" || Array.isArray(candidate.reviewedData)) {
      node("p", "This candidate has malformed review data and cannot be edited here.", root);
      showSources(candidate);
      button("Skip", root, () => {
        void save(() => persistence.state.decideImportCandidate(session.id, { candidateId: candidate.id, action: "skip" }, now()),
          "Decision saved. No career data has been imported.", render);
      });
      return;
    }
    const form = node("form", undefined, root);
    node("p", 'Editing resets the decision. Structured fields use JSON: date {"value":"2020","precision":"year"}, unknown date null, list ["item"], or true/false.', form);
    if (candidate.category === "achievement") {
      node("p", 'Metric example: [{"name":"Time","value":10,"unit":"hours","basis":"measured"}].', form);
    }
    for (const field of fields[candidate.category]) {
      const label = node("label", fieldLabel(field), form);
      const input = node("textarea", undefined, label);
      input.rows = structured.has(field) ? 2 : 1;
      const value = candidate.reviewedData[field];
      input.value = value === undefined ? "" : structured.has(field) ? JSON.stringify(value) : String(value);
      input.addEventListener("input", () => { dirty = true; editorValues.get(field).changed = true; });
      editorValues.set(field, { input, changed: false });
    }
    const saveButton = node("button", "Save edits", form);
    saveButton.type = "submit";
    button("Discard edits", form, () => { dirty = false; notice("Edits discarded."); render(); });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!dirty) { notice("There are no edits to save."); return; }
      const data = structuredClone(candidate.reviewedData);
      for (const [field, editor] of editorValues) {
        if (!editor.changed) continue;
        if (structured.has(field)) {
          try { data[field] = JSON.parse(editor.input.value); }
          catch { notice(`Enter valid JSON for ${fieldLabel(field)}; your edits have not been saved.`); return; }
        } else data[field] = editor.input.value;
      }
      void save(() => persistence.state.updateImportCandidate(session.id, candidate.id, data, candidate.validation, now()),
        "Edits saved. Review this candidate again.", () => { dirty = false; render(); });
    });

    showSources(candidate);

    node("h4", "Possible duplicates", root);
    if (!candidate.possibleDuplicates.length) node("p", "No duplicate suggestions.", root);
    for (const suggestion of candidate.possibleDuplicates) {
      const item = node("div", undefined, root);
      node("p", `${suggestion.matchLevel}: ${suggestion.similaritySignals.join(", ")}; Existing record ID: ${suggestion.targetRecordId}`, item);
      button("Dismiss suggestion", item, () => {
        if (guardDirty()) return;
        void save(() => persistence.state.dismissImportDuplicateSuggestion(session.id, candidate.id, suggestion.targetRecordId, now()),
          "Suggestion dismissed.", render);
      });
    }

    node("h4", "Review decision", root);
    let acknowledgement;
    if (candidate.validation.status === "warning") {
      const label = node("label", undefined, root);
      acknowledgement = node("input", undefined, label);
      acknowledgement.type = "checkbox";
      label.append(document.createTextNode(" I acknowledge the warnings for this decision."));
    }
    const options = () => ({ acknowledgeWarnings: acknowledgement?.checked === true });
    const decide = (action) => {
      if (guardDirty()) return;
      if (action !== "skip" && candidate.validation.status === "invalid") {
        notice("Fix validation errors before adding or merging; you can still skip.");
        return;
      }
      if (action !== "skip" && candidate.validation.status === "warning" && !acknowledgement?.checked) {
        notice("Acknowledge the warnings before adding or merging.");
        return;
      }
      void save(() => persistence.state.decideImportCandidate(session.id, { candidateId: candidate.id, action }, now(), options()),
        "Decision saved. No career data has been imported.", render);
    };
    button("Add", root, () => decide("add"));
    button("Skip", root, () => decide("skip"));

    const targetLabel = node("label", "Merge target ", root);
    targetSelect = node("select", undefined, targetLabel);
    node("option", "Choose an existing target", targetSelect).value = "";
    const snapshot = persistence.state.getSnapshot();
    for (const target of targets(snapshot, candidate)) {
      const summary = target.fullName ?? target.employer ?? target.institution ?? target.name ?? target.title ?? target.id;
      node("option", `${summary} (${target.id})`, targetSelect).value = target.id;
    }
    comparison = node("div", undefined, root);
    targetSelect.addEventListener("change", showComparison);
    button("Save merge decision", root, async () => {
      if (pending || guardDirty()) return;
      if (candidate.validation.status === "invalid") { notice("Fix validation errors before merging."); return; }
      if (candidate.validation.status === "warning" && !acknowledgement?.checked) {
        notice("Acknowledge the warnings before merging."); return;
      }
      if (!displayed) { notice("Choose an existing merge target."); return; }
      const fieldChoices = {};
      for (const [field, control] of choiceControls) {
        if (!control.value) { notice(`Choose a value for ${fieldLabel(field)}.`); return; }
        fieldChoices[field] = control.value;
      }
      const decision = { candidateId: candidate.id, action: "merge", targetRecordId: displayed.target.id, fieldChoices };
      pending = true;
      root.setAttribute("aria-busy", "true");
      root.inert = true;
      try {
        await persistence.decideReviewedImportMerge(session.id, decision, now(), options(), displayed);
        notice("Merge decision saved. No career data has been imported.");
        root.inert = false;
        render();
      } catch (error) {
        if (error?.status === "stale" || error?.status === "stale-review") {
          try {
            const result = await persistence.refreshReviewSnapshot();
            if (result.status !== "refreshed") throw new Error("Refresh unavailable.");
            const selected = targetSelect.value;
            const refreshedSession = persistence.state.getImportSession(session.id);
            if (!refreshedSession.candidates.some((item) => item.id === candidate.id)
              || !reviewable(refreshedSession) || refreshedSession.status !== "review_in_progress") {
              throw new Error("Session unavailable.");
            }
            root.inert = false;
            render();
            if (!targetSelect) throw new Error("Candidate unavailable.");
            targetSelect.value = selected;
            showComparison();
            notice(targetSelect.value
              ? "Data changed. The comparison has been refreshed; review and confirm again."
              : "The target is no longer available. Choose another target and review it.");
          } catch {
            displayed = null;
            notice("The comparison could not be refreshed. Check storage and reload before reviewing again.");
          }
        } else notice(failure(error));
      } finally {
        pending = false;
        root.inert = false;
        root.removeAttribute("aria-busy");
      }
    });
  }

  function render(focus = "candidate") {
    root.replaceChildren();
    targetSelect = null;
    displayed = null;
    if (persistence.getStatus().persistentWarning) {
      node("p", "Review is unavailable because local storage could not be safely loaded.", root);
      return;
    }
    let sessions;
    try {
      sessions = persistence.state.getImportSessions()
        .map((session) => persistence.state.getImportSession(session.id)).filter(reviewable);
    }
    catch { node("p", "Review sessions could not be loaded. Check local storage and reload.", root); return; }
    if (!sessions.length) {
      node("p", "No reviewable sessions are available. Upload preview does not create review candidates.", root);
      return;
    }
    if (!sessions.some((session) => session.id === sessionId)) {
      sessionId = null;
      candidateId = null;
    }
    const sessionLabel = node("label", "Review session ", root);
    const sessionSelect = node("select", undefined, sessionLabel);
    node("option", "Choose a session", sessionSelect).value = "";
    for (const session of sessions) node("option", `${session.sourceDocument.fileName} (${session.createdAt})`, sessionSelect).value = session.id;
    sessionSelect.value = sessionId ?? "";
    sessionSelect.addEventListener("change", () => {
      if (guardDirty()) { sessionSelect.value = sessionId ?? ""; return; }
      sessionId = sessionSelect.value || null;
      candidateId = null;
      notice("");
      render("category");
    });
    if (!sessionId) return;
    let session;
    try { session = persistence.state.getImportSession(sessionId); }
    catch { node("p", "This session is invalid or unavailable. Check local storage.", root); return; }
    if (session.status === "ready_for_review") {
      const start = button("Start review", root, () => {
        void save(() => persistence.state.transitionImportSession(session.id, "review_in_progress", now()),
          "Review started.", render);
      });
      if (focus === "category") start.focus();
      return;
    }
    node("p", "Review decisions are saved locally. Partial review does not permit import.", root);
    const categories = node("div", undefined, root);
    categories.className = "cv-review-categories";
    let activeCategoryButton;
    for (const key of Object.keys(fields)) {
      const count = session.candidates.filter((candidate) => candidate.category === key).length;
      const control = button(`${labels[key]} (${count})`, categories, () => {
        if (guardDirty()) return;
        category = key;
        candidateId = null;
        notice("");
        render("category");
      });
      control.setAttribute("aria-pressed", String(key === category));
      if (key === category) activeCategoryButton = control;
    }
    if (focus === "category") activeCategoryButton.focus();
    const candidates = session.candidates.filter((item) => item.category === category);
    node("h2", labels[category], root);
    if (!candidates.length) { node("p", "No candidates in this category.", root); return; }
    for (const [index, candidate] of candidates.entries()) {
      button(`Candidate ${index + 1}: ${candidate.reviewStatus}`, root, () => {
        if (guardDirty()) return;
        candidateId = candidate.id;
        notice("");
        render("candidate");
      });
    }
    const candidate = candidates.find((item) => item.id === candidateId);
    if (candidate) renderCandidate(candidate, session, focus === "candidate");
  }

  return { render, isNavigationBlocked: () => pending || guardDirty() };
}
