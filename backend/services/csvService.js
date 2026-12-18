const { createHttpError } = require("../middleware/validationMiddleware");

function parseCsv(content) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const text = content.replace(/^\uFEFF/, "");

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())
        && !(row.length === 1 && row[0].trim() === "# Created by @edidev and @newx.250")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (quoted) {
    const error = new Error("The CSV file contains an unclosed quoted field.");
    error.status = 400;
    throw error;
  }
  row.push(cell);
  if (row.some((value) => value.trim())
    && !(row.length === 1 && row[0].trim() === "# Created by @edidev and @newx.250")) rows.push(row);
  return rows;
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(rows) {
  return [...rows, ["Created by @edidev and @newx.250"]]
    .map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function buildReport(state, requestedLevel, requestedGender) {
  const levels = ["L3", "L4", "L5"];
  const classLevel = typeof requestedLevel === "string" ? requestedLevel.trim().toUpperCase() : "ALL";
  if (classLevel !== "ALL" && !levels.includes(classLevel)) {
    throw createHttpError(400, "Choose All classes, L3, L4, or L5.");
  }

  const genders = ["Male", "Female", "Other", "Prefer not to say", "Not specified"];
  const genderValue = typeof requestedGender === "string" ? requestedGender.trim().toLowerCase() : "all";
  const selectedGender = genderValue === "all"
    ? "ALL"
    : genders.find((gender) => gender.toLowerCase() === genderValue);
  if (!selectedGender) throw createHttpError(400, "Choose All genders or a valid gender.");

  const classes = classLevel === "ALL" ? [...levels, "Unassigned"] : [classLevel];
  const rows = [[
    "Record type",
    "Class level",
    "Class stream",
    "Gender",
    "Area",
    "Students in class",
    "Area capacity",
    "Total area enrollment",
    "Available area places",
    "Student ID",
    "Student name",
  ]];

  for (const level of classes) {
    const students = state.students.filter((student) =>
      (student.classLevel || "Unassigned") === level
      && (selectedGender === "ALL" || (student.gender || "Not specified") === selectedGender),
    );
    rows.push([
      "Class summary",
      level,
      "",
      selectedGender === "ALL" ? "All genders" : selectedGender,
      "",
      students.length,
      "",
      "",
      "",
      "",
      "",
    ]);
    for (const area of state.areas) {
      const areaStudents = students.filter((student) => student.areaId === area.id);
      const totalEnrollment = state.students.filter((student) => student.areaId === area.id).length;
      const areaGenders = selectedGender === "ALL" ? genders : [selectedGender];
      for (const gender of areaGenders) {
        rows.push([
          "Area summary",
          level,
          "",
          gender,
          area.name,
          areaStudents.filter((student) => (student.gender || "Not specified") === gender).length,
          area.capacity,
          totalEnrollment,
          Math.max(0, area.capacity - totalEnrollment),
          "",
          "",
        ]);
      }
    }
    for (const student of students) {
      rows.push([
        "Student",
        level,
        student.classStream || "",
        student.gender || "Not specified",
        student.areaName,
        "",
        "",
        "",
        "",
        student.studentNumber,
        student.name,
      ]);
    }
  }

  const genderFilename = selectedGender === "ALL"
    ? "all-genders"
    : selectedGender.toLowerCase().replace(/ /g, "-");
  const classFilename = classLevel === "ALL" ? "all-classes" : classLevel.toLowerCase();
  return {
    filename: `student-area-report-${classFilename}-${genderFilename}.csv`,
    csv: `\uFEFF${toCsv(rows)}`,
  };
}

function buildAreaAssignmentsReport(state, requestedAreaId) {
  const areas = requestedAreaId
    ? state.areas.filter((area) => area.id === requestedAreaId)
    : state.areas;
  if (requestedAreaId && areas.length === 0) {
    throw createHttpError(404, "Cleaning location not found.");
  }

  const rows = [[
    "Area",
    "Area capacity",
    "Students assigned",
    "Student ID",
    "Student name",
    "Class level",
    "Class stream",
    "Gender",
  ]];

  for (const area of areas) {
    const students = state.students.filter((student) => student.areaId === area.id);
    if (students.length === 0) {
      rows.push([area.name, area.capacity, 0, "", "", "", "", ""]);
      continue;
    }

    for (const student of students) {
      rows.push([
        area.name,
        area.capacity,
        students.length,
        student.studentNumber,
        student.name,
        student.classLevel || "Unassigned",
        student.classStream || "",
        student.gender || "Not specified",
      ]);
    }
  }

  const area = areas[0];
  const areaSlug = area?.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    filename: requestedAreaId
      ? `cleaning-area-${areaSlug || "location"}-${area.id.slice(0, 8)}-students.csv`
      : "area-assignment-list.csv",
    csv: `\uFEFF${toCsv(rows)}`,
  };
}

module.exports = { buildAreaAssignmentsReport, buildReport, parseCsv, toCsv };
