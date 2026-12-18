const { createHttpError } = require("../middleware/validationMiddleware");

function validateAttendanceDate(value, label = "Attendance date") {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createHttpError(400, `Choose a valid ${label.toLowerCase()}.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw createHttpError(400, `Choose a valid ${label.toLowerCase()}.`);
  }
  return value;
}

function validateAttendanceRange(from, to) {
  const start = validateAttendanceDate(from, "start date");
  const end = validateAttendanceDate(to, "end date");
  if (start > end) throw createHttpError(400, "The start date must be on or before the end date.");
  return { from: start, to: end };
}

function validateAttendanceEntries(entries, roster) {
  if (!Array.isArray(entries)) {
    throw createHttpError(400, "Mark every active student present or absent before saving.");
  }
  const rosterIds = new Set(roster.map((student) => student.id));
  const submittedIds = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.studentId !== "string" || !rosterIds.has(entry.studentId)) {
      throw createHttpError(400, "Attendance includes a student outside the selected class.");
    }
    if (submittedIds.has(entry.studentId)) {
      throw createHttpError(400, "Each student can only be marked once.");
    }
    if (!["Present", "Absent", "Sick"].includes(entry.status)) {
      throw createHttpError(400, "Choose Present, Absent, or Sick for every student.");
    }
    submittedIds.add(entry.studentId);
  }
  if (submittedIds.size !== rosterIds.size) {
    throw createHttpError(400, "Mark every active student present or absent before saving.");
  }
  return entries;
}

module.exports = { validateAttendanceDate, validateAttendanceEntries, validateAttendanceRange };
