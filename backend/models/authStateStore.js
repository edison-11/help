function emptyAuthState() {
  return { users: [], sessions: [] };
}

function toDatabaseDate(value) {
  return value ? new Date(value).toISOString().slice(0, 23).replace("T", " ") : null;
}

function fromDatabaseDate(value) {
  return value ? new Date(value).toISOString() : null;
}

async function readAuthState(database) {
  const [users, sessions] = await Promise.all([
    database.query("SELECT id, email, name, role, password_hash, student_id, class_id, active, created_at, updated_at FROM workspace_users ORDER BY created_at, id"),
    database.query("SELECT id, token_hash, user_id, created_at, expires_at FROM workspace_sessions"),
  ]);
  return {
    users: users[0].map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      passwordHash: user.password_hash,
      studentId: user.student_id,
      classId: user.class_id,
      active: Boolean(user.active),
      createdAt: fromDatabaseDate(user.created_at),
      updatedAt: fromDatabaseDate(user.updated_at),
    })),
    sessions: sessions[0].map((session) => ({
      id: session.id,
      tokenHash: session.token_hash,
      userId: session.user_id,
      createdAt: fromDatabaseDate(session.created_at),
      expiresAt: fromDatabaseDate(session.expires_at),
    })),
  };
}

async function saveAuthState(connection, auth) {
  const now = new Date();
  for (const user of auth.users) {
    await connection.execute(
      `INSERT INTO workspace_users
       (id, email, name, role, password_hash, student_id, class_id, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE email = VALUES(email), name = VALUES(name), role = VALUES(role),
         password_hash = VALUES(password_hash), student_id = VALUES(student_id), class_id = VALUES(class_id),
         active = VALUES(active), updated_at = VALUES(updated_at)`,
      [user.id, user.email, user.name, user.role, user.passwordHash, user.studentId, user.classId, user.active,
        toDatabaseDate(user.createdAt), toDatabaseDate(user.updatedAt)],
    );
  }

  await connection.query("DELETE FROM workspace_sessions");
  const sessions = auth.sessions.filter((session) => session.expiresAt > now.toISOString());
  for (const session of sessions) {
    await connection.execute(
      "INSERT INTO workspace_sessions (id, token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
      [session.id, session.tokenHash, session.userId, toDatabaseDate(session.createdAt), toDatabaseDate(session.expiresAt)],
    );
  }
}

module.exports = { emptyAuthState, readAuthState, saveAuthState };
