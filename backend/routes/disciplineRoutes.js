const express = require("express");
const { randomUUID } = require("node:crypto");
const { getPool, DEFAULT_SCHOOL_ID } = require("../config/db");
const { asyncHandler, createHttpError } = require("../middleware/validationMiddleware");
const { requireAuth, checkOrigin } = require("../services/authService");

const router = express.Router();
router.use(requireAuth, checkOrigin);

const pool = () => getPool();
const isAdmin = (user) => user?.role === "Admin";
const isDisciplineMaster = (user) => user?.role === "Discipline Master";
const isFullStaff = (user) => isAdmin(user) || isDisciplineMaster(user);
const isClassTeacher = (user) => user?.role === "Teacher" || user?.role === "Class Teacher";

const staff = (req, _res, next) => (
  isFullStaff(req.user) || isClassTeacher(req.user)
    ? next()
    : next(createHttpError(403, "Staff access required"))
);
const admin = (req, _res, next) => (
  isFullStaff(req.user)
    ? next()
    : next(createHttpError(403, "Administrator or discipline master access required"))
);
router.use(staff);

const validTerm = (term) => [1, 2, 3].includes(Number(term));

async function yearId(requested) {
  const [rows] = await pool().execute(
    `SELECT id, name FROM academic_years
     WHERE school_id = ? AND (? IS NULL OR id = ?)
     ORDER BY start_date DESC, name DESC LIMIT 1`,
    [DEFAULT_SCHOOL_ID, requested || null, requested || null],
  );
  if (!rows.length) throw createHttpError(400, "Choose a valid academic year.");
  return rows[0];
}

function applyGrade(score, gradeSettings) {
  const value = Number(score);
  const grade = gradeSettings.find((item) => value >= item.min_score && value <= item.max_score);
  return grade?.grade_name || (value < 20 ? "Attention" : value < 30 ? "Satisfactory" : value < 40 ? "Good" : "Excellent");
}

async function ensureTermScores(connection, year, classId, user) {
  const teacherClassId = isClassTeacher(user) ? user.classId : null;
  await connection.execute(
    `INSERT IGNORE INTO discipline_scores
      (id, student_id, academic_year_id, term, score, updated_at)
     SELECT UUID(), student.id, ?, term_table.term, 40, NOW(3)
     FROM students student
     JOIN classes class_record ON class_record.id = student.class_id
     CROSS JOIN (SELECT 1 AS term UNION ALL SELECT 2 UNION ALL SELECT 3) term_table
     WHERE student.school_id = ?
       AND student.status = 'Active'
       AND student.academic_year_id = ?
       AND (? IS NULL OR class_record.id = ?)
       AND (? IS NULL OR class_record.id = ?)`,
    [
      year.id,
      DEFAULT_SCHOOL_ID,
      year.id,
      classId || null,
      classId || null,
      teacherClassId,
      teacherClassId,
    ],
  );
}

async function validateClassSelection(classId, year, user) {
  if (!classId) {
    if (isClassTeacher(user)) {
      if (user.classId) return;
      throw createHttpError(403, "You are not assigned to a class.");
    }
    return;
  }
  const [rows] = await pool().execute(
    "SELECT id FROM classes WHERE id = ? AND school_id = ? AND academic_year_id = ? AND status = 'Active'",
    [classId, DEFAULT_SCHOOL_ID, year.id],
  );
  if (!rows.length) throw createHttpError(400, "Choose a class from the selected academic year.");
  if (isClassTeacher(user) && classId !== user.classId) {
    throw createHttpError(403, "You can only access your assigned class.");
  }
}

