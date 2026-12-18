const { createHttpError } = require("../middleware/validationMiddleware");

function validateWeekStart(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createHttpError(400, "Choose the Monday that starts the assignment week.");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || parsed.getUTCDay() !== 1) {
    throw createHttpError(400, "The assignment week must start on a valid Monday.");
  }
  return value;
}

module.exports = { validateWeekStart };
