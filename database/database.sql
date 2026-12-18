CREATE DATABASE IF NOT EXISTS student_area_classification
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE student_area_classification;

CREATE TABLE IF NOT EXISTS schools (
  id CHAR(36) NOT NULL PRIMARY KEY,
  school_name VARCHAR(120) NOT NULL,
  school_code VARCHAR(32) NOT NULL UNIQUE,
  location VARCHAR(160) NOT NULL DEFAULT '',
  contact_information VARCHAR(160) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'Active',
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  default_capacity INT UNSIGNED NOT NULL,
  auto_create_areas BOOLEAN NOT NULL DEFAULT TRUE,
  cleaning_locations_seeded BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS areas (
  id CHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  capacity INT UNSIGNED NOT NULL,
  school_id CHAR(36) NOT NULL,
  description TEXT NULL,
  cleaning_frequency VARCHAR(32) NOT NULL DEFAULT 'Weekly',
  status VARCHAR(16) NOT NULL DEFAULT 'Active',
  gender_rule VARCHAR(16) NOT NULL DEFAULT 'Any',
  boys_required INT UNSIGNED NULL,
  girls_required INT UNSIGNED NULL,
  team_rule VARCHAR(32) NOT NULL DEFAULT '',
  class_streams TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_areas_school_id (school_id),
  CONSTRAINT fk_areas_school FOREIGN KEY (school_id) REFERENCES schools (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS students (
  id CHAR(36) NOT NULL PRIMARY KEY,
  student_number VARCHAR(40) NOT NULL,
  name VARCHAR(100) NOT NULL,
  class_level VARCHAR(16) NULL,
  class_stream VARCHAR(24) NULL,
  school_id CHAR(36) NOT NULL,
  class_id CHAR(36) NULL,
  academic_year_id CHAR(36) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'Active',
  gender VARCHAR(24) NOT NULL DEFAULT 'Not specified',
  area_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_students_school_year_class_student_number (school_id, academic_year_id, class_id, student_number),
  KEY idx_students_area_id (area_id),
  KEY idx_students_class_level (class_level),
  KEY idx_students_class_stream (class_stream),
  KEY idx_students_school_id (school_id),
  KEY idx_students_class_id (class_id),
  CONSTRAINT fk_students_school FOREIGN KEY (school_id) REFERENCES schools (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_students_class FOREIGN KEY (class_id) REFERENCES classes (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_students_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_students_area
    FOREIGN KEY (area_id) REFERENCES areas (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workspace_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  token_hash CHAR(64) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY idx_workspace_sessions_user (user_id),
  CONSTRAINT fk_workspace_sessions_user FOREIGN KEY (user_id) REFERENCES workspace_users (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS discipline_offenses (
  id CHAR(36) NOT NULL PRIMARY KEY,
  school_id CHAR(36) NOT NULL,
  name VARCHAR(100) NOT NULL,
  deduction TINYINT UNSIGNED NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_discipline_offense_name (school_id, name),
  CONSTRAINT fk_discipline_offense_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS discipline_scores (
  id CHAR(36) NOT NULL PRIMARY KEY,
  student_id CHAR(36) NOT NULL,
  academic_year_id CHAR(36) NOT NULL,
  term TINYINT UNSIGNED NOT NULL,
  score TINYINT UNSIGNED NOT NULL DEFAULT 40,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_discipline_score_student_year_term (student_id, academic_year_id, term),
  CONSTRAINT fk_discipline_score_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
  CONSTRAINT fk_discipline_score_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS discipline_incidents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  student_id CHAR(36) NOT NULL,
  class_id CHAR(36) NOT NULL,
  academic_year_id CHAR(36) NOT NULL,
  term TINYINT UNSIGNED NOT NULL,
  offense_id CHAR(36) NULL,
  offense_name VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  comments TEXT NULL,
  incident_date DATE NOT NULL,
  deduction TINYINT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'Active',
  recorded_by CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_discipline_incident_student (student_id, academic_year_id, term),
  CONSTRAINT fk_discipline_incident_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
  CONSTRAINT fk_discipline_incident_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE RESTRICT,
  CONSTRAINT fk_discipline_incident_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT,
  CONSTRAINT fk_discipline_incident_offense FOREIGN KEY (offense_id) REFERENCES discipline_offenses(id) ON DELETE SET NULL,
  CONSTRAINT fk_discipline_incident_user FOREIGN KEY (recorded_by) REFERENCES workspace_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS discipline_audit (
  id CHAR(36) NOT NULL PRIMARY KEY,
  incident_id CHAR(36) NOT NULL,
  actor_id CHAR(36) NOT NULL,
  action VARCHAR(16) NOT NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_discipline_audit_incident (incident_id),
  CONSTRAINT fk_discipline_audit_incident FOREIGN KEY (incident_id) REFERENCES discipline_incidents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_discipline_audit_user FOREIGN KEY (actor_id) REFERENCES workspace_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS discipline_grade_settings (
  id CHAR(36) NOT NULL PRIMARY KEY,
  school_id CHAR(36) NOT NULL,
  grade_name VARCHAR(40) NOT NULL,
  min_score TINYINT UNSIGNED NOT NULL,
  max_score TINYINT UNSIGNED NOT NULL,
  sort_order TINYINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_discipline_grade (school_id, grade_name),
  CONSTRAINT fk_discipline_grade_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO discipline_offenses
  (id, school_id, name, deduction, created_at)
VALUES
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000001', 'Minor misconduct', 1, NOW(3)),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000001', 'Late arrival', 2, NOW(3)),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000001', 'Disrespecting teachers', 3, NOW(3)),
  ('00000000-0000-4000-8000-000000000404', '00000000-0000-4000-8000-000000000001', 'Fighting', 5, NOW(3)),
  ('00000000-0000-4000-8000-000000000405', '00000000-0000-4000-8000-000000000001', 'Serious misconduct', 10, NOW(3));

INSERT IGNORE INTO discipline_grade_settings
  (id, school_id, grade_name, min_score, max_score, sort_order)
VALUES
  ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-000000000001', 'Attention', 0, 19, 1),
  ('00000000-0000-4000-8000-000000000412', '00000000-0000-4000-8000-000000000001', 'Satisfactory', 20, 29, 2),
  ('00000000-0000-4000-8000-000000000413', '00000000-0000-4000-8000-000000000001', 'Good', 30, 39, 3),
  ('00000000-0000-4000-8000-000000000414', '00000000-0000-4000-8000-000000000001', 'Excellent', 40, 40, 4);