router.get("/options", asyncHandler(async (req, res) => {
  const [years] = await pool().execute(
    "SELECT id, name FROM academic_years WHERE school_id = ? ORDER BY start_date DESC, name DESC",
    [DEFAULT_SCHOOL_ID],
  );
  const [allClasses] = await pool().execute(
    "SELECT id, class_name AS name, academic_year_id AS academicYearId FROM classes WHERE school_id = ? AND status = 'Active' ORDER BY class_name",
    [DEFAULT_SCHOOL_ID],
  );
  const [offenses] = await pool().execute(
    "SELECT id, name, deduction, active FROM discipline_offenses WHERE school_id = ? ORDER BY name",
    [DEFAULT_SCHOOL_ID],
  );
  const [grades] = await pool().execute(
    "SELECT id, grade_name AS gradeName, min_score AS minScore, max_score AS maxScore, sort_order AS sortOrder FROM discipline_grade_settings WHERE school_id = ? ORDER BY sort_order",
    [DEFAULT_SCHOOL_ID],
  );
  const [school] = await pool().execute(
    "SELECT school_name FROM schools WHERE id = ?",
    [DEFAULT_SCHOOL_ID],
  );
  const classes = isClassTeacher(req.user)
    ? allClasses.filter((item) => item.id === req.user.classId)
    : allClasses;
  res.json({
    years,
    classes,
    offenses,
    grades,
    schoolName: school[0]?.school_name || "School",
    user: { id: req.user.id, name: req.user.name },
    defaultYearId: years[0]?.id || null,
  });
}));

router.get("/report", asyncHandler(async (req, res) => {
  const year = await yearId(req.query.yearId);
  const term = req.query.term ? Number(req.query.term) : 1;
  if (!validTerm(term)) throw createHttpError(400, "Choose Term 1, 2, or 3.");
  const classId = req.query.classId || null;
  await validateClassSelection(classId, year, req.user);
  if (isClassTeacher(req.user) && classId && classId !== req.user.classId) {
    throw createHttpError(403, "You can only access your assigned class.");
  }
  const teacherClassId = isClassTeacher(req.user) ? req.user.classId : null;
  await ensureTermScores(pool(), year, classId, req.user);

  const [gradeRows] = await pool().execute(
    "SELECT grade_name AS gradeName, min_score AS minScore, max_score AS maxScore FROM discipline_grade_settings WHERE school_id = ? ORDER BY sort_order",
    [DEFAULT_SCHOOL_ID],
  );
  const [rows] = await pool().execute(
    `SELECT student.id AS studentId, student.name, student.student_number AS studentNumber,
            class_record.id AS classId, class_record.class_name AS className,
            COALESCE(score.score, 40) AS score,
            COALESCE(term_scores.term1, 40) AS term1,
            COALESCE(term_scores.term2, 40) AS term2,
            COALESCE(term_scores.term3, 40) AS term3,
            COUNT(DISTINCT CASE WHEN incident.status = 'Active' THEN incident.id END) AS incidents,
            COALESCE(SUM(CASE WHEN incident.status = 'Active' THEN incident.deduction ELSE 0 END), 0) AS deducted,
            GROUP_CONCAT(DISTINCT CASE WHEN incident.status = 'Active'
              THEN CONCAT(DATE_FORMAT(incident.incident_date, '%Y-%m-%d'), ': ', incident.offense_name, ' (', incident.deduction, ')')
              END ORDER BY incident.incident_date SEPARATOR ' | ') AS history
     FROM students student
     JOIN classes class_record ON class_record.id = student.class_id
     LEFT JOIN discipline_scores score
       ON score.student_id = student.id
      AND score.academic_year_id = ?
      AND score.term = ?
     LEFT JOIN (
       SELECT student_id,
              MAX(CASE WHEN term = 1 THEN score END) AS term1,
              MAX(CASE WHEN term = 2 THEN score END) AS term2,
              MAX(CASE WHEN term = 3 THEN score END) AS term3
       FROM discipline_scores
       WHERE academic_year_id = ?
       GROUP BY student_id
     ) term_scores ON term_scores.student_id = student.id
     LEFT JOIN discipline_incidents incident
       ON incident.student_id = student.id
      AND incident.academic_year_id = ?
      AND incident.term = ?
      AND incident.status = 'Active'
     WHERE student.school_id = ?
       AND student.status = 'Active'
       AND student.academic_year_id = ?
       AND (? IS NULL OR class_record.id = ?)
       AND (? IS NULL OR class_record.id = ?)
     GROUP BY student.id, student.name, student.student_number, class_record.id,
              class_record.class_name, score.score, term_scores.term1, term_scores.term2, term_scores.term3
     ORDER BY class_record.class_name, student.name`,
    [
      year.id, term, year.id,
      year.id, term,
      DEFAULT_SCHOOL_ID, year.id,
      classId, classId,
      teacherClassId, teacherClassId,
    ],
  );
  const [terms] = await pool().execute(
    "SELECT student_id, term, score FROM discipline_scores WHERE academic_year_id = ?",
    [year.id],
  );
  let students = rows.map((row) => {
    const score = Number(row.score);
    return {
      ...row,
      term,
      score,
      term1: Number(row.term1),
      term2: Number(row.term2),
      term3: Number(row.term3),
      incidents: Number(row.incidents),
      deducted: Number(row.deducted),
      status: applyGrade(score, gradeRows.map((grade) => ({
        grade_name: grade.gradeName,
        min_score: grade.minScore,
        max_score: grade.maxScore,
      }))),
    };
  });
  if (req.query.status) {
    const status = String(req.query.status).toLowerCase();
    students = students.filter((student) => student.status.toLowerCase() === status);
  }
  res.json({
    year,
    term,
    students,
    terms: terms.map((item) => ({ studentId: item.student_id, term: Number(item.term), score: Number(item.score) })),
    totals: {
      students: students.length,
      low: students.filter((student) => student.score < 20).length,
      incidents: students.reduce((total, student) => total + student.incidents, 0),
      good: students.filter((student) => student.score >= 30).length,
    },
  });
}));

