const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildAreaAssignmentsReport, buildReport, parseCsv } = require("../services/csvService");

test("CSV reports end with creator credits", () => {
  const state = { areas: [], students: [] };
  const reports = [
    buildReport(state, "ALL", "all"),
    buildAreaAssignmentsReport(state),
  ];

  reports.forEach(({ csv }) => {
    assert.ok(csv.trimEnd().endsWith('"Created by @edidev and @newx.250"'));
  });
});

test("CSV imports ignore the creator comment added to the downloadable template", () => {
  const rows = parseCsv(
    "studentNumber,name,classLevel,classStream,gender\r\n# Created by @edidev and @newx.250\r\nST-1,Ava Lee,L4,L4 SOD A,Female",
  );

  assert.deepEqual(rows, [
    ["studentNumber", "name", "classLevel", "classStream", "gender"],
    ["ST-1", "Ava Lee", "L4", "L4 SOD A", "Female"],
  ]);
});
