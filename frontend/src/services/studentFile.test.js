import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStudentWorksheet, studentWorksheetRowsToCsv } from "./studentFile.js";

test("worksheet editor skips title rows and preserves quoted names while editing", () => {
  const worksheet = parseStudentWorksheet('"MODULE NAME: School Roster"\r\n"Student ID","studentsname"\r\n"1","Morgan, Kay"\r\n"2","Lee ""Sam"""');
  assert.equal(worksheet.headerRowIndex, 1);
  assert.equal(worksheet.studentNumberIndex, 0);
  assert.equal(worksheet.nameIndex, 1);
  worksheet.rows[2][worksheet.nameIndex] = "Ava Lee";

  const updated = parseStudentWorksheet(studentWorksheetRowsToCsv(worksheet.rows));
  assert.equal(updated.headerRowIndex, 1);
  assert.equal(updated.rows[2][updated.nameIndex], "Ava Lee");
  assert.equal(updated.rows[3][updated.nameIndex], 'Lee "Sam"');
});

test("worksheet editor reads separate first and last name columns", () => {
  const worksheet = parseStudentWorksheet("First Name,Last Name\nAva,Lee");
  assert.equal(worksheet.headerRowIndex, 0);
  assert.equal(worksheet.useSeparatedNames, true);
  assert.equal(worksheet.rows[1][worksheet.firstNameIndex], "Ava");
  assert.equal(worksheet.rows[1][worksheet.lastNameIndex], "Lee");
});

test("student import ignores the credit row in the downloaded template", () => {
  const worksheet = parseStudentWorksheet(
    "studentNumber,name,classLevel,classStream,gender\r\n# Created by @edidev and @newx.250\r\nST-1,Ava Lee,L4,L4 SOD A,Female",
  );

  assert.equal(worksheet.rows.length, 2);
  assert.equal(worksheet.rows[1][worksheet.nameIndex], "Ava Lee");
});
