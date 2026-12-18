import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon";
import StatisticsCard from "../components/StatisticsCard";
import Areas from "./Areas";
import AutomaticAssignment from "./AutomaticAssignment";
import Classes from "./Classes";
import Reports from "./Reports";
import Students from "./Students";
import TableGroups from "./TableGroups";
import StudentForms from "./StudentForms";
import { classStreams } from "../data/classStreams";
import { api } from "../services/api";
import { readStudentSheets } from "../services/studentFile";

const pageHeadings = {
  overview: {
    kicker: "STUDENT MANAGEMENT",
    title: "Your school,",
    accent: " in good order.",
    description: "Keep students organized and every area running at capacity.",
  },
  students: {
    kicker: "STUDENT ROSTER",
    title: "Students,",
    accent: " all in one place.",
    description: "Register students and manage the complete school roster.",
  },
  classes: {
    kicker: "CLASS DIRECTORY",
    title: "Find students",
    accent: " by class.",
    description: "Choose a class or stream to see its students and cleaning areas.",
  },
  areas: {
    kicker: "CLEANING DUTY",
    title: "Cleaning",
    accent: " locations.",
    description: "Manage student capacity and gender rules at each location.",
  },
  "auto-assignment": {
    kicker: "CLEANING DUTY",
    title: "Automatic Assignment",
    accent: " Configuration",
    description: "Select classes, cleaning areas, and assignment rules to automatically distribute students.",
  },
  "table-groups": {
    kicker: "STUDENT ROSTER",
    title: "Configure table",
    accent: " groups.",
    description: "Group the complete database student list into numbered tables.",
  },
  forms: {
    kicker: "STUDENT RECORDS",
    title: "Custom",
    accent: " forms.",
    description: "Create forms with your own questions and save each response with a student name.",
  },
  reports: {
    kicker: "STUDENT DISTRIBUTION",
    title: "Reports",
    accent: " and exports.",
    description: "Download class, gender, and area assignment reports.",
  },
};

function classStreamForWorksheet(name) {
  const normalize = (value) => String(value || "")
    .trim()
    .toLowerCase()
    .replace(/(?:class|grade|level)\s*([345])/g, "l$1")
    .replace(/\bswd\b/g, "sod")
    .replace(/\belt\b/g, "elect")
    .replace(/[^a-z0-9]/g, "");
  const sheetName = normalize(name);
  const matches = classStreams.filter((stream) => {
    const normalizedStream = normalize(stream);
    return sheetName.includes(normalizedStream) || sheetName.includes(normalizedStream.slice(1));
  });
  return matches.length === 1 ? matches[0] : "";
}

