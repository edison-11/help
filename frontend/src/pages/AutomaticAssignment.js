import { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import MultiSelectDropdown from "../components/MultiSelectDropdown";
import "../styles/AutomaticAssignment.css";
import { api } from "../services/api";
import { downloadAssignments, downloadAssignmentsWord, sortAssignmentsByLocation } from "../services/assignmentExport";
import { splitAssignmentsIntoTables } from "../services/assignmentTables";
import {
  areaMatchesLocationOption,
  buildAssignmentLocationOptions,
} from "../services/assignmentLocations";

function currentMonday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function classIdForStudent(student, classes) {
  return student.classId || classes.find((item) => item.name === (student.classStream || student.classLevel))?.id;
}

function areaPlacesLeft(area, students) {
  const assigned = students.filter((student) => student.areaId === area.id);
  const quota = Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired);
  return {
    assigned: assigned.length,
    capacity: Math.max(0, (Number(area.capacity) || 0) - assigned.length),
    boys: quota ? Math.max(0, area.boysRequired - assigned.filter((student) => student.gender === "Male").length) : null,
    girls: quota ? Math.max(0, area.girlsRequired - assigned.filter((student) => student.gender === "Female").length) : null,
  };
}

function isValidMonday(value) {
  return Boolean(value) && new Date(`${value}T00:00:00`).getDay() === 1;
}

