const express = require("express");
const {
  downloadAreaAssignment,
  downloadAreaAssignments,
  downloadReport,
  getDashboard,
  promoteStudents,
  startAcademicYear,
  updateSettings,
} = require("../controllers/dashboardController");

const router = express.Router();
router.get("/state", getDashboard);
router.patch("/settings", updateSettings);
router.post("/academic-years", startAcademicYear);
router.post("/academic-years/promote", promoteStudents);
router.get("/reports/areas/:areaId", downloadAreaAssignment);
router.get("/reports/areas", downloadAreaAssignments);
router.get("/reports", downloadReport);

module.exports = router;
