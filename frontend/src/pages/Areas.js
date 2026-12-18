import { useState } from "react";
import Icon from "../components/Icon";
import AreaCard from "../components/AreaCard";
import { downloadAreasWord } from "../services/assignmentExport";
import "../styles/Areas.css";

const maxHeaderImageBytes = 5 * 1024 * 1024;
const headerImageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function readHeaderImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not read the selected header image."));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read the selected header image."));
    reader.readAsDataURL(file);
  });
}

function AreaEditorDialog({
  eyebrow,
  title,
  description,
  name,
  onNameChange,
  location,
  onLocationChange,
  boysEnabled,
  onBoysEnabledChange,
  boysRequired,
  onBoysRequiredChange,
  girlsEnabled,
  onGirlsEnabledChange,
  girlsRequired,
  onGirlsRequiredChange,
  onSubmit,
  onCancel,
  busy,
  error,
  submitLabel,
  nameId,
  titleId,
  totalPlaces,
}) {
  return <div className="modal-backdrop" role="presentation"><section className="panel create-area-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
    <div className="section-kicker">{eyebrow}</div>
    <h2 id={titleId}>{title}</h2>
    <p>{description}</p>
    <form className="create-area-form create-area-form-centered" onSubmit={onSubmit}>
      <label className="assignment-field"><span>Area name</span><input className="tool-select" id={nameId} value={name} onChange={(event) => onNameChange(event.target.value)} maxLength="60" required /></label>
      <label className="assignment-field"><span>Common location</span><input className="tool-select" value={location} onChange={(event) => onLocationChange(event.target.value)} maxLength="100" placeholder="For example, Main building" /></label>
      <fieldset className="area-gender-fields"><legend>Students allowed and places</legend>
        <label className="area-gender-option"><span><input checked={boysEnabled} onChange={onBoysEnabledChange} type="checkbox" /> Boys</span>{boysEnabled && <input aria-label="Number of boys" className="tool-select area-count-input" type="number" min="1" max="10000" value={boysRequired} onChange={(event) => onBoysRequiredChange(event.target.value)} placeholder="Number of boys" required />}</label>
        <label className="area-gender-option"><span><input checked={girlsEnabled} onChange={onGirlsEnabledChange} type="checkbox" /> Girls</span>{girlsEnabled && <input aria-label="Number of girls" className="tool-select area-count-input" type="number" min="1" max="10000" value={girlsRequired} onChange={(event) => onGirlsRequiredChange(event.target.value)} placeholder="Number of girls" required />}</label>
      </fieldset>
      <p className="area-capacity-summary">Total places: {totalPlaces}</p>
      {error && <p className="edit-list-error" role="alert">{error}</p>}
      <div className="tool-actions"><button className="button-primary" disabled={busy} type="submit"><Icon name={submitLabel === "Create area" ? "plus" : "check"} size={15} /> {busy ? submitLabel === "Create area" ? "Creating area…" : "Saving changes…" : submitLabel}</button><button className="text-button" disabled={busy} onClick={onCancel} type="button">Cancel</button></div>
    </form>
  </section></div>;
}

