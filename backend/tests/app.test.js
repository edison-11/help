const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.ADMIN_EMAIL = "admin@school.local";
process.env.ADMIN_PASSWORD = "Admin@12345";
process.env.ADMIN_NAME = "Test Administrator";

const { ensureBootstrapAdmin } = require("../services/authService");
const { updateState } = require("../models/stateModel");
const { DEFAULT_ACADEMIC_YEAR_ID, DEFAULT_CLASS_IDS } = require("../config/db");

let server;
let baseUrl;
let cookie = "";

async function request(route, options = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const setCookie = response.headers.getSetCookie?.()[0];
  if (setCookie) cookie = setCookie.split(";")[0];
  return {
    status: response.status,
    body: response.status === 204 ? null : await response.json().catch(() => null),
  };
}

async function resetState() {
  const state = await request("/api/state");
  for (const student of state.body.students) {
    await request(`/api/students/${student.id}`, { method: "DELETE" });
  }
  for (const area of state.body.areas.slice(3)) {
    await request(`/api/areas/${area.id}`, { method: "DELETE" });
  }
  await request("/api/settings", { method: "PATCH", body: { defaultCapacity: 25, autoCreateAreas: true } });
  const cleanState = await request("/api/state");
  for (const area of cleanState.body.areas) {
    await request(`/api/areas/${area.id}`, { method: "PATCH", body: { capacity: 25 } });
  }
  await updateState((currentState) => {
    currentState.academicYear = "Default Academic Year";
    currentState.academicYearId = DEFAULT_ACADEMIC_YEAR_ID;
    currentState.settings.promotionMode = "MANUAL";
    currentState.classes = [...DEFAULT_CLASS_IDS].map(([name, id]) => ({ id, name, status: "Active" }));
    currentState.studentTables = [];
    currentState.studentTableSettings = { boysPerTable: 15, girlsPerTable: 15 };
    currentState.studentForms = [];
    currentState.studentFormResponses = [];
  });

}

