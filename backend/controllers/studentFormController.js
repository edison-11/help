const { asyncHandler } = require("../middleware/validationMiddleware");
const studentFormModel = require("../models/studentFormModel");
const { updateState } = require("../models/stateModel");

const createStudentForm = asyncHandler(async (request, response) => {
  const form = await updateState((state) => studentFormModel.createForm(state, request.body));
  response.status(201).json(form);
});

const saveStudentFormResponse = asyncHandler(async (request, response) => {
  const savedResponse = await updateState((state) =>
    studentFormModel.saveResponse(state, request.params.id, request.body),
  );
  response.status(201).json(savedResponse);
});

const updateStudentFormResponse = asyncHandler(async (request, response) => {
  const savedResponse = await updateState((state) =>
    studentFormModel.updateResponse(state, request.params.id, request.params.responseId, request.body),
  );
  response.json(savedResponse);
});

const removeStudentForm = asyncHandler(async (request, response) => {
  const form = await updateState((state) => studentFormModel.removeForm(state, request.params.id));
  response.json(form);
});

module.exports = {
  createStudentForm,
  removeStudentForm,
  saveStudentFormResponse,
  updateStudentFormResponse,
};
