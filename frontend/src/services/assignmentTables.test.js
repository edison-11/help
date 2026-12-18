import assert from "node:assert/strict";
import { test } from "node:test";
import {
  excludeCustomTableStudents,
  groupStudentsByGender,
  nameGroupsAsTables,
  splitAssignmentsIntoTables,
} from "./assignmentTables.js";

test("splits students into numbered table groups without losing the remainder", () => {
  const students = ["A", "B", "C", "D", "E"];
  const tables = splitAssignmentsIntoTables(students, 2);

  assert.deepEqual(tables, [["A", "B"], ["C", "D"], ["E"]]);
  assert.equal(tables.length, 3);
  assert.ok(tables.every((table) => table.length <= 2));
});

test("keeps an exact-fit roster together and rejects invalid table sizes", () => {
  assert.deepEqual(splitAssignmentsIntoTables(["A", "B"], 2), [["A", "B"]]);
  assert.deepEqual(splitAssignmentsIntoTables([], 2), []);
  assert.throws(() => splitAssignmentsIntoTables(["A"], 0), RangeError);
});

test("groups boys and girls by their configured counts and puts other gender values in separate groups", () => {
  const students = [
    { id: "1", name: "Boy 1", gender: "Male" },
    { id: "2", name: "Girl 1", gender: "Female" },
    { id: "3", name: "Boy 2", gender: "Male" },
    { id: "4", name: "Unknown 1", gender: "Not specified" },
    { id: "5", name: "Girl 2", gender: "Female" },
    { id: "6", name: "Boy 3", gender: "Male" },
    { id: "7", name: "Unknown 2", gender: "Other" },
  ];

  const groups = groupStudentsByGender(students, 2, 1);

  assert.deepEqual(groups.map((group) => group.type), [
    "boys-and-girls",
    "boys-and-girls",
    "other-gender",
  ]);
  assert.deepEqual(groups.map((group) => group.students.map((student) => student.id)), [
    ["1", "2", "3"],
    ["5", "6"],
    ["4", "7"],
  ]);
  assert.equal(groups.flatMap((group) => group.students).length, students.length);
});

test("requires a configured count for each gender present in the roster", () => {
  assert.throws(
    () => groupStudentsByGender([{ id: "1", gender: "Male" }], 0, 10),
    RangeError,
  );
});

test("keeps a full remainder of one gender as its own table", () => {
  const students = [
    ...Array.from({ length: 18 }, (_, index) => ({ id: `boy-${index}`, gender: "Male" })),
    ...Array.from({ length: 8 }, (_, index) => ({ id: `girl-${index}`, gender: "Female" })),
  ];

  const groups = groupStudentsByGender(students, 6, 4);

  assert.deepEqual(groups.map((group) => [group.boys.length, group.girls.length]), [
    [6, 4],
    [6, 4],
    [6, 0],
  ]);
  assert.equal(groups.flatMap((group) => group.students).length, students.length);
});

test("keeps custom-table students out of other groups and numbers every table sequentially", () => {
  const students = [
    { id: "1", name: "Custom student" },
    { id: "2", name: "Remaining student" },
  ];
  const remaining = excludeCustomTableStudents(students, [{ studentIds: ["1"] }]);
  const tables = nameGroupsAsTables([
    { type: "custom", students: [students[0]] },
    { type: "boys-and-girls", students: [remaining[0]] },
  ]);

  assert.deepEqual(remaining.map((student) => student.id), ["2"]);
  assert.deepEqual(tables.map((table) => table.name), ["Table 1", "Table 2"]);
});
