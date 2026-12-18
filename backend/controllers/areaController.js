const { asyncHandler } = require("../middleware/validationMiddleware");
const assignmentModel = require("../models/assignmentModel");
const areaModel = require("../models/areaModel");
const { updateState } = require("../models/stateModel");

const createArea = asyncHandler(async (request, response) => {
  const area = await updateState((state) => areaModel.addArea(state, request.body));
  response.status(201).json(area);
});

const updateArea = asyncHandler(async (request, response) => {
  const area = await updateState((state) =>
    areaModel.updateArea(state, request.params.id, request.body),
  );
  response.json(area);
});

const removeArea = asyncHandler(async (request, response) => {
  await updateState((state) => areaModel.deleteArea(state, request.params.id));
  response.status(204).end();
});

const removeAreas = asyncHandler(async (request, response) => {
  const deleted = await updateState((state) =>
    areaModel.deleteAreas(state, request.body.areaIds, request.body.destinations || {}),
  );
  response.json({ deleted });
});

const unassignStudents = asyncHandler(async (request, response) => {
  const result = await updateState((state) =>
    areaModel.unassignStudentsFromAreas(state, request.body.areaIds),
  );
  response.json(result);
});

const balanceAssignments = asyncHandler(async (_request, response) => {
  const result = await updateState((state) => assignmentModel.balanceAreaAssignments(state));
  response.json(result);
});

const setAreaChief = asyncHandler(async (request, response) => {
  const area = await updateState((state) =>
    areaModel.setAreaChief(state, request.params.id, request.body.studentId),
  );
  response.json(area);
});

module.exports = { balanceAssignments, createArea, removeArea, removeAreas, setAreaChief, unassignStudents, updateArea };
