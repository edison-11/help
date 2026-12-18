import { useState } from "react";
import MultiSelectDropdown from "../components/MultiSelectDropdown";
import StudentTable from "../components/StudentTable";
import { classStreams } from "../data/classStreams";
import "../styles/Classes.css";

const classLevels = ["L3", "L4", "L5"];
const classOptions = [...classLevels, ...classStreams, "UNASSIGNED"];

function studentMatchesClass(student, className) {
  if (className === "UNASSIGNED") return !student.classLevel && !student.classStream;
  if (classLevels.includes(className)) return student.classLevel === className;
  return student.classStream === className;
}

export default function Classes({
  students,
  areas,
  search,
  setSearch,
  onRemove,
  onRemoveMany,
  onAssignArea,
  academicYear,
  academicYearId,
  promotionMode,
  onUpdatePromotionMode,
  onStartAcademicYear,
  onPromoteStudents,
  busy,
}) {
  const [selectedClasses, setSelectedClasses] = useState([]);
  const [showYearDialog, setShowYearDialog] = useState(false);
  const [newAcademicYear, setNewAcademicYear] = useState("");
  const [startingYear, setStartingYear] = useState(false);
  const [promoting, setPromoting] = useState(false);

  function getClassCount(className) {
    return students.filter((student) => studentMatchesClass(student, className)).length;
  }

  function classLabel(className) {
    return className === "UNASSIGNED" ? "Unassigned" : className;
  }

  const classLabelForRoster = selectedClasses.length
    ? selectedClasses.map(classLabel).join(", ")
    : "All classes";
  const classOptionsWithCounts = classOptions.map((className) => ({
    id: className,
    name: `${classLabel(className)} (${getClassCount(className)})`,
  }));
  const visibleStudents = students
    .filter((student) => !selectedClasses.length
      || selectedClasses.some((className) => studentMatchesClass(student, className)))
    .filter((student) => `${student.name} ${student.studentNumber} ${student.areaName} ${student.classLevel || ""} ${student.classStream || ""} ${student.gender || ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const needsPromotion = Boolean(academicYearId)
    && students.some((student) => student.academicYearId !== academicYearId);

  async function startYear(event) {
    event.preventDefault();
    setStartingYear(true);
    try {
      const saved = await onStartAcademicYear(newAcademicYear.trim());
      if (saved) {
        setShowYearDialog(false);
        setNewAcademicYear("");
      }
    } finally {
      setStartingYear(false);
    }
  }

  async function promoteRoster() {
    setPromoting(true);
    try {
      await onPromoteStudents();
    } finally {
      setPromoting(false);
    }
  }

  return (
    <div className="classes-page">
      <section className="panel academic-year-panel">
        <div className="academic-year-overview">
          <div className="section-kicker">ACADEMIC YEAR</div>
          <h2>{academicYear || "Current year not set"}</h2>
          <p>Start a new year to move existing students up one class without uploading the roster again.</p>
        </div>
        <div className="academic-year-actions">
          <label className="academic-year-mode">
            <span>Promotion mode</span>
            <select
              className="tool-select"
              disabled={busy}
              onChange={(event) => onUpdatePromotionMode(event.target.value)}
              value={promotionMode}
            >
              <option value="AUTOMATIC">Promote automatically when starting a year</option>
              <option value="MANUAL">Promote manually when ready</option>
            </select>
          </label>
          {needsPromotion && promotionMode === "MANUAL" && <button
            className="button-secondary"
            disabled={busy || promoting}
            onClick={promoteRoster}
            type="button"
          >{promoting ? "Promoting students…" : "Promote students to this year"}</button>}
          <button
            className="button-primary"
            disabled={busy}
            onClick={() => setShowYearDialog(true)}
            type="button"
          >Start new academic year</button>
        </div>
      </section>
      <section className="panel class-selector-panel">
        <div>
          <div className="section-kicker">CLASS ROSTER</div>
          <h2>Select classes and students</h2>
          <p>Choose one or more classes, then select the student names to remove.</p>
        </div>
        <div className="class-selector-control class-multi-select">
          <MultiSelectDropdown
            label="Classes"
            options={classOptionsWithCounts}
            onChange={setSelectedClasses}
            placeholder="Choose one or more classes"
            selectedIds={selectedClasses}
          />
          {!selectedClasses.length && <small>Showing all classes</small>}
        </div>
      </section>
      {showYearDialog && <div className="modal-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !startingYear) setShowYearDialog(false);
      }} role="presentation"><section className="panel academic-year-dialog" role="dialog" aria-modal="true" aria-labelledby="start-academic-year-title">
        <div className="section-kicker">YEAR ROLLOVER</div>
        <h2 id="start-academic-year-title">Start a new academic year</h2>
        <p>{promotionMode === "AUTOMATIC"
          ? "Existing students will move up one class as this year starts. L5 students will remain in L5."
          : "The new year will start without changing student classes. You can promote the roster when you are ready."}</p>
        <form className="academic-year-form" onSubmit={startYear}>
          <label className="assignment-field"><span>New academic year name</span><input autoFocus maxLength={40} onChange={(event) => setNewAcademicYear(event.target.value)} placeholder="e.g. 2027-2028" required value={newAcademicYear} /></label>
          <div className="tool-actions">
            <button className="button-primary" disabled={startingYear || busy || !newAcademicYear.trim()} type="submit">{startingYear ? "Starting year…" : "Start academic year"}</button>
            <button className="text-button" disabled={startingYear} onClick={() => setShowYearDialog(false)} type="button">Cancel</button>
          </div>
        </form>
      </section></div>}
      <StudentTable
        areas={areas}
        allStudents={students}
        emptyMessage={`No students are registered in ${classLabelForRoster}.`}
        kicker="SELECTED CLASSES"
        onRemove={onRemove}
        onRemoveMany={onRemoveMany}
        onAssignArea={onAssignArea}
        busy={busy}
        search={search}
        setSearch={setSearch}
        students={visibleStudents}
        title={classLabelForRoster}
      />
    </div>
  );
}
