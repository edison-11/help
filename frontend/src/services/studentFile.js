function csvCell(value) {
  const text = value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function rowsToCsv(rows) {
  if (!Array.isArray(rows)) throw new Error("The student list could not be read as worksheet rows.");
  return rows.map((row) => {
    const cells = Array.isArray(row) ? row : row && typeof row === "object" ? Object.values(row) : [row];
    return cells.map(csvCell).join(",");
  }).join("\r\n");
}

function parseCsvRows(csv) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (quoted) {
      if (character === '"' && csv[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell);
      if (!(row.length === 1 && row[0].trim().toLowerCase() === "# created by @edidev and @newx.250")) rows.push(row);
      row = [];
      cell = "";
      if (character === "\r" && csv[index + 1] === "\n") index += 1;
    } else {
      cell += character;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
      if (!(row.length === 1 && row[0].trim().toLowerCase() === "# created by @edidev and @newx.250")) rows.push(row);
  }
  return rows;
}

export function parseStudentWorksheet(csv) {
  const rows = parseCsvRows(csv);
  const normalize = (value) => String(value ?? "").trim().toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const nameHeaders = new Set([
    "name", "names", "fullname", "fullnames", "studentname", "studentnames", "studentsname",
    "studentfullname", "studentfullnames", "learnername", "learnernames", "pupilname", "pupilnames",
    "nameofstudent", "nameofstudents", "nameoflearner", "nameoflearners", "nameofpupil", "nameofpupils",
  ]);
  const idHeaders = new Set([
    "studentid", "studentnumber", "studentno", "studentcode", "learnerid", "learnernumber",
    "pupilid", "pupilnumber", "admissionnumber", "admissionno", "admno", "rollnumber", "rollno",
    "registrationnumber", "registrationno", "regno", "serialnumber", "serialno", "indexnumber", "indexno", "id",
  ]);
  const firstNameHeaders = new Set(["firstname", "studentfirstname", "givenname", "forename"]);
  const lastNameHeaders = new Set(["lastname", "studentlastname", "surname", "familyname"]);
  let headerRowIndex = -1;
  let columns;
  for (let index = 0; index < Math.min(rows.length - 1, 20); index += 1) {
    const headers = rows[index].map(normalize);
    const nameIndex = headers.findIndex((value) => nameHeaders.has(value));
    const firstNameIndex = headers.findIndex((value) => firstNameHeaders.has(value));
    if (nameIndex >= 0 || firstNameIndex >= 0) {
      headerRowIndex = index;
      columns = {
        studentNumberIndex: headers.findIndex((value) => idHeaders.has(value)
          || /^(students?|learners?|pupils?).*(id|number|no|code)$/.test(value)),
        nameIndex,
        firstNameIndex,
        lastNameIndex: headers.findIndex((value) => lastNameHeaders.has(value)),
        useSeparatedNames: firstNameIndex >= 0
          && headers.some((value) => lastNameHeaders.has(value))
          && (nameIndex < 0 || ["name", "names"].includes(headers[nameIndex])),
      };
      break;
    }
  }
  if (!columns) throw new Error("Could not find the student name heading in this sheet.");
  return { rows, headerRowIndex, ...columns };
}

export function studentWorksheetRowsToCsv(rows) {
  return rowsToCsv(rows);
}

function worksheetScore(rows) {
  const normalize = (value) => String(value ?? "").trim().toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  let headerScore = 0;
  for (const row of rows.slice(0, 20)) {
    const headers = row.map(normalize);
    const hasId = headers.some((value) =>
      /^(students?|learners?|pupils?|admission|adm|roll|registration|reg|serial|index).*(id|no|num|number|code)$/.test(value)
      || /^(id|no|number|num)(id|no|number|num)?$/.test(value));
    const hasName = headers.some((value) => /name/.test(value) && !/username/.test(value)
      || /^(surname|lastname|firstname|forename|givenname)$/.test(value));
    headerScore = Math.max(headerScore, (hasId ? 2 : 0) + (hasName ? 2 : 0));
  }
  const contentScore = rows.slice(0, 20).reduce((total, row) =>
    total + row.filter((cell) => cell !== null && cell !== undefined && String(cell).trim()).length, 0);
  return headerScore * 10000 + Math.min(contentScore, 9999);
}

async function readWordTable(file) {
  const { default: mammoth } = await import("mammoth/mammoth.browser");
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const document = new DOMParser().parseFromString(html, "text/html");
  const table = document.querySelector("table");
  if (!table) {
    throw new Error("The Word document must contain a student table with column headers in its first row.");
  }
  const rows = [...table.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map((cell) => cell.textContent.trim()),
  );
  return rowsToCsv(rows);
}

export async function readStudentSheets(file) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "csv") return [{ name: file.name, csv: await file.text(), score: 0 }];
  if (extension === "xlsx") {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const worksheets = await readXlsxFile(file);
    const readableWorksheets = (worksheets || []).filter((worksheet) => Array.isArray(worksheet.data) && worksheet.data.length);
    if (!readableWorksheets.length) {
      throw new Error("The Excel workbook does not contain a readable worksheet.");
    }
    return readableWorksheets.map((worksheet) => ({
      name: worksheet.sheet,
      csv: rowsToCsv(worksheet.data),
      score: worksheetScore(worksheet.data),
    }));
  }
  if (extension === "docx") return [{ name: file.name, csv: await readWordTable(file), score: 0 }];
  throw new Error("Choose a CSV, Excel (.xlsx), or Word (.docx) student list.");
}

export async function readStudentFile(file, selectedSheet) {
  const worksheets = await readStudentSheets(file);
  const selected = selectedSheet
    ? worksheets.find((worksheet) => worksheet.name === selectedSheet)
    : [...worksheets].sort((left, right) => right.score - left.score)[0];
  if (!selected) throw new Error("Choose a worksheet from this workbook.");
  return selected.csv;
}
