const express = require("express");
const {
  createStudentForm,
  removeStudentForm,
  saveStudentFormResponse,
  updateStudentFormResponse,
} = require("../controllers/studentFormController");

const router = express.Router();
router.post("/", createStudentForm);
router.post("/:id/responses", saveStudentFormResponse);
router.patch("/:id/responses/:responseId", updateStudentFormResponse);
router.delete("/:id", removeStudentForm);

module.exports = router;
