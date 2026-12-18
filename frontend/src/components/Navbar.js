import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { downloadAreasWord, downloadStudentGroupsWord } from "../services/assignmentExport";
import { downloadStudentRoster } from "../services/studentExport";
import { downloadAllStudentFormRecords } from "../services/studentFormExport";

const pageTitles = {
  overview: "Overview",
  students: "Students",
  classes: "Classes",
  areas: "Areas",
  "auto-assignment": "Automatic Assignment Configuration",
  "table-groups": "Configure table groups",
  forms: "Custom Forms",
  reports: "Reports",
  discipline: "Discipline Management",
  attendance: "Attendance",
};

export default function Navbar({
  page,
  user,
  data,
  onSearchResult,
  onSignOut,
  signOutBusy = false,
  themeMode = "system",
  onThemeChange,
}) {
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const searchRef = useRef(null);
  const downloadsRef = useRef(null);
  const normalizedQuery = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!normalizedQuery) return [];
    const matches = (value) => String(value || "").toLowerCase().includes(normalizedQuery);
    const classes = (data?.classes || [])
      .filter((item) => matches(item.name))
      .slice(0, 3)
      .map((item) => ({
        key: `class-${item.id}`,
        label: item.name,
        detail: "Class",
        page: "classes",
        query: item.name,
      }));
    const areas = (data?.areas || [])
      .filter((item) => matches(item.name))
      .slice(0, 3)
      .map((item) => ({
        key: `area-${item.id}`,
        label: item.name,
        detail: "Cleaning area",
        page: "areas",
        query: item.name,
      }));
    const students = (data?.students || [])
      .filter((item) => matches([
        item.name,
        item.studentNumber,
        item.classLevel,
        item.classStream,
        item.gender,
        item.areaName,
      ].join(" ")))
      .slice(0, 5)
      .map((item) => ({
        key: `student-${item.id}`,
        label: item.name,
        detail: `Student · ${item.studentNumber || "No ID"} · ${item.classStream || item.classLevel || "Class not set"}`,
        page: "students",
        query: `${item.name} ${item.studentNumber || ""}`.trim(),
      }));
    return [...classes, ...areas, ...students];
  }, [data, normalizedQuery]);

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!searchRef.current?.contains(event.target)) setSearchOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  useEffect(() => {
    function closeDownloadsOnOutsideClick(event) {
      if (!downloadsRef.current?.contains(event.target)) setDownloadsOpen(false);
    }
    function closeDownloadsOnEscape(event) {
      if (event.key === "Escape") setDownloadsOpen(false);
    }
    document.addEventListener("pointerdown", closeDownloadsOnOutsideClick);
    document.addEventListener("keydown", closeDownloadsOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeDownloadsOnOutsideClick);
      document.removeEventListener("keydown", closeDownloadsOnEscape);
    };
  }, []);

  function chooseResult(result) {
    setQuery(result.label);
    setSearchOpen(false);
    onSearchResult(result);
  }

  function submitSearch(event) {
    event.preventDefault();
    if (results.length) chooseResult(results[0]);
  }

  function downloadAllTables() {
    const studentsById = new Map((data?.students || []).map((student) => [student.id, student]));
    const groups = (data?.studentTables || []).map((table) => {
      const members = (table.studentIds || []).map((id) => studentsById.get(id)).filter(Boolean);
      return {
        ...table,
        students: members,
        chiefStudentId: table.chiefStudentId || members[0]?.id || "",
      };
    });
    downloadStudentGroupsWord(groups);
    setDownloadsOpen(false);
  }

  return (
    <header className={`topbar${page === "auto-assignment" ? " assignment-topbar" : ""}`}>
      <div className="breadcrumb">Workspace <span>/</span> <b>{pageTitles[page] || pageTitles.overview}</b></div>
      {user.role === "Admin" && <form className="topbar-search" onSubmit={submitSearch} ref={searchRef} role="search">
        <Icon name="search" size={16} />
        <input
          aria-label="Search students, classes, and cleaning areas"
          onChange={(event) => {
            setQuery(event.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setSearchOpen(false);
          }}
          placeholder="Search students, classes, areas..."
          type="search"
          value={query}
        />
        {searchOpen && normalizedQuery && <div className="topbar-search-results" role="listbox">
          {results.length ? results.map((result) => (
            <button
              aria-label={`${result.label}, ${result.detail}`}
              className="topbar-search-result"
              key={result.key}
              onClick={() => chooseResult(result)}
              role="option"
              type="button"
            >
              <strong>{result.label}</strong>
              <small>{result.detail}</small>
            </button>
          )) : <p className="topbar-search-empty">No students, classes, or areas found.</p>}
        </div>}
      </form>}
      <div className="topbar-right">
        {user.role === "Admin" && <>
          <span className="live-indicator"><i /> Live data</span>
          <div ref={downloadsRef} style={{ position: "relative" }}>
          <button aria-expanded={downloadsOpen} className="button-secondary" onClick={() => setDownloadsOpen((open) => !open)} type="button"><Icon name="download" size={14} /> Downloads</button>
          {downloadsOpen && <div role="menu" aria-label="Download school data" style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, boxShadow: "0 10px 24px #142b4726", display: "grid", gap: 4, minWidth: 225, padding: 8, position: "absolute", right: 0, top: "calc(100% + 7px)", zIndex: 30 }}>
            <button className="text-button" disabled={!data?.students?.length} onClick={() => { downloadStudentRoster(data?.students || []); setDownloadsOpen(false); }} role="menuitem" style={{ padding: "8px 10px", textAlign: "left" }} type="button">Student list (CSV)</button>
            <button className="text-button" disabled={!data?.studentFormResponses?.length} onClick={() => { downloadAllStudentFormRecords(data?.students || [], data?.studentFormResponses || [], data?.studentForms || []); setDownloadsOpen(false); }} role="menuitem" style={{ padding: "8px 10px", textAlign: "left" }} type="button">Student form records (Word)</button>
            <button className="text-button" disabled={!data?.areas?.length} onClick={() => { downloadAreasWord(data?.areas || []); setDownloadsOpen(false); }} role="menuitem" style={{ padding: "8px 10px", textAlign: "left" }} type="button">Cleaning area lists (Word)</button>
            <button className="text-button" disabled={!data?.studentTables?.length} onClick={downloadAllTables} role="menuitem" style={{ padding: "8px 10px", textAlign: "left" }} type="button">Student tables (Word)</button>
          </div>}
          </div>
        </>}
        <label className="theme-picker"><span>Theme</span><select aria-label="Color theme" onChange={(event) => onThemeChange?.(event.target.value)} value={themeMode}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <button type="button" className="top-account" onClick={onSignOut} disabled={signOutBusy} title="Sign out"><span className="top-avatar">{initials}</span><span>{user.name}</span></button>
      </div>
    </header>
  );
}