before(async () => {
  const { app, statePromise } = require("../server");
  await statePromise;
  await updateState((state) => ensureBootstrapAdmin(state));
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { email: "admin@school.local", password: "Admin@12345" },
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("starting an academic year automatically promotes existing students without changing their IDs or areas", async () => {
  await resetState();
  const studentsToCreate = [
    { name: "L3 student", studentNumber: "PROMO-L3", classLevel: "L3", classStream: "L3 SOD C", gender: "Female" },
    { name: "L4 student", studentNumber: "PROMO-L4", classLevel: "L4", classStream: "L4 SOD A", gender: "Male" },
    { name: "L5 student", studentNumber: "PROMO-L5", classLevel: "L5", classStream: "L5 SOD B", gender: "Male" },
  ];
  const createdStudents = [];
  for (const student of studentsToCreate) {
    const created = await request("/api/students", { method: "POST", body: student });
    assert.equal(created.status, 201);
    createdStudents.push(created.body);
  }

  const started = await request("/api/academic-years", {
    method: "POST",
    body: { name: "2027-2028", promotionMode: "AUTOMATIC" },
  });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  assert.equal(started.body.promoted, 3);
  const state = await request("/api/state");
  assert.equal(state.body.academicYear, "2027-2028");
  assert.equal(state.body.students.find((student) => student.id === createdStudents[0].id).classStream, "L4 SOD B");
  assert.equal(state.body.students.find((student) => student.id === createdStudents[1].id).classStream, "L5 SOD A");
  assert.equal(state.body.students.find((student) => student.id === createdStudents[2].id).classStream, "L5 SOD B");
  assert.ok(state.body.students.every((student) => student.academicYearId === state.body.academicYearId));
  assert.ok(createdStudents.every((before) => {
    const after = state.body.students.find((student) => student.id === before.id);
    return after && after.studentNumber === before.studentNumber && after.areaId === before.areaId;
  }));
  assert.equal(state.body.settings.promotionMode, "AUTOMATIC");
});

test("manual academic-year promotion waits for the administrator and can only be applied once", async () => {
  await resetState();
  const created = await request("/api/students", {
    method: "POST",
    body: {
      name: "Manual promotion student",
      studentNumber: "PROMO-MANUAL",
      classLevel: "L3",
      classStream: "L3 Elect B",
    },
  });
  assert.equal(created.status, 201);

  const started = await request("/api/academic-years", {
    method: "POST",
    body: { name: "2027-2028", promotionMode: "MANUAL" },
  });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  let state = await request("/api/state");
  let student = state.body.students.find((item) => item.id === created.body.id);
  assert.equal(student.classStream, "L3 Elect B");
  assert.notEqual(student.academicYearId, state.body.academicYearId);

  const promoted = await request("/api/academic-years/promote", { method: "POST" });
  assert.equal(promoted.status, 200, JSON.stringify(promoted.body));
  assert.equal(promoted.body.promoted, 1);
  state = await request("/api/state");
  student = state.body.students.find((item) => item.id === created.body.id);
  assert.equal(student.classStream, "L4 Elect");
  assert.equal(student.academicYearId, state.body.academicYearId);

  const duplicatePromotion = await request("/api/academic-years/promote", { method: "POST" });
  assert.equal(duplicatePromotion.status, 200);
  assert.equal(duplicatePromotion.body.promoted, 0);
  assert.equal((await request("/api/state")).body.students.find((item) => item.id === created.body.id).classStream, "L4 Elect");
  await resetState();
});

test("admin sign-in remains available and the examination API is removed", async () => {
  const session = await request("/api/auth/me");
  assert.equal(session.status, 200);
  assert.equal(session.body.role, "Admin");

  const removedApi = await request("/api/examination");
  assert.equal(removedApi.status, 404);
});

test("cleaning locations seed once without replacing existing generic areas", () => {
  const { ensureCleaningLocations } = require("../config/cleaningLocations");
  const state = {
    areas: [
      { id: "area-1", name: "Area 1", capacity: 25 },
      { id: "area-2", name: "Area 2", capacity: 25 },
      { id: "area-3", name: "Area 3", capacity: 25 },
    ],
    students: [],
  };
  const added = ensureCleaningLocations(state);
  const teams = state.areas.filter((area) => area.teamRule === "FEMALE_1_MALE_3");

  assert.equal(added, 38);
  assert.equal(state.areas.length, 41);
  assert.equal(state.areas[0].name, "Area 1");
  assert.equal(state.areas.find((area) => area.name === "Dom 7").capacity, 4);
  assert.equal(state.areas.find((area) => area.name === "Dom Girls 6").genderRule, "Female");
  assert.deepEqual(teams[0].classStreams.length, 11);
  assert.equal(ensureCleaningLocations(state), 0);
});

test("dashboard totals count students and active area capacity from the current state", () => {
  const { buildSnapshot } = require("../models/assignmentModel");
  const snapshot = buildSnapshot({
    settings: {},
    academicYear: "2026-2027",
    areas: [
      { id: "active", name: "Active area", capacity: 4, status: "Active" },
      { id: "inactive", name: "Inactive area", capacity: 20, status: "Inactive" },
    ],
    students: [
      { id: "assigned", areaId: "active" },
      { id: "unassigned", areaId: null },
      { id: "in-inactive-area", areaId: "inactive" },
    ],
  });

  assert.equal(snapshot.academicYear, "2026-2027");
  assert.equal(snapshot.totals.students, 3);
  assert.equal(snapshot.totals.areas, 2);
  assert.equal(snapshot.totals.activeAreas, 1);
  assert.equal(snapshot.totals.assigned, 1);
  assert.equal(snapshot.totals.capacity, 4);
  assert.equal(snapshot.totals.available, 3);
});

test("students are balanced automatically and new areas are created when full", async () => {
  await request("/api/settings", { method: "PATCH", body: { defaultCapacity: 1 } });
  let state = await request("/api/state");
  for (const area of state.body.areas) {
    await request(`/api/areas/${area.id}`, { method: "PATCH", body: { capacity: 1 } });
  }
  const first = await request("/api/students", { method: "POST", body: { name: "Ava Lee", studentNumber: "S001", gender: "Female" } });
  const second = await request("/api/students", { method: "POST", body: { name: "Sam Kim", studentNumber: "S002", gender: "Male" } });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.notEqual(first.body.areaId, second.body.areaId);

  await request("/api/students", { method: "POST", body: { name: "Jo Park", studentNumber: "S003" } });
  const third = await request("/api/students", { method: "POST", body: { name: "Rae Fox", studentNumber: "S004" } });
  state = await request("/api/state");
  assert.equal(state.body.areas.length, 4);
  assert.equal(third.body.areaName, "Area 4");
  assert.deepEqual(state.body.areas.map((area) => area.studentCount), [1, 1, 1, 1]);
});

test("full areas reject assignment when automatic area creation is off", async () => {
  await resetState();
  await request("/api/settings", { method: "PATCH", body: { defaultCapacity: 1, autoCreateAreas: false } });
  const state = await request("/api/state");
  for (const area of state.body.areas) {
    await request(`/api/areas/${area.id}`, { method: "PATCH", body: { capacity: 1 } });
  }
  const initial = await request("/api/state");
  for (const area of initial.body.areas) {
    const result = await request("/api/students", {
      method: "POST",
      body: { name: `Learner ${area.id}`, studentNumber: `N${area.id}` },
    });
    assert.equal(result.status, 201);
  }
  const rejected = await request("/api/students", {
    method: "POST",
    body: { name: "Extra learner", studentNumber: "EXTRA" },
  });
  assert.equal(rejected.status, 409);
});

test("duplicate student IDs and capacity reductions below occupancy are rejected", async () => {
  await resetState();
  await request("/api/settings", { method: "PATCH", body: { defaultCapacity: 5, autoCreateAreas: true } });
  const initialState = await request("/api/state");
  for (const area of initialState.body.areas) {
    await request(`/api/areas/${area.id}`, { method: "PATCH", body: { capacity: 1 } });
  }
  for (let index = 1; index <= 4; index += 1) {
    await request("/api/students", {
      method: "POST",
      body: { name: `Learner ${index}`, studentNumber: `FILL-${index}` },
    });
  }
  const student = await request("/api/students", {
    method: "POST",
    body: { name: "Taylor", studentNumber: "DUP-1" },
  });
  const duplicate = await request("/api/students", {
    method: "POST",
    body: { name: "Another Taylor", studentNumber: "dup-1" },
  });
  const capacity = await request(`/api/areas/${student.body.areaId}`, {
    method: "PATCH",
    body: { capacity: 1 },
  });
  assert.equal(duplicate.status, 409);

  const sameNumberInAnotherClass = await request("/api/students", {
    method: "POST",
    body: { name: "Taylor from L4", studentNumber: "DUP-1", classLevel: "L4" },
  });
  assert.equal(sameNumberInAnotherClass.status, 201);
  assert.equal(capacity.status, 409);
  const stateAfterRejectedChange = await request("/api/state");
  assert.equal(stateAfterRejectedChange.body.areas.find((area) => area.id === student.body.areaId).capacity, 5);
  const invalidGender = await request("/api/students", {
    method: "POST",
    body: { name: "Invalid gender", studentNumber: "BAD-GENDER", gender: "unknown" },
  });
  assert.equal(invalidGender.status, 400);
});

test("manual student creation generates the next unused ID when left blank", async () => {
  await resetState();
  const created = await request("/api/students", {
    method: "POST",
    body: { name: "Manual Student", studentNumber: "", classLevel: "L5", classStream: "L5 SOD A" },
  });
  assert.equal(created.status, 201);
  assert.match(created.body.studentNumber, /^\d+$/);
  const state = await request("/api/state");
  assert.ok(state.body.students.some((student) => student.id === created.body.id));
});

test("selected area students can be unassigned without deleting the areas or students", async () => {
  await resetState();
  const student = await request("/api/students", {
    method: "POST",
    body: { name: "Unassign test student", studentNumber: "UNASSIGN-1", classLevel: "L5", gender: "Male" },
  });
  assert.equal(student.status, 201);
  assert.ok(student.body.areaId);

  const unassigned = await request("/api/areas/unassign", {
    method: "POST",
    body: { areaIds: [student.body.areaId] },
  });
  assert.equal(unassigned.status, 200);
  assert.equal(unassigned.body.unassigned, 1);

  const state = await request("/api/state");
  assert.ok(state.body.areas.some((area) => area.id === student.body.areaId));
  const savedStudent = state.body.students.find((item) => item.id === student.body.id);
  assert.equal(savedStudent.areaId, null);
  assert.equal(savedStudent.areaName, "");
});

test("area chiefs can be changed and are reassigned when the chief leaves", async () => {
  await resetState();
  const first = await request("/api/students", {
    method: "POST",
    body: { name: "First area student", studentNumber: "AREA-CHIEF-1", classLevel: "L3" },
  });
  const second = await request("/api/students", {
    method: "POST",
    body: { name: "Second area student", studentNumber: "AREA-CHIEF-2", classLevel: "L3" },
  });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const secondMovedToFirstArea = await request(`/api/students/${second.body.id}/area`, {
    method: "PATCH",
    body: { areaId: first.body.areaId },
  });
  assert.equal(secondMovedToFirstArea.status, 200);

  const savedArea = await request(`/api/areas/${first.body.areaId}/chief`, {
    method: "PATCH",
    body: { studentId: second.body.id },
  });
  assert.equal(savedArea.status, 200);
  assert.equal(savedArea.body.chiefStudentId, second.body.id);

  const invalidChief = await request(`/api/areas/${first.body.areaId}/chief`, {
    method: "PATCH",
    body: { studentId: "not-an-area-member" },
  });
  assert.equal(invalidChief.status, 400);

  const currentState = await request("/api/state");
  const destinationArea = currentState.body.areas.find((area) => area.id !== first.body.areaId);
  const moved = await request(`/api/students/${second.body.id}/area`, {
    method: "PATCH",
    body: { areaId: destinationArea.id },
  });
  assert.equal(moved.status, 200);
  const state = await request("/api/state");
  assert.equal(state.body.areas.find((area) => area.id === first.body.areaId).chiefStudentId, first.body.id);
  assert.equal(state.body.areas.find((area) => area.id === destinationArea.id).chiefStudentId, second.body.id);
});

test("saved student tables keep their members and append a new table for new students", async () => {
  await resetState();
  const firstStudents = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: [
        "studentNumber,name,gender",
        "TABLE-A1,Boy one,Male",
        "TABLE-A2,Boy two,Male",
        "TABLE-A3,Girl one,Female",
      ].join("\n"),
    },
  });
  assert.equal(firstStudents.status, 201);
  const firstIds = firstStudents.body.students.map((student) => student.id);
  const firstTable = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{ type: "boys-and-girls", studentIds: firstIds }],
    },
  });
  assert.equal(firstTable.status, 201, JSON.stringify(firstTable.body));
  assert.equal(firstTable.body.tables[0].name, "Table 1");
  assert.equal(firstTable.body.tables[0].chiefStudentId, firstIds[0]);

  const updatedChief = await request(`/api/student-tables/${firstTable.body.tables[0].id}/chief`, {
    method: "PATCH",
    body: { studentId: firstIds[1] },
  });
  assert.equal(updatedChief.status, 200);
  assert.equal(updatedChief.body.chiefStudentId, firstIds[1]);

  const newStudents = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nTABLE-B1,New boy one,Male\nTABLE-B2,New boy two,Male",
    },
  });
  assert.equal(newStudents.status, 201);
  const newIds = newStudents.body.students.map((student) => student.id);
  const appendedTable = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{ type: "boys-and-girls", studentIds: newIds }],
    },
  });
  assert.equal(appendedTable.status, 201, JSON.stringify(appendedTable.body));
  assert.equal(appendedTable.body.tables[0].name, "Table 2");

  const savedState = await request("/api/state");
  assert.deepEqual(savedState.body.studentTables.map((table) => table.name), ["Table 1", "Table 2"]);
  assert.deepEqual(savedState.body.studentTables[0].studentIds, firstIds);
  assert.equal(savedState.body.studentTables[0].chiefStudentId, firstIds[1]);
  assert.deepEqual(savedState.body.studentTables[1].studentIds, newIds);
  assert.deepEqual(savedState.body.studentTableSettings, { boysPerTable: 2, girlsPerTable: 1 });

  const updatedTable = await request(`/api/student-tables/${firstTable.body.tables[0].id}`, {
    method: "PATCH",
    body: { studentIds: [firstIds[0], newIds[0]] },
  });
  assert.equal(updatedTable.status, 200);
  assert.deepEqual(updatedTable.body.studentIds, [firstIds[0], newIds[0]]);
  assert.equal(updatedTable.body.chiefStudentId, firstIds[0]);
  const stateAfterTableUpdate = await request("/api/state");
  assert.deepEqual(stateAfterTableUpdate.body.studentTables[1].studentIds, [newIds[1]]);
  assert.equal(stateAfterTableUpdate.body.studentTables[1].chiefStudentId, newIds[1]);

  const invalidChief = await request(`/api/student-tables/${firstTable.body.tables[0].id}/chief`, {
    method: "PATCH",
    body: { studentId: newIds[1] },
  });
  assert.equal(invalidChief.status, 400);

  const duplicateMember = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{ type: "custom", studentIds: [firstIds[0]] }],
    },
  });
  assert.equal(duplicateMember.status, 409);

  const customStudent = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: [
        "studentNumber,name,gender",
        "TABLE-C1,Custom table student,Female",
        "TABLE-C2,Named table student,Female",
        "TABLE-C3,Duplicate title student,Female",
      ].join("\n"),
    },
  });
  assert.equal(customStudent.status, 201);
  const customTable = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{ type: "custom", studentIds: [customStudent.body.students[0].id] }],
    },
  });
  assert.equal(customTable.status, 201);
  assert.equal(customTable.body.tables[0].name, "Table 3");
  const removedCustomTable = await request(`/api/student-tables/${customTable.body.tables[0].id}`, {
    method: "DELETE",
  });
  assert.equal(removedCustomTable.status, 200);
  const afterCustomTableRemoval = await request("/api/state");
  assert.deepEqual(afterCustomTableRemoval.body.studentTables.map((table) => table.name), ["Table 1", "Table 2"]);

  const namedTable = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{
        type: "custom",
        title: "  Science table  ",
        studentIds: [customStudent.body.students[1].id],
      }],
    },
  });
  assert.equal(namedTable.status, 201, JSON.stringify(namedTable.body));
  assert.equal(namedTable.body.tables[0].name, "Science table");

  const duplicateTitle = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{
        type: "custom",
        title: "table 1",
        studentIds: [customStudent.body.students[2].id],
      }],
    },
  });
  assert.equal(duplicateTitle.status, 409);

  const invalidTitle = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [{
        type: "custom",
        title: " ",
        studentIds: [customStudent.body.students[2].id],
      }],
    },
  });
  assert.equal(invalidTitle.status, 400);
});

