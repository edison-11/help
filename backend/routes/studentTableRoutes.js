const express = require("express");
const {
  removeCustomStudentTables,
  removeSelectedStudentTables,
  removeStudentTable,
  saveStudentTables,
  setStudentTableChief,
  updateStudentTable,
} = require("../controllers/studentTableController");

const router = express.Router();
router.post("/", saveStudentTables);
router.delete("/custom", removeCustomStudentTables);
router.delete("/selected", removeSelectedStudentTables);
router.patch("/:id", updateStudentTable);
router.patch("/:id/chief", setStudentTableChief);
router.delete("/:id", removeStudentTable);

module.exports = router;
