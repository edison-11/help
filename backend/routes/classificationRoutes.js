const express = require("express");
const {
  downloadAreaAssignment,
  downloadAreaAssignments,
  downloadReport,
  importStudentList,
  updateSettings,
} = require("../controllers/classificationController");

const router = express.Router();
router.patch("/settings", updateSettings);
router.post("/students/import", importStudentList);
router.get("/reports/areas/:areaId", downloadAreaAssignment);
router.get("/reports/areas", downloadAreaAssignments);
router.get("/reports", downloadReport);

module.exports = router;
