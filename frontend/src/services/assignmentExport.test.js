import assert from "node:assert/strict";
import { test } from "node:test";
import { areaAssignmentsToWordHtml, assignmentsToCsv, assignmentsToWordHtml } from "./assignmentExport.js";

test("assignment CSV includes locations and safely escapes spreadsheet values", () => {
  const csv = assignmentsToCsv({
    weekStart: "2027-03-01",
    assignments: [
      {
        areaName: "Area 1",
        studentNumber: "ST-3",
        studentName: "Chantal",
        classLevel: "L4",
        gender: "Female",
        status: "Assigned",
        reason: null,
      },
      {
        areaName: "Kugasimakohasi",
        studentNumber: "ST-2",
        studentName: 'Blaise, "Aime"',
        classStream: "L3 SOD A",
        gender: "Male",
        status: "Assigned",
        reason: null,
      },
      {
        areaName: "Kugasimakohasi",
        studentNumber: "=1+1",
        studentName: "Aime",
        classStream: "L3 SOD A",
        gender: "Female",
        status: "Assigned",
        reason: null,
      },
    ],
  });

  test("assignment Word document creates an area heading and student table", () => {
    const wordHtml = assignmentsToWordHtml({
      weekStart: "2027-03-01",
      assignments: [{
        areaName: "Library",
        studentNumber: "ST-1",
        studentName: "Alice",
        classStream: "L4 SOD A",
        gender: "Female",
        status: "Assigned",
      }],
    });

    assert.match(wordHtml, /<h1>Cleaning assignments<\/h1>/);
    assert.match(wordHtml, /<h2>Library<\/h2>/);
    assert.match(wordHtml, /<th>Student name<\/th><th>Student ID<\/th><th>Class<\/th>/);
    assert.match(wordHtml, /<td>Alice<\/td>\s*<td>ST-1<\/td>\s*<td>L4 SOD A<\/td>/);
  });

  test("individual area Word document includes the area header and roster", () => {
    const wordHtml = areaAssignmentsToWordHtml({
      name: "Library",
      students: [{
        studentNumber: "ST-2",
        name: "Bob",
        classLevel: "L3",
        gender: "Male",
      }],
    });

    assert.match(wordHtml, /<h1>Library<\/h1>/);
    assert.match(wordHtml, /<td>Bob<\/td>\s*<td>ST-2<\/td>\s*<td>L3<\/td>\s*<td>Male<\/td>/);
  });

  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Week starting","2027-03-01"'));
  assert.ok(csv.includes('"Kugasimakohasi","\'=1+1","Aime"'));
  assert.ok(csv.includes('"Kugasimakohasi","ST-2","Blaise, ""Aime"""'));
  assert.ok(csv.trimEnd().endsWith('"CREATED BY @EDIDEV AND @NEWX.250"'));
});
