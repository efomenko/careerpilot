import { validateCareerProfile, validateEmploymentRecord } from "./career-model.js";
import { validateJobRecord } from "./job-model.js";
import { validateRequirementRecord } from "./requirement-model.js";
import { validateAchievementRecord } from "./achievement-model.js";
import { validateAchievementMappingRecord } from "./achievement-mapping-model.js";

export const COVER_LETTER_SECTION_KEYS = [
  "opening",
  "relevant-professional-background",
  "relevant-achievements",
  "position-alignment",
  "closing"
];

function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function formatEmploymentDate(date) {
  if (date === null || date === undefined) return "End date unknown";
  const value = typeof date === "string" ? date : date.value;
  const precision = typeof date === "string" ? "day" : date.precision;
  return precision === "day" ? value : `${value} (${precision})`;
}

function formatMetric(metric) {
  let text = `${trimText(metric.name)}: ${String(metric.value)}`;
  const unit = trimText(metric.unit);
  if (unit) text += ` ${unit}`;
  const period = trimText(metric.period);
  if (period) text += ` (period: ${period})`;
  const basis = trimText(metric.basis);
  if (basis) text += ` (basis: ${basis})`;
  return text;
}

function validateOptionalRecord(record, validator, name) {
  if (record === null) return;
  if (!record || typeof record !== "object") {
    throw new TypeError(`Cannot generate a cover letter from an invalid ${name}.`);
  }
  const result = validator(record);
  if (!result.valid) {
    const error = new TypeError(`Cannot generate a cover letter from an invalid ${name}.`);
    error.errors = result.errors;
    throw error;
  }
}

function validateArray(value, name) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${name} must be an array.`);
  }
}

export function generateCoverLetterDraft({
  job,
  profile = null,
  employmentRecords = [],
  achievements = [],
  requirements = [],
  mappings = [],
  selectedAchievementIds = []
}) {
  if (!job || typeof job !== "object" || Array.isArray(job)) {
    throw new TypeError("Cannot generate a cover letter without an existing Job.");
  }
  const jobForValidation = {
    ...job,
    company: trimText(job.company) || "Not provided",
    roleTitle: trimText(job.roleTitle) || "Not provided"
  };
  validateOptionalRecord(jobForValidation, validateJobRecord, "Job");
  validateOptionalRecord(profile, validateCareerProfile, "Career Profile");
  validateArray(employmentRecords, "Employment History");
  validateArray(achievements, "Achievements");
  validateArray(requirements, "Job Requirements");
  validateArray(mappings, "Achievement Mappings");
  validateArray(selectedAchievementIds, "Selected Achievement IDs");

  employmentRecords.forEach((record) => validateOptionalRecord(record, validateEmploymentRecord, "Employment History record"));
  achievements.forEach((record) => validateOptionalRecord(record, validateAchievementRecord, "Achievement"));
  requirements.forEach((record) => validateOptionalRecord(record, validateRequirementRecord, "Job Requirement"));
  mappings.forEach((record) => validateOptionalRecord(record, validateAchievementMappingRecord, "Achievement Mapping"));

  if (!job || typeof job !== "object") {
    throw new TypeError("Cannot generate a cover letter without an existing Job.");
  }

  const roleTitle = trimText(job.roleTitle) || "[Not provided]";
  const company = trimText(job.company) || "[Not provided]";

  const openingText = [
    "Dear Hiring Manager,",
    `I am applying for the ${roleTitle} position at ${company}.`
  ].join("\n");

  const professionalLines = [];
  if (profile) {
    const headline = trimText(profile.headline);
    if (headline) professionalLines.push(`Headline: ${headline}`);
    const summary = trimText(profile.summary);
    if (summary) professionalLines.push(`Summary: ${summary}`);
    if (Array.isArray(profile.skills) && profile.skills.some((skill) => trimText(skill))) {
      professionalLines.push(`Skills: ${profile.skills.map(trimText).filter(Boolean).join(", ")}`);
    }
  }

  employmentRecords.forEach((record) => {
    const endDate = record.isCurrent
      ? "Present"
      : formatEmploymentDate(record.endDate);
    professionalLines.push(
      `${trimText(record.roleTitle)} — ${trimText(record.employer)}`
      + `\nDates: ${formatEmploymentDate(record.startDate)} – ${endDate}`
    );
    if (Array.isArray(record.responsibilities) && record.responsibilities.some((item) => trimText(item))) {
      professionalLines.push(
        `Responsibilities: ${record.responsibilities.map(trimText).filter(Boolean).join("; ")}`
      );
    }
  });

  const professionalText = professionalLines.length > 0
    ? professionalLines.join("\n")
    : "[Not provided]";

  const selectedIds = new Set(
    selectedAchievementIds.filter((id) => typeof id === "string")
  );
  const selectedAchievements = achievements.filter((record) =>
    selectedIds.has(record.id) && record.verificationStatus === "verified"
  );

  const achievementLines = [];
  selectedAchievements.forEach((record) => {
    const lines = [trimText(record.title) || record.id];
    const contribution = trimText(record.contribution);
    if (contribution) lines.push(`Contribution: ${contribution}`);
    const outcome = trimText(record.outcome);
    if (outcome) lines.push(`Outcome: ${outcome}`);
    if (Array.isArray(record.metrics) && record.metrics.length > 0) {
      lines.push(`Metrics: ${record.metrics.map(formatMetric).join("; ")}`);
    }
    achievementLines.push(lines.join("\n"));
  });

  const achievementText = achievementLines.length > 0
    ? achievementLines.join("\n\n")
    : "[Not provided]";

  let positionText = "[No requirements have been recorded for this Job.]";
  if (requirements.length > 0) {
    const requirementLines = [];
    requirements.forEach((requirement) => {
      requirementLines.push(trimText(requirement.description));
      const requirementMappings = mappings.filter((mapping) =>
        mapping.requirementId === requirement.id
      );
      const supporting = selectedAchievements.filter((achievement) =>
        requirementMappings.some((mapping) => mapping.achievementId === achievement.id)
      );
      if (supporting.length > 0) {
        requirementLines.push(
          `Supporting Achievements: ${supporting.map((achievement) =>
            trimText(achievement.title) || achievement.id
          ).join("; ")}`
        );
      } else {
        requirementLines.push(
          "No selected verified Achievement is mapped to this requirement."
        );
      }
    });
    positionText = requirementLines.join("\n");
  }

  const sections = [
    { key: "opening", title: "Opening", text: openingText },
    {
      key: "relevant-professional-background",
      title: "Relevant Professional Background",
      text: professionalText
    },
    {
      key: "relevant-achievements",
      title: "Relevant Achievements",
      text: achievementText
    },
    {
      key: "position-alignment",
      title: "Position Alignment",
      text: positionText
    },
    {
      key: "closing",
      title: "Closing",
      text: "Thank you for considering my application. I would welcome the opportunity to discuss my experience."
    }
  ];

  return {
    status: "available",
    jobId: job.id,
    sections
  };
}
