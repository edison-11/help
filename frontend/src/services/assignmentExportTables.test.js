import assert from "node:assert/strict";
import { test } from "node:test";
import {
  areaAssignmentsToWordHtml,
  areasToWordHtml,
  assignmentsToWordHtml,
  studentGroupsToWordHtml,
} from "./assignmentExport.js";

test("Word assignment export splits each location into configured group tables", () => {
  const wordHtml = assignmentsToWordHtml({
    weekStart: "2027-03-01",
    assignments: ["Alice", "Bob", "Cara"].map((studentName, index) => ({
      areaName: "Library",
      studentNumber: `ST-${index + 1}`,
      studentName,
      classLevel: "L4",
      gender: "Female",
      status: "Assigned",
    })),
  }, 2);

  assert.match(wordHtml, /<h2>Library<\/h2>/);
  assert.match(wordHtml, /<h4>Group 1<\/h4>/);
  assert.match(wordHtml, /<h4>Group 2<\/h4>/);
  assert.equal((wordHtml.match(/<table>/g) || []).length, 2);
  assert.equal((wordHtml.match(/<td>(?:Alice|Bob|Cara)<\/td>/g) || []).length, 3);
});

test("Word assignment export groups multiple areas under their shared location section", () => {
  const wordHtml = assignmentsToWordHtml({
    weekStart: "2027-03-01",
    assignments: [
      { areaName: "Library", locationSection: "East Wing", studentName: "Alice", studentNumber: "ST-1" },
      { areaName: "Hall", locationSection: "East Wing", studentName: "Bob", studentNumber: "ST-2" },
      { areaName: "Courtyard", locationSection: "West Wing", studentName: "Cara", studentNumber: "ST-3" },
    ],
  });

  assert.equal((wordHtml.match(/<h2>East Wing<\/h2>/g) || []).length, 1);
  assert.match(wordHtml, /<h2>East Wing<\/h2>[\s\S]*<h3>Hall<\/h3>[\s\S]*<h3>Library<\/h3>/);
  assert.match(wordHtml, /<h2>West Wing<\/h2>[\s\S]*<h3>Courtyard<\/h3>/);
  assert.match(wordHtml, /page-break-after: avoid/);
});

test("student group Word export creates one table per group without a cleaning area column", () => {
  const wordHtml = studentGroupsToWordHtml([
    {
      name: "Group <One>",
      chiefStudentId: "ST-1",
      students: [{
        id: "ST-1",
        name: "Alice & Bob",
        studentNumber: "ST-1",
        classLevel: "L4",
        gender: "Female",
      }],
    },
    {
      name: "Group Two",
      students: [{
        name: "Cara",
        studentNumber: "ST-2",
        classLevel: "L3",
        gender: "Male",
      }],
    },
  ]);

  assert.equal((wordHtml.match(/<table>/g) || []).length, 2);
  assert.match(wordHtml, /Group &lt;One&gt;/);
  assert.match(wordHtml, /<td>\(Chief\) Alice &amp; Bob<\/td>/);
  assert.match(wordHtml, /<th>Student name<\/th><th>Student ID<\/th><th>Class<\/th><th>Gender<\/th>/);
  assert.doesNotMatch(wordHtml, /Cleaning Area/i);
});

test("area Word exports mark the selected area chief before their name", () => {
  const area = {
    id: "AREA-1",
    name: "Library",
    capacity: 10,
    chiefStudentId: "ST-1",
    students: [{
      id: "ST-1",
      name: "Alice & Bob",
      studentNumber: "ST-1",
      classLevel: "L4",
      gender: "Female",
    }],
  };

  assert.match(areaAssignmentsToWordHtml(area), /<td>\(Chief\) Alice &amp; Bob<\/td>/);
  assert.match(areasToWordHtml([area]), /<td>\(Chief\) Alice &amp; Bob<\/td>/);
});

test("area-list Word export supports a multiline aligned heading and uploaded header image", () => {
  const wordHtml = areasToWordHtml([], {
    heading: "School & Board\nCleaning schedule",
    headingAlignment: "center",
    headerImage: "data:image/png;base64,aGVsbG8=",
  });

  assert.match(wordHtml, /class="document-header align-center"/);
  assert.match(wordHtml, /<h1>School &amp; Board<br>Cleaning schedule<\/h1>/);
  assert.match(wordHtml, /<img class="document-header-image" src="data:image\/png;base64,aGVsbG8="/);
});

test("area-list Word export includes escaped multiline custom footer text before the creator credit", () => {
  const wordHtml = areasToWordHtml([], {
    footerText: "For staff use only\nReturn this list to the office",
  });

  assert.match(wordHtml, /<footer class="document-custom-footer">For staff use only<br>Return this list to the office<\/footer>/);
  assert.match(wordHtml, /office<\/footer><footer contenteditable="false" style="[^"]*color:#2563eb[^"]*">CREATED BY @EDIDEV AND @NEWX\.250/);
});

test("Word reports place creator credits after all report content", () => {
  const outputs = [
    assignmentsToWordHtml({ weekStart: "2027-03-01", assignments: [] }),
    areaAssignmentsToWordHtml({ name: "Library", students: [] }),
    areasToWordHtml([]),
    studentGroupsToWordHtml([]),
  ];

  outputs.forEach((html) => {
    assert.match(html, /CREATED BY @EDIDEV AND @NEWX\.250<\/footer><\/body><\/html>$/);
  });
});
