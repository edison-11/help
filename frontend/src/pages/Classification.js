import { useRef, useState } from "react";
import Icon from "../components/Icon";
import { downloadStudentTemplate } from "../services/api";
import { classStreams } from "../data/classStreams";

export default function Classification({
  showUpload = false,
  showSettings = true,
  importClass,
  setImportClass,
  importStream,
  setImportStream,
  importGender,
  setImportGender,
  studentFile,
  setStudentFile,
  importStudentList,
  importSummary,
  busy,
  defaultCapacity,
  setDefaultCapacity,
  autoCreate,
  setAutoCreate,
  saveSettings,
  students = [],
  areas = [],
  assignStudents,
}) {
  const fileInput = useRef(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const activeStudents = students.filter((student) => student.status !== "Inactive");
  const unassignedCount = activeStudents.filter((student) => !student.areaId).length;
  const query = studentSearch.trim().toLowerCase();
  const visibleStudents = activeStudents.filter((student) =>
    `${student.name} ${student.studentNumber} ${student.areaName || ""} ${student.classStream || student.classLevel || ""} ${student.cleaningBlocked ? "blocked from cleaning" : ""}`
      .toLowerCase()
      .includes(query),
  );
  const unassignedStudentIds = activeStudents
    .filter((student) => !student.areaId)
    .map((student) => student.id);
  const allUnassignedSelected = unassignedStudentIds.length > 0
    && unassignedStudentIds.every((id) => selectedStudentIds.includes(id));
  const availableAreas = areas.filter((area) => area.status !== "Inactive");

  async function submitAssignments(event) {
    event.preventDefault();
    if (!selectedStudentIds.length || !selectedAreaId || !assignStudents) return;
    const succeeded = await assignStudents(selectedStudentIds, selectedAreaId);
    if (succeeded) setSelectedStudentIds([]);
  }

  return (
    <div className="classification-stack">
      {showUpload && <article className="panel tool-panel" id="classification">
        <div className="tool-title"><span className="tool-icon import-icon"><Icon name="upload" size={18} /></span><div><div className="section-kicker">CLASS ROSTERS</div><h2>Upload students</h2></div></div>
        <p className="settings-description">Upload CSV, Excel (.xlsx), or a Word (.docx) table. Student ID and Name columns are required; class, stream, and gender columns are optional.</p>
        <form className="import-form" onSubmit={(event) => importStudentList(event, fileInput.current)}>
          <label className="setting-label" htmlFor="import-stream">Class for this list</label>
          <select className="tool-select" id="import-stream" value={importStream} onChange={(event) => { setImportStream(event.target.value); setImportClass(event.target.value.slice(0, 2)); }} required>
            {classStreams.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
          </select>
          <label className="setting-label" htmlFor="import-gender">Gender for this list</label>
          <select className="tool-select" id="import-gender" value={importGender} onChange={(event) => setImportGender(event.target.value)}><option value="Not specified">Not specified</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option></select>
          <label className="setting-label file-label" htmlFor="students-file">Student list</label>
          <input ref={fileInput} className="file-input" id="students-file" type="file" accept=".csv,.xlsx,.docx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => setStudentFile(event.target.files?.[0] || null)} />
          <div className="tool-actions"><button className="button-primary" type="submit" disabled={busy || !studentFile}><Icon name="upload" size={15} /> Upload list</button><button className="text-button" type="button" onClick={downloadStudentTemplate}>Download CSV template</button></div>
        </form>
        {importSummary?.skipped?.length > 0 && <details className="skipped-details"><summary>Review skipped rows ({importSummary.skipped.length})</summary><ul>{importSummary.skipped.slice(0, 8).map((item) => <li key={`${item.row}-${item.studentNumber}`}>Row {item.row}{item.studentNumber ? ` · ${item.studentNumber}` : ""}: {item.reason}</li>)}</ul>{importSummary.skipped.length > 8 && <small>Showing the first 8 skipped rows.</small>}</details>}
      </article>}

      {showSettings && <article className="panel settings-panel" id="classification"><div className="section-kicker">PREFERENCES</div><h2>Assignment settings</h2><p className="settings-description">Choose how new areas are set up and what happens when an area fills up.</p>
        <form onSubmit={saveSettings}><label className="setting-label" htmlFor="default-capacity">Default area capacity</label><div className="capacity-setting"><input id="default-capacity" type="number" min="1" max="10000" value={defaultCapacity} onChange={(event) => setDefaultCapacity(event.target.value)} required /><span>students per new area</span></div>
          <label className="toggle-setting"><span><strong>Create areas automatically</strong><small>Open a new area when all others are full.</small></span><input type="checkbox" checked={autoCreate} onChange={(event) => setAutoCreate(event.target.checked)} /><span className="toggle" /></label>
          <button className="button-settings" disabled={busy}>Save preferences</button>
        </form>
      </article>}

      {showSettings && <article className="panel classification-assignment">
        <div className="section-kicker">STUDENT PLACEMENT</div>
        <h2>Assign students to a cleaning location</h2>
        <p className="settings-description">Select students and a location. Their current location, capacity, and eligibility rules are checked before assignments are saved.</p>
        <div className="classification-assignment-count" role="status">
          <strong>{unassignedCount}</strong>
          <span>{unassignedCount === 1 ? "student has" : "students have"} no cleaning location</span>
        </div>
        <form onSubmit={submitAssignments}>
          <label className="setting-label" htmlFor="classification-location">Cleaning location</label>
          <select
            className="tool-select"
            id="classification-location"
            onChange={(event) => setSelectedAreaId(event.target.value)}
            value={selectedAreaId}
          >
            <option value="">Choose a cleaning location</option>
            {availableAreas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name} ({area.studentCount || 0}/{area.capacity})
              </option>
            ))}
          </select>
          <label className="setting-label" htmlFor="classification-student-search">Find students</label>
          <input
            className="classification-student-search"
            id="classification-student-search"
            onChange={(event) => setStudentSearch(event.target.value)}
            placeholder="Search by name, ID, or class"
            value={studentSearch}
          />
          <div className="classification-student-actions">
            <span>{selectedStudentIds.length} selected</span>
            <button
              className="text-button"
              onClick={() => setSelectedStudentIds(
                !unassignedStudentIds.length || allUnassignedSelected ? [] : unassignedStudentIds,
              )}
              type="button"
            >
              {!unassignedStudentIds.length || allUnassignedSelected
                ? "Clear selection"
                : "Select students without a location"}
            </button>
          </div>
          <div className="classification-student-list">
            {visibleStudents.map((student) => (
              <label className="classification-student-option" key={student.id}>
                <input
                  checked={selectedStudentIds.includes(student.id)}
                  disabled={busy}
                  onChange={(event) => setSelectedStudentIds((current) =>
                    event.target.checked
                      ? [...current, student.id]
                      : current.filter((id) => id !== student.id))}
                  type="checkbox"
                />
                <span><strong>{student.name}</strong><small>{student.studentNumber} · {student.classStream || student.classLevel || "Class not set"} · {student.areaName || "No location"}{student.cleaningBlocked ? " · Blocked from cleaning" : ""}</small></span>
              </label>
            ))}
            {!visibleStudents.length && <p className="empty-table">No students match your search.</p>}
          </div>
          <button className="button-primary classification-assign-button" disabled={busy || !selectedStudentIds.length || !selectedAreaId || !availableAreas.length} type="submit">
            <Icon name="check" size={15} /> Assign selected students
          </button>
        </form>
      </article>}
    </div>
  );
}
