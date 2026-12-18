export function splitAssignmentsIntoTables(assignments, studentsPerTable) {
  if (!Number.isInteger(studentsPerTable) || studentsPerTable < 1) {
    throw new RangeError("Students per table must be a positive whole number.");
  }

  const tables = [];
  for (let start = 0; start < assignments.length; start += studentsPerTable) {
    tables.push(assignments.slice(start, start + studentsPerTable));
  }
  return tables;
}

export function excludeCustomTableStudents(students, customTables) {
  const customStudentIds = new Set(customTables.flatMap((table) => table.studentIds));
  return students.filter((student) => !customStudentIds.has(student.id));
}

export function nameGroupsAsTables(groups) {
  return groups.map((group, index) => ({ ...group, name: `Table ${index + 1}` }));
}

export function groupStudentsByGender(students, boysPerTable, girlsPerTable) {
  if (!Number.isInteger(boysPerTable) || boysPerTable < 0
    || !Number.isInteger(girlsPerTable) || girlsPerTable < 0
    || boysPerTable + girlsPerTable < 1
    || boysPerTable + girlsPerTable > 10000) {
    throw new RangeError("Boy and girl counts must be whole numbers with a total from 1 to 10,000.");
  }

  const boys = students.filter((student) => student.gender === "Male");
  const girls = students.filter((student) => student.gender === "Female");
  const otherGenderStudents = students.filter((student) =>
    student.gender !== "Male" && student.gender !== "Female");
  if ((boys.length && boysPerTable === 0) || (girls.length && girlsPerTable === 0)) {
    throw new RangeError("Set a non-zero table count for every gender present in the student roster.");
  }

  const genderGroupCount = Math.max(
    boysPerTable ? Math.ceil(boys.length / boysPerTable) : 0,
    girlsPerTable ? Math.ceil(girls.length / girlsPerTable) : 0,
  );
  const rosterOrder = new Map(students.map((student, index) => [student.id, index]));
  const groups = [];
  for (let index = 0; index < genderGroupCount; index += 1) {
    const groupBoys = boys.slice(index * boysPerTable, (index + 1) * boysPerTable);
    const groupGirls = girls.slice(index * girlsPerTable, (index + 1) * girlsPerTable);
    groups.push({
      type: "boys-and-girls",
      boys: groupBoys,
      girls: groupGirls,
      students: [...groupBoys, ...groupGirls].sort((left, right) =>
        rosterOrder.get(left.id) - rosterOrder.get(right.id)),
    });
  }

  const otherGenderTables = splitAssignmentsIntoTables(
    otherGenderStudents,
    boysPerTable + girlsPerTable,
  );
  for (const table of otherGenderTables) {
    groups.push({
      type: "other-gender",
      boys: [],
      girls: [],
      students: table,
    });
  }
  return groups;
}
