import { validateDraftRecord } from "./draft-model.js";

export function createDraftController({
  document,
  careerState,
  dialogManager,
  createId,
  getNavigation,
  now = () => new Date().toISOString()
}) {
  if (!document || !careerState || !dialogManager
    || typeof createId !== "function" || typeof now !== "function") {
    throw new TypeError("Draft UI requires document, career state, dialog manager, ID and clock.");
  }

  const editorDialog = document.querySelector("#draft-editor-dialog");
  const editorForm = document.querySelector("#draft-editor-form");
  const editorTitle = document.querySelector("#draft-editor-title");
  const editorContent = document.querySelector("#draft-editor-content");
  const editorTitleError = document.querySelector("#draft-editor-title-error");
  const editorStatus = document.querySelector("#draft-editor-status");
  const editorSource = document.querySelector("#draft-editor-source");
  const saveButton = document.querySelector("#draft-editor-save");
  const discardButton = document.querySelector("#draft-editor-discard");
  const deleteButton = document.querySelector("#draft-editor-delete");
  const emptyState = document.querySelector("#saved-drafts-empty");
  const cvList = document.querySelector("#saved-cv-bullet-list");
  const coverList = document.querySelector("#saved-cover-letter-list");
  const deleteDialog = document.querySelector("#draft-delete-dialog");
  const deleteCancel = document.querySelector("#draft-delete-cancel");
  const deleteConfirm = document.querySelector("#draft-delete-confirm");
  const navigationDialog = document.querySelector("#draft-navigation-dialog");
  const navigationStatus = document.querySelector("#draft-navigation-status");
  const navigationSave = document.querySelector("#draft-navigation-save");
  const navigationDiscard = document.querySelector("#draft-navigation-discard");
  const navigationContinue = document.querySelector("#draft-navigation-continue");

  let activeDraft = null;
  let baseline = null;
  let pendingNavigationView = null;

  function setError(message) {
    editorStatus.textContent = message;
  }

  function continuePendingNavigation() {
    if (typeof getNavigation === "function") {
      const navigation = getNavigation();
      navigation?.completePendingNavigation();
    }
  }

  function isDirty() {
    if (!activeDraft) return false;
    const title = typeof editorTitle.value === "string"
      ? editorTitle.value.trim()
      : "";
    const content = editorContent.value ?? "";
    if (!baseline) return true;
    return title !== baseline.title || content !== baseline.content;
  }

  function restoreBaseline() {
    if (!baseline) {
      activeDraft = null;
      editorTitle.value = "";
      editorContent.value = "";
      return;
    }
    activeDraft = { ...baseline, sourceAchievementIds: [...baseline.sourceAchievementIds] };
    editorTitle.value = baseline.title;
    editorContent.value = baseline.content;
  }

  function renderSource() {
    if (!activeDraft) {
      editorSource.textContent = "";
      return;
    }
    const achievementIds = activeDraft.sourceAchievementIds;
    const achievements = careerState.getAchievementRecords();
    const sourceNames = achievementIds.map((id) => {
      const record = achievements.find((item) => item.id === id);
      return record ? record.title : `Unavailable Achievement (${id})`;
    });
    const parts = [`Type: ${activeDraft.type === "cv_bullet" ? "CV bullet" : "Cover letter"}`];
    if (activeDraft.jobId) {
      const job = careerState.getJobs().find((item) => item.id === activeDraft.jobId);
      parts.push(job ? `Job: ${job.roleTitle} at ${job.company}` : `Job unavailable (${activeDraft.jobId})`);
    }
    parts.push(`Sources: ${sourceNames.join(", ")}`);
    editorSource.textContent = parts.join("\n");
  }

  async function saveDraft() {
    const title = typeof editorTitle.value === "string"
      ? editorTitle.value.trim()
      : "";
    if (!title) {
      editorTitleError.textContent = "Enter a title.";
      editorTitleError.hidden = false;
      setError("The draft was not saved. Enter a title.");
      return false;
    }
    editorTitleError.hidden = true;

    const content = editorContent.value ?? "";
    const at = now();
    try {
      if (!baseline) {
        const draft = {
          id: createId(),
          type: activeDraft.type,
          jobId: activeDraft.jobId,
          title,
          content,
          sourceAchievementIds: [...activeDraft.sourceAchievementIds],
          createdAt: at,
          updatedAt: at
        };
        const saved = await careerState.createDraft(draft);
        baseline = { ...saved, sourceAchievementIds: [...saved.sourceAchievementIds] };
        activeDraft = { ...baseline, sourceAchievementIds: [...baseline.sourceAchievementIds] };
        editorTitle.value = baseline.title;
        editorContent.value = baseline.content;
        deleteButton.hidden = false;
        setError("Draft saved.");
        renderDraftList();
        return true;
      }

      if (title === baseline.title && content === baseline.content) {
        setError("No changes to save.");
        return true;
      }

      const saved = await careerState.updateDraft(baseline.id, {
        title,
        content
      }, at);
      baseline = { ...saved, sourceAchievementIds: [...saved.sourceAchievementIds] };
      activeDraft = { ...baseline, sourceAchievementIds: [...baseline.sourceAchievementIds] };
      editorTitle.value = baseline.title;
      editorContent.value = baseline.content;
      setError("Draft saved.");
      renderDraftList();
      return true;
    } catch (error) {
      setError(error?.message || "The draft could not be saved.");
      return false;
    }
  }

  function openEditor(draft, invoker) {
    baseline = draft
      ? { ...draft, sourceAchievementIds: [...draft.sourceAchievementIds] }
      : null;
    activeDraft = baseline
      ? { ...baseline, sourceAchievementIds: [...baseline.sourceAchievementIds] }
      : null;
    editorTitleError.hidden = true;
    editorStatus.textContent = "";
    editorTitle.value = baseline?.title ?? "";
    editorContent.value = baseline?.content ?? "";
    deleteButton.hidden = !baseline;
    renderSource();
    editorDialog.hidden = false;
    editorTitle.focus();
  }

  function closeEditor() {
    editorDialog.hidden = true;
    activeDraft = null;
    baseline = null;
    editorTitle.value = "";
    editorContent.value = "";
    editorTitleError.hidden = true;
    editorStatus.textContent = "";
    editorSource.textContent = "";
    deleteButton.hidden = true;
  }

  function openNew({ type, title, content, jobId, sourceAchievementIds, invoker }) {
    const draft = {
      id: "",
      type,
      jobId,
      title,
      content,
      sourceAchievementIds: [...sourceAchievementIds],
      createdAt: "",
      updatedAt: ""
    };
    baseline = null;
    activeDraft = draft;
    editorTitleError.hidden = true;
    editorStatus.textContent = "Unsaved draft";
    editorTitle.value = title;
    editorContent.value = content;
    deleteButton.hidden = true;
    renderSource();
    editorDialog.hidden = false;
    editorTitle.focus();
  }

  function renderDraftList() {
    const drafts = [...careerState.getDrafts()].sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt)
    );
    cvList.replaceChildren();
    coverList.replaceChildren();
    emptyState.hidden = drafts.length > 0;

    for (const draft of drafts) {
      const list = draft.type === "cv_bullet" ? cvList : coverList;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "saved-draft-entry";
      button.setAttribute("aria-label", `Open draft: ${draft.title}`);
      const title = document.createElement("span");
      title.textContent = draft.title;
      button.append(title);
      if (draft.jobId) {
        const job = careerState.getJobs().find((item) => item.id === draft.jobId);
        const association = document.createElement("small");
        association.textContent = job
          ? `${job.roleTitle} at ${job.company}`
          : `Job unavailable (${draft.jobId})`;
        button.append(association);
      }
      button.addEventListener("click", () => openEditor(draft, button));
      list.append(button);
    }
  }

  function closeNavigationDialog() {
    if (navigationDialog?.close) navigationDialog.close();
    else navigationDialog.open = false;
    navigationStatus.textContent = "";
  }

  function requestNavigation(viewName) {
    if (!isDirty()) return true;
    pendingNavigationView = viewName;
    navigationStatus.textContent = "";
    if (navigationDialog?.showModal) navigationDialog.showModal();
    else navigationDialog.open = true;
    return false;
  }

  navigationSave?.addEventListener("click", async () => {
    const saved = await saveDraft();
    if (!saved) {
      closeNavigationDialog();
      return;
    }
    closeNavigationDialog();
    if (pendingNavigationView) {
      const target = pendingNavigationView;
      pendingNavigationView = null;
      getNavigation?.()?.completePendingNavigation();
    }
  });
  navigationDiscard?.addEventListener("click", () => {
    if (baseline) {
      restoreBaseline();
    } else {
      activeDraft = null;
      baseline = null;
      editorDialog.hidden = true;
      editorTitle.value = "";
      editorContent.value = "";
    }
    closeNavigationDialog();
    if (pendingNavigationView) {
      const target = pendingNavigationView;
      pendingNavigationView = null;
      getNavigation?.()?.completePendingNavigation();
    }
  });
  navigationContinue?.addEventListener("click", () => {
    pendingNavigationView = null;
    closeNavigationDialog();
    getNavigation?.()?.continueEditing();
  });

  editorForm.addEventListener("submit", (event) => {
    event.preventEventDefault?.();
    event.preventDefault();
    void saveDraft();
  });
  discardButton.addEventListener("click", () => {
    if (!baseline) {
      activeDraft = null;
      editorDialog.hidden = true;
      setError("Unsaved draft closed.");
    } else {
      restoreBaseline();
      setError("Unsaved changes discarded.");
    }
  });
  deleteButton.addEventListener("click", () => {
    if (!baseline) return;
    if (deleteDialog?.showModal) deleteDialog.showModal();
    else deleteDialog.open = true;
  });
  deleteCancel?.addEventListener("click", () => {
    if (deleteDialog?.close) deleteDialog.close();
    else deleteDialog.open = false;
  });
  deleteConfirm?.addEventListener("click", () => {
    if (!baseline) return;
    void careerState.deleteDraft(baseline.id).then(() => {
      if (deleteDialog?.close) deleteDialog.close();
      else deleteDialog.open = false;
      dialogManager.closeAfterMutation();
      activeDraft = null;
      baseline = null;
      renderDraftList();
    }).catch((error) => {
      setError(error?.message || "The draft could not be deleted.");
    });
  });

  return {
    openNew,
    openEditor,
    isDirty,
    saveDraft,
    renderDraftList,
    requestNavigation,
    closeEditor
  };
}
