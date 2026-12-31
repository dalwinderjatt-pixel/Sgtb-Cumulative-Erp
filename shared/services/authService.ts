import crypto from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser, UserRole } from '../types/erp.ts';

function hashPassword(password: string, salt?: string): string {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, s, 64).toString('hex');
  return `${s}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export class AuthService {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureDefaultAdminIfMissing();
  }

  private ensureDefaultAdminIfMissing(): void {
    if (this.hasClaimedAdmin()) return;
    const pwHash = hashPassword('admin');
    const existing = this.db
      .prepare('SELECT id, role FROM users WHERE username = ?')
      .get('admin') as { id: number; role: string } | undefined;
    if (existing && existing.role === 'Admin') {
      this.db
        .prepare("UPDATE users SET full_name = 'Super Admin', role = 'Admin', password_hash = ?, active = 1 WHERE id = ?")
        .run(pwHash, existing.id);
      return;
    }
    if (!existing) {
      this.db
        .prepare("INSERT INTO users (username, full_name, role, password_hash, active) VALUES ('admin', 'Super Admin', 'Admin', ?, 1)")
        .run(pwHash);
    }
  }

  isUsingDefaultAdmin(): boolean {
    const admins = this.db
      .prepare("SELECT username, password_hash FROM users WHERE role = 'Admin' AND active = 1")
      .all() as Array<{ username: string; password_hash: string }>;
    if (admins.length !== 1) return false;
    const only = admins[0];
    return only.username === 'admin' && verifyPassword('admin', only.password_hash);
  }

  hasClaimedAdmin(): boolean {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND active = 1")
      .get() as { cnt: number };
    return Number(row.cnt) > 0;
  }

  hasPrincipalAccount(): boolean {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'Principal' AND active = 1")
      .get() as { cnt: number };
    return Number(row.cnt) > 0;
  }

  claimInitialAdmin(payload: { username: string; fullName: string; password: string }): {
    user: AuthUser;
    token: string;
  } {
    if (this.hasClaimedAdmin()) {
      throw new Error('Super Admin account is already configured. Please sign in.');
    }
    const username = (payload.username || 'admin').trim().toLowerCase();
    const fullName = (payload.fullName || 'Super Admin').trim();
    const password = payload.password || '';
    if (!username || !fullName) {
      throw new Error('Username and full name are required.');
    }
    if (password.length < 4) {
      throw new Error('Passcode must be at least 4 characters.');
    }

    const pwHash = hashPassword(password);
    const existing = this.db
      .prepare('SELECT id, role FROM users WHERE username = ?')
      .get(username) as { id: number; role: string } | undefined;

    let userId: number;
    if (existing) {
      if (existing.role !== 'Admin') {
        throw new Error(`Username "${username}" is already used by a ${existing.role} account. Please choose another username (e.g. admin).`);
      }
      this.db
        .prepare(
          `UPDATE users SET full_name = ?, role = 'Admin', password_hash = ?, active = 1 WHERE id = ?`
        )
        .run(fullName, pwHash, existing.id);
      userId = existing.id;
    } else {
      const res = this.db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, active)
           VALUES (?, ?, 'Admin', ?, 1)`
        )
        .run(username, fullName, pwHash);
      userId = Number(res.lastInsertRowid);
    }

    const user: AuthUser = {
      id: userId,
      username,
      fullName,
      role: 'Admin',
      active: 1,
    };
    const token = this.createSession(userId);
    return { user, token };
  }

  // Legacy alias routed strictly to Admin (Super Admin) setup
  claimInitialPrincipal(payload: { username: string; fullName: string; password: string }): {
    user: AuthUser;
    token: string;
  } {
    return this.claimInitialAdmin(payload);
  }

  login(
    username: string,
    password: string,
    loginPortal?: 'principal' | 'staff'
  ): { user: AuthUser; token: string } {
    const cleanUser = (username || '').trim().toLowerCase();
    const envPasscode = process.env.ERP_ADMIN_PASSCODE;

    const row = this.db
      .prepare('SELECT id, username, full_name, role, password_hash, active FROM users WHERE username = ?')
      .get(cleanUser) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          password_hash: string;
          active: number;
        }
      | undefined;

    if (!row) {
      if (this.isUsingDefaultAdmin()) {
        throw new Error(
          `Username "${cleanUser}" is not present on this server yet (web server storage resets after idle restarts — use the Windows EXE for permanent local storage, or sign in with default admin / admin).`
        );
      }
      throw new Error(`Username "${cleanUser}" not found.`);
    }

    if (!row.active) {
      throw new Error('This account is inactive. Please ask Super Admin to re-enable it.');
    }

    if (loginPortal === 'principal' && row.role !== 'Principal') {
      throw new Error('This portal is exclusively for Principal login. Please use Super Admin & Staff Login.');
    }
    if (loginPortal === 'staff' && row.role === 'Principal') {
      throw new Error('Principal account must sign in via the Principal Login tab.');
    }

    const matchesEnv =
      Boolean(envPasscode) &&
      row.role === 'Admin' &&
      password === envPasscode;

    if (!matchesEnv && !verifyPassword(password, row.password_hash)) {
      throw new Error('Incorrect password.');
    }

    const user: AuthUser = {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      active: row.active,
    };
    const token = this.createSession(row.id);
    return { user, token };
  }

  loginOrProvisionGoogleUser(payload: {
    email: string;
    fullName: string;
    role: 'Admin' | 'Principal';
  }): { user: AuthUser; token: string } {
    const email = (payload.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new Error('A valid verified Google email is required.');
    }
    const role: UserRole = payload.role === 'Principal' ? 'Principal' : 'Admin';
    const fullName = (payload.fullName || email).trim().slice(0, 120) || (role === 'Admin' ? 'Super Admin' : 'Principal');

    const existing = this.db
      .prepare('SELECT id, username, full_name, role, active FROM users WHERE username = ?')
      .get(email) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          active: number;
        }
      | undefined;

    let userId: number;
    let resolvedName = fullName;
    if (existing) {
      if (!existing.active) {
        throw new Error('This account has been deactivated locally by Super Admin.');
      }
      resolvedName = fullName || existing.full_name;
      this.db
        .prepare('UPDATE users SET full_name = ?, role = ? WHERE id = ?')
        .run(resolvedName, role, existing.id);
      userId = existing.id;
    } else {
      const unguessableHash = hashPassword(crypto.randomBytes(32).toString('hex'));
      const res = this.db
        .prepare('INSERT INTO users (username, full_name, role, password_hash, active) VALUES (?, ?, ?, ?, 1)')
        .run(email, resolvedName, role, unguessableHash);
      userId = Number(res.lastInsertRowid);
    }

    const user: AuthUser = {
      id: userId,
      username: email,
      fullName: resolvedName,
      role,
      active: 1,
    };
    const token = this.createSession(userId);
    return { user, token };
  }

  createSession(userId: number): string {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
    this.db
      .prepare('INSERT INTO sessions_auth (token, user_id, expires_at) VALUES (?, ?, ?)')
      .run(token, userId, expiresAt);
    return token;
  }

  verifyToken(token: string | undefined): AuthUser | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.role, u.active, s.expires_at
         FROM sessions_auth s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          active: number;
          expires_at: string;
        }
      | undefined;
    if (!row || !row.active) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      this.db.prepare('DELETE FROM sessions_auth WHERE token = ?').run(token);
      return null;
    }
    return {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      active: row.active,
    };
  }

  logout(token: string): void {
    this.db.prepare('DELETE FROM sessions_auth WHERE token = ?').run(token);
  }

  listUsers(): AuthUser[] {
    return this.db
      .prepare('SELECT id, username, full_name AS fullName, role, active FROM users ORDER BY id')
      .all() as unknown as AuthUser[];
  }

  createUser(payload: {
    username: string;
    fullName: string;
    role: UserRole;
    password: string;
  }): AuthUser {
    const allowedRoles: UserRole[] = ['Principal', 'Admin', 'Accountant', 'Exam Coordinator', 'Teacher'];
    const username = (payload.username || '').trim().toLowerCase();
    const fullName = (payload.fullName || '').trim();
    const role = payload.role;
    if (!username || !fullName || !payload.password || payload.password.length < 4) {
      throw new Error('Username, full name, and passcode (min 4 characters) are required.');
    }
    if (!allowedRoles.includes(role)) {
      throw new Error(`Invalid role: ${role}`);
    }
    const existing = this.db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined;
    if (existing) {
      throw new Error(`Username "${username}" already exists. Choose a different username.`);
    }
    const pwHash = hashPassword(payload.password);
    const res = this.db
      .prepare('INSERT INTO users (username, full_name, role, password_hash, active) VALUES (?, ?, ?, ?, 1)')
      .run(username, fullName, role, pwHash);
    return {
      id: Number(res.lastInsertRowid),
      username,
      fullName,
      role,
      active: 1,
    };
  }

  resetUserPassword(userId: number, newPassword: string): void {
    if (!userId || !newPassword || newPassword.length < 4) {
      throw new Error('New passcode must be at least 4 characters.');
    }
    const target = this.db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as { id: number } | undefined;
    if (!target) {
      throw new Error('User account not found.');
    }
    const pwHash = hashPassword(newPassword);
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(pwHash, userId);
    // Invalidate existing sessions for the reset user so they must sign in with the new passcode
    this.db.prepare('DELETE FROM sessions_auth WHERE user_id = ?').run(userId);
  }

  toggleUserActive(userId: number, active: number, actingUserId?: number): void {
    const nextActive = active ? 1 : 0;
    if (!nextActive) {
      if (actingUserId && userId === actingUserId) {
        throw new Error('You cannot deactivate your own active session account.');
      }
      const target = this.db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as { role: string } | undefined;
      if (target && target.role === 'Admin') {
        const remaining = this.db
          .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND active = 1 AND id != ?")
          .get(userId) as { cnt: number };
        if (Number(remaining.cnt) === 0) {
          throw new Error('At least one active Admin (Super Admin) account must remain enabled.');
        }
      }
    }
    this.db.prepare('UPDATE users SET active = ? WHERE id = ?').run(nextActive, userId);
    if (!nextActive) {
      this.db.prepare('DELETE FROM sessions_auth WHERE user_id = ?').run(userId);
    }
  }

  getRolePermissions(): Array<{ role: string; permissions: string[] }> {
    const rows = this.db.prepare('SELECT role, permissions_json FROM role_permissions').all() as Array<{
      role: string;
      permissions_json: string;
    }>;
    return rows.map((r) => ({ role: r.role, permissions: JSON.parse(r.permissions_json) }));
  }

  updateRolePermissions(role: string, permissions: string[]): void {
    this.db
      .prepare('INSERT OR REPLACE INTO role_permissions (role, permissions_json) VALUES (?, ?)')
      .run(role, JSON.stringify(permissions));
  }
}
