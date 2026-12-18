const express = require("express");
const { randomUUID } = require("node:crypto");
const { DEFAULT_SCHOOL_ID, getPool } = require("../config/db");
const { asyncHandler, createHttpError } = require("../middleware/validationMiddleware");
const { requireAuth, checkOrigin } = require("../services/authService");
const {
  validateAttendanceDate,
  validateAttendanceEntries,
  validateAttendanceRange,
} = require("../services/attendanceValidation");

const router = express.Router();
const pool = () => getPool();
const isClassTeacher = (user) => ["Teacher", "Class Teacher"].includes(user?.role);
const allowedRoles = new Set(["Admin", "Teacher", "Class Teacher", "Discipline Master"]);

router.use(requireAuth, checkOrigin, (request, _response, next) => {
  if (!allowedRoles.has(request.user?.role)) {
    return next(createHttpError(403, "Staff access required."));
  }
  return next();
});

async function getYear(requestedYearId) {
  const [rows] = await pool().execute(
    `SELECT id, name FROM academic_years
     WHERE school_id = ? AND (? IS NULL OR id = ?)
     ORDER BY start_date DESC, name DESC LIMIT 1`,
    [DEFAULT_SCHOOL_ID, requestedYearId || null, requestedYearId || null],
  );
  if (!rows.length) throw createHttpError(400, "Choose a valid academic year.");
  return rows[0];
}

async function getClass(classId, year, user) {
  if (!classId) throw createHttpError(400, "Choose a class.");
  if (isClassTeacher(user) && (!user.classId || classId !== user.classId)) {
    throw createHttpError(403, "You can only access your assigned class.");
  }
  const [rows] = await pool().execute(
    `SELECT id, class_name AS name, academic_year_id AS academicYearId
     FROM classes
     WHERE id = ? AND school_id = ? AND academic_year_id = ? AND status = 'Active'`,
    [classId, DEFAULT_SCHOOL_ID, year.id],
  );
  if (!rows.length) throw createHttpError(400, "Choose a class from the selected academic year.");
  return rows[0];
}

async function getSelection(yearId, classId, user) {
  const year = await getYear(yearId);
  const selectedClass = await getClass(classId, year, user);
  return { year, selectedClass };
}

router.get("/options", asyncHandler(async (request, response) => {
  const [years] = await pool().execute(
    `SELECT id, name FROM academic_years
     WHERE school_id = ? ORDER BY start_date DESC, name DESC`,
    [DEFAULT_SCHOOL_ID],
  );
  const [settings] = await pool().execute(
    "SELECT active_academic_year_id AS activeYearId FROM app_settings WHERE id = 1",
  );
  const [allClasses] = await pool().execute(
    `SELECT class_record.id, class_record.class_name AS name,
            class_record.academic_year_id AS academicYearId,
            (SELECT COUNT(*) FROM students student
             WHERE student.school_id = class_record.school_id
               AND student.academic_year_id = class_record.academic_year_id
               AND student.class_id = class_record.id
               AND student.status = 'Active') AS activeStudentCount
     FROM classes class_record
     WHERE class_record.school_id = ? AND class_record.status = 'Active'
     ORDER BY class_record.class_name`,
    [DEFAULT_SCHOOL_ID],
  );
  const classes = isClassTeacher(request.user)
    ? allClasses.filter((item) => item.id === request.user.classId)
    : allClasses;
  const configuredYearId = settings[0]?.activeYearId;
  const defaultYearId = years.some((year) => year.id === configuredYearId)
    ? configuredYearId
    : years[0]?.id || null;
  response.json({ years, classes, defaultYearId });
}));

router.get("/class", asyncHandler(async (request, response) => {
  const date = validateAttendanceDate(request.query.date);
  const { year, selectedClass } = await getSelection(
    request.query.yearId,
    request.query.classId,
    request.user,
  );
  const [sessions] = await pool().execute(
    `SELECT id FROM attendance_sessions
     WHERE school_id = ? AND academic_year_id = ? AND class_id = ? AND attendance_date = ?`,
    [DEFAULT_SCHOOL_ID, year.id, selectedClass.id, date],
  );
  const sessionId = sessions[0]?.id || null;
  const [students] = await pool().execute(
    `SELECT student.id AS studentId, student.student_number AS studentNumber,
            student.name, attendance.status AS attendanceStatus
     FROM students student
     LEFT JOIN attendance_records attendance
       ON attendance.student_id = student.id AND attendance.session_id = ?
     WHERE student.school_id = ? AND student.academic_year_id = ?
       AND student.class_id = ? AND student.status = 'Active'
     ORDER BY student.name, student.student_number`,
    [sessionId, DEFAULT_SCHOOL_ID, year.id, selectedClass.id],
  );
  response.json({
    year,
    class: selectedClass,
    date,
    sessionId,
    saved: Boolean(sessionId),
    students,
  });
}));