test("bulk table deletion removes custom tables only and keeps students and generated tables", async () => {
  await resetState();
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nBULK-1,Generated student,Male\nBULK-2,Custom student,Other",
    },
  });
  assert.equal(imported.status, 201);
  const [generatedStudent, customStudent] = imported.body.students;
  const created = await request("/api/student-tables", {
    method: "POST",
    body: {
      settings: { boysPerTable: 2, girlsPerTable: 1 },
      tables: [
        { type: "boys-and-girls", studentIds: [generatedStudent.id] },
        { type: "custom", title: "Custom roster", studentIds: [customStudent.id] },
      ],
    },
  });
  assert.equal(created.status, 201);

  const deleted = await request("/api/student-tables/custom", { method: "DELETE" });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, 1);
  const state = await request("/api/state");
  assert.equal(state.body.students.length, 2);
  assert.equal(state.body.studentTables.length, 1);
  assert.equal(state.body.studentTables[0].type, "boys-and-girls");
  assert.deepEqual(state.body.studentTables[0].studentIds, [generatedStudent.id]);
});

test("custom forms save flexible questions and responses linked to a student name", async () => {
  await resetState();
  const student = await request("/api/students", {
    method: "POST",
    body: { name: "Form student", studentNumber: "FORM-1", classLevel: "L3", gender: "Female" },
  });
  assert.equal(student.status, 201);

  const invalidDefaultForm = await request("/api/forms", {
    method: "POST",
    body: {
      name: "Invalid defaults",
      fields: [{ label: "House", type: "dropdown", required: false, options: ["North", "South"], defaultValue: "East" }],
    },
  });
  assert.equal(invalidDefaultForm.status, 400);

  const createdForm = await request("/api/forms", {
    method: "POST",
    body: {
      name: "Student check-in",
      description: "A custom student form",
      fields: [
        { label: "Material name", type: "short_text", required: true, defaultValue: "Pen" },
        { label: "Number of pens", type: "quantity", required: true, defaultValue: "3" },
        { label: "More details", type: "long_text", required: false, defaultValue: "Default detail" },
        { label: "Score", type: "number", required: true, defaultValue: "10" },
        { label: "Soap quantity", type: "quantity", required: true, defaultValue: "0" },
        { label: "Visit date", type: "date", required: true, defaultValue: "2026-12-01" },
        { label: "Confirmed", type: "yes_no", required: true, defaultValue: "Yes" },
        { label: "House", type: "dropdown", required: true, options: ["North", "South"], defaultValue: "North" },
      ],
    },
  });
  assert.equal(createdForm.status, 201, JSON.stringify(createdForm.body));
  assert.equal(createdForm.body.fields.length, 8);
  assert.equal(createdForm.body.fields[0].defaultValue, "Pen");
  assert.equal(createdForm.body.fields[1].defaultValue, "3");
  assert.equal(createdForm.body.fields[2].defaultValue, "Default detail");
  assert.equal(createdForm.body.fields[3].defaultValue, "10");
  assert.equal(createdForm.body.fields[4].defaultValue, "0");
  assert.equal(createdForm.body.fields[5].defaultValue, "2026-12-01");
  assert.equal(createdForm.body.fields[6].defaultValue, "Yes");
  assert.equal(createdForm.body.fields[7].defaultValue, "North");

  const fieldIds = Object.fromEntries(createdForm.body.fields.map((field) => [field.label, field.id]));
  const invalidDate = await request(`/api/forms/${createdForm.body.id}/responses`, {
    method: "POST",
    body: {
      studentName: student.body.name,
      answers: {
        [fieldIds["Material name"]]: "Pen",
        [fieldIds["Number of pens"]]: "3",
        [fieldIds.Score]: "10",
        [fieldIds["Soap quantity"]]: "2",
        [fieldIds["Visit date"]]: "2026-99-99",
        [fieldIds.Confirmed]: "Yes",
        [fieldIds.House]: "North",
      },
    },
  });
  assert.equal(invalidDate.status, 400);

  const invalidQuantity = await request(`/api/forms/${createdForm.body.id}/responses`, {
    method: "POST",
    body: {
      studentName: student.body.name,
      answers: {
        [fieldIds["Material name"]]: "Pen",
        [fieldIds["Number of pens"]]: "-1",
        [fieldIds["Soap quantity"]]: "2",
        [fieldIds.Score]: "10",
        [fieldIds["Visit date"]]: "2026-12-01",
        [fieldIds.Confirmed]: "Yes",
        [fieldIds.House]: "North",
      },
    },
  });
  assert.equal(invalidQuantity.status, 400);

  const savedResponse = await request(`/api/forms/${createdForm.body.id}/responses`, {
    method: "POST",
    body: {
      studentName: student.body.name,
      answers: {
        [fieldIds["Material name"]]: "Pen",
        [fieldIds["Number of pens"]]: "3",
        [fieldIds["More details"]]: "A longer answer",
        [fieldIds.Score]: "10",
        [fieldIds["Soap quantity"]]: "2",
        [fieldIds["Visit date"]]: "2026-12-01",
        [fieldIds.Confirmed]: "Yes",
        [fieldIds.House]: "North",
      },
    },
  });
  assert.equal(savedResponse.status, 201, JSON.stringify(savedResponse.body));
  assert.equal(savedResponse.body.studentName, student.body.name);

  const updatedResponse = await request(
    `/api/forms/${createdForm.body.id}/responses/${savedResponse.body.id}`,
    {
      method: "PATCH",
      body: {
        studentName: student.body.name,
        answers: {
          [fieldIds["Material name"]]: "Pen",
          [fieldIds["Number of pens"]]: "4",
          [fieldIds["More details"]]: "Updated details",
          [fieldIds.Score]: "10",
          [fieldIds["Soap quantity"]]: "2",
          [fieldIds["Visit date"]]: "2026-12-02",
          [fieldIds.Confirmed]: "Yes",
          [fieldIds.House]: "North",
        },
      },
    },
  );
  assert.equal(updatedResponse.status, 200, JSON.stringify(updatedResponse.body));
  assert.equal(updatedResponse.body.submittedAt, savedResponse.body.submittedAt);

  const savedState = await request("/api/state");
  assert.equal(savedState.body.studentForms[0].name, "Student check-in");
  assert.equal(savedState.body.studentFormResponses.length, 1);
  assert.equal(savedState.body.studentFormResponses[0].studentName, student.body.name);
  assert.equal(savedState.body.studentFormResponses[0].answers[fieldIds.House], "North");
  assert.equal(savedState.body.studentFormResponses[0].answers[fieldIds["Soap quantity"]], 2);
  assert.equal(savedState.body.studentFormResponses[0].answers[fieldIds["Number of pens"]], 4);
  assert.equal(savedState.body.studentFormResponses[0].answers[fieldIds["Visit date"]], "2026-12-02");

  const removedForm = await request(`/api/forms/${createdForm.body.id}`, { method: "DELETE" });
  assert.equal(removedForm.status, 200);
  const afterRemoval = await request("/api/state");
  assert.equal(afterRemoval.body.studentForms.length, 0);
  assert.equal(afterRemoval.body.studentFormResponses.length, 0);
});

