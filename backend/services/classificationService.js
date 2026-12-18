const { randomUUID } = require("node:crypto");
const {
  cleanClassLevel,
  cleanClassStream,
  cleanGender,
  cleanText,
  createHttpError,
} = require("../middleware/validationMiddleware");
const { assignStudent } = require("../models/assignmentModel");
const { DEFAULT_ACADEMIC_YEAR_ID, DEFAULT_CLASS_IDS } = require("../config/db");
const { parseCsv, toCsv } = require("./csvService");

function importStudents(state, input) {
  const defaultClass = cleanClassLevel(input.classLevel);
  const defaultStream = cleanClassStream(input.classStream, defaultClass);
  const defaultGender = input.gender === undefined ? "Not specified" : cleanGender(input.gender);
  if (typeof input.csv !== "string" || !input.csv.trim()) {
    throw createHttpError(400, "Choose a non-empty CSV file to upload.");
  }

  const rows = parseCsv(input.csv);
  if (rows.length < 2) throw createHttpError(400, "The CSV needs a header row and at least one student.");
  if (rows.length - 1 > 5000) throw createHttpError(400, "A single upload can contain at most 5,000 students.");

  const normalizeHeader = (value) => value.trim().toLowerCase().replace(/[\s_-]/g, "");
  const headers = rows[0].map(normalizeHeader);
  const studentNumberIndex = headers.findIndex((value) =>
    ["studentnumber", "studentid", "id", "admissionnumber"].includes(value),
  );
  const nameIndex = headers.findIndex((value) =>
    ["name", "studentname", "fullname"].includes(value),
  );
  const classIndex = headers.findIndex((value) =>
    ["classlevel", "class", "level", "grade"].includes(value),
  );
  const streamIndex = headers.findIndex((value) =>
    ["classstream", "stream", "program"].includes(value),
  );
  const genderIndex = headers.findIndex((value) => ["gender", "sex"].includes(value));
  if (studentNumberIndex === -1 || nameIndex === -1) {
    throw createHttpError(400, "CSV headers must include Student ID (or studentNumber) and Student Name (or name).");
  }

  const seenNumbers = new Set(state.students.map((student) => student.studentNumber.toLowerCase()));
  const accepted = [];
  const skipped = [];
  for (let index = 1; index < rows.length; index += 1) {
    const values = rows[index];
    const rowNumber = index + 1;
    try {
      const studentNumber = cleanText(values[studentNumberIndex], "Student ID", 40);
      const name = cleanText(values[nameIndex], "Student name", 100);
      const classLevel = classIndex >= 0 && values[classIndex]?.trim()
        ? cleanClassLevel(values[classIndex])
        : defaultClass;
      const classStreamValue = streamIndex >= 0 && values[streamIndex]?.trim()
        ? values[streamIndex]
        : defaultStream?.startsWith(`${classLevel} `) ? defaultStream : null;
      const classStream = cleanClassStream(classStreamValue, classLevel);
      const gender = genderIndex >= 0 && values[genderIndex]?.trim()
        ? cleanGender(values[genderIndex])
        : defaultGender;
      if (seenNumbers.has(studentNumber.toLowerCase())) {
        skipped.push({ row: rowNumber, studentNumber, reason: "Student ID is already registered or repeated in this file." });
        continue;
      }
      seenNumbers.add(studentNumber.toLowerCase());
      accepted.push({
        name,
        studentNumber,
        classLevel,
        classId: state.classes?.find((item) => item.name === (classStream || classLevel))?.id
          || DEFAULT_CLASS_IDS.get(classStream || classLevel)
          || null,
        academicYearId: state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
        ...(classStream ? { classStream } : {}),
        gender,
      });
    } catch (error) {
      skipped.push({
        row: rowNumber,
        studentNumber: values[studentNumberIndex]?.trim() || "",
        reason: error.message,
      });
    }
  }

  const workingState = {
    ...state,
    areas: state.areas.map((area) => ({ ...area, classStreams: [...(area.classStreams || [])] })),
    students: state.students.map((student) => ({ ...student })),
  };
  const students = accepted.map((student) => assignStudent(workingState, {
    id: randomUUID(),
    ...student,
    createdAt: new Date().toISOString(),
  }));
  state.areas = workingState.areas;
  state.students = workingState.students;
  return { imported: students.length, skipped, students };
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

module.exports = { buildAreaAssignmentsReport, buildReport, importStudents };
