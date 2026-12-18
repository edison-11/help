const { classStreams } = require("../config/classStreams");

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function asyncHandler(handler) {
  return (request, response, next) => Promise.resolve(handler(request, response, next)).catch(next);
}

function cleanText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw createHttpError(400, `${label} is required and must be no more than ${maxLength} characters.`);
  }
  return value.trim();
}

function validCapacity(value) {
  if (!Number.isInteger(value) || value < 1 || value > 10000) {
    throw createHttpError(400, "Capacity must be a whole number between 1 and 10,000.");
  }
  return value;
}

function cleanClassLevel(value) {
  if (typeof value !== "string" || !["L3", "L4", "L5"].includes(value.trim().toUpperCase())) {
    throw createHttpError(400, "Class level must be L3, L4, or L5.");
  }
  return value.trim().toUpperCase();
}

function cleanClassStream(value, classLevel) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw createHttpError(400, "Choose a valid class stream.");
  }
  const stream = classStreams.find((item) => item.toLowerCase() === value.trim().replace(/\s+/g, " ").toLowerCase());
  if (!stream || (classLevel && !stream.startsWith(`${classLevel} `))) {
    throw createHttpError(400, "Choose a valid stream for the selected class level.");
  }
  return stream;
}

function cleanGender(value) {
  const allowedGenders = ["Male", "Female", "Other", "Prefer not to say", "Not specified"];
  if (typeof value !== "string") {
    throw createHttpError(400, "Choose a valid gender.");
  }
  const gender = allowedGenders.find((item) => item.toLowerCase() === value.trim().toLowerCase());
  if (!gender) throw createHttpError(400, "Choose a valid gender.");
  return gender;
}

function cleanAreaGenderRule(value) {
  const allowedRules = ["Any", "Male", "Female"];
  if (value === undefined) return "Any";
  if (typeof value !== "string") {
    throw createHttpError(400, "Choose a valid area gender restriction.");
  }
  const rule = allowedRules.find((item) => item.toLowerCase() === value.trim().toLowerCase());
  if (!rule) throw createHttpError(400, "Choose Any, Male, or Female for an area gender restriction.");
  return rule;
}

module.exports = {
  asyncHandler,
  cleanAreaGenderRule,
  cleanClassLevel,
  cleanClassStream,
  cleanGender,
  cleanText,
  createHttpError,
  validCapacity,
};