test("cleaning blocks persist, clear area assignments, and prevent manual and automatic area placement", async () => {
  await resetState();
  const existingStudent = await request("/api/students", {
    method: "POST",
    body: { name: "Blocked student", studentNumber: "BLOCK-1", classLevel: "L3", gender: "Male" },
  });
  assert.equal(existingStudent.status, 201);
  assert.ok(existingStudent.body.areaId);

  const blocked = await request(`/api/students/${existingStudent.body.id}/cleaning-block`, {
    method: "PATCH",
    body: { blocked: true },
  });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.body.cleaningBlocked, true);
  assert.equal(blocked.body.areaId, null);

  const targetArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Cleaning block test area", capacity: 3, genderRule: "Male" },
  });
  const manualAssignment = await request(`/api/students/${existingStudent.body.id}/area`, {
    method: "PATCH",
    body: { areaId: targetArea.body.id },
  });
  assert.equal(manualAssignment.status, 409);

  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nBLOCK-AUTO-1,Unblocked boy one,Male\nBLOCK-AUTO-2,Unblocked boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-03-08",
      classIds: [selectedClass.id],
      areas: [{ areaId: targetArea.body.id, genderRule: "BOYS_ONLY" }],
      settings: { maxStudentsPerArea: 3, autoSelectStudents: true },
    },
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 2);
  assert.ok(!generated.body.assignments.some((item) => item.studentId === existingStudent.body.id));

  const savedState = await request("/api/state");
  const savedStudent = savedState.body.students.find((item) => item.id === existingStudent.body.id);
  assert.equal(savedStudent.cleaningBlocked, true);
  assert.equal(savedStudent.areaId, null);

  const unblocked = await request(`/api/students/${existingStudent.body.id}/cleaning-block`, {
    method: "PATCH",
    body: { blocked: false },
  });
  assert.equal(unblocked.status, 200);
  assert.equal(unblocked.body.cleaningBlocked, false);
  const manualAssignmentAfterUnblock = await request(`/api/students/${existingStudent.body.id}/area`, {
    method: "PATCH",
    body: { areaId: targetArea.body.id },
  });
  assert.equal(manualAssignmentAfterUnblock.status, 200);
});

test("gender-restricted areas take only eligible students and reject conflicting updates", async () => {
  await resetState();
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Boys cleaning site", capacity: 2, genderRule: "Male" },
  });
  const girlsArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Girls cleaning site", capacity: 2, genderRule: "Female" },
  });
  const boy = await request("/api/students", {
    method: "POST",
    body: { name: "Boy Student", studentNumber: "BOY-1", gender: "Male" },
  });
  const girl = await request("/api/students", {
    method: "POST",
    body: { name: "Girl Student", studentNumber: "GIRL-1", gender: "Female" },
  });
  const conflict = await request(`/api/areas/${boysArea.body.id}`, {
    method: "PATCH",
    body: { genderRule: "Female" },
  });
  const savedChange = await request(`/api/areas/${boysArea.body.id}`, {
    method: "PATCH",
    body: { name: "Updated general area", genderRule: "Any" },
  });

  assert.equal(boy.body.areaId, boysArea.body.id);
  assert.equal(girl.body.areaId, girlsArea.body.id);
  assert.equal(conflict.status, 409);
  assert.equal(savedChange.status, 200);
  assert.equal(savedChange.body.name, "Updated general area");
  assert.equal(savedChange.body.genderRule, "Any");
  const savedState = await request("/api/state");
  const persistedArea = savedState.body.areas.find((area) => area.id === boysArea.body.id);
  assert.equal(persistedArea.name, "Updated general area");
  assert.equal(persistedArea.genderRule, "Any");
});

test("area edit saves the new boys-only capacity and returns the stored change", async () => {
  await resetState();
  const area = await request("/api/areas", {
    method: "POST",
    body: { name: "Editable area", capacity: 3, genderRule: "Any" },
  });
  assert.equal(area.status, 201);

  const saved = await request(`/api/areas/${area.body.id}`, {
    method: "PATCH",
    body: { name: "Edited boys area", boysRequired: 10, girlsRequired: 0 },
  });

  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.name, "Edited boys area");
  assert.equal(saved.body.capacity, 10);
  assert.equal(saved.body.genderRule, "Male");
  assert.equal(saved.body.boysRequired, 10);
  assert.equal(saved.body.girlsRequired, 0);
  const state = await request("/api/state");
  const persistedArea = state.body.areas.find((item) => item.id === area.body.id);
  assert.equal(persistedArea.capacity, 10);
  assert.equal(persistedArea.boysRequired, 10);
});

test("students can be moved to eligible default locations while capacity and gender rules are enforced", async () => {
  await resetState();
  const first = await request("/api/students", {
    method: "POST",
    body: { name: "First student", studentNumber: "MOVE-1", gender: "Male" },
  });
  const second = await request("/api/students", {
    method: "POST",
    body: { name: "Second student", studentNumber: "MOVE-2", gender: "Male" },
  });
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Chosen boys location", capacity: 1, genderRule: "Male" },
  });
  const girlsArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Girls-only location", capacity: 2, genderRule: "Female" },
  });

  const moved = await request(`/api/students/${first.body.id}/area`, {
    method: "PATCH",
    body: { areaId: boysArea.body.id },
  });
  const full = await request(`/api/students/${second.body.id}/area`, {
    method: "PATCH",
    body: { areaId: boysArea.body.id },
  });
  const ineligible = await request(`/api/students/${second.body.id}/area`, {
    method: "PATCH",
    body: { areaId: girlsArea.body.id },
  });
  const state = await request("/api/state");

  assert.equal(moved.status, 200);
  assert.equal(moved.body.areaId, boysArea.body.id);
  assert.equal(moved.body.areaName, boysArea.body.name);
  assert.equal(full.status, 409);
  assert.equal(ineligible.status, 409);
  assert.equal(state.body.areas.find((area) => area.id === boysArea.body.id).studentCount, 1);
});

test("balancing fills compatible quota areas and explains students with no remaining place", async () => {
  await resetState();
  await updateState((state) => {
    state.settings.autoCreateAreas = false;
    state.areas.forEach((area) => { area.status = "Inactive"; });
  });
  const holdingArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Temporary holding area", capacity: 5, genderRule: "Any" },
  });
  for (const [index, gender] of ["Male", "Male", "Male", "Female", "Female"].entries()) {
    const student = await request("/api/students", {
      method: "POST",
      body: {
        name: `Balance student ${index + 1}`,
        studentNumber: `BALANCE-${index + 1}`,
        classLevel: "L3",
        gender,
      },
    });
    assert.equal(student.status, 201);
  }
  await updateState((state) => {
    state.areas.find((area) => area.id === holdingArea.body.id).status = "Inactive";
  });
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Balanced boys area", boysRequired: 2, girlsRequired: 0 },
  });
  const girlsArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Balanced girls area", boysRequired: 0, girlsRequired: 2 },
  });

  const balanced = await request("/api/areas/balance", { method: "POST" });
  assert.equal(balanced.status, 200, JSON.stringify(balanced.body));
  assert.equal(balanced.body.eligible, 5);
  assert.equal(balanced.body.assigned, 4);
  assert.equal(balanced.body.unassigned.length, 1);
  assert.match(balanced.body.unassigned[0].reason, /No active area has a remaining place/);
  const state = await request("/api/state");
  assert.equal(state.body.areas.find((area) => area.id === boysArea.body.id).studentCount, 2);
  assert.equal(state.body.areas.find((area) => area.id === girlsArea.body.id).studentCount, 2);
  await updateState((currentState) => {
    currentState.areas.slice(0, 3).forEach((area) => { area.status = "Active"; });
  });
});

test("Class all teams maintain a 1-girl and 3-boys limit and expand automatically", () => {
  const { assignStudent } = require("../models/assignmentModel");
  const state = {
    settings: { defaultCapacity: 25, autoCreateAreas: true },
    areas: [{
      id: "class-all-1",
      name: "Class all - Team 1",
      capacity: 4,
      genderRule: "Mixed",
      teamRule: "FEMALE_1_MALE_3",
      classStreams: ["L3 SOD A"],
    }],
    students: [],
  };
  const students = [
    ["Male", "TEAM-M1"],
    ["Male", "TEAM-M2"],
    ["Male", "TEAM-M3"],
    ["Female", "TEAM-F1"],
    ["Male", "TEAM-M4"],
  ].map(([gender, studentNumber]) => assignStudent(state, {
    id: studentNumber,
    studentNumber,
    name: studentNumber,
    gender,
    classLevel: "L3",
    classStream: "L3 SOD A",
  }));
  const firstTeam = state.students.filter((student) => student.areaId === "class-all-1");
  const secondTeam = state.students.filter((student) => student.areaId !== "class-all-1");

  assert.equal(students[4].areaName, "Class all - Team 2");
  assert.equal(firstTeam.filter((student) => student.gender === "Male").length, 3);
  assert.equal(firstTeam.filter((student) => student.gender === "Female").length, 1);
  assert.deepEqual(secondTeam.map((student) => student.gender), ["Male"]);
});

