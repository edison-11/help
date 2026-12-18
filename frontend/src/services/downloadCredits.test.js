import assert from "node:assert/strict";
import { test } from "node:test";
import { appendDownloadCredit, DOWNLOAD_CREDIT_TEXT } from "./downloadCredits.js";

test("download credit is uppercase, blue, and not editable", () => {
  const html = appendDownloadCredit("<html><body>Report</body></html>");

  assert.equal(DOWNLOAD_CREDIT_TEXT, "CREATED BY @EDIDEV AND @NEWX.250");
  assert.match(html, /<footer contenteditable="false" style="[^"]*color:#2563eb/);
  assert.match(html, /user-select:none/);
  assert.match(html, /CREATED BY @EDIDEV AND @NEWX\.250<\/footer><\/body>/);
});
