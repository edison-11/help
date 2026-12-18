import Icon from "./Icon";

export default function StatisticsCard({ icon, tone, number, label, caption, tag, progress }) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span className={`stat-icon ${tone}`}><Icon name={icon} /></span>
        {tag ? <span className="stat-tag">{tag}</span> : <span className="stat-trend"><Icon name="arrow" size={14} /> Active</span>}
      </div>
      <div className="stat-number">{number}</div>
      <div className="stat-label">{label}</div>
      {progress === undefined
        ? <div className="stat-foot">{caption}</div>
        : <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.min(progress, 100)}%` }} /></div>}
    </article>
  );
}
