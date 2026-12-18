const { randomUUID } = require("node:crypto");
const { createHttpError } = require("../middleware/validationMiddleware");

const fieldTypes = new Set(["short_text", "long_text", "number", "quantity", "date", "yes_no", "dropdown"]);

function validDate(value) {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!dateParts) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateDefaultValue(field, value) {
  if (!value) return;
  if (field.type === "short_text" && value.length > 500) {
    throw createHttpError(400, `The default for “${field.label}” must be 500 characters or fewer.`);
  }
  if (field.type === "long_text" && value.length > 10000) {
    throw createHttpError(400, `The default for “${field.label}” must be 10,000 characters or fewer.`);
  }
  if (field.type === "number" && !Number.isFinite(Number(value))) {
    throw createHttpError(400, `Enter a valid default number for “${field.label}”.`);
  }
  if (field.type === "quantity") {
    const quantity = Number(value);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100000) {
      throw createHttpError(400, `Enter a whole-number default quantity from 0 to 100,000 for “${field.label}”.`);
    }
  }
  if (field.type === "date" && !validDate(value)) {
    throw createHttpError(400, `Enter a valid default date for “${field.label}”.`);
  }
  if (field.type === "yes_no" && value !== "Yes" && value !== "No") {
    throw createHttpError(400, `Choose yes or no as the default for “${field.label}”.`);
  }
  if (field.type === "dropdown" && !field.options.includes(value)) {
    throw createHttpError(400, `Choose a listed option as the default for “${field.label}”.`);
  }
}

function createForm(state, input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const description = typeof input?.description === "string" ? input.description.trim() : "";
  if (!name || name.length > 120 || description.length > 1000) {
    throw createHttpError(400, "Provide a form name up to 120 characters and a description up to 1,000 characters.");
  }
  if ((state.studentForms || []).some((form) => form.name.toLowerCase() === name.toLowerCase())) {
    throw createHttpError(409, "A form with this name already exists.");
  }
  if (!Array.isArray(input?.fields) || input.fields.length < 1 || input.fields.length > 50) {
    throw createHttpError(400, "Add between 1 and 50 questions to the form.");
  }

  const fields = input.fields.map((field) => {
    const label = typeof field?.label === "string" ? field.label.trim() : "";
    if (!label || label.length > 160 || !fieldTypes.has(field.type) || typeof field.required !== "boolean") {
      throw createHttpError(400, "Each question needs a label, a supported type, and a required setting.");
    }
    if (field.defaultValue !== undefined && typeof field.defaultValue !== "string") {
      throw createHttpError(400, `The default value for “${label}” must be text.`);
    }
    const defaultValue = typeof field.defaultValue === "string" ? field.defaultValue.trim() : "";
    let options = [];
    if (field.type === "dropdown") {
      if (!Array.isArray(field.options) || field.options.length < 2 || field.options.length > 50) {
        throw createHttpError(400, "Dropdown questions need between 2 and 50 choices.");
      }
      options = field.options.map((option) => typeof option === "string" ? option.trim() : "");
      if (options.some((option) => !option || option.length > 120)
        || new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
        throw createHttpError(400, "Dropdown choices must be unique, non-empty, and at most 120 characters.");
      }
    }
    validateDefaultValue({ label, type: field.type, options }, defaultValue);
    return {
      id: randomUUID(),
      label,
      type: field.type,
      required: field.required,
      options,
      defaultValue,
    };
  });

  const now = new Date().toISOString();
  const form = {
    id: randomUUID(),
    name,
    description,
    fields,
    createdAt: now,
    updatedAt: now,
  };
  state.studentForms = [...(state.studentForms || []), form];
  return form;
}

function normalizeAnswer(field, input) {
  const value = input === undefined || input === null ? "" : input;
  if (typeof value !== "string" && typeof value !== "number") {
    throw createHttpError(400, `The answer for “${field.label}” must be text or a number.`);
  }
  const answer = String(value).trim();
  if (!answer) {
    if (field.required) throw createHttpError(400, `Answer “${field.label}” before saving this response.`);
    return "";
  }

  if (field.type === "short_text" && answer.length > 500) {
    throw createHttpError(400, `The answer for “${field.label}” must be 500 characters or fewer.`);
  }
  if (field.type === "long_text" && answer.length > 10000) {
    throw createHttpError(400, `The answer for “${field.label}” must be 10,000 characters or fewer.`);
  }
  if (field.type === "number" && !Number.isFinite(Number(answer))) {
    throw createHttpError(400, `Enter a valid number for “${field.label}”.`);
  }
  if (field.type === "quantity") {
    const quantity = Number(answer);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100000) {
      throw createHttpError(400, `Enter a whole-number quantity from 0 to 100,000 for “${field.label}”.`);
    }
    return quantity;
  }
  if (field.type === "date") {
    if (!validDate(answer)) {
      throw createHttpError(400, `Enter a valid date for “${field.label}”.`);
    }
  }
  if (field.type === "yes_no" && answer !== "Yes" && answer !== "No") {
    throw createHttpError(400, `Choose yes or no for “${field.label}”.`);
  }
  if (field.type === "dropdown" && !field.options.includes(answer)) {
    throw createHttpError(400, `Choose one of the listed options for “${field.label}”.`);
  }
  return answer;
}

function responseValues(state, form, input) {
  const studentName = typeof input?.studentName === "string" ? input.studentName.trim() : "";
  if (!studentName || studentName.length > 160
    || !state.students.some((student) => student.name === studentName && student.status !== "Archived")) {
    throw createHttpError(404, "Choose a student from the current roster.");
  }
  if (!input.answers || typeof input.answers !== "object" || Array.isArray(input.answers)) {
    throw createHttpError(400, "Provide answers for the form questions.");
  }

  const fieldIds = new Set(form.fields.map((field) => field.id));
  if (Object.keys(input.answers).some((fieldId) => !fieldIds.has(fieldId))) {
    throw createHttpError(400, "The response includes an unknown form question.");
  }
  const answers = Object.fromEntries(form.fields.map((field) => [
    field.id,
    normalizeAnswer(field, input.answers[field.id]),
  ]));
  return { studentName, answers };
}

function saveResponse(state, formId, input) {
  const form = (state.studentForms || []).find((item) => item.id === formId);
  if (!form) throw createHttpError(404, "Student form not found.");
  const { studentName, answers } = responseValues(state, form, input);
  const response = {
    id: randomUUID(),
    formId: form.id,
    studentName,
    answers,
    submittedAt: new Date().toISOString(),
  };
  state.studentFormResponses = [...(state.studentFormResponses || []), response];
  return response;
}

function updateResponse(state, formId, responseId, input) {
  const form = (state.studentForms || []).find((item) => item.id === formId);
  if (!form) throw createHttpError(404, "Student form not found.");
  const response = (state.studentFormResponses || []).find((item) =>
    item.id === responseId && item.formId === formId);
  if (!response) throw createHttpError(404, "Student form response not found.");
  const values = responseValues(state, form, input);
  response.studentName = values.studentName;
  response.answers = values.answers;
  return response;
}

function removeForm(state, formId) {
  const form = (state.studentForms || []).find((item) => item.id === formId);
  if (!form) throw createHttpError(404, "Student form not found.");
  state.studentForms = state.studentForms.filter((item) => item.id !== formId);
  state.studentFormResponses = (state.studentFormResponses || [])
    .filter((response) => response.formId !== formId);
  return form;
}

module.exports = { createForm, removeForm, saveResponse, updateResponse };
