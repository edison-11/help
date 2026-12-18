import { useState } from "react";
import Icon from "../components/Icon";
import StudentTable from "../components/StudentTable";
import { classStreams } from "../data/classStreams";
import { downloadStudentTemplate } from "../services/api";
import { parseStudentWorksheet, studentWorksheetRowsToCsv } from "../services/studentFile";

export default function Students(props) {
  const [showUpload, setShowUpload] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualStudentNumber, setManualStudentNumber] = useState("");
  const [manualClassStream, setManualClassStream] = useState(classStreams[0]);
  const [manualGender, setManualGender] = useState("Not specified");
  const [editingWorksheet, setEditingWorksheet] = useState(null);
  const [editError, setEditError] = useState("");
  const { uploadProps, onCreateStudent, onEditWorksheet, ...studentTableProps } = props;
  const {
    importStream,
    onMapWorksheetToClass,
    importGender,
    setImportGender,
    studentFile,
    studentSheets,
    selectedSheetNames,
    studentClassBySheet,
    onSetSelectedWorksheets,
    onToggleWorksheet,
    readingStudentFile,
    fileInputResetKey,
    onStudentFileChange,
    importStudentList,
    importSummary,
    busy,
  } = uploadProps;
  const isExcelFile = studentFile?.name.split(".").pop()?.toLowerCase() === "xlsx";
  const selectedSheetSet = new Set(selectedSheetNames);
  const selectedWorksheets = studentSheets.filter((worksheet) => selectedSheetSet.has(worksheet.name));
  const selectedSheetIsUnmapped = selectedWorksheets.some((worksheet) => !studentClassBySheet[worksheet.name]);
  const editingRows = editingWorksheet
    ? editingWorksheet.rows.map((row, rowIndex) => ({
      row,
      rowIndex,
      rowNumber: rowIndex + 1,
      studentNumber: editingWorksheet.studentNumberIndex >= 0 ? row[editingWorksheet.studentNumberIndex] || "" : "",
      name: editingWorksheet.useSeparatedNames
        ? [row[editingWorksheet.firstNameIndex], row[editingWorksheet.lastNameIndex]].filter(Boolean).join(" ")
        : editingWorksheet.nameIndex >= 0
          ? row[editingWorksheet.nameIndex] || ""
          : [row[editingWorksheet.firstNameIndex], editingWorksheet.lastNameIndex >= 0 ? row[editingWorksheet.lastNameIndex] : ""].filter(Boolean).join(" "),
    })).filter(({ rowIndex, name, studentNumber }) => rowIndex > editingWorksheet.headerRowIndex && (name.trim() || studentNumber.trim()))
    : [];

  function openWorksheetEditor(worksheet) {
    try {
      setEditError("");
      setEditingWorksheet({ name: worksheet.name, ...parseStudentWorksheet(worksheet.csv) });
    } catch (problem) {
      setEditError(problem.message);
    }
  }

  function editWorksheetCell(rowIndex, field, value) {
    setEditingWorksheet((current) => {
      const rows = current.rows.map((row) => [...row]);
      const row = rows[rowIndex];
      if (field === "studentNumber" && current.studentNumberIndex >= 0) {
        row[current.studentNumberIndex] = value;
      } else if (field === "name") {
        if (current.useSeparatedNames) {
          const [firstName = "", ...lastName] = value.trim().split(/\s+/);
          row[current.firstNameIndex] = firstName;
          row[current.lastNameIndex] = lastName.join(" ");
        } else if (current.nameIndex >= 0) {
          row[current.nameIndex] = value;
        } else if (current.firstNameIndex >= 0) {
          row[current.firstNameIndex] = value;
        }
      }
      return { ...current, rows };
    });
  }

  async function submitManualStudent(event) {
    event.preventDefault();
    const saved = await onCreateStudent({
      name: manualName,
      studentNumber: manualStudentNumber,
      classLevel: manualClassStream.slice(0, 2),
      classStream: manualClassStream,
      gender: manualGender,
    });
    if (!saved) return;
    setManualName("");
    setManualStudentNumber("");
    setManualGender("Not specified");
    setShowManualEntry(false);
  }

  function saveWorksheetEdits() {
    onEditWorksheet(editingWorksheet.name, studentWorksheetRowsToCsv(editingWorksheet.rows));
    setEditingWorksheet(null);
  }

  return (
    <div className="students-page">
      <div className="students-upload-toggle-row">
        <button
          aria-expanded={showUpload}
          className="button-secondary students-upload-toggle"
          onClick={() => setShowUpload((value) => !value)}
          type="button"
        >
          <Icon name={showUpload ? "close" : "upload"} size={15} />
          {showUpload ? "Close upload form" : "Upload list"}
        </button>
        <button
          aria-expanded={showManualEntry}
          className="button-secondary students-upload-toggle"
          onClick={() => setShowManualEntry((value) => !value)}
          type="button"
        >
          <Icon name={showManualEntry ? "close" : "plus"} size={15} />
          {showManualEntry ? "Close manual form" : "Record student manually"}
        </button>
      </div>
      {showManualEntry && <section className="panel manual-student-entry">
        <div className="section-kicker">MANUAL STUDENT RECORD</div>
        <h2>Record a student</h2>
        <p>Enter one student directly. Leave the ID blank to generate the next available number.</p>
        <form className="manual-student-form" onSubmit={submitManualStudent}>
          <label className="assignment-field"><span>Student name</span><input className="tool-select" value={manualName} onChange={(event) => setManualName(event.target.value)} maxLength="100" required /></label>
          <label className="assignment-field"><span>Student ID (optional)</span><input className="tool-select" value={manualStudentNumber} onChange={(event) => setManualStudentNumber(event.target.value)} maxLength="40" placeholder="Auto-generated if blank" /></label>
          <label className="assignment-field"><span>Class</span><select className="tool-select" value={manualClassStream} onChange={(event) => setManualClassStream(event.target.value)}>{classStreams.map((stream) => <option key={stream} value={stream}>{stream}</option>)}</select></label>
          <label className="assignment-field"><span>Gender</span><select className="tool-select" value={manualGender} onChange={(event) => setManualGender(event.target.value)}><option value="Not specified">Not specified</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option></select></label>
          <div className="tool-actions"><button className="button-primary" disabled={busy} type="submit"><Icon name="plus" size={15} /> Save student</button></div>
        </form>
      </section>}
      {showUpload && <div className="students-upload-panel">
        <div className="section-kicker">ADD STUDENTS TO A CLASS</div>
        <h2>Upload a class list</h2>
        <p>Import a roster directly from the student workspace.</p>
        <article className="panel tool-panel">
          <div className="tool-title"><span className="tool-icon import-icon"><Icon name="upload" size={18} /></span><div><div className="section-kicker">CLASS ROSTERS</div><h2>Upload students</h2></div></div>
          <p className="settings-description">Upload CSV, Excel (.xlsx), or a Word (.docx) table. Student Name is required; blank or duplicate IDs are generated automatically. Excel worksheets are mapped to classes by their sheet names; review each mapping before upload. Uploaded students stay unassigned until you run Automatic Assignment.</p>
          <form className="import-form" onSubmit={importStudentList}>
            {studentFile?.name.split(".").pop()?.toLowerCase() !== "xlsx" && <>
              <label className="setting-label" htmlFor="import-stream">Class for this list</label>
              <select className="tool-select" id="import-stream" value={importStream} onChange={(event) => onMapWorksheetToClass("", event.target.value)} required>
                <option value="">Choose a class</option>
                {classStreams.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
              </select>
            </>}
            <label className="setting-label" htmlFor="import-gender">Gender for this list</label>
            <select className="tool-select" id="import-gender" value={importGender} onChange={(event) => setImportGender(event.target.value)}><option value="Not specified">Not specified</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option></select>
            <label className="setting-label file-label" htmlFor="students-file">Student list</label>
            <input key={fileInputResetKey} className="file-input" id="students-file" type="file" accept=".csv,.xlsx,.docx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onStudentFileChange} />
            {isExcelFile && studentSheets.length > 0 && <>
              <div className="worksheet-select-toolbar">
                <span>{selectedWorksheets.length} of {studentSheets.length} sheets selected</span>
                <div>
                  <button className="text-button" disabled={busy || selectedWorksheets.length === studentSheets.length} onClick={() => onSetSelectedWorksheets(studentSheets.map((worksheet) => worksheet.name))} type="button">Select all</button>
                  <button className="text-button" disabled={busy || !selectedWorksheets.length} onClick={() => onSetSelectedWorksheets([])} type="button">Clear</button>
                </div>
              </div>
              <div className="worksheet-mapping-list" aria-label="Worksheet class mappings">
                {studentSheets.map((worksheet) => <div className="worksheet-mapping-row" key={worksheet.name}>
                  <label className="worksheet-mapping-choice">
                    <input aria-label={`Select worksheet ${worksheet.name} for upload`} checked={selectedSheetSet.has(worksheet.name)} disabled={busy || readingStudentFile} onChange={(event) => onToggleWorksheet(worksheet.name, event.target.checked)} type="checkbox" />
                    <span><strong>{worksheet.name}</strong><small>{worksheet.csv.split(/\r\n|\r|\n/).filter(Boolean).length - 1} student rows</small></span>
                  </label>
                  <div className="worksheet-mapping-class">
                    <select aria-label={`Class for worksheet ${worksheet.name}`} className="tool-select" value={studentClassBySheet[worksheet.name] || ""} onChange={(event) => onMapWorksheetToClass(worksheet.name, event.target.value)} disabled={readingStudentFile || busy}>
                      <option value="">Choose class</option>
                      {classStreams.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
                    </select>
                    <button className="text-button worksheet-edit-button" disabled={busy} onClick={() => openWorksheetEditor(worksheet)} type="button">Edit list</button>
                  </div>
                </div>)}
              </div>
              <small className="worksheet-help">Upload one sheet or a selected group. Unselected sheets stay here for a later upload. Sheet names that do not clearly match a class need a class selected above.</small>
            </>}
            {readingStudentFile && <small className="worksheet-help">Reading workbook worksheets…</small>}
            <div className="tool-actions"><button className="button-primary" type="submit" disabled={busy || readingStudentFile || !studentFile || !studentSheets.length || (isExcelFile && (!selectedWorksheets.length || selectedSheetIsUnmapped)) || (!isExcelFile && !importStream)}><Icon name="upload" size={15} /> {isExcelFile ? `Upload selected sheets (${selectedWorksheets.length})` : "Upload list"}</button><button className="text-button" type="button" onClick={downloadStudentTemplate}>Download CSV template</button>{!isExcelFile && studentSheets[0] && <button className="text-button" type="button" onClick={() => openWorksheetEditor(studentSheets[0])}>Edit list</button>}</div>
          </form>
          {editError && <small className="worksheet-help edit-list-error">{editError}</small>}
          {importSummary?.worksheets?.length > 0 && <ul className="worksheet-import-summary">{importSummary.worksheets.map((worksheet) => <li key={worksheet.sheetName}><strong>{worksheet.sheetName}</strong> → {worksheet.classStream}: {worksheet.imported} imported, {worksheet.skipped.length} skipped</li>)}</ul>}
          {importSummary?.skipped?.length > 0 && <details className="skipped-details"><summary>Review skipped rows ({importSummary.skipped.length})</summary><ul>{importSummary.skipped.slice(0, 8).map((item) => <li key={`${item.sheetName || "list"}-${item.row}-${item.studentNumber}`}>{item.sheetName ? `${item.sheetName} · ` : ""}Row {item.row}{item.studentNumber ? ` · ${item.studentNumber}` : ""}: {item.reason}</li>)}</ul>{importSummary.skipped.length > 8 && <small>Showing the first 8 skipped rows.</small>}</details>}
        </article>
      </div>}
      {editingWorksheet && <div className="modal-backdrop" role="presentation">
        <section className="panel worksheet-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="worksheet-editor-title">
          <div className="section-kicker">EDIT UPLOADED LIST</div>
          <h2 id="worksheet-editor-title">{editingWorksheet.name}</h2>
          <p>Edit student names or IDs before upload. Blank or repeated IDs are generated automatically.</p>
          <div className="table-scroll worksheet-editor-table"><table>
            <thead><tr><th>ROW</th><th>STUDENT ID</th><th>STUDENT NAME</th></tr></thead>
            <tbody>{editingRows.map((item) => <tr key={item.rowIndex}>
              <td>{item.rowNumber}</td>
              <td>{editingWorksheet.studentNumberIndex >= 0
                ? <input aria-label={`Student ID on row ${item.rowNumber}`} className="worksheet-editor-input" maxLength="40" value={item.studentNumber} onChange={(event) => editWorksheetCell(item.rowIndex, "studentNumber", event.target.value)} />
                : <span className="worksheet-auto-id">Generated on upload</span>}</td>
              <td><input aria-label={`Student name on row ${item.rowNumber}`} className="worksheet-editor-input" maxLength="100" value={item.name} onChange={(event) => editWorksheetCell(item.rowIndex, "name", event.target.value)} /></td>
            </tr>)}</tbody>
          </table></div>
          {!editingRows.length && <p className="worksheet-help">No student rows were found under this sheet's headings.</p>}
          <div className="tool-actions"><button className="button-primary" disabled={busy || !editingRows.length} onClick={saveWorksheetEdits} type="button">Save list changes</button><button className="text-button" disabled={busy} onClick={() => setEditingWorksheet(null)} type="button">Cancel</button></div>
        </section>
      </div>}
      <StudentTable {...studentTableProps} />
    </div>
  );
}
