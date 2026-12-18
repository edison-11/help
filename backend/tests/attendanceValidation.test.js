const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateAttendanceDate,
  validateAttendanceEntries,
  validateAttendanceRange,
} = require("../services/attendanceValidation");

test("attendance dates and report ranges require real ordered calendar dates", () => {
  assert.equal(validateAttendanceDate("2026-02-28"), "2026-02-28");
  assert.throws(() => validateAttendanceDate("2026-02-30"), /valid attendance date/i);
  assert.deepEqual(validateAttendanceRange("2026-02-01", "2026-02-28"), {
    from: "2026-02-01",
    to: "2026-02-28",
  });
  assert.throws(() => validateAttendanceRange("2026-03-01", "2026-02-28"), /on or before/i);
});

test("attendance requires one valid status for every roster student", () => {
  const roster = [{ id: "student-1" }, { id: "student-2" }];
  const entries = [
    { studentId: "student-1", status: "Present" },
    { studentId: "student-2", status: "Sick" },
  ];
  assert.equal(validateAttendanceEntries(entries, roster), entries);
  assert.throws(() => validateAttendanceEntries(entries.slice(0, 1), roster), /every active student/i);
  assert.throws(() => validateAttendanceEntries([...entries, entries[0]], roster), /once/i);
  assert.throws(() => validateAttendanceEntries([
    entries[0],
    { studentId: "student-2", status: "Late" },
  ], roster), /Present, Absent, or Sick/i);
  assert.throws(() => validateAttendanceEntries([
    entries[0],
    { studentId: "outside-class", status: "Absent" },
  ], roster), /outside the selected class/i);
});