router.post("/class", asyncHandler(async (request, response) => {
  const date = validateAttendanceDate(request.body.date);
  const { year, selectedClass } = await getSelection(
    request.body.yearId,
    request.body.classId,
    request.user,
  );
  const [roster] = await pool().execute(
    `SELECT id FROM students
     WHERE school_id = ? AND academic_year_id = ? AND class_id = ? AND status = 'Active'`,
    [DEFAULT_SCHOOL_ID, year.id, selectedClass.id],
  );
  if (!roster.length) throw createHttpError(400, "There are no active students in this class.");
  const attendance = validateAttendanceEntries(request.body.attendance, roster);
  const connection = await pool().getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await connection.execute(
      `INSERT INTO attendance_sessions
       (id, school_id, academic_year_id, class_id, attendance_date, created_by, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3))
       ON DUPLICATE KEY UPDATE updated_by = VALUES(updated_by), updated_at = NOW(3)`,
      [randomUUID(), DEFAULT_SCHOOL_ID, year.id, selectedClass.id, date, request.user.id, request.user.id],
    );
    const [sessions] = await connection.execute(
      `SELECT id FROM attendance_sessions
       WHERE school_id = ? AND academic_year_id = ? AND class_id = ? AND attendance_date = ?
       FOR UPDATE`,
      [DEFAULT_SCHOOL_ID, year.id, selectedClass.id, date],
    );
    const sessionId = sessions[0].id;
    const now = new Date();
    const rows = attendance.map((entry) => [
      randomUUID(),
      sessionId,
      DEFAULT_SCHOOL_ID,
      entry.studentId,
      entry.status,
      request.user.id,
      now,
      now,
    ]);
    await connection.query(
      `INSERT INTO attendance_records
       (id, session_id, school_id, student_id, status, marked_by, created_at, updated_at)
       VALUES ?
       ON DUPLICATE KEY UPDATE status = VALUES(status), marked_by = VALUES(marked_by), updated_at = VALUES(updated_at)`,
      [rows],
    );
    await connection.commit();
    response.json({ ok: true, sessionId, saved: attendance.length });
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.get("/report", asyncHandler(async (request, response) => {
  const { from, to } = validateAttendanceRange(request.query.from, request.query.to);
  const { year, selectedClass } = await getSelection(
    request.query.yearId,
    request.query.classId,
    request.user,
  );
  const [sessionRows] = await pool().execute(
    `SELECT COUNT(*) AS daysRecorded FROM attendance_sessions
     WHERE school_id = ? AND academic_year_id = ? AND class_id = ?
       AND attendance_date BETWEEN ? AND ?`,
    [DEFAULT_SCHOOL_ID, year.id, selectedClass.id, from, to],
  );
  const [rows] = await pool().execute(
    `SELECT student.id AS studentId, student.student_number AS studentNumber,
            student.name, student.status AS studentStatus,
            COUNT(attendance.id) AS recordedDays,
            SUM(CASE WHEN attendance.status = 'Present' THEN 1 ELSE 0 END) AS presentDays,
            SUM(CASE WHEN attendance.status = 'Absent' THEN 1 ELSE 0 END) AS absentDays,
            SUM(CASE WHEN attendance.status = 'Sick' THEN 1 ELSE 0 END) AS sickDays
     FROM students student
     LEFT JOIN attendance_sessions session
       ON session.school_id = student.school_id
      AND session.academic_year_id = student.academic_year_id
      AND session.class_id = student.class_id
      AND session.attendance_date BETWEEN ? AND ?
     LEFT JOIN attendance_records attendance
       ON attendance.session_id = session.id AND attendance.student_id = student.id
     WHERE student.school_id = ? AND student.academic_year_id = ?
       AND student.class_id = ? AND student.status = 'Active'
     GROUP BY student.id, student.student_number, student.name, student.status
     ORDER BY student.name, student.student_number`,
    [from, to, DEFAULT_SCHOOL_ID, year.id, selectedClass.id],
  );
  const daysRecorded = Number(sessionRows[0].daysRecorded);
  const students = rows.map((row) => {
    const presentDays = Number(row.presentDays || 0);
    const absentDays = Number(row.absentDays || 0);
    const sickDays = Number(row.sickDays || 0);
    return {
      studentId: row.studentId,
      studentNumber: row.studentNumber,
      name: row.name,
      studentStatus: row.studentStatus,
      recordedDays: Number(row.recordedDays || 0),
      presentDays,
      absentDays,
      sickDays,
      attendanceRate: daysRecorded ? Number(((presentDays / daysRecorded) * 100).toFixed(1)) : null,
    };
  });
  response.json({
    year,
    class: selectedClass,
    from,
    to,
    daysRecorded,
    students,
    totals: {
      students: students.length,
      present: students.reduce((total, student) => total + student.presentDays, 0),
      absent: students.reduce((total, student) => total + student.absentDays, 0),
      sick: students.reduce((total, student) => total + student.sickDays, 0),
    },
  });
}));

module.exports = router;