router.get("/annual-report", asyncHandler(async (req, res) => {
  const year = await yearId(req.query.yearId);
  const classId = req.query.classId || null;
  await validateClassSelection(classId, year, req.user);
  if (isClassTeacher(req.user) && classId && classId !== req.user.classId) {
    throw createHttpError(403, "You can only access your assigned class.");
  }
  const teacherClassId = isClassTeacher(req.user) ? req.user.classId : null;
  await ensureTermScores(pool(), year, classId, req.user);
  const [gradeRows] = await pool().execute(
    "SELECT grade_name AS gradeName, min_score AS minScore, max_score AS maxScore FROM discipline_grade_settings WHERE school_id = ? ORDER BY sort_order",
    [DEFAULT_SCHOOL_ID],
  );
  const [rows] = await pool().execute(
    `SELECT student.id AS studentId, student.name, student.student_number AS studentNumber,
            class_record.id AS classId, class_record.class_name AS className,
            COALESCE(MAX(CASE WHEN score.term = 1 THEN score.score END), 40) AS term1,
            COALESCE(MAX(CASE WHEN score.term = 2 THEN score.score END), 40) AS term2,
            COALESCE(MAX(CASE WHEN score.term = 3 THEN score.score END), 40) AS term3,
            COUNT(DISTINCT CASE WHEN incident.status = 'Active' THEN incident.id END) AS incidents
     FROM students student
     JOIN classes class_record ON class_record.id = student.class_id
     LEFT JOIN discipline_scores score
       ON score.student_id = student.id AND score.academic_year_id = ?
     LEFT JOIN discipline_incidents incident
       ON incident.student_id = student.id
      AND incident.academic_year_id = ?
      AND incident.status = 'Active'
     WHERE student.school_id = ?
       AND student.status = 'Active'
       AND student.academic_year_id = ?
       AND (? IS NULL OR class_record.id = ?)
       AND (? IS NULL OR class_record.id = ?)
     GROUP BY student.id, student.name, student.student_number, class_record.id, class_record.class_name
     ORDER BY class_record.class_name, student.name`,
    [
      year.id, year.id,
      DEFAULT_SCHOOL_ID, year.id,
      classId, classId,
      teacherClassId, teacherClassId,
    ],
  );
  let students = rows.map((row) => {
    const term1 = Number(row.term1);
    const term2 = Number(row.term2);
    const term3 = Number(row.term3);
    const total = term1 + term2 + term3;
    const average = Number((total / 3).toFixed(2));
    const attention = term1 < 20 || term2 < 20 || term3 < 20 || average < 20;
    const status = attention
      ? "Attention"
      : applyGrade(average, gradeRows.map((grade) => ({
        grade_name: grade.gradeName,
        min_score: grade.minScore,
        max_score: grade.maxScore,
      })));
    return {
      ...row,
      term1,
      term2,
      term3,
      total,
      average,
      incidents: Number(row.incidents),
      status,
    };
  });
  if (req.query.status) {
    const status = String(req.query.status).toLowerCase();
    students = students.filter((student) => student.status.toLowerCase() === status);
  }
  res.json({
    year,
    students,
    totals: {
      students: students.length,
      low: students.filter((student) => student.status === "Attention").length,
      incidents: students.reduce((total, student) => total + student.incidents, 0),
    },
  });
}));

