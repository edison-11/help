const { asyncHandler, createHttpError, validCapacity } = require("../middleware/validationMiddleware");
const { getState, updateState } = require("../models/stateModel");
const classificationService = require("../services/classificationService");

const downloadAreaAssignments = asyncHandler(async (_request, response) => {
  const { filename, csv } = classificationService.buildAreaAssignmentsReport(await getState());
  response
    .type("text/csv")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(csv);
});

const downloadAreaAssignment = asyncHandler(async (request, response) => {
  const { filename, csv } = classificationService.buildAreaAssignmentsReport(
    await getState(),
    request.params.areaId,
  );
  response
    .type("text/csv")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(csv);
});

const updateSettings = asyncHandler(async (request, response) => {
  const settings = await updateState((state) => {
    const { defaultCapacity, autoCreateAreas } = request.body;
    const capacity = defaultCapacity === undefined
      ? state.settings.defaultCapacity
      : validCapacity(defaultCapacity);
    let autoCreate = state.settings.autoCreateAreas;
    if (autoCreateAreas !== undefined) {
      if (typeof autoCreateAreas !== "boolean") {
        throw createHttpError(400, "Automatic area creation must be enabled or disabled.");
      }
      autoCreate = autoCreateAreas;
    }
    state.settings.defaultCapacity = capacity;
    state.settings.autoCreateAreas = autoCreate;
    return state.settings;
  });
  response.json(settings);
});

const importStudentList = asyncHandler(async (request, response) => {
  const result = await updateState((state) =>
    classificationService.importStudents(state, request.body),
  );
  response.status(201).json(result);
});

const downloadReport = asyncHandler(async (request, response) => {
  const { filename, csv } = classificationService.buildReport(
    await getState(),
    request.query.classLevel,
    request.query.gender,
  );
  response
    .type("text/csv")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(csv);
});

module.exports = {
  downloadAreaAssignment,
  downloadAreaAssignments,
  downloadReport,
  importStudentList,
  updateSettings,
};
