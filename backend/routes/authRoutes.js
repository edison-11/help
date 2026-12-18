const express = require("express");
const { changePassword, login, logout, me } = require("../controllers/authController");
const { checkOrigin, requireAuth } = require("../services/authService");

const router = express.Router();
router.use(checkOrigin);
router.post("/login", login);
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);
router.post("/change-password", requireAuth, changePassword);

module.exports = router;
