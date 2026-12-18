import { useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import "../styles/Attendance.css";

const attendanceStatuses = ["Present", "Absent", "Sick"];

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthStart() {
  const date = new Date();
  date.setDate(1);
  return localDate(date);
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export default function Attendance({ user }) {
  const [options, setOptions] = useState({ years: [], classes: [], defaultYearId: "" });
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(localDate());
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(localDate());
  const [view, setView] = useState("mark");
  const [roster, setRoster] = useState(null);
  const [marks, setMarks] = useState({});
  const [savedMarks, setSavedMarks] = useState({});
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const availableClasses = options.classes.filter((item) => item.academicYearId === yearId);
  const attendanceComplete = Boolean(
    roster?.students.length
      && roster.students.every((student) => attendanceStatuses.includes(marks[student.studentId])),
  );
  const hasUnsavedChanges = Boolean(
    roster?.students.length
      && roster.students.some((student) => marks[student.studentId] !== savedMarks[student.studentId]),
  );
  const overallRate = report?.daysRecorded && report.students.length
    ? ((report.totals.present / (report.daysRecorded * report.students.length)) * 100).toFixed(1)
    : null;

  useEffect(() => {
    let active = true;
    api("/attendance/options")
      .then((result) => {
        if (!active) return;
        setOptions(result);
        const assignedClass = result.classes.find((item) => item.id === user.classId);
        const initialYear = assignedClass?.academicYearId
          || result.defaultYearId
          || result.years[0]?.id
          || "";
        const yearClasses = result.classes.filter((item) => item.academicYearId === initialYear);
        const initialClass = assignedClass
          || yearClasses.find((item) => Number(item.activeStudentCount) > 0)
          || yearClasses[0];
        setYearId(initialYear);
        setClassId(initialClass?.id || "");
      })
      .catch((problem) => {
        if (active) setError(problem.message);
      });
    return () => { active = false; };
  }, [user.id, user.classId]);

  useEffect(() => {
    if (!yearId || !options.classes.length) return;
    if (!availableClasses.some((item) => item.id === classId)) {
      const populatedClass = availableClasses.find((item) => Number(item.activeStudentCount) > 0);
      setClassId((populatedClass || availableClasses[0])?.id || "");
    }
  }, [yearId, options.classes, classId]);

  useEffect(() => {
    if (!yearId || !classId || !availableClasses.some((item) => item.id === classId)) {
      setRoster(null);
      setMarks({});
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    api(`/attendance/class?${new URLSearchParams({ yearId, classId, date })}`)
      .then((result) => {
        if (!active) return;
        setRoster(result);
        const loadedMarks = Object.fromEntries(
          result.students.map((student) => [student.studentId, student.attendanceStatus || ""]),
        );
        setMarks(loadedMarks);
        setSavedMarks(loadedMarks);
      })
      .catch((problem) => {
        if (active) {
          setRoster(null);
          setError(problem.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [yearId, classId, date, options.classes]);

  useEffect(() => {
    setReport(null);
  }, [yearId, classId, from, to]);

  async function saveAttendance(event) {
    event.preventDefault();
    if (!roster || !attendanceComplete) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/attendance/class", {
        method: "POST",
        body: {
          yearId,
          classId,
          date,
          attendance: roster.students.map((student) => ({
            studentId: student.studentId,
            status: marks[student.studentId],
          })),
        },
      });
      setRoster((current) => ({ ...current, sessionId: result.sessionId, saved: true }));
      setSavedMarks({ ...marks });
      setNotice(`Attendance saved for ${roster.class.name} on ${date}.`);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSaving(false);
    }
  }

  async function loadReport() {
    if (!yearId || !classId) return;
    setReportLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await api(`/attendance/report?${new URLSearchParams({ yearId, classId, from, to })}`);
      setReport(result);
    } catch (problem) {
      setError(problem.message);
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  }

  function downloadReport() {
    if (!report) return;
    const rows = [
      ["Attendance report"],
      ["Academic year", report.year.name],
      ["Class", report.class.name],
      ["Date range", `${report.from} to ${report.to}`],
      ["Attendance days recorded", report.daysRecorded],
      [],
      ["Student ID", "Student name", "Present days", "Absent days", "Sick days", "Attendance rate"],
      ...report.students.map((student) => [
        student.studentNumber,
        student.name,
        student.presentDays,
        student.absentDays,
        student.sickDays,
        student.attendanceRate === null ? "—" : `${student.attendanceRate}%`,
      ]),
    ];
    const content = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-${report.class.name.replace(/[^a-z0-9]+/gi, "-")}-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const markedCount = useMemo(
    () => Object.values(marks).filter((status) => attendanceStatuses.includes(status)).length,
    [marks],
  );

  function markAllStudents(status) {
    if (!roster) return;
    setMarks(Object.fromEntries(roster.students.map((student) => [student.studentId, status])));
    setNotice("");
    setError("");
  }

  return (
    <div className="attendance-page">
      <header className="attendance-heading">
        <div>
          <div className="eyebrow">STUDENT RECORDS</div>
          <h1>Student <span>Attendance</span></h1>
          <p>Mark attendance separately for each class and review saved records.</p>
        </div>
        <div className="attendance-view-switch" role="group" aria-label="Attendance view">
          <button type="button" className={`button-secondary${view === "mark" ? " active" : ""}`} onClick={() => setView("mark")}>Mark attendance</button>
          <button type="button" className={`button-secondary${view === "report" ? " active" : ""}`} onClick={() => setView("report")}>Attendance report</button>
        </div>
      </header>

      {error && <div className="alert error-alert" role="alert">{error}</div>}
      {notice && <div className="alert success-alert" role="status">{notice}</div>}

      <section className="panel attendance-filters">
        <label>Academic year
          <select value={yearId} onChange={(event) => setYearId(event.target.value)}>
            {options.years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
          </select>
        </label>
        <label>Class / level
          <select value={classId} onChange={(event) => setClassId(event.target.value)}>
            {availableClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {view === "mark" ? (
          <label>Attendance date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
        ) : (
          <>
            <label>From date
              <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label>To date
              <input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} />
            </label>
          </>
        )}
      </section>

      {view === "mark" ? (
        <section className="panel attendance-card">
          <div className="discipline-section-heading">
            <div>
              <h2>{roster?.class.name || "Class attendance"}</h2>
              <p>{roster?.saved ? `Saved attendance · ${date}` : `Select Present, Absent, or Sick for each student · ${date}`}</p>
            </div>
            <span>{markedCount} / {roster?.students.length || 0} marked</span>
          </div>
          {loading ? <p className="attendance-empty">Loading class roster…</p> : (
            <form onSubmit={saveAttendance}>
              {roster?.students.length ? (
                <>
                  <div className="attendance-bulk-actions" role="group" aria-label="Mark all students">
                    <span>Mark everyone:</span>
                    {attendanceStatuses.map((status) => (
                      <button
                        key={status}
                        type="button"
                        className="button-secondary"
                        onClick={() => markAllStudents(status)}
                        disabled={saving}
                      >
                        All {status}
                      </button>
                    ))}
                  </div>
                  <div className="attendance-table-wrap">
                    <table>
                      <thead><tr><th>Student ID</th><th>Student name</th><th>Present</th><th>Absent</th><th>Sick</th></tr></thead>
                      <tbody>{roster.students.map((student) => (
                        <tr key={student.studentId}>
                          <td>{student.studentNumber}</td>
                          <td>{student.name}</td>
                          {attendanceStatuses.map((status) => (
                            <td key={status}>
                              <label className={`attendance-radio ${status.toLowerCase()}`}>
                                <input
                                  type="radio"
                                  name={`attendance-${student.studentId}`}
                                  value={status}
                                  checked={marks[student.studentId] === status}
                                  onChange={() => setMarks((current) => ({ ...current, [student.studentId]: status }))}
                                  aria-label={`${status} for ${student.name}`}
                                />
                                <span className="sr-only">{status}</span>
                              </label>
                            </td>
                          ))}
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <div className="attendance-save-row">
                    <p className="attendance-save-hint" role="status">
                      {!attendanceComplete
                        ? `Select a status for ${roster.students.length - markedCount} remaining student${roster.students.length - markedCount === 1 ? "" : "s"}.`
                        : roster.saved && !hasUnsavedChanges
                          ? "Attendance is saved and up to date."
                          : "All students are marked. Save the attendance record."}
                    </p>
                    <button
                      type="submit"
                      className="app-primary-button"
                      disabled={!attendanceComplete || saving || (roster.saved && !hasUnsavedChanges)}
                    >
                      {saving
                        ? "Saving attendance…"
                        : !attendanceComplete
                          ? "Mark all students"
                          : roster.saved && !hasUnsavedChanges
                            ? "Attendance saved"
                            : roster.saved
                              ? "Save changes"
                              : "Save attendance"}
                    </button>
                  </div>
                </>
              ) : <p className="attendance-empty">No active students are assigned to this class. Choose another class or add active students before saving.</p>}
            </form>
          )}
        </section>
      ) : (
        <section className="attendance-report">
          <div className="attendance-report-actions">
            <button type="button" className="app-primary-button" onClick={loadReport} disabled={reportLoading || !yearId || !classId}>
              {reportLoading ? "Loading report…" : "Generate report"}
            </button>
            <button type="button" className="button-secondary" onClick={downloadReport} disabled={!report?.students.length}>Download CSV</button>
          </div>
          {report && (
            <>
              <section className="attendance-metrics">
                <article className="panel"><small>Days recorded</small><b>{report.daysRecorded}</b></article>
                <article className="panel"><small>Present marks</small><b>{report.totals.present}</b></article>
                <article className="panel"><small>Absent marks</small><b>{report.totals.absent}</b></article>
                <article className="panel"><small>Sick marks</small><b>{report.totals.sick}</b></article>
                <article className="panel"><small>Attendance rate</small><b>{overallRate === null ? "—" : `${overallRate}%`}</b></article>
              </section>
              <section className="panel attendance-card">
                <div className="discipline-section-heading">
                  <div><h2>{report.class.name} attendance report</h2><p>{report.from} to {report.to}</p></div>
                  <span>{report.students.length} students</span>
                </div>
                <div className="attendance-table-wrap">
                  <table>
                    <thead><tr><th>Student ID</th><th>Student name</th><th>Present days</th><th>Absent days</th><th>Sick days</th><th>Attendance rate</th></tr></thead>
                    <tbody>{report.students.map((student) => (
                      <tr key={student.studentId}>
                        <td>{student.studentNumber}</td>
                        <td>{student.name}</td>
                        <td>{student.presentDays}</td>
                        <td>{student.absentDays}</td>
                        <td>{student.sickDays}</td>
                        <td>{student.attendanceRate === null ? "—" : `${student.attendanceRate}%`}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {!report.students.length && <p className="attendance-empty">No students found for this class.</p>}
                </div>
              </section>
            </>
          )}
        </section>
      )}
    </div>
  );
}