test("class-team areas accept a full team from each eligible class stream", () => {
  const { assignStudent } = require("../models/assignmentModel");
  const state = {
    settings: { defaultCapacity: 25, autoCreateAreas: false },
    areas: [{
      id: "shared-class-team",
      name: "Shared class team",
      capacity: 8,
      genderRule: "Mixed",
      teamRule: "FEMALE_1_MALE_3",
      classStreams: ["L3 SOD A", "L3 SOD B"],
    }],
    students: [],
  };
  for (const [streamIndex, classStream] of ["L3 SOD A", "L3 SOD B"].entries()) {
    for (const [genderIndex, gender] of ["Male", "Male", "Male", "Female"].entries()) {
      assignStudent(state, {
        id: `TEAM-${streamIndex}-${genderIndex}`,
        studentNumber: `TEAM-${streamIndex}-${genderIndex}`,
        name: `Team student ${streamIndex}-${genderIndex}`,
        gender,
        classLevel: "L3",
        classStream,
      });
    }
  }
  assert.equal(state.students.length, 8);
  assert.ok(state.students.every((student) => student.areaId === "shared-class-team"));
});

test("area assignment fills a quota card before spreading students to another card", () => {
  const { assignStudent, balanceAreaAssignments } = require("../models/assignmentModel");
  const createAreas = () => [
    { id: "boys-area-1", name: "Boys area 1", capacity: 2, genderRule: "Male", boysRequired: 2, girlsRequired: 0 },
    { id: "boys-area-2", name: "Boys area 2", capacity: 2, genderRule: "Male", boysRequired: 2, girlsRequired: 0 },
  ];
  const directState = {
    settings: { autoCreateAreas: false },
    areas: createAreas(),
    students: [],
  };
  for (let index = 1; index <= 2; index += 1) {
    assignStudent(directState, {
      id: `DIRECT-${index}`,
      name: `Direct student ${index}`,
      studentNumber: `DIRECT-${index}`,
      gender: "Male",
    });
  }
  assert.deepEqual(directState.students.map((student) => student.areaId), ["boys-area-1", "boys-area-1"]);

  const balanceState = {
    areas: createAreas(),
    students: [1, 2].map((index) => ({
      id: `BALANCE-PACK-${index}`,
      name: `Balance student ${index}`,
      gender: "Male",
      status: "Active",
      areaId: null,
    })),
  };
  const result = balanceAreaAssignments(balanceState);
  assert.equal(result.assigned, 2);
  assert.deepEqual(balanceState.students.map((student) => student.areaId), ["boys-area-1", "boys-area-1"]);
  assert.equal(result.areas.find((area) => area.id === "boys-area-2").openPlaces, 2);
});

test("assignment week starts must be valid Mondays", () => {
  const { validateWeekStart } = require("../services/dateValidation");
  assert.equal(validateWeekStart("2026-11-23"), "2026-11-23");
  assert.throws(() => validateWeekStart("2026-11-24"), /Monday/);
});

test("CSV imports preserve class levels, skip invalid rows, and generate filtered reports", async () => {
  await resetState();
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L5",
      classStream: "L5 Elect",
      gender: "Male",
      csv: [
        "Student ID,Student Name,Class Level,Class Stream,Gender",
        'S-CSV-1,"Doe, Jane",L4,L4 SOD A,Female',
        "S-CSV-1,Duplicate,L4,L4 SOD A,Male",
        'S-CSV-2,"Lee ""Sam""",,',
        ",Missing ID,L3,L3 SOD A,Female",
        "S-CSV-3,Wrong stream,L3,L4 SOD A,Male",
        "S-CSV-4,No stream,L4,,Male",
      ].join("\r\n"),
    },
  });

  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 5);
  assert.equal(imported.body.skipped.length, 1);
  assert.equal(imported.body.students[0].classLevel, "L4");
  assert.equal(imported.body.students[0].classStream, "L4 SOD A");
  assert.equal(imported.body.students[0].gender, "Female");
  assert.equal(imported.body.students[0].name, "Doe, Jane");
  assert.notEqual(imported.body.students[1].studentNumber, "S-CSV-1");
  assert.equal(imported.body.students[1].name, "Duplicate");
  assert.equal(imported.body.students[2].classLevel, "L5");
  assert.equal(imported.body.students[2].classStream, "L5 Elect");
  assert.equal(imported.body.students[2].gender, "Male");
  assert.equal(imported.body.students[2].name, 'Lee "Sam"');
  assert.equal(imported.body.students[3].name, "Missing ID");
  assert.match(imported.body.students[3].studentNumber, /^\d+$/);
  assert.equal(imported.body.students[4].classLevel, "L4");
  assert.equal(imported.body.students[4].classStream, undefined);

  const mappedWorksheet = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L4",
      classStream: "L4 Elect",
      gender: "Not specified",
      forceClass: true,
      csv: "Student ID,Student Name,Class Level,Class Stream\nS-CSV-1,Worksheet student,L3,L3 SOD A",
    },
  });
  assert.equal(mappedWorksheet.status, 201);
  assert.equal(mappedWorksheet.body.students[0].classLevel, "L4");
  assert.equal(mappedWorksheet.body.students[0].classStream, "L4 Elect");

  const reportResponse = await fetch(`${baseUrl}/api/reports?classLevel=L4&gender=Female`, { headers: { cookie } });
  const report = await reportResponse.text();
  assert.equal(reportResponse.status, 200);
  assert.match(reportResponse.headers.get("content-type"), /text\/csv/);
  assert.match(reportResponse.headers.get("content-disposition"), /student-area-report-l4-female\.csv/);
  assert.match(report, /Class summary/);
  assert.match(report, /Class stream/);
  assert.match(report, /L4 SOD A/);
  assert.match(report, /Doe, Jane/);
  assert.doesNotMatch(report, /S-CSV-2/);

  const allClassesReport = await fetch(`${baseUrl}/api/reports?classLevel=ALL`, { headers: { cookie } });
  const allClassesCsv = await allClassesReport.text();
  assert.equal(allClassesReport.status, 200);
  assert.match(allClassesCsv, /"L3"/);
  assert.match(allClassesCsv, /"L4"/);
  assert.match(allClassesCsv, /"L5"/);
  assert.match(allClassesCsv, /"Female"/);
  assert.match(allClassesCsv, /"Male"/);
  assert.match(allClassesCsv, /Lee ""Sam""/);
});

test("area assignment download lists every area and its assigned students", async () => {
  await resetState();
  const first = await request("/api/students", {
    method: "POST",
    body: { name: "Assigned Student One", studentNumber: "AREA-CSV-1", classLevel: "L3", gender: "Female" },
  });
  const second = await request("/api/students", {
    method: "POST",
    body: { name: "Assigned Student Two", studentNumber: "AREA-CSV-2", classLevel: "L4", gender: "Male" },
  });
  const response = await fetch(`${baseUrl}/api/reports/areas`, { headers: { cookie } });
  const csv = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/csv/);
  assert.match(response.headers.get("content-disposition"), /area-assignment-list\.csv/);
  assert.match(csv, /"Area","Area capacity","Students assigned","Student ID","Student name","Class level","Class stream","Gender"/);
  assert.match(csv, new RegExp(`"${first.body.areaName}".*"${first.body.studentNumber}".*"${first.body.name}"`));
  assert.match(csv, new RegExp(`"${second.body.areaName}".*"${second.body.studentNumber}".*"${second.body.name}"`));
  assert.match(csv, /"Area 3","25","0","","","","",""/);

  const areaResponse = await fetch(`${baseUrl}/api/reports/areas/${first.body.areaId}`, { headers: { cookie } });
  const areaCsv = await areaResponse.text();
  assert.equal(areaResponse.status, 200);
  assert.match(areaResponse.headers.get("content-disposition"), /cleaning-area-area-1-[a-z0-9-]+-students\.csv/);
  assert.match(areaCsv, new RegExp(`"${first.body.areaName}".*"${first.body.studentNumber}".*"${first.body.name}"`));
  assert.doesNotMatch(areaCsv, new RegExp(second.body.studentNumber));

  const missingAreaResponse = await fetch(`${baseUrl}/api/reports/areas/missing-area`, { headers: { cookie } });
  assert.equal(missingAreaResponse.status, 404);
});

