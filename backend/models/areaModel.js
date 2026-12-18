const { randomUUID } = require("node:crypto");
const {
  cleanAreaGenderRule,
  cleanText,
  createHttpError,
  validCapacity,
} = require("../middleware/validationMiddleware");
const { DEFAULT_SCHOOL_ID } = require("../config/db");

function createArea(state, name, capacity = state.settings.defaultCapacity, genderRule = "Any", quotas = {}, location = "") {
  const area = {
    id: randomUUID(),
    name,
    location,
    capacity,
    schoolId: DEFAULT_SCHOOL_ID,
    chiefStudentId: null,
    genderRule,
    boysRequired: quotas.boysRequired ?? null,
    girlsRequired: quotas.girlsRequired ?? null,
    teamRule: "",
    classStreams: [],
    createdAt: new Date().toISOString(),
  };
  state.areas.push(area);
  return area;
}

function ensureAreaChief(state, areaId) {
  const area = state.areas.find((item) => item.id === areaId);
  if (!area) return;
  const members = state.students.filter((student) => student.areaId === areaId);
  if (!members.some((student) => student.id === area.chiefStudentId)) {
    area.chiefStudentId = members[0]?.id || null;
  }
}

function setAreaChief(state, areaId, studentId) {
  const area = state.areas.find((item) => item.id === areaId);
  if (!area) throw createHttpError(404, "Area not found.");
  if (typeof studentId !== "string" || !studentId.trim()
    || !state.students.some((student) => student.id === studentId && student.areaId === area.id)) {
    throw createHttpError(400, "Choose an area chief from the students assigned to this area.");
  }
  area.chiefStudentId = studentId;
  return area;
}

function addArea(state, input) {
  const name = cleanText(input.name, "Area name", 60);
  const location = input.location ? cleanText(input.location, "Location", 100) : "";
  const hasGenderQuotas = input.boysRequired !== undefined || input.girlsRequired !== undefined;
  if (hasGenderQuotas) {
    const boysRequired = input.boysRequired ?? 0;
    const girlsRequired = input.girlsRequired ?? 0;
    if (!Number.isInteger(boysRequired) || boysRequired < 0 || boysRequired > 10000
      || !Number.isInteger(girlsRequired) || girlsRequired < 0 || girlsRequired > 10000) {
      throw createHttpError(400, "Boy and girl counts must be whole numbers from 0 to 10,000.");
    }
    const capacity = boysRequired + girlsRequired;
    if (capacity < 1 || capacity > 10000) {
      throw createHttpError(400, "Select at least one gender and enter a total from 1 to 10,000 students.");
    }
    const genderRule = boysRequired && girlsRequired ? "Any" : boysRequired ? "Male" : "Female";
    return createArea(state, name, capacity, genderRule, { boysRequired, girlsRequired }, location);
  }
  const capacity = input.capacity === undefined
    ? state.settings.defaultCapacity
    : validCapacity(input.capacity);
  const genderRule = cleanAreaGenderRule(input.genderRule);
  return createArea(state, name, capacity, genderRule, {}, location);
}

