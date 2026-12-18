const { randomUUID } = require("node:crypto");
const { DEFAULT_ACADEMIC_YEAR_ID, DEFAULT_SCHOOL_ID } = require("../config/db");
const { createHttpError } = require("../middleware/validationMiddleware");

const nextLevel = { L3: "L4", L4: "L5", L5: "L5" };

function nextClassName(name) {
  const match = /^(L[345])(?:\s+(.*))?$/.exec(name);
  if (!match) return name;
  const next = nextLevel[match[1]];
  let stream = match[2] || "";
  if (match[1] === "L3" && /^Elect [AB]$/.test(stream)) stream = "Elect";
  if (match[1] === "L3" && stream === "SOD C") stream = "SOD B";
  return [next, stream].filter(Boolean).join(" ");
}

function createNextYearClasses(state, academicYearId) {
  const names = [...new Set([
    ...state.classes.filter((item) => item.name.startsWith("L3")).map((item) => item.name),
    ...state.classes.map((item) => nextClassName(item.name)),
  ])];
  return names.map((name) => ({
    id: randomUUID(),
    name,
    status: "Active",
    academicYearId,
    schoolId: DEFAULT_SCHOOL_ID,
  }));
}

function promoteStudents(state) {
  if (!state.academicYearId || !state.classes?.length) {
    throw createHttpError(409, "Start a new academic year before promoting students.");
  }
  const classIds = new Map(state.classes.map((item) => [item.name, item.id]));
  const studentNumbersByClass = new Set();
  for (const student of state.students) {
    const currentClass = student.classStream || student.classLevel;
    const targetClass = student.academicYearId === state.academicYearId
      ? currentClass
      : currentClass ? nextClassName(currentClass) : "";
    if (!targetClass) continue;
    const identity = `${targetClass.toLowerCase()}\u0000${String(student.studentNumber).toLowerCase()}`;
    if (studentNumbersByClass.has(identity)) {
      throw createHttpError(409, `Cannot promote students into ${targetClass}: duplicate student ID ${student.studentNumber}. Resolve the duplicate before promoting this class.`);
    }
    studentNumbersByClass.add(identity);
  }
  let promoted = 0;
  for (const student of state.students) {
    if (student.academicYearId === state.academicYearId) continue;
    const currentClass = student.classStream || student.classLevel;
    if (!currentClass) {
      student.academicYearId = state.academicYearId;
      student.classId = null;
      promoted += 1;
      continue;
    }
    const promotedClass = nextClassName(currentClass);
    const classId = classIds.get(promotedClass);
    if (!classId) {
      throw createHttpError(409, `Cannot promote ${student.name}: ${promotedClass} is not available in the active academic year.`);
    }
    student.classLevel = promotedClass.slice(0, 2);
    if (student.classStream) student.classStream = promotedClass;
    student.classId = classId;
    student.academicYearId = state.academicYearId;
    promoted += 1;
  }
  return { promoted, academicYear: state.academicYear };
}

function startAcademicYear(state, input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 40) {
    throw createHttpError(400, "Provide an academic year name with 1 to 40 characters.");
  }
  if (name.toLowerCase() === String(state.academicYear || "").toLowerCase()) {
    throw createHttpError(409, "This academic year is already active.");
  }
  const mode = input.promotionMode === undefined ? state.settings.promotionMode : input.promotionMode;
  if (!["AUTOMATIC", "MANUAL"].includes(mode)) {
    throw createHttpError(400, "Choose automatic or manual student promotion.");
  }
  const academicYearId = randomUUID();
  state.academicYear = name;
  state.academicYearId = academicYearId;
  state.settings.promotionMode = mode;
  state.classes = createNextYearClasses(state, academicYearId);
  if (mode === "AUTOMATIC") {
    return { ...promoteStudents(state), promotionMode: mode };
  }
  return { promoted: 0, academicYear: name, promotionMode: mode };
}

function promoteToActiveAcademicYear(state) {
  if (state.academicYearId === DEFAULT_ACADEMIC_YEAR_ID) {
    throw createHttpError(409, "Start a new academic year before promoting students.");
  }
  return { ...promoteStudents(state), promotionMode: state.settings.promotionMode };
}

module.exports = { nextClassName, promoteToActiveAcademicYear, startAcademicYear };
