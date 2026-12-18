import { useState } from "react";
import Icon from "./Icon";
import { downloadStudentFormRecords } from "../services/studentFormExport";

function renderAnswerField(field, value, setValue) {
  const commonProps = {
    id: `record-answer-${field.id}`,
    onChange: (event) => setValue(field.id, event.target.value),
    required: field.required,
    value: value ?? "",
  };
  if (field.type === "long_text") {
    return <textarea {...commonProps} rows="3" />;
  }
  if (field.type === "dropdown" || field.type === "yes_no") {
    const options = field.type === "yes_no" ? ["Yes", "No"] : field.options;
    return <select {...commonProps}>
      <option value="">Choose an answer</option>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>;
  }
  const inputType = field.type === "date" ? "date"
    : field.type === "number" || field.type === "quantity" ? "number"
      : "text";
  return <input
    {...commonProps}
    max={field.type === "quantity" ? "100000" : undefined}
    min={field.type === "quantity" ? "0" : undefined}
    step={field.type === "quantity" ? "1" : field.type === "number" ? "any" : undefined}
    type={inputType}
  />;
}

export default function StudentFormRecordsDialog({
  student,
  forms = [],
  responses = [],
  busy = false,
  onUpdateResponse,
  onClose,
}) {
  const [editingResponseId, setEditingResponseId] = useState("");
  const [answers, setAnswers] = useState({});
  const formsById = new Map(forms.map((form) => [form.id, form]));
  const records = responses
    .filter((response) => response.studentName === student.name && formsById.has(response.formId))
    .slice()
    .sort((first, second) => second.submittedAt.localeCompare(first.submittedAt));

  function startEditing(response) {
    setEditingResponseId(response.id);
    setAnswers({ ...response.answers });
  }

  async function saveEdits(event, form, response) {
    event.preventDefault();
    const saved = await onUpdateResponse(form, response.id, {
      studentName: student.name,
      answers,
    });
    if (saved) setEditingResponseId("");
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        aria-labelledby="student-form-records-title"
        aria-modal="true"
        className="panel student-form-records-dialog"
        role="dialog"
      >
        <div className="panel-heading">
          <div>
            <div className="section-kicker">STUDENT FORM RECORDS</div>
            <h2 id="student-form-records-title">{student.name}</h2>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="button-secondary" disabled={!records.length} onClick={() => downloadStudentFormRecords(student, records, formsById)} type="button"><Icon name="download" size={14} /> Download form data</button>
            <button className="button-secondary" onClick={onClose} type="button">Close</button>
          </div>
        </div>
        {records.length ? <div className="student-form-record-list">
          {records.map((response) => {
            const form = formsById.get(response.formId);
            return <article className="student-form-record-card" key={response.id}>
              <div className="student-form-record-heading">
                <div>
                  <h3>{form.name}</h3>
                  <time dateTime={response.submittedAt}>Recorded {new Date(response.submittedAt).toLocaleString()}</time>
                </div>
                {editingResponseId !== response.id && <button
                  className="button-secondary"
                  disabled={busy}
                  onClick={() => startEditing(response)}
                  type="button"
                >
                  Edit form data
                </button>}
              </div>
              {editingResponseId === response.id ? <form onSubmit={(event) => saveEdits(event, form, response)}>
                <div className="student-form-record-fields">
                  {form.fields.map((field) => (
                    <label className="assignment-field" htmlFor={`record-answer-${field.id}`} key={field.id}>
                      <span>{field.label}{field.required ? " *" : ""}</span>
                      {renderAnswerField(
                        field,
                        answers[field.id],
                        (fieldId, value) => setAnswers((current) => ({ ...current, [fieldId]: value })),
                      )}
                    </label>
                  ))}
                </div>
                <div className="tool-actions">
                  <button className="button-primary" disabled={busy} type="submit">Save changes</button>
                  <button className="button-secondary" disabled={busy} onClick={() => setEditingResponseId("")} type="button">Cancel</button>
                </div>
              </form> : <dl className="student-form-record-answers">
                {form.fields.map((field) => (
                  <div key={field.id}>
                    <dt>{field.label}</dt>
                    <dd>{response.answers[field.id] === undefined || response.answers[field.id] === ""
                      ? "—"
                      : String(response.answers[field.id])}</dd>
                  </div>
                ))}
              </dl>}
            </article>;
          })}
        </div> : <div className="empty-table">No saved form data for this student yet.</div>}
      </section>
    </div>
  );
}
