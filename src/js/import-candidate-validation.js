import { dateInterval } from "./career-model.js";

const categoryFields = {
  profile: ["fullName", "headline", "summary", "skills"],
  employment: ["employer", "roleTitle", "startDate", "endDate", "isCurrent", "responsibilities"],
  education: ["institution", "qualification", "fieldOfStudy", "startDate", "endDate", "isCurrent"],
  certification: ["name", "issuer", "issuedDate", "expirationDate", "credentialId", "credentialUrl"],
  skill: ["value"],
  achievement: ["title", "context", "contribution", "actions", "outcome", "potentialImpact", "metrics"]
};

const requiredFields = {
  profile: ["fullName", "headline", "summary", "skills"],
  employment: ["employer", "roleTitle", "startDate", "endDate", "isCurrent", "responsibilities"],
  education: ["institution", "qualification", "startDate", "endDate", "isCurrent"],
  certification: ["name", "issuer", "issuedDate", "expirationDate"],
  skill: ["value"],
  achievement: ["title", "contribution"]
};

const dateFields = {
  employment: ["startDate", "endDate"],
  education: ["startDate", "endDate"],
  certification: ["issuedDate", "expirationDate"],
  skill: [],
  profile: [],
  achievement: []
};

const nonBlankFields = {
  profile: ["fullName"],
  employment: ["employer", "roleTitle"],
  education: ["institution", "qualification"],
  certification: ["name", "issuer"],
  skill: ["value"],
  achievement: ["title", "contribution"]
};

const stringFields = {
  profile: ["fullName", "headline", "summary"],
  employment: ["employer", "roleTitle"],
  education: ["institution", "qualification", "fieldOfStudy"],
  certification: ["name", "issuer", "credentialId", "credentialUrl"],
  skill: ["value"],
  achievement: ["title", "context", "contribution", "outcome", "potentialImpact"]
};

const stringArrayFields = {
  profile: ["skills"],
  employment: ["responsibilities"],
  education: [],
  certification: [],
  skill: [],
  achievement: ["actions"]
};

function isObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function equal(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object"
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
}

function finding(code, message) {
  return { code, message };
}

function ownedCodes(category) {
  const fields = categoryFields[category];
  const owned = new Set(["invalid_data_shape", "unknown_field", "invalid_metrics",
    "invalid_metric", "current_record_end_date", "end_before_start", "date_precision_ambiguous"]);
  for (const field of fields) {
    owned.add(`invalid_${field}`);
    owned.add(`missing_source_${field}`);
  }
  for (const field of requiredFields[category]) {
    owned.add(`missing_${field}`);
    owned.add(`empty_${field}`);
  }
  for (const field of dateFields[category]) owned.add(`unknown_${field}`);
  if (category === "certification") owned.add("invalid_credential_url");
  owned.add("invalid_field_path");
  return owned;
}

function structuredDateValid(value) {
  return isObject(value)
    && Object.keys(value).length === 2
    && Object.hasOwn(value, "value")
    && Object.hasOwn(value, "precision")
    && dateInterval(value) !== undefined
    && dateInterval(value) !== null;
}

function validateMetric(value) {
  if (!isObject(value)) return false;
  const fields = ["name", "value", "unit", "period", "basis"];
  if (Object.keys(value).some((field) => !fields.includes(field))) return false;
  if (typeof value.name !== "string" || typeof value.unit !== "string"
    || typeof value.value !== "number" || !Number.isFinite(value.value)
    || !["measured", "estimated"].includes(value.basis)) return false;
  return !Object.hasOwn(value, "period") || value.period === null || typeof value.period === "string";
}

function hasInvalidArrayItem(value, isValid) {
  if (!Array.isArray(value)) return true;
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index) || !isValid(value[index])) return true;
  }
  return false;
}

function categoryShapeFindings(category, data) {
  const errors = [];
  if (!isObject(data)) return [finding("invalid_data_shape", "Candidate data must be an object.")];

  for (const key of Object.keys(data)) {
    if (!categoryFields[category].includes(key)) {
      errors.push(finding("unknown_field", `Field '${key}' is not supported for ${category} candidates.`));
    }
  }

  for (const field of categoryFields[category]) {
    if (!Object.hasOwn(data, field) || data[field] === null) continue;
    if (stringFields[category].includes(field) && typeof data[field] !== "string") {
      errors.push(finding(`invalid_${field}`, `Field '${field}' must be a string or null.`));
    } else if (stringArrayFields[category].includes(field)
      && hasInvalidArrayItem(data[field], (item) => typeof item === "string")) {
      errors.push(finding(`invalid_${field}`, `Field '${field}' must be an array of strings or null.`));
    } else if (dateFields[category].includes(field) && !structuredDateValid(data[field])) {
      errors.push(finding(`invalid_${field}`, `Field '${field}' must be a valid structured date or null.`));
    } else if (field === "isCurrent" && typeof data[field] !== "boolean") {
      errors.push(finding("invalid_isCurrent", "Field 'isCurrent' must be a boolean or null."));
    } else if (field === "metrics") {
      if (hasInvalidArrayItem(data.metrics, validateMetric)) {
        errors.push(finding("invalid_metrics", "Metrics must match the supported achievement metric shape."));
      }
    }
  }
  return errors;
}

function provenanceShapeFindings(category, fieldProvenance) {
  if (!isObject(fieldProvenance)) {
    return [finding("invalid_field_path", "Field provenance must be an object mapping supported fields to provenance arrays.")];
  }
  return Object.keys(fieldProvenance)
    .filter((field) => !categoryFields[category].includes(field))
    .map((field) => finding("invalid_field_path", `Provenance field '${field}' is not supported for ${category} candidates.`));
}

