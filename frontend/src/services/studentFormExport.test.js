import assert from "node:assert/strict";
import { test } from "node:test";
import { studentFormRecordsToWordHtml } from "./studentFormExport.js";

test("student form document ends with creator credits", () => {
  const html = studentFormRecordsToWordHtml(
    { name: "Ava Lee", studentNumber: "ST-1" },
    [],
    new Map(),
  );

  assert.match(html, /CREATED BY @EDIDEV AND @NEWX\.250<\/footer><\/body><\/html>$/);
});
