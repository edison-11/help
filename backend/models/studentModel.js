const { randomUUID } = require("node:crypto");
const { assignStudent, moveStudentToArea } = require("./assignmentModel");
const { ensureAreaChief } = require("./areaModel");
const { parseCsv } = require("../services/csvService");
const {
  cleanClassLevel,
  cleanClassStream,
  cleanGender,
  cleanText,
  createHttpError,
} = require("../middleware/validationMiddleware");
const {
  DEFAULT_ACADEMIC_YEAR_ID,
  DEFAULT_CLASS_IDS,
  DEFAULT_SCHOOL_ID,
} = require("../config/db");

function classIdentity(student) {
  return student.classId
    || DEFAULT_CLASS_IDS.get(student.classStream || student.classLevel)
    || String(student.classStream || student.classLevel || "unassigned").trim().toLowerCase();
}

function classIdForState(state, className) {
  return state.classes?.find((item) => item.name === className)?.id
    || DEFAULT_CLASS_IDS.get(className)
    || null;
}

function studentNumberIdentity(studentNumber, classId) {
  return `${String(classId || "unassigned").toLowerCase()}\u0000${String(studentNumber).trim().toLowerCase()}`;
}

function studentNumberKey(studentNumber) {
  const value = String(studentNumber ?? "").trim().toLowerCase();
  return /^\d+$/.test(value) ? BigInt(value).toString() : value;
}

function createStudentNumberAllocator(state) {
  const usedNumbers = new Set();
  let highestNumber = 0n;
  const reserve = (studentNumber) => {
    const value = String(studentNumber ?? "").trim();
    if (!value) return;
    usedNumbers.add(studentNumberKey(value));
    if (/^\d+$/.test(value)) {
      const numericValue = BigInt(value);
      if (numericValue > highestNumber) highestNumber = numericValue;
    }
  };
  for (const student of state.students) reserve(student.studentNumber);
  for (const retired of state.retiredStudentNumbers || []) {
    reserve(typeof retired === "string" ? retired : retired?.studentNumber);
  }
  let nextNumber = highestNumber + 1n;
  return (providedNumber) => {
    const value = String(providedNumber ?? "").trim();
    const key = value ? studentNumberKey(value) : "";
    if (key && !usedNumbers.has(key)) {
      usedNumbers.add(key);
      return value;
    }
    while (usedNumbers.has(studentNumberKey(nextNumber.toString()))) nextNumber += 1n;
    const generated = nextNumber.toString();
    nextNumber += 1n;
    usedNumbers.add(studentNumberKey(generated));
    return generated;
  };
}

function identityForStudent(student) {
  return studentNumberIdentity(student.studentNumber, classIdentity(student));
}

function identityForRetiredStudent(student) {
  if (!student || typeof student !== "object" || !student.studentNumber) return null;
  return studentNumberIdentity(student.studentNumber, classIdentity(student));
}

function addStudent(state, input) {
  const name = cleanText(input.name, "Student name", 100);
  const missingStudentNumber = input.studentNumber === undefined
    || input.studentNumber === null
    || (typeof input.studentNumber === "string" && !input.studentNumber.trim());
  const studentNumber = missingStudentNumber
    ? createStudentNumberAllocator(state)("")
    : cleanText(input.studentNumber, "Student ID", 40);
  const classLevel = input.classLevel === undefined ? "L3" : cleanClassLevel(input.classLevel);
  const classStream = cleanClassStream(input.classStream, classLevel);
  const gender = input.gender === undefined ? "Not specified" : cleanGender(input.gender);
  const classId = classIdForState(state, classStream || classLevel);
  const studentIdentity = studentNumberIdentity(studentNumber, classId);
  const retiredIdentities = new Set((state.retiredStudentNumbers || []).map(identityForRetiredStudent).filter(Boolean));
  if (state.students.some((student) => identityForStudent(student) === studentIdentity)
    || retiredIdentities.has(studentIdentity)) {
    throw createHttpError(409, "A student with this ID is already registered in this class.");
  }
  return assignStudent(state, {
    id: randomUUID(),
    name,
    studentNumber,
    classLevel,
    ...(classStream ? { classStream } : {}),
    schoolId: DEFAULT_SCHOOL_ID,
    classId,
    academicYearId: state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
    status: "Active",
    gender,
    cleaningBlocked: false,
    createdAt: new Date().toISOString(),
  });
}