test("workbook imports map each worksheet to its selected class without partial imports", async () => {
  await resetState();
  const invalidWorkbook = await request("/api/students/import-workbook", {
    method: "POST",
    body: {
      worksheets: [
        {
          sheetName: "L3 SOD A",
          classLevel: "L3",
          classStream: "L3 SOD A",
          csv: "Student ID,Student Name\n1,First student",
        },
        {
          sheetName: "L3 SOD B",
          classLevel: "L3",
          classStream: "L3 SOD B",
          csv: "Wrong,Columns\n2,Second student",
        },
      ],
    },
  });
  assert.equal(invalidWorkbook.status, 400);
  let state = await request("/api/state");
  assert.equal(state.body.students.length, 0);

  const imported = await request("/api/students/import-workbook", {
    method: "POST",
    body: {
      worksheets: [
        {
          sheetName: "L3 SOD A",
          classLevel: "L3",
          classStream: "L3 SOD A",
          csv: "Student ID,Student Name,Class Stream\n1,First class student,L3 SOD B",
        },
        {
          sheetName: "L3 SOD B",
          classLevel: "L3",
          classStream: "L3 SOD B",
          csv: "Student ID,Student Name,Class Stream\n1,Second class student,L3 SOD A",
        },
      ],
    },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 2);
  assert.equal(imported.body.skipped.length, 0);
  assert.deepEqual(imported.body.worksheets.map((worksheet) => worksheet.classStream), ["L3 SOD A", "L3 SOD B"]);
  assert.notEqual(imported.body.students[0].studentNumber, imported.body.students[1].studentNumber);
  assert.deepEqual(imported.body.students.map((student) => student.classStream), ["L3 SOD A", "L3 SOD B"]);
  state = await request("/api/state");
  assert.equal(state.body.students.length, 2);
});

test("student import generates sequential IDs for worksheets without an ID column", async () => {
  await resetState();
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "MODULE NAME: School Roster\nstudentsname\nFirst learner\nSecond learner\nThird learner",
    },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 3);
  assert.equal(imported.body.skipped.length, 0);
  const ids = imported.body.students.map((student) => Number(student.studentNumber));
  assert.ok(ids.every(Number.isInteger));
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual(ids.slice(1), [ids[0] + 1, ids[0] + 2]);
});

test("bulk student removal accepts selected names across classes and rejects stale selections atomically", async () => {
  await resetState();
  const first = await request("/api/students", {
    method: "POST",
    body: { name: "Ava Lee", studentNumber: "BULK-001", classLevel: "L3", classStream: "L3 Elect A" },
  });
  const second = await request("/api/students", {
    method: "POST",
    body: { name: "Sam Kim", studentNumber: "BULK-002", classLevel: "L5", classStream: "L5 SOD B" },
  });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const staleSelection = await request("/api/students/bulk", {
    method: "DELETE",
    body: { studentIds: [first.body.id, "missing-student"] },
  });
  assert.equal(staleSelection.status, 404);
  let state = await request("/api/state");
  assert.ok(state.body.students.some((student) => student.id === first.body.id));
  assert.ok(state.body.students.some((student) => student.id === second.body.id));

  const removed = await request("/api/students/bulk", {
    method: "DELETE",
    body: { studentIds: [first.body.id, second.body.id] },
  });
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.deleted.map((student) => student.name), ["Ava Lee", "Sam Kim"]);
  state = await request("/api/state");
  assert.ok(!state.body.students.some((student) => [first.body.id, second.body.id].includes(student.id)));
});

test("automatic assignments enforce class selection, area quotas, and gender distribution", async () => {
  await resetState();
  const createdArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Location dropdown area", location: "Main building", capacity: 2, genderRule: "Any" },
  });
  const options = await request("/api/assignments/options");
  assert.equal(options.status, 200);
  assert.equal(options.body.areas.find((item) => item.id === createdArea.body.id).location, "Main building");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  assert.ok(selectedClass);
  const listedArea = options.body.areas.find((item) => item.name === "Area 1");
  assert.ok(listedArea);
  assert.equal(listedArea.schoolId, "00000000-0000-4000-8000-000000000001");
  assert.equal(listedArea.capacity, 25);
  assert.equal(listedArea.status, "Active");

  await request("/api/students", {
    method: "POST",
    body: { name: "Assignment Girl", studentNumber: "AUTO-G1", classLevel: "L3", classStream: "L3 SOD A", gender: "Female" },
  });
  await request("/api/students", {
    method: "POST",
    body: { name: "Assignment Boy", studentNumber: "AUTO-B1", classLevel: "L3", classStream: "L3 SOD A", gender: "Male" },
  });
  const state = await request("/api/state");
  const targetArea = state.body.areas[0];
  const result = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-01-04",
      classIds: [selectedClass.id],
      areas: [{
        areaId: targetArea.id,
        genderRule: "BOTH",
        totalStudents: 2,
        girls: 1,
        boys: 1,
      }],
      settings: {
        autoBalance: true,
        preventDuplicate: true,
        assignmentMode: "WEEKLY_ROTATION",
        maxStudentsPerArea: 30,
      },
    },
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.totals.assigned, 2);
  assert.deepEqual(result.body.assignments.map((item) => item.gender).sort(), ["Female", "Male"]);
  assert.ok(result.body.assignments.every((item) => item.areaId === targetArea.id));
  assert.equal(new Set(result.body.assignments.map((item) => item.studentId)).size, 2);

  const replacementArea = state.body.areas.find((area) => area.id !== targetArea.id);
  const duplicateWeek = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-01-04",
      classIds: [selectedClass.id],
      areas: [{
        areaId: replacementArea.id,
        genderRule: "BOTH",
        totalStudents: 2,
        girls: 1,
        boys: 1,
      }],
      settings: {
        autoBalance: true,
        preventDuplicate: true,
        assignmentMode: "WEEKLY_ROTATION",
        maxStudentsPerArea: 30,
      },
    },
  });
  assert.equal(duplicateWeek.status, 201);
  assert.equal(duplicateWeek.body.weekStart, "2027-01-04");
  assert.equal(duplicateWeek.body.totals.assigned, 2);
  assert.ok(duplicateWeek.body.assignments.every((item) => item.areaId === replacementArea.id));

  const invalidDistribution = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-01-11",
      classIds: [selectedClass.id],
      areas: [{
        areaId: targetArea.id,
        genderRule: "GIRLS_ONLY",
        totalStudents: 2,
        girls: 1,
        boys: 1,
      }],
      settings: {
        autoBalance: false,
        preventDuplicate: false,
        assignmentMode: "FIXED",
        maxStudentsPerArea: 30,
      },
    },
  });
  assert.equal(invalidDistribution.status, 400);

  const insufficientBoys = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-01-18",
      classIds: [selectedClass.id],
      areas: [{
        areaId: targetArea.id,
        genderRule: "BOYS_ONLY",
        totalStudents: 2,
        girls: 0,
        boys: 2,
      }],
      settings: {
        autoBalance: false,
        preventDuplicate: false,
        assignmentMode: "FIXED",
        maxStudentsPerArea: 30,
      },
    },
  });
  assert.equal(insufficientBoys.status, 409);
});

test("automatic assignments randomly assign every unassigned active student within area rules and capacity", async () => {
  await resetState();
  const girlsArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Automatic girls area", capacity: 5, genderRule: "Female" },
  });
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Automatic boys area", capacity: 5, genderRule: "Male" },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const noStudents = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-02-22",
      classIds: [selectedClass.id],
      areas: [
        { areaId: girlsArea.body.id, genderRule: "GIRLS_ONLY" },
        { areaId: boysArea.body.id, genderRule: "BOYS_ONLY" },
      ],
      settings: { maxStudentsPerArea: 5, autoSelectStudents: true },
    },
  });
  assert.equal(noStudents.status, 409);

  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nRANDOM-G1,Random girl one,Female\nRANDOM-G2,Random girl two,Female\nRANDOM-B1,Random boy one,Male\nRANDOM-B2,Random boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 4);

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-03-01",
      classIds: [selectedClass.id],
      areas: [
        { areaId: girlsArea.body.id, genderRule: "GIRLS_ONLY" },
        { areaId: boysArea.body.id, genderRule: "BOYS_ONLY" },
      ],
      settings: { maxStudentsPerArea: 2, autoSelectStudents: true },
    },
  });
  assert.equal(generated.status, 201);
  assert.equal(generated.body.totals.assigned, 4);
  assert.deepEqual(
    Object.values(generated.body.assignments.reduce((counts, assignment) => ({
      ...counts,
      [assignment.areaId]: (counts[assignment.areaId] || 0) + 1,
    }), {})).sort(),
    [2, 2],
  );
  assert.equal(new Set(generated.body.assignments.map((item) => item.studentId)).size, 4);
  assert.ok(generated.body.assignments.every((item) =>
    (item.gender === "Female" && item.areaId === girlsArea.body.id)
    || (item.gender === "Male" && item.areaId === boysArea.body.id),
  ));

  const repeatGeneration = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-03-08",
      classIds: [selectedClass.id],
      areas: [
        { areaId: girlsArea.body.id, genderRule: "GIRLS_ONLY" },
        { areaId: boysArea.body.id, genderRule: "BOYS_ONLY" },
      ],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true },
    },
  });
  assert.equal(repeatGeneration.status, 409);
  assert.match(repeatGeneration.body.error, /no unassigned active students/i);
});

