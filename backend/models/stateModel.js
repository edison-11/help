const fs = require("node:fs/promises");
const path = require("node:path");
const {
  DEFAULT_ACADEMIC_YEAR_ID,
  DEFAULT_CLASS_IDS,
  DEFAULT_SCHOOL_ID,
  getPool,
  initializeDatabase,
} = require("../config/db");
const { ensureCleaningLocations } = require("../config/cleaningLocations");
const { ensureBootstrapAdmin } = require("../services/authService");
const { emptyAuthState, readAuthState, saveAuthState } = require("./authStateStore");

const legacyDataFile = path.join(__dirname, "..", "data", "store.json");
let testState;
let writeQueue = Promise.resolve();
let stateInitializationPromise;

function initialState() {
  const now = new Date().toISOString();
  return {
    settings: { defaultCapacity: 25, autoCreateAreas: true, promotionMode: "MANUAL" },
    academicYear: "Default Academic Year",
    academicYearId: DEFAULT_ACADEMIC_YEAR_ID,
    areas: [
      { id: "area-1", name: "Area 1", capacity: 25, chiefStudentId: null, createdAt: now },
      { id: "area-2", name: "Area 2", capacity: 25, chiefStudentId: null, createdAt: now },
      { id: "area-3", name: "Area 3", capacity: 25, chiefStudentId: null, createdAt: now },
    ],
    students: [],
    studentTables: [],
    studentTableSettings: { boysPerTable: 15, girlsPerTable: 15 },
    studentForms: [],
    studentFormResponses: [],
    retiredStudentNumbers: [],
    classes: [...DEFAULT_CLASS_IDS].map(([name, id]) => ({ id, name, status: "Active" })),
    auth: emptyAuthState(),
  };
}

async function readLegacyState() {
  let contents;
  try {
    contents = await fs.readFile(legacyDataFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return initialState();
    throw error;
  }
  const state = JSON.parse(contents);
  if (!Array.isArray(state.areas) || !Array.isArray(state.students) || !state.settings) {
    throw new Error("The existing backend/data/store.json file has an invalid structure.");
  }
  const legacyAdministrators = state.examination?.users?.filter((user) => user.role === "Admin") || [];
  state.auth = state.auth || { users: legacyAdministrators, sessions: [] };
  delete state.examination;
  return state;
}

function toDatabaseDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace("T", " ");
}

function fromDatabaseDate(value) {
  return new Date(value).toISOString();
}

