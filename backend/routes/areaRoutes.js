const express = require("express");
const {
  createArea,
  balanceAssignments,
  removeArea,
  removeAreas,
  setAreaChief,
  unassignStudents,
  updateArea,
} = require("../controllers/areaController");

const router = express.Router();
router.post("/", createArea);
router.post("/balance", balanceAssignments);
router.post("/unassign", unassignStudents);
router.delete("/bulk", removeAreas);
router.patch("/:id/chief", setAreaChief);
router.patch("/:id", updateArea);
router.delete("/:id", removeArea);

module.exports = router;
