# School Management

A React and Node.js school management application with student cleaning-area management and a complete online examination portal. It runs on Windows, macOS, and Linux with Node.js, npm, and MySQL Server. Teachers can create and publish exams, students can take timed and autosaved attempts, and administrators can manage accounts and monitor results.

## Project layout

```text
student-area-classification/
├── backend/
│   ├── config/       # MySQL connection
│   ├── controllers/  # HTTP request handlers for cleaning, authentication, and examinations
│   ├── middleware/   # Validation and error handling
│   ├── models/       # Students, areas, assignments, exams, attempts, users, and state
│   ├── routes/       # Dashboard, student, area, auth, and examination APIs
│   ├── services/     # Roster imports, reports, authentication, scheduling, and exam logic
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── App.js
│   │   └── index.js
│   ├── .env.example
│   └── package.json
├── database/
│   └── database.sql
└── README.md
```

## Run with MySQL Workbench

1. Start your local MySQL Server service. MySQL Workbench is the client used to manage and connect to the server; it does not run the server itself.
2. Set your server connection details in `backend/.env` (`DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD`). Keep this file private and do not commit it.
3. From the project root, run:

   ```sh
   npm install
   npm run dev
   ```

4. Open the Vite URL shown in the terminal (usually http://localhost:5173).

If MySQL is still starting when the app launches, the backend retries the connection and the dashboard retries loading automatically. If the database stays unavailable, start the MySQL Server service; the dashboard will recover without restarting the app.

On first startup the backend creates the `student_area_classification` database and its tables. Alternatively, import `database/database.sql` in phpMyAdmin. If you have an existing `backend/data/store.json`, its data is imported the first time the database is initialized.

If startup reports an orphaned `app_settings` tablespace (MySQL error 1813), stop MySQL, back up its data directory, and rename only `app_settings.ibd` in the `student_area_classification` data folder. Restart MySQL and the app; the settings table will be recreated. Do not remove the `areas` or `students` table files.

For production, run `npm run build` and then `npm start`; the backend serves the production frontend on http://localhost:3001. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 10 characters), and `FRONTEND_ORIGIN` in `backend/.env` before using production mode. Serve the application over HTTPS so secure session cookies work correctly.

## Examination portal

Open **Examinations** in the workspace navigation and sign in. In local development, the first startup creates an administrator with `admin@school.local` and `Admin@12345`. Change this password immediately. These development credentials are not created in production; production requires the environment variables above. Cleaning and roster pages also require an administrator session.

The portal uses the existing student roster and classes. An administrator creates teacher and student accounts from **Accounts**, linking each student account to one roster record. Teachers manage their own exams; administrators can manage every exam.

## Features

- Manage student discipline marks independently for Terms 1, 2, and 3, with 40 marks per term and an annual maximum of 120.
- Record, reverse, and audit disciplinary incidents; configure offense deductions and discipline grade ranges.
- View term and annual discipline reports, including low-discipline flags, PDF/Excel/CSV exports, and print layouts.

- Navigate separate pages for the overview, student roster, classes, cleaning areas, attendance, and reports.
- Mark students Present, Absent, or Sick by class and date, save daily attendance records, and download date-range class reports with each status counted separately.
- Browse the configured class levels and streams from a class selector, then view or search the students assigned to each class. Upload class rosters directly from the Students page.
- Register students in L3, L4, or L5, select a gender, and balance them across available areas.
- Track the SOD and Elect streams for L3, L4, and L5 students, with gender-aware assignments to cleaning locations.
- Upload CSV, Excel (`.xlsx`), and Word (`.docx`) student lists with a selected class, stream, and gender. Word lists must use a table with headers in the first row. The CSV template includes `studentNumber`, `name`, `classLevel`, `classStream`, and `gender`.
- Configure automatic assignments for one or more database classes and cleaning areas, including per-area gender quotas, weekly rotation, balancing, and maximum area capacity.
- Download class-specific, gender-specific, or combined reports with student totals, area distribution, capacity, and assignments.
- Download a CSV list of every cleaning area, its capacity, and the students assigned there.
- Expand a cleaning location to view its assigned student names and download that location's individual student list.
- Update area capacities, add areas, and automatically create an area when existing areas fill up.
- Seed the named cleaning locations once while preserving existing areas; apply boys-only/girls-only restrictions and 1-girl/3-boys Class all teams.
- Store student, area, and settings data in MySQL.

### Online examination features

- Secure cookie sessions with hashed passwords and Admin, Teacher, and Student permissions.
- Create draft exams for a class with schedules, duration, pass mark, attempt limits, question shuffling, and result-release policy.
- Build single-choice, multiple-choice, true/false, and written-answer questions with marks and correct-answer keys.
- Take exams with a server-enforced countdown, automatic answer saving, question navigation, resume support, and automatic submission at expiry.
- Score objective answers on the server while keeping correct answers out of student API responses.
- Grade written answers with per-answer marks and feedback; preview objective scores and student responses.
- Release results immediately, after closing, or manually; students see scores only when the selected policy allows.
- View role-specific dashboards, pending grading, attempt history, and per-question result reviews.
- Export exam results as CSV and manage account activation and password resets.

## API

- `GET /api/state` — administrator dashboard totals, areas, students, and settings
- `POST /api/students` — register and assign a student (`name`, `studentNumber`, `classLevel`, optional `classStream`, and `gender`)
- `POST /api/students/import` — upload a CSV string with selected `classLevel`, optional `classStream`, and `gender`
- `DELETE /api/students/:id` — remove a student
- `POST /api/areas` — create an area
- `PATCH /api/areas/:id` — update an area's name or capacity
- `DELETE /api/areas/:id` — delete an empty area
- `PATCH /api/settings` — update the default capacity and automatic area creation
- `GET /api/reports?classLevel=ALL|L3|L4|L5&gender=ALL|Female|Male|Other|Prefer%20not%20to%20say|Not%20specified` — download a CSV report
- `GET /api/reports/areas` — download a CSV list of areas and assigned students
- `GET /api/reports/areas/:areaId` — download a CSV list for one cleaning area
- `GET /api/attendance/options` — load available academic years and classes
- `GET /api/attendance/class?yearId=...&classId=...&date=YYYY-MM-DD` — load a class roster and saved attendance for a date
- `POST /api/attendance/class` — save Present/Absent/Sick records for every active student in one class and date
- `GET /api/attendance/report?yearId=...&classId=...&from=YYYY-MM-DD&to=YYYY-MM-DD` — load a class attendance summary for a date range
- `GET /api/assignments/options` — load classes for the default school and active cleaning areas
- `POST /api/assignments/generate` — validate and save a configured weekly assignment plan
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/change-password` — examination authentication
- `GET /api/examination/bootstrap`, `GET /api/examination/dashboard` — role-specific portal data
- `GET|POST /api/examination/exams`, `GET|PUT|DELETE /api/examination/exams/:id` — staff exam management
- `PUT /api/examination/exams/:id/questions` — replace a draft exam's question set
- `POST /api/examination/exams/:id/publish|unpublish|close|release-results` — exam lifecycle actions
- `GET /api/examination/exams/available`, `POST /api/examination/exams/:id/attempts` — student exam access
- `GET /api/examination/attempts/:id`, `PUT /api/examination/attempts/:id/answers/:questionId`, `POST /api/examination/attempts/:id/submit` — timed attempts
- `GET /api/examination/exams/:id/attempts`, `PUT /api/examination/exams/:id/attempts/:attemptId/grade` — staff results and grading
- `GET /api/examination/my/results`, `GET /api/examination/exams/:id/results.csv` — student results and staff export
- `GET|POST /api/examination/users`, `PATCH /api/examination/users/:id`, `PATCH /api/examination/users/:id/password` — administrator account management
- `GET /api/discipline/options`, `GET /api/discipline/report`, `GET /api/discipline/annual-report` — discipline data and reports
- `GET /api/discipline/history/:studentId`, `POST /api/discipline/incidents`, `POST /api/discipline/incidents/:id/reverse` — student history and atomic incident recording/reversal
- `GET|POST|PATCH /api/discipline/offenses`, `PUT /api/discipline/grade-settings` — administrator-controlled offense and grade configuration

Run backend tests with `npm test`. Run frontend service tests with `npm run test --workspace frontend`. Tests use isolated data and do not require MySQL Server to be running. Examination tests cover authentication, permissions, exam publishing, answer secrecy, autosave, deadlines, grading, result release, exports, session revocation, atomic state changes, question-ID isolation, and early exam closure.

Cleaning assignments continue to use the default school and academic year and are administrator-only. Examination accounts are role-specific, and students can only see exams assigned to their linked roster class.
