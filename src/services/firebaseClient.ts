import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { erpRpc } from './apiClient';
import { optimizeImageDataUrl } from '../utils/imageOptimize';

export const DEFAULT_SCHOOL_ID = 'sgtb-platinum';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'dalwinderjatt@gmail.com';

const app = initializeApp(firebaseConfig);
/* CRITICAL: Always pass explicit firestoreDatabaseId rather than relying on (default) */
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatCloudError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    const link = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
    return `Free daily cloud sync limit reached for today. It automatically resets tomorrow (midnight Pacific) at ₹0 cost. Details: ${link}`;
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before finishing.';
  }
  if (
    raw.includes('auth/network-request-failed') ||
    raw.includes('the client is offline') ||
    raw.includes('Failed to fetch')
  ) {
    return 'Internet connection nahi hai. Local computer par sara kaam offline normal chalta rahega — internet aane par dubara Cloud Sync / Push karein.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'Desktop EXE se Google Sign-In ke liye Firebase Console → Authentication → Settings → Authorized domains mein "127.0.0.1" add karein.';
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Access denied by cloud security rules. Make sure your verified Google email is authorized for this institute.';
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error) return formatCloudError(new Error(parsed.error));
  } catch {
    // Plain message
  }
  return raw;
}

// Startup Firestore connectivity probe
async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeCloudAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function signInCloudWithGoogle(): Promise<User> {
  const res = await signInWithPopup(auth, googleProvider);
  return res.user;
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export function isCloudSuperAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

/** Kept for backward compatibility */
export const isCloudAdminUser = isCloudSuperAdmin;

const clampStr = (val: unknown, max: number, fallback = ''): string => {
  const s = String(val ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
};

const clampNum = (val: unknown, min: number, max: number): number => {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
};

export function emailToKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/@/g, '_at_')
    .replace(/\./g, '_dot_')
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 128);
}

export function slugifySchoolId(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned.length >= 2 ? cleaned : `institute-${Date.now()}`;
}

export function getUrlSchoolId(): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URLSearchParams(window.location.search).get('school');
  if (!val) return null;
  const trimmed = val.trim();
  return /^[a-zA-Z0-9_-]{2,64}$/.test(trimmed) ? trimmed : null;
}

export const PUBLIC_CLOUD_APP_URL = 'https://sgtb-platinum-school-erp.ai.studio';

export function buildInstituteShareUrl(schoolId: string): string {
  if (typeof window === 'undefined') {
    return `${PUBLIC_CLOUD_APP_URL}/?school=${encodeURIComponent(schoolId)}`;
  }
  const host = (window.location.hostname || '').toLowerCase();
  const isLocalApp =
    window.location.protocol === 'file:' ||
    host === '127.0.0.1' ||
    host === 'localhost' ||
    host === '';
  const baseUrl = isLocalApp
    ? `${PUBLIC_CLOUD_APP_URL}/`
    : `${window.location.origin}${window.location.pathname}`;
  const url = new URL(baseUrl);
  url.searchParams.set('school', schoolId);
  return url.toString();
}

export interface CloudInstitute {
  schoolId: string;
  ownerUid: string;
  schoolName: string;
  sessionName: string;
  address?: string;
  principalName?: string;
  role?: 'SuperAdmin' | 'Admin' | 'Principal';
}

export interface CloudClassStat {
  className: string;
  totalStudents: number;
  passedCount: number;
  failedCount: number;
  passPct: number;
  avgPct: number;
  topStudent: string;
}

export interface CloudTeacherStat {
  teacherName: string;
  subjectName: string;
  studentsTaught: number;
  passPct: number;
  avgPct: number;
}

export interface CloudExamStatus {
  examName: string;
  isLocked: boolean;
  isApproved: boolean;
}

export interface CloudSnapshotData {
  schoolId: string;
  snapshotId: string;
  sessionName: string;
  examName: string;
  totalStudents: number;
  presentToday: number;
  attendancePct: number;
  totalFeeCollected: number;
  totalFeeDue: number;
  totalFeeBilled: number;
  overallPassPct: number;
  overallAvgPct: number;
  defaulterCount: number;
  classStats: CloudClassStat[];
  teacherStats: CloudTeacherStat[];
  examStatusList: CloudExamStatus[];
  syncedByUid: string;
  syncedByName: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface CloudMemberRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'Admin' | 'Principal';
  status: 'Active' | 'Revoked';
  addedByUid: string;
}

export interface CloudInviteRecord {
  inviteId: string;
  email: string;
  role: 'Admin' | 'Principal';
  status: 'Pending' | 'Claimed' | 'Revoked';
  createdByUid: string;
  claimedByUid?: string;
}