router.get("/history/:studentId", asyncHandler(async (req, res) => {
  const year = await yearId(req.query.yearId);
  const [student] = await pool().execute(
    `SELECT student.id, student.name, student.student_number AS studentNumber,
            class_record.id AS classId, class_record.class_name AS className
     FROM students student
     JOIN classes class_record ON class_record.id = student.class_id
     WHERE student.id = ? AND student.school_id = ? AND student.academic_year_id = ?`,
    [req.params.studentId, DEFAULT_SCHOOL_ID, year.id],
  );
  if (!student.length || (isClassTeacher(req.user) && student[0].classId !== req.user.classId)) {
    throw createHttpError(404, "Student not found in your assigned class.");
  }
  const [scores] = await pool().execute(
    "SELECT term, score FROM discipline_scores WHERE student_id = ? AND academic_year_id = ? ORDER BY term",
    [student[0].id, year.id],
  );
  const termFilter = req.query.term ? Number(req.query.term) : null;
  if (termFilter && !validTerm(termFilter)) throw createHttpError(400, "Choose Term 1, 2, or 3.");
  const [incidents] = await pool().execute(
    `SELECT incident.*, user.name AS recordedBy
     FROM discipline_incidents incident
     JOIN workspace_users user ON user.id = incident.recorded_by
     WHERE incident.student_id = ?
       AND incident.academic_year_id = ?
       AND (? IS NULL OR incident.term = ?)
     ORDER BY incident.incident_date DESC, incident.created_at DESC`,
    [student[0].id, year.id, termFilter, termFilter],
  );
  for (const incident of incidents) {
    const [audit] = await pool().execute(
      `SELECT audit.action, audit.before_json AS beforeJson, audit.after_json AS afterJson,
              audit.created_at AS createdAt, actor.name AS actor
       FROM discipline_audit audit
       JOIN workspace_users actor ON actor.id = audit.actor_id
       WHERE audit.incident_id = ?
       ORDER BY audit.created_at`,
      [incident.id],
    );
    incident.audit = audit;
  }
  res.json({ student: student[0], year, scores, incidents });
}));

router.post("/offenses", admin, asyncHandler(async (req, res) => {
  const name = String(req.body.name || "").trim();
  const deduction = Number(req.body.deduction);
  if (!name || name.length > 100) throw createHttpError(400, "Enter an offense name of no more than 100 characters.");
  if (!Number.isInteger(deduction) || deduction < 1 || deduction > 40) {
    throw createHttpError(400, "Deduction must be from 1 to 40.");
  }
  const id = randomUUID();
  await pool().execute(
    "INSERT INTO discipline_offenses(id, school_id, name, deduction, created_at) VALUES(?, ?, ?, ?, NOW(3))",
    [id, DEFAULT_SCHOOL_ID, name, deduction],
  );
  res.status(201).json({ id, name, deduction, active: true });
}));

