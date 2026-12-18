import { appendDownloadCredit } from "./downloadCredits.js";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function studentFormRecordsToWordHtml(student, records, formsById) {
  const recordSections = records.map((response) => {
    const form = formsById.get(response.formId);
    if (!form) return "";
    const recordedAt = new Date(response.submittedAt).toLocaleString();
    const answers = (form.fields || []).map((field) => {
      const answer = response.answers?.[field.id];
      const value = answer === undefined || answer === null || answer === ""
        ? "—"
        : typeof answer === "object" ? JSON.stringify(answer) : String(answer);
      return `<div class="answer-field"><div class="question">${escapeHtml(field.label)}</div><div class="answer">${escapeHtml(value)}</div></div>`;
    }).join("");
    return `<section class="record">
      <h2>${escapeHtml(form.name)}</h2>
      <p class="recorded">Recorded ${escapeHtml(recordedAt)}</p>
      <div class="answers">${answers || '<p class="empty">This form has no questions.</p>'}</div>
    </section>`;
  }).join("\n");

  return appendDownloadCredit(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Form records for ${escapeHtml(student.name)}</title>
    <style>
      body { color: #20304a; font-family: Arial, sans-serif; }
      h1 { color: #183755; font-size: 22pt; margin: 5pt 0 18pt; }
      .eyebrow { color: #718198; font-size: 9pt; font-weight: bold; letter-spacing: 1.5pt; }
      .record { border: 1px solid #d5dfeb; border-radius: 8px; margin: 0 0 16pt; padding: 12pt; page-break-inside: avoid; }
      .record h2 { color: #263e59; font-size: 14pt; margin: 0 0 8pt; }
      .recorded { color: #718198; font-size: 9pt; margin: 0 0 12pt; }
      .answer-field { border-top: 1px solid #d9e1eb; padding: 8pt 0; page-break-inside: avoid; }
      .question { color: #5b7592; font-size: 9pt; margin-bottom: 4pt; }
      .answer { color: #304b68; font-size: 10pt; white-space: pre-wrap; overflow-wrap: break-word; }
      .empty { color: #718198; font-size: 10pt; }
    </style></head><body>
    <div class="eyebrow">STUDENT FORM RECORDS</div>
    <h1>${escapeHtml(student.name)}</h1>
    ${student.studentNumber ? `<p>Student ID: ${escapeHtml(student.studentNumber)}</p>` : ""}
    ${recordSections || '<p class="empty">No saved form data for this student.</p>'}
    </body></html>`);
}

export function downloadStudentFormRecords(student, records, formsById) {
  const blob = new Blob(["\uFEFF", studentFormRecordsToWordHtml(student, records, formsById)], {
    type: "application/msword;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeName = String(student.name || "student")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  link.href = url;
  link.download = `${safeName || "student"}-form-data.doc`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadAllStudentFormRecords(students, responses, forms) {
  const studentsByName = new Map(students.map((student) => [student.name, student]));
  const formsById = new Map(forms.map((form) => [form.id, form]));
  const grouped = new Map();
  responses.forEach((response) => {
    if (!formsById.has(response.formId)) return;
    if (!grouped.has(response.studentName)) grouped.set(response.studentName, []);
    grouped.get(response.studentName).push(response);
  });
  const sections = [...grouped.entries()].map(([studentName, records]) => {
    const student = studentsByName.get(studentName) || { name: studentName };
    const recordHtml = records.map((response) => {
      const form = formsById.get(response.formId);
      const answerHtml = (form.fields || []).map((field) => {
        const answer = response.answers?.[field.id];
        const value = answer === undefined || answer === null || answer === ""
          ? "—"
          : typeof answer === "object" ? JSON.stringify(answer) : String(answer);
        return `<div class="answer-field"><div class="question">${escapeHtml(field.label)}</div><div class="answer">${escapeHtml(value)}</div></div>`;
      }).join("");
      return `<section class="record"><h2>${escapeHtml(form.name)}</h2><p class="recorded">Recorded ${escapeHtml(new Date(response.submittedAt).toLocaleString())}</p>${answerHtml}</section>`;
    }).join("");
    return `<section class="student"><h1>${escapeHtml(student.name)}</h1>${student.studentNumber ? `<p>Student ID: ${escapeHtml(student.studentNumber)}</p>` : ""}${recordHtml}</section>`;
  }).join("");
  const html = appendDownloadCredit(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>All student form records</title><style>
    body{color:#20304a;font-family:Arial,sans-serif}.student{page-break-before:always;break-before:page}.student:first-of-type{page-break-before:auto;break-before:auto}
    h1{color:#183755;font-size:20pt}.record{border:1px solid #d5dfeb;margin:0 0 16pt;padding:12pt;page-break-inside:avoid}.record h2{color:#263e59;font-size:14pt;margin:0 0 8pt}
    .recorded,.question{color:#5b7592;font-size:9pt}.recorded{margin:0 0 12pt}.answer-field{border-top:1px solid #d9e1eb;padding:8pt 0;page-break-inside:avoid}.question{margin-bottom:4pt}.answer{color:#304b68;font-size:10pt;white-space:pre-wrap;overflow-wrap:break-word}
  </style></head><body><h1>Student form records</h1>${sections || "<p>No student form records are available.</p>"}</body></html>`);
  const blob = new Blob(["\uFEFF", html], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "all-student-form-records.doc";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
