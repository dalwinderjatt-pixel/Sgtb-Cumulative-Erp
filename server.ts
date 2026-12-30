import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ErpGateway } from './shared/services/erpGateway.ts';

const PORT = 3000;
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '10mb' }));

const gateway = new ErpGateway();

const SESSION_COOKIE_NAME = 'sgtb_session';
const SESSION_MAX_AGE_SECONDS = 86400; // 24 hours
const CSRF_HEADER_VALUE = 'SGTB-ERP';

function extractBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  const token = header.slice(7).trim();
  return token || undefined;
}

function parseCookies(header?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function extractCookieToken(req: express.Request): string | undefined {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME];
  return token || undefined;
}

function isHttpsRequest(req: express.Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function buildSessionCookie(req: express.Request, value: string, maxAge: number): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  return attributes.join('; ');
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  res.setHeader('Set-Cookie', buildSessionCookie(req, token, SESSION_MAX_AGE_SECONDS));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  res.setHeader('Set-Cookie', buildSessionCookie(req, '', 0));
}

function isValidCookieCsrf(req: express.Request): boolean {
  const originHeader = req.headers.origin;
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (typeof originHeader === 'string' && originHeader.trim()) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      return Boolean(hostHeader) && originHost === hostHeader;
    } catch {
      return false;
    }
  }

  return String(req.headers['x-requested-with'] || '') === CSRF_HEADER_VALUE;
}

function authenticateRequest(
  req: express.Request,
  requireCsrfOnCookie: boolean
): { user: ReturnType<typeof gateway.auth.verifyToken>; csrfFailed: boolean } {
  const bearerToken = extractBearerToken(req);
  if (bearerToken) {
    return { user: gateway.auth.verifyToken(bearerToken), csrfFailed: false };
  }

  const cookieToken = extractCookieToken(req);
  if (!cookieToken) {
    return { user: null, csrfFailed: false };
  }

  if (requireCsrfOnCookie && !isValidCookieCsrf(req)) {
    return { user: null, csrfFailed: true };
  }

  return { user: gateway.auth.verifyToken(cookieToken), csrfFailed: false };
}

// Public bootstrap info (school branding + whether initial Super Admin claim is needed)
app.get('/api/auth/status', (_req, res) => {
  try {
    const profile = gateway.core.getSchoolProfile();
    res.json({
      hasClaimedAdmin: gateway.auth.hasClaimedAdmin(),
      hasPrincipalAccount: gateway.auth.hasPrincipalAccount(),
      isUsingDefaultAdmin: gateway.auth.isUsingDefaultAdmin(),
      schoolName: profile.schoolName,
      shortName: profile.shortName,
      address: profile.address,
      principalName: profile.principalName,
      principalPhotoData: profile.principalPhotoData || '',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/claim', (req, res) => {
  try {
    const result = gateway.auth.claimInitialAdmin(req.body || {});
    setSessionCookie(req, res, result.token);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { username, password, loginPortal } = req.body || {};
    const portal = loginPortal === 'principal' || loginPortal === 'staff' ? loginPortal : undefined;
    const result = gateway.auth.login(username, password, portal);
    setSessionCookie(req, res, result.token);
    res.json(result);
  } catch (err: any) {
    res.status(401).json({ error: err.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const bearerToken = extractBearerToken(req);
  const cookieToken = extractCookieToken(req);
  if (!bearerToken && cookieToken && !isValidCookieCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  const token = bearerToken || cookieToken;
  if (token) gateway.auth.logout(token);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const { user } = authenticateRequest(req, false);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  res.json({ user });
});

// Unified authenticated ERP RPC endpoint
app.post('/api/erp/rpc', (req, res) => {
  const { user, csrfFailed } = authenticateRequest(req, true);
  if (csrfFailed) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  try {
    const { action, payload } = req.body || {};
    if (!action || typeof action !== 'string') {
      res.status(400).json({ error: 'Missing action' });
      return;
    }
    const result = gateway.dispatch(action, payload, user);
    res.json({ data: result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Operation failed' });
  }
});

// Backup download with path confinement and Admin-only check
app.get('/api/erp/backups/:id/download', (req, res) => {
  const { user } = authenticateRequest(req, false);
  if (!user || user.role !== 'Admin') {
    res.status(401).json({ error: 'Authorized Super Admin session required.' });
    return;
  }
  try {
    const filePath = gateway.ops.getBackupFilePath(Number(req.params.id));
    res.download(filePath, path.basename(filePath));
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// Download clean automated Windows EXE builder ZIP archive (fixed file path, no user input)
const EXE_BUILDER_ZIP_NAME = 'SGTB-Platinum-School-ERP-EXE-Builder.zip';
const getExeBuilderZipPath = () => path.resolve(process.cwd(), 'downloads', EXE_BUILDER_ZIP_NAME);

app.get('/api/download/exe-builder/info', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const zipPath = getExeBuilderZipPath();
  if (!fs.existsSync(zipPath)) {
    res.json({ exists: false, fileName: EXE_BUILDER_ZIP_NAME, sizeBytes: 0, updatedAt: null });
    return;
  }
  const stat = fs.statSync(zipPath);
  res.json({
    exists: true,
    fileName: EXE_BUILDER_ZIP_NAME,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    version: Math.floor(stat.mtimeMs),
  });
});

app.get('/api/download/exe-builder', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const zipPath = getExeBuilderZipPath();
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'EXE builder archive not found.' });
    return;
  }
  res.download(zipPath, EXE_BUILDER_ZIP_NAME, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: 'EXE builder archive not found.' });
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SGTB Platinum School ERP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
