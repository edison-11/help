const { asyncHandler } = require("../middleware/validationMiddleware");
const { getState } = require("../models/stateModel");
const automaticAssignmentService = require("../services/automaticAssignmentService");

const getAssignmentOptions = asyncHandler(async (_request, response) => {
  response.json(await automaticAssignmentService.getOptions(await getState()));
});

const generateAssignments = asyncHandler(async (request, response) => {
  const result = await automaticAssignmentService.generateAssignments(
    await getState(),
    request.body,
  );
  response.status(201).json(result);
});

module.exports = { generateAssignments, getAssignmentOptions };
