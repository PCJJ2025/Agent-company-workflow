import crypto from "node:crypto";
import { AuthenticationError } from "./errors.mjs";
import { roleLabel } from "./permissions.mjs";
import { clone, createId, nowIso } from "./utils.mjs";

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function sanitizeUser(user) {
  if (!user) {
    return null;
  }

  return {
    userId: user.userId,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    roleLabel: roleLabel(user.role),
    groupId: user.groupId || null,
    groupName: user.groupName || null,
    isActive: user.isActive !== false,
    createdAt: user.createdAt
  };
}

export class IdentityService {
  constructor({ store = null, auditLog, seedUsers = [], sessionTtlHours = 12 } = {}) {
    this.store = store;
    this.auditLog = auditLog;
    this.seedUsers = seedUsers;
    this.sessionTtlHours = sessionTtlHours;
    this.state = {
      users: [],
      sessions: []
    };
    this.ready = this.bootstrap();
  }

  async bootstrap() {
    await this.seedIfEmpty(this.seedUsers);
  }

  async ensureReady() {
    await this.ready;
  }

  async seedIfEmpty(seedUsers = []) {
    if (!seedUsers.length) {
      return;
    }

    if (this.store) {
      if (await this.store.countUsers()) {
        return;
      }
    } else if (this.state.users.length > 0) {
      return;
    }

    for (const seedUser of seedUsers) {
      await this.saveUserRecord(seedUser);
    }
  }

  async reset(seedUsers = this.seedUsers) {
    await this.ensureReady();

    if (this.store) {
      await this.store.deleteAllSessions();
      await this.store.deleteAllUsers();
    } else {
      this.state = {
        users: [],
        sessions: []
      };
    }

    await this.seedIfEmpty(seedUsers);
  }

  async saveUserRecord(seedUser) {
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(seedUser.password, salt);
    const record = {
      userId: seedUser.userId || createId("user"),
      username: seedUser.username,
      displayName: seedUser.displayName,
      role: seedUser.role,
      groupId: seedUser.groupId || null,
      groupName: seedUser.groupName || null,
      isActive: seedUser.isActive !== false,
      passwordSalt: salt,
      passwordHash,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    if (this.store) {
      await this.store.saveUser(record);
    } else {
      this.state.users.push(record);
    }

    return sanitizeUser(record);
  }

  async findUserByUsername(username) {
    await this.ensureReady();
    if (this.store) {
      return await this.store.getUserByUsername(username);
    }
    return this.state.users.find((user) => user.username === username) || null;
  }

  async findUserById(userId) {
    await this.ensureReady();
    if (this.store) {
      return await this.store.getUserById(userId);
    }
    return this.state.users.find((user) => user.userId === userId) || null;
  }

  async createSession(user, { ipAddress = null, userAgent = null } = {}) {
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const session = {
      sessionId: createId("session"),
      userId: user.userId,
      tokenHash: hashToken(rawToken),
      createdAt: nowIso(),
      expiresAt: new Date(Date.now() + this.sessionTtlHours * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
      ipAddress,
      userAgent
    };

    if (this.store) {
      await this.store.saveSession(session);
    } else {
      this.state.sessions.push(session);
    }

    return {
      token: rawToken,
      session
    };
  }

  async login({ username, password, ipAddress = null, userAgent = null } = {}) {
    await this.ensureReady();

    const user = await this.findUserByUsername(username);
    if (!user || user.isActive === false) {
      throw new AuthenticationError("Invalid username or password", {
        code: "AUTH_INVALID_CREDENTIALS",
        statusCode: 401,
        details: { username }
      });
    }

    const attemptedHash = hashPassword(password || "", user.passwordSalt);
    const isValid = crypto.timingSafeEqual(
      Buffer.from(attemptedHash, "hex"),
      Buffer.from(user.passwordHash, "hex")
    );

    if (!isValid) {
      throw new AuthenticationError("Invalid username or password", {
        code: "AUTH_INVALID_CREDENTIALS",
        statusCode: 401,
        details: { username }
      });
    }

    const { token, session } = await this.createSession(user, { ipAddress, userAgent });
    await this.auditLog.record({
      type: "auth.login",
      actorUserId: user.userId,
      actorRole: user.role,
      username: user.username,
      sessionId: session.sessionId
    });

    return {
      token,
      tokenType: "Bearer",
      expiresAt: session.expiresAt,
      user: sanitizeUser(user)
    };
  }

  async authenticateToken(token) {
    await this.ensureReady();
    if (!token) {
      throw new AuthenticationError();
    }

    const tokenHash = hashToken(token);
    const session = this.store
      ? await this.store.getSessionByTokenHash(tokenHash)
      : this.state.sessions.find((item) => item.tokenHash === tokenHash) || null;

    if (!session || session.revokedAt) {
      throw new AuthenticationError("Invalid or expired token", {
        code: "AUTH_INVALID_TOKEN",
        statusCode: 401
      });
    }

    if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
      if (this.store) {
        await this.store.revokeSession(session.sessionId, nowIso());
      } else {
        session.revokedAt = nowIso();
      }
      throw new AuthenticationError("Invalid or expired token", {
        code: "AUTH_INVALID_TOKEN",
        statusCode: 401
      });
    }

    const user = await this.findUserById(session.userId);
    if (!user || user.isActive === false) {
      throw new AuthenticationError("Session user is unavailable", {
        code: "AUTH_USER_UNAVAILABLE",
        statusCode: 401,
        details: { userId: session.userId }
      });
    }

    return {
      token,
      session: clone({
        sessionId: session.sessionId,
        userId: session.userId,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt
      }),
      user: sanitizeUser(user)
    };
  }

  async logoutToken(token) {
    await this.ensureReady();
    if (!token) {
      return { revoked: false };
    }

    const tokenHash = hashToken(token);
    const session = this.store
      ? await this.store.getSessionByTokenHash(tokenHash)
      : this.state.sessions.find((item) => item.tokenHash === tokenHash) || null;

    if (!session || session.revokedAt) {
      return { revoked: false };
    }

    const revokedAt = nowIso();
    if (this.store) {
      await this.store.revokeSession(session.sessionId, revokedAt);
    } else {
      session.revokedAt = revokedAt;
    }

    const user = await this.findUserById(session.userId);
    await this.auditLog.record({
      type: "auth.logout",
      actorUserId: session.userId,
      actorRole: user?.role || null,
      sessionId: session.sessionId
    });

    return { revoked: true, sessionId: session.sessionId };
  }
}
