import { DOWNLOAD_CREDIT_COMMENT } from "./downloadCredits.js";

const apiBaseUrl = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export async function api(route, options = {}) {
  let response;
  try {
    response = await fetch(`${apiBaseUrl}/api${route}`, {
      ...options,
      credentials: "include",
      headers: { "content-type": "application/json", ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error("The server is unavailable. Check that MySQL is running; the app will retry automatically.");
  }
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "The server is unavailable. Check that MySQL is running; the app will retry automatically.");
  }
  return response.status === 204 ? null : response.json();
}

export async function downloadReport(classLevel, gender) {
  const query = new URLSearchParams({ classLevel, gender });
  const response = await fetch(`${apiBaseUrl}/api/reports?${query}`);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "Could not generate the report.");
  }
  const downloadUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1]
    || "student-area-report.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export async function downloadAreaAssignments(areaId) {
  const route = areaId
    ? `/api/reports/areas/${encodeURIComponent(areaId)}`
    : "/api/reports/areas";
  const response = await fetch(`${apiBaseUrl}${route}`);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "Could not download the area assignment list.");
  }
  const downloadUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1]
    || "area-assignment-list.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export function downloadStudentTemplate() {
  const template = new Blob([`studentNumber,name,classLevel,classStream,gender\r\n${DOWNLOAD_CREDIT_COMMENT}\r\n`], { type: "text/csv;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(template);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = "student-list-template.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}
