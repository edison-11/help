import { useState } from "react";
import Icon from "../components/Icon";
import { downloadAreaAssignments, downloadReport } from "../services/api";

export default function Reports({ setError, setNotice }) {
  const [reportClass, setReportClass] = useState("ALL");
  const [reportGender, setReportGender] = useState("ALL");
  const [busy, setBusy] = useState("");

  async function generateReport() {
    setBusy("report");
    setError("");
    setNotice("");
    try {
      await downloadReport(reportClass, reportGender);
      setNotice("Your class and area report has been downloaded.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy("");
    }
  }

  async function generateAreaAssignments() {
    setBusy("areas");
    setError("");
    setNotice("");
    try {
      await downloadAreaAssignments();
      setNotice("The area assignment list has been downloaded.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <article className="panel tool-panel report-panel" id="reports">
      <div className="tool-title"><span className="tool-icon report-icon"><Icon name="report" size={18} /></span><div><div className="section-kicker">STUDENT DISTRIBUTION</div><h2>Generate a report</h2></div></div>
      <p className="settings-description">Choose a class and gender to download matching student totals, area distribution, capacity, and assignments.</p>
      <label className="setting-label" htmlFor="report-class">Report class</label>
      <select className="tool-select" id="report-class" value={reportClass} onChange={(event) => setReportClass(event.target.value)}><option value="ALL">All classes</option><option value="L3">L3</option><option value="L4">L4</option><option value="L5">L5</option></select>
      <label className="setting-label" htmlFor="report-gender">Report gender</label>
      <select className="tool-select" id="report-gender" value={reportGender} onChange={(event) => setReportGender(event.target.value)}><option value="ALL">All genders</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option><option value="Not specified">Not specified</option></select>
      <button className="button-primary report-button" type="button" onClick={generateReport} disabled={Boolean(busy)}><Icon name="report" size={15} /> {busy === "report" ? "Preparing report…" : "Download CSV report"}</button>
      <p className="settings-description">Download every cleaning area with its assigned students, class, and capacity.</p>
      <button className="button-secondary report-button" type="button" onClick={generateAreaAssignments} disabled={Boolean(busy)}><Icon name="report" size={15} /> {busy === "areas" ? "Preparing list…" : "Download area assignment list"}</button>
    </article>
  );
}