export async function listAllInstitutes(): Promise<CloudInstitute[]> {
  const path = 'schools';
  try {
    const snap = await getDocs(query(collection(db, 'schools'), limit(20)));
    return snap.docs.map((d) => ({
      ...(d.data() as CloudInstitute),
      role: 'SuperAdmin',
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getSchoolProfile(schoolId: string): Promise<CloudInstitute | null> {
  const path = `schools/${schoolId}`;
  try {
    const snap = await getDoc(doc(db, 'schools', schoolId));
    return snap.exists() ? (snap.data() as CloudInstitute) : null;
  } catch {
    return null;
  }
}

async function getMyAccessIndexIds(user: User): Promise<string[]> {
  if (!user.email || !user.emailVerified) return [];
  const normalized = user.email.trim().toLowerCase();
  const key = emailToKey(normalized);
  const found = new Set<string>();

  // 1. Per-school entries (/accessIndex/{emailKey}/schools/{schoolId}) — writable by Super Admin, Owner & Operator
  try {
    const entriesSnap = await getDocs(
      query(
        collection(db, 'accessIndex', key, 'schools'),
        where('email', '==', normalized),
        limit(10)
      )
    );
    for (const d of entriesSnap.docs) {
      const sid = d.data()?.schoolId || d.id;
      if (typeof sid === 'string' && sid.trim()) found.add(sid.trim());
    }
  } catch {
    // Fall through to legacy index
  }

  // 2. Legacy array doc (/accessIndex/{emailKey}) — backward compatibility
  try {
    const snap = await getDoc(doc(db, 'accessIndex', key));
    if (snap.exists()) {
      const ids = snap.data()?.schoolIds;
      if (Array.isArray(ids)) {
        for (const id of ids) {
          if (typeof id === 'string' && id.trim()) found.add(id.trim());
        }
      }
    }
  } catch {
    // Legacy doc may not exist
  }

  return Array.from(found);
}

async function upsertAccessEntry(
  email: string,
  schoolId: string,
  role: 'Admin' | 'Principal'
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  const normalized = email.trim().toLowerCase();
  const key = emailToKey(normalized);
  const path = `accessIndex/${key}/schools/${schoolId}`;
  const ref = doc(db, 'accessIndex', key, 'schools', schoolId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        emailKey: key,
        schoolId,
        email: normalized,
        role,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.role !== role) {
      await updateDoc(ref, {
        role,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function deleteAccessEntry(email: string, schoolId: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const key = emailToKey(normalized);
  const ref = doc(db, 'accessIndex', key, 'schools', schoolId);
  try {
    await deleteDoc(ref);
  } catch {
    // Non-fatal if entry was already removed
  }
}

async function upsertAccessIndexAdd(email: string, schoolId: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const key = emailToKey(normalized);
  const ref = doc(db, 'accessIndex', key);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        emailKey: key,
        email: normalized,
        schoolIds: [schoolId],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingIds: string[] = Array.isArray(snap.data()?.schoolIds) ? snap.data().schoolIds : [];
      if (existingIds.includes(schoolId)) return;
      const nextIds = [...existingIds, schoolId].slice(0, 10);
      await updateDoc(ref, {
        schoolIds: nextIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Legacy doc is only writable by Super Admin; per-school entry handles Operators/Owners
  }
}

async function upsertAccessIndexRemove(email: string, schoolId: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const key = emailToKey(normalized);
  const ref = doc(db, 'accessIndex', key);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existingIds: string[] = Array.isArray(snap.data()?.schoolIds) ? snap.data().schoolIds : [];
    const nextIds = existingIds.filter((id) => id !== schoolId);
    if (nextIds.length === 0) {
      await deleteDoc(ref);
    } else {
      await updateDoc(ref, {
        schoolIds: nextIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal if index entry was already cleared
  }
}

export async function syncExistingAccessEntries(
  schoolId: string,
  invites: CloudInviteRecord[],
  members: CloudMemberRecord[]
): Promise<number> {
  const user = auth.currentUser;
  if (!user) return 0;
  const isSuper = isCloudSuperAdmin(user);
  const seen = new Set<string>();
  let synced = 0;

  for (const mem of members) {
    if (mem.status !== 'Active') continue;
    const em = (mem.email || '').trim().toLowerCase();
    if (!em || seen.has(em)) continue;
    seen.add(em);
    try {
      await upsertAccessEntry(em, schoolId, mem.role);
      if (isSuper) await upsertAccessIndexAdd(em, schoolId);
      synced++;
    } catch {
      // Skip individual failures without breaking other principals
    }
  }

  for (const inv of invites) {
    if (inv.status !== 'Pending' && inv.status !== 'Claimed') continue;
    const em = (inv.email || '').trim().toLowerCase();
    if (!em || seen.has(em)) continue;
    seen.add(em);
    try {
      await upsertAccessEntry(em, schoolId, inv.role);
      if (isSuper) await upsertAccessIndexAdd(em, schoolId);
      synced++;
    } catch {
      // Skip individual failures without breaking other principals
    }
  }

  return synced;
}

export async function claimPendingInviteForSchool(
  schoolId: string
): Promise<{ ok: boolean; role: 'Admin' | 'Principal' | null }> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) return { ok: false, role: null };
  if (isCloudSuperAdmin(user)) return { ok: true, role: 'Admin' };

  const memberPath = `schools/${schoolId}/members/${user.uid}`;
  try {
    const memberSnap = await getDoc(doc(db, memberPath));
    if (memberSnap.exists()) {
      const data = memberSnap.data();
      if (data?.status === 'Active') {
        return { ok: true, role: (data.role as 'Admin' | 'Principal') || 'Principal' };
      }
      if (data?.status === 'Revoked') {
        return { ok: false, role: null };
      }
    }
  } catch {
    // Proceed to check invite
  }

  const invitesPath = `schools/${schoolId}/invites`;
  let invSnap;
  try {
    const q = query(
      collection(db, invitesPath),
      where('email', '==', user.email.toLowerCase()),
      limit(10)
    );
    invSnap = await getDocs(q);
  } catch (error) {
    // School workspace may not exist yet or user is not listed in this school's invites
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
      return { ok: false, role: null };
    }
    handleFirestoreError(error, OperationType.LIST, invitesPath);
  }

  if (!invSnap || invSnap.empty) return { ok: false, role: null };

  const invDoc = invSnap.docs.find((d) => d.data()?.status === 'Pending');
  if (!invDoc) return { ok: false, role: null };
  const invData = invDoc.data();
  const role: 'Admin' | 'Principal' = invData?.role === 'Admin' ? 'Admin' : 'Principal';
  const inviteId = invDoc.id;

  try {
    // Atomic batch: update invite Pending -> Claimed AND create member doc matching exact invite role
    const batch = writeBatch(db);
    batch.update(doc(db, invitesPath, inviteId), {
      status: 'Claimed',
      claimedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'schools', schoolId, 'members', user.uid), {
      uid: user.uid,
      email: user.email.toLowerCase(),
      displayName: clampStr(user.displayName || user.email, 120, role),
      role,
      status: 'Active',
      addedByUid: inviteId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, role };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, invitesPath);
  }
}

export async function resolveUserInstitutes(user: User): Promise<CloudInstitute[]> {
  if (isCloudSuperAdmin(user)) {
    const all = await listAllInstitutes();
    return all;
  }

  const urlSchoolId = getUrlSchoolId();
  const indexedIds = await getMyAccessIndexIds(user);
  // Check URL school, accessIndex schools, and the primary default school ID (avoid probing uncreated legacy IDs)
  const primaryCandidates = Array.from(
    new Set([
      ...(urlSchoolId ? [urlSchoolId] : []),
      ...indexedIds,
      DEFAULT_SCHOOL_ID,
    ])
  ).slice(0, 10);

  const authorized: CloudInstitute[] = [];
  for (const sid of primaryCandidates) {
    try {
      const claim = await claimPendingInviteForSchool(sid);
      if (claim.ok && claim.role) {
        const prof = await getSchoolProfile(sid);
        authorized.push({
          schoolId: sid,
          ownerUid: prof?.ownerUid || '',
          schoolName: prof?.schoolName || sid,
          sessionName: prof?.sessionName || '2026-2027',
          address: prof?.address || '',
          principalName: prof?.principalName || '',
          role: claim.role,
        });
      }
    } catch (err) {
      console.warn(`Institute check skipped for "${sid}":`, err);
    }
  }

  return authorized;
}

export async function resolveActiveGoogleSchoolId(user: User): Promise<{
  schoolId: string;
  role: 'Admin' | 'Principal';
  institutes: CloudInstitute[];
}> {
  const urlSchoolId = getUrlSchoolId();
  const list = await resolveUserInstitutes(user);

  if (isCloudSuperAdmin(user)) {
    const pickedId =
      (urlSchoolId && urlSchoolId) ||
      list.find((i) => i.schoolId === DEFAULT_SCHOOL_ID)?.schoolId ||
      list[0]?.schoolId ||
      DEFAULT_SCHOOL_ID;
    return {
      schoolId: pickedId,
      role: 'Admin',
      institutes: list,
    };
  }

  if (list.length === 0) {
    throw new Error(
      `Google email (${user.email || 'unknown'}) abhi kisi institute mein authorized nahi hai. Pehle Super Admin (${BOOTSTRAPPED_ADMIN_EMAIL}) se Backup & Restore → Free Cloud Sync mein is email ko Operator (Admin) ya Principal ke roop mein Authorize karein.`
    );
  }

  const picked =
    (urlSchoolId && list.find((i) => i.schoolId === urlSchoolId)) ||
    list.find((i) => i.schoolId === DEFAULT_SCHOOL_ID) ||
    list[0];

  return {
    schoolId: picked.schoolId,
    role: picked.role === 'Admin' ? 'Admin' : 'Principal',
    institutes: list,
  };
}

const ensuredWorkspaces = new Map<string, string>();

export async function ensureSchoolWorkspace(
  schoolId: string,
  meta: {
    schoolName: string;
    sessionName: string;
    address?: string;
    principalName?: string;
  },
  options?: { force?: boolean }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  const schoolName = clampStr(meta.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL', 150, 'School');
  const sessionName = clampStr(meta.sessionName || '2026-2027', 30, '2026-2027');
  const address = clampStr(meta.address || '', 300);
  const principalName = clampStr(meta.principalName || '', 120);
  const cacheKey = `${user.uid}|${schoolName}|${sessionName}|${address}|${principalName}`;

  if (!options?.force && ensuredWorkspaces.get(schoolId) === cacheKey) {
    return;
  }

  const path = `schools/${schoolId}`;
  const ref = doc(db, 'schools', schoolId);
  try {
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      await setDoc(ref, {
        schoolId,
        ownerUid: user.uid,
        schoolName,
        sessionName,
        address,
        principalName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (isCloudSuperAdmin(user) || snap.data()?.ownerUid === user.uid) {
      const existing = snap.data();
      if (
        existing?.schoolName !== schoolName ||
        existing?.sessionName !== sessionName ||
        (existing?.address || '') !== address ||
        (existing?.principalName || '') !== principalName
      ) {
        await updateDoc(ref, {
          schoolName,
          sessionName,
          address,
          principalName,
          updatedAt: serverTimestamp(),
        });
      }
    }
    ensuredWorkspaces.set(schoolId, cacheKey);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushCloudSnapshot(
  schoolId: string,
  input: {
    schoolName: string;
    sessionName: string;
    address?: string;
    principalName?: string;
    examName: string;
    dash: any;
    analysis: any;
    exams: any[];
    defaulterCount: number;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');

  // Only Super Admin creates/updates the root school metadata doc; Operators push directly to snapshots
  if (isCloudSuperAdmin(user)) {
    await ensureSchoolWorkspace(schoolId, {
      schoolName: input.schoolName,
      sessionName: input.sessionName,
      address: input.address,
      principalName: input.principalName,
    });
  }

  const kpis = input.dash?.kpis || {};
  const presentToday = clampNum(kpis.presentToday ?? 0, 0, 100000);
  const markedToday = clampNum(kpis.totalMarkedToday ?? 0, 0, 100000);
  const attendancePct = markedToday > 0 ? Number(((presentToday / markedToday) * 100).toFixed(1)) : 0;

  const classStats: CloudClassStat[] = (input.analysis?.classPerformance || [])
    .slice(0, 25)
    .map((cp: any) => ({
      className: clampStr(cp.className, 60, 'Class'),
      totalStudents: clampNum(cp.totalStudents ?? 0, 0, 10000),
      passedCount: clampNum(cp.passedCount ?? 0, 0, 10000),
      failedCount: clampNum(cp.failedCount ?? 0, 0, 10000),
      passPct: clampNum(Number(cp.passPercentage ?? 0).toFixed(1), 0, 100),
      avgPct: clampNum(Number(cp.averagePercentage ?? 0).toFixed(1), 0, 100),
      topStudent: clampStr(cp.topStudent || '—', 80, '—'),
    }));

  const teacherStats: CloudTeacherStat[] = (input.analysis?.teacherPerformance || [])
    .slice(0, 40)
    .map((tp: any) => ({
      teacherName: clampStr(tp.teacherName, 80, 'Teacher'),
      subjectName: clampStr(tp.primarySubject || '—', 60, '—'),
      studentsTaught: clampNum(tp.studentsTaught ?? 0, 0, 10000),
      passPct: clampNum(Number(tp.passPercentage ?? 0).toFixed(1), 0, 100),
      avgPct: clampNum(Number(tp.subjectAveragePct ?? 0).toFixed(1), 0, 100),
    }));

  const examStatusList: CloudExamStatus[] = (input.exams || [])
    .slice(0, 12)
    .map((ex: any) => ({
      examName: clampStr(ex.name, 60, 'Exam'),
      isLocked: Boolean(ex.isLocked),
      isApproved: Boolean(ex.isApproved),
    }));

  const totalFeeCollected = clampNum(kpis.monthlyFeeCollection ?? kpis.totalFeeCollected ?? 0, 0, 1000000000);
  const totalFeeDue = clampNum(kpis.totalFeeDues ?? 0, 0, 1000000000);
  const totalFeeBilled = clampNum(totalFeeCollected + totalFeeDue, 0, 1000000000);

  const avgClassPct =
    classStats.length > 0
      ? Number((classStats.reduce((s, c) => s + c.avgPct, 0) / classStats.length).toFixed(1))
      : 0;

  const snapPath = `schools/${schoolId}/snapshots/latest`;
  const snapRef = doc(db, 'schools', schoolId, 'snapshots', 'latest');

  try {
    const existing = await getDoc(snapRef);
    const payload = {
      schoolId,
      snapshotId: 'latest',
      sessionName: clampStr(input.sessionName || '2026-2027', 30, '2026-2027'),
      examName: clampStr(input.examName || 'Half Yearly', 80, 'Exam'),
      totalStudents: clampNum(kpis.totalStudents ?? 0, 0, 100000),
      presentToday,
      attendancePct: clampNum(attendancePct, 0, 100),
      totalFeeCollected,
      totalFeeDue,
      totalFeeBilled,
      overallPassPct: clampNum(Number(kpis.overallPassPercentage ?? 0).toFixed(1), 0, 100),
      overallAvgPct: clampNum(avgClassPct, 0, 100),
      defaulterCount: clampNum(input.defaulterCount ?? 0, 0, 100000),
      classStats,
      teacherStats,
      examStatusList,
      syncedByUid: user.uid,
      syncedByName: clampStr(user.displayName || user.email || 'Admin', 120, 'Admin'),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(snapRef, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(snapRef, {
        sessionName: payload.sessionName,
        examName: payload.examName,
        totalStudents: payload.totalStudents,
        presentToday: payload.presentToday,
        attendancePct: payload.attendancePct,
        totalFeeCollected: payload.totalFeeCollected,
        totalFeeDue: payload.totalFeeDue,
        totalFeeBilled: payload.totalFeeBilled,
        overallPassPct: payload.overallPassPct,
        overallAvgPct: payload.overallAvgPct,
        defaulterCount: payload.defaulterCount,
        classStats: payload.classStats,
        teacherStats: payload.teacherStats,
        examStatusList: payload.examStatusList,
        syncedByUid: payload.syncedByUid,
        syncedByName: payload.syncedByName,
        updatedAt: payload.updatedAt,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, snapPath);
  }
}

export async function authorizeInstituteEmail(
  schoolId: string,
  email: string,
  role: 'Admin' | 'Principal'
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@') || normalized.length > 200) {
    throw new Error('Please enter a valid Google email address.');
  }

  // Ensure the per-school access entry exists for ALL managers (Super Admin, Owner, Operator)
  try {
    if (isCloudSuperAdmin(user)) {
      const existingProf = await getSchoolProfile(schoolId);
      if (!existingProf) {
        await ensureSchoolWorkspace(schoolId, {
          schoolName: 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL',
          sessionName: '2026-2027',
        });
      }
    }

    // Reactivate existing revoked member with same email, or skip creating duplicate pending invite
    const existingAccess = await listSchoolAccess(schoolId).catch(() => ({ invites: [], members: [] }));
    const existingMember = existingAccess.members.find(
      (m) => (m.email || '').trim().toLowerCase() === normalized
    );

    if (existingMember) {
      if (existingMember.status === 'Revoked') {
        await updateDoc(doc(db, 'schools', schoolId, 'members', existingMember.uid), {
          status: 'Active',
          updatedAt: serverTimestamp(),
        });
      }
      await upsertAccessEntry(normalized, schoolId, existingMember.role || role);
      if (isCloudSuperAdmin(user)) {
        await upsertAccessIndexAdd(normalized, schoolId);
      }
      return existingMember.uid;
    }

    const existingPending = existingAccess.invites.find(
      (inv) => (inv.email || '').trim().toLowerCase() === normalized && inv.status === 'Pending'
    );
    if (existingPending) {
      await upsertAccessEntry(normalized, schoolId, existingPending.role || role);
      if (isCloudSuperAdmin(user)) {
        await upsertAccessIndexAdd(normalized, schoolId);
      }
      return existingPending.inviteId;
    }

    const inviteId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await setDoc(doc(db, 'schools', schoolId, 'invites', inviteId), {
      inviteId,
      email: normalized,
      role,
      status: 'Pending',
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await upsertAccessEntry(normalized, schoolId, role);
    if (isCloudSuperAdmin(user)) {
      await upsertAccessIndexAdd(normalized, schoolId);
    }
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolId}/invites`);
  }
}

export async function revokeCloudInvite(
  schoolId: string,
  inviteId: string,
  email?: string
): Promise<void> {
  const path = `schools/${schoolId}/invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'invites', inviteId));
    if (email) {
      await deleteAccessEntry(email, schoolId);
      if (isCloudSuperAdmin(auth.currentUser)) {
        await upsertAccessIndexRemove(email, schoolId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function revokeCloudMember(
  schoolId: string,
  uid: string,
  email?: string
): Promise<void> {
  const path = `schools/${schoolId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'schools', schoolId, 'members', uid), {
      status: 'Revoked',
      updatedAt: serverTimestamp(),
    });
    if (email) {
      await deleteAccessEntry(email, schoolId);
      if (isCloudSuperAdmin(auth.currentUser)) {
        await upsertAccessIndexRemove(email, schoolId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listSchoolAccess(schoolId: string): Promise<{
  invites: CloudInviteRecord[];
  members: CloudMemberRecord[];
}> {
  const invitesPath = `schools/${schoolId}/invites`;
  const membersPath = `schools/${schoolId}/members`;
  try {
    const [invSnap, memSnap] = await Promise.all([
      getDocs(query(collection(db, invitesPath), limit(25))),
      getDocs(query(collection(db, membersPath), limit(25))),
    ]);
    return {
      invites: invSnap.docs.map((d) => d.data() as CloudInviteRecord),
      members: memSnap.docs.map((d) => d.data() as CloudMemberRecord),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, invitesPath);
  }
}

export function subscribeLatestCloudSnapshot(
  schoolId: string,
  onData: (snapshot: CloudSnapshotData | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `schools/${schoolId}/snapshots/latest`;
  return onSnapshot(
    doc(db, 'schools', schoolId, 'snapshots', 'latest'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CloudSnapshotData) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ---- FULL CLOUD BACKUP & RESTORE (ADMIN / OWNER / OPERATOR ONLY) ----

const ALLOWED_BACKUP_TABLES = new Set([
  'school_profile',
  'app_settings',
  'role_permissions',
  'academic_sessions',
  'classes',
  'teachers',
  'rooms',
  'sections',
  'subjects',
  'class_subject_allocations',
  'masters_meta',
  'students',
  'student_subject_choices',
  'student_documents',
  'student_history',
  'exam_types',
  'exam_subject_config',
  'grading_rules',
  'marks_entries',
  'co_scholastic_grades',
  'marks_audit_log',
  'attendance_records',
  'fee_heads',
  'fee_structure',
  'fee_transactions',
  'fee_transaction_items',
  'exam_eligibility_overrides',
  'accounting_accounts',
  'journal_entries',
  'journal_lines',
  'timetable_slots',
  'exam_schedules',
  'exam_seating_plans',
  'exam_seating_seats',
  'remedial_plans',
  'notifications',
]);

export interface CloudBackupMeta {
  backupId: string;
  schoolId: string;
  sessionName: string;
  schoolName: string;
  totalChunks: number;
  totalRows: number;
  studentCount: number;
  teacherCount: number;
  classCount: number;
  marksCount: number;
  feeTxCount: number;
  attendanceCount: number;
  createdByUid: string;
  createdByName: string;
  createdAt?: any;
}

export interface CloudBackupExportPayload {
  schoolName: string;
  sessionName: string;
  counts: {
    totalRows: number;
    studentCount: number;
    teacherCount: number;
    classCount: number;
    marksCount: number;
    feeTxCount: number;
    attendanceCount: number;
  };
  tables: Record<string, Array<Record<string, any>>>;
  strippedMediaCount?: number;
}

const MAX_ROWS_PER_CHUNK = 200;
const MAX_CHUNK_EST_BYTES = 700000;
const MAX_CHUNKS_PER_BACKUP = 1000;
const MAX_BATCH_OPS = 25;
const MAX_BATCH_EST_BYTES = 4_000_000;
const PARALLEL_BATCH_LIMIT = 4;
const AUTO_SYNC_EXCLUDED_TABLES = new Set(['marks_audit_log']);

const optimizedImageCache = new Map<string, string>();

function getImageCacheKey(mediaField: string, dataUrl: string): string {
  const len = dataUrl.length;
  const head = dataUrl.slice(0, 64);
  const tail = dataUrl.slice(-64);
  return `${mediaField}:${len}:${head}:${tail}`;
}

function sanitizeRowForFirestore(row: Record<string, any>): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (v === undefined || v === null) {
      clean[k] = null;
    } else if (typeof v === 'number') {
      clean[k] = Number.isFinite(v) ? v : null;
    } else if (typeof v === 'boolean' || typeof v === 'string') {
      clean[k] = v;
    } else {
      clean[k] = String(v);
    }
  }
  return clean;
}

function estimateBytes(obj: unknown): number {
  try {
    const str = JSON.stringify(obj);
    // Conservative UTF-8 overhead estimate without allocating Blob objects per row
    return Math.ceil(str.length * 1.1) + 16;
  } catch {
    return 1024;
  }
}

export async function listCloudBackups(schoolId: string): Promise<CloudBackupMeta[]> {
  const path = `schools/${schoolId}/backups`;
  try {
    const q = query(
      collection(db, path),
      where('schoolId', '==', schoolId),
      limit(15)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as CloudBackupMeta);
    items.sort((a, b) => {
      const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return bm - am || b.backupId.localeCompare(a.backupId);
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadFullCloudBackup(
  schoolId: string,
  exportData: CloudBackupExportPayload,
  onProgress?: (status: string) => void,
  options?: { isAutoSync?: boolean }
): Promise<CloudBackupMeta> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');

  if (isCloudSuperAdmin(user)) {
    await ensureSchoolWorkspace(schoolId, {
      schoolName: exportData.schoolName,
      sessionName: exportData.sessionName,
    });
  }

  // Ensure Principal, Building, and Logo pics in school_profile are web-optimized so all 3 fit safely inside 1 Firestore chunk
  const preparedTables: Record<string, Array<Record<string, any>>> = { ...(exportData.tables || {}) };
  if (Array.isArray(preparedTables.school_profile) && preparedTables.school_profile.length > 0) {
    const optimizedProfiles = [];
    for (const profRow of preparedTables.school_profile) {
      const nextRow: Record<string, any> = { ...profRow };
      const fieldPairs: Array<[string, 'logoData' | 'buildingImageData' | 'principalPhotoData']> = [
        ['logo_data', 'logoData'],
        ['building_image_data', 'buildingImageData'],
        ['principal_photo_data', 'principalPhotoData'],
      ];
      for (const [dbCol, mediaField] of fieldPairs) {
        const val = nextRow[dbCol];
        if (typeof val === 'string' && val.startsWith('data:image/')) {
          const cacheKey = getImageCacheKey(mediaField, val);
          let optimized = optimizedImageCache.get(cacheKey);
          if (optimized === undefined) {
            optimized = await optimizeImageDataUrl(val, mediaField);
            if (optimizedImageCache.size > 20) optimizedImageCache.clear();
            optimizedImageCache.set(cacheKey, optimized);
          }
          if (optimized.length <= 260_000) {
            nextRow[dbCol] = optimized;
          } else {
            nextRow[dbCol] = '';
            exportData.strippedMediaCount = (exportData.strippedMediaCount || 0) + 1;
          }
        }
      }
      optimizedProfiles.push(nextRow);
    }
    preparedTables.school_profile = optimizedProfiles;
  }

  const skipTables = options?.isAutoSync ? AUTO_SYNC_EXCLUDED_TABLES : null;
  const chunks: Array<{
    chunkIndex: number;
    tableName: string;
    rows: Array<Record<string, any>>;
    estBytes: number;
  }> = [];
  for (const [tableName, rawRows] of Object.entries(preparedTables)) {
    if (
      !ALLOWED_BACKUP_TABLES.has(tableName) ||
      skipTables?.has(tableName) ||
      !Array.isArray(rawRows) ||
      rawRows.length === 0
    ) {
      continue;
    }
    let currentRows: Array<Record<string, any>> = [];
    let currentBytes = 0;

    for (const rawRow of rawRows) {
      const cleanRow = sanitizeRowForFirestore(rawRow);
      const rowBytes = estimateBytes(cleanRow);
      if (
        currentRows.length > 0 &&
        (currentRows.length >= MAX_ROWS_PER_CHUNK || currentBytes + rowBytes > MAX_CHUNK_EST_BYTES)
      ) {
        chunks.push({
          chunkIndex: chunks.length,
          tableName,
          rows: currentRows,
          estBytes: currentBytes,
        });
        currentRows = [];
        currentBytes = 0;
      }
      currentRows.push(cleanRow);
      currentBytes += rowBytes;
    }
    if (currentRows.length > 0) {
      chunks.push({
        chunkIndex: chunks.length,
        tableName,
        rows: currentRows,
        estBytes: currentBytes,
      });
    }
  }

  if (chunks.length > MAX_CHUNKS_PER_BACKUP) {
    throw new Error(`Backup exceeds free cloud chunk limit (${chunks.length} > ${MAX_CHUNKS_PER_BACKUP}).`);
  }

  const prefix = options?.isAutoSync ? 'bkp_auto' : 'bkp';
  const backupId = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const metaPath = `schools/${schoolId}/backups/${backupId}`;
  const metaDoc: CloudBackupMeta = {
    backupId,
    schoolId,
    sessionName: clampStr(exportData.sessionName || '2026-2027', 30, '2026-2027'),
    schoolName: clampStr(exportData.schoolName || 'SGTB Platinum School', 150, 'School'),
    totalChunks: clampNum(chunks.length, 0, MAX_CHUNKS_PER_BACKUP),
    totalRows: clampNum(exportData.counts?.totalRows ?? 0, 0, 500000),
    studentCount: clampNum(exportData.counts?.studentCount ?? 0, 0, 100000),
    teacherCount: clampNum(exportData.counts?.teacherCount ?? 0, 0, 20000),
    classCount: clampNum(exportData.counts?.classCount ?? 0, 0, 500),
    marksCount: clampNum(exportData.counts?.marksCount ?? 0, 0, 300000),
    feeTxCount: clampNum(exportData.counts?.feeTxCount ?? 0, 0, 200000),
    attendanceCount: clampNum(exportData.counts?.attendanceCount ?? 0, 0, 300000),
    createdByUid: user.uid,
    createdByName: clampStr(user.displayName || user.email || 'Admin', 120, 'Admin'),
  };

  try {
    onProgress?.('Saving cloud backup header...');
    await setDoc(doc(db, metaPath), {
      ...metaDoc,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, metaPath);
  }

  // Group chunks into byte-aware batches (stays safely below Firestore 10 MiB commit limit)
  const batches: Array<typeof chunks> = [];
  let currentBatch: typeof chunks = [];
  let currentBatchBytes = 0;
  for (const ch of chunks) {
    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= MAX_BATCH_OPS || currentBatchBytes + ch.estBytes > MAX_BATCH_EST_BYTES)
    ) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBatchBytes = 0;
    }
    currentBatch.push(ch);
    currentBatchBytes += ch.estBytes;
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  const writtenChunkIds: string[] = [];
  let uploadedCount = 0;
  try {
    for (let i = 0; i < batches.length; i += PARALLEL_BATCH_LIMIT) {
      const wave = batches.slice(i, i + PARALLEL_BATCH_LIMIT);
      const results = await Promise.allSettled(
        wave.map(async (slice) => {
          const batch = writeBatch(db);
          for (const ch of slice) {
            const chunkId = `c_${String(ch.chunkIndex).padStart(4, '0')}`;
            batch.set(doc(db, 'schools', schoolId, 'backups', backupId, 'chunks', chunkId), {
              backupId,
              schoolId,
              chunkIndex: ch.chunkIndex,
              tableName: ch.tableName,
              rows: ch.rows,
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
            });
            writtenChunkIds.push(chunkId);
          }
          await batch.commit();
          uploadedCount += slice.length;
          onProgress?.(`Uploading cloud backup (${uploadedCount}/${chunks.length} parts)...`);
        })
      );
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) {
        throw failed.reason;
      }
    }

    if (options?.isAutoSync) {
      // Run stale auto-backup cleanup in the background so sync finishes immediately
      void (async () => {
        try {
          const all = await listCloudBackups(schoolId);
          const autoBackups = all.filter((b) => b.backupId.startsWith('bkp_auto_'));
          await Promise.allSettled(
            autoBackups.slice(3).map((stale) => deleteCloudBackup(schoolId, stale.backupId))
          );
        } catch {
          // Non-fatal cleanup
        }
      })();
    }

    return metaDoc;
  } catch (error) {
    // Best-effort cleanup of partial backup so incomplete backups aren't left behind
    try {
      const CLEANUP_BATCH_SIZE = 50;
      for (let i = 0; i < writtenChunkIds.length; i += CLEANUP_BATCH_SIZE) {
        const b = writeBatch(db);
        for (const cid of writtenChunkIds.slice(i, i + CLEANUP_BATCH_SIZE)) {
          b.delete(doc(db, 'schools', schoolId, 'backups', backupId, 'chunks', cid));
        }
        await b.commit();
      }
      await deleteDoc(doc(db, metaPath));
    } catch {
      // Ignore cleanup failures
    }
    handleFirestoreError(error, OperationType.WRITE, `${metaPath}/chunks`);
  }
}

export async function downloadFullCloudBackup(
  schoolId: string,
  backupId: string,
  onProgress?: (status: string) => void
): Promise<{ backupId: string; tables: Record<string, Array<Record<string, any>>> }> {
  const chunksPath = `schools/${schoolId}/backups/${backupId}/chunks`;
  try {
    onProgress?.('Downloading cloud backup parts...');
    const q = query(
      collection(db, chunksPath),
      where('schoolId', '==', schoolId),
      where('backupId', '==', backupId),
      limit(MAX_CHUNKS_PER_BACKUP)
    );
    const snap = await getDocs(q);
    const sorted = snap.docs
      .map((d) => d.data() as { chunkIndex: number; tableName: string; rows: Array<Record<string, any>> })
      .sort((a, b) => Number(a.chunkIndex) - Number(b.chunkIndex));

    const tables: Record<string, Array<Record<string, any>>> = {};
    for (const ch of sorted) {
      if (!ALLOWED_BACKUP_TABLES.has(ch.tableName)) continue;
      if (!tables[ch.tableName]) tables[ch.tableName] = [];
      if (Array.isArray(ch.rows)) {
        tables[ch.tableName].push(...ch.rows);
      }
    }
    onProgress?.(`Downloaded ${sorted.length} parts. Restoring into database...`);
    return { backupId, tables };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export async function deleteCloudBackup(schoolId: string, backupId: string): Promise<void> {
  const chunksPath = `schools/${schoolId}/backups/${backupId}/chunks`;
  const metaPath = `schools/${schoolId}/backups/${backupId}`;
  try {
    const q = query(
      collection(db, chunksPath),
      where('schoolId', '==', schoolId),
      where('backupId', '==', backupId),
      limit(MAX_CHUNKS_PER_BACKUP)
    );
    const snap = await getDocs(q);
    const BATCH_SIZE = 50;
    for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const d of snap.docs.slice(i, i + BATCH_SIZE)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, metaPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, metaPath);
  }
}

export async function getLatestCloudBackupMeta(schoolId: string): Promise<CloudBackupMeta | null> {
  const prof = await getSchoolProfile(schoolId);
  if (!prof) return null;
  try {
    const list = await listCloudBackups(schoolId);
    return list[0] || null;
  } catch {
    return null;
  }
}

export async function pushSnapshotForCurrentDb(
  schoolId: string,
  sessionId?: number,
  mastersInput?: any,
  instituteName?: string
): Promise<void> {
  const m = mastersInput || (await erpRpc('masters:getAll', sessionId ? { sessionId } : {}));
  const sid =
    sessionId ||
    m?.sessions?.find((s: any) => s.isCurrent)?.id ||
    m?.sessions?.[0]?.id ||
    2;
  const activeSessionName =
    m?.sessions?.find((s: any) => s.id === sid)?.name || '2026-2027';
  const defaultExam = m?.exams?.find((e: any) => e.code === 'HY') || m?.exams?.[0];
  const examId = defaultExam?.id || 0;

  const [dash, analysis, eligibility] = await Promise.all([
    erpRpc('dashboard:get', { sessionId: sid, examId }),
    erpRpc('results:meritAndAnalysis', { sessionId: sid, examId, weakThreshold: 33 }),
    examId ? erpRpc('fees:eligibility', { sessionId: sid, examId }).catch(() => []) : Promise.resolve([]),
  ]);

  const defaulterCount = Array.isArray(eligibility)
    ? eligibility.filter((r: any) => r.isDefaulter).length
    : 0;

  await pushCloudSnapshot(schoolId, {
    schoolName:
      instituteName ||
      m?.profile?.schoolName ||
      'SHRI GURU TEG BAHADUR PLATINUM SCHOOL',
    sessionName: activeSessionName,
    address: m?.profile?.address || '',
    principalName: m?.profile?.principalName || '',
    examName: defaultExam?.name || 'Half Yearly',
    dash,
    analysis,
    exams: m?.exams || [],
    defaulterCount,
  });
}

export async function runFullCloudSyncOnce(
  schoolId: string,
  sessionId?: number,
  mastersInput?: any,
  options?: { isAutoSync?: boolean; onProgress?: (status: string) => void }
): Promise<CloudBackupMeta> {
  const exportData = (await erpRpc('backups:exportFullData')) as CloudBackupExportPayload;
  const user = auth.currentUser;
  if (user && isCloudSuperAdmin(user)) {
    await ensureSchoolWorkspace(schoolId, {
      schoolName: exportData.schoolName,
      sessionName: exportData.sessionName,
    });
  }
  // Upload full backup and refresh Principal live snapshot in parallel
  const [meta] = await Promise.all([
    uploadFullCloudBackup(schoolId, exportData, options?.onProgress, {
      isAutoSync: options?.isAutoSync,
    }),
    pushSnapshotForCurrentDb(schoolId, sessionId, mastersInput, exportData.schoolName).catch(() => {
      // Snapshot update failure is non-fatal once full backup succeeds
    }),
  ]);
  await erpRpc('cloud:markSynced', {
    lastBackupId: meta.backupId,
    lastSyncedAt: Date.now(),
    schoolId,
  });
  return meta;
}

export interface CloudLoginSyncState {
  lastBackupId: string;
  lastSyncedAt: number;
  schoolId: string;
  lastLocalMutationAt: number;
  studentCount: number;
  marksCount: number;
  feeTxCount: number;
}

export async function syncLatestCloudDataAfterGoogleLogin(
  schoolId: string,
  onProgress?: (status: string) => void
): Promise<{ restored: boolean; shouldPushLocal: boolean; message: string }> {
  onProgress?.('Checking local vs saved cloud data...');
  const [state, latest] = await Promise.all([
    erpRpc<CloudLoginSyncState>('cloud:getSyncState'),
    getLatestCloudBackupMeta(schoolId),
  ]);

  const isLocalEmpty =
    state.studentCount === 0 && state.marksCount === 0 && state.feeTxCount === 0;

  if (!latest) {
    return {
      restored: false,
      shouldPushLocal: !isLocalEmpty,
      message: isLocalEmpty
        ? 'New school workspace ready.'
        : 'Local school data ready — syncing to cloud.',
    };
  }

  const latestCreatedAtMs =
    typeof latest.createdAt?.toMillis === 'function' ? latest.createdAt.toMillis() : 0;

  if (state.lastBackupId && state.lastBackupId === latest.backupId) {
    const hasNewerLocal = state.lastLocalMutationAt > state.lastSyncedAt + 2000;
    return {
      restored: false,
      shouldPushLocal: hasNewerLocal,
      message: hasNewerLocal
        ? 'Local changes pending upload to cloud.'
        : 'Already synced with latest cloud backup.',
    };
  }

  const latestHasData = latest.totalRows > 0 || latest.totalChunks > 0;
  const shouldRestoreUntouchedEmpty =
    isLocalEmpty && state.lastLocalMutationAt === 0 && latestHasData;
  const cloudIsNewerThanLocal =
    latestCreatedAtMs > Math.max(state.lastSyncedAt, state.lastLocalMutationAt) + 5000;

  if (shouldRestoreUntouchedEmpty || cloudIsNewerThanLocal) {
    onProgress?.(
      `Restoring last saved school data (${latest.studentCount} students, ${latest.marksCount} marks, ${latest.feeTxCount} fees)...`
    );
    const downloaded = await downloadFullCloudBackup(schoolId, latest.backupId, onProgress);
    await erpRpc('backups:importFullData', {
      ...downloaded,
      preserveCurrentSettings: false,
    });
    await erpRpc('cloud:markSynced', {
      lastBackupId: latest.backupId,
      lastSyncedAt: Date.now(),
      schoolId,
    });
    return {
      restored: true,
      shouldPushLocal: false,
      message: `Synced last saved data (${latest.studentCount} students, ${latest.marksCount} marks, ${latest.feeTxCount} fee receipts).`,
    };
  }

  if (!isLocalEmpty && state.lastLocalMutationAt > latestCreatedAtMs) {
    return {
      restored: false,
      shouldPushLocal: true,
      message: 'Local PC has newer edits; keeping local data and uploading to cloud.',
    };
  }

  return {
    restored: false,
    shouldPushLocal: false,
    message: 'School database is ready.',
  };
}

