const {
  asyncHandler,
  createHttpError,
  validCapacity,
} = require("../middleware/validationMiddleware");
const { buildSnapshot } = require("../models/assignmentModel");
const { getState, updateState } = require("../models/stateModel");
const { buildAreaAssignmentsReport, buildReport } = require("../services/csvService");
const academicYearService = require("../services/academicYearService");

const getDashboard = asyncHandler(async (_request, response) => {
  response.json(buildSnapshot(await getState()));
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
    if (request.body.promotionMode !== undefined) {
      if (!["AUTOMATIC", "MANUAL"].includes(request.body.promotionMode)) {
        throw createHttpError(400, "Choose automatic or manual student promotion.");
      }
      state.settings.promotionMode = request.body.promotionMode;
    }
    return state.settings;
  });
  response.json(settings);
});

const startAcademicYear = asyncHandler(async (request, response) => {
  const result = await updateState((state) => academicYearService.startAcademicYear(state, request.body));
  response.status(201).json(result);
});

const promoteStudents = asyncHandler(async (_request, response) => {
  const result = await updateState((state) => academicYearService.promoteToActiveAcademicYear(state));
  response.json(result);
});

const downloadAreaAssignments = asyncHandler(async (_request, response) => {
  const { filename, csv } = buildAreaAssignmentsReport(await getState());
  response
    .type("text/csv")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(csv);
});

const downloadAreaAssignment = asyncHandler(async (request, response) => {
  const { filename, csv } = buildAreaAssignmentsReport(
    await getState(),
    request.params.areaId,
  );
  response
    .type("text/csv")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(csv);
});

const downloadReport = asyncHandler(async (request, response) => {
  const { filename, csv } = buildReport(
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
  getDashboard,
  promoteStudents,
  startAcademicYear,
  updateSettings,
};
