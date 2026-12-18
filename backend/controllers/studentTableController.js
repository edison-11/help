const { asyncHandler } = require("../middleware/validationMiddleware");
const studentTableModel = require("../models/studentTableModel");
const { updateState } = require("../models/stateModel");

const saveStudentTables = asyncHandler(async (request, response) => {
  const result = await updateState((state) => studentTableModel.appendTables(state, request.body));
  response.status(result.tables.length ? 201 : 200).json(result);
});

const removeCustomStudentTables = asyncHandler(async (request, response) => {
  const result = await updateState((state) => studentTableModel.removeCustomTables(state));
  response.json(result);
});

const removeSelectedStudentTables = asyncHandler(async (request, response) => {
  const result = await updateState((state) => studentTableModel.removeSelectedTables(state, request.body?.tableIds));
  response.json(result);
});

const updateStudentTable = asyncHandler(async (request, response) => {
  const table = await updateState((state) =>
    studentTableModel.updateTable(state, request.params.id, request.body),
  );
  response.json(table);
});

const removeStudentTable = asyncHandler(async (request, response) => {
  const table = await updateState((state) =>
    studentTableModel.removeCustomTable(state, request.params.id),
  );
  response.json(table);
});

const setStudentTableChief = asyncHandler(async (request, response) => {
  const table = await updateState((state) =>
    studentTableModel.setTableChief(state, request.params.id, request.body.studentId),
  );
  response.json(table);
});

module.exports = {
  removeStudentTable,
  removeCustomStudentTables,
  removeSelectedStudentTables,
  saveStudentTables,
  setStudentTableChief,
  updateStudentTable,
};
