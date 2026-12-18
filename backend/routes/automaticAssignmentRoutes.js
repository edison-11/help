const express = require("express");
const {
  generateAssignments,
  getAssignmentOptions,
} = require("../controllers/automaticAssignmentController");

const router = express.Router();
router.get("/options", getAssignmentOptions);
router.post("/generate", generateAssignments);

module.exports = router;