export default function Dashboard({ page, onDataChange, searchRequest }) {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [classSearch, setClassSearch] = useState("");
  const [areaSearch, setAreaSearch] = useState("");
  const [importClass, setImportClass] = useState("L3");
  const [importStream, setImportStream] = useState("L3 Elect A");
  const [importGender, setImportGender] = useState("Not specified");
  const [studentFile, setStudentFile] = useState(null);
  const [studentSheets, setStudentSheets] = useState([]);
  const [selectedSheetNames, setSelectedSheetNames] = useState([]);
  const [uploadedWorksheetNames, setUploadedWorksheetNames] = useState([]);
  const [studentClassBySheet, setStudentClassBySheet] = useState({});
  const [readingStudentFile, setReadingStudentFile] = useState(false);
  const studentFileReadId = useRef(0);
  const [fileInputResetKey, setFileInputResetKey] = useState(0);
  const [importSummary, setImportSummary] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const result = await api("/state");
    setData(result);
    onDataChange(result);
  }, [onDataChange]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer;

    async function loadDashboard() {
      try {
        await refresh();
        if (!cancelled) setError("");
      } catch (problem) {
        if (!cancelled) {
          setError(problem.message);
          retryTimer = window.setTimeout(loadDashboard, 5000);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!searchRequest) return;
    if (searchRequest.page === "students") setSearch(searchRequest.query);
    if (searchRequest.page === "classes") setClassSearch(searchRequest.query);
    if (searchRequest.page === "areas") setAreaSearch(searchRequest.query);
  }, [searchRequest]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const query = search.trim().toLowerCase();
    return data.students.filter((student) =>
      `${student.id} ${student.name} ${student.studentNumber} ${student.areaName} ${student.classLevel || ""} ${student.classStream || ""} ${student.gender || ""}`.toLowerCase().includes(query),
    );
  }, [data, search]);

  async function perform(action, message) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      setNotice(message);
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function balanceAreaAssignments() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/areas/balance", { method: "POST" });
      await refresh();
      setNotice(`Assigned ${result.assigned} of ${result.eligible} eligible students to compatible areas; ${result.unassigned.length} remain unassigned.`);
      return result;
    } catch (problem) {
      setError(problem.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function addArea(event, configuration) {
    event.preventDefault();
    return perform(
      () => api("/areas", { method: "POST", body: configuration }),
      `${configuration.name} is ready for students.`,
    );
  }

  function updateArea(area, updates) {
    return perform(
      () => api(`/areas/${area.id}`, { method: "PATCH", body: updates }),
      `${area.name} has been updated.`,
    );
  }

  function updatePromotionMode(promotionMode) {
    return perform(
      () => api("/settings", { method: "PATCH", body: { promotionMode } }),
      `Student promotion mode set to ${promotionMode === "AUTOMATIC" ? "automatic" : "manual"}.`,
    );
  }

  function startAcademicYear(name) {
    const promotionMode = data.settings?.promotionMode || "MANUAL";
    return perform(
      () => api("/academic-years", { method: "POST", body: { name, promotionMode } }),
      promotionMode === "AUTOMATIC"
        ? `Academic year ${name} started and eligible students were promoted.`
        : `Academic year ${name} started. Promote the existing students when you are ready.`,
    );
  }

  function promoteStudents() {
    return perform(
      () => api("/academic-years/promote", { method: "POST" }),
      `Students were promoted to ${data.academicYear}.`,
    );
  }

  function setAreaChief(area, studentId) {
    return perform(
      () => api(`/areas/${encodeURIComponent(area.id)}/chief`, {
        method: "PATCH",
        body: { studentId },
      }),
      `${data.students.find((student) => student.id === studentId)?.name || "The selected student"} is now chief of ${area.name}.`,
    );
  }

  async function createStudent(student) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api("/students", { method: "POST", body: student });
      await refresh();
      setNotice(`${created.name} was added with ID ${created.studentNumber}.`);
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function deleteAreas(areaIds, destinations = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/areas/bulk", {
        method: "DELETE",
        body: { areaIds, destinations },
      });
      await refresh();
      setNotice(`${result.deleted.join(", ")} permanently deleted.`);
      return true;
    } catch (problem) {
      setError(problem.message);
      try {
        await refresh();
      } catch (refreshProblem) {
        setError(`${problem.message} ${refreshProblem.message}`);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function unassignAreaStudents(areaIds) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/areas/unassign", {
        method: "POST",
        body: { areaIds },
      });
      await refresh();
      setNotice(`${result.unassigned} ${result.unassigned === 1 ? "student is" : "students are"} now unassigned.`);
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function removeStudents(studentIds) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/students/bulk", {
        method: "DELETE",
        body: { studentIds },
      });
      await refresh();
      setNotice(`${result.deleted.length} ${result.deleted.length === 1 ? "student was" : "students were"} removed from the active roster.`);
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function importStudentList(event) {
    event.preventDefault();
    if (!studentFile) {
      setError("Choose a CSV student list to upload.");
      return false;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setImportSummary(null);
    try {
      if (readingStudentFile) throw new Error("Wait for the Excel worksheets to finish loading.");
      const isExcel = studentFile.name.split(".").pop()?.toLowerCase() === "xlsx";
      const selectedWorksheets = isExcel
        ? studentSheets.filter((worksheet) => selectedSheetNames.includes(worksheet.name))
        : [];
      let result;
      if (isExcel) {
        if (!selectedWorksheets.length) throw new Error("Choose one or more worksheets to upload.");
        const unmappedSheet = selectedWorksheets.find((worksheet) => !studentClassBySheet[worksheet.name]);
        if (unmappedSheet) throw new Error(`Choose a class for worksheet “${unmappedSheet.name}” before uploading.`);
        result = await api("/students/import-workbook", {
          method: "POST",
          body: {
            gender: importGender,
            worksheets: selectedWorksheets.map((worksheet) => {
              const classStream = studentClassBySheet[worksheet.name];
              return {
                sheetName: worksheet.name,
                classLevel: classStream.slice(0, 2),
                classStream,
                csv: worksheet.csv,
              };
            }),
          },
        });
        const submittedSheetNames = selectedWorksheets.map((worksheet) => worksheet.name);
        setSelectedSheetNames((current) => current.filter((name) => !submittedSheetNames.includes(name)));
        setUploadedWorksheetNames((current) => [...new Set([...current, ...submittedSheetNames])]);
      } else {
        const worksheet = studentSheets[0];
        if (!worksheet) throw new Error("Choose a readable student list.");
        if (!importStream) throw new Error("Choose a class for this list.");
        result = await api("/students/import", {
          method: "POST",
          body: {
            classLevel: importClass,
            classStream: importStream,
            gender: importGender,
            csv: worksheet.csv,
          },
        });
      }
      await refresh();
      setImportSummary(result);
      const sheetCount = result.worksheets?.length || 1;
      setNotice(result.imported
        ? `Imported ${result.imported} students from ${sheetCount} worksheet${sheetCount === 1 ? "" : "s"}${result.skipped.length ? `; ${result.skipped.length} row${result.skipped.length === 1 ? "" : "s"} skipped` : ""}. They are ready for Automatic Assignment when you are.`
        : `No students were imported; ${result.skipped.length} row${result.skipped.length === 1 ? "" : "s"} skipped.`);
      const completedWorksheets = new Set([
        ...uploadedWorksheetNames,
        ...selectedWorksheets.map((worksheet) => worksheet.name),
      ]);
      const hasUnuploadedWorksheets = isExcel
        && studentSheets.some((worksheet) => !completedWorksheets.has(worksheet.name));
      if (!hasUnuploadedWorksheets) {
        setStudentFile(null);
        setStudentSheets([]);
        setSelectedSheetNames([]);
        setUploadedWorksheetNames([]);
        setStudentClassBySheet({});
        setFileInputResetKey((key) => key + 1);
      } else {
        setNotice((message) => `${message} You can choose more sheets from this workbook.`);
      }
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function selectStudentFile(file) {
    const readId = studentFileReadId.current + 1;
    studentFileReadId.current = readId;
    setStudentFile(file || null);
    setStudentSheets([]);
    setSelectedSheetNames([]);
    setUploadedWorksheetNames([]);
    setStudentClassBySheet({});
    setImportSummary(null);
    setError("");
    if (!file) {
      setReadingStudentFile(false);
      return;
    }
    setReadingStudentFile(true);
    try {
      const worksheets = await readStudentSheets(file);
      if (readId !== studentFileReadId.current) return;
      setStudentSheets(worksheets);
      setSelectedSheetNames(worksheets.map((worksheet) => worksheet.name));
      if (file.name.split(".").pop()?.toLowerCase() === "xlsx") {
        setStudentClassBySheet(Object.fromEntries(worksheets.map((worksheet) => [
          worksheet.name,
          classStreamForWorksheet(worksheet.name),
        ])));
      }
    } catch (problem) {
      if (readId === studentFileReadId.current) setError(problem.message);
    } finally {
      if (readId === studentFileReadId.current) setReadingStudentFile(false);
    }
  }

  function mapWorksheetToClass(sheetName, classStream) {
    if (!sheetName) {
      setImportStream(classStream);
      setImportClass(classStream ? classStream.slice(0, 2) : "");
      return;
    }
    setStudentClassBySheet((current) => ({ ...current, [sheetName]: classStream }));
  }

  function setSelectedWorksheets(sheetNames) {
    setSelectedSheetNames([...new Set(sheetNames)]);
  }

  function toggleWorksheet(sheetName, selected) {
    setSelectedSheetNames((current) => selected
      ? [...new Set([...current, sheetName])]
      : current.filter((name) => name !== sheetName));
  }

  function editStudentWorksheet(sheetName, csv) {
    setStudentSheets((current) => current.map((worksheet) =>
      worksheet.name === sheetName ? { ...worksheet, csv } : worksheet));
    setImportSummary(null);
  }

  const occupancy = data?.totals.capacity
    ? Math.min(100, Math.round((data.totals.assigned / data.totals.capacity) * 100))
    : 0;
  const inactiveAreas = data ? data.totals.areas - data.totals.activeAreas : 0;
  const heading = pageHeadings[page] || pageHeadings.overview;
  const removeStudent = (student) => perform(
    () => api(`/students/${student.id}`, { method: "DELETE" }),
    `${student.name} was removed.`,
  );
  const assignStudentToArea = (student, areaId) => {
    const area = data.areas.find((item) => item.id === areaId);
    if (!area) {
      setError("Choose an available cleaning location.");
      return;
    }
    perform(
      () => api(`/students/${student.id}/area`, { method: "PATCH", body: { areaId } }),
      `${student.name} was assigned to ${area.name}.`,
    );
  };
  const setStudentCleaningBlocked = (student, blocked) => perform(
    () => api(`/students/${encodeURIComponent(student.id)}/cleaning-block`, {
      method: "PATCH",
      body: { blocked },
    }),
    blocked
      ? `${student.name} is blocked from cleaning area assignment; any current area assignment was cleared.`
      : `${student.name} can be assigned to cleaning areas again.`,
  );
  const saveStudentTables = (tables, settings) => perform(
    () => api("/student-tables", { method: "POST", body: { tables, settings } }),
    tables.length
      ? tables.some((table) => table.type === "custom")
        ? `Added ${tables.length} custom ${tables.length === 1 ? "table" : "tables"}. Blocked students selected for a custom table were moved out of their generated tables.`
        : `Added ${tables.length} new ${tables.length === 1 ? "table" : "tables"}. Existing tables were kept unchanged.`
      : "Table size settings were saved. There were no ungrouped students to add.",
  );
  const updateStudentTable = (table, updates) => perform(
    () => api(`/student-tables/${encodeURIComponent(table.id)}`, {
      method: "PATCH",
      body: updates,
    }),
    `${updates.title || table.name} was updated.`,
  );
  const removeStudentTable = (table) => perform(
    () => api(`/student-tables/${encodeURIComponent(table.id)}`, { method: "DELETE" }),
    `${table.name} was removed. Its students can be added to another table.`,
  );
  const removeCustomStudentTables = () => perform(
    () => api("/student-tables/custom", { method: "DELETE" }),
    `Deleted all custom tables. Generated tables and students remain saved.`,
  );
  const removeSelectedStudentTables = (tableIds) => perform(
    () => api("/student-tables/selected", { method: "DELETE", body: { tableIds } }),
    `Deleted ${tableIds.length} selected ${tableIds.length === 1 ? "table" : "tables"}. Students remain saved in the roster.`,
  );
  const setStudentTableChief = (table, studentId) => perform(
    () => api(`/student-tables/${encodeURIComponent(table.id)}/chief`, {
      method: "PATCH",
      body: { studentId },
    }),
    `${data.students.find((student) => student.id === studentId)?.name || "The selected student"} is now chief of ${table.name}.`,
  );
  const createStudentForm = (form) => perform(
    () => api("/forms", { method: "POST", body: form }),
    `${form.name} was saved and is ready to use.`,
  );
  const saveStudentFormResponse = (formId, response) => perform(
    () => api(`/forms/${encodeURIComponent(formId)}/responses`, { method: "POST", body: response }),
    `The response for ${response.studentName} was saved.`,
  );
  const updateStudentFormResponse = (form, responseId, response) => perform(
    () => api(`/forms/${encodeURIComponent(form.id)}/responses/${encodeURIComponent(responseId)}`, {
      method: "PATCH",
      body: response,
    }),
    `The form response for ${response.studentName} was updated.`,
  );
  const removeStudentForm = (form) => perform(
    () => api(`/forms/${encodeURIComponent(form.id)}`, { method: "DELETE" }),
    `${form.name} and its responses were deleted.`,
  );
  let pageContent = null;
  if (data && page === "overview") {
    pageContent = (
      <section className="stats-grid" aria-label="Student and area statistics">
        <StatisticsCard icon="students" tone="mint" number={data.totals.students.toLocaleString()} label="Total students" caption="Registered database records" />
        <StatisticsCard icon="building" tone="lilac" number={data.totals.areas} label="Cleaning locations" caption={`${inactiveAreas} inactive locations`} tag={`${data.totals.activeAreas} active`} />
        <StatisticsCard icon="grid" tone="peach" number={data.totals.available.toLocaleString()} label="Available places" tag={`${occupancy}% occupied`} progress={occupancy} />
      </section>
    );
  } else if (data && page === "students") {
    pageContent = (
      <>
        <Students students={filteredStudents} allStudents={data.students} areas={data.areas} search={search} setSearch={setSearch} onRemove={removeStudent} onRemoveMany={removeStudents} onAssignArea={assignStudentToArea} onSetCleaningBlocked={setStudentCleaningBlocked} onCreateStudent={createStudent} onEditWorksheet={editStudentWorksheet} studentForms={data.studentForms || []} studentFormResponses={data.studentFormResponses || []} onUpdateStudentFormResponse={updateStudentFormResponse} busy={busy} uploadProps={{
          importClass,
          importStream,
          importGender,
          setImportGender,
          studentFile,
          studentSheets,
          selectedSheetNames,
          studentClassBySheet,
          onMapWorksheetToClass: mapWorksheetToClass,
          onSetSelectedWorksheets: setSelectedWorksheets,
          onToggleWorksheet: toggleWorksheet,
          readingStudentFile,
          fileInputResetKey,
          onStudentFileChange: (event) => selectStudentFile(event.target.files?.[0] || null),
          importStudentList,
          importSummary,
          busy,
        }} />
      </>
    );
  } else if (data && page === "classes") {
    pageContent = (
      <Classes
        students={data.students}
        areas={data.areas}
        academicYear={data.academicYear}
        academicYearId={data.academicYearId}
        promotionMode={data.settings?.promotionMode || "MANUAL"}
        search={classSearch}
        setSearch={setClassSearch}
        onRemove={removeStudent}
        onRemoveMany={removeStudents}
        onAssignArea={assignStudentToArea}
        onUpdatePromotionMode={updatePromotionMode}
        onStartAcademicYear={startAcademicYear}
        onPromoteStudents={promoteStudents}
        busy={busy}
      />
    );
  } else if (data && page === "areas") {
    pageContent = (
      <Areas areas={data.areas} search={areaSearch} setSearch={setAreaSearch} onCreate={addArea} onUpdate={updateArea} onSetChief={setAreaChief} onDelete={deleteAreas} onBalance={balanceAreaAssignments} busy={busy} error={error} setError={setError} setNotice={setNotice} />
    );
  } else if (data && page === "auto-assignment") {
    pageContent = <AutomaticAssignment areas={data.areas} students={data.students} busy={busy} setError={setError} setNotice={setNotice} onUnassignAreas={unassignAreaStudents} onAssignmentsGenerated={refresh} />;
  } else if (data && page === "table-groups") {
    pageContent = <TableGroups
      students={data.students}
      studentTables={data.studentTables}
      studentTableSettings={data.studentTableSettings}
      busy={busy}
      onSaveTables={saveStudentTables}
      onUpdateTable={updateStudentTable}
      onRemoveCustomTables={removeCustomStudentTables}
      onRemoveSelectedTables={removeSelectedStudentTables}
      onRemoveTable={removeStudentTable}
      onSetTableChief={setStudentTableChief}
      setError={setError}
    />;
  } else if (data && page === "forms") {
    pageContent = <StudentForms
      students={data.students}
      forms={data.studentForms || []}
      responses={data.studentFormResponses || []}
      busy={busy}
      onCreateForm={createStudentForm}
      onSaveResponse={saveStudentFormResponse}
      onRemoveForm={removeStudentForm}
      setError={setError}
    />;
  } else if (data && page === "reports") {
    pageContent = <Reports setError={setError} setNotice={setNotice} />;
  }

  return (
    <div className="page-content">
      <section className="page-heading">
        <div><div className="eyebrow"><span className="eyebrow-line" /> {heading.kicker}</div><h1>{heading.title}<span>{heading.accent}</span></h1><p>{heading.description}</p></div>
        {page === "overview" && data?.academicYear && <div className="date-chip"><span className="calendar-icon">▦</span><span>Academic year <b>{data.academicYear}</b></span></div>}
      </section>

      {error && <div className="alert error-alert" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><Icon name="close" size={16} /></button></div>}
      {notice && <div className="alert success-alert" role="status"><Icon name="check" size={16} /><span>{notice}</span><button aria-label="Dismiss notice" onClick={() => setNotice("")}><Icon name="close" size={16} /></button></div>}
      {loading ? <div className="loading-state">Getting your workspace ready…</div> : pageContent}
      <footer className="page-footer"><span>Made for a more organized classroom.</span><span>Saved changes stay in your workspace database.</span></footer>
    </div>
  );
}
