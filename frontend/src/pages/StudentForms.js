import { useEffect, useState } from "react";
import SearchableSelect from "../components/SearchableSelect";

let draftFieldNumber = 0;

function createDraftField() {
  draftFieldNumber += 1;
  return {
    key: `question-${draftFieldNumber}`,
    label: "",
    type: "short_text",
    required: false,
    defaultValue: "",
    optionsText: "",
  };
}

function defaultAnswers(form) {
  return Object.fromEntries((form?.fields || []).map((field) => [field.id, field.defaultValue || ""]));
}

function answerLabel(field, answer) {
  if (answer === undefined || answer === "") return "—";
  if (field.type === "yes_no") return answer;
  return String(answer);
}

export default function StudentForms({
  students = [],
  forms = [],
  responses = [],
  busy = false,
  onCreateForm,
  onSaveResponse,
  onRemoveForm,
  setError,
}) {
  const [formName, setFormName] = useState("");
  const [description, setDescription] = useState("");
  const [draftFields, setDraftFields] = useState(() => [createDraftField()]);
  const [showFormBuilder, setShowFormBuilder] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [answers, setAnswers] = useState({});
  const selectedForm = forms[forms.length - 1] || null;
  const selectedStudent = students.find((student) => student.id === selectedStudentId);
  const formResponses = selectedForm
    ? responses.filter((response) => response.formId === selectedForm.id).slice().reverse()
    : [];
  const orderedStudents = students.slice().sort((first, second) =>
    first.name.localeCompare(second.name) || (first.studentNumber || "").localeCompare(second.studentNumber || ""));

  useEffect(() => {
    setAnswers(defaultAnswers(selectedForm));
    setSelectedStudentId("");
  }, [selectedForm?.id]);

  function updateDraftField(key, updates) {
    setDraftFields((current) => current.map((field) =>
      field.key === key ? { ...field, ...updates } : field));
  }

  function renderDefaultEditor(field) {
    const changeDefault = (event) => updateDraftField(field.key, { defaultValue: event.target.value });
    const choices = field.type === "yes_no"
      ? ["Yes", "No"]
      : String(field.optionsText || "").split(/\r?\n/).map((option) => option.trim()).filter(Boolean);

    if (field.type === "dropdown" || field.type === "yes_no") {
      return <select onChange={changeDefault} value={field.defaultValue}>
        <option value="">No default answer</option>
        {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
      </select>;
    }
    if (field.type === "long_text") {
      return <textarea
        maxLength="10000"
        onChange={changeDefault}
        placeholder="No default answer"
        rows="2"
        value={field.defaultValue || ""}
      />;
    }
    const inputType = field.type === "date" ? "date"
      : field.type === "quantity" || field.type === "number" ? "number"
        : "text";
    return <input
      max={field.type === "quantity" ? "100000" : undefined}
      maxLength={field.type === "short_text" ? "500" : undefined}
      min={field.type === "quantity" ? "0" : undefined}
      onChange={changeDefault}
      placeholder="No default answer"
      step={field.type === "quantity" ? "1" : field.type === "number" ? "any" : undefined}
      type={inputType}
      value={field.defaultValue || ""}
    />;
  }

  function useMaterialsTemplate() {
    setFormName("School materials check-in");
    setDescription("Record the materials a student brings to school.");
    setDraftFields([
      { ...createDraftField(), label: "Material name", type: "short_text", required: true, defaultValue: "Pen" },
      { ...createDraftField(), label: "Number of pens", type: "quantity", required: true },
      { ...createDraftField(), label: "Number of soaps", type: "quantity", required: true },
      { ...createDraftField(), label: "Number of books/notebooks", type: "quantity", required: true },
      { ...createDraftField(), label: "Other material name", type: "short_text" },
      { ...createDraftField(), label: "Quantity of other material", type: "quantity" },
    ]);
  }

  function startNewForm() {
    setFormName("");
    setDescription("");
    setDraftFields([createDraftField()]);
    setShowFormBuilder(true);
  }

  async function createForm(event) {
    event.preventDefault();
    const fields = draftFields.map((field) => ({
      label: field.label.trim(),
      type: field.type,
      required: field.required,
      defaultValue: String(field.defaultValue || "").trim(),
      options: field.type === "dropdown"
        ? String(field.optionsText || "").split(/\r?\n/).map((option) => option.trim()).filter(Boolean)
        : [],
    }));
    if (fields.some((field) => !field.label)) {
      setError("Enter a question label for every custom field.");
      return;
    }
    if (fields.some((field) => field.type === "dropdown" && field.options.length < 2)) {
      setError("Add at least two choices to every dropdown field.");
      return;
    }
    const saved = await onCreateForm({ name: formName, description, fields });
    if (saved) {
      setFormName("");
      setDescription("");
      setDraftFields([createDraftField()]);
      setShowFormBuilder(false);
    }
  }

  async function submitResponse(event) {
    event.preventDefault();
    if (!selectedForm || !selectedStudent) {
      setError("Choose a form and a student before saving a response.");
      return;
    }
    const saved = await onSaveResponse(selectedForm.id, {
      studentName: selectedStudent.name,
      answers,
    });
    if (saved) {
      setAnswers(defaultAnswers(selectedForm));
      setSelectedStudentId("");
    }
  }

  async function deleteForm() {
    if (!selectedForm || !window.confirm(`Delete "${selectedForm.name}" and all its saved responses?`)) return;
    await onRemoveForm(selectedForm);
  }

  function renderQuestion(field) {
    const value = answers[field.id] || "";
    if (field.type === "long_text") {
      return <textarea
        id={`answer-${field.id}`}
        onChange={(event) => setAnswers((current) => ({ ...current, [field.id]: event.target.value }))}
        required={field.required}
        rows="3"
        value={value}
      />;
    }
    if (field.type === "dropdown" || field.type === "yes_no") {
      const options = field.type === "yes_no" ? ["Yes", "No"] : field.options;
      return <select
        id={`answer-${field.id}`}
        onChange={(event) => setAnswers((current) => ({ ...current, [field.id]: event.target.value }))}
        required={field.required}
        value={value}
      >
        <option value="">Choose an answer</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>;
    }
    const inputType = field.type === "number" || field.type === "quantity" || field.type === "date"
      ? field.type === "quantity" ? "number" : field.type
      : "text";
    return <input
      id={`answer-${field.id}`}
      max={field.type === "quantity" ? "100000" : undefined}
      min={field.type === "quantity" ? "0" : undefined}
      onChange={(event) => setAnswers((current) => ({ ...current, [field.id]: event.target.value }))}
      required={field.required}
      step={field.type === "number" ? "any" : field.type === "quantity" ? "1" : undefined}
      type={inputType}
      value={value}
    />;
  }

  return (
    <div className="custom-forms-page">
      <section className="panel custom-form-overview">
        <div>
          <div className="section-kicker">LATEST SAVED FORM</div>
          <h2>{selectedForm?.name || "No saved forms yet"}</h2>
          <p>{selectedForm?.description || "Create a form to collect student information and responses."}</p>
        </div>
        {!showFormBuilder && <button className="button-primary" disabled={busy} onClick={startNewForm} type="button">
          Create new form
        </button>}
      </section>

      {showFormBuilder && <section className="panel custom-form-builder">
        <div className="section-kicker">BUILD A REUSABLE FORM</div>
        <h2>Create a custom form</h2>
        <p>Choose your own question labels and types. Dropdown questions can have your own choices.</p>
        <form onSubmit={createForm}>
          <div className="custom-form-builder-meta">
            <label className="assignment-field">
              <span>Form name</span>
              <input maxLength="120" onChange={(event) => setFormName(event.target.value)} required value={formName} />
            </label>
            <label className="assignment-field">
              <span>Description (optional)</span>
              <input maxLength="1000" onChange={(event) => setDescription(event.target.value)} value={description} />
            </label>
          </div>
          <div className="custom-form-template-row">
            <button className="button-secondary" onClick={useMaterialsTemplate} type="button">
              Use school materials template
            </button>
            <span>Prefills Pen, with quantity fields for pens, soap, books/notebooks, and other materials.</span>
          </div>
          <div className="custom-form-questions">
            {draftFields.map((field, index) => (
              <article className="custom-form-question" key={field.key}>
                <div className="custom-form-question-heading">
                  <h3>Question {index + 1}</h3>
                  <button
                    className="text-button"
                    disabled={draftFields.length === 1}
                    onClick={() => setDraftFields((current) => current.filter((item) => item.key !== field.key))}
                    type="button"
                  >
                    Remove question
                  </button>
                </div>
                <div className="custom-form-question-grid">
                  <label className="assignment-field">
                    <span>Question label</span>
                    <input
                      maxLength="160"
                      onChange={(event) => updateDraftField(field.key, { label: event.target.value })}
                      placeholder="What information do you need?"
                      required
                      value={field.label}
                    />
                  </label>
                  {field.type === "dropdown" && <label className="assignment-field custom-form-dropdown-options">
                    <span>Dropdown choices (one per line)</span>
                    <textarea
                      onChange={(event) => {
                        const optionsText = event.target.value;
                        const options = String(optionsText || "").split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
                        updateDraftField(field.key, {
                          optionsText,
                          defaultValue: options.includes(field.defaultValue) ? field.defaultValue : "",
                        });
                      }}
                      placeholder={"Option 1\nOption 2"}
                      required
                      rows="3"
                      value={field.optionsText || ""}
                    />
                  </label>}
                  <label className="assignment-field">
                    <span>Default answer (optional)</span>
                    {renderDefaultEditor(field)}
                  </label>
                  <label className="custom-form-required">
                    <input
                      checked={field.required}
                      onChange={(event) => updateDraftField(field.key, { required: event.target.checked })}
                      type="checkbox"
                    />
                    Required question
                  </label>
                </div>
              </article>
            ))}
          </div>
          <div className="tool-actions">
            <button className="button-secondary" disabled={busy} onClick={() => setShowFormBuilder(false)} type="button">
              Cancel
            </button>
            <button className="button-secondary" onClick={() => setDraftFields((current) => [...current, createDraftField()])} type="button">
              Add custom question
            </button>
            <button className="button-primary" disabled={busy || !formName.trim()} type="submit">
              Save form
            </button>
          </div>
        </form>
      </section>}

      <section className="panel custom-form-responder">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">SAVE A STUDENT RESPONSE</div>
            <h2>Fill out the latest form</h2>
          </div>
          {selectedForm && <button className="button-secondary" disabled={busy} onClick={deleteForm} type="button">Delete form</button>}
        </div>
        {!selectedForm ? <div className="empty-table">Create and save a form before entering student responses.</div>
          : <>
            {selectedForm.description && <p className="custom-form-description">{selectedForm.description}</p>}
            <form className="custom-form-response-form" onSubmit={submitResponse}>
              <SearchableSelect
                label="Select student name"
                onChange={setSelectedStudentId}
                options={orderedStudents.map((student) => ({
                  id: student.id,
                  name: `${student.name} · ${student.studentNumber || "No ID"}`,
                }))}
                placeholder="Choose a student"
                value={selectedStudentId}
              />
              <div className="custom-form-response-fields">
                {selectedForm.fields.map((field) => (
                  <label className="assignment-field" htmlFor={`answer-${field.id}`} key={field.id}>
                    <span>{field.label}{field.required ? " *" : ""}</span>
                    {renderQuestion(field)}
                  </label>
                ))}
              </div>
              <p className="custom-form-storage-note">Responses save the selected student’s name only, not their student ID.</p>
              <button className="button-primary" disabled={busy || !orderedStudents.length} type="submit">Save student response</button>
            </form>
          </>}
        {!orderedStudents.length && selectedForm && <div className="empty-table">Add students to the roster before saving responses.</div>}
      </section>

      <section className="panel custom-form-history">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">SAVED IN THE DATABASE</div>
            <h2>Response history</h2>
          </div>
          <span className="assignment-result-counts"><span>{formResponses.length} saved responses</span></span>
        </div>
        {!selectedForm ? <div className="empty-table">Save a form to start collecting responses.</div>
          : formResponses.length ? <div className="custom-form-response-list">
            {formResponses.map((response) => (
              <details className="custom-form-response-item" key={response.id}>
                <summary>
                  <strong>{response.studentName}</strong>
                  <span>{new Date(response.submittedAt).toLocaleString()}</span>
                </summary>
                <dl>
                  {selectedForm.fields.map((field) => (
                    <div key={field.id}>
                      <dt>{field.label}</dt>
                      <dd>{answerLabel(field, response.answers[field.id])}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          </div> : <div className="empty-table">No responses have been saved for this form yet.</div>}
      </section>
    </div>
  );
}
