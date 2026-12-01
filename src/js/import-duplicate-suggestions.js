import { dateInterval } from "./career-model.js";

// Case-fold mappings not provided by ECMAScript lowercasing (Unicode 18).
const caseFoldExceptions = new Map([
  [0x00DF, "\u{73}\u{73}"],
  [0x01F0, "\u{6A}\u{30C}"],
  [0x0345, "\u{3B9}"],
  [0x0390, "\u{3B9}\u{308}\u{301}"],
  [0x03B0, "\u{3C5}\u{308}\u{301}"],
  [0x03C2, "\u{3C3}"],
  [0x1C80, "\u{432}"],
  [0x1C81, "\u{434}"],
  [0x1C82, "\u{43E}"],
  [0x1C83, "\u{441}"],
  [0x1C84, "\u{442}"],
  [0x1C85, "\u{442}"],
  [0x1C86, "\u{44A}"],
  [0x1C87, "\u{463}"],
  [0x1C88, "\u{A64B}"],
  [0x1E96, "\u{68}\u{331}"],
  [0x1E97, "\u{74}\u{308}"],
  [0x1E98, "\u{77}\u{30A}"],
  [0x1E99, "\u{79}\u{30A}"],
  [0x1F50, "\u{3C5}\u{313}"],
  [0x1F52, "\u{3C5}\u{313}\u{300}"],
  [0x1F54, "\u{3C5}\u{313}\u{301}"],
  [0x1F56, "\u{3C5}\u{313}\u{342}"],
  [0x1F80, "\u{1F00}\u{3B9}"],
  [0x1F81, "\u{1F01}\u{3B9}"],
  [0x1F82, "\u{1F02}\u{3B9}"],
  [0x1F83, "\u{1F03}\u{3B9}"],
  [0x1F84, "\u{1F04}\u{3B9}"],
  [0x1F85, "\u{1F05}\u{3B9}"],
  [0x1F86, "\u{1F06}\u{3B9}"],
  [0x1F87, "\u{1F07}\u{3B9}"],
  [0x1F90, "\u{1F20}\u{3B9}"],
  [0x1F91, "\u{1F21}\u{3B9}"],
  [0x1F92, "\u{1F22}\u{3B9}"],
  [0x1F93, "\u{1F23}\u{3B9}"],
  [0x1F94, "\u{1F24}\u{3B9}"],
  [0x1F95, "\u{1F25}\u{3B9}"],
  [0x1F96, "\u{1F26}\u{3B9}"],
  [0x1F97, "\u{1F27}\u{3B9}"],
  [0x1FA0, "\u{1F60}\u{3B9}"],
  [0x1FA1, "\u{1F61}\u{3B9}"],
  [0x1FA2, "\u{1F62}\u{3B9}"],
  [0x1FA3, "\u{1F63}\u{3B9}"],
  [0x1FA4, "\u{1F64}\u{3B9}"],
  [0x1FA5, "\u{1F65}\u{3B9}"],
  [0x1FA6, "\u{1F66}\u{3B9}"],
  [0x1FA7, "\u{1F67}\u{3B9}"],
  [0x1FB2, "\u{1F70}\u{3B9}"],
  [0x1FB3, "\u{3B1}\u{3B9}"],
  [0x1FB4, "\u{3AC}\u{3B9}"],
  [0x1FB6, "\u{3B1}\u{342}"],
  [0x1FB7, "\u{3B1}\u{342}\u{3B9}"],
  [0x1FC2, "\u{1F74}\u{3B9}"],
  [0x1FC3, "\u{3B7}\u{3B9}"],
  [0x1FC4, "\u{3AE}\u{3B9}"],
  [0x1FC6, "\u{3B7}\u{342}"],
  [0x1FC7, "\u{3B7}\u{342}\u{3B9}"],
  [0x1FD2, "\u{3B9}\u{308}\u{300}"],
  [0x1FD6, "\u{3B9}\u{342}"],
  [0x1FD7, "\u{3B9}\u{308}\u{342}"],
  [0x1FE2, "\u{3C5}\u{308}\u{300}"],
  [0x1FE4, "\u{3C1}\u{313}"],
  [0x1FE6, "\u{3C5}\u{342}"],
  [0x1FE7, "\u{3C5}\u{308}\u{342}"],
  [0x1FF2, "\u{1F7C}\u{3B9}"],
  [0x1FF3, "\u{3C9}\u{3B9}"],
  [0x1FF4, "\u{3CE}\u{3B9}"],
  [0x1FF6, "\u{3C9}\u{342}"],
  [0x1FF7, "\u{3C9}\u{342}\u{3B9}"]
]);

function caseFold(value) {
  return Array.from(value.toLowerCase(), (character) => {
    const codePoint = character.codePointAt(0);
    if (codePoint >= 0x13F8 && codePoint <= 0x13FD) {
      return String.fromCodePoint(codePoint - 8);
    }
    if (codePoint >= 0xAB70 && codePoint <= 0xABBF) {
      return String.fromCodePoint(codePoint - 0x97D0);
    }
    return caseFoldExceptions.get(codePoint) ?? character;
  }).join("");
}

function comparisonKey(value) {
  if (typeof value !== "string") return "";
  return caseFold(value.normalize("NFKC"))
    .replace(/\s+/gu, " ")
    .trim();
}

function hasText(value) {
  return typeof value === "string" && comparisonKey(value) !== "";
}

function compareText(left, right) {
  const first = comparisonKey(left);
  return first !== "" && first === comparisonKey(right);
}

