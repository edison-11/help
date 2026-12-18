import Icon from "./Icon";

export default function Sidebar({ page, studentCount, areaCount, user, onSignOut, signOutBusy = false }) {
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return (
    <aside className="sidebar">
      <a className="brand" href="#overview" aria-label="School management home">
        <span className="brand-mark"><Icon name="grid" size={22} /></span>
        <span className="brand-name">classroom<span>.</span></span>
      </a>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="navigation" aria-label="Main navigation">
        {user.role === "Admin" && (
          <a aria-current={page === "overview" ? "page" : undefined} className={`nav-link${page === "overview" ? " active" : ""}`} href="#overview"><Icon name="grid" size={18} /> Overview</a>
        )}
        {["Admin", "Teacher", "Class Teacher", "Discipline Master"].includes(user?.role) && (
          <a aria-current={page === "discipline" ? "page" : undefined} className={`nav-link${page === "discipline" ? " active" : ""}`} href="#discipline"><Icon name="report" size={18} /> Discipline Management</a>
        )}
        {["Admin", "Teacher", "Class Teacher", "Discipline Master"].includes(user?.role) && (
          <a aria-current={page === "attendance" ? "page" : undefined} className={`nav-link${page === "attendance" ? " active" : ""}`} href="#attendance"><Icon name="calendar" size={18} /> Attendance</a>
        )}
        {user.role === "Admin" && <>
        <a aria-current={page === "students" ? "page" : undefined} className={`nav-link${page === "students" ? " active" : ""}`} href="#students"><Icon name="students" size={18} /> Students {studentCount !== undefined && <span className="nav-count">{studentCount}</span>}</a>
        <a aria-current={page === "classes" ? "page" : undefined} className={`nav-link${page === "classes" ? " active" : ""}`} href="#classes"><Icon name="classes" size={18} /> Classes</a>
        <a aria-current={page === "areas" ? "page" : undefined} className={`nav-link${page === "areas" ? " active" : ""}`} href="#areas"><Icon name="building" size={18} /> Areas {areaCount !== undefined && <span className="nav-count">{areaCount}</span>}</a>
        <a aria-current={page === "auto-assignment" ? "page" : undefined} className={`nav-link${page === "auto-assignment" ? " active" : ""}`} href="#auto-assignment"><Icon name="sparkle" size={18} /> Auto Assignment</a>
        <a aria-current={page === "table-groups" ? "page" : undefined} className={`nav-link${page === "table-groups" ? " active" : ""}`} href="#table-groups"><Icon name="grid" size={18} /> Configure table groups</a>
        <a aria-current={page === "forms" ? "page" : undefined} className={`nav-link${page === "forms" ? " active" : ""}`} href="#forms"><Icon name="clipboard" size={18} /> Custom Forms</a>
        </>}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-note"><span className="online-dot" /><span><b>All caught up</b><small>Your changes save automatically.</small></span></div>
        <div className="user-card"><div className="avatar">{initials}</div><div><b>{user.name}</b><small>{user.email}</small></div><button type="button" className="user-menu" onClick={onSignOut} disabled={signOutBusy} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button></div>
      </div>
    </aside>
  );
}
