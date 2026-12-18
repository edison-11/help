import { useEffect, useState } from "react";
import MultiSelectDropdown from "../components/MultiSelectDropdown";
import { downloadStudentGroupsWord } from "../services/assignmentExport";
import { excludeCustomTableStudents, groupStudentsByGender } from "../services/assignmentTables";

function validCount(value) {
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 && count <= 10000;
}

export default function TableGroups({
  students = [],
  studentTables = [],
  studentTableSettings = { boysPerTable: 15, girlsPerTable: 15 },
  busy = false,
  onSaveTables,
  onUpdateTable,
  onRemoveCustomTables,
  onRemoveSelectedTables,
  onRemoveTable,
  onSetTableChief,
  setError,
}) {
  const [boysPerTable, setBoysPerTable] = useState(String(studentTableSettings.boysPerTable));
  const [girlsPerTable, setGirlsPerTable] = useState(String(studentTableSettings.girlsPerTable));
  const [blockedTableTitle, setBlockedTableTitle] = useState("Blocked from cleaning");
  const [customTableTitle, setCustomTableTitle] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [editingTableId, setEditingTableId] = useState("");
  const [selectedTableIds, setSelectedTableIds] = useState([]);
  const editingTable = studentTables.find((table) => table.id === editingTableId);
  const ungroupedStudents = excludeCustomTableStudents(students, studentTables);
  const customGroups = studentTables.filter((table) => table.type === "custom");
  const customStudentIds = new Set(customGroups.flatMap((table) => table.studentIds || []));
  const blockedInGeneratedTables = students.filter((student) => student.cleaningBlocked
    && !customStudentIds.has(student.id)
    && studentTables.some((table) => table.type !== "custom" && (table.studentIds || []).includes(student.id)));
  const blockedForSpecialTable = [...new Map([
    ...ungroupedStudents.filter((student) => student.cleaningBlocked),
    ...blockedInGeneratedTables,
  ].map((student) => [student.id, student])).values()];
  const normalUngrouped = ungroupedStudents.filter((student) => !student.cleaningBlocked);
  const availableStudents = editingTable
    ? students
    : [...new Map([...ungroupedStudents, ...blockedInGeneratedTables].map((student) => [student.id, student])).values()];
  const groups = studentTables.map((table) => {
    const members = students.filter((student) => (table.studentIds || []).includes(student.id));
    return {
      ...table,
      students: members,
      chiefStudentId: table.chiefStudentId || members[0]?.id || "",
      boys: members.filter((student) => student.gender === "Male"),
      girls: members.filter((student) => student.gender === "Female"),
    };
  });
  const selectedTableSet = new Set(selectedTableIds);
  const allTablesSelected = groups.length > 0 && groups.every((group) => selectedTableSet.has(group.id));
  const missingConfiguredGender = (normalUngrouped.some((student) => student.gender === "Male") && Number(boysPerTable) === 0)
    || (normalUngrouped.some((student) => student.gender === "Female") && Number(girlsPerTable) === 0);

  useEffect(() => {
    setBoysPerTable(String(studentTableSettings.boysPerTable));
    setGirlsPerTable(String(studentTableSettings.girlsPerTable));
  }, [studentTableSettings.boysPerTable, studentTableSettings.girlsPerTable]);

  useEffect(() => {
    const ids = new Set(studentTables.map((table) => table.id));
    setSelectedTableIds((current) => current.filter((id) => ids.has(id)));
  }, [studentTables]);

  function cancelTableEdit() {
    setEditingTableId("");
    setCustomTableTitle("");
    setSelectedStudentIds([]);
  }

  async function applyConfiguration(event) {
    event.preventDefault();
    if (editingTable) return;
    const boys = Number(boysPerTable);
    const girls = Number(girlsPerTable);
    if (!validCount(boysPerTable) || !validCount(girlsPerTable) || boys + girls < 1) {
      setError("Enter whole-number boy and girl counts. Their total must be from 1 to 10,000 students per table.");
      return;
    }
    if ((normalUngrouped.some((student) => student.gender === "Male") && boys === 0)
      || (normalUngrouped.some((student) => student.gender === "Female") && girls === 0)) {
      setError("Enter a non-zero table count for every gender present in the students not already in a table.");
      return;
    }

    const normalGroups = groupStudentsByGender(normalUngrouped, boys, girls);
    const tables = normalGroups.map((group) => ({
      type: group.type,
      studentIds: group.students.map((student) => student.id),
    }));
    const blockedTitle = blockedTableTitle.trim();
    const existingBlockedGroup = customGroups.find((table) => table.name.trim().toLowerCase() === blockedTitle.toLowerCase());
    if (blockedForSpecialTable.length && !existingBlockedGroup) {
      const usedNames = new Set(groups.map((group) => group.name.trim().toLowerCase()));
      if (!blockedTitle) {
        setError("Enter a name for the blocked-student table.");
        return;
      }
      if (usedNames.has(blockedTitle.toLowerCase())) {
        setError(`A table named ${blockedTitle} already exists. Use that custom table or choose another name.`);
        return;
      }
      tables.push({
        type: "custom",
        title: blockedTitle,
        studentIds: blockedForSpecialTable.map((student) => student.id),
      });
    }

    const saved = tables.length ? await onSaveTables(tables, { boysPerTable: boys, girlsPerTable: girls }) : true;
    if (!saved) return;
    if (blockedForSpecialTable.length && existingBlockedGroup) {
      const studentIds = [...new Set([
        ...existingBlockedGroup.studentIds,
        ...blockedForSpecialTable.map((student) => student.id),
      ])];
      if (!await onUpdateTable(existingBlockedGroup, { studentIds })) return;
    }
    window.requestAnimationFrame(() => {
      document.getElementById("student-table-groups")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function saveSpecificTable(event) {
    event.preventDefault();
    const title = customTableTitle.trim();
    const studentIds = availableStudents.filter((student) => selectedStudentIds.includes(student.id)).map((student) => student.id);
    if ((!editingTable || editingTable.type === "custom") && !title) {
      setError("Enter a title for this specific table.");
      return;
    }
    if (!studentIds.length) {
      setError("Select at least one student for this table.");
      return;
    }
    const saved = editingTable
      ? await onUpdateTable(editingTable, { ...(editingTable.type === "custom" ? { title } : {}), studentIds })
      : await onSaveTables([{ type: "custom", title, studentIds }], studentTableSettings);
    if (saved) cancelTableEdit();
  }

  function editTable(table) {
    setEditingTableId(table.id);
    setCustomTableTitle(table.type === "custom" ? table.name : "");
    setSelectedStudentIds([...(table.studentIds || [])]);
    setError("");
    window.requestAnimationFrame(() => document.getElementById("student-table-configuration")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function deleteSelectedTables() {
    const tableIds = groups.filter((group) => selectedTableSet.has(group.id)).map((group) => group.id);
    if (!tableIds.length || busy) return;
    if (!window.confirm(`Delete ${tableIds.length} selected ${tableIds.length === 1 ? "table" : "tables"}? Students remain saved in the roster.`)) return;
    if (await onRemoveSelectedTables(tableIds)) {
      setSelectedTableIds([]);
      cancelTableEdit();
    }
  }

  async function deleteCustomTables() {
    if (!customGroups.length || busy) return;
    if (!window.confirm(`Delete all ${customGroups.length} custom-created tables? Students will remain saved.`)) return;
    if (await onRemoveCustomTables()) cancelTableEdit();
  }

  return <div className="table-groups-page">
    <section className="panel table-group-configuration" id="student-table-configuration">
      <div className="section-kicker">{editingTable ? "UPDATE A SAVED TABLE" : "SELECT STUDENTS FROM THE DATABASE"}</div>
      <h2>{editingTable ? `Update ${editingTable.name}` : "Create a specific table"}</h2>
      <p>{editingTable
        ? "Search the full roster and choose this table's students. Anyone selected from another table will be moved here."
        : "Choose students for a saved custom table. Students already in a table are excluded. Students blocked from cleaning assignments can still be added here."}</p>
      <form className="table-group-form" onSubmit={saveSpecificTable}>
        {(!editingTable || editingTable.type === "custom") && <label className="assignment-field table-group-title-field"><span>Specific table title</span><input maxLength="40" onChange={(event) => setCustomTableTitle(event.target.value)} placeholder="For example, Science group" required value={customTableTitle} /></label>}
        <div className="table-group-student-picker"><MultiSelectDropdown
          key={editingTableId || "create-table"}
          label="Students"
          onChange={setSelectedStudentIds}
          options={availableStudents.map((student) => {
            const currentTable = editingTable ? studentTables.find((table) => table.id !== editingTable.id && table.studentIds.includes(student.id)) : null;
            return {
              id: student.id,
              name: `${student.name} — ${student.studentNumber || "No ID"} (${student.gender || "Not specified"})${student.cleaningBlocked ? " · blocked from cleaning" : ""}${currentTable ? ` · currently in ${currentTable.name}` : ""}`,
              searchText: `${student.name} ${student.studentNumber || ""} ${student.cleaningBlocked ? "blocked from cleaning" : ""} ${currentTable?.name || ""}`,
            };
          })}
          placeholder={editingTable ? "Choose students to keep or move" : "Choose students"}
          emptyMessage={editingTable || availableStudents.length ? "No students match your search." : students.length ? "All students are already in saved tables. Edit a table to change its members." : "No students are in the roster yet."}
          selectedIds={selectedStudentIds}
        /></div>
        <div className="table-group-form-actions"><button className="button-primary" disabled={busy || !selectedStudentIds.length || ((!editingTable || editingTable.type === "custom") && !customTableTitle.trim())} type="submit">{editingTable ? "Save table changes" : "Create table from selected students"}</button>{editingTable && <button className="button-secondary" disabled={busy} onClick={cancelTableEdit} type="button">Cancel</button>}</div>
      </form>
    </section>

    <section className="panel table-group-configuration">
      <div className="section-kicker">APPEND NEW TABLES</div>
      <h2>Configure student tables</h2>
      <p>Set the maximum number of boys and girls in each table. Blocked students are collected into a named special table automatically.</p>
      <form className="table-group-form" onSubmit={applyConfiguration}>
        <label className="assignment-field table-group-size-field" htmlFor="boys-per-table"><span>Boys per table</span><input id="boys-per-table" max="10000" min="0" disabled={busy || Boolean(editingTable)} onChange={(event) => setBoysPerTable(event.target.value)} required type="number" value={boysPerTable} /></label>
        <label className="assignment-field table-group-size-field" htmlFor="girls-per-table"><span>Girls per table</span><input id="girls-per-table" max="10000" min="0" disabled={busy || Boolean(editingTable)} onChange={(event) => setGirlsPerTable(event.target.value)} required type="number" value={girlsPerTable} /></label>
        <label className="assignment-field table-group-title-field"><span>Blocked-student table name</span><input maxLength="40" disabled={busy || Boolean(editingTable)} onChange={(event) => setBlockedTableTitle(event.target.value)} placeholder="Blocked from cleaning" value={blockedTableTitle} /></label>
        <button className="button-primary" disabled={busy || Boolean(editingTable) || (!ungroupedStudents.length && !blockedInGeneratedTables.length)} type="submit">Create tables and blocked-student group</button>
      </form>
      <div className="assignment-result-counts"><span>{ungroupedStudents.length} students not yet in a table</span>{blockedInGeneratedTables.length > 0 && <span>{blockedInGeneratedTables.length} blocked students will move to a special table</span>}<span>{studentTables.length} saved {studentTables.length === 1 ? "table" : "tables"}</span></div>
      {editingTable && <div className="empty-table">Save or cancel this table update before generating more tables.</div>}
      {!editingTable && missingConfiguredGender && <div className="empty-table">Enter a non-zero count for each gender present before generating tables.</div>}
    </section>

    <section className="panel generated-assignments" id="student-table-groups" aria-live="polite">
      <div className="panel-heading"><div><div className="section-kicker">SAVED IN THE DATABASE</div><h2>Student tables</h2><div className="assignment-result-counts"><span>{students.length} students</span><span>{studentTableSettings.boysPerTable} boys + {studentTableSettings.girlsPerTable} girls per table</span><span>{groups.length} {groups.length === 1 ? "table" : "tables"}</span></div></div>
        <div className="table-group-header-actions">
          <button className="button-secondary" disabled={!groups.length} onClick={() => downloadStudentGroupsWord(groups)} type="button">Download all tables (Word)</button>
          <button className="text-button" disabled={!groups.length || busy} onClick={() => setSelectedTableIds(allTablesSelected ? [] : groups.map((group) => group.id))} type="button">{allTablesSelected ? "Clear table selection" : "Select all tables"}</button>
          <button className="button-secondary table-group-delete-all" disabled={!selectedTableIds.length || busy} onClick={deleteSelectedTables} type="button">Delete selected tables ({selectedTableIds.length})</button>
          {customGroups.length > 0 && <button className="text-button" disabled={busy} onClick={deleteCustomTables} type="button">Delete all custom tables</button>}
        </div>
      </div>
      {groups.length ? <div className="assignment-location-groups">{groups.map((group) => <article className="assignment-location-group" key={group.id}>
        <div className="table-group-card-heading">
          <label style={{ alignItems: "center", display: "flex", gap: 6 }}><input aria-label={`Select ${group.name}`} checked={selectedTableSet.has(group.id)} disabled={busy} onChange={(event) => setSelectedTableIds((current) => event.target.checked ? [...new Set([...current, group.id])] : current.filter((id) => id !== group.id))} type="checkbox" /> Select table</label>
          <h3>{group.name}<span>{group.type === "other-gender" ? "Other / unspecified gender" : group.type === "custom" ? `${group.students.length} selected students` : `${group.boys.length} boys · ${group.girls.length} girls`}</span></h3>
          <div className="table-group-card-actions"><button className="button-secondary" disabled={busy} onClick={() => editTable(group)} type="button">Edit table</button><button className="button-secondary" onClick={() => downloadStudentGroupsWord([group])} type="button">Download Word</button>{group.type === "custom" && <button className="button-secondary" disabled={busy} onClick={() => onRemoveTable(group)} type="button">Remove table</button>}</div>
        </div>
        <label className="assignment-field table-group-chief-field"><span>Table chief</span><select aria-label={`Chief for ${group.name}`} className="tool-select" disabled={busy || !group.students.length} onChange={(event) => onSetTableChief(group, event.target.value)} value={group.chiefStudentId}>{group.students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>
        {group.students.length ? <div className="table-scroll assignment-card-table-wrap"><table className="assignment-student-table"><thead><tr><th>STUDENT</th><th>STUDENT ID</th><th>CLASS</th><th>GENDER</th></tr></thead><tbody>{group.students.map((student) => <tr key={student.id}><td>{student.id === group.chiefStudentId ? <><strong>{student.name}</strong> <strong>(Chief)</strong></> : student.name}</td><td>{student.studentNumber}</td><td>{student.classStream || student.classLevel || "Class not set"}</td><td>{student.gender || "Not specified"}</td></tr>)}</tbody></table></div> : <div className="empty-table">This saved table currently has no students.</div>}
      </article>)}</div> : <div className="empty-table">No tables have been saved yet. Create a custom table or generate tables for ungrouped students.</div>}
    </section>
  </div>;
}
