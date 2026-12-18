const mysql = require("mysql2/promise");
const path = require("node:path");
const { classStreams } = require("./classStreams");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const databaseName = process.env.DB_NAME || "student_area_classification";
const defaultSchoolId = "00000000-0000-4000-8000-000000000001";
const defaultAcademicYearId = "00000000-0000-4000-8000-000000000002";
const defaultClassIds = new Map([
  ["L3", "00000000-0000-4000-8000-000000000010"],
  ["L4", "00000000-0000-4000-8000-000000000011"],
  ["L5", "00000000-0000-4000-8000-000000000012"],
  ...classStreams.map((stream, index) => [
    stream,
    `00000000-0000-4000-8000-${String(index + 20).padStart(12, "0")}`,
  ]),
]);
const connectionOptions = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};

if (!/^[a-zA-Z0-9_]+$/.test(databaseName)) {
  throw new Error("DB_NAME may contain only letters, numbers, and underscores.");
}

let pool;
let poolPromise;

async function createPool() {
  let connection;
  try {
    connection = await mysql.createConnection(connectionOptions);
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } catch (error) {
    throw new Error(
      `Could not connect to MySQL or create database "${databaseName}". Check that your MySQL server is running and verify DB_HOST, DB_PORT, DB_USER, and DB_PASSWORD in backend/.env. ${error.message}`,
      { cause: error },
    );
  } finally {
    if (connection) await connection.end();
  }

  pool = mysql.createPool({
    ...connectionOptions,
    database: databaseName,
    charset: "utf8mb4",
    timezone: "Z",
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
    queueLimit: 0,
  });
  await createTables();
  return pool;
}

