const express = require("express");
const {
  createStudent,
  importStudentList,
  importStudentWorkbook,
  removeStudent,
  removeStudents,
  updateStudentCleaningBlock,
  updateStudentArea,
} = require("../controllers/studentController");

const router = express.Router();
router.post("/", createStudent);
router.post("/import", importStudentList);
router.post("/import-workbook", importStudentWorkbook);
router.delete("/bulk", removeStudents);
router.patch("/:id/area", updateStudentArea);
router.patch("/:id/cleaning-block", updateStudentCleaningBlock);
router.delete("/:id", removeStudent);

module.exports = router;
