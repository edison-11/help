const { randomUUID } = require("node:crypto");
const { createHttpError } = require("../middleware/validationMiddleware");

const tableTypes = new Set(["custom", "boys-and-girls", "other-gender"]);

function validateSettings(input) {
  const settings = input || {};
  const boysPerTable = settings.boysPerTable;
  const girlsPerTable = settings.girlsPerTable;
  if (!Number.isInteger(boysPerTable) || !Number.isInteger(girlsPerTable)
    || boysPerTable < 0 || girlsPerTable < 0
    || boysPerTable + girlsPerTable < 1 || boysPerTable + girlsPerTable > 10000) {
    throw createHttpError(400, "Boy and girl table counts must be whole numbers with a total from 1 to 10,000.");
  }
  return { boysPerTable, girlsPerTable };
}

function nextTableNumber(tables) {
  const highestNumber = tables.reduce((highest, table) => {
    const match = /^Table (\d+)$/i.exec(table.name || "");
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return highestNumber + 1;
}

function appendTables(state, input) {
  if (!input || !Array.isArray(input.tables) || input.tables.length > 5000) {
    throw createHttpError(400, "Provide a valid list of up to 5,000 new student tables.");
  }
  const settings = validateSettings(
    input.settings || state.studentTableSettings || { boysPerTable: 15, girlsPerTable: 15 },
  );
  const existingTables = state.studentTables || [];
  const assignedStudentIds = new Set(existingTables.flatMap((table) => table.studentIds || []));
  const requestedStudentIds = new Set();
  const blockedStudentsMovedToCustom = new Set();
  const usedTableNames = new Set(existingTables.map((table) => String(table.name || "").toLowerCase()));
  const studentsById = new Map(state.students.map((student) => [student.id, student]));
  let number = nextTableNumber(existingTables);

  const newTables = input.tables.map((table) => {
    if (!table || !tableTypes.has(table.type)) {
      throw createHttpError(400, "Choose a valid student table type.");
    }
    let title = "";
    if (table.title !== undefined) {
      if (table.type !== "custom" || typeof table.title !== "string"
        || !table.title.trim() || table.title.trim().length > 40) {
        throw createHttpError(400, "A custom table title must contain 1 to 40 characters.");
      }
      title = table.title.trim();
    }
    if (!Array.isArray(table.studentIds) || !table.studentIds.length || table.studentIds.length > 5000
      || table.studentIds.some((id) => typeof id !== "string" || !id.trim())) {
      throw createHttpError(400, "Each new table must include a valid list of students.");
    }
    if (new Set(table.studentIds).size !== table.studentIds.length) {
      throw createHttpError(400, "A student can only appear once in a table.");
    }
    const members = table.studentIds.map((id) => {
      const student = studentsById.get(id);
      if (!student) throw createHttpError(404, "A selected student no longer exists.");
      if (requestedStudentIds.has(id)) {
        throw createHttpError(409, `${student.name} already belongs to a saved table.`);
      }
      if (assignedStudentIds.has(id)) {
        const existingTable = existingTables.find((item) => (item.studentIds || []).includes(id));
        if (table.type === "custom" && student.cleaningBlocked && existingTable?.type !== "custom") {
          blockedStudentsMovedToCustom.add(id);
        } else {
          throw createHttpError(409, `${student.name} already belongs to a saved table.`);
        }
      }
      requestedStudentIds.add(id);
      return student;
    });

    if (table.type === "boys-and-girls") {
      const boys = members.filter((student) => student.gender === "Male").length;
      const girls = members.filter((student) => student.gender === "Female").length;
      if (boys + girls !== members.length || boys > settings.boysPerTable || girls > settings.girlsPerTable) {
        throw createHttpError(400, "A generated table exceeds its configured boy or girl limit.");
      }
    }
    if (table.type === "other-gender") {
      if (members.some((student) => student.gender === "Male" || student.gender === "Female")
        || members.length > settings.boysPerTable + settings.girlsPerTable) {
        throw createHttpError(400, "An other-gender table exceeds its configured capacity.");
      }
    }

    let name = title;
    if (!name) {
      while (usedTableNames.has(`Table ${number}`.toLowerCase())) number += 1;
      name = `Table ${number}`;
      number += 1;
    }
    if (usedTableNames.has(name.toLowerCase())) {
      throw createHttpError(409, `A student table named “${name}” already exists.`);
    }
    usedTableNames.add(name.toLowerCase());
    const savedTable = {
      id: randomUUID(),
      name,
      type: table.type,
      studentIds: [...table.studentIds],
      chiefStudentId: table.chiefStudentId === undefined
        ? table.studentIds[0]
        : table.chiefStudentId,
      createdAt: new Date().toISOString(),
    };
    if (!table.studentIds.includes(savedTable.chiefStudentId)) {
      throw createHttpError(400, "Choose a table chief from the selected students.");
    }
    return savedTable;
  });

  if (blockedStudentsMovedToCustom.size) {
    for (const table of existingTables) {
      table.studentIds = (table.studentIds || []).filter((id) => !blockedStudentsMovedToCustom.has(id));
      if (blockedStudentsMovedToCustom.has(table.chiefStudentId)) {
        table.chiefStudentId = table.studentIds[0] || null;
      }
    }
  }
  state.studentTables = [...existingTables, ...newTables];
  state.studentTableSettings = settings;
  return { tables: newTables, settings };
}

function removeCustomTable(state, tableId) {
  const table = (state.studentTables || []).find((item) => item.id === tableId);
  if (!table) throw createHttpError(404, "Student table not found.");
  if (table.type !== "custom") {
    throw createHttpError(409, "Only custom tables can be removed here.");
  }
  state.studentTables = state.studentTables.filter((item) => item.id !== tableId);
  return table;
}

function removeCustomTables(state) {
  const customTables = (state.studentTables || []).filter((table) => table.type === "custom");
  state.studentTables = (state.studentTables || []).filter((table) => table.type !== "custom");
  return { deleted: customTables.length };
}

function removeSelectedTables(state, tableIds) {
  if (!Array.isArray(tableIds) || !tableIds.length || tableIds.length > 5000
    || tableIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw createHttpError(400, "Select between 1 and 5,000 student tables to delete.");
  }
  const ids = new Set(tableIds);
  if (ids.size !== tableIds.length) throw createHttpError(400, "A table can only be selected once.");
  const tables = state.studentTables || [];
  const found = tables.filter((table) => ids.has(table.id));
  if (found.length !== ids.size) throw createHttpError(404, "One or more selected tables could not be found.");
  state.studentTables = tables.filter((table) => !ids.has(table.id));
  return { deleted: found.length, tableNames: found.map((table) => table.name) };
}

function updateTable(state, tableId, input) {
  const table = (state.studentTables || []).find((item) => item.id === tableId);
  if (!table) throw createHttpError(404, "Student table not found.");
  if (!input || !Array.isArray(input.studentIds) || !input.studentIds.length
    || input.studentIds.length > 5000
    || input.studentIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw createHttpError(400, "Choose at least one student for this table.");
  }
  if (new Set(input.studentIds).size !== input.studentIds.length) {
    throw createHttpError(400, "A student can only appear once in a table.");
  }
  const studentsById = new Map(state.students.map((student) => [student.id, student]));
  const members = input.studentIds.map((id) => {
    const student = studentsById.get(id);
    if (!student) throw createHttpError(404, "A selected student no longer exists.");
    return student;
  });
  const settings = state.studentTableSettings || { boysPerTable: 15, girlsPerTable: 15 };
  if (table.type === "boys-and-girls") {
    const boys = members.filter((student) => student.gender === "Male").length;
    const girls = members.filter((student) => student.gender === "Female").length;
    if (boys + girls !== members.length || boys > settings.boysPerTable || girls > settings.girlsPerTable) {
      throw createHttpError(400, "This table exceeds its configured boy or girl limit.");
    }
  }
  if (table.type === "other-gender"
    && (members.some((student) => student.gender === "Male" || student.gender === "Female")
      || members.length > settings.boysPerTable + settings.girlsPerTable)) {
    throw createHttpError(400, "This table exceeds its configured capacity.");
  }

  let name = table.name;
  if (table.type === "custom" && input.title !== undefined) {
    if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 40) {
      throw createHttpError(400, "A custom table title must contain 1 to 40 characters.");
    }
    name = input.title.trim();
    if ((state.studentTables || []).some((item) =>
      item.id !== table.id && String(item.name || "").toLowerCase() === name.toLowerCase(),
    )) {
      throw createHttpError(409, `A student table named “${name}” already exists.`);
    }
  }

  const selectedIds = new Set(input.studentIds);
  for (const otherTable of state.studentTables) {
    if (otherTable.id === table.id) continue;
    otherTable.studentIds = (otherTable.studentIds || []).filter((id) => !selectedIds.has(id));
    if (selectedIds.has(otherTable.chiefStudentId)) {
      otherTable.chiefStudentId = otherTable.studentIds[0] || null;
    }
  }
  table.name = name;
  table.studentIds = [...input.studentIds];
  if (!selectedIds.has(table.chiefStudentId)) table.chiefStudentId = input.studentIds[0];
  return table;
}

function setTableChief(state, tableId, studentId) {
  const table = (state.studentTables || []).find((item) => item.id === tableId);
  if (!table) throw createHttpError(404, "Student table not found.");
  if (typeof studentId !== "string" || !studentId.trim()
    || !(table.studentIds || []).includes(studentId)) {
    throw createHttpError(400, "Choose a table chief from the students in this table.");
  }
  table.chiefStudentId = studentId;
  return table;
}

module.exports = { appendTables, removeCustomTable, removeCustomTables, removeSelectedTables, setTableChief, updateTable };
