import { equalJson } from "./snapshot-writer.js";

export const candidateFields = {
  profile: ["fullName", "headline", "summary", "skills"],
  employment: ["employer", "roleTitle", "startDate", "endDate", "isCurrent", "responsibilities"],
  education: ["institution", "qualification", "fieldOfStudy", "startDate", "endDate", "isCurrent"],
  certification: ["name", "issuer", "issuedDate", "expirationDate", "credentialId", "credentialUrl"],
  skill: ["value"],
  achievement: ["title", "context", "contribution", "actions", "outcome", "potentialImpact", "metrics"]
};

function present(value) {
  return value !== undefined && value !== null
    && (typeof value !== "string" || value.trim() !== "")
    && (!Array.isArray(value) || value.length > 0)
    && (typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 0);
}

export function getMergeComparison(candidate, target) {
  if (candidate.category === "skill") {
    return [{ field: "skills", existing: target.skills, reviewed: candidate.reviewedData.value,
      skill: true, exact: target.skills.includes(candidate.reviewedData.value) }];
  }
  return candidateFields[candidate.category].filter((field) => present(candidate.reviewedData[field])
    && !equalJson(candidate.reviewedData[field], target[field]))
    .map((field) => ({
      field, existing: target[field], reviewed: candidate.reviewedData[field],
      conflict: present(target[field])
    }));
}

export function validMergeChoices(candidate, target, choices) {
  const differences = getMergeComparison(candidate, target);
  if (Object.keys(choices).length !== differences.length) return false;
  return differences.every((item) => {
    const choice = choices[item.field];
    if (item.skill) return choice === "reviewed" || (choice === "existing" && item.exact);
    if (!item.conflict) return choice === "reviewed";
    return choice === "existing" || choice === "reviewed";
  });
}