function sourcePaths(category, data, fieldProvenance) {
  const paths = new Set();
  if (!isObject(fieldProvenance)) return paths;
  for (const [path, items] of Object.entries(fieldProvenance)) {
    if (categoryFields[category].includes(path) && Array.isArray(items) && items.length > 0) paths.add(path);
  }
  return paths;
}

function dateRange(data, startField, endField) {
  const start = dateInterval(data[startField]);
  const end = dateInterval(data[endField]);
  if (!start || !end) return null;
  return { start: start.start, end: end.end };
}

function semanticFindings(category, data, fieldProvenance) {
  if (!isObject(data)) return { errors: [], warnings: [] };
  const errors = [];
  const warnings = [];
  const paths = sourcePaths(category, data, fieldProvenance);

  for (const field of requiredFields[category]) {
    if (!Object.hasOwn(data, field)) {
      errors.push(finding(`missing_${field}`, `Required field '${field}' was not extracted.`));
      continue;
    }
    const value = data[field];
    if (value === null && !dateFields[category].includes(field)) {
      errors.push(finding(`missing_${field}`, `Required field '${field}' was not extracted.`));
    } else if (nonBlankFields[category].includes(field) && typeof value === "string" && !value.trim()) {
      errors.push(finding(`missing_${field}`, `Required field '${field}' was not extracted.`));
    } else if (Array.isArray(value) && value.length === 0) {
      warnings.push(finding(`empty_${field}`, `No values were extracted for '${field}'.`));
    }
  }

  for (const field of [...categoryFields[category]].sort()) {
    if (hasValue(data[field]) && !paths.has(field)) {
      errors.push(finding(`missing_source_${field}`, `No source excerpt was provided for '${field}'.`));
    }
  }

  for (const field of dateFields[category]) {
    if (Object.hasOwn(data, field) && data[field] === null) {
      const currentEnd = field === "endDate"
        && ["employment", "education"].includes(category)
        && data.isCurrent === true;
      if (!currentEnd) warnings.push(finding(`unknown_${field}`, `The source does not establish '${field}'.`));
    }
  }

  if (["employment", "education"].includes(category)
    && data.isCurrent === true && data.endDate !== null && Object.hasOwn(data, "endDate")) {
    errors.push(finding("current_record_end_date", "A current record must have a null end date."));
  }

  if (["employment", "education"].includes(category)) {
    const start = dateInterval(data.startDate);
    const end = dateInterval(data.endDate);
    if (start && end) {
      if (end.end < start.start) {
        errors.push(finding("end_before_start", "'endDate' is earlier than 'startDate'."));
      } else if (category === "education" && end.start < start.end) {
        warnings.push(finding("date_precision_ambiguous", "The date precision leaves chronological order uncertain."));
      }
    }
  } else if (category === "certification") {
    const start = dateInterval(data.issuedDate);
    const end = dateInterval(data.expirationDate);
    if (start && end) {
      if (end.end < start.start) {
        errors.push(finding("end_before_start", "'expirationDate' is earlier than 'issuedDate'."));
      } else if (end.start < start.end) {
        warnings.push(finding("date_precision_ambiguous", "The date precision leaves chronological order uncertain."));
      }
    }
    const credentialUrl = data.credentialUrl;
    if (typeof credentialUrl === "string" && credentialUrl) {
      let validUrl = false;
      if (!/\s/.test(credentialUrl)) {
        try {
          const parsed = new URL(credentialUrl);
          validUrl = ["http:", "https:"].includes(parsed.protocol.toLowerCase()) && parsed.hostname !== "";
        } catch {
          validUrl = false;
        }
      }
      if (!validUrl) errors.push(finding("invalid_credential_url", "Use an absolute HTTP or HTTPS credential URL."));
    }
  }

  if (category === "achievement" && Array.isArray(data.metrics)) {
    for (const metric of data.metrics) {
      if (isObject(metric) && typeof metric.name === "string" && typeof metric.unit === "string"
        && (!metric.name.trim() || !metric.unit.trim())) {
        errors.push(finding("invalid_metric", "Achievement metric names and units must not be blank."));
      }
    }
  }
  return { errors, warnings };
}

function uniqueFindings(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = JSON.stringify([item.code, item.message]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function preservedFindings(validation, category, type) {
  if (!validation || !Array.isArray(validation[type])) return [];
  const known = ownedCodes(category);
  return validation[type].filter((item) => !known.has(item.code));
}

export function validateImportCandidateData(category, reviewedData, fieldProvenance, previousValidation, suppliedValidation) {
  if (!Object.hasOwn(categoryFields, category)) {
    throw new TypeError("Unsupported import candidate category.");
  }
  const validationInputs = [previousValidation, suppliedValidation].filter(Boolean);
  const shapeErrors = categoryShapeFindings(category, reviewedData);
  const provenanceErrors = provenanceShapeFindings(category, fieldProvenance);
  const semantic = semanticFindings(category, reviewedData, fieldProvenance);
  const errors = [
    ...shapeErrors,
    ...provenanceErrors,
    ...semantic.errors,
    ...validationInputs.flatMap((item) => preservedFindings(item, category, "errors"))
  ];
  const warnings = [
    ...semantic.warnings,
    ...validationInputs.flatMap((item) => preservedFindings(item, category, "warnings"))
  ];
  const uniqueErrors = uniqueFindings(errors);
  const uniqueWarnings = uniqueFindings(warnings);
  return {
    status: uniqueErrors.length ? "invalid" : uniqueWarnings.length ? "warning" : "valid",
    errors: uniqueErrors,
    warnings: uniqueWarnings
  };
}
