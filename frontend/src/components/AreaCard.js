import { useEffect, useState } from "react";
import Icon from "./Icon";

const colors = ["#dceaff", "#e1f3eb", "#e7edff", "#fff1d9", "#dff0ff", "#f0e9df"];

export default function AreaCard({
  area,
  index,
  onEdit,
  onDelete,
  onSetChief,
  busy = false,
  selected = false,
  onToggleSelect,
}) {
  const percent = area.capacity ? Math.round(area.studentCount / area.capacity * 100) : 0;
  const initials = area.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const students = area.students || [];
  const rosterVersion = students.map((student) => student.id).join("|");
  const [rosterExpanded, setRosterExpanded] = useState(students.length > 0);

  useEffect(() => {
    setRosterExpanded(students.length > 0);
  }, [area.id, rosterVersion]);

  return (
    <article className="area-card">
      <label className="area-select-control"><input checked={selected} onChange={() => onToggleSelect(area.id)} type="checkbox" /><span>Select area</span></label>
      <div className="area-card-top">
        <div className="area-identity">
          <div className="area-avatar" style={{ backgroundColor: colors[index % colors.length] }}>{initials}</div>
          <div className="area-name-wrap"><h3 title={area.name}>{area.name}</h3><span>{area.studentCount === 1 ? "1 student" : `${area.studentCount} students`}</span></div>
        </div>
        <span className={`capacity-status ${percent >= 100 ? "full" : ""}`}><i />{percent >= 100 ? "Full" : "Open"}</span>
      </div>
      <div className="area-rule">Common location: {area.location?.trim() || "No location set"}</div>
      <div className="area-rule">{area.boysRequired !== null && area.boysRequired !== undefined && area.girlsRequired !== null && area.girlsRequired !== undefined
        ? `${area.boysRequired} boys · ${area.girlsRequired} girls`
        : area.teamRule === "FEMALE_1_MALE_3" ? "Mixed team · 1 girl + 3 boys" : `${area.genderRule === "Male" ? "Boys only" : area.genderRule === "Female" ? "Girls only" : "All genders"}`}{area.classStreams?.length ? " · selected streams" : ""}</div>
      <div className="area-progress-label"><span>Location capacity</span><strong>{area.studentCount}<span> / </span>{area.capacity}</strong></div>
      <div className="area-progress"><div className={`area-progress-fill ${percent >= 100 ? "full-fill" : ""}`} style={{ width: `${Math.min(percent, 100)}%` }} /></div>
      <label className="assignment-field area-chief-selector">
        <span>Area chief</span>
        <select
          aria-label={`Chief for ${area.name}`}
          className="tool-select"
          disabled={busy || !students.length}
          onChange={(event) => onSetChief(area, event.target.value)}
          value={area.chiefStudentId || students[0]?.id || ""}
        >
          {!students.length && <option value="">No students assigned</option>}
          {students.map((student) => (
            <option key={student.id} value={student.id}>{student.name}</option>
          ))}
        </select>
      </label>
      <div className="area-card-bottom">
        <div className="area-people"><span className="people-dots"><i /><i /><i /></span><span>{Math.max(0, area.capacity - area.studentCount)} places left</span></div>
      </div>
      <details className="area-student-roster" onToggle={(event) => setRosterExpanded(event.currentTarget.open)} open={rosterExpanded}>
        <summary>Assigned students <span>{students.length}</span></summary>
        {students.length ? <ul>
          {students.map((student, studentIndex) => (
            <li key={student.id}>
              <span className="student-avatar" style={{ backgroundColor: colors[studentIndex % colors.length] }}>
                {student.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
              </span>
              <span className="area-roster-student"><strong>{student.id === area.chiefStudentId && "(Chief) "}{student.name}</strong><small>{student.studentNumber} · {student.classStream || student.classLevel || "Class not set"}</small></span>
            </li>
          ))}
        </ul> : <p className="area-roster-empty">No students assigned. Register eligible students, or use “Balance student assignments” to place registered students in compatible open areas.</p>}
      </details>
      <div className="area-card-actions">
        <button className="area-card-action" onClick={() => onEdit(area)} type="button"><Icon name="edit" size={14} /> Edit area</button>
        <button className="area-card-action area-card-delete" onClick={() => onDelete(area)} type="button"><Icon name="trash" size={14} /> Delete area</button>
      </div>
    </article>
  );
}