function updateArea(state, id, updates) {
  const area = state.areas.find((item) => item.id === id);
  if (!area) throw createHttpError(404, "Area not found.");
  const name = updates.name === undefined ? area.name : cleanText(updates.name, "Area name", 60);
  const location = updates.location === undefined ? (area.location || "") : updates.location ? cleanText(updates.location, "Location", 100) : "";
  const hasGenderQuotas = updates.boysRequired !== undefined || updates.girlsRequired !== undefined;
  let capacity = updates.capacity === undefined ? area.capacity : validCapacity(updates.capacity);
  let genderRule = updates.genderRule === undefined
    ? area.genderRule || "Any"
    : cleanAreaGenderRule(updates.genderRule);
  let boysRequired = area.boysRequired ?? null;
  let girlsRequired = area.girlsRequired ?? null;
  if (hasGenderQuotas) {
    boysRequired = updates.boysRequired === undefined ? area.boysRequired ?? 0 : updates.boysRequired;
    girlsRequired = updates.girlsRequired === undefined ? area.girlsRequired ?? 0 : updates.girlsRequired;
    if (!Number.isInteger(boysRequired) || boysRequired < 0 || boysRequired > 10000
      || !Number.isInteger(girlsRequired) || girlsRequired < 0 || girlsRequired > 10000) {
      throw createHttpError(400, "Boy and girl counts must be whole numbers from 0 to 10,000.");
    }
    capacity = boysRequired + girlsRequired;
    if (capacity < 1 || capacity > 10000) {
      throw createHttpError(400, "Select at least one gender and enter a total from 1 to 10,000 students.");
    }
    genderRule = boysRequired && girlsRequired ? "Any" : boysRequired ? "Male" : "Female";
  }
  if (genderRule === "Male" && (area.girlsRequired || 0) > 0) {
    if (!hasGenderQuotas) throw createHttpError(409, "This area has configured girl places, so it cannot be restricted to boys only.");
  }
  if (genderRule === "Female" && (area.boysRequired || 0) > 0) {
    if (!hasGenderQuotas) throw createHttpError(409, "This area has configured boy places, so it cannot be restricted to girls only.");
  }
  const count = state.students.filter((student) => student.areaId === area.id).length;
  const quotaTotal = (boysRequired ?? 0) + (girlsRequired ?? 0);
  if (quotaTotal && capacity < quotaTotal) {
    throw createHttpError(409, "Capacity cannot be lower than the configured boy and girl counts.");
  }
  if (capacity < count) {
    throw createHttpError(409, "Capacity cannot be lower than the number of students already assigned.");
  }
  if (["Male", "Female"].includes(genderRule) && state.students.some((student) =>
    student.areaId === area.id && student.gender !== genderRule,
  )) {
    throw createHttpError(409, "Move students who do not match this gender restriction before changing it.");
  }
  area.name = name;
  area.location = location;
  area.capacity = capacity;
  area.genderRule = genderRule;
  area.boysRequired = boysRequired;
  area.girlsRequired = girlsRequired;
  for (const student of state.students.filter((item) => item.areaId === area.id)) {
    student.areaName = area.name;
  }
  return area;
}

function deleteArea(state, id) {
  const area = state.areas.find((item) => item.id === id);
  if (!area) throw createHttpError(404, "Area not found.");
  if (state.students.some((student) => student.areaId === area.id)) {
    throw createHttpError(409, "Move or remove this area's students before deleting it.");
  }
  state.areas = state.areas.filter((item) => item.id !== id);
}

function deleteAreas(state, areaIds, destinations = {}) {
  if (!Array.isArray(areaIds) || !areaIds.length) {
    throw createHttpError(400, "Select at least one area to delete.");
  }
  const selectedIds = new Set(areaIds);
  const selectedAreas = state.areas.filter((area) => selectedIds.has(area.id));
  if (selectedAreas.length !== selectedIds.size) throw createHttpError(404, "One or more selected areas no longer exist.");
  for (const student of state.students.filter((item) => selectedIds.has(item.areaId))) {
    const destinationId = destinations[student.id];
    if (destinationId === "__unassigned__") {
      student.areaId = null;
      student.areaName = "";
      continue;
    }
    if (!destinationId || selectedIds.has(destinationId)) {
      throw createHttpError(400, `Choose an area outside the selection for ${student.name}.`);
    }
    require("./assignmentModel").moveStudentToArea(state, student.id, destinationId);
  }
  state.areas = state.areas.filter((area) => !selectedIds.has(area.id));
  return selectedAreas.map((area) => area.name);
}

function unassignStudentsFromAreas(state, areaIds) {
  if (!Array.isArray(areaIds) || areaIds.length === 0
    || areaIds.length > 500
    || areaIds.some((id) => typeof id !== "string" || !id.trim())
    || new Set(areaIds).size !== areaIds.length) {
    throw createHttpError(400, "Select one or more valid areas to unassign.");
  }
  const selectedIds = new Set(areaIds);
  const selectedAreas = state.areas.filter((area) => selectedIds.has(area.id));
  if (selectedAreas.length !== selectedIds.size) {
    throw createHttpError(404, "One or more selected areas no longer exist.");
  }
  const students = state.students.filter((student) => selectedIds.has(student.areaId));
  for (const student of students) {
    student.areaId = null;
    student.areaName = "";
  }
  for (const areaId of selectedIds) ensureAreaChief(state, areaId);
  return { unassigned: students.length, areas: selectedAreas.map((area) => area.name) };
}

module.exports = {
  addArea,
  createArea,
  deleteArea,
  deleteAreas,
  ensureAreaChief,
  setAreaChief,
  unassignStudentsFromAreas,
  updateArea,
};
