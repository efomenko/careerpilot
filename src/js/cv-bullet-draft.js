import { validateAchievementRecord } from "./achievement-model.js";

function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function formatAchievementMetric(metric) {
  if (!metric || typeof metric !== "object") {
    return "";
  }

  const name = trimText(metric.name);
  if (!name) {
    return "";
  }

  let entry = `${name}: ${String(metric.value)}`;
  const unit = trimText(metric.unit);
  if (unit) {
    entry += ` ${unit}`;
  }

  const period = trimText(metric.period);
  if (period) {
    entry += ` (period: ${period})`;
  }

  const basis = trimText(metric.basis);
  if (basis) {
    entry += ` (basis: ${basis})`;
  }

  return entry;
}

export function generateCvBulletDraft(achievement) {
  if (!achievement || typeof achievement !== "object" || Array.isArray(achievement)) {
    throw new TypeError("Cannot generate a CV bullet from an invalid Achievement.");
  }

  if (achievement.verificationStatus !== "verified") {
    return {
      status: "unavailable",
      reason: "achievement_not_verified"
    };
  }

  const contribution = trimText(achievement.contribution);
  if (!contribution) {
    return {
      status: "unavailable",
      reason: "insufficient_source_data"
    };
  }

  const validation = validateAchievementRecord(achievement);
  if (!validation.valid) {
    const error = new TypeError("Cannot generate a CV bullet from an invalid Achievement.");
    error.errors = validation.errors;
    throw error;
  }

  let bullet = `- ${contribution}`;
  const outcome = trimText(achievement.outcome);
  if (outcome) {
    bullet += ` — ${outcome}`;
  }

  if (Array.isArray(achievement.metrics) && achievement.metrics.length > 0) {
    const metrics = achievement.metrics
      .map(formatAchievementMetric)
      .filter((entry) => entry);
    if (metrics.length > 0) {
      bullet += ` Metrics: ${metrics.join("; ")}`;
    }
  }

  return {
    status: "available",
    achievementId: achievement.id,
    bullet
  };
}
