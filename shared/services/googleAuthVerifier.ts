import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface FirebasePublicConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  name: string;
}

export interface VerifiedCloudRole {
  role: 'Admin' | 'Principal';
  schoolId: string;
  isSuperAdmin: boolean;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'dalwinderjatt@gmail.com';
const DEFAULT_SCHOOL_ID = 'sgtb-platinum';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

function loadFirebasePublicConfig(): FirebasePublicConfig {
  const candidates: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  if (typeof __dirname !== 'undefined') {
    candidates.push(
      path.resolve(__dirname, '../firebase-applet-config.json'),
      path.resolve(__dirname, '../../firebase-applet-config.json')
    );
  }
  const resourcesPath = (process as { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    candidates.push(
      path.resolve(resourcesPath, 'app.asar/firebase-applet-config.json'),
      path.resolve(resourcesPath, 'firebase-applet-config.json')
    );
  }
  if (process.argv?.[1]) {
    const entryDir = path.dirname(path.resolve(process.argv[1]));
    candidates.push(
      path.resolve(entryDir, 'firebase-applet-config.json'),
      path.resolve(entryDir, '../firebase-applet-config.json')
    );
  }
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (raw?.projectId && raw?.firestoreDatabaseId) {
          return {
            projectId: String(raw.projectId),
            firestoreDatabaseId: String(raw.firestoreDatabaseId),
          };
        }
      }
    } catch {
      // Try next candidate
    }
  }
  throw new Error('Firebase configuration file (firebase-applet-config.json) not found.');
}

function decodeBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Unable to fetch Google public signing certificates. Check internet connection.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = {
    certs,
    expiresAtMs: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

export async function verifyFirebaseGoogleToken(idToken: string): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing Google Sign-In ID token.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Google Sign-In token.');
  }

  let header: { alg?: string; kid?: string };
  let payload: Record<string, any>;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
    payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  } catch {
    throw new Error('Invalid Google Sign-In token encoding.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Google token signature algorithm.');
  }

  const config = loadFirebasePublicConfig();
  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Google token signing key not recognized. Please sign in again.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signature = decodeBase64Url(parts[2]);
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Google token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${config.projectId}`;
  if (payload.aud !== config.projectId) {
    throw new Error('Google token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Google token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid Google user identifier.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Google Sign-In session expired. Please click Sign in with Google again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue timestamp.');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    throw new Error('Invalid token auth timestamp.');
  }
  if (payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email.includes('@')) {
    throw new Error('A verified Google email address is required.');
  }

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: String(payload.name || payload.email).trim().slice(0, 120),
  };
}

export async function resolveVerifiedCloudRole(
  idToken: string,
  verified: VerifiedFirebaseToken,
  requestedSchoolId?: string
): Promise<VerifiedCloudRole> {
  const cleanSchoolId =
    requestedSchoolId && /^[a-zA-Z0-9_-]{2,64}$/.test(requestedSchoolId.trim())
      ? requestedSchoolId.trim()
      : DEFAULT_SCHOOL_ID;

  if (verified.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      role: 'Admin',
      schoolId: cleanSchoolId,
      isSuperAdmin: true,
    };
  }

  const config = loadFirebasePublicConfig();
  const memberUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(config.firestoreDatabaseId)}/documents/schools/${encodeURIComponent(
    cleanSchoolId
  )}/members/${encodeURIComponent(verified.uid)}`;

  const res = await fetch(memberUrl, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(
      `Google account (${verified.email}) is not yet authorized for institute "${cleanSchoolId}". Ask your Super Admin to add this email inside Backup & Restore → Free Cloud Sync.`
    );
  }

  const docJson = (await res.json()) as {
    fields?: {
      status?: { stringValue?: string };
      role?: { stringValue?: string };
    };
  };
  const status = docJson?.fields?.status?.stringValue;
  const role = docJson?.fields?.role?.stringValue;

  if (status !== 'Active' || (role !== 'Admin' && role !== 'Principal')) {
    throw new Error(
      `Google account (${verified.email}) does not have active access for institute "${cleanSchoolId}".`
    );
  }

  return {
    role,
    schoolId: cleanSchoolId,
    isSuperAdmin: false,
  };
}