export default function AutomaticAssignment({
  areas = [], students = [], busy = false, setError, setNotice,
  onAssignmentsGenerated, onUnassignAreas,
}) {
  const [options, setOptions] = useState({ classes: [], areas: [] });
  const [loading, setLoading] = useState(true);
  const [locationGroups, setLocationGroups] = useState(() => [{ id: "location-group-1", name: "", locationNames: [], areaIds: [], classIds: [] }]);
  const [weekStart, setWeekStart] = useState(currentMonday);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState(null);
  const [unassignAreaIds, setUnassignAreaIds] = useState([]);
  const [showUnassign, setShowUnassign] = useState(false);
  const [showRegenerate, setShowRegenerate] = useState(false);
  const studentsPerTable = 30;

  useEffect(() => {
    let active = true;
    api("/assignments/options").then((data) => {
      if (active) setOptions(data);
    }).catch((problem) => setError(problem.message)).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [setError]);

  const studentsForClasses = (ids) => students.filter((student) =>
    student.status !== "Inactive" && !student.areaId
    && (ids.includes(classIdForStudent(student, options.classes))
      || options.classes.some((item) => ids.includes(item.id) && item.name === item.classLevel && item.classLevel === student.classLevel)));
  const classOptions = options.classes.filter((item) => studentsForClasses([item.id]).length);
  const classIds = [...new Set(locationGroups.filter((group) => group.areaIds.length).flatMap((group) => group.classIds))];
  const locationsByAreaId = new Map(areas.map((area) => [area.id, area.location || ""]));
  const areaOptions = options.areas.map((area) => ({
    ...area,
    location: locationsByAreaId.get(area.id) || area.location || "",
  }));
  const locationOptions = buildAssignmentLocationOptions(areaOptions);
  const selectedAreaIds = [...new Set(locationGroups.flatMap((group) => group.areaIds))];
  const selectedAreas = areaOptions.filter((area) => selectedAreaIds.includes(area.id));
  const openSelectedAreas = selectedAreas.filter((area) => areaPlacesLeft(area, students).capacity > 0);
  const selectedStudents = studentsForClasses(classIds);
  const configuredQuotaAreas = selectedAreas.filter((area) =>
    Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired));
  const requiredQuotaPlaces = configuredQuotaAreas.reduce((total, area) => {
    const places = areaPlacesLeft(area, students);
    return total + places.boys + places.girls;
  }, 0);
  const flexibleCapacity = selectedAreas
    .filter((area) => !configuredQuotaAreas.includes(area))
    .reduce((total, area) => total + areaPlacesLeft(area, students).capacity, 0);
  const quotaShortageCount = Math.max(0, requiredQuotaPlaces - selectedStudents.length);
  const quotaShortage = quotaShortageCount > 0
    ? `Selected areas require ${requiredQuotaPlaces} quota places, but only ${selectedStudents.length} eligible unassigned students are selected. Add exactly ${quotaShortageCount} eligible student${quotaShortageCount === 1 ? "" : "s"}, or reduce total area quotas by exactly ${quotaShortageCount}.`
    : "";
  const uncoveredStudentCount = Math.max(0, selectedStudents.length - requiredQuotaPlaces - flexibleCapacity);
  const uncoveredStudentMessage = !quotaShortage && uncoveredStudentCount > 0
    ? `${uncoveredStudentCount} eligible student${uncoveredStudentCount === 1 ? "" : "s"} exceed the selected area places. Add exactly ${uncoveredStudentCount} open place${uncoveredStudentCount === 1 ? "" : "s"} by increasing quotas or selecting another area, or select ${uncoveredStudentCount} fewer students.`
    : "";
  const assignedAreas = areas.map((area) => ({
    ...area,
    assignedStudents: students.filter((student) => student.areaId === area.id),
  })).filter((area) => area.assignedStudents.length);
  const allUnassignAreasSelected = assignedAreas.length > 0
    && assignedAreas.every((area) => unassignAreaIds.includes(area.id));
  const configurationErrors = useMemo(() => {
    const messages = [];
    selectedAreas.forEach((area) => {
      const places = areaPlacesLeft(area, students);
      if (!Number.isInteger(area.capacity) || area.capacity < 1) messages.push(`${area.name} needs a valid capacity in its area settings.`);
      const hasQuota = Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired);
      const partialQuota = (area.boysRequired != null) !== (area.girlsRequired != null);
      if (partialQuota) messages.push(`${area.name} has incomplete boy/girl places. Edit the area and save both counts.`);
      if (hasQuota && area.boysRequired + area.girlsRequired < 1) messages.push(`${area.name} needs at least one boy or girl place.`);
      if (hasQuota && places.boys + places.girls > places.capacity) messages.push(`${area.name} has fewer open places than its remaining boy and girl places.`);
      const restriction = area.genderRestriction === "Male" ? "BOYS_ONLY" : area.genderRestriction === "Female" ? "GIRLS_ONLY" : area.genderRestriction;
      if (hasQuota && restriction === "GIRLS_ONLY" && places.boys > 0) messages.push(`${area.name} is girls only but has boy places configured.`);
      if (hasQuota && restriction === "BOYS_ONLY" && places.girls > 0) messages.push(`${area.name} is boys only but has girl places configured.`);
    });
    return messages;
  }, [selectedAreas, students]);
  const locationGroupErrors = locationGroups.some((group) => group.areaIds.length > 0
    && (!(group.locationNames?.length || group.name.trim()) || !group.classIds.length));

  const canGenerate = !loading && !generating && !busy && classIds.length > 0
    && openSelectedAreas.length > 0
    && isValidMonday(weekStart) && !configurationErrors.length && !locationGroupErrors && !quotaShortage;

  async function generate(event, replaceExisting = false) {
    event?.preventDefault();
    const assignmentAreas = replaceExisting ? areaOptions : openSelectedAreas;
    const assignmentClassIds = replaceExisting ? options.classes.map((item) => item.id) : classIds;
    if (!assignmentAreas.length || !assignmentClassIds.length || !isValidMonday(weekStart)) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const sectionByArea = new Map();
      const classesByArea = new Map();
      locationGroups.forEach((group) => {
        group.areaIds.forEach((areaId) => {
          const areaLocation = areaOptions.find((area) => area.id === areaId)?.location?.trim();
          const sectionName = areaLocation || group.name.trim();
          if (sectionName) sectionByArea.set(areaId, sectionName);
          classesByArea.set(areaId, group.classIds);
        });
      });
      const generated = await api("/assignments/generate", {
        method: "POST",
        body: {
          weekStart,
          classIds: assignmentClassIds,
          areas: assignmentAreas.map((area) => ({
            areaId: area.id,
            classIds: replaceExisting ? assignmentClassIds : classesByArea.get(area.id) || [],
          })),
          settings: {
            maxStudentsPerArea: Math.max(...assignmentAreas.map((area) => area.capacity)),
            autoSelectStudents: true,
            replaceExisting,
          },
        },
      });
      assignmentAreas.forEach((area) => {
        if (!sectionByArea.has(area.id)) sectionByArea.set(area.id, area.name);
      });
      generated.assignments = (generated.assignments || []).map((assignment) => ({
        ...assignment,
        locationSection: assignment.status === "Unassigned" || !assignment.areaId
          ? "Unassigned students" : sectionByArea.get(assignment.areaId) || assignment.areaName,
      }));
      const groupMap = new Map();
      for (const assignment of sortAssignmentsByLocation(generated.assignments)) {
        const unassigned = assignment.status === "Unassigned" || !assignment.areaId;
        const matchedArea = unassigned ? null : assignmentAreas.find((area) =>
          String(area.id) === String(assignment.areaId)
          || (assignment.areaName && area.name === assignment.areaName),
        );
        const id = unassigned ? "unassigned" : String(matchedArea?.id ?? assignment.areaId);
        if (!groupMap.has(id)) groupMap.set(id, {
          locationId: id,
          location: unassigned ? "Unassigned students" : matchedArea?.name || assignment.areaName || "Cleaning area",
          isUnassigned: unassigned,
          locationSection: unassigned ? "Unassigned students"
            : sectionByArea.get(matchedArea?.id ?? assignment.areaId) || matchedArea?.name || assignment.areaName,
          assignments: [],
        });
        groupMap.get(id).assignments.push(assignment);
      }
      assignmentAreas.forEach((area) => {
        const id = String(area.id);
        if (!groupMap.has(id)) groupMap.set(id, {
          locationId: id, location: area.name, isUnassigned: false,
          locationSection: sectionByArea.get(area.id) || area.name, assignments: [],
        });
      });
      generated.resultGroups = [...groupMap.values()];
      setResult(generated);
      await onAssignmentsGenerated?.();
      const unassignedGuidance = generated.totals.unassigned
        ? `; ${generated.totals.unassigned} remain unassigned. Add/select another area with capacity or adjust its required places to cover them.`
        : "";
      setNotice(replaceExisting
        ? `Regenerated ${generated.totals.assigned} assignments for the week of ${generated.weekStart}${unassignedGuidance}${unassignedGuidance ? " " : "; "}Existing placements were replaced.`
        : `Generated ${generated.totals.assigned} cleaning assignments for the week of ${generated.weekStart}${unassignedGuidance || "."}`);
      setShowRegenerate(false);
      document.getElementById("generated-assignment-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (problem) {
      setError(problem.message);
    } finally {
      setGenerating(false);
    }
  }

  async function unassignSelected() {
    if (!unassignAreaIds.length || busy || !onUnassignAreas) return;
    const ok = await onUnassignAreas(unassignAreaIds);
    if (ok) {
      setShowUnassign(false);
      setUnassignAreaIds([]);
      setResult(null);
    }
  }

  function downloadWord() {
    if (!result) return;
    try {
      downloadAssignmentsWord(result, studentsPerTable);
      setNotice("The assignment list has been prepared as a Word document.");
    } catch (problem) {
      setError(problem.message || "Could not download the Word document.");
    }
  }

  const unassignedResults = (result?.assignments || []).filter((assignment) =>
    assignment.status === "Unassigned" || !assignment.areaId,
  );
  const resultGroups = (result?.resultGroups || []).filter((group) => !group.isUnassigned).map((group) => ({
    ...group, tables: splitAssignmentsIntoTables(group.assignments, studentsPerTable),
  }));
  const sectionNames = [...new Set(resultGroups.map((group) => group.locationSection))];

  function updateLocationGroupAreas(groupId, nextIds) {
    setLocationGroups((current) => {
      const assignedElsewhere = new Set(current.filter((group) => group.id !== groupId).flatMap((group) => group.areaIds));
      return current.map((group) => group.id === groupId
        ? { ...group, areaIds: nextIds.filter((id) => !assignedElsewhere.has(id)) }
        : group);
    });
  }

  function addLocationGroup() {
    setLocationGroups((current) => [...current, {
      id: `location-group-${Date.now()}-${current.length}`,
      name: "",
      locationNames: [],
      areaIds: [],
      classIds: [],
    }]);
  }

  function updateLocationGroupLocations(groupId, names) {
    const locationNameById = new Map(locationOptions.map((option) => [option.id, option.name]));
    setLocationGroups((current) => current.map((group) => group.id === groupId
      ? { ...group, name: names.map((id) => locationNameById.get(id) || id).join(", "), locationNames: names, areaIds: [] }
      : group));
  }

  function selectAllLocations() {
    const existingGroups = new Map();
    locationGroups.forEach((group) => {
      const selectedLocations = group.locationNames?.length ? group.locationNames : group.name ? [group.name] : [];
      selectedLocations.forEach((selectedLocation) => {
        const option = locationOptions.find((item) => item.id === selectedLocation
          || item.name.toLowerCase() === selectedLocation.trim().toLowerCase());
        if (option) existingGroups.set(option.id, group);
      });
    });
    const allLocationGroups = locationOptions.map((location, index) => {
      const existing = existingGroups.get(location.id);
      return {
        id: existing?.id || `location-group-${Date.now()}-${index}`,
        name: location.name,
        locationNames: [location.id],
        areaIds: areaOptions
          .filter((area) => areaMatchesLocationOption(area, location.id))
          .map((area) => area.id),
        classIds: existing?.classIds || [],
      };
    });
    setLocationGroups(allLocationGroups.length
      ? allLocationGroups
      : [{ id: `location-group-${Date.now()}`, name: "", locationNames: [], areaIds: [], classIds: [] }]);
  }

  function removeLocationGroup(groupId) {
    setLocationGroups((current) => current.length > 1 ? current.filter((group) => group.id !== groupId) : current);
  }

  if (loading) return <div className="loading-state">Loading classes and cleaning areas…</div>;
  return <div className="automatic-assignment-page">
    <nav className="assignment-step-nav" aria-label="Automatic assignment sections">
      <button onClick={() => document.getElementById("assignment-step-1")?.scrollIntoView({ behavior: "smooth" })} type="button"><span>1</span> Classes</button>
      <button onClick={() => document.getElementById("assignment-step-2")?.scrollIntoView({ behavior: "smooth" })} type="button"><span>2</span> Cleaning areas</button>
      <button onClick={() => document.getElementById("assignment-generate")?.scrollIntoView({ behavior: "smooth" })} type="button"><span>3</span> Generate</button>
    </nav>
    <div className="assignment-top-grid">
      <section className="panel assignment-step" id="assignment-step-1">
        <h3><span className="step-number">1</span> Choose classes for location sections</h3>
        <p>Select classes inside each location section. A class can be selected in more than one section; each student will still receive only one area.</p>
        <div className="assignment-selected-count">{classIds.length} unique classes selected · {selectedStudents.length} unassigned students eligible</div>
      </section>
      <section className="panel assignment-step" id="assignment-step-2">
        <h3><span className="step-number">2</span> Select cleaning areas</h3>
        <p>Enter a location name, then choose classes and cleaning areas for it. Areas can be full; eligible students can be assigned to another selected location with capacity.</p>
        <div className="assignment-location-setup" style={{ display: "grid", gap: 5, margin: "12px 0" }}>
          <strong>Location sections</strong>
          <small>Choose the classes and areas that belong to each section. A class may be added to multiple sections. Select all locations at once or add them one by one; areas without a saved location are included under “No location set.”</small>
          {locationGroups.map((group) => {
            const groupLocations = group.locationNames?.length ? group.locationNames : group.name ? [group.name] : [];
            const allowedAreas = areaOptions.filter((area) => (!groupLocations.length || groupLocations.some((location) => areaMatchesLocationOption(area, location))) && !locationGroups.some((other) => other.id !== group.id && other.areaIds.includes(area.id)));
            return <div className="assignment-location-row" key={group.id}>
              <MultiSelectDropdown label="Common locations" onChange={(names) => updateLocationGroupLocations(group.id, names)} options={locationOptions} placeholder="Choose locations" selectedIds={group.locationNames || (group.name ? [group.name] : [])} />
              <MultiSelectDropdown label="Classes for this location" onChange={(ids) => setLocationGroups((current) => current.map((item) => item.id === group.id ? { ...item, classIds: ids } : item))} options={classOptions} placeholder="Choose classes" selectedIds={group.classIds} />
              <MultiSelectDropdown label="Areas in these locations" onChange={(ids) => updateLocationGroupAreas(group.id, ids)} options={allowedAreas.map((area) => ({ id: area.id, name: area.name }))} placeholder={groupLocations.length ? "Choose areas" : "Choose a location first"} selectedIds={group.areaIds} />
              <button aria-label={`Remove ${group.name || "location section"}`} className="button-secondary" disabled={locationGroups.length === 1} onClick={() => removeLocationGroup(group.id)} type="button">Remove</button>
            </div>;
          })}
          <button className="button-secondary" disabled={!locationOptions.length} onClick={selectAllLocations} type="button">Select all locations</button>
          <button className="button-secondary" onClick={addLocationGroup} type="button">Add location section</button>
          {locationGroupErrors && <div className="assignment-validation" role="alert">Select at least one location and one class for every section that has selected areas.</div>}
        </div>
        <div className="assignment-selected-count">{selectedAreas.length} areas selected</div>
      </section>
    </div>
    <section className="panel assignment-configuration" id="assignment-step-3">
      <h3><span className="step-number">3</span> Review area capacity</h3>
      {selectedAreas.length > 0 && <div className="assignment-selected-count">Configured quota places: {requiredQuotaPlaces} · Eligible unassigned students: {selectedStudents.length}</div>}
      {selectedAreas.length ? <div className="table-scroll"><table className="assignment-config-table">
        <thead><tr><th>AREA</th><th>REQUIRED PLACES LEFT</th><th>CAPACITY</th><th>CURRENTLY ASSIGNED</th><th>OPEN</th></tr></thead>
        <tbody>{selectedAreas.map((area) => {
          const places = areaPlacesLeft(area, students);
          const hasQuota = Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired);
          return <tr key={area.id}><td><strong>{area.name}</strong></td><td>{hasQuota ? `${places.girls} girls · ${places.boys} boys` : "Flexible capacity"}</td><td>{area.capacity}</td><td>{places.assigned}</td><td>{places.capacity}</td></tr>;
        })}</tbody>
      </table></div> : <div className="assignment-empty">Select one or more cleaning areas.</div>}
      {configurationErrors.length > 0 && <ul className="assignment-validation" role="alert">{configurationErrors.map((message) => <li key={message}>{message}</li>)}</ul>}
      {(quotaShortage || uncoveredStudentMessage) && <p className="assignment-validation" role="alert">{quotaShortage || uncoveredStudentMessage}</p>}
    </section>
    <section className="panel assignment-settings" id="assignment-generate">
      <h3>Choose the week and generate</h3>
      <label className="assignment-field"><span>Week starting Monday</span><input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} /></label>
      <div className="assignment-generate-action">
        <button className="button-secondary" disabled={busy || !assignedAreas.length} onClick={() => setShowUnassign(true)} type="button"><Icon name="refresh" size={15} /> Unassign students ({assignedAreas.reduce((total, area) => total + area.assignedStudents.length, 0)})</button>
        <button className="button-generate" disabled={!canGenerate} onClick={generate} type="button"><Icon name="sparkle" size={16} /> {generating ? "Generating assignments…" : "Generate Assignments"}</button>
        <button className="button-secondary" disabled={busy || generating || !options.classes.length || !areaOptions.length || !isValidMonday(weekStart)} onClick={() => setShowRegenerate(true)} type="button"><Icon name="refresh" size={15} /> Regenerate all assignments</button>
      </div>
      {!canGenerate && <p className="assignment-generate-help">{configurationErrors[0] || quotaShortage || (!classIds.length ? "Select at least one class in a location section." : !selectedAreas.length ? "Select at least one cleaning area." : locationGroupErrors ? "Select a class for every location section with areas." : !isValidMonday(weekStart) ? "Choose a Monday as the week start." : "Preparing assignment options…")}</p>}
    </section>
    {showRegenerate && <div className="modal-backdrop" role="presentation"><section className="panel assignment-unassign-dialog" role="dialog" aria-modal="true" aria-labelledby="regenerate-assignments-title">
      <h2 id="regenerate-assignments-title">Replace and regenerate all assignments?</h2>
      <p>Assignments will be replaced for the week of {weekStart}. Students will stay in their current area when it is still eligible and has room; others will move to another eligible area or remain unassigned.</p>
      <div className="tool-actions"><button className="button-primary" disabled={busy || generating} onClick={() => generate(undefined, true)} type="button">{generating ? "Regenerating…" : "Replace and regenerate"}</button><button className="text-button" disabled={generating} onClick={() => setShowRegenerate(false)} type="button">Cancel</button></div>
    </section></div>}
    {showUnassign && <div className="modal-backdrop" role="presentation"><section className="panel assignment-unassign-dialog" role="dialog" aria-modal="true" aria-labelledby="unassign-area-title">
      <h2 id="unassign-area-title">Unassign students from areas</h2>
      <p>Choose the areas to clear. Students can be assigned again afterward.</p>
      <button className="text-button assignment-select-all" disabled={busy || !assignedAreas.length} onClick={() => setUnassignAreaIds(allUnassignAreasSelected ? [] : assignedAreas.map((area) => area.id))} type="button">{allUnassignAreasSelected ? "Clear all areas" : `Select all areas (${assignedAreas.length})`}</button>
      <div className="assignment-unassign-list">{assignedAreas.map((area) => <label className="assignment-unassign-option" key={area.id}><input checked={unassignAreaIds.includes(area.id)} onChange={(event) => setUnassignAreaIds((current) => event.target.checked ? [...current, area.id] : current.filter((id) => id !== area.id))} type="checkbox" /><span><strong>{area.name}</strong><small>{area.assignedStudents.length} students assigned</small></span></label>)}</div>
      <div className="tool-actions"><button className="button-primary" disabled={busy || !unassignAreaIds.length} onClick={unassignSelected} type="button">Unassign selected areas</button><button className="text-button" onClick={() => setShowUnassign(false)} type="button">Cancel</button></div>
    </section></div>}
    {result && <section className="panel generated-assignments" id="generated-assignment-results" aria-live="polite">
      <div className="panel-heading"><div><div className="section-kicker">GENERATED FOR WEEK OF {result.weekStart}</div><h2>Assignment results</h2><div className="assignment-result-counts"><button aria-label="View assigned students" disabled={!result.totals.assigned} onClick={() => document.getElementById("assigned-student-results")?.scrollIntoView({ behavior: "smooth", block: "start" })} type="button">{result.totals.assigned} assigned</button><button aria-label="View unassigned students" className="has-unassigned" disabled={!result.totals.unassigned} onClick={() => document.getElementById("unassigned-student-results")?.scrollIntoView({ behavior: "smooth", block: "start" })} type="button">{result.totals.unassigned} unassigned</button><span>{studentsPerTable} students per table</span></div></div>
        <div className="assignment-download-actions"><button className="button-secondary" onClick={() => downloadAssignments(result)} type="button"><Icon name="download" size={15} /> Download CSV</button><button className="button-primary" onClick={downloadWord} type="button"><Icon name="download" size={15} /> Download Word</button></div>
      </div>
      {unassignedResults.length > 0 && <section className="assignment-location-section assignment-unassigned-results" id="unassigned-student-results"><h2>Unassigned students — remainder ({unassignedResults.length})</h2><article className="assignment-location-group unassigned-group"><div className="assignment-student-table-group"><div className="table-scroll assignment-card-table-wrap"><table className="assignment-student-table"><thead><tr><th>STUDENT</th><th>STUDENT ID</th><th>CLASS</th><th>REASON</th></tr></thead><tbody>{unassignedResults.map((assignment) => <tr key={assignment.id}><td>{assignment.studentName}</td><td>{assignment.studentNumber}</td><td>{assignment.classStream || assignment.classLevel || "Class not set"}</td><td>{assignment.reason || "No eligible area or open place."}</td></tr>)}</tbody></table></div></div></article></section>}
      {resultGroups.length ? <div className="assignment-location-sections" id="assigned-student-results">{sectionNames.map((sectionName) => <section className="assignment-location-section" key={sectionName}><h2>{sectionName}</h2><div className="assignment-location-groups">
        {resultGroups.filter((group) => group.locationSection === sectionName).map((group) => <article className={`assignment-location-group${group.isUnassigned ? " unassigned-group" : ""}`} key={group.locationId}>
          <h3>{group.location}<span>{group.assignments.length} students</span></h3>
          {group.tables.length ? group.tables.map((table, index) => <div className="assignment-student-table-group" key={`${group.locationId}-${index}`}><h4>Group {index + 1}</h4><div className="table-scroll assignment-card-table-wrap"><table className="assignment-student-table"><thead><tr><th>STUDENT</th><th>STUDENT ID</th><th>CLASS</th>{group.isUnassigned && <th>REASON</th>}</tr></thead><tbody>{table.map((assignment) => <tr key={assignment.id}><td>{assignment.studentName}</td><td>{assignment.studentNumber}</td><td>{assignment.classStream || assignment.classLevel || "Class not set"}</td>{group.isUnassigned && <td>{assignment.reason || "No eligible area or open place."}</td>}</tr>)}</tbody></table></div></div>) : <p className="assignment-area-empty">No students were placed in this area during this run.</p>}
        </article>)}
      </div></section>)}</div> : <div className="empty-table">{unassignedResults.length ? "No students got an area. Their remaining list is shown above." : "No students were assigned for this week."}</div>}
    </section>}
    <p className="assignment-note"><Icon name="sparkle" size={14} /> Students are distributed randomly. Each area's eligibility rules and capacity are enforced.</p>
  </div>;
}
