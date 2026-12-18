const express = require("express");
const path = require("node:path");
const { initializeState, getState, statePromise } = require("./models/stateModel");
const dashboardRoutes = require("./routes/dashboardRoutes");
const studentRoutes = require("./routes/studentRoutes");
const studentTableRoutes = require("./routes/studentTableRoutes");
const studentFormRoutes = require("./routes/studentFormRoutes");
const areaRoutes = require("./routes/areaRoutes");
const attendanceRoutes = require("./routes/attendanceRoutes");
const automaticAssignmentRoutes = require("./routes/automaticAssignmentRoutes");
const authRoutes = require("./routes/authRoutes");
const disciplineRoutes = require("./routes/disciplineRoutes");
const { checkOrigin, requireAuth, requireRole } = require("./services/authService");
const errorMiddleware = require("./middleware/errorMiddleware");

if (process.argv.includes("--production")) process.env.NODE_ENV = "production";

const app = express();
app.locals.state = { getState };
app.use(express.json({ limit: "10mb" }));
app.use((request, _response, next) => {
  request.body = request.body || {};
  next();
});
app.use("/api", (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});
app.use("/api/auth", authRoutes);
app.use("/api/discipline", disciplineRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api", requireAuth, requireRole("Admin"), checkOrigin);
app.use("/api", dashboardRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/student-tables", studentTableRoutes);
app.use("/api/forms", studentFormRoutes);
app.use("/api/areas", areaRoutes);
app.use("/api/assignments", automaticAssignmentRoutes);

if (process.env.NODE_ENV === "production") {
  const frontendBuild = path.join(__dirname, "..", "frontend", "dist");
  app.use(express.static(frontendBuild));
  app.get("*path", (_request, response) => response.sendFile(path.join(frontendBuild, "index.html")));
}

app.use(errorMiddleware);

const port = Number(process.env.PORT) || 3001;

function isTransientDatabaseError(error) {
  const code = error.cause?.code || error.code;
  return [
    "ECONNREFUSED",
    "ECONNRESET",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "PROTOCOL_CONNECTION_LOST",
  ].includes(code);
}

async function waitForDatabase() {
  let attempts = 0;
  while (true) {
    try {
      await initializeState();
      return;
    } catch (error) {
      if (!isTransientDatabaseError(error)) throw error;
      attempts += 1;
      if (attempts === 1 || attempts % 6 === 0) {
        console.warn("MySQL is not ready yet. Retrying in 5 seconds; check that your MySQL server is running if it remains unavailable.");
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

if (require.main === module) {
  waitForDatabase().then(() => {
    app.listen(port, () => {
      console.log(`Student area manager API listening on http://localhost:${port}`);
    });
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { app, statePromise, waitForDatabase };
