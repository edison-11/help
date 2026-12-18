import { useEffect, useState } from "react";
import Icon from "./components/Icon";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Attendance from "./pages/Attendance";
import Discipline from "./pages/Discipline";
import { useAuth } from "./components/AuthContext";

const pages = ["overview", "students", "classes", "areas", "auto-assignment", "table-groups", "forms", "reports", "discipline", "attendance"];

function readPageFromHash() {
  const page = window.location.hash.slice(1);
  return pages.includes(page) ? page : "overview";
}

export default function App() {
  const { user, status, error, login, logout, retry } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [page, setPage] = useState(readPageFromHash);
  const [searchRequest, setSearchRequest] = useState(null);
  const [gateError, setGateError] = useState("");
  const [gateBusy, setGateBusy] = useState(false);
  const [credentials, setCredentials] = useState({ identifier: "", password: "" });
  const [themeMode, setThemeMode] = useState(() => {
    const savedTheme = window.localStorage.getItem("sms-theme-mode");
    return ["system", "light", "dark"].includes(savedTheme) ? savedTheme : "system";
  });

  useEffect(() => {
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark = themeMode === "dark" || (themeMode === "system" && systemTheme.matches);
      document.body.classList.toggle("theme-dark", dark);
    };
    applyTheme();
    window.localStorage.setItem("sms-theme-mode", themeMode);
    systemTheme.addEventListener("change", applyTheme);
    return () => systemTheme.removeEventListener("change", applyTheme);
  }, [themeMode]);

  useEffect(() => {
    function updateRoute() {
      setPage(readPageFromHash());
    }

    if (!window.location.hash) {
      window.history.replaceState(null, "", "#overview");
    }
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);

  async function signIn(event) {
    event.preventDefault();
    setGateBusy(true);
    setGateError("");
    try {
      await login(credentials);
      setCredentials({ identifier: "", password: "" });
    } catch (problem) {
      setGateError(problem.message);
    } finally {
      setGateBusy(false);
    }
  }

  async function signOut() {
    setGateBusy(true);
    setGateError("");
    try {
      await logout();
    } catch (problem) {
      setGateError(problem.message);
    } finally {
      setGateBusy(false);
    }
  }

  function openSearchResult(result) {
    setSearchRequest(result);
    if (window.location.hash !== `#${result.page}`) {
      window.location.hash = result.page;
    }
  }

  if (status === "loading") {
    return <main className="app-auth-gate"><div className="app-auth-gate-card"><div className="app-auth-gate-brand"><span><Icon name="grid" size={24} /></span><div>school<span>.</span></div></div><p className="app-auth-gate-loading">Checking your access…</p></div></main>;
  }

  if (status === "error") {
    return <main className="app-auth-gate"><div className="app-auth-gate-card"><div className="app-auth-gate-brand"><span><Icon name="grid" size={24} /></span><div>school<span>.</span></div></div><div className="app-auth-gate-heading"><h1>Workspace unavailable.</h1><p>{error || "The workspace server could not be reached."}</p></div><div className="app-auth-gate-actions"><button type="button" className="app-primary-button" onClick={retry}>Try again</button></div></div></main>;
  }

  const disciplineAccess = page === "discipline"
    && ["Admin", "Teacher", "Class Teacher", "Discipline Master"].includes(user?.role);
  const attendanceAccess = page === "attendance"
    && ["Admin", "Teacher", "Class Teacher", "Discipline Master"].includes(user?.role);
  if (!user || user.role !== "Admin" && !disciplineAccess && !attendanceAccess) {
    return <main className="app-auth-gate">
      <section className="app-auth-gate-card" aria-labelledby="cleaning-sign-in-title">
        <div className="app-auth-gate-brand"><span><Icon name="grid" size={24} /></span><div>school<span>.</span></div></div>
        <div className="app-auth-gate-heading"><div className="app-auth-gate-eyebrow">ADMINISTRATOR ACCESS</div><h1 id="cleaning-sign-in-title">{user ? "Administrator sign-in required." : "Sign in to your workspace."}</h1><p>{user ? `You are signed in as ${user.name} (${user.role}). Cleaning and roster tools require an administrator account.` : "Manage students, attendance, cleaning locations, automatic assignments, and reports."}</p></div>
        {gateError && <div className="app-auth-gate-error" role="alert">{gateError}</div>}
        <form className="app-auth-gate-form" onSubmit={signIn}>
          <label><span>Username or email</span><input type="text" name="identifier" autoComplete="username" value={credentials.identifier} onChange={(event) => setCredentials((current) => ({ ...current, identifier: event.target.value }))} placeholder="admin or admin@school.local" required disabled={gateBusy} /></label>
          <label><span>Password</span><input type="password" name="password" autoComplete="current-password" value={credentials.password} onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))} placeholder="Enter your password" required disabled={gateBusy} /></label>
          <button type="submit" className="app-primary-button" disabled={gateBusy}>{gateBusy ? "Signing in…" : "Sign in"}</button>
        </form>
        <div className="app-auth-gate-links">{user && <button type="button" onClick={signOut} disabled={gateBusy}>Sign out {user.name}</button>}</div>
      </section>
      <aside className="app-auth-gate-aside"><div className="app-auth-gate-eyebrow">SCHOOL WORKSPACE</div><h2>Keep the school day moving.</h2><p>Manage student records, attendance, cleaning locations, and weekly assignments in one secure workspace.</p><ul><li><Icon name="students" size={19} /> Upload and maintain student lists</li><li><Icon name="sparkle" size={19} /> Assign cleaning locations automatically</li><li><Icon name="calendar" size={19} /> Record and report class attendance</li><li><Icon name="shield" size={19} /> Protect school records with secure access</li></ul></aside>
    </main>;
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} studentCount={dashboard?.totals.students} areaCount={dashboard?.totals.areas} user={user} onSignOut={signOut} signOutBusy={gateBusy} />
      <main className="main-content">
        <Navbar page={page} user={user} data={dashboard} onSearchResult={openSearchResult} onSignOut={signOut} signOutBusy={gateBusy} themeMode={themeMode} onThemeChange={setThemeMode} />
        {attendanceAccess
          ? <Attendance user={user} />
          : disciplineAccess
            ? <Discipline user={user} />
            : <Dashboard page={page} onDataChange={setDashboard} searchRequest={searchRequest} />}
      </main>
    </div>
  );
}