async function createTables() {
  await createOrganizationTables();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS areas (
      id CHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(60) NOT NULL,
      location VARCHAR(100) NOT NULL DEFAULT '',
      capacity INT UNSIGNED NOT NULL,
      school_id CHAR(36) NULL,
      description TEXT NULL,
      cleaning_frequency VARCHAR(32) NOT NULL DEFAULT 'Weekly',
      status VARCHAR(16) NOT NULL DEFAULT 'Active',
      gender_rule VARCHAR(16) NOT NULL DEFAULT 'Any',
      boys_required INT UNSIGNED NULL,
      girls_required INT UNSIGNED NULL,
      team_rule VARCHAR(32) NOT NULL DEFAULT '',
      class_streams TEXT NULL,
      created_at DATETIME(3) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await ensureColumn("areas", "gender_rule", "VARCHAR(16) NOT NULL DEFAULT 'Any'");
  await ensureColumn("areas", "location", "VARCHAR(100) NOT NULL DEFAULT ''");
  await ensureColumn("areas", "boys_required", "INT UNSIGNED NULL");
  await ensureColumn("areas", "girls_required", "INT UNSIGNED NULL");
  await ensureColumn("areas", "team_rule", "VARCHAR(32) NOT NULL DEFAULT ''");
  await ensureColumn("areas", "class_streams", "TEXT NULL");
  await ensureColumn("areas", "school_id", "CHAR(36) NULL");
  await ensureColumn("areas", "description", "TEXT NULL");
  await ensureColumn("areas", "cleaning_frequency", "VARCHAR(32) NOT NULL DEFAULT 'Weekly'");
  await ensureColumn("areas", "status", "VARCHAR(16) NOT NULL DEFAULT 'Active'");
  await ensureColumn("areas", "chief_student_id", "CHAR(36) NULL");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id CHAR(36) NOT NULL PRIMARY KEY,
      student_number VARCHAR(40) NOT NULL,
      name VARCHAR(100) NOT NULL,
      class_level VARCHAR(16) NULL,
      class_stream VARCHAR(24) NULL,
      school_id CHAR(36) NULL,
      class_id CHAR(36) NULL,
      academic_year_id CHAR(36) NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'Active',
      gender VARCHAR(24) NOT NULL DEFAULT 'Not specified',
      cleaning_blocked BOOLEAN NOT NULL DEFAULT FALSE,
      area_id CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_students_school_year_class_student_number (school_id, academic_year_id, class_id, student_number),
      KEY idx_students_area_id (area_id),
      KEY idx_students_class_level (class_level),
      KEY idx_students_class_stream (class_stream),
      CONSTRAINT fk_students_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  const [genderColumns] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students' AND COLUMN_NAME = 'gender'`,
  );
  if (genderColumns.length === 0) {
    await pool.query(
      "ALTER TABLE students ADD COLUMN gender VARCHAR(24) NOT NULL DEFAULT 'Not specified' AFTER class_level",
    );
  }
  await ensureColumn("students", "class_stream", "VARCHAR(24) NULL AFTER class_level");
  await ensureColumn("students", "school_id", "CHAR(36) NULL");
  await ensureColumn("students", "class_id", "CHAR(36) NULL");
  await ensureColumn("students", "academic_year_id", "CHAR(36) NULL");
  await ensureColumn("students", "status", "VARCHAR(16) NOT NULL DEFAULT 'Active'");
  await ensureColumn("students", "cleaning_blocked", "BOOLEAN NOT NULL DEFAULT FALSE");
  const [areaIdColumns] = await pool.query(
    `SELECT IS_NULLABLE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students' AND COLUMN_NAME = 'area_id'`,
  );
  if (areaIdColumns[0]?.IS_NULLABLE === "NO") {
    await pool.query("ALTER TABLE students MODIFY COLUMN area_id CHAR(36) NULL");
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_tables (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      name VARCHAR(40) NOT NULL,
      table_type VARCHAR(24) NOT NULL,
      table_order INT UNSIGNED NOT NULL,
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_student_tables_school_name (school_id, name),
      KEY idx_student_tables_school_id (school_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_table_members (
      student_id CHAR(36) NOT NULL PRIMARY KEY,
      table_id CHAR(36) NOT NULL,
      member_order INT UNSIGNED NOT NULL,
      KEY idx_student_table_members_table_id (table_id),
      CONSTRAINT fk_student_table_members_table FOREIGN KEY (table_id) REFERENCES student_tables (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
      CONSTRAINT fk_student_table_members_student FOREIGN KEY (student_id) REFERENCES students (id)
        ON UPDATE CASCADE ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await ensureColumn("student_tables", "table_order", "INT UNSIGNED NOT NULL DEFAULT 0");
  await ensureColumn("student_tables", "chief_student_id", "CHAR(36) NULL");
  await ensureColumn("student_table_members", "member_order", "INT UNSIGNED NOT NULL DEFAULT 0");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_table_settings (
      school_id CHAR(36) NOT NULL PRIMARY KEY,
      boys_per_table INT UNSIGNED NOT NULL,
      girls_per_table INT UNSIGNED NOT NULL,
      updated_at DATETIME(3) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_forms (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      description VARCHAR(1000) NULL,
      fields_json JSON NOT NULL,
      created_at DATETIME(3) NOT NULL,
      updated_at DATETIME(3) NOT NULL,
      KEY idx_student_forms_school_id (school_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_form_responses (
      id CHAR(36) NOT NULL PRIMARY KEY,
      form_id CHAR(36) NOT NULL,
      student_name VARCHAR(160) NOT NULL,
      answers_json JSON NOT NULL,
      submitted_at DATETIME(3) NOT NULL,
      KEY idx_student_form_responses_form_id (form_id),
      CONSTRAINT fk_student_form_responses_form FOREIGN KEY (form_id) REFERENCES student_forms (id)
        ON UPDATE CASCADE ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await repairSettingsTable();
  await ensureColumn(
    "app_settings",
    "cleaning_locations_seeded",
    "BOOLEAN NOT NULL DEFAULT FALSE",
  );
  await ensureColumn("app_settings", "active_academic_year_id", "CHAR(36) NULL");
  await ensureColumn("app_settings", "student_promotion_mode", "VARCHAR(16) NOT NULL DEFAULT 'MANUAL'");
  await assignExistingRecordsToDefaultSchool();
  await ensureClassScopedStudentNumberIndex();
  await createTimetableTables();
  await createAuthTables();
  await createAttendanceTables();
  await createDisciplineTables();
  await migrateLegacyAdministrators();
  await dropLegacyExaminationTables();
}

async function createDisciplineTables() {
  await pool.query(`CREATE TABLE IF NOT EXISTS discipline_offenses (
    id CHAR(36) NOT NULL PRIMARY KEY, school_id CHAR(36) NOT NULL, name VARCHAR(100) NOT NULL,
    deduction TINYINT UNSIGNED NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, created_at DATETIME(3) NOT NULL,
    UNIQUE KEY uq_discipline_offense_name (school_id, name),
    CONSTRAINT fk_discipline_offense_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS discipline_scores (
    id CHAR(36) NOT NULL PRIMARY KEY, student_id CHAR(36) NOT NULL, academic_year_id CHAR(36) NOT NULL,
    term TINYINT UNSIGNED NOT NULL, score TINYINT UNSIGNED NOT NULL DEFAULT 40, updated_at DATETIME(3) NOT NULL,
    UNIQUE KEY uq_discipline_score_student_year_term (student_id, academic_year_id, term),
    CONSTRAINT fk_discipline_score_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
    CONSTRAINT fk_discipline_score_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS discipline_incidents (
    id CHAR(36) NOT NULL PRIMARY KEY, student_id CHAR(36) NOT NULL, class_id CHAR(36) NOT NULL,
    academic_year_id CHAR(36) NOT NULL, term TINYINT UNSIGNED NOT NULL, offense_id CHAR(36) NULL,
    offense_name VARCHAR(100) NOT NULL, description TEXT NOT NULL, comments TEXT NULL, incident_date DATE NOT NULL,
    deduction TINYINT UNSIGNED NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'Active', recorded_by CHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
    KEY idx_discipline_incident_student (student_id, academic_year_id, term),
    CONSTRAINT fk_discipline_incident_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
    CONSTRAINT fk_discipline_incident_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE RESTRICT,
    CONSTRAINT fk_discipline_incident_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT,
    CONSTRAINT fk_discipline_incident_offense FOREIGN KEY (offense_id) REFERENCES discipline_offenses(id) ON DELETE SET NULL,
    CONSTRAINT fk_discipline_incident_user FOREIGN KEY (recorded_by) REFERENCES workspace_users(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS discipline_audit (
    id CHAR(36) NOT NULL PRIMARY KEY, incident_id CHAR(36) NOT NULL, actor_id CHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL, before_json JSON NULL, after_json JSON NULL, created_at DATETIME(3) NOT NULL,
    KEY idx_discipline_audit_incident (incident_id),
    CONSTRAINT fk_discipline_audit_incident FOREIGN KEY (incident_id) REFERENCES discipline_incidents(id) ON DELETE RESTRICT,
    CONSTRAINT fk_discipline_audit_user FOREIGN KEY (actor_id) REFERENCES workspace_users(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS discipline_grade_settings (
    id CHAR(36) NOT NULL PRIMARY KEY,
    school_id CHAR(36) NOT NULL,
    grade_name VARCHAR(40) NOT NULL,
    min_score TINYINT UNSIGNED NOT NULL,
    max_score TINYINT UNSIGNED NOT NULL,
    sort_order TINYINT UNSIGNED NOT NULL,
    UNIQUE KEY uq_discipline_grade (school_id, grade_name),
    CONSTRAINT fk_discipline_grade_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const timestamp = new Date();
  await pool.execute(
    `INSERT IGNORE INTO discipline_offenses (id, school_id, name, deduction, created_at)
     VALUES
       (?, ?, 'Minor misconduct', 1, ?),
       (?, ?, 'Late arrival', 2, ?),
       (?, ?, 'Disrespecting teachers', 3, ?),
       (?, ?, 'Fighting', 5, ?),
       (?, ?, 'Serious misconduct', 10, ?)`,
    [
      "00000000-0000-4000-8000-000000000401", defaultSchoolId, timestamp,
      "00000000-0000-4000-8000-000000000402", defaultSchoolId, timestamp,
      "00000000-0000-4000-8000-000000000403", defaultSchoolId, timestamp,
      "00000000-0000-4000-8000-000000000404", defaultSchoolId, timestamp,
      "00000000-0000-4000-8000-000000000405", defaultSchoolId, timestamp,
    ],
  );
  await pool.execute(
    `INSERT IGNORE INTO discipline_grade_settings
     (id, school_id, grade_name, min_score, max_score, sort_order)
     VALUES (?, ?, 'Attention', 0, 19, 1), (?, ?, 'Satisfactory', 20, 29, 2),
            (?, ?, 'Good', 30, 39, 3), (?, ?, 'Excellent', 40, 40, 4)`,
    [
      "00000000-0000-4000-8000-000000000411", defaultSchoolId,
      "00000000-0000-4000-8000-000000000412", defaultSchoolId,
      "00000000-0000-4000-8000-000000000413", defaultSchoolId,
      "00000000-0000-4000-8000-000000000414", defaultSchoolId,
    ],
  );
  await pool.query(`INSERT IGNORE INTO discipline_offenses(id,school_id,name,deduction,active,created_at) VALUES
    ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Minor misconduct',1,TRUE,NOW(3)),
    ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Late arrival',2,TRUE,NOW(3)),
    ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','Disrespecting teachers',3,TRUE,NOW(3)),
    ('10000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','Fighting',5,TRUE,NOW(3)),
    ('10000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','Serious misconduct',10,TRUE,NOW(3))`);
}

async function createAuthTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS workspace_users (
      id CHAR(36) NOT NULL PRIMARY KEY,
      email VARCHAR(160) NOT NULL,
      name VARCHAR(100) NOT NULL,
      role VARCHAR(16) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      student_id CHAR(36) NULL,
      class_id CHAR(36) NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at DATETIME(3) NOT NULL,
      updated_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_workspace_users_email (email),
      KEY idx_workspace_users_role (role),
      CONSTRAINT fk_workspace_users_student FOREIGN KEY (student_id) REFERENCES students (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
      CONSTRAINT fk_workspace_users_class FOREIGN KEY (class_id) REFERENCES classes (id)
        ON UPDATE CASCADE ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS workspace_sessions (
      id CHAR(36) NOT NULL PRIMARY KEY,
      token_hash CHAR(64) NOT NULL UNIQUE,
      user_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      KEY idx_workspace_sessions_user (user_id),
      CONSTRAINT fk_workspace_sessions_user FOREIGN KEY (user_id) REFERENCES workspace_users (id)
        ON UPDATE CASCADE ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function createAttendanceTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      academic_year_id CHAR(36) NOT NULL,
      class_id CHAR(36) NOT NULL,
      attendance_date DATE NOT NULL,
      created_by CHAR(36) NOT NULL,
      updated_by CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL,
      updated_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_attendance_session_day (school_id, academic_year_id, class_id, attendance_date),
      CONSTRAINT fk_attendance_session_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_session_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_session_class FOREIGN KEY (class_id) REFERENCES classes (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_session_creator FOREIGN KEY (created_by) REFERENCES workspace_users (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_session_updater FOREIGN KEY (updated_by) REFERENCES workspace_users (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id CHAR(36) NOT NULL PRIMARY KEY,
      session_id CHAR(36) NOT NULL,
      school_id CHAR(36) NOT NULL,
      student_id CHAR(36) NOT NULL,
      status ENUM('Present', 'Absent', 'Sick') NOT NULL,
      marked_by CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL,
      updated_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_attendance_record_student (session_id, student_id),
      KEY idx_attendance_record_student (student_id),
      CONSTRAINT fk_attendance_record_session FOREIGN KEY (session_id) REFERENCES attendance_sessions (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
      CONSTRAINT fk_attendance_record_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_record_student FOREIGN KEY (student_id) REFERENCES students (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_record_marker FOREIGN KEY (marked_by) REFERENCES workspace_users (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(
    "ALTER TABLE attendance_records MODIFY COLUMN status ENUM('Present', 'Absent', 'Sick') NOT NULL",
  );
}

async function migrateLegacyAdministrators() {
  const [tables] = await pool.query(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exam_users'",
  );
  if (!tables.length) return;
  await pool.query(
    `INSERT IGNORE INTO workspace_users
     (id, email, name, role, password_hash, student_id, class_id, active, created_at, updated_at)
     SELECT id, email, name, role, password_hash, student_id, class_id, active, created_at, updated_at
     FROM exam_users WHERE role = 'Admin'`,
  );
}

async function dropLegacyExaminationTables() {
  await pool.query(
    "DROP TABLE IF EXISTS exam_attempts, exam_questions, exam_exams, exam_sessions, exam_users",
  );
}

async function createOrganizationTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schools (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_name VARCHAR(120) NOT NULL,
      school_code VARCHAR(32) NOT NULL UNIQUE,
      location VARCHAR(160) NOT NULL DEFAULT '',
      contact_information VARCHAR(160) NOT NULL DEFAULT '',
      status VARCHAR(16) NOT NULL DEFAULT 'Active',
      created_at DATETIME(3) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS academic_years (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      name VARCHAR(40) NOT NULL,
      start_date DATE NULL,
      end_date DATE NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'Active',
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_academic_year_school_name (school_id, name),
      CONSTRAINT fk_academic_year_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS classes (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      academic_year_id CHAR(36) NOT NULL,
      class_name VARCHAR(60) NOT NULL,
      class_level VARCHAR(16) NULL,
      description TEXT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'Active',
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_classes_school_year_name (school_id, academic_year_id, class_name),
      CONSTRAINT fk_classes_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_classes_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function createTimetableTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_schedules (
      id CHAR(36) NOT NULL PRIMARY KEY,
      school_id CHAR(36) NOT NULL,
      academic_year_id CHAR(36) NOT NULL,
      week_start DATE NOT NULL,
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_weekly_schedule_school_week (school_id, week_start),
      CONSTRAINT fk_weekly_schedule_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_weekly_schedule_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_assignments (
      id CHAR(36) NOT NULL PRIMARY KEY,
      schedule_id CHAR(36) NOT NULL,
      school_id CHAR(36) NOT NULL,
      student_id CHAR(36) NOT NULL,
      class_id CHAR(36) NULL,
      area_id CHAR(36) NULL,
      status VARCHAR(16) NOT NULL,
      unassigned_reason VARCHAR(255) NULL,
      created_at DATETIME(3) NOT NULL,
      UNIQUE KEY uq_weekly_assignment_student (schedule_id, student_id),
      KEY idx_weekly_assignment_area (area_id),
      CONSTRAINT fk_weekly_assignment_schedule FOREIGN KEY (schedule_id) REFERENCES weekly_schedules (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
      CONSTRAINT fk_weekly_assignment_school FOREIGN KEY (school_id) REFERENCES schools (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_weekly_assignment_student FOREIGN KEY (student_id) REFERENCES students (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_weekly_assignment_class FOREIGN KEY (class_id) REFERENCES classes (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT fk_weekly_assignment_area FOREIGN KEY (area_id) REFERENCES areas (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function assignExistingRecordsToDefaultSchool() {
  const timestamp = new Date();
  await pool.execute(
    `INSERT IGNORE INTO schools (id, school_name, school_code, created_at)
     VALUES (?, 'Default School', 'DEFAULT', ?)`,
    [defaultSchoolId, timestamp],
  );
  await pool.execute(
    `INSERT IGNORE INTO academic_years (id, school_id, name, created_at)
     VALUES (?, ?, 'Default Academic Year', ?)`,
    [defaultAcademicYearId, defaultSchoolId, timestamp],
  );
  for (const [className, id] of defaultClassIds) {
    const level = className.slice(0, 2);
    await pool.execute(
      `INSERT IGNORE INTO classes (id, school_id, academic_year_id, class_name, class_level, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, defaultSchoolId, defaultAcademicYearId, className, ["L3", "L4", "L5"].includes(level) ? level : null, timestamp],
    );
  }
  await pool.execute("UPDATE areas SET school_id = ? WHERE school_id IS NULL", [defaultSchoolId]);
  await pool.execute("UPDATE students SET school_id = ? WHERE school_id IS NULL", [defaultSchoolId]);
  await pool.execute(
    `UPDATE students
     SET academic_year_id = ?
     WHERE academic_year_id IS NULL AND school_id = ?`,
    [defaultAcademicYearId, defaultSchoolId],
  );
  await pool.execute(
    `UPDATE students AS student
     JOIN classes AS class_record
       ON class_record.school_id = student.school_id
       AND class_record.academic_year_id = student.academic_year_id
       AND class_record.class_name = COALESCE(NULLIF(student.class_stream, ''), student.class_level)
     SET student.class_id = class_record.id
     WHERE student.class_id IS NULL`,
  );
  await ensureNotNull("areas", "school_id");
  await ensureNotNull("students", "school_id");
  await ensureIndex("areas", "idx_areas_school_id", "school_id");
  await ensureIndex("students", "idx_students_school_id", "school_id");
  await ensureForeignKey("areas", "fk_areas_school", "school_id", "schools");
  await ensureForeignKey("students", "fk_students_school", "school_id", "schools");
  await ensureForeignKey("students", "fk_students_class", "class_id", "classes");
  await ensureForeignKey("students", "fk_students_academic_year", "academic_year_id", "academic_years");
}

async function ensureNotNull(table, column) {
  const [columns] = await pool.query(
    `SELECT IS_NULLABLE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (columns[0]?.IS_NULLABLE === "YES") {
    await pool.query(`ALTER TABLE ${table} MODIFY ${column} CHAR(36) NOT NULL`);
  }
}

async function ensureIndex(table, indexName, column) {
  const [indexes] = await pool.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName],
  );
  if (indexes.length === 0) {
    await pool.query(`ALTER TABLE ${table} ADD INDEX ${indexName} (${column})`);
  }
}

async function ensureClassScopedStudentNumberIndex() {
  const [globalIndexes] = await pool.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students'
       AND INDEX_NAME = 'uq_students_student_number'`,
  );
  if (globalIndexes.length) {
    await pool.query("ALTER TABLE students DROP INDEX uq_students_student_number");
  }
  const [classIndexes] = await pool.query(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'students'
       AND INDEX_NAME = 'uq_students_school_year_class_student_number'`,
  );
  if (!classIndexes.length) {
    await pool.query(
      `ALTER TABLE students ADD UNIQUE KEY uq_students_school_year_class_student_number
       (school_id, academic_year_id, class_id, student_number)`,
    );
  }
}

async function ensureForeignKey(table, constraint, column, referencedTable) {
  const [constraints] = await pool.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
    [table, constraint],
  );
  if (constraints.length === 0) {
    await pool.query(
      `ALTER TABLE ${table} ADD CONSTRAINT ${constraint}
       FOREIGN KEY (${column}) REFERENCES ${referencedTable} (id)
       ON UPDATE CASCADE ON DELETE RESTRICT`,
    );
  }
}

async function ensureColumn(table, column, definition) {
  const [columns] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (columns.length === 0) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function createSettingsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      default_capacity INT UNSIGNED NOT NULL,
      auto_create_areas BOOLEAN NOT NULL DEFAULT TRUE,
      cleaning_locations_seeded BOOLEAN NOT NULL DEFAULT FALSE,
      active_academic_year_id CHAR(36) NULL,
      student_promotion_mode VARCHAR(16) NOT NULL DEFAULT 'MANUAL'
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function repairSettingsTable() {
  try {
    await pool.query("SELECT id FROM app_settings LIMIT 0");
  } catch (error) {
    if (
      error.errno !== 1932 &&
      error.errno !== 1146 &&
      error.errno !== 1813 &&
      error.code !== "ER_TABLE_NOT_EXISTS_IN_ENGINE" &&
      error.code !== "ER_NO_SUCH_TABLE" &&
      error.code !== "ER_TABLESPACE_EXISTS"
    ) {
      throw error;
    }
    console.warn(
      "MySQL reports app_settings is missing from the InnoDB engine. Recreating this settings-only table; student and area tables are left untouched.",
    );
    try {
      await pool.query("DROP TABLE IF EXISTS app_settings");
      await createSettingsTable();
    } catch (repairError) {
      throw new Error(
        `Could not recreate app_settings because MySQL has an orphaned tablespace. Stop MySQL, back up the database files, then rename only the app_settings.ibd file in this database's data folder before restarting MySQL and the app. Do not alter the areas or students table files. ${repairError.message}`,
        { cause: repairError },
      );
    }
  }
}

async function initializeDatabase() {
  if (!poolPromise) {
    poolPromise = createPool().catch((error) => {
      pool = undefined;
      poolPromise = undefined;
      throw error;
    });
  }
  return poolPromise;
}

function getPool() {
  if (!pool) throw new Error("The MySQL connection pool has not been initialized.");
  return pool;
}

module.exports = {
  DEFAULT_ACADEMIC_YEAR_ID: defaultAcademicYearId,
  DEFAULT_CLASS_IDS: defaultClassIds,
  DEFAULT_SCHOOL_ID: defaultSchoolId,
  getPool,
  initializeDatabase,
};
