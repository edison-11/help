export const DOWNLOAD_CREDIT_TEXT = "CREATED BY @EDIDEV AND @NEWX.250";
export const DOWNLOAD_CREDIT_COMMENT = `# ${DOWNLOAD_CREDIT_TEXT}`;

export function appendDownloadCredit(html) {
  const closingBodyIndex = html.lastIndexOf("</body>");
  if (closingBodyIndex === -1) {
    throw new Error("Cannot add download credits because the document body is missing.");
  }
  const credit = `<footer contenteditable="false" style="border-top:1px solid #d5dfeb;color:#2563eb;font-size:9pt;margin-top:24pt;padding-top:8pt;text-align:center;page-break-inside:avoid;user-select:none;-webkit-user-select:none">${DOWNLOAD_CREDIT_TEXT}</footer>`;
  return `${html.slice(0, closingBodyIndex)}${credit}${html.slice(closingBodyIndex)}`;
}