router.patch("/offenses/:id", admin, asyncHandler(async (req, res) => {
  const deduction = Number(req.body.deduction);
  const name = req.body.name === undefined ? null : String(req.body.name).trim();
  if (!Number.isInteger(deduction) || deduction < 1 || deduction > 40) {
    throw createHttpError(400, "Deduction must be from 1 to 40.");
  }
  if (name !== null && (!name || name.length > 100)) {
    throw createHttpError(400, "Enter an offense name of no more than 100 characters.");
  }
  const [result] = name === null
    ? await pool().execute(
      "UPDATE discipline_offenses SET deduction = ?, active = ? WHERE id = ? AND school_id = ?",
      [deduction, req.body.active === false ? false : true, req.params.id, DEFAULT_SCHOOL_ID],
    )
    : await pool().execute(
      "UPDATE discipline_offenses SET name = ?, deduction = ?, active = ? WHERE id = ? AND school_id = ?",
      [name, deduction, req.body.active === false ? false : true, req.params.id, DEFAULT_SCHOOL_ID],
    );
  if (!result.affectedRows) throw createHttpError(404, "Offense not found.");
  res.json({ ok: true });
}));

router.put("/grade-settings", admin, asyncHandler(async (req, res) => {
  if (!Array.isArray(req.body.grades) || req.body.grades.length === 0) {
    throw createHttpError(400, "Provide at least one discipline grade.");
  }
  const grades = req.body.grades.map((grade, index) => ({
    name: String(grade.name || "").trim(),
    min: Number(grade.min),
    max: Number(grade.max),
    sort: index + 1,
  }));
  if (grades.some((grade) => !grade.name || !Number.isInteger(grade.min) || !Number.isInteger(grade.max)
    || grade.min < 0 || grade.max > 40 || grade.min > grade.max)) {
    throw createHttpError(400, "Each grade requires a valid name and mark range from 0 to 40.");
  }
  for (const grade of grades) {
    await pool().execute(
      `INSERT INTO discipline_grade_settings
       (id, school_id, grade_name, min_score, max_score, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE grade_name = VALUES(grade_name),
                               min_score = VALUES(min_score),
                               max_score = VALUES(max_score),
                               sort_order = VALUES(sort_order)`,
      [randomUUID(), DEFAULT_SCHOOL_ID, grade.name, grade.min, grade.max, grade.sort],
    );
  }
  res.json({ ok: true });
}));

