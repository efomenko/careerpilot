import { generateCoverLetterDraft } from "./cover-letter-draft.js";

export function createCoverLetterDraftController({
  document,
  careerState
}) {
  if (!document || !careerState) {
    throw new TypeError("A document and career state are required.");
  }

  const jobSelect = document.querySelector("#cover-letter-job-select");
  const achievementList = document.querySelector("#cover-letter-achievement-list");
  const generateButton = document.querySelector("#cover-letter-generate-button");
  const previewStatus = document.querySelector("#cover-letter-preview-status");
  const preview = document.querySelector("#cover-letter-preview");
  const previewContent = document.querySelector("#cover-letter-preview-content");
  const saveAsDraftButton = document.querySelector("#cover-letter-save-as-draft");
  const selectedAchievementIds = new Set();
  let previewResult = null;

  function clearPreview() {
    previewResult = null;
    previewStatus.textContent = "";
    preview.hidden = true;
    previewContent.replaceChildren();
    if (saveAsDraftButton) saveAsDraftButton.hidden = true;
  }

  function renderAchievements() {
    achievementList.replaceChildren();
    const achievements = careerState.getAchievementRecords();
    if (achievements.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "No Achievements are available.";
      achievementList.append(empty);
      return;
    }

    achievements.forEach((achievement) => {
      const row = document.createElement("label");
      row.className = "cover-letter-achievement-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = achievement.id;
      checkbox.checked = selectedAchievementIds.has(achievement.id)
        && achievement.verificationStatus === "verified";
      checkbox.disabled = achievement.verificationStatus !== "verified";
      checkbox.addEventListener("change", () => {
        if (checkbox.checked && !checkbox.disabled) {
          selectedAchievementIds.add(achievement.id);
        } else {
          selectedAchievementIds.delete(achievement.id);
        }
        clearPreview();
      });

      const text = document.createElement("span");
      text.textContent = `${achievement.title} — ${achievement.verificationStatus}`;
      row.append(checkbox, text);
      if (achievement.verificationStatus !== "verified") {
        const help = document.createElement("small");
        help.textContent = "Only verified Achievements can be selected.";
        row.append(help);
      }
      achievementList.append(row);
    });
  }

  function render() {
    clearPreview();
    const jobs = careerState.getJobs();
    const selectedJobId = jobSelect.value;
    jobSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a Job";
    jobSelect.append(placeholder);
    jobs.forEach((job) => {
      const option = document.createElement("option");
      option.value = job.id;
      option.textContent = `${job.roleTitle} — ${job.company}`;
      jobSelect.append(option);
    });
    if (jobs.some((job) => job.id === selectedJobId)) {
      jobSelect.value = selectedJobId;
    } else {
      jobSelect.value = "";
    }
    generateButton.disabled = jobs.length === 0;
    renderAchievements();
  }

  jobSelect.addEventListener("change", clearPreview);
  generateButton.addEventListener("click", () => {
    const jobId = jobSelect.value;
    if (!jobId) {
      clearPreview();
      previewStatus.textContent = "Choose an existing Job.";
      return;
    }
    const job = careerState.getJobs().find((record) => record.id === jobId);
    if (!job) {
      clearPreview();
      previewStatus.textContent = "The selected Job is no longer available.";
      render();
      return;
    }

    const result = generateCoverLetterDraft({
      job,
      profile: careerState.getProfile(),
      employmentRecords: careerState.getEmploymentRecords(),
      achievements: careerState.getAchievementRecords(),
      requirements: careerState.getRequirements(jobId),
      mappings: careerState.getRequirements(jobId).flatMap((requirement) =>
        careerState.getAchievementMappingsForRequirement(requirement.id)
      ),
      selectedAchievementIds: [...selectedAchievementIds]
    });
    previewResult = result;
    previewStatus.textContent = `Source Job ID: ${result.jobId}`;
    previewContent.replaceChildren();
    result.sections.forEach((section) => {
      const heading = document.createElement("h2");
      heading.textContent = section.title;
      const text = document.createElement("p");
      text.className = "cover-letter-preview-section";
      text.textContent = section.text;
      previewContent.append(heading, text);
    });
    preview.hidden = false;
      if (saveAsDraftButton) saveAsDraftButton.hidden = false;
  });

  return {
    render,
    clearPreview,
    getPreviewResult: () => previewResult,
    getSelectedAchievementIds: () => [...selectedAchievementIds]
  };
}
