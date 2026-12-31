import { AuthUser } from '../../shared/types/erp';

declare global {
  interface Window {
    erpApi?: {
      isElectron: boolean;
      authStatus: () => Promise<AuthStatus>;
      claimPrincipal: (payload: { username: string; fullName: string; password: string }) => Promise<{ user: AuthUser; token: string }>;
      login: (payload: { username: string; password: string; loginPortal?: 'principal' | 'staff' }) => Promise<{ user: AuthUser; token: string }>;
      loginWithGoogle: (payload: { idToken: string; schoolId?: string; loginPortal?: 'principal' | 'staff' }) => Promise<{ user: AuthUser; token: string; schoolId: string; cloudRole: 'Admin' | 'Principal'; isSuperAdmin: boolean }>;
      logout: (token: string) => Promise<{ ok: boolean }>;
      rpc: (token: string, action: string, payload?: any) => Promise<any>;
      printDocument: (options?: { landscape?: boolean; suggestedFileName?: string }) => Promise<{ ok: boolean; error?: string }>;
      printToPdf: (options?: { landscape?: boolean; suggestedFileName?: string }) => Promise<{ canceled: boolean; filePath?: string }>;
      exportBackupFile: (backupId: number) => Promise<{ canceled: boolean; filePath?: string }>;
      setPendingCloudSync?: (pending: boolean) => void;
      confirmCloseWindow?: () => Promise<{ ok: boolean }>;
      onCloseRequested?: (callback: () => void) => () => void;
    };
  }
}

export interface AuthStatus {
  hasClaimedAdmin: boolean;
  hasPrincipalAccount?: boolean;
  isUsingDefaultAdmin?: boolean;
  schoolName: string;
  shortName: string;
  address: string;
  principalName: string;
  principalPhotoData?: string;
}

// Keep auth token strictly in memory (never localStorage/sessionStorage)
let memoryToken: string = '';
let hasActiveSession = false;
let unauthorizedHandler: ((message: string) => void) | null = null;
const CSRF_HEADERS = { 'X-Requested-With': 'SGTB-ERP' };

function getWebAuthHeaders(extra?: Record<string, string>, tokenOverride?: string): Record<string, string> {
  const token = tokenOverride !== undefined ? tokenOverride : memoryToken;
  return {
    ...CSRF_HEADERS,
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function setAuthToken(token: string) {
  memoryToken = token;
  if (token) hasActiveSession = true;
}

export function getAuthToken(): string {
  return memoryToken;
}

export function setUnauthorizedHandler(handler: ((message: string) => void) | null) {
  unauthorizedHandler = handler;
}

function handleUnauthorized(message: string) {
  memoryToken = '';
  hasActiveSession = false;
  if (unauthorizedHandler) {
    unauthorizedHandler(message);
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.erpApi?.isElectron);
}

export async function getAuthStatus(): Promise<AuthStatus> {
  if (window.erpApi) {
    return window.erpApi.authStatus();
  }
  const res = await fetch('/api/auth/status', { credentials: 'include' });
  if (!res.ok) throw new Error('Unable to connect to ERP server.');
  return res.json();
}

export async function restoreSession(): Promise<AuthUser | null> {
  if (window.erpApi) {
    return null;
  }
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers: getWebAuthHeaders(),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    if (data?.user) {
      hasActiveSession = true;
      return data.user as AuthUser;
    }
    return null;
  } catch {
    return null;
  }
}

export async function claimInitialPrincipal(payload: {
  username: string;
  fullName: string;
  password: string;
}): Promise<{ user: AuthUser; token: string }> {
  const result = window.erpApi
    ? await window.erpApi.claimPrincipal(payload)
    : await fetch('/api/auth/claim', {
        method: 'POST',
        credentials: 'include',
        headers: getWebAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Setup failed');
        return j;
      });
  if (!result?.token) {
    throw new Error('Authentication setup failed to issue a session token.');
  }
  memoryToken = result.token;
  hasActiveSession = true;
  return result;
}

export const claimInitialAdmin = claimInitialPrincipal;

export async function loginUser(
  username: string,
  password: string,
  loginPortal?: 'principal' | 'staff'
): Promise<{ user: AuthUser; token: string }> {
  const result = window.erpApi
    ? await window.erpApi.login({ username, password, loginPortal })
    : await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: getWebAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ username, password, loginPortal }),
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Sign-in failed');
        return j;
      });
  if (!result?.token) {
    throw new Error('Sign-in failed to issue a session token.');
  }
  memoryToken = result.token;
  hasActiveSession = true;
  return result;
}

export async function loginWithGoogle(
  idToken: string,
  schoolId?: string,
  loginPortal?: 'principal' | 'staff'
): Promise<{ user: AuthUser; token: string; schoolId: string; cloudRole: 'Admin' | 'Principal'; isSuperAdmin: boolean }> {
  const result = window.erpApi
    ? await window.erpApi.loginWithGoogle({ idToken, schoolId, loginPortal })
    : await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: getWebAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ idToken, schoolId, loginPortal }),
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Google sign-in failed');
        return j;
      });
  if (!result?.token) {
    throw new Error('Google sign-in failed to issue a session token.');
  }
  memoryToken = result.token;
  hasActiveSession = true;
  return result;
}