test("automatic assignment keeps current students in full existing areas and creates no new areas", async () => {
  await resetState();
  const templateArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Full boys template", capacity: 1, genderRule: "Male" },
  });
  const existingStudent = await request("/api/students", {
    method: "POST",
    body: { name: "Existing area student", studentNumber: "FULL-TEMPLATE-1", classLevel: "L4", gender: "Male" },
  });
  assert.equal(existingStudent.body.areaId, templateArea.body.id);

  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nCOPY-BOY-1,Copy boy one,Male\nCOPY-BOY-2,Copy boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-05-01",
      classIds: [selectedClass.id],
      areas: [{ areaId: templateArea.body.id }],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true },
    },
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 0);
  assert.equal(generated.body.totals.unassigned, 2);
  assert.equal(Object.hasOwn(generated.body, "createdAreas"), false);
  const state = await request("/api/state");
  assert.equal(state.body.areas.length, 4);
  const savedArea = state.body.areas.find((item) => item.id === templateArea.body.id);
  assert.equal(savedArea.studentCount, 1);
  assert.equal(state.body.students.find((item) => item.id === existingStudent.body.id).areaId, templateArea.body.id);
  assert.ok(state.body.students.filter((item) => item.studentNumber.startsWith("COPY-BOY-")).every((item) => item.areaId === null));
});

test("regeneration moves students to different existing areas and leaves overflow unassigned", async () => {
  await resetState();
  await request("/api/settings", {
    method: "PATCH",
    body: { defaultCapacity: 1, autoCreateAreas: true },
  });
  const sourceArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Regeneration source", capacity: 1, genderRule: "Male" },
  });
  const destinationArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Regeneration destination", capacity: 1, genderRule: "Male" },
  });
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nREGEN-1,Regenerate boy one,Male\nREGEN-2,Regenerate boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  const studentIds = imported.body.students.map((student) => student.id);
  const previousAreaByStudent = new Map([
    [studentIds[0], sourceArea.body.id],
    [studentIds[1], destinationArea.body.id],
  ]);
  await updateState((state) => {
    for (const [studentId, areaId] of previousAreaByStudent) {
      const student = state.students.find((item) => item.id === studentId);
      student.areaId = areaId;
      student.areaName = state.areas.find((area) => area.id === areaId).name;
    }
  });

  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-05-08",
      classIds: [selectedClass.id],
      areas: [{ areaId: sourceArea.body.id }, { areaId: destinationArea.body.id }],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true, replaceExisting: true },
    },
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 2);
  assert.equal(generated.body.totals.unassigned, 0);
  assert.equal(Object.hasOwn(generated.body, "createdAreas"), false);
  const stateAfterRegeneration = await request("/api/state");
  assert.equal(stateAfterRegeneration.body.areas.length, 5);
  assert.ok(studentIds.every((id) => stateAfterRegeneration.body.students.find(
    (student) => student.id === id,
  ).areaId !== previousAreaByStudent.get(id)));
  assert.equal(stateAfterRegeneration.body.areas.find((area) => area.id === sourceArea.body.id).studentCount, 1);
  assert.equal(stateAfterRegeneration.body.areas.find((area) => area.id === destinationArea.body.id).studentCount, 1);

  const previousQuotaAreaByStudent = new Map(stateAfterRegeneration.body.students
    .filter((student) => studentIds.includes(student.id))
    .map((student) => [student.id, student.areaId]));
  for (const area of [sourceArea.body, destinationArea.body]) {
    const updated = await request(`/api/areas/${area.id}`, {
      method: "PATCH",
      body: { boysRequired: 1, girlsRequired: 0 },
    });
    assert.equal(updated.status, 200);
  }
  const quotaGeneration = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-05-15",
      classIds: [selectedClass.id],
      areas: [{ areaId: sourceArea.body.id }, { areaId: destinationArea.body.id }],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true, replaceExisting: true },
    },
  });
  assert.equal(quotaGeneration.status, 201, JSON.stringify(quotaGeneration.body));
  assert.equal(quotaGeneration.body.totals.assigned, 2);
  const stateAfterQuotaGeneration = await request("/api/state");
  assert.ok(studentIds.every((id) => stateAfterQuotaGeneration.body.students.find(
    (student) => student.id === id,
  ).areaId !== previousQuotaAreaByStudent.get(id)));
  assert.equal(stateAfterQuotaGeneration.body.areas.length, 5);

  const overflowGeneration = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-05-22",
      classIds: [selectedClass.id],
      areas: [{ areaId: destinationArea.body.id }],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true, replaceExisting: true },
    },
  });
  assert.equal(overflowGeneration.status, 201, JSON.stringify(overflowGeneration.body));
  assert.equal(overflowGeneration.body.totals.assigned, 1);
  assert.equal(overflowGeneration.body.totals.unassigned, 1);
  assert.equal(Object.hasOwn(overflowGeneration.body, "createdAreas"), false);
  const stateAfterOverflow = await request("/api/state");
  assert.equal(stateAfterOverflow.body.areas.length, 5);
  assert.equal(stateAfterOverflow.body.students.filter((student) => student.areaId === destinationArea.body.id).length, 1);
  assert.equal(stateAfterOverflow.body.students.filter((student) => student.areaId === null).length, 1);
});

test("partial automatic assignments list remaining students with their class and reason", async () => {
  await resetState();
  await request("/api/settings", {
    method: "PATCH",
    body: { autoCreateAreas: false },
  });
  const girlsArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Partial girls area", capacity: 1, genderRule: "Female" },
  });
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Partial boys area", capacity: 1, genderRule: "Male" },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nPARTIAL-G1,Partial girl,Female\nPARTIAL-B1,Partial boy one,Male\nPARTIAL-B2,Partial boy two,Male",
    },
  });
  assert.equal(imported.status, 201);

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-04-10",
      classIds: [selectedClass.id],
      areas: [
        { areaId: girlsArea.body.id, genderRule: "GIRLS_ONLY" },
        { areaId: boysArea.body.id, genderRule: "BOYS_ONLY" },
      ],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true },
    },
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 2);
  assert.equal(generated.body.totals.unassigned, 1);
  const unassigned = generated.body.assignments.find((assignment) => assignment.status === "Unassigned");
  assert.ok(unassigned);
  assert.match(unassigned.studentName, /Partial boy/);
  assert.equal(unassigned.classStream, "L3 SOD A");
  assert.ok(unassigned.reason);
  const savedState = await request("/api/state");
  assert.equal(savedState.body.students.find((student) => student.id === unassigned.studentId).areaId, null);
});

test("automatic assignment fills narrow area quotas before overlapping quotas", async () => {
  await resetState();
  const broadArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Broad girls area", boysRequired: 0, girlsRequired: 1 },
  });
  const narrowArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Narrow girls area", boysRequired: 0, girlsRequired: 1 },
  });
  const options = await request("/api/assignments/options");
  const classA = options.body.classes.find((item) => item.name === "L3 SOD A");
  const classB = options.body.classes.find((item) => item.name === "L3 SOD B");
  await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nQUOTA-A,Quota girl A,Female",
    },
  });
  await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD B",
      csv: "studentNumber,name,gender\nQUOTA-B,Quota girl B,Female",
    },
  });

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-04-17",
      classIds: [classA.id, classB.id],
      areas: [
        { areaId: broadArea.body.id, classIds: [classA.id, classB.id] },
        { areaId: narrowArea.body.id, classIds: [classA.id] },
      ],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true },
    },
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 2);
  assert.equal(generated.body.assignments.find((item) => item.areaId === broadArea.body.id).classStream, "L3 SOD B");
  assert.equal(generated.body.assignments.find((item) => item.areaId === narrowArea.body.id).classStream, "L3 SOD A");
});

test("automatic assignment explains when configured area quotas exceed available students", async () => {
  await resetState();
  const quotaArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Over quota area", boysRequired: 1, girlsRequired: 2 },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nQUOTA-ONLY,Only quota girl,Female",
    },
  });

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2028-04-24",
      classIds: [selectedClass.id],
      areas: [{ areaId: quotaArea.body.id }],
      settings: { maxStudentsPerArea: 3, autoSelectStudents: true },
    },
  });

  assert.equal(generated.status, 409);
  assert.match(generated.body.error, /require 3 quota places, but only 1 eligible student is available.*Add exactly 2 eligible students, or reduce total quota places by exactly 2/i);
});

