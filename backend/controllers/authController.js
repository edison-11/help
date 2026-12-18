const { asyncHandler } = require("../middleware/validationMiddleware");
const { updateState } = require("../models/stateModel");
const {
  allowLoginAttempt,
  clearLoginAttempts,
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  normalizeLoginIdentifier,
  publicUser,
  revokeUserSessions,
  setSessionCookie,
  validatePassword,
  verifyPassword,
} = require("../services/authService");

const login = asyncHandler(async (request, response) => {
  const identifier = normalizeLoginIdentifier(request.body.identifier ?? request.body.email);
  const password = typeof request.body.password === "string" ? request.body.password : "";
  const key = `${request.ip}:${identifier.split("@", 1)[0]}`;
  allowLoginAttempt(key);
  try {
    const result = await updateState((state) => {
      const matches = state.auth.users.filter((item) => item.active && (
        item.email.toLowerCase() === identifier
        || item.email.slice(0, item.email.indexOf("@")).toLowerCase() === identifier
      ));
      if (matches.length !== 1) return null;
      const [account] = matches;
      return verifyPassword(password, account.passwordHash).then((valid) => {
        if (!valid) return null;
        return { user: publicUser(account), token: createSession(state, account) };
      });
    });
    if (!result) {
      throw Object.assign(new Error("Email or password is incorrect."), { status: 401 });
    }
    clearLoginAttempts(key);
    setSessionCookie(response, result.token);
    response.json(result.user);
  } catch (error) {
    throw error;
  }
});

const me = asyncHandler(async (request, response) => {
  response.json(publicUser(request.user));
});

const logout = asyncHandler(async (request, response) => {
  await updateState((state) => destroySession(state, request));
  clearSessionCookie(response);
  response.status(204).end();
});

const changePassword = asyncHandler(async (request, response) => {
  const currentPassword = typeof request.body.currentPassword === "string" ? request.body.currentPassword : "";
  const newPassword = validatePassword(request.body.newPassword);
  const result = await updateState(async (state) => {
    const account = state.auth.users.find((item) => item.id === request.user.id && item.active);
    if (!account || !await verifyPassword(currentPassword, account.passwordHash)) {
      throw Object.assign(new Error("Current password is incorrect."), { status: 400 });
    }
    account.passwordHash = await hashPassword(newPassword);
    account.updatedAt = new Date().toISOString();
    revokeUserSessions(state, account.id);
    return { user: publicUser(account), token: createSession(state, account) };
  });
  setSessionCookie(response, result.token);
  response.json(result.user);
});

module.exports = { changePassword, login, logout, me };