function lexicalCompare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function period(data, startField = "startDate", endField = "endDate") {
  const start = dateInterval(data?.[startField]);
  const end = dateInterval(data?.[endField]);
  if (!start) return null;
  if (end) return { start: start.start, end: end.end };
  if (data?.[endField] === null && data?.isCurrent === true) {
    return { start: start.start, end: "9999-12-31" };
  }
  return null;
}

function periodsAreDisjoint(candidate, existing) {
  const candidatePeriod = period(candidate);
  const existingPeriod = period(existing);
  return Boolean(candidatePeriod && existingPeriod
    && (candidatePeriod.end < existingPeriod.start || existingPeriod.end < candidatePeriod.start));
}

function addSuggestion(suggestions, target, level, signals) {
  if (!target || typeof target.id !== "string" || !target.id.trim()) return;
  const current = suggestions.get(target.id);
  const rank = { possible: 0, strong: 1 };
  if (!current || rank[level] > rank[current.matchLevel]) {
    suggestions.set(target.id, {
      targetRecordId: target.id,
      similaritySignals: [...new Set(signals)].sort(lexicalCompare),
      matchLevel: level
    });
    return;
  }
  if (rank[level] === rank[current.matchLevel]) {
    current.similaritySignals = [...new Set([...current.similaritySignals, ...signals])].sort(lexicalCompare);
  }
}

function suggestionsForProfile(candidate, profile, suggestions) {
  if (!profile || !compareText(candidate.reviewedData?.fullName, profile.fullName)) return;
  addSuggestion(suggestions, profile, "possible", ["profile.full_name_exact"]);
}

function suggestionsForEmployment(candidate, records, suggestions) {
  const data = candidate.reviewedData ?? {};
  for (const record of records) {
    if (!compareText(data.employer, record.employer)
      || !compareText(data.roleTitle, record.roleTitle)
      || periodsAreDisjoint(data, record)) continue;
    addSuggestion(suggestions, record, "strong", [
      "employment.employer_exact",
      "employment.role_title_exact"
    ]);
  }
}

function suggestionsForEducation(candidate, records, suggestions) {
  const data = candidate.reviewedData ?? {};
  for (const record of records) {
    if (!compareText(data.institution, record.institution)
      || !compareText(data.qualification, record.qualification)
      || periodsAreDisjoint(data, record)) continue;
    addSuggestion(suggestions, record, "strong", [
      "education.institution_exact",
      "education.qualification_exact"
    ]);
  }
}

function suggestionsForCertification(candidate, records, suggestions) {
  const data = candidate.reviewedData ?? {};
  const candidateId = hasText(data.credentialId) ? comparisonKey(data.credentialId) : "";
  for (const record of records) {
    const recordId = hasText(record.credentialId) ? comparisonKey(record.credentialId) : "";
    if (candidateId && recordId) {
      if (candidateId !== recordId) continue;
      const signals = ["certification.credential_id_exact"];
      if (compareText(data.name, record.name)) signals.push("certification.name_exact");
      if (compareText(data.issuer, record.issuer)) signals.push("certification.issuer_exact");
      addSuggestion(suggestions, record, "strong", signals);
      continue;
    }
    if (!candidateId && !recordId
      && compareText(data.name, record.name)
      && compareText(data.issuer, record.issuer)) {
      addSuggestion(suggestions, record, "possible", [
        "certification.name_exact",
        "certification.issuer_exact"
      ]);
    }
  }
}

function suggestionsForAchievement(candidate, records, suggestions) {
  const data = candidate.reviewedData ?? {};
  for (const record of records) {
    if (compareText(data.title, record.title) && compareText(data.contribution, record.contribution)) {
      addSuggestion(suggestions, record, "possible", [
        "achievement.title_exact",
        "achievement.contribution_exact"
      ]);
    }
  }
}

function suggestionsForSkill(candidate, profile, suggestions) {
  if (!profile || !hasText(candidate.reviewedData?.value)) return;
  const exact = profile.skills.some((skill) => skill === candidate.reviewedData.value);
  const normalized = profile.skills.some((skill) => compareText(skill, candidate.reviewedData.value));
  if (!normalized) return;
  addSuggestion(suggestions, profile, exact ? "strong" : "possible", [
    exact ? "skill.exact_text" : "skill.normalized_text"
  ]);
}

export function compareDuplicateSuggestions(left, right) {
  const levelRank = { strong: 0, possible: 1 };
  return levelRank[left.matchLevel] - levelRank[right.matchLevel]
    || right.similaritySignals.length - left.similaritySignals.length
    || lexicalCompare(left.targetRecordId, right.targetRecordId);
}

export function findImportDuplicateSuggestions(candidate, snapshot, dismissedTargetIds = []) {
  if (!candidate || !snapshot || !Array.isArray(dismissedTargetIds)) {
    throw new TypeError("Candidate, career snapshot, and dismissal list are required.");
  }
  const suggestions = new Map();
  switch (candidate.category) {
    case "profile":
      suggestionsForProfile(candidate, snapshot.profile, suggestions);
      break;
    case "employment":
      suggestionsForEmployment(candidate, snapshot.employmentRecords, suggestions);
      break;
    case "education":
      suggestionsForEducation(candidate, snapshot.educationRecords, suggestions);
      break;
    case "certification":
      suggestionsForCertification(candidate, snapshot.certificationRecords, suggestions);
      break;
    case "achievement":
      suggestionsForAchievement(candidate, snapshot.achievementRecords, suggestions);
      break;
    case "skill":
      suggestionsForSkill(candidate, snapshot.profile, suggestions);
      break;
    default:
      return [];
  }
  const dismissed = new Set(dismissedTargetIds);
  return [...suggestions.values()]
    .filter((item) => !dismissed.has(item.targetRecordId))
    .sort(compareDuplicateSuggestions);
}