async function insertRows(connection, table, columns, rows, updateColumns) {
  const batchSize = 500;
  const updates = updateColumns.length
    ? ` ON DUPLICATE KEY UPDATE ${updateColumns.map((column) => `${column} = VALUES(${column})`).join(", ")}`
    : "";
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    await connection.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ?${updates}`,
      [rows.slice(offset, offset + batchSize)],
    );
  }
}

async function loadState() {
  if (process.env.NODE_ENV === "test") {
    testState = testState || initialState();
    return testState;
  }

  await initializeDatabase();
  const database = getPool();
  const [settingsRows] = await database.query(
    "SELECT default_capacity, auto_create_areas, cleaning_locations_seeded, active_academic_year_id, student_promotion_mode FROM app_settings WHERE id = 1",
  );
  const academicYearId = settingsRows[0]?.active_academic_year_id || DEFAULT_ACADEMIC_YEAR_ID;
  let state = await readDatabaseState(
    database,
    settingsRows.length
      ? {
        defaultCapacity: settingsRows[0].default_capacity,
        autoCreateAreas: Boolean(settingsRows[0].auto_create_areas),
        promotionMode: settingsRows[0].student_promotion_mode || "MANUAL",
      }
      : { defaultCapacity: 25, autoCreateAreas: true, promotionMode: "MANUAL" },
    academicYearId,
  );
  if (settingsRows.length === 0 && state.areas.length === 0 && state.students.length === 0) {
    state = await readLegacyState();
  }
  state.classes = state.classes?.length
    ? state.classes
    : [...DEFAULT_CLASS_IDS].map(([name, id]) => ({ id, name, status: "Active" }));
  state.settings.promotionMode = state.settings.promotionMode || "MANUAL";
  state.academicYearId = state.academicYearId || academicYearId || DEFAULT_ACADEMIC_YEAR_ID;
  state.academicYear = state.academicYear || "Default Academic Year";
  state.retiredStudentNumbers = state.retiredStudentNumbers || [];
  state.studentTables = (state.studentTables || []).map((table) => ({
    ...table,
    chiefStudentId: table.chiefStudentId || table.studentIds?.[0] || null,
  }));
  state.areas = (state.areas || []).map((area) => ({
    ...area,
    chiefStudentId: area.chiefStudentId
      || state.students.find((student) => student.areaId === area.id)?.id
      || null,
  }));
  state.studentTableSettings = state.studentTableSettings || { boysPerTable: 15, girlsPerTable: 15 };
  state.studentForms = state.studentForms || [];
  state.studentFormResponses = state.studentFormResponses || [];
  state.auth = state.auth || emptyAuthState();
  const administratorCreated = await ensureBootstrapAdmin(state);
  const locationsSeeded = settingsRows.length > 0
    && Boolean(settingsRows[0].cleaning_locations_seeded);
  if (!locationsSeeded || administratorCreated) {
    ensureCleaningLocations(state);
    await saveState(state);
  }
  return state;
}

async function readDatabaseState(database, settings, academicYearId) {
  const [
    [areas],
    [students],
    [classes],
    [retiredStudents],
    [academicYears],
    [tableRows],
    [tableMembers],
    [tableSettings],
    [formRows],
    [formResponseRows],
    auth,
  ] = await Promise.all([
    database.query("SELECT id, name, location, capacity, school_id, description, cleaning_frequency, status, gender_rule, boys_required, girls_required, team_rule, class_streams, chief_student_id, created_at FROM areas ORDER BY created_at, id"),
    database.query("SELECT id, student_number, name, class_level, class_stream, school_id, class_id, academic_year_id, status, gender, cleaning_blocked, area_id, created_at FROM students WHERE status <> 'Archived' ORDER BY created_at, id"),
    database.query("SELECT id, class_name, status FROM classes WHERE school_id = ? AND academic_year_id = ? AND status = 'Active' ORDER BY class_name, id", [DEFAULT_SCHOOL_ID, academicYearId]),
    database.query("SELECT student_number, class_id, class_level, class_stream FROM students WHERE status = 'Archived'"),
    database.execute("SELECT name FROM academic_years WHERE id = ? AND school_id = ? LIMIT 1", [
      academicYearId,
      DEFAULT_SCHOOL_ID,
    ]),
    database.query(    "SELECT id, name, table_type, chief_student_id, created_at FROM student_tables WHERE school_id = ? ORDER BY table_order, created_at, id", [DEFAULT_SCHOOL_ID]),
    database.query(`SELECT member.table_id, member.student_id
      FROM student_table_members AS member
      JOIN student_tables AS student_table ON student_table.id = member.table_id
      JOIN students AS student ON student.id = member.student_id
      WHERE student_table.school_id = ? AND student.status <> 'Archived'
      ORDER BY student_table.table_order, member.member_order, student.created_at, student.id`, [DEFAULT_SCHOOL_ID]),
    database.query("SELECT boys_per_table, girls_per_table FROM student_table_settings WHERE school_id = ? LIMIT 1", [DEFAULT_SCHOOL_ID]),
    database.query("SELECT id, name, description, fields_json, created_at, updated_at FROM student_forms WHERE school_id = ? ORDER BY created_at, id", [DEFAULT_SCHOOL_ID]),
    database.query(`SELECT response.id, response.form_id, response.student_name, response.answers_json, response.submitted_at
      FROM student_form_responses AS response
      JOIN student_forms AS form ON form.id = response.form_id
      WHERE form.school_id = ?
      ORDER BY response.submitted_at, response.id`, [DEFAULT_SCHOOL_ID]),
    readAuthState(database),
  ]);
  const memberIdsByTable = new Map(tableRows.map((table) => [table.id, []]));
  for (const member of tableMembers) {
    memberIdsByTable.get(member.table_id)?.push(member.student_id);
  }
  return {
    settings,
    academicYearId,
    academicYear: academicYears[0]?.name || "",
    studentTables: tableRows.map((table) => ({
      id: table.id,
      name: table.name,
      type: table.table_type,
      studentIds: memberIdsByTable.get(table.id) || [],
      chiefStudentId: table.chief_student_id || memberIdsByTable.get(table.id)?.[0] || null,
      createdAt: fromDatabaseDate(table.created_at),
    })),
    studentTableSettings: tableSettings.length
      ? {
        boysPerTable: Number(tableSettings[0].boys_per_table),
        girlsPerTable: Number(tableSettings[0].girls_per_table),
      }
      : { boysPerTable: 15, girlsPerTable: 15 },
    studentForms: formRows.map((form) => ({
      id: form.id,
      name: form.name,
      description: form.description || "",
      fields: typeof form.fields_json === "string" ? JSON.parse(form.fields_json) : form.fields_json,
      createdAt: fromDatabaseDate(form.created_at),
      updatedAt: fromDatabaseDate(form.updated_at),
    })),
    studentFormResponses: formResponseRows.map((response) => ({
      id: response.id,
      formId: response.form_id,
      studentName: response.student_name,
      answers: typeof response.answers_json === "string" ? JSON.parse(response.answers_json) : response.answers_json,
      submittedAt: fromDatabaseDate(response.submitted_at),
    })),
    classes: classes.map((item) => ({ id: item.id, name: item.class_name, status: item.status })),
    retiredStudentNumbers: retiredStudents.map((item) => ({
      studentNumber: item.student_number,
      classId: item.class_id,
      classLevel: item.class_level,
      classStream: item.class_stream,
    })),
    auth,
    areas: areas.map((area) => ({
      id: area.id,
      name: area.name,
      location: area.location || "",
      capacity: area.capacity,
      schoolId: area.school_id,
      description: area.description || "",
      cleaningFrequency: area.cleaning_frequency || "Weekly",
      status: area.status || "Active",
      genderRule: area.gender_rule || "Any",
      chiefStudentId: area.chief_student_id
        || students.find((student) => student.area_id === area.id)?.id
        || null,
      boysRequired: area.boys_required === null ? null : Number(area.boys_required),
      girlsRequired: area.girls_required === null ? null : Number(area.girls_required),
      teamRule: area.team_rule || "",
      classStreams: area.class_streams ? JSON.parse(area.class_streams) : [],
      createdAt: fromDatabaseDate(area.created_at),
    })),
    students: students.map((student) => ({
      id: student.id,
      studentNumber: student.student_number,
      name: student.name,
      ...(student.class_level ? { classLevel: student.class_level } : {}),
      ...(student.class_stream ? { classStream: student.class_stream } : {}),
      schoolId: student.school_id,
      classId: student.class_id,
      academicYearId: student.academic_year_id,
      status: student.status || "Active",
      gender: student.gender || "Not specified",
      cleaningBlocked: Boolean(student.cleaning_blocked),
      areaId: student.area_id,
      areaName: areas.find((area) => area.id === student.area_id)?.name || "",
      createdAt: fromDatabaseDate(student.created_at),
    })),
  };
}

async function saveState(state) {
  if (process.env.NODE_ENV === "test") {
    testState = state;
    return;
  }

  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO academic_years (id, school_id, name, created_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [
        state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
        DEFAULT_SCHOOL_ID,
        state.academicYear || "Default Academic Year",
        new Date(),
      ],
    );
    await connection.execute(
      `INSERT INTO app_settings (id, default_capacity, auto_create_areas, cleaning_locations_seeded,
        active_academic_year_id, student_promotion_mode)
       VALUES (1, ?, ?, TRUE, ?, ?)
       ON DUPLICATE KEY UPDATE
         default_capacity = VALUES(default_capacity),
         auto_create_areas = VALUES(auto_create_areas),
         active_academic_year_id = VALUES(active_academic_year_id),
         student_promotion_mode = VALUES(student_promotion_mode),
         cleaning_locations_seeded = TRUE`,
      [
        state.settings.defaultCapacity,
        state.settings.autoCreateAreas,
        state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
        state.settings.promotionMode || "MANUAL",
      ],
    );
    await insertRows(
      connection,
      "classes",
      ["id", "school_id", "academic_year_id", "class_name", "class_level", "status", "created_at"],
      (state.classes || []).map((item) => [
        item.id,
        item.schoolId || DEFAULT_SCHOOL_ID,
        item.academicYearId || state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
        item.name,
        /^L[345]/.test(item.name) ? item.name.slice(0, 2) : null,
        item.status || "Active",
        new Date(),
      ]),
      ["class_name", "class_level", "status"],
    );
    await insertRows(
      connection,
      "areas",
      ["id", "name", "location", "capacity", "school_id", "description", "cleaning_frequency", "status", "gender_rule", "chief_student_id", "boys_required", "girls_required", "team_rule", "class_streams", "created_at"],
      state.areas.map((area) => [
        area.id,
        area.name,
        area.location || "",
        area.capacity,
        area.schoolId || DEFAULT_SCHOOL_ID,
        area.description || null,
        area.cleaningFrequency || "Weekly",
        area.status || "Active",
        area.genderRule || "Any",
        area.chiefStudentId || null,
        area.boysRequired ?? null,
        area.girlsRequired ?? null,
        area.teamRule || "",
        area.classStreams?.length ? JSON.stringify(area.classStreams) : null,
        toDatabaseDate(area.createdAt),
      ]),
      ["name", "location", "capacity", "school_id", "description", "cleaning_frequency", "status", "gender_rule", "chief_student_id", "boys_required", "girls_required", "team_rule", "class_streams", "created_at"],
    );
    await insertRows(
      connection,
      "students",
      ["id", "student_number", "name", "class_level", "class_stream", "school_id", "class_id", "academic_year_id", "status", "gender", "cleaning_blocked", "area_id", "created_at"],
      state.students.map((student) => [
        student.id,
        student.studentNumber,
        student.name,
        student.classLevel || null,
        student.classStream || null,
        student.schoolId || DEFAULT_SCHOOL_ID,
        student.classId || DEFAULT_CLASS_IDS.get(student.classStream || student.classLevel) || null,
        student.academicYearId || DEFAULT_ACADEMIC_YEAR_ID,
        student.status || "Active",
        student.gender || "Not specified",
        Boolean(student.cleaningBlocked),
        student.areaId,
        toDatabaseDate(student.createdAt),
      ]),
      ["id", "student_number", "name", "class_level", "class_stream", "school_id", "class_id", "academic_year_id", "status", "gender", "cleaning_blocked", "area_id", "created_at"],
    );
    const activeStudentIds = state.students.map((student) => student.id);
    if (activeStudentIds.length) {
      await connection.query(
        "UPDATE students SET status = 'Archived' WHERE school_id = ? AND status <> 'Archived' AND id NOT IN (?)",
        [DEFAULT_SCHOOL_ID, activeStudentIds],
      );
    } else {
      await connection.execute(
        "UPDATE students SET status = 'Archived' WHERE school_id = ? AND status <> 'Archived'",
        [DEFAULT_SCHOOL_ID],
      );
    }
    await connection.query(`DELETE members
      FROM student_table_members AS members
      JOIN student_tables AS saved_tables ON saved_tables.id = members.table_id
      WHERE saved_tables.school_id = ?`, [DEFAULT_SCHOOL_ID]);
    await connection.execute("DELETE FROM student_tables WHERE school_id = ?", [DEFAULT_SCHOOL_ID]);
    await insertRows(
      connection,
      "student_tables",
      ["id", "school_id", "name", "table_type", "chief_student_id", "table_order", "created_at"],
      (state.studentTables || []).map((table, tableOrder) => [
        table.id,
        DEFAULT_SCHOOL_ID,
        table.name,
        table.type,
        table.chiefStudentId || table.studentIds?.[0] || null,
        tableOrder,
        toDatabaseDate(table.createdAt),
      ]),
      [],
    );
    const tableMemberRows = (state.studentTables || []).flatMap((table) =>
      (table.studentIds || []).map((studentId, memberOrder) => [studentId, table.id, memberOrder]),
    );
    await insertRows(
      connection,
      "student_table_members",
      ["student_id", "table_id", "member_order"],
      tableMemberRows,
      [],
    );
    const tableSettings = state.studentTableSettings || { boysPerTable: 15, girlsPerTable: 15 };
    await connection.execute(
      `INSERT INTO student_table_settings (school_id, boys_per_table, girls_per_table, updated_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         boys_per_table = VALUES(boys_per_table),
         girls_per_table = VALUES(girls_per_table),
         updated_at = VALUES(updated_at)`,
      [
        DEFAULT_SCHOOL_ID,
        tableSettings.boysPerTable,
        tableSettings.girlsPerTable,
        new Date(),
      ],
    );
    await connection.query(`DELETE responses
      FROM student_form_responses AS responses
      JOIN student_forms AS forms ON forms.id = responses.form_id
      WHERE forms.school_id = ?`, [DEFAULT_SCHOOL_ID]);
    await connection.execute("DELETE FROM student_forms WHERE school_id = ?", [DEFAULT_SCHOOL_ID]);
    await insertRows(
      connection,
      "student_forms",
      ["id", "school_id", "name", "description", "fields_json", "created_at", "updated_at"],
      (state.studentForms || []).map((form) => [
        form.id,
        DEFAULT_SCHOOL_ID,
        form.name,
        form.description || null,
        JSON.stringify(form.fields),
        toDatabaseDate(form.createdAt),
        toDatabaseDate(form.updatedAt || form.createdAt),
      ]),
      [],
    );
    await insertRows(
      connection,
      "student_form_responses",
      ["id", "form_id", "student_name", "answers_json", "submitted_at"],
      (state.studentFormResponses || []).map((formResponse) => [
        formResponse.id,
        formResponse.formId,
        formResponse.studentName,
        JSON.stringify(formResponse.answers),
        toDatabaseDate(formResponse.submittedAt),
      ]),
      [],
    );
    const currentAreaIds = state.areas.map((area) => area.id);
    const [removedAreaRows] = currentAreaIds.length
      ? await connection.query(
        "SELECT id FROM areas WHERE school_id = ? AND id NOT IN (?)",
        [DEFAULT_SCHOOL_ID, currentAreaIds],
      )
      : await connection.query("SELECT id FROM areas WHERE school_id = ?", [DEFAULT_SCHOOL_ID]);
    const removedAreaIds = removedAreaRows.map((area) => area.id);
    if (removedAreaIds.length) {
      await connection.query(
        "UPDATE students SET area_id = NULL WHERE area_id IN (?)",
        [removedAreaIds],
      );
      await connection.query(
        "UPDATE weekly_assignments SET area_id = NULL WHERE area_id IN (?)",
        [removedAreaIds],
      );
      await connection.query(
        "DELETE FROM areas WHERE school_id = ? AND id IN (?)",
        [DEFAULT_SCHOOL_ID, removedAreaIds],
      );
    }
    await saveAuthState(connection, state.auth || emptyAuthState());
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function getState() {
  return initializeState();
}

function updateState(mutator) {
  const operation = writeQueue.then(async () => {
    const state = structuredClone(await initializeState());
    const result = await mutator(state);
    await saveState(state);
    stateInitializationPromise = Promise.resolve(state);
    return result;
  });
  writeQueue = operation.catch(() => {});
  return operation;
}

function initializeState() {
  if (!stateInitializationPromise) {
    stateInitializationPromise = loadState().catch((error) => {
      stateInitializationPromise = undefined;
      throw error;
    });
  }
  return stateInitializationPromise;
}

const statePromise = initializeState();

module.exports = { getState, initializeState, statePromise, updateState };