export async function logoutUser(): Promise<void> {
  const token = memoryToken;
  memoryToken = '';
  hasActiveSession = false;
  if (window.erpApi) {
    if (!token) return;
    try {
      await window.erpApi.logout(token);
    } catch {
      // Ignore errors during sign-out cleanup
    }
    return;
  }
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: getWebAuthHeaders(undefined, token),
    });
  } catch {
    // Ignore network errors during sign-out cleanup
  }
}

const DATA_MUTATING_ACTIONS = new Set([
  'exams:save',
  'exams:applyStandardDefaults',
  'exams:saveSubjectConfigBatch',
  'exams:clearClassSubjectConfig',
  'exams:copyClassSubjectConfig',
  'exams:validateWeightages',
  'exams:lockOrApprove',
  'exams:saveGradingRule',
  'exams:saveSchedule',
  'exams:mergeThirdLangToPus',
  'marks:saveBatch',
  'marks:saveCoScholastic',
  'masters:saveSubject',
  'masters:saveAllocation',
  'masters:saveTeacher',
  'masters:deleteTeacher',
  'masters:saveClass',
  'masters:deleteClass',
  'masters:saveSection',
  'masters:deleteSection',
  'masters:saveSession',
  'masters:saveProfile',
  'masters:saveRoom',
  'masters:saveMeta',
  'users:create',
  'users:resetPassword',
  'users:toggleActive',
  'users:saveModuleConfig',
  'users:savePermissions',
  'settings:savePreferences',
  'settings:importBundle',
  'students:save',
  'students:recalculateRoll',
  'students:withdraw',
  'students:delete',
  'students:bulkDelete',
  'students:promote',
  'students:addDoc',
  'students:bulkImport',
  'students:saveSubjectChoices',
  'students:saveSubjectChoicesBatch',
  'attendance:saveBatch',
  'remedial:save',
  'fees:saveHead',
  'fees:saveStructure',
  'fees:collect',
  'fees:cancelOrRefund',
  'fees:overrideEligibility',
  'accounting:saveAccount',
  'accounting:postJournal',
  'timetable:saveSlot',
  'timetable:autoGenerate',
  'seating:generate',
  'seating:swap',
  'backups:restore',
  'backups:importFullData',
]);

function notifyDataChanged(action: string) {
  if (typeof window === 'undefined') return;
  if (DATA_MUTATING_ACTIONS.has(action)) {
    window.dispatchEvent(new CustomEvent('sgtb:data-changed', { detail: { action } }));
  }
}

export function onDataChanged(callback: (action: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const action = (e as CustomEvent<{ action?: string }>).detail?.action || '';
    callback(action);
  };
  window.addEventListener('sgtb:data-changed', handler);
  return () => window.removeEventListener('sgtb:data-changed', handler);
}

export async function erpRpc<T = any>(action: string, payload?: any): Promise<T> {
  if (window.erpApi) {
    if (!memoryToken) {
      const msg = 'Authentication required. Please sign in.';
      handleUnauthorized(msg);
      throw new Error(msg);
    }
    try {
      const data = await window.erpApi.rpc(memoryToken, action, payload);
      notifyDataChanged(action);
      return data;
    } catch (err: any) {
      const msg = err?.message || 'Request failed';
      if (msg.includes('Authentication required') || msg.includes('Unauthorized')) {
        handleUnauthorized(msg);
      }
      throw err;
    }
  }
  if (!memoryToken && !hasActiveSession) {
    const msg = 'Authentication required. Please sign in.';
    handleUnauthorized(msg);
    throw new Error(msg);
  }
  const res = await fetch('/api/erp/rpc', {
    method: 'POST',
    credentials: 'include',
    headers: getWebAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action, payload }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.error || `Request failed (${res.status})`;
    if (res.status === 401) {
      handleUnauthorized(msg);
    }
    throw new Error(msg);
  }
  notifyDataChanged(action);
  return json.data as T;
}

export async function downloadBackup(backupId: number, fileName: string): Promise<void> {
  if (window.erpApi) {
    if (!memoryToken) {
      const msg = 'Authentication required. Please sign in.';
      handleUnauthorized(msg);
      throw new Error(msg);
    }
    await window.erpApi.exportBackupFile(backupId);
    return;
  }
  if (!memoryToken && !hasActiveSession) {
    const msg = 'Authentication required. Please sign in.';
    handleUnauthorized(msg);
    throw new Error(msg);
  }
  const res = await fetch(`/api/erp/backups/${backupId}/download`, {
    credentials: 'include',
    headers: getWebAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Download failed' }));
    const msg = err.error || 'Download failed';
    if (res.status === 401) {
      handleUnauthorized(msg);
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
