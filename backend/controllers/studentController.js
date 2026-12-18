const { asyncHandler } = require("../middleware/validationMiddleware");
const { getPool } = require("../config/db");
const studentModel = require("../models/studentModel");
const { updateState } = require("../models/stateModel");

const createStudent = asyncHandler(async (request, response) => {
  const student = await updateState((state) => studentModel.addStudent(state, request.body));
  response.status(201).json(student);
});

const importStudentList = asyncHandler(async (request, response) => {
  const result = await updateState((state) => studentModel.importStudents(state, request.body));
  await verifyImportedStudentsSaved(result.students);
  response.status(201).json(result);
});

const importStudentWorkbook = asyncHandler(async (request, response) => {
  const result = await updateState((state) => studentModel.importStudentWorksheets(state, request.body));
  await verifyImportedStudentsSaved(result.students);
  response.status(201).json(result);
});

async function verifyImportedStudentsSaved(students) {
  if (process.env.NODE_ENV === "test" || students.length === 0) return;
  const studentIds = students.map((student) => student.id);
  const [savedStudents] = await getPool().query(
    "SELECT id FROM students WHERE id IN (?)",
    [studentIds],
  );
  if (savedStudents.length !== studentIds.length) {
    const error = new Error("Some uploaded students already existed as archived records. Re-upload the list to restore them to the roster.");
    error.status = 500;
    throw error;
  }
}

const removeStudent = asyncHandler(async (request, response) => {
  await updateState((state) => studentModel.deleteStudent(state, request.params.id));
  response.status(204).end();
});

const removeStudents = asyncHandler(async (request, response) => {
  const deleted = await updateState((state) => studentModel.deleteStudents(state, request.body.studentIds));
  response.json({ deleted });
});

const updateStudentArea = asyncHandler(async (request, response) => {
  const student = await updateState((state) =>
    studentModel.moveStudentToArea(state, request.params.id, request.body.areaId),
  );
  response.json(student);
});

const updateStudentCleaningBlock = asyncHandler(async (request, response) => {
  const student = await updateState((state) =>
    studentModel.setCleaningBlocked(state, request.params.id, request.body.blocked),
  );
  response.json(student);
});

module.exports = {
  createStudent,
  importStudentList,
  importStudentWorkbook,
  removeStudent,
  removeStudents,
  updateStudentCleaningBlock,
  updateStudentArea,
};