router.post("/incidents", asyncHandler(async (req, res) => {
  const {
    id: suppliedId,
    studentId,
    classId,
    yearId: requestedYear,
    term: rawTerm,
    offenseId,
    description,
    comments,
    incidentDate,
  } = req.body;
  const term = Number(rawTerm);
  if (!validTerm(term) || !studentId || !classId
    || !/^\d{4}-\d{2}-\d{2}$/.test(String(incidentDate || ""))
    || !String(description || "").trim()) {
    throw createHttpError(400, "Complete the incident details and choose a valid term.");
  }
  if (isClassTeacher(req.user) && classId !== req.user.classId) {
    throw createHttpError(403, "You can only record incidents for your assigned class.");
  }
  const year = await yearId(requestedYear);
  const connection = await pool().getConnection();
  const id = suppliedId || randomUUID();
  try {
    await connection.beginTransaction();
    const [students] = await connection.execute(
      `SELECT student.id
       FROM students student
       JOIN classes class_record ON class_record.id = student.class_id
       WHERE student.id = ? AND student.class_id = ? AND student.school_id = ?
         AND student.academic_year_id = ? AND class_record.academic_year_id = ?
         AND student.status = 'Active'
       FOR UPDATE`,
      [studentId, classId, DEFAULT_SCHOOL_ID, year.id, year.id],
    );
    if (!students.length) throw createHttpError(400, "Student must belong to the selected class and academic year.");
    const [duplicate] = await connection.execute(
      "SELECT id FROM discipline_incidents WHERE id = ?",
      [id],
    );
    if (duplicate.length) {
      await connection.commit();
      return res.json({ id, duplicate: true });
    }
    const [offenses] = await connection.execute(
      "SELECT name, deduction FROM discipline_offenses WHERE id = ? AND school_id = ? AND active = TRUE",
      [offenseId, DEFAULT_SCHOOL_ID],
    );
    if (!offenses.length) throw createHttpError(400, "Choose an active offense type.");
    const points = Number(offenses[0].deduction);
    await connection.execute(
      `INSERT INTO discipline_scores
       (id, student_id, academic_year_id, term, score, updated_at)
       VALUES (?, ?, ?, ?, 40, NOW(3))
       ON DUPLICATE KEY UPDATE id = id`,
      [randomUUID(), studentId, year.id, term],
    );
    const [scoreRows] = await connection.execute(
      "SELECT score FROM discipline_scores WHERE student_id = ? AND academic_year_id = ? AND term = ? FOR UPDATE",
      [studentId, year.id, term],
    );
    const previous = Number(scoreRows[0].score);
    if (points > previous) throw createHttpError(400, "Deduction exceeds the student's remaining discipline marks.");
    const remaining = previous - points;
    await connection.execute(
      "UPDATE discipline_scores SET score = ?, updated_at = NOW(3) WHERE student_id = ? AND academic_year_id = ? AND term = ?",
      [remaining, studentId, year.id, term],
    );
    await connection.execute(
      `INSERT INTO discipline_incidents
       (id, student_id, class_id, academic_year_id, term, offense_id, offense_name, description,
        comments, incident_date, deduction, recorded_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3))`,
      [
        id, studentId, classId, year.id, term, offenseId, offenses[0].name,
        String(description).trim(), String(comments || "").trim(), incidentDate,
        points, req.user.id,
      ],
    );
    await connection.execute(
      `INSERT INTO discipline_audit
       (id, incident_id, actor_id, action, before_json, after_json, created_at)
       VALUES (?, ?, ?, 'create', ?, ?, NOW(3))`,
      [
        randomUUID(), id, req.user.id,
        JSON.stringify({ score: previous }),
        JSON.stringify({ score: remaining, deduction: points }),
      ],
    );
    await connection.commit();
    res.status(201).json({ id, previous, deducted: points, remaining });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.post("/incidents/:id/reverse", admin, asyncHandler(async (req, res) => {
  const connection = await pool().getConnection();
  try {
    await connection.beginTransaction();
    const [items] = await connection.execute(
      "SELECT * FROM discipline_incidents WHERE id = ? FOR UPDATE",
      [req.params.id],
    );
    if (!items.length) throw createHttpError(404, "Incident not found.");
    const incident = items[0];
    if (incident.status !== "Active") throw createHttpError(409, "Incident is already reversed.");
    const [scoreRows] = await connection.execute(
      "SELECT score FROM discipline_scores WHERE student_id = ? AND academic_year_id = ? AND term = ? FOR UPDATE",
      [incident.student_id, incident.academic_year_id, incident.term],
    );
    if (!scoreRows.length) throw createHttpError(404, "Discipline score not found.");
    const previous = Number(scoreRows[0].score);
    const remaining = Math.min(40, previous + Number(incident.deduction));
    await connection.execute(
      "UPDATE discipline_scores SET score = ?, updated_at = NOW(3) WHERE student_id = ? AND academic_year_id = ? AND term = ?",
      [remaining, incident.student_id, incident.academic_year_id, incident.term],
    );
    await connection.execute(
      "UPDATE discipline_incidents SET status = 'Reversed', updated_at = NOW(3) WHERE id = ?",
      [incident.id],
    );
    await connection.execute(
      `INSERT INTO discipline_audit
       (id, incident_id, actor_id, action, before_json, after_json, created_at)
       VALUES (?, ?, ?, 'reverse', ?, ?, NOW(3))`,
      [
        randomUUID(), incident.id, req.user.id,
        JSON.stringify({ score: previous, status: "Active" }),
        JSON.stringify({
          score: remaining,
          status: "Reversed",
          reason: String(req.body.reason || "").slice(0, 500),
        }),
      ],
    );
    await connection.commit();
    res.json({ previous, remaining });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

module.exports = router;
