const crypto = require("node:crypto");
const net = require("node:net");
const { promisify } = require("node:util");
const { createHttpError } = require("../middleware/validationMiddleware");

const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = "school_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const loginAttempts = new Map();

function normalizeEmail(value) {
  if (typeof value !== "string") throw createHttpError(400, "Email is required.");
  const email = value.trim().toLowerCase();
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw createHttpError(400, "Enter a valid email address.");
  }
  return email;
}

function normalizeLoginIdentifier(value) {
  if (typeof value !== "string") throw createHttpError(400, "Username or email is required.");
  const identifier = value.trim().toLowerCase();
  if (!identifier || identifier.length > 160 || /\s/.test(identifier)) {
    throw createHttpError(400, "Enter a valid username or email address.");
  }
  return identifier.includes("@") ? normalizeEmail(identifier) : identifier;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 10 || value.length > 128) {
    throw createHttpError(400, "Password must be between 10 and 128 characters.");
  }
  return value;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$16384$8$1$${salt}$${derivedKey.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string") return false;
  const [algorithm, cost, blockSize, parallelization, salt, hash] = storedHash.split("$");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  try {
    const derivedKey = await scrypt(password, salt, 64, {
      N: Number(cost),
      r: Number(blockSize),
      p: Number(parallelization),
      maxmem: 64 * 1024 * 1024,
    });
    const expected = Buffer.from(hash, "hex");
    return expected.length === derivedKey.length && crypto.timingSafeEqual(expected, derivedKey);
  } catch {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function readCookies(request) {
  return Object.fromEntries(
    (request.headers.cookie || "").split(";").filter(Boolean).map((part) => {
      const index = part.indexOf("=");
      const name = part.slice(0, index).trim();
      const rawValue = part.slice(index + 1).trim();
      let value = rawValue;
      try { value = decodeURIComponent(rawValue); } catch { value = rawValue; }
      return [name, value];
    }),
  );
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    studentId: user.studentId || null,
    classId: user.classId || null,
    active: user.active,
    createdAt: user.createdAt,
  };
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  };
}

function setSessionCookie(response, token) {
  response.cookie(SESSION_COOKIE, token, sessionCookieOptions());
}

function clearSessionCookie(response) {
  const { maxAge, ...options } = sessionCookieOptions();
  response.clearCookie(SESSION_COOKIE, options);
}

function createSession(state, user) {
  const now = new Date();
  const token = crypto.randomBytes(32).toString("hex");
  const session = {
    id: crypto.randomUUID(),
    tokenHash: hashToken(token),
    userId: user.id,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_DURATION_MS).toISOString(),
  };
  state.auth.sessions = state.auth.sessions.filter((item) => item.expiresAt > now.toISOString());
  state.auth.sessions.push(session);
  return token;
}

function destroySession(state, request) {
  const token = readCookies(request)[SESSION_COOKIE];
  if (token) {
    state.auth.sessions = state.auth.sessions.filter((session) => session.tokenHash !== hashToken(token));
  }
}

function revokeUserSessions(state, userId) {
  state.auth.sessions = state.auth.sessions.filter((session) => session.userId !== userId);
}

