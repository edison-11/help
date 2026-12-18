import { streamsForLevel } from "../data/classStreams";
import Icon from "./Icon";

export default function StudentForm({
  studentName,
  setStudentName,
  studentNumber,
  setStudentNumber,
  studentClass,
  setStudentClass,
  studentStream,
  setStudentStream,
  studentGender,
  setStudentGender,
  onSubmit,
  busy,
}) {
  return (
    <section className="quick-actions" aria-label="Add a student">
      <div className="quick-intro">
        <span className="quick-icon"><Icon name="sparkle" size={19} /></span>
        <span><b>A little more organized.</b><small>Add a student and we'll find their place.</small></span>
      </div>
      <form className="quick-form" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="quick-name">Student name</label>
        <input id="quick-name" value={studentName} onChange={(event) => setStudentName(event.target.value)} placeholder="Student name" maxLength="100" required />
        <label className="sr-only" htmlFor="quick-number">Student ID</label>
        <input id="quick-number" value={studentNumber} onChange={(event) => setStudentNumber(event.target.value)} placeholder="Student ID" maxLength="40" required />
        <label className="sr-only" htmlFor="quick-class">Class level</label>
        <select id="quick-class" className="compact-select" value={studentClass} onChange={(event) => setStudentClass(event.target.value)}>
          <option value="L3">L3</option><option value="L4">L4</option><option value="L5">L5</option>
        </select>
        <label className="sr-only" htmlFor="quick-stream">Class stream</label>
        <select id="quick-stream" className="compact-select stream-select" value={studentStream} onChange={(event) => setStudentStream(event.target.value)}>
          <option value="">Stream (optional)</option>{streamsForLevel(studentClass).map((stream) => <option key={stream} value={stream}>{stream}</option>)}
        </select>
        <label className="sr-only" htmlFor="quick-gender">Gender</label>
        <select id="quick-gender" className="compact-select gender-select" value={studentGender} onChange={(event) => setStudentGender(event.target.value)}>
          <option value="Not specified">Gender</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option>
        </select>
        <button className="button-primary" disabled={busy}><Icon name="plus" size={17} /> Add student</button>
      </form>
    </section>
  );
}
