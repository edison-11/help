import assert from "node:assert/strict";
import { test } from "node:test";
import { studentsToCsv } from "./studentExport.js";

test("student roster CSV includes creator credits after the roster", () => {
  const csv = studentsToCsv([{
    name: "Ava Lee",
    studentNumber: "ST-1",
    classLevel: "L4",
    gender: "Female",
  }]);

  assert.match(csv, /"Ava Lee"/);
  assert.ok(csv.trimEnd().endsWith('"CREATED BY @EDIDEV AND @NEWX.250"'));
});
