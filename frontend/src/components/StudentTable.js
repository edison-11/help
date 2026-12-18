import { useEffect, useState } from "react";
import Icon from "./Icon";
import StudentFormRecordsDialog from "./StudentFormRecordsDialog";
import { downloadStudentRoster } from "../services/studentExport";

const colors = ["#dceaff", "#e1f3eb", "#e7edff", "#fff1d9", "#dff0ff", "#f0e9df"];

export default function StudentTable({
  students,
  allStudents = students,
  search,
  setSearch,
  onRemove,
  onRemoveMany,
  onSetCleaningBlocked,
  studentForms = [],
  studentFormResponses = [],
  onUpdateStudentFormResponse,
  busy = false,
  title = "Students",
  kicker = "THE ROSTER",
  emptyMessage = "Your student roster is empty. Add a student above to get started.",
}) {
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [viewingStudent, setViewingStudent] = useState(null);
  const selectedIdSet = new Set(selectedStudentIds);
  const selectedStudents = allStudents.filter((student) => selectedIdSet.has(student.id));
  const allVisibleSelected = students.length > 0 && students.every((student) => selectedIdSet.has(student.id));
  const responseCountByStudentName = studentFormResponses.reduce((counts, response) => {
    counts.set(response.studentName, (counts.get(response.studentName) || 0) + 1);
    return counts;
  }, new Map());

  useEffect(() => {
    const rosterIds = new Set(allStudents.map((student) => student.id));
    setSelectedStudentIds((current) => {
      const next = current.filter((id) => rosterIds.has(id));
      return next.length === current.length ? current : next;
    });
  }, [allStudents]);

  function toggleStudent(id) {
    setSelectedStudentIds((current) => current.includes(id)
      ? current.filter((selectedId) => selectedId !== id)
      : [...current, id]);
  }

  function toggleVisibleStudents() {
    const visibleIds = new Set(students.map((student) => student.id));
    setSelectedStudentIds((current) => allVisibleSelected
      ? current.filter((id) => !visibleIds.has(id))
      : [...new Set([...current, ...visibleIds])]);
  }

  async function removeSelectedStudents() {
    const removed = await onRemoveMany(selectedStudents.map((student) => student.id));
    if (removed) setSelectedStudentIds([]);
  }

  return (
    <article className="panel students-panel" id="students">
      <div className="panel-heading">
        <div><div className="section-kicker">{kicker}</div><h2>{title} <span className="heading-count">{students.length}</span></h2></div>
        <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button className="button-secondary" disabled={!allStudents.length} onClick={() => downloadStudentRoster(allStudents)} type="button"><Icon name="download" size={14} /> Download student list</button>
          <label className="search-field"><Icon name="search" size={17} /><span className="sr-only">Search students</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search..." /></label>
        </div>
      </div>
      {onRemoveMany && <div className="student-selection-actions">
        <span>{selectedStudents.length} selected{selectedStudents.length > students.length ? " across the roster" : ""}</span>
        <div>
          <button className="text-button" disabled={!students.length || busy} onClick={toggleVisibleStudents} type="button">{allVisibleSelected ? "Clear shown" : "Select all shown"}</button>
          {selectedStudents.length > 0 && <button className="text-button" disabled={busy} onClick={() => setSelectedStudentIds([])} type="button">Clear selection</button>}
          <button className="button-secondary student-remove-selected" disabled={!selectedStudents.length || busy} onClick={removeSelectedStudents} type="button"><Icon name="trash" size={14} /> Remove selected ({selectedStudents.length})</button>
        </div>
      </div>}
      {students.length ? <div className="table-scroll"><table>
        <thead><tr>{onRemoveMany && <th className="student-select-column"><input aria-label="Select all shown students" checked={allVisibleSelected} disabled={busy} onChange={toggleVisibleStudents} type="checkbox" /></th>}<th>STUDENT</th><th>STUDENT ID</th><th>CLASS</th><th>GENDER</th>{onSetCleaningBlocked && <th className="cleaning-block-column">BLOCK AREA ASSIGNMENT</th>}<th aria-label="Actions" /></tr></thead>
        <tbody>{students.map((student, index) => <tr key={student.id}>
          {onRemoveMany && <td className="student-select-column"><input aria-label={`Select ${student.name}`} checked={selectedIdSet.has(student.id)} disabled={busy} onChange={() => toggleStudent(student.id)} type="checkbox" /></td>}
          <td><span className="student-cell"><span className="student-avatar" style={{ backgroundColor: colors[index % colors.length] }}>{student.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><strong>{student.name}</strong></span></td>
          <td className="student-id">{student.studentNumber}</td>
          <td><span className="class-pill">{student.classStream || student.classLevel || "—"}</span></td>
          <td>{student.gender || "Not specified"}</td>
          {onSetCleaningBlocked && <td className="cleaning-block-column"><input aria-label={`Block ${student.name} from cleaning area assignment`} checked={Boolean(student.cleaningBlocked)} disabled={busy} onChange={(event) => onSetCleaningBlocked(student, event.target.checked)} type="checkbox" /></td>}
          <td className="student-row-actions">
            {onUpdateStudentFormResponse && <button
              className="button-secondary student-form-data-button"
              onClick={() => setViewingStudent(student)}
              type="button"
            >
              Form data{responseCountByStudentName.has(student.name)
                ? ` (${responseCountByStudentName.get(student.name)})`
                : ""}
            </button>}
            {onRemove && <button className="icon-button delete-student" aria-label={`Remove ${student.name}`} title="Remove student" disabled={busy} onClick={() => onRemove(student)}><Icon name="trash" size={16} /></button>}
          </td>
        </tr>)}</tbody>
      </table></div> : <div className="empty-table">{search ? "No students match your search." : emptyMessage}</div>}
      {viewingStudent && <StudentFormRecordsDialog
        student={viewingStudent}
        forms={studentForms}
        responses={studentFormResponses}
        busy={busy}
        onUpdateResponse={onUpdateStudentFormResponse}
        onClose={() => setViewingStudent(null)}
      />}
    </article>
  );
}