function checkOrigin(request, _response, next) {
  const origin = request.get("origin");
  if (!origin || !["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next();
  const expected = process.env.FRONTEND_ORIGIN || `${request.protocol}://${request.get("host")}`;
  try {
    const parsedOrigin = new URL(origin);
    const normalizedOrigin = parsedOrigin.origin;
    const address = parsedOrigin.hostname.replace(/^\[|\]$/g, "");
    const octets = address.split(".").map(Number);
    const isPrivateIpv4 = net.isIPv4(address) && (
      octets[0] === 10
      || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
      || (octets[0] === 192 && octets[1] === 168)
    );
    const isLoopbackDevOrigin = process.env.NODE_ENV !== "production"
      && parsedOrigin.protocol === "http:"
      && ["localhost", "127.0.0.1", "::1"].includes(address);
    const isPrivateNetworkDevOrigin = process.env.NODE_ENV !== "production"
      && parsedOrigin.protocol === "http:"
      && (isPrivateIpv4 || net.isIPv6(address) && /^[fF][cCdD]/.test(address))
      && Number(parsedOrigin.port) >= 5173
      && Number(parsedOrigin.port) <= 5199;
    const isAllowed = process.env.NODE_ENV === "production"
      ? normalizedOrigin === expected
      : normalizedOrigin === expected || isLoopbackDevOrigin || isPrivateNetworkDevOrigin;
    if (!isAllowed) {
      throw createHttpError(403, "Request origin is not allowed.");
    }
  } catch (error) {
    if (error.status) return next(error);
    return next(createHttpError(403, "Request origin is not allowed."));
  }
  return next();
}

function allowLoginAttempt(key) {
  const now = Date.now();
  for (const [attemptKey, record] of loginAttempts) {
    if (record.resetAt <= now) loginAttempts.delete(attemptKey);
  }
  const record = loginAttempts.get(key);
  if (record && record.count >= 10 && record.resetAt > now) {
    throw createHttpError(429, "Too many sign-in attempts. Try again in 15 minutes.");
  }
  loginAttempts.set(key, {
    count: (record?.count || 0) + 1,
    resetAt: record?.resetAt || now + 15 * 60 * 1000,
  });
}

function clearLoginAttempts(key) {
  loginAttempts.delete(key);
}

async function requireAuth(request, _response, next) {
  try {
    const token = readCookies(request)[SESSION_COOKIE];
    if (!token) throw createHttpError(401, "Sign in to continue.");
    const state = await request.app.locals.state.getState();
    const now = new Date().toISOString();
    const session = state.auth.sessions.find((item) => item.tokenHash === hashToken(token) && item.expiresAt > now);
    const user = session && state.auth.users.find((item) => item.id === session.userId && item.active);
    if (!user) throw createHttpError(401, "Your session has expired. Sign in again.");
    request.user = user;
    request.session = session;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return (request, _response, next) => {
    if (!request.user) return next(createHttpError(401, "Sign in to continue."));
    if (!roles.includes(request.user.role)) return next(createHttpError(403, "You do not have permission to do this."));
    return next();
  };
}

async function ensureBootstrapAdmin(state) {
  if (state.auth.users.some((user) => user.role === "Admin" && user.active)) return false;
  const configuredEmail = process.env.ADMIN_EMAIL || (process.env.NODE_ENV === "production" ? "" : "admin@school.local");
  if (!configuredEmail) {
    console.warn("No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to enable workspace sign-in.");
    return false;
  }
  const email = normalizeEmail(configuredEmail);
  const password = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "Admin@12345");
  if (!password) {
    console.warn("No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to enable workspace sign-in.");
    return false;
  }
  validatePassword(password);
  if (state.auth.users.some((user) => user.email === email)) {
    console.warn("The configured administrator email already belongs to another account.");
    return false;
  }
  const now = new Date().toISOString();
  state.auth.users.push({
    id: crypto.randomUUID(),
    email,
    name: process.env.ADMIN_NAME || "School Administrator",
    role: "Admin",
    passwordHash: await hashPassword(password),
    studentId: null,
    classId: null,
    active: true,
    createdAt: now,
    updatedAt: now,
  });
  if (process.env.NODE_ENV !== "production" && !process.env.ADMIN_PASSWORD) {
    console.warn("Development administrator created: admin@school.local / Admin@12345");
  }
  return true;
}

module.exports = {
  SESSION_COOKIE,
  allowLoginAttempt,
  checkOrigin,
  clearLoginAttempts,
  clearSessionCookie,
  createSession,
  destroySession,
  ensureBootstrapAdmin,
  hashPassword,
  normalizeLoginIdentifier,
  normalizeEmail,
  publicUser,
  requireAuth,
  requireRole,
  revokeUserSessions,
  setSessionCookie,
  validatePassword,
  verifyPassword,
};