export default function Areas({
  areas,
  onCreate,
  onUpdate,
  onSetChief,
  busy,
  error,
  setError,
  setNotice,
  onDelete,
  onBalance,
  search: searchValue,
  setSearch,
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaLocation, setNewAreaLocation] = useState("");
  const [boysEnabled, setBoysEnabled] = useState(false);
  const [girlsEnabled, setGirlsEnabled] = useState(false);
  const [boysRequired, setBoysRequired] = useState("");
  const [girlsRequired, setGirlsRequired] = useState("");
  const [editingAreaId, setEditingAreaId] = useState("");
  const [editAreaName, setEditAreaName] = useState("");
  const [editAreaLocation, setEditAreaLocation] = useState("");
  const [editBoysEnabled, setEditBoysEnabled] = useState(false);
  const [editGirlsEnabled, setEditGirlsEnabled] = useState(false);
  const [editBoysRequired, setEditBoysRequired] = useState("");
  const [editGirlsRequired, setEditGirlsRequired] = useState("");
  const [selectedAreaIds, setSelectedAreaIds] = useState([]);
  const [localAreaSearch, setLocalAreaSearch] = useState("");
  const areaSearch = searchValue ?? localAreaSearch;
  const updateAreaSearch = setSearch || setLocalAreaSearch;
  const [deleteSelection, setDeleteSelection] = useState([]);
  const [destinationByStudent, setDestinationByStudent] = useState({});
  const [downloadHeading, setDownloadHeading] = useState("Student lists by cleaning area");
  const [downloadHeadingAlignment, setDownloadHeadingAlignment] = useState("left");
  const [downloadFooterText, setDownloadFooterText] = useState("");
  const [downloadHeaderImage, setDownloadHeaderImage] = useState("");
  const [showDownloadSettings, setShowDownloadSettings] = useState(false);
  const [showBalanceConfirmation, setShowBalanceConfirmation] = useState(false);
  const [balanceResult, setBalanceResult] = useState(null);
  const searchTerm = areaSearch.trim().toLowerCase();
  const visibleAreas = searchTerm
    ? areas.filter((area) => area.name.toLowerCase().includes(searchTerm))
    : areas;

  async function confirmDelete() {
    if (!deleteSelection.length) return;
    const selected = new Set(deleteSelection);
    const students = areas.filter((area) => selected.has(area.id)).flatMap((area) => area.students || []);
    if (students.some((student) => !destinationByStudent[student.id])) {
      setError("Choose an available area for every assigned student before deleting.");
      return;
    }
    const deleted = await onDelete(deleteSelection, destinationByStudent);
    if (!deleted) return;
    setDeleteSelection([]);
    setSelectedAreaIds([]);
    setDestinationByStudent({});
  }

  function areasThatCanReceive(student) {
    const selected = new Set(deleteSelection);
    const studentsToMove = areas.filter((area) => selected.has(area.id)).flatMap((area) => area.students || []);
    const selectedCount = studentsToMove.reduce((counts, item) => {
      const destination = destinationByStudent[item.id];
      if (destination && item.id !== student.id) counts[destination] = (counts[destination] || 0) + 1;
      return counts;
    }, {});
    return areas.filter((area) => {
      if (selected.has(area.id)) return false;
      const openPlaces = area.capacity - area.studentCount - (selectedCount[area.id] || 0);
      const genderAllowed = !["Male", "Female"].includes(area.genderRule) || student.gender === area.genderRule;
      const streamAllowed = !area.classStreams?.length || area.classStreams.includes(student.classStream);
      return openPlaces > 0 && genderAllowed && streamAllowed;
    });
  }

  function toggleAreaSelection(areaId) {
    setSelectedAreaIds((current) => current.includes(areaId)
      ? current.filter((id) => id !== areaId)
      : [...current, areaId]);
  }

  async function selectHeaderImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!headerImageTypes.includes(file.type)) {
      setError("Choose a PNG, JPEG, GIF, or WebP image for the downloaded header.");
      event.target.value = "";
      return;
    }
    if (file.size > maxHeaderImageBytes) {
      setError("The header image must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    try {
      setDownloadHeaderImage(await readHeaderImage(file));
      setError("");
    } catch (problem) {
      setError(problem.message);
      event.target.value = "";
    }
  }

  async function downloadAreaLists() {
    try {
      downloadAreasWord(areas, {
        heading: downloadHeading,
        headingAlignment: downloadHeadingAlignment,
        footerText: downloadFooterText,
        headerImage: downloadHeaderImage,
      });
    } catch (problem) {
      setError(problem.message || "Could not download the area lists.");
    }
  }

  function openDeleteSelection(ids) {
    setDeleteSelection(ids);
    const selected = new Set(ids);
    const selectedStudents = areas.filter((area) => selected.has(area.id)).flatMap((area) => area.students || []);
    setDestinationByStudent(Object.fromEntries(selectedStudents.map((student) => [student.id, "__unassigned__"])));
    setError("");
  }

  async function confirmBalance() {
    const result = await onBalance?.();
    if (!result) return;
    setBalanceResult(result);
    setShowBalanceConfirmation(false);
  }

  function submitNewArea(event) {
    event.preventDefault();
    if (!boysEnabled && !girlsEnabled) {
      setError("Select boys, girls, or both for this area.");
      return;
    }
    const boys = boysEnabled ? Number(boysRequired) : 0;
    const girls = girlsEnabled ? Number(girlsRequired) : 0;
    const capacity = boys + girls;
    if (!Number.isInteger(boys) || !Number.isInteger(girls) || capacity < 1 || capacity > 10000) {
      setError("Enter whole-number counts. The total must be from 1 to 10,000 students.");
      return;
    }
    onCreate(event, { name: newAreaName.trim(), location: newAreaLocation.trim(), boysRequired: boys, girlsRequired: girls })
      .then((created) => {
        if (!created) return;
        setShowCreateForm(false);
        setNewAreaName("");
        setNewAreaLocation("");
        setBoysEnabled(false);
        setGirlsEnabled(false);
        setBoysRequired("");
        setGirlsRequired("");
      });
  }

  function openEditForm(area) {
    setEditingAreaId(area.id);
    setEditAreaName(area.name);
    setEditAreaLocation(area.location || "");
    const hasQuotas = Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired);
    setEditBoysEnabled(hasQuotas ? area.boysRequired > 0 : area.genderRule === "Male");
    setEditGirlsEnabled(hasQuotas ? area.girlsRequired > 0 : area.genderRule === "Female");
    setEditBoysRequired(hasQuotas ? String(area.boysRequired) : area.genderRule === "Male" ? String(area.capacity) : "");
    setEditGirlsRequired(hasQuotas ? String(area.girlsRequired) : area.genderRule === "Female" ? String(area.capacity) : "");
    setError("");
  }

  async function submitEditArea(event) {
    event.preventDefault();
    const area = areas.find((item) => item.id === editingAreaId);
    if (!area) return;
    let updates;
    if (!editBoysEnabled && !editGirlsEnabled) {
      if (Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired)) {
        setError("Select boys, girls, or both for this area.");
        return;
      }
      updates = { name: editAreaName.trim(), location: editAreaLocation.trim(), genderRule: "Any" };
    } else {
      const boysRequired = editBoysEnabled ? Number(editBoysRequired) : 0;
      const girlsRequired = editGirlsEnabled ? Number(editGirlsRequired) : 0;
      const capacity = boysRequired + girlsRequired;
      if (!Number.isInteger(boysRequired) || !Number.isInteger(girlsRequired)
        || capacity < 1 || capacity > 10000 || capacity < area.studentCount) {
        setError(`Enter valid whole-number counts. The total must be from ${area.studentCount} to 10,000.`);
        return;
      }
      updates = { name: editAreaName.trim(), location: editAreaLocation.trim(), boysRequired, girlsRequired };
    }
    const updated = await onUpdate(area, updates);
    if (updated) setEditingAreaId("");
  }

  const editingArea = areas.find((item) => item.id === editingAreaId);
  const editingAreaHasQuotas = editingArea
    && Number.isInteger(editingArea.boysRequired)
    && Number.isInteger(editingArea.girlsRequired);
  const selectedEditPlaces = (editBoysEnabled ? Number(editBoysRequired) || 0 : 0)
    + (editGirlsEnabled ? Number(editGirlsRequired) || 0 : 0);
  const editTotalPlaces = selectedEditPlaces || (editingArea && !editingAreaHasQuotas ? editingArea.capacity : 0);

  return (
    <section className="areas-section" id="areas">
      <div className="section-heading areas-heading">
        <div className="areas-heading-title"><div className="section-kicker">CLEANING DUTY</div><h2>Cleaning locations <span className="heading-count">{areas.length}</span></h2><p>Manage student capacity and gender rules at each location.</p></div>
        <button className="button-secondary" onClick={() => { setEditingAreaId(""); setShowCreateForm(true); }} type="button"><Icon name="plus" size={16} /> New area</button>
      </div>
      <div className="areas-tools-row">
        <button className="button-secondary" disabled={!areas.length} onClick={downloadAreaLists} type="button"><Icon name="download" size={15} /> Download all area lists (Word)</button>
        <button className="button-primary" disabled={busy || !areas.length} onClick={() => setShowBalanceConfirmation(true)} type="button"><Icon name="sparkle" size={15} /> Balance student assignments</button>
        <button className="text-button area-download-settings-trigger" onClick={() => setShowDownloadSettings(true)} type="button">Document heading settings</button>
      </div>
      {balanceResult && <section aria-live="polite" className="panel area-balance-result">
        <h3>Area assignment balance</h3>
        <p>Assigned {balanceResult.assigned} of {balanceResult.eligible} eligible students. {balanceResult.unassigned.length} remain unassigned.</p>
        {balanceResult.areas.some((area) => area.openPlaces > 0) && <div>
          <strong>Open places that could not be filled</strong>
          <ul>{balanceResult.areas.filter((area) => area.openPlaces > 0).map((area) => <li key={area.id}>{area.name}: {area.openPlaces} place{area.openPlaces === 1 ? "" : "s"} open. {area.reason}</li>)}</ul>
        </div>}
        {balanceResult.unassigned.length > 0 && <div>
          <strong>Students not assigned</strong>
          <ul>{balanceResult.unassigned.map((student) => <li key={student.id}>{student.name} ({student.gender || "gender not set"} · {student.classStream || "class not set"}): {student.reason}</li>)}</ul>
        </div>}
      </section>}
      {showBalanceConfirmation && <div className="modal-backdrop" role="presentation"><section aria-labelledby="balance-areas-title" aria-modal="true" className="panel assignment-unassign-dialog" role="dialog">
        <h2 id="balance-areas-title">Balance students across areas?</h2>
        <p>This will reassign active, unblocked students across all active areas to fill compatible places. It may move students from their current areas. Gender quotas, class-stream rules, team limits, and capacity will be respected. Students without a compatible place will remain unassigned with a reason.</p>
        <div className="tool-actions"><button className="button-primary" disabled={busy} onClick={confirmBalance} type="button">{busy ? "Balancing areas…" : "Balance assignments"}</button><button className="text-button" disabled={busy} onClick={() => setShowBalanceConfirmation(false)} type="button">Cancel</button></div>
      </section></div>}
      {showDownloadSettings && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDownloadSettings(false); }} role="presentation"><section aria-labelledby="download-heading-settings-title" aria-modal="true" className="panel area-download-dialog" role="dialog">
        <div className="section-kicker">DOWNLOAD OPTIONS</div>
        <h2 id="download-heading-settings-title">Document heading settings</h2>
        <div className="area-download-settings">
          <label className="assignment-field"><span>Heading on downloaded area lists</span><textarea className="tool-select" maxLength="500" onChange={(event) => setDownloadHeading(event.target.value)} rows="3" value={downloadHeading} /></label>
          <label className="assignment-field"><span>Heading text alignment</span><select className="tool-select" onChange={(event) => setDownloadHeadingAlignment(event.target.value)} value={downloadHeadingAlignment}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
          <label className="assignment-field"><span>Logo or header image (optional, max 5 MB)</span><input accept="image/png,image/jpeg,image/gif,image/webp" onChange={selectHeaderImage} type="file" /></label>
          <label className="assignment-field"><span>Footer text (optional)</span><textarea className="tool-select" maxLength="500" onChange={(event) => setDownloadFooterText(event.target.value)} rows="3" value={downloadFooterText} /></label>
          {downloadHeaderImage && <div className="tool-actions"><span>Header image ready</span><button className="text-button" onClick={() => setDownloadHeaderImage("")} type="button">Remove image</button></div>}
        </div>
        <div className="tool-actions area-download-dialog-actions"><button className="button-primary" onClick={() => setShowDownloadSettings(false)} type="button"><Icon name="check" size={15} /> Save settings</button><button className="text-button" onClick={() => setShowDownloadSettings(false)} type="button">Cancel</button></div>
      </section></div>}
      {showCreateForm && <AreaEditorDialog
        eyebrow="NEW CLEANING AREA"
        title="Set up an area"
        titleId="create-area-title"
        description="Choose which students can work here and how many places each group has."
        nameId="new-area-name"
        name={newAreaName}
        onNameChange={setNewAreaName}
        location={newAreaLocation}
        onLocationChange={setNewAreaLocation}
        boysEnabled={boysEnabled}
        onBoysEnabledChange={(event) => { setBoysEnabled(event.target.checked); if (!event.target.checked) setBoysRequired(""); }}
        boysRequired={boysRequired}
        onBoysRequiredChange={setBoysRequired}
        girlsEnabled={girlsEnabled}
        onGirlsEnabledChange={(event) => { setGirlsEnabled(event.target.checked); if (!event.target.checked) setGirlsRequired(""); }}
        girlsRequired={girlsRequired}
        onGirlsRequiredChange={setGirlsRequired}
        totalPlaces={(boysEnabled ? Number(boysRequired) || 0 : 0) + (girlsEnabled ? Number(girlsRequired) || 0 : 0)}
        onSubmit={submitNewArea}
        onCancel={() => setShowCreateForm(false)}
        submitLabel="Create area"
        busy={busy}
        error={error}
      />}
      <div className="area-selection-actions">
        <label className="area-search search-field">
          <Icon name="search" size={15} />
          <input aria-label="Search area cards by name" onChange={(event) => updateAreaSearch(event.target.value)} placeholder="Search area cards..." type="search" value={areaSearch} />
          {areaSearch && <button aria-label="Clear area search" className="area-search-clear" onClick={() => updateAreaSearch("")} type="button"><Icon name="close" size={14} /></button>}
        </label>
        <button className="text-button" disabled={!areas.length} onClick={() => setSelectedAreaIds(selectedAreaIds.length ? [] : areas.map((area) => area.id))} type="button">{selectedAreaIds.length ? "Clear selection" : "Select all areas"}</button>
        <button className="button-secondary" disabled={!selectedAreaIds.length} onClick={() => openDeleteSelection(selectedAreaIds)} type="button"><Icon name="trash" size={14} /> Delete selected ({selectedAreaIds.length})</button>
      </div>
      {visibleAreas.length ? <div className="area-grid">{visibleAreas.map((area) => <AreaCard key={area.id} area={area} index={areas.indexOf(area)} onEdit={openEditForm} onDelete={() => area.studentCount === 0 ? onDelete([area.id], {}) : openDeleteSelection([area.id])} onSetChief={onSetChief} busy={busy} selected={selectedAreaIds.includes(area.id)} onToggleSelect={toggleAreaSelection} />)}</div>
        : areas.length > 0 && <div className="empty-table">No area cards match “{areaSearch.trim()}”.</div>}
      {editingArea && <AreaEditorDialog
        eyebrow="EDIT CLEANING AREA"
        title={`Edit ${editingArea.name}`}
        titleId="edit-area-title"
        description="Choose which students can work here and how many places each group has."
        nameId="edit-area-name"
        name={editAreaName}
        onNameChange={setEditAreaName}
        location={editAreaLocation}
        onLocationChange={setEditAreaLocation}
        boysEnabled={editBoysEnabled}
        onBoysEnabledChange={(event) => { setEditBoysEnabled(event.target.checked); if (!event.target.checked) setEditBoysRequired(""); }}
        boysRequired={editBoysRequired}
        onBoysRequiredChange={setEditBoysRequired}
        girlsEnabled={editGirlsEnabled}
        onGirlsEnabledChange={(event) => { setEditGirlsEnabled(event.target.checked); if (!event.target.checked) setEditGirlsRequired(""); }}
        girlsRequired={editGirlsRequired}
        onGirlsRequiredChange={setEditGirlsRequired}
        totalPlaces={editTotalPlaces}
        onSubmit={submitEditArea}
        onCancel={() => setEditingAreaId("")}
        submitLabel="Save changes"
        busy={busy}
        error={error}
      />}
      {deleteSelection.length > 0 && (() => {
        const selected = new Set(deleteSelection);
        const selectedAreas = areas.filter((area) => selected.has(area.id));
        const students = selectedAreas.flatMap((area) => area.students || []);
        const allUnassigned = students.length > 0 && students.every((student) => destinationByStudent[student.id] === "__unassigned__");
        return <div className="modal-backdrop" role="presentation"><section className="panel" role="dialog" aria-modal="true" aria-labelledby="delete-area-title">
        <h2 id="delete-area-title">Permanently delete {selectedAreas.length} {selectedAreas.length === 1 ? "area" : "areas"}?</h2>
        {students.length ? <>
          <p>Choose a remaining area for each student, or leave a student unassigned. Areas being deleted cannot be destinations.</p>
          {students.map((student) => <label className="assignment-field" key={student.id}><span>{student.name}</span><select className="tool-select" value={destinationByStudent[student.id] || ""} onChange={(event) => setDestinationByStudent((current) => ({ ...current, [student.id]: event.target.value }))}><option value="">Choose an available area</option>{areasThatCanReceive(student).map((area) => <option key={area.id} value={area.id}>{area.name} ({Math.max(0, area.capacity - area.studentCount)} places)</option>)}<option value="__unassigned__">Leave unassigned</option></select></label>)}
        </> : <p>The selected areas have no students. They will be permanently removed.</p>}
        <div className="tool-actions"><button className="button-primary" disabled={busy} onClick={confirmDelete} type="button">{students.length ? allUnassigned ? "Leave students unassigned and delete" : "Move students and permanently delete" : "Permanently delete areas"}</button><button className="text-button" disabled={busy} onClick={() => setDeleteSelection([])} type="button">Cancel</button></div>
      </section></div>;
      })()}
      {areas.length === 0 && <div className="empty-state"><span className="empty-icon"><Icon name="building" size={24} /></span><b>Your first area is waiting.</b><span>Create an area above to get started.</span></div>}
    </section>
  );
}
