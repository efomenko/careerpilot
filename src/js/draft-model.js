import { isUtcTimestamp } from "./model-validation.js";

const draftTypes = ["cv_bullet", "cover_letter"];
const draftFields = [
  "id",
  "type",
  "jobId",
  "title",
  "content",
  "sourceAchievementIds",
  "createdAt",
  "updatedAt"
];

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addUnknownFieldErrors(value, errors, prefix = "") {
  for (const field of Object.keys(value)) {
    if (!draftFields.includes(field)) {
      errors.push({
        field: `${prefix}${field}`,
        message: "This field is not part of the record contract."
      });
    }
  }
}

function addRequiredString(value, field, errors, prefix = "") {
  const errorField = `${prefix}${field}`;
  if (!Object.hasOwn(value, field)) {
    errors.push({ field: errorField, message: "This field is required." });
  } else if (typeof value[field] !== "string") {
    errors.push({ field: errorField, message: "This field must be a string." });
  } else if (value[field].trim() === "") {
    errors.push({ field: errorField, message: "This field must not be blank." });
  }
}

function addTimestamp(value, field, errors) {
  if (!Object.hasOwn(value, field)) {
    errors.push({ field, message: "This field is required." });
  } else if (!isUtcTimestamp(value[field])) {
    errors.push({
      field,
      message: "Use a valid ISO 8601 UTC timestamp ending in Z."
    });
  }
}

export function validateDraftRecord(value) {
  if (!isObject(value)) {
    return {
      valid: false,
      errors: [{ field: "record", message: "Draft record must be an object." }]
    };
  }

  const errors = [];
  addUnknownFieldErrors(value, errors);
  addRequiredString(value, "id", errors);

  if (!Object.hasOwn(value, "type")) {
    errors.push({ field: "type", message: "This field is required." });
  } else if (!draftTypes.includes(value.type)) {
    errors.push({
      field: "type",
      message: 'This field must be "cv_bullet" or "cover_letter".'
    });
  }

  if (!Object.hasOwn(value, "jobId")) {
    errors.push({ field: "jobId", message: "This field is required." });
  } else if (value.jobId !== null && (
    typeof value.jobId !== "string" || value.jobId.trim() === ""
  )) {
    errors.push({
      field: "jobId",
      message: "This field must be null or a nonblank string."
    });
  }

  addRequiredString(value, "title", errors);

  if (!Object.hasOwn(value, "content")) {
    errors.push({ field: "content", message: "This field is required." });
  } else if (typeof value.content !== "string") {
    errors.push({ field: "content", message: "This field must be a string." });
  }

  if (!Object.hasOwn(value, "sourceAchievementIds")) {
    errors.push({ field: "sourceAchievementIds", message: "This field is required." });
  } else if (!Array.isArray(value.sourceAchievementIds)) {
    errors.push({ field: "sourceAchievementIds", message: "This field must be an array." });
  } else {
    value.sourceAchievementIds.forEach((id, index) => {
      if (typeof id !== "string" || id.trim() === "") {
        errors.push({
          field: `sourceAchievementIds[${index}]`,
          message: "Each source Achievement ID must be a nonblank string."
        });
      }
    });
  }

  if (value.type === "cv_bullet") {
    if (value.jobId !== null) {
      errors.push({ field: "jobId", message: "A CV bullet draft must have jobId set to null." });
    }
    if (Array.isArray(value.sourceAchievementIds)
      && value.sourceAchievementIds.length !== 1) {
      errors.push({
        field: "sourceAchievementIds",
        message: "A CV bullet draft must reference exactly one source Achievement."
      });
    }
  }

  if (value.type === "cover_letter"
    && (typeof value.jobId !== "string" || value.jobId.trim() === "")) {
    errors.push({
      field: "jobId",
      message: "A cover-letter draft must reference a Job ID."
    });
  }

  addTimestamp(value, "createdAt", errors);
  addTimestamp(value, "updatedAt", errors);
  if (isUtcTimestamp(value.createdAt)
    && isUtcTimestamp(value.updatedAt)
    && Date.parse(value.updatedAt) < Date.parse(value.createdAt)) {
    errors.push({
      field: "updatedAt",
      message: "This timestamp must not be earlier than createdAt."
    });
  }

  return { valid: errors.length === 0, errors };
}

export function copyDraftRecord(record) {
  return {
    ...record,
    sourceAchievementIds: [...record.sourceAchievementIds]
  };
}

export function createDraftRecord(input, metadata) {
  if (!isObject(input) || !isObject(metadata)) {
    throw new TypeError("Cannot create Draft record: input or metadata is invalid.");
  }
  const allowedInputFields = [
    "type",
    "jobId",
    "title",
    "content",
    "sourceAchievementIds"
  ];
  for (const field of Object.keys(input)) {
    if (!allowedInputFields.includes(field)) {
      const error = new TypeError("Cannot create Draft record: input or metadata is invalid.");
      error.errors = [{
        field,
        message: "This field is not part of the record contract."
      }];
      throw error;
    }
  }
  for (const field of Object.keys(metadata)) {
    if (field !== "id" && field !== "createdAt") {
      const error = new TypeError("Cannot create Draft record: input or metadata is invalid.");
      error.errors = [{
        field: `metadata.${field}`,
        message: "This field is not part of the record contract."
      }];
      throw error;
    }
  }
  const record = {
    id: metadata.id,
    type: input.type,
    jobId: input.jobId,
    title: typeof input.title === "string" ? input.title.trim() : input.title,
    content: input.content,
    sourceAchievementIds: Array.isArray(input.sourceAchievementIds)
      ? [...input.sourceAchievementIds]
      : input.sourceAchievementIds,
    createdAt: metadata.createdAt,
    updatedAt: metadata.createdAt
  };
  const result = validateDraftRecord(record);
  if (!result.valid) {
    const error = new TypeError("Cannot create Draft record: input or metadata is invalid.");
    error.errors = result.errors;
    throw error;
  }
  return copyDraftRecord(record);
}
