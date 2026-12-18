import { DOWNLOAD_CREDIT_TEXT } from "./downloadCredits.js";

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function studentsToCsv(students) {
  const rows = [
    ["Student name", "Student ID", "Class", "Gender", "Cleaning area", "Status", "Cleaning assignment blocked"],
    ...students.map((student) => [
      student.name,
      student.studentNumber,
      student.classStream || student.classLevel || "",
      student.gender || "Not specified",
      student.areaName || "",
      student.status || "Active",
      student.cleaningBlocked ? "Yes" : "No",
    ]),
    [DOWNLOAD_CREDIT_TEXT],
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function downloadStudentRoster(students) {
  const blob = new Blob([studentsToCsv(students)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "student-list.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