function cleanImportedGender(value, fallback) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const normalized = text.toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ");
  const aliases = {
    m: "Male",
    boy: "Male",
    male: "Male",
    f: "Female",
    girl: "Female",
    female: "Female",
    other: "Other",
    "non binary": "Other",
    "prefer not to say": "Prefer not to say",
    unspecified: "Not specified",
    "not specified": "Not specified",
  };
  if (aliases[normalized]) return aliases[normalized];
  try {
    return cleanGender(text);
  } catch {
    return fallback;
  }
}

function importStudents(state, input) {
  const defaultClass = cleanClassLevel(input.classLevel);
  const defaultStream = cleanClassStream(input.classStream, defaultClass);
  const defaultGender = input.gender === undefined ? "Not specified" : cleanGender(input.gender);
  if (input.forceClass !== undefined && typeof input.forceClass !== "boolean") {
    throw createHttpError(400, "Choose whether the selected class should override worksheet class values.");
  }
  const forceClass = input.forceClass === true;
  if (typeof input.csv !== "string" || !input.csv.trim()) {
    throw createHttpError(400, "Choose a non-empty CSV file to upload.");
  }

  const rows = parseCsv(input.csv);
  if (rows.length < 2) throw createHttpError(400, "The CSV needs a header row and at least one student.");
  const normalizeHeader = (value) => value.trim().toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const isPersonNameHeader = (value) => [
    "name", "names", "fullname", "fullnames", "nameofstudent", "nameofstudents",
    "nameoflearner", "nameoflearners", "nameofpupil", "nameofpupils",
    "firstname", "studentfirstname", "givenname", "forename",
    "lastname", "studentlastname", "surname", "familyname",
  ].includes(value)
    || /^(students?|learners?|pupils?)(full)?names?$/.test(value)
    || /^(full)?namesof(students?|learners?|pupils?)$/.test(value);
  const headerAliases = {
    studentNumber: ["studentnumber", "studentno", "studentid", "studentcode", "learnerid", "learnernumber", "learnerno", "pupilid", "pupilnumber", "admissionnumber", "admissionno", "admno", "rollnumber", "rollno", "registrationnumber", "registrationno", "regno", "serialnumber", "serialno", "srno", "sno", "indexnumber", "indexno", "id", "no"],
    name: ["name", "names", "studentname", "studentnames", "studentfullname", "studentfullnames", "fullname", "fullnames", "learnername", "learnernames", "learnerfullname", "pupilname", "pupilnames", "nameofstudent", "nameoflearner", "nameofpupil"],
    firstName: ["firstname", "studentfirstname", "givenname", "forename"],
    lastName: ["lastname", "studentlastname", "surname", "familyname"],
    class: ["classlevel", "class", "level", "grade", "classgrade"],
    stream: ["classstream", "stream", "program", "programme", "section"],
    gender: ["gender", "sex"],
  };
  const indexesFor = (headers) => Object.fromEntries(Object.entries(headerAliases).map(([field, aliases]) => {
    let bestIndex = -1;
    let bestScore = 0;
    headers.forEach((value, index) => {
      let score = 0;
      if (aliases.includes(value)) {
        score = 70;
        if (field === "studentNumber" && value === "id") score = 10;
        if (field === "studentNumber" && value === "no") score = 5;
        if (field === "name" && ["name", "names"].includes(value)) score = 20;
        if (field === "name" && ["firstname", "studentfirstname", "givenname", "forename"].includes(value)) score = 15;
        if (field === "name" && ["lastname", "studentlastname", "surname", "familyname"].includes(value)) score = 10;
        if (field === "studentNumber" && /^(student|learner|pupil)(id|number|no|code)$/.test(value)) score = 100;
        if (field === "name" && /^(student|learner|pupil)(fullname|fullnames|name|names)$/.test(value)) score = 100;
        if (field === "name" && ["fullname", "fullnames", "nameofstudent", "nameoflearner", "nameofpupil"].includes(value)) score = 90;
      } else if (field === "studentNumber"
        && /^(students?|learners?|pupils?|admission|adm|roll|registration|reg|serial|sr|s|index)(id|no|num|number|code)$/.test(value)) {
        score = /^(student|learner|pupil)/.test(value) ? 100 : 75;
      } else if (field === "studentNumber" && /^(student|learner|pupil).*(id|no|num|number|code)$/.test(value)) {
        score = 95;
      } else if (field === "studentNumber"
        && /^(student|learner|pupil|admission|adm|roll|registration|reg|serial|index)/.test(value)
        && /(id|no|num|number|code)$/.test(value)) {
        score = 90;
      } else if (field === "studentNumber" && /^(id|no|number|num)(id|no|number|num)?$/.test(value)) {
        score = 30;
      } else if (field === "name" && isPersonNameHeader(value)) {
        score = /^(student|learner|pupil)/.test(value) ? 95 : 25;
      } else if (field === "name" && /^(surname|lastname|familyname)$/.test(value)) {
        score = 10;
      } else if (field === "class" && /^(class|grade|level)(name|level|grade)?$/.test(value)) {
        score = 80;
      } else if (field === "stream" && /^(class)?(stream|section|programme|program)$/.test(value)) {
        score = 80;
      }
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    return [field, bestIndex];
  }));
  let headerRowIndex = -1;
  let columns;
  for (let index = 0; index < Math.min(rows.length - 1, 20); index += 1) {
    const candidate = indexesFor(rows[index].map(normalizeHeader));
    if (candidate.name >= 0 || candidate.firstName >= 0) {
      headerRowIndex = index;
      columns = candidate;
      break;
    }
  }
  if (!columns) {
    throw createHttpError(400, "Could not match the student name column. Add a clear heading such as Student Name. Student IDs are optional and will be generated when missing.");
  }
  if (rows.length - headerRowIndex - 1 > 5000) throw createHttpError(400, "A single upload can contain at most 5,000 students.");
  const studentNumberIndex = columns.studentNumber;
  const nameIndex = columns.name;
  const firstNameIndex = columns.firstName;
  const lastNameIndex = columns.lastName;
  const classIndex = columns.class;
  const streamIndex = columns.stream;
  const genderIndex = columns.gender;

  const allocateStudentNumber = createStudentNumberAllocator(state);
  const accepted = [];
  const skipped = [];
  for (let index = headerRowIndex + 1; index < rows.length; index += 1) {
    const values = rows[index];
    const rowNumber = index + 1;
    try {
      const separateNamesAvailable = firstNameIndex >= 0 && lastNameIndex >= 0;
      const genericNameSelected = nameIndex >= 0
        && ["name", "names"].includes(normalizeHeader(rows[headerRowIndex][nameIndex]));
      const suppliedName = nameIndex >= 0 && !(separateNamesAvailable && genericNameSelected)
        ? values[nameIndex]
        : [firstNameIndex >= 0 ? values[firstNameIndex] : "", lastNameIndex >= 0 ? values[lastNameIndex] : ""]
          .filter(Boolean).join(" ");
      const name = cleanText(suppliedName, "Student name", 100);
      const classLevel = !forceClass && classIndex >= 0 && values[classIndex]?.trim()
        ? cleanClassLevel(values[classIndex])
        : defaultClass;
      const classStreamValue = !forceClass && streamIndex >= 0 && values[streamIndex]?.trim()
        ? values[streamIndex]
        : defaultStream?.startsWith(`${classLevel} `) ? defaultStream : null;
      const classStream = cleanClassStream(classStreamValue, classLevel);
      const gender = genderIndex >= 0 && values[genderIndex]?.trim()
        ? cleanImportedGender(values[genderIndex], defaultGender)
        : defaultGender;
      const providedStudentNumber = studentNumberIndex >= 0 ? values[studentNumberIndex] : "";
      const studentNumber = cleanText(allocateStudentNumber(providedStudentNumber), "Student ID", 40);
      const classId = classIdForState(state, classStream || classLevel);
      accepted.push({
        name,
        studentNumber,
        classLevel,
        classId,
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
  const students = accepted.map((student) => ({
    id: randomUUID(),
    ...student,
    schoolId: DEFAULT_SCHOOL_ID,
    status: "Active",
    areaId: null,
    areaName: "",
    createdAt: new Date().toISOString(),
  }));
  workingState.students.push(...students);
  state.areas = workingState.areas;
  state.students = workingState.students;
  return { imported: students.length, skipped, students };
}

function importStudentWorksheets(state, input) {
  if (!input || !Array.isArray(input.worksheets) || input.worksheets.length === 0) {
    throw createHttpError(400, "Choose at least one worksheet to upload.");
  }
  const workingState = {
    ...state,
    areas: state.areas.map((area) => ({ ...area, classStreams: [...(area.classStreams || [])] })),
    students: state.students.map((student) => ({ ...student })),
    retiredStudentNumbers: [...(state.retiredStudentNumbers || [])],
  };
  const worksheets = [];
  const allStudents = [];
  const allSkipped = [];
  let rowsInWorkbook = 0;

  for (const worksheet of input.worksheets) {
    if (!worksheet || typeof worksheet !== "object") {
      throw createHttpError(400, "Choose a valid worksheet and class for every sheet.");
    }
    const sheetName = cleanText(worksheet.sheetName, "Worksheet name", 60);
    const classLevel = cleanClassLevel(worksheet.classLevel);
    const classStream = cleanClassStream(worksheet.classStream, classLevel);
    if (!classStream) throw createHttpError(400, `Choose a class for worksheet ${sheetName}.`);
    const result = importStudents(workingState, {
      classLevel,
      classStream,
      gender: input.gender,
      csv: worksheet.csv,
      forceClass: true,
    });
    rowsInWorkbook += result.imported + result.skipped.length;
    if (rowsInWorkbook > 5000) {
      throw createHttpError(400, "A workbook upload can contain at most 5,000 student rows across all worksheets.");
    }
    worksheets.push({
      sheetName,
      classStream,
      imported: result.imported,
      skipped: result.skipped,
    });
    allStudents.push(...result.students);
    allSkipped.push(...result.skipped.map((item) => ({ ...item, sheetName })));
  }

  state.areas = workingState.areas;
  state.students = workingState.students;
  return {
    imported: allStudents.length,
    skipped: allSkipped,
    worksheets,
    students: allStudents,
  };
}

function deleteStudent(state, id) {
  const student = state.students.find((item) => item.id === id);
  if (!student) throw createHttpError(404, "Student not found.");
  const retiredIdentity = identityForStudent(student);
  const retiredStudents = state.retiredStudentNumbers || [];
  if (!retiredStudents.some((item) => identityForRetiredStudent(item) === retiredIdentity)) {
    state.retiredStudentNumbers = [...retiredStudents, {
      studentNumber: student.studentNumber,
      classId: classIdentity(student),
      classLevel: student.classLevel,
      classStream: student.classStream,
    }];
  }
  const previousAreaId = student.areaId;
  state.students = state.students.filter((item) => item.id !== id);
  ensureAreaChief(state, previousAreaId);
  for (const table of state.studentTables || []) {
    table.studentIds = (table.studentIds || []).filter((studentId) => studentId !== id);
    if (table.chiefStudentId === id) table.chiefStudentId = table.studentIds[0] || null;
  }
}

function deleteStudents(state, studentIds) {
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw createHttpError(400, "Select at least one student to remove.");
  }
  if (studentIds.length > 5000 || studentIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw createHttpError(400, "Choose a valid list of up to 5,000 students.");
  }
  const selectedIds = [...new Set(studentIds)];
  const selectedStudents = selectedIds.map((id) => state.students.find((student) => student.id === id));
  if (selectedStudents.some((student) => !student)) {
    throw createHttpError(404, "One or more selected students no longer exist. Refresh the roster and try again.");
  }

  const workingState = {
    ...state,
    students: state.students.map((student) => ({ ...student })),
    studentTables: (state.studentTables || []).map((table) => ({
      ...table,
      studentIds: [...(table.studentIds || [])],
    })),
    retiredStudentNumbers: [...(state.retiredStudentNumbers || [])],
  };
  for (const id of selectedIds) deleteStudent(workingState, id);
  state.students = workingState.students;
  state.studentTables = workingState.studentTables;
  state.retiredStudentNumbers = workingState.retiredStudentNumbers;
  return selectedStudents.map(({ id, name }) => ({ id, name }));
}

function setCleaningBlocked(state, studentId, blocked) {
  if (typeof blocked !== "boolean") {
    throw createHttpError(400, "Cleaning area block must be true or false.");
  }
  const student = state.students.find((item) => item.id === studentId);
  if (!student) throw createHttpError(404, "Student not found.");
  student.cleaningBlocked = blocked;
  if (blocked) {
    const previousAreaId = student.areaId;
    student.areaId = null;
    student.areaName = "";
    ensureAreaChief(state, previousAreaId);
  }
  return student;
}

module.exports = {
  addStudent,
  deleteStudent,
  deleteStudents,
  importStudents,
  importStudentWorksheets,
  moveStudentToArea,
  setCleaningBlocked,
};