test("automatic assignments use saved area quotas and capacity, including mixed quota areas", async () => {
  await resetState();
  const quotaArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Saved quota area", boysRequired: 1, girlsRequired: 1 },
  });
  const flexibleArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Saved capacity area", capacity: 2, genderRule: "Any" },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const savedQuota = options.body.areas.find((area) => area.id === quotaArea.body.id);
  assert.equal(savedQuota.boysRequired, 1);
  assert.equal(savedQuota.girlsRequired, 1);
  assert.equal(savedQuota.capacity, 2);

  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nSOURCE-G1,Quota source girl,Female\nSOURCE-G2,Quota source girl two,Female\nSOURCE-B1,Quota source boy,Male\nSOURCE-B2,Quota source boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 4);

  const generated = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-04-05",
      classIds: [selectedClass.id],
      areas: [
        { areaId: quotaArea.body.id, genderRule: "GIRLS_ONLY", maxStudents: 1 },
        { areaId: flexibleArea.body.id, genderRule: "GIRLS_ONLY", maxStudents: 1 },
      ],
      settings: { maxStudentsPerArea: 1, autoSelectStudents: true },
    },
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.totals.assigned, 4);
  const quotaAssignments = generated.body.assignments.filter((item) => item.areaId === quotaArea.body.id);
  const flexibleAssignments = generated.body.assignments.filter((item) => item.areaId === flexibleArea.body.id);
  assert.equal(quotaAssignments.length, 2);
  assert.deepEqual(quotaAssignments.map((item) => item.gender).sort(), ["Female", "Male"]);
  assert.equal(flexibleAssignments.length, 2);
  assert.equal(new Set(generated.body.assignments.map((item) => item.studentId)).size, 4);
});

test("automatic assignments leave students in their areas and assign only unassigned students", async () => {
  await resetState();
  const quotaArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Existing quota area", boysRequired: 1, girlsRequired: 1 },
  });
  const flexibleArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Existing flexible area", capacity: 3, genderRule: "Any" },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const imported = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nKEEP-G1,Already assigned girl,Female\nKEEP-G2,Already assigned girl two,Female\nKEEP-B1,Already assigned boy,Male\nKEEP-B2,Already assigned boy two,Male",
    },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.imported, 4);

  const firstGeneration = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-04-12",
      classIds: [selectedClass.id],
      areas: [{ areaId: quotaArea.body.id }, { areaId: flexibleArea.body.id }],
      settings: { maxStudentsPerArea: 3, autoSelectStudents: true },
    },
  });
  assert.equal(firstGeneration.status, 201, JSON.stringify(firstGeneration.body));
  assert.equal(firstGeneration.body.totals.assigned, 4);
  const originalAssignments = new Map(firstGeneration.body.assignments.map((item) => [item.studentId, item.areaId]));

  const newlyCreated = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      classStream: "L3 SOD A",
      csv: "studentNumber,name,gender\nNEW-UNASSIGNED,Still unassigned,Male",
    },
  });
  const secondGeneration = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-04-19",
      classIds: [selectedClass.id],
      areas: [{ areaId: quotaArea.body.id }, { areaId: flexibleArea.body.id }],
      settings: { maxStudentsPerArea: 3, autoSelectStudents: true },
    },
  });
  assert.equal(secondGeneration.status, 201, JSON.stringify(secondGeneration.body));
  assert.equal(secondGeneration.body.totals.assigned, 1);
  assert.equal(secondGeneration.body.assignments[0].studentId, newlyCreated.body.students[0].id);

  const after = await request("/api/state");
  for (const [studentId, areaId] of originalAssignments) {
    assert.equal(after.body.students.find((student) => student.id === studentId).areaId, areaId);
  }
});

test("automatic assignments save the specifically selected students and enforce area restrictions", async () => {
  await resetState();
  const secondArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Second manual target", capacity: 5, genderRule: "Any" },
  });
  const boysArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Boys manual target", capacity: 5, genderRule: "Male" },
  });
  const options = await request("/api/assignments/options");
  const selectedClass = options.body.classes.find((item) => item.name === "L3");
  const areaState = await request("/api/state");
  const sharedArea = areaState.body.areas.find((item) => item.name === "Area 1");

  await request("/api/students", {
    method: "POST",
    body: { name: "Selected Girl", studentNumber: "MANUAL-G1", classLevel: "L3", classStream: "L3 SOD A", gender: "Female" },
  });
  await request("/api/students", {
    method: "POST",
    body: { name: "Selected Boy", studentNumber: "MANUAL-B1", classLevel: "L3", classStream: "L3 SOD A", gender: "Male" },
  });
  const studentsState = await request("/api/state");
  const girl = studentsState.body.students.find((student) => student.studentNumber === "MANUAL-G1");
  const boy = studentsState.body.students.find((student) => student.studentNumber === "MANUAL-B1");
  const payload = {
    weekStart: "2027-02-01",
    classIds: [selectedClass.id],
    areas: [
      { areaId: sharedArea.id, genderRule: "BOTH", studentIds: [girl.id, boy.id] },
      { areaId: secondArea.body.id, genderRule: "BOTH", studentIds: [] },
    ],
    settings: { maxStudentsPerArea: 30 },
  };
  const generated = await request("/api/assignments/generate", { method: "POST", body: payload });
  assert.equal(generated.status, 201);
  assert.deepEqual(
    generated.body.assignments.map((assignment) => assignment.studentId).sort(),
    [girl.id, boy.id].sort(),
  );
  assert.equal(generated.body.totals.assigned, 2);

  const duplicatedStudent = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      ...payload,
      weekStart: "2027-02-08",
      areas: [
        { areaId: sharedArea.id, genderRule: "BOTH", studentIds: [girl.id] },
        { areaId: secondArea.body.id, genderRule: "BOTH", studentIds: [girl.id] },
      ],
    },
  });
  assert.equal(duplicatedStudent.status, 400);

  const invalidGender = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      ...payload,
      weekStart: "2027-02-15",
      areas: [{ areaId: boysArea.body.id, genderRule: "BOTH", studentIds: [girl.id] }],
    },
  });
  assert.equal(invalidGender.status, 400);

  const invalidCapacity = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      ...payload,
      weekStart: "2027-02-22",
      areas: [{ areaId: sharedArea.id, genderRule: "BOTH", studentIds: [girl.id, boy.id] }],
      settings: { maxStudentsPerArea: 1 },
    },
  });
  assert.equal(invalidCapacity.status, 400);
});

test("CSV upload leaves students unassigned until automatic assignment is run", async () => {
  await resetState();
  await request("/api/settings", {
    method: "PATCH",
    body: { defaultCapacity: 1, autoCreateAreas: false },
  });
  const state = await request("/api/state");
  for (const area of state.body.areas) {
    await request(`/api/areas/${area.id}`, { method: "PATCH", body: { capacity: 1 } });
  }
  const result = await request("/api/students/import", {
    method: "POST",
    body: {
      classLevel: "L3",
      csv: "studentNumber,name\nBULK-1,Student One\nBULK-2,Student Two\nBULK-3,Student Three\nBULK-4,Student Four",
    },
  });
  const after = await request("/api/state");
  assert.equal(result.status, 201);
  assert.equal(result.body.imported, 4);
  assert.equal(result.body.skipped.length, 0);
  assert.equal(after.body.students.length, 4);
  assert.ok(after.body.students.every((student) => student.areaId === null));
  assert.ok(after.body.areas.every((area) => area.studentCount === 0));

  const targetArea = await request("/api/areas", {
    method: "POST",
    body: { name: "Import assignment target", capacity: 4, genderRule: "Any" },
  });
  const assignmentOptions = await request("/api/assignments/options");
  const levelThree = assignmentOptions.body.classes.find((item) => item.name === "L3");
  const assigned = await request("/api/assignments/generate", {
    method: "POST",
    body: {
      weekStart: "2027-03-15",
      classIds: [levelThree.id],
      areas: [{ areaId: targetArea.body.id, genderRule: "BOTH", maxStudents: 4 }],
      settings: { maxStudentsPerArea: 4, autoSelectStudents: true },
    },
  });
  assert.equal(assigned.status, 201);
  assert.equal(assigned.body.totals.assigned, 4);
  const afterAssignment = await request("/api/state");
  const targetWithStudents = afterAssignment.body.areas.find((area) => area.id === targetArea.body.id);
  assert.equal(targetWithStudents.studentCount, 4);
  assert.deepEqual(targetWithStudents.students.map((student) => student.name).sort(), [
    "Student Four", "Student One", "Student Three", "Student Two",
  ]);
});
