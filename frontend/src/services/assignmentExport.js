import { splitAssignmentsIntoTables } from "./assignmentTables.js";
import { appendDownloadCredit, DOWNLOAD_CREDIT_TEXT } from "./downloadCredits.js";

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function sortAssignmentsByLocation(assignments) {
  return [...assignments]
    .sort((left, right) =>
      (left.areaName || "").localeCompare(right.areaName || "")
      || left.studentName.localeCompare(right.studentName),
    );
}

export function assignmentCsvRows(schedule) {
  return [
    ["Week starting", schedule.weekStart],
    [],
    ["Location", "Student ID", "Student name", "Class", "Gender", "Status", "Reason"],
    ...sortAssignmentsByLocation(schedule.assignments).map((assignment) => [
      assignment.areaName || "No eligible location",
      assignment.studentNumber,
      assignment.studentName,
      assignment.classStream || assignment.classLevel || "",
      assignment.gender || "",
      assignment.status,
      assignment.reason || "",
    ]),
  ];
}

export function assignmentsToCsv(schedule) {
  const rows = [...assignmentCsvRows(schedule), [DOWNLOAD_CREDIT_TEXT]];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function downloadAssignments(schedule) {
  const blob = new Blob([assignmentsToCsv(schedule)], { type: "text/csv;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `cleaning-assignments-${schedule.weekStart}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function assignmentsToWordHtml(schedule, studentsPerTable) {
  const sections = new Map();
  for (const assignment of sortAssignmentsByLocation(schedule.assignments)) {
    const areaName = assignment.areaName || "No eligible location";
    const sectionName = assignment.locationSection || areaName;
    if (!sections.has(sectionName)) sections.set(sectionName, new Map());
    const areas = sections.get(sectionName);
    if (!areas.has(areaName)) areas.set(areaName, []);
    areas.get(areaName).push(assignment);
  }
  const areaSections = [...sections.entries()].map(([sectionName, areas]) => {
    const singleAreaSection = areas.size === 1 && areas.keys().next().value === sectionName;
    const areaTables = [...areas.entries()].map(([areaName, assignments]) => {
      const tables = studentsPerTable === undefined
        ? [assignments]
        : splitAssignmentsIntoTables(assignments, studentsPerTable);
      return `${singleAreaSection ? "" : `<h3>${escapeHtml(areaName)}</h3>`}${tables.map((table, index) => `
        ${studentsPerTable === undefined ? "" : `<h4>Group ${index + 1}</h4>`}
        <table>
          <thead><tr><th>Student name</th><th>Student ID</th><th>Class</th><th>Gender</th></tr></thead>
          <tbody>${table.map((assignment) => `<tr>
            <td>${escapeHtml(assignment.studentName)}</td>
            <td>${escapeHtml(assignment.studentNumber)}</td>
            <td>${escapeHtml(assignment.classStream || assignment.classLevel || "Class not set")}</td>
            <td>${escapeHtml(assignment.gender || "Not specified")}</td>
          </tr>`).join("")}</tbody>
        </table>`).join("\n")}`;
    }).join("\n");
    return `<section class="assignment-location-section"><h2>${escapeHtml(sectionName)}</h2>${areaTables}</section>`;
  }).join("\n");
  return appendDownloadCredit(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Cleaning assignments</title>
<style>
body { font-family: Arial, sans-serif; color: #20304a; }
h1 { font-size: 22pt; margin-bottom: 4pt; }
p { color: #58677d; margin-top: 0; }
h2 { background: #eaf1fb; border: 1px solid #cbd8ea; font-size: 14pt; margin: 22pt 0 0; padding: 8pt; page-break-after: avoid; break-after: avoid; }
h3, h4 { page-break-after: avoid; break-after: avoid; }
h3 { font-size: 12pt; margin: 12pt 0 4pt; }
h4 { font-size: 11pt; margin: 10pt 0 4pt; }
.assignment-location-section { page-break-before: always; break-before: page; }
.assignment-location-section:first-of-type { page-break-before: auto; break-before: auto; }
table { border-collapse: collapse; margin-bottom: 18pt; width: 100%; }
th { background: #f1f4f8; text-align: left; }
th, td { border: 1px solid #cbd2dc; padding: 6pt; }
tr { page-break-inside: avoid; break-inside: avoid; }
</style></head><body>
<h1>Cleaning assignments</h1>
<p>Week starting ${escapeHtml(schedule.weekStart)}</p>
${areaSections || "<p>No students were assigned.</p>"}
</body></html>`);
}

export function downloadAssignmentsWord(schedule, studentsPerTable) {
  const blob = new Blob(["\uFEFF", assignmentsToWordHtml(schedule, studentsPerTable)], {
    type: "application/msword;charset=utf-8",
  });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `cleaning-assignments-${schedule.weekStart}.doc`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export function areaAssignmentsToWordHtml(area) {
  const students = area.students || [];
  const areaName = area.name || "Cleaning area";
  const rows = students.map((student) => `
    <tr>
      <td>${escapeHtml(`${area.chiefStudentId && student.id === area.chiefStudentId ? "(Chief) " : ""}${student.name}`)}</td>
      <td>${escapeHtml(student.studentNumber)}</td>
      <td>${escapeHtml(student.classStream || student.classLevel || "Class not set")}</td>
      <td>${escapeHtml(student.gender || "Not specified")}</td>
    </tr>`).join("");

  return appendDownloadCredit(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(areaName)} assignments</title>
<style>
body { font-family: Arial, sans-serif; color: #20304a; }
h1 { font-size: 22pt; margin-bottom: 18pt; }
table { border-collapse: collapse; width: 100%; }
th { background: #eaf1fb; text-align: left; }
th, td { border: 1px solid #cbd2dc; padding: 7pt; }
.empty { color: #58677d; }
</style></head><body>
<h1>${escapeHtml(areaName)}</h1>
${students.length ? `<table>
  <thead><tr><th>Student name</th><th>Student ID</th><th>Class</th><th>Gender</th></tr></thead>
  <tbody>${rows}</tbody>
</table>` : '<p class="empty">No students are assigned to this location.</p>'}
</body></html>`);
}

export function downloadAreaAssignmentsWord(area) {
  const blob = new Blob(["\uFEFF", areaAssignmentsToWordHtml(area)], {
    type: "application/msword;charset=utf-8",
  });
  const downloadUrl = URL.createObjectURL(blob);
  const safeName = String(area.name || "cleaning-area")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `${safeName || "cleaning-area"}-student-list.doc`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export function areasToWordHtml(areas, options = {}) {
  const heading = options.heading ?? "Student lists by cleaning area";
  const headingAlignment = ["left", "center", "right"].includes(options.headingAlignment)
    ? options.headingAlignment
    : "left";
  const footerText = String(options.footerText ?? "").trim();
  const headerImage = options.headerImage || "";
  const locations = new Map();
  [...areas]
    .sort((left, right) => String(left.name || "").localeCompare(String(right.name || "")))
    .forEach((area) => {
      const location = String(area.location || area.name || "Cleaning location");
      if (!locations.has(location)) locations.set(location, []);
      locations.get(location).push(area);
    });
  const areaSections = [...locations.entries()].map(([location, locationAreas]) => {
    const tables = locationAreas.map((area) => {
      const students = area.students || [];
      const rows = students.map((student) => `<tr>
        <td>${escapeHtml(`${area.chiefStudentId && student.id === area.chiefStudentId ? "(Chief) " : ""}${student.name}`)}</td><td>${escapeHtml(student.studentNumber)}</td>
        <td>${escapeHtml(student.classStream || student.classLevel || "Class not set")}</td>
        <td>${escapeHtml(student.gender || "Not specified")}</td>
      </tr>`).join("");
      return `<div class="area-table"><h3>${escapeHtml(area.name || "Cleaning area")}</h3><p>Students: ${students.length} / ${escapeHtml(area.capacity ?? "—")}</p>
        <table><thead><tr><th>Student name</th><th>Student ID</th><th>Class</th><th>Gender</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">No students assigned</td></tr>'}</tbody></table></div>`;
    }).join("\n");
    return `<section class="location-section"><h2>${escapeHtml(location)}</h2>${tables}</section>`;
  }).join("\n");
  const headingLines = escapeHtml(heading).replace(/\r\n?|\n/g, "<br>");
  const image = headerImage
    ? `<img class="document-header-image" src="${escapeHtml(headerImage)}" alt="Uploaded header image">`
    : "";
  const footer = footerText
    ? `<footer class="document-custom-footer">${escapeHtml(footerText).replace(/\r\n?|\n/g, "<br>")}</footer>`
    : "";
  return appendDownloadCredit(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>All area student lists</title>
    <style>body{font-family:Arial,sans-serif;color:#20304a}.document-header{text-align:${headingAlignment};margin-bottom:18pt}.document-header h1{font-size:22pt;white-space:normal}.document-header-image{display:block;width:auto;height:auto;max-width:120pt;max-height:36pt;margin:0 auto 8pt}.document-header.align-left .document-header-image{margin-left:0}.document-header.align-right .document-header-image{margin-right:0}.location-section{page-break-before:always;break-before:page}.location-section:first-of-type{page-break-before:auto;break-before:auto}h2{background:#eaf1fb;border:1px solid #cbd8ea;padding:8pt;margin:10pt 0 6pt}.area-table{page-break-inside:avoid;break-inside:avoid;margin-bottom:10pt}.area-table h3{font-size:12pt;margin:8pt 0 2pt}.area-table p{margin:2pt 0 5pt}table{border-collapse:collapse;width:100%;margin-bottom:8pt}tr{page-break-inside:avoid;break-inside:avoid}th{background:#f1f4f8;text-align:left}th,td{border:1px solid #cbd2dc;padding:5pt}p{color:#58677d}.document-custom-footer{margin-top:18pt;page-break-inside:avoid;text-align:center;white-space:normal}</style>
    </head><body><header class="document-header align-${headingAlignment}">${image}<h1>${headingLines}</h1></header>${areaSections || '<p>No areas available.</p>'}${footer}</body></html>`);
}

function loadPdfHeaderImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 480 / image.naturalWidth, 140 / image.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Could not prepare the header image for the PDF."));
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve({ data: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height });
    };
    image.onerror = () => reject(new Error("Could not load the selected header image."));
    image.src = dataUrl;
  });
}

export async function downloadAreasPdf(areas, options = {}) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 14;
  const heading = String(options.heading ?? "Student lists by cleaning area").trim();
  const headingAlignment = ["left", "center", "right"].includes(options.headingAlignment)
    ? options.headingAlignment
    : "left";
  const headerImage = options.headerImage ? await loadPdfHeaderImage(options.headerImage) : null;
  const imageWidth = headerImage ? Math.min(42, (headerImage.width / headerImage.height) * 14) : 0;
  const imageHeight = headerImage ? Math.min(14, (headerImage.height / headerImage.width) * 42) : 0;
  const headerTextY = headerImage ? 31 : 18;
  const tableTop = headerImage ? 48 : 37;
  const drawHeader = () => {
    if (headerImage) {
      const x = headingAlignment === "center" ? (pageWidth - imageWidth) / 2
        : headingAlignment === "right" ? pageWidth - margin - imageWidth : margin;
      pdf.addImage(headerImage.data, "PNG", x, 8, imageWidth, imageHeight);
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    const headingX = headingAlignment === "center" ? pageWidth / 2
      : headingAlignment === "right" ? pageWidth - margin : margin;
    pdf.text(heading || "Student lists by cleaning area", headingX, headerTextY, { align: headingAlignment });
  };

  const groupedAreas = new Map();
  [...areas]
    .sort((left, right) => String(left.name || "").localeCompare(String(right.name || "")))
    .forEach((area) => {
      const location = String(area.location || area.name || "Cleaning location");
      if (!groupedAreas.has(location)) groupedAreas.set(location, []);
      groupedAreas.get(location).push(area);
    });
  const decoratedPages = new Set();
  const locationHeadingY = tableTop;
  let currentLocation = "";
  const ensurePageDecorations = () => {
    const pageNumber = pdf.internal.getCurrentPageInfo().pageNumber;
    if (decoratedPages.has(pageNumber)) return;
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageWidth, pdf.internal.pageSize.getHeight(), "F");
    drawHeader();
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text(currentLocation, margin, locationHeadingY);
    decoratedPages.add(pageNumber);
  };

  if (!groupedAreas.size) {
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageWidth, pdf.internal.pageSize.getHeight(), "F");
    drawHeader();
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text("No areas available.", margin, tableTop);
  }
  let locationIndex = 0;
  groupedAreas.forEach((locationAreas, location) => {
    currentLocation = location;
    if (locationIndex > 0) pdf.addPage();
    ensurePageDecorations();
    let currentY = locationHeadingY + 7;

    locationAreas.forEach((area) => {
      const students = area.students || [];
      const rows = students.length || 1;
      const estimatedHeight = 16 + rows * 7;
      if (currentY + estimatedHeight > pdf.internal.pageSize.getHeight() - margin) {
        pdf.addPage();
        ensurePageDecorations();
        currentY = locationHeadingY + 7;
      }

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.text(String(area.name || "Cleaning area"), margin, currentY + 4);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(`Students: ${students.length} / ${area.capacity ?? "—"}`, margin, currentY + 9);
      autoTable(pdf, {
        startY: currentY + 12,
        margin: { top: locationHeadingY + 12, right: margin, bottom: 14, left: margin },
        pageBreak: "avoid",
        head: [["Student name", "Student ID", "Class", "Gender"]],
        body: students.length
          ? students.map((student) => [
            `${area.chiefStudentId && student.id === area.chiefStudentId ? "(Chief) " : ""}${student.name || ""}`,
            student.studentNumber || "",
            student.classStream || student.classLevel || "Class not set",
            student.gender || "Not specified",
          ])
          : [["No students assigned", "", "", ""]],
        styles: { font: "helvetica", fontSize: 8, cellPadding: 2.2, overflow: "linebreak" },
        headStyles: { fillColor: [234, 241, 251], textColor: [32, 48, 74] },
        willDrawPage: ensurePageDecorations,
      });
      currentY = pdf.lastAutoTable.finalY + 7;
    });
    locationIndex += 1;
  });
  const pageHeight = pdf.internal.pageSize.getHeight();
  for (let pageNumber = 1; pageNumber <= pdf.getNumberOfPages(); pageNumber += 1) {
    pdf.setPage(pageNumber);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(37, 99, 235);
    pdf.text(DOWNLOAD_CREDIT_TEXT, pageWidth / 2, pageHeight - 7, { align: "center" });
  }
  pdf.save("all-area-student-lists.pdf");
}

export function downloadAreasWord(areas, options = {}) {
  const html = areasToWordHtml(areas, options);
  const headerImage = options.headerImage || "";
  let blob;
  let fileName = "all-area-student-lists.doc";
  if (headerImage) {
    const imageMatch = headerImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (!imageMatch) throw new Error("The selected header image could not be added to the Word document.");
    const boundary = `----=_AreaLists_${Date.now().toString(16)}`;
    const htmlWithContentId = html.replace(imageMatch[0], "cid:area-header-image");
    const htmlBytes = new TextEncoder().encode(htmlWithContentId);
    let htmlBinary = "";
    for (let offset = 0; offset < htmlBytes.length; offset += 0x8000) {
      htmlBinary += String.fromCharCode(...htmlBytes.subarray(offset, offset + 0x8000));
    }
    const htmlBase64 = btoa(htmlBinary).match(/.{1,76}/g).join("\r\n");
    const imageBase64 = imageMatch[2].match(/.{1,76}/g).join("\r\n");
    const mhtml = [
      "MIME-Version: 1.0",
      `Content-Type: multipart/related; type=\"text/html\"; boundary=\"${boundary}\"`,
      "",
      `--${boundary}`,
      "Content-Type: text/html; charset=\"utf-8\"",
      "Content-Transfer-Encoding: base64",
      "Content-Location: file:///area-student-lists.html",
      "",
      htmlBase64,
      `--${boundary}`,
      `Content-Type: ${imageMatch[1]}`,
      "Content-Transfer-Encoding: base64",
      "Content-Location: area-header-image",
      "Content-ID: <area-header-image>",
      "",
      imageBase64,
      `--${boundary}--`,
      "",
    ].join("\r\n");
    blob = new Blob([mhtml], { type: "multipart/related;charset=utf-8" });
    fileName = "all-area-student-lists.mht";
  } else {
    blob = new Blob(["\uFEFF", html], { type: "application/msword;charset=utf-8" });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function studentGroupsToWordHtml(groups) {
  const renderGroup = (group) => {
    const students = group.students || [];
    const rows = students.map((student) => `<tr>
      <td>${escapeHtml(`${group.chiefStudentId && student.id === group.chiefStudentId ? "(Chief) " : ""}${student.name}`)}</td>
      <td>${escapeHtml(student.studentNumber)}</td>
      <td>${escapeHtml(student.classStream || student.classLevel || "Class not set")}</td>
      <td>${escapeHtml(student.gender || "Not specified")}</td>
    </tr>`).join("");
    return `<article class="table-card"><h2>${escapeHtml(group.name || "Student group")}</h2>
      <p>Students: ${students.length}</p>
      <table><thead><tr><th>Student name</th><th>Student ID</th><th>Class</th><th>Gender</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">No students in this group</td></tr>'}</tbody></table></article>`;
  };
  const pages = [];
  for (let start = 0; start < groups.length; start += 6) {
    pages.push(groups.slice(start, start + 6).map(renderGroup).join("\n"));
  }
  const sections = pages.map((page, index) => `<section class="table-page${index === 0 ? " first-page" : ""}">${page}</section>`).join("\n");
  return appendDownloadCredit(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Student tables</title>
    <style>body{font-family:Arial,sans-serif;color:#20304a}h1{font-size:17pt;margin:0 0 7pt}.table-page+.table-page{page-break-before:always;break-before:page}.table-card{page-break-inside:avoid;break-inside:avoid;margin:0 0 5pt}.table-card h2{background:#eaf1fb;border:1px solid #cbd8ea;font-size:10pt;margin:0;padding:3pt 5pt}.table-card p{color:#58677d;font-size:8pt;margin:2pt 0}table{border-collapse:collapse;width:100%;margin-bottom:4pt;font-size:8pt}th{background:#f1f4f8;text-align:left}th,td{border:1px solid #cbd2dc;padding:2pt 4pt}tr{page-break-inside:avoid;break-inside:avoid}</style>
    </head><body><h1>Student tables</h1>${sections || "<p>No student tables available.</p>"}</body></html>`);
}

export function downloadStudentGroupsWord(groups) {
  const blob = new Blob(["\uFEFF", studentGroupsToWordHtml(groups)], {
    type: "application/msword;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const baseName = groups.length === 1 ? groups[0].name : "student-tables";
  const safeName = String(baseName || "student-group")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName || "student-tables"}.doc`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
