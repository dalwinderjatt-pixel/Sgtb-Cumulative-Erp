import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Lock,
  LogOut,
  MailPlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { erpRpc, onDataChanged } from '../services/apiClient';
import {
  authorizeInstituteEmail,
  buildInstituteShareUrl,
  CloudBackupMeta,
  CloudInstitute,
  CloudInviteRecord,
  CloudMemberRecord,
  CloudSnapshotData,
  DEFAULT_SCHOOL_ID,
  deleteCloudBackup,
  downloadFullCloudBackup,
  ensureSchoolWorkspace,
  formatCloudError,
  getUrlSchoolId,
  isCloudSuperAdmin,
  listCloudBackups,
  listSchoolAccess,
  pushCloudSnapshot,
  resolveUserInstitutes,
  revokeCloudInvite,
  revokeCloudMember,
  signInCloudWithGoogle,
  signOutCloud,
  slugifySchoolId,
  subscribeCloudAuth,
  subscribeLatestCloudSnapshot,
  syncExistingAccessEntries,
  uploadFullCloudBackup,
} from '../services/firebaseClient';
import { SchoolCrest } from './SchoolCrest';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface CloudSyncPanelProps {
  /** 'admin' shows push snapshot & authorize Operator/Principal emails inside Backup & Restore.
   *  'viewer' shows the standalone read-only live Principal Cloud Dashboard (accessible from Login screen on any device). */
  mode?: 'admin' | 'viewer';
  sessionId?: number;
  masters?: any;
  onClose?: () => void;
  onBackupRestored?: () => void;
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  mode = 'admin',
  sessionId,
  masters,
  onClose,
  onBackupRestored,
}) => {
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [institutes, setInstitutes] = useState<CloudInstitute[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(getUrlSchoolId() || DEFAULT_SCHOOL_ID);
  const [memberReady, setMemberReady] = useState(false);

  const [snapshot, setSnapshot] = useState<CloudSnapshotData | null>(null);
  const [invites, setInvites] = useState<CloudInviteRecord[]>([]);
  const [members, setMembers] = useState<CloudMemberRecord[]>([]);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupMeta[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupProgress, setBackupProgress] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [preserveSettingsOnRestore, setPreserveSettingsOnRestore] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Principal' | 'Admin'>('Principal');
  const [showNewInstForm, setShowNewInstForm] = useState(false);
  const [newInstName, setNewInstName] = useState('');
  const [newInstPrincipalName, setNewInstPrincipalName] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [autoSync, setAutoSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsub = subscribeCloudAuth((u) => {
      setCloudUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isSuperAdmin = isCloudSuperAdmin(cloudUser);
  const activeInstitute = institutes.find((i) => i.schoolId === selectedSchoolId) || null;
  const canManageSelected =
    isSuperAdmin || (activeInstitute?.role === 'Admin');

  // Resolve authorized institute(s) once signed in
  useEffect(() => {
    if (!authReady || !cloudUser) {
      setInstitutes([]);
      setMemberReady(false);
      setSnapshot(null);
      setInvites([]);
      setMembers([]);
      return;
    }

    let cancelled = false;
    setResolving(true);
    setErr('');

    const init = async () => {
      try {
        const list = await resolveUserInstitutes(cloudUser);
        if (cancelled) return;

        setInstitutes(list);

        if (list.length > 0) {
          const urlId = getUrlSchoolId();
          const preferred =
            (urlId && list.find((i) => i.schoolId === urlId)?.schoolId) ||
            (list.find((i) => i.schoolId === selectedSchoolId)?.schoolId) ||
            list[0].schoolId;
          setSelectedSchoolId(preferred);
          setMemberReady(true);
        } else if (isSuperAdmin) {
          // Super Admin can create/sync default institute workspace immediately
          setSelectedSchoolId(DEFAULT_SCHOOL_ID);
          setMemberReady(true);
        } else {
          setMemberReady(false);
          setErr(
            `Your Google account (${cloudUser.email}) is not yet authorized for any institute. Ask your Super Admin to assign your email to your institute inside Backup & Restore → Free Cloud Sync.`
          );
        }
      } catch (e) {
        if (!cancelled) {
          setErr(formatCloudError(e));
          setMemberReady(false);
        }
      } finally {
        if (!cancelled) setResolving(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [authReady, cloudUser?.uid, isSuperAdmin]);

  const refreshCloudBackups = async (schoolId: string) => {
    setBackupsLoading(true);
    try {
      const list = await listCloudBackups(schoolId);
      setCloudBackups(list);
    } catch (e) {
      setCloudBackups([]);
      setErr(formatCloudError(e));
    } finally {
      setBackupsLoading(false);
    }
  };

  // Load invites, members & full cloud backups when selected institute changes (Admin / Operator mode)
  useEffect(() => {
    if (mode !== 'admin' || !authReady || !cloudUser || !memberReady || !canManageSelected) return;
    if (!institutes.some((i) => i.schoolId === selectedSchoolId)) {
      setInvites([]);
      setMembers([]);
      setCloudBackups([]);
      return;
    }
    let cancelled = false;
    listSchoolAccess(selectedSchoolId)
      .then((access) => {
        if (!cancelled) {
          setInvites(access.invites);
          setMembers(access.members);
          void syncExistingAccessEntries(selectedSchoolId, access.invites, access.members);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInvites([]);
          setMembers([]);
        }
      });
    setBackupsLoading(true);
    listCloudBackups(selectedSchoolId)
      .then((list) => {
        if (!cancelled) setCloudBackups(list);
      })
      .catch((e) => {
        if (!cancelled) {
          setCloudBackups([]);
          setErr(formatCloudError(e));
        }
      })
      .finally(() => {
        if (!cancelled) setBackupsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, authReady, cloudUser?.uid, memberReady, canManageSelected, selectedSchoolId, institutes.length]);

  // Live snapshot listener scoped strictly to an existing selectedSchoolId
  useEffect(() => {
    if (!authReady || !cloudUser || !memberReady || !selectedSchoolId) return;
    if (!institutes.some((i) => i.schoolId === selectedSchoolId)) {
      setSnapshot(null);
      return;
    }
    setSnapshot(null);
    const unsubscribe = subscribeLatestCloudSnapshot(
      selectedSchoolId,
      (data) => setSnapshot(data),
      (error) => {
        if (isSuperAdmin || activeInstitute?.role === 'Admin') return;
        setErr(formatCloudError(error));
      }
    );
    return unsubscribe;
  }, [authReady, cloudUser?.uid, memberReady, selectedSchoolId, isSuperAdmin, activeInstitute?.role, institutes]);

  const handleGoogleLogin = async () => {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await signInCloudWithGoogle();
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErr('');
    setMsg('');
    try {
      await signOutCloud();
      setSnapshot(null);
      setInvites([]);
      setMembers([]);
      setCloudBackups([]);
      setInstitutes([]);
      setMemberReady(false);
    } catch (e) {
      setErr(formatCloudError(e));
    }
  };

  const handleFullCloudBackup = async () => {
    if (!cloudUser || !canManageSelected || !selectedSchoolId) return;
    setBusy(true);
    setErr('');
    setMsg('');
    setBackupProgress('Reading local school database...');
    try {
      const exportData = await erpRpc('backups:exportFullData');
      const meta = await uploadFullCloudBackup(selectedSchoolId, exportData, (status) => {
        setBackupProgress(status);
      });
      await erpRpc('cloud:markSynced', {
        lastBackupId: meta.backupId,
        lastSyncedAt: Date.now(),
        schoolId: selectedSchoolId,
      }).catch(() => {});
      if (isSuperAdmin && !institutes.some((i) => i.schoolId === selectedSchoolId)) {
        setInstitutes((prev) => [
          ...prev,
          {
            schoolId: selectedSchoolId,
            ownerUid: cloudUser.uid,
            schoolName: exportData.schoolName,
            sessionName: exportData.sessionName,
            role: 'SuperAdmin',
          },
        ]);
      }
      await refreshCloudBackups(selectedSchoolId);
      const mediaNote = exportData.strippedMediaCount
        ? ` (${exportData.strippedMediaCount} large image(s) skipped to stay within free cloud limit.)`
        : '';
      setMsg(
        `Full Cloud Backup saved! (${meta.studentCount} students, ${meta.teacherCount} teachers, ${meta.classCount} classes, ${meta.marksCount} marks, ${meta.feeTxCount} fee receipts).${mediaNote}`
      );
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBackupProgress('');
      setBusy(false);
    }
  };

  const handleRestoreFromCloud = async (backupId: string) => {
    if (!cloudUser || !canManageSelected || !selectedSchoolId) return;
    setBusy(true);
    setErr('');
    setMsg('');
    setConfirmRestoreId(null);
    setBackupProgress('Starting cloud restore...');
    try {
      const downloaded = await downloadFullCloudBackup(selectedSchoolId, backupId, (status) => {
        setBackupProgress(status);
      });
      const res = await erpRpc('backups:importFullData', {
        ...downloaded,
        preserveCurrentSettings: preserveSettingsOnRestore,
      });
      await erpRpc('cloud:markSynced', {
        lastBackupId: backupId,
        lastSyncedAt: Date.now(),
        schoolId: selectedSchoolId,
      }).catch(() => {});
      setMsg(res.message || 'Cloud backup restored successfully.');
      onBackupRestored?.();
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBackupProgress('');
      setBusy(false);
    }
  };

  const handleDeleteCloudBackup = async (backupId: string) => {
    if (!cloudUser || !canManageSelected || !selectedSchoolId) return;
    setBusy(true);
    setErr('');
    setMsg('');
    setConfirmDeleteId(null);
    try {
      await deleteCloudBackup(selectedSchoolId, backupId);
      await refreshCloudBackups(selectedSchoolId);
      setMsg('Cloud backup deleted.');
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInstName.trim() || !isSuperAdmin) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const schoolId = slugifySchoolId(newInstName);
      const m = masters || (await erpRpc('masters:getAll').catch(() => null));
      const sessionName =
        m?.sessions?.find((s: any) => s.id === sessionId)?.name ||
        m?.sessions?.find((s: any) => s.isCurrent)?.name ||
        '2026-2027';

      await ensureSchoolWorkspace(schoolId, {
        schoolName: newInstName.trim(),
        sessionName,
        address: m?.profile?.address || '',
        principalName: newInstPrincipalName.trim(),
      });

      const created: CloudInstitute = {
        schoolId,
        ownerUid: cloudUser?.uid || '',
        schoolName: newInstName.trim(),
        sessionName,
        address: m?.profile?.address || '',
        principalName: newInstPrincipalName.trim(),
        role: 'SuperAdmin',
      };
      setInstitutes((prev) => {
        const filtered = prev.filter((i) => i.schoolId !== schoolId);
        return [...filtered, created];
      });
      setSelectedSchoolId(schoolId);
      setNewInstName('');
      setNewInstPrincipalName('');
      setShowNewInstForm(false);
      setMsg(
        `Institute "${created.schoolName}" ready! Ab iske Computer Operator aur Principal ke Google email authorize karein.`
      );
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSetupThree = async () => {
    if (!isSuperAdmin) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const m = masters || (await erpRpc('masters:getAll').catch(() => null));
      const sessionName =
        m?.sessions?.find((s: any) => s.id === sessionId)?.name ||
        m?.sessions?.find((s: any) => s.isCurrent)?.name ||
        '2026-2027';

      const defaults = [
        { schoolId: 'sgtb-institute-1', schoolName: 'SGTB Institute 1' },
        { schoolId: 'sgtb-institute-2', schoolName: 'SGTB Institute 2' },
        { schoolId: 'sgtb-institute-3', schoolName: 'SGTB Institute 3' },
      ];
      const added: CloudInstitute[] = [];
      for (const item of defaults) {
        await ensureSchoolWorkspace(item.schoolId, {
          schoolName: item.schoolName,
          sessionName,
          address: m?.profile?.address || '',
          principalName: '',
        });
        added.push({
          schoolId: item.schoolId,
          ownerUid: cloudUser?.uid || '',
          schoolName: item.schoolName,
          sessionName,
          role: 'SuperAdmin',
        });
      }
      setInstitutes((prev) => {
        const map = new Map(prev.map((i) => [i.schoolId, i]));
        added.forEach((a) => {
          if (!map.has(a.schoolId)) map.set(a.schoolId, a);
        });
        return Array.from(map.values());
      });
      setSelectedSchoolId(defaults[0].schoolId);
      setMsg(
        '3 alag institute cloud workspaces ban gaye! Har institute select karke uske Operator aur Principal ka Google email add karein.'
      );
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handlePushSnapshot = async (silent = false) => {
    if (!cloudUser || !canManageSelected || !selectedSchoolId) return;
    if (!silent) {
      setBusy(true);
      setErr('');
      setMsg('');
    }
    try {
      const m = masters || (await erpRpc('masters:getAll'));
      const sid =
        sessionId ||
        m?.sessions?.find((s: any) => s.isCurrent)?.id ||
        m?.sessions?.[0]?.id ||
        2;
      const activeSessionName =
        m?.sessions?.find((s: any) => s.id === sid)?.name || '2026-2027';
      const defaultExam =
        m?.exams?.find((e: any) => e.code === 'HY') || m?.exams?.[0];
      const examId = defaultExam?.id || 0;

      const [dash, analysis, eligibility] = await Promise.all([
        erpRpc('dashboard:get', { sessionId: sid, examId }),
        erpRpc('results:meritAndAnalysis', { sessionId: sid, examId, weakThreshold: 33 }),
        examId ? erpRpc('fees:eligibility', { sessionId: sid, examId }).catch(() => []) : Promise.resolve([]),
      ]);

      const defaulterCount = Array.isArray(eligibility)
        ? eligibility.filter((r: any) => r.isDefaulter).length
        : 0;

      const instName =
        activeInstitute?.schoolName ||
        m?.profile?.schoolName ||
        'SHRI GURU TEG BAHADUR PLATINUM SCHOOL';

      await pushCloudSnapshot(selectedSchoolId, {
        schoolName: instName,
        sessionName: activeSessionName,
        address: m?.profile?.address || '',
        principalName: activeInstitute?.principalName || m?.profile?.principalName || '',
        examName: defaultExam?.name || 'Half Yearly',
        dash,
        analysis,
        exams: m?.exams || [],
        defaulterCount,
      });

      if (isSuperAdmin && !institutes.some((i) => i.schoolId === selectedSchoolId)) {
        setInstitutes((prev) => [
          ...prev,
          {
            schoolId: selectedSchoolId,
            ownerUid: cloudUser.uid,
            schoolName: instName,
            sessionName: activeSessionName,
            role: 'SuperAdmin',
          },
        ]);
      }

      const access = await listSchoolAccess(selectedSchoolId).catch(() => ({ invites, members }));
      setInvites(access.invites);
      setMembers(access.members);

      if (!silent) {
        setMsg(
          `Live snapshot synced to "${instName}"! Ab is institute ke Principal apne phone par live KPIs, fees, attendance aur exam results dekh sakte hain.`
        );
      }
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      if (!silent) setBusy(false);
    }
  };

  // Optional debounced auto-sync (>= 10s debounce to stay far under free daily quota)
  useEffect(() => {
    if (!autoSync || mode !== 'admin' || !canManageSelected) return;
    return onDataChanged(() => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        void handlePushSnapshot(true);
      }, 10000);
    });
  }, [autoSync, mode, canManageSelected, sessionId, selectedSchoolId]);

  const handleAuthorizeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !selectedSchoolId) return;
    const roleToAssign: 'Admin' | 'Principal' = isSuperAdmin ? inviteRole : 'Principal';
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await authorizeInstituteEmail(selectedSchoolId, inviteEmail, roleToAssign);
      setInviteEmail('');
      const access = await listSchoolAccess(selectedSchoolId);
      setInvites(access.invites);
      setMembers(access.members);
      const shareUrl = buildInstituteShareUrl(selectedSchoolId);
      setMsg(
        roleToAssign === 'Admin'
          ? `Operator / Admin email authorized! Operator apne Office PC par Backup & Restore → Free Cloud Sync mein is email se login karein.`
          : `Principal email authorized & mobile login enabled! Direct mobile link: ${shareUrl} (Principal is email se Google Sign-In karte hi turant Active ho jayenge.)`
      );
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAllAccess = async () => {
    if (!selectedSchoolId) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const access = await listSchoolAccess(selectedSchoolId);
      setInvites(access.invites);
      setMembers(access.members);
      const count = await syncExistingAccessEntries(selectedSchoolId, access.invites, access.members);
      const shareUrl = buildInstituteShareUrl(selectedSchoolId);
      setMsg(
        `Synced ${count} authorized email(s) for mobile login! Ab sabhi authorized Principal is link par Google Sign-In kar sakte hain: ${shareUrl}`
      );
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inv: CloudInviteRecord) => {
    setBusy(true);
    setErr('');
    try {
      await revokeCloudInvite(selectedSchoolId, inv.inviteId, inv.email);
      setInvites((prev) => prev.filter((i) => i.inviteId !== inv.inviteId));
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeMember = async (mem: CloudMemberRecord) => {
    setBusy(true);
    setErr('');
    try {
      await revokeCloudMember(selectedSchoolId, mem.uid, mem.email);
      setMembers((prev) => prev.map((m) => (m.uid === mem.uid ? { ...m, status: 'Revoked' } : m)));
    } catch (e) {
      setErr(formatCloudError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    const url = buildInstituteShareUrl(selectedSchoolId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setMsg(`Share link: ${url}`);
    }
  };

  const lastSyncedLabel = snapshot?.updatedAt?.toDate
    ? snapshot.updatedAt.toDate().toLocaleString('en-IN')
    : 'Not synced yet';

  // ==================== STANDALONE REMOTE PRINCIPAL VIEWER ====================
  if (mode === 'viewer') {
    return (
      <div className="min-h-screen bg-slate-100 p-3 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="bg-[#0B1F3A] text-white rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <SchoolCrest size={48} />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#DCB860]">
                  Free Cloud · Live Principal View (₹0 Spark Tier)
                </p>
                <h1 className="text-base sm:text-lg font-bold truncate">
                  {activeInstitute?.schoolName ||
                    masters?.profile?.schoolName ||
                    'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
                </h1>
                <p className="text-xs text-slate-300 truncate">
                  Institute: {selectedSchoolId} · Read-only cross-device summary
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {institutes.length > 1 && (
                <select
                  aria-label="Select Institute"
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-white text-[#0B1F3A] text-xs font-bold"
                >
                  {institutes.map((inst) => (
                    <option key={inst.schoolId} value={inst.schoolId}>
                      {inst.schoolName}
                    </option>
                  ))}
                </select>
              )}
              <PWAInstallButton compact />
              {cloudUser && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#DCB860]"
                >
                  Back to Login
                </button>
              )}
            </div>
          </div>

          {err && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 break-words">
              {err}
            </div>
          )}

          {!cloudUser ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
              <Cloud className="w-10 h-10 text-[#0B1F3A] mx-auto" />
              <div className="max-w-md mx-auto space-y-1.5">
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  Sign in with Google for Live Institute Details
                </h2>
                <p className="text-xs text-slate-600">
                  Apne authorized Google email se sign in karein — aapko automatically sirf apne institute ke live students, attendance, fees aur exam results dikhenge.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1F3A] text-white text-xs font-bold rounded-lg hover:bg-[#132D52] disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4 text-[#F4C44E]" />
                <span>{busy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : resolving ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-600">
              Checking your institute access...
            </div>
          ) : !memberReady ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-600 space-y-2">
              <p className="font-semibold text-[#0B1F3A]">Signed in as {cloudUser.email}</p>
              <p>Waiting for your Super Admin or Institute Operator to authorize your email.</p>
            </div>
          ) : !snapshot ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-600 space-y-2">
              <Cloud className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-bold text-[#0B1F3A]">No Cloud Snapshot Synced Yet</p>
              <p>
                Ask your institute Computer Operator to open <strong>Backup &amp; Restore</strong> and click{' '}
                <strong>Push Live Snapshot to Cloud Now</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Live · Session {snapshot.sessionName} · Exam: {snapshot.examName}</span>
                </div>
                <div className="text-slate-500">
                  Last synced: <strong className="text-slate-800">{lastSyncedLabel}</strong> by {snapshot.syncedByName}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Total Students</p>
                  <p className="text-xl font-bold font-mono text-[#0B1F3A] mt-0.5">{snapshot.totalStudents}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Attendance Today</p>
                  <p className="text-xl font-bold font-mono text-[#0B1F3A] mt-0.5">{snapshot.attendancePct}%</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Fee Collected</p>
                  <p className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                    ₹{snapshot.totalFeeCollected.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Fee Dues</p>
                  <p className="text-xl font-bold font-mono text-amber-700 mt-0.5">
                    ₹{snapshot.totalFeeDue.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Overall Pass %</p>
                  <p className="text-xl font-bold font-mono text-[#0B1F3A] mt-0.5">{snapshot.overallPassPct}%</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-500">Fee Defaulters</p>
                  <p className="text-xl font-bold font-mono text-red-700 mt-0.5">{snapshot.defaulterCount}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Class-wise Performance</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-2 text-left">Class</th>
                          <th className="py-2 px-2 text-right">Students</th>
                          <th className="py-2 px-2 text-right">Pass %</th>
                          <th className="py-2 px-2 text-right">Avg %</th>
                          <th className="py-2 px-2 text-left">Topper</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(snapshot.classStats || []).map((cp) => (
                          <tr key={cp.className}>
                            <td className="py-2 px-2 font-semibold text-slate-900">{cp.className}</td>
                            <td className="py-2 px-2 text-right font-mono">{cp.totalStudents}</td>
                            <td className="py-2 px-2 text-right font-mono text-emerald-700 font-semibold">{cp.passPct}%</td>
                            <td className="py-2 px-2 text-right font-mono">{cp.avgPct}%</td>
                            <td className="py-2 px-2 text-slate-700">{cp.topStudent}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A] mb-2">Exam Approval Status</h3>
                    <div className="flex flex-wrap gap-2">
                      {(snapshot.examStatusList || []).map((ex) => (
                        <div
                          key={ex.examName}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center gap-1.5"
                        >
                          {ex.isLocked ? (
                            <Lock className="w-3.5 h-3.5 text-amber-700" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5 text-emerald-700" />
                          )}
                          <span className="font-semibold text-[#0B1F3A]">{ex.examName}</span>
                          <span className="text-[11px] text-slate-500">
                            ({ex.isApproved ? 'Approved' : ex.isLocked ? 'Locked' : 'Open'})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A] mb-2">Teacher Performance Summary</h3>
                    <div className="overflow-x-auto max-h-60">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-1.5 px-2 text-left">Teacher</th>
                            <th className="py-1.5 px-2 text-left">Subject</th>
                            <th className="py-1.5 px-2 text-right">Pass %</th>
                            <th className="py-1.5 px-2 text-right">Avg %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(snapshot.teacherStats || []).map((tp) => (
                            <tr key={`${tp.teacherName}-${tp.subjectName}`}>
                              <td className="py-1.5 px-2 font-semibold text-slate-900">{tp.teacherName}</td>
                              <td className="py-1.5 px-2 text-slate-600">{tp.subjectName}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-emerald-700">{tp.passPct}%</td>
                              <td className="py-1.5 px-2 text-right font-mono">{tp.avgPct}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // ==================== ADMIN / OPERATOR MULTI-INSTITUTE PANEL (Inside Backup & Restore) ====================
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#C89B3C]" /> Free Cloud Sync (Multi-Institute · ₹0 Spark Plan)
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Har institute ka apna alag Computer Operator aur Principal hota hai. Sabka data cloud mein alag-alag aur secure rehta hai — ₹0/month.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!cloudUser ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleLogin}
              className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-bold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5 disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#F4C44E]" />
              <span>{busy ? 'Connecting...' : 'Connect Google Account'}</span>
            </button>
          ) : (
            <>
              <span className="text-xs text-slate-600 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200">
                {cloudUser.email} {isSuperAdmin ? '(Super Admin)' : activeInstitute?.role === 'Admin' ? '(Operator)' : ''}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg hover:bg-slate-50"
              >
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 break-words">{msg}</div>}
      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">{err}</div>}

      {cloudUser && resolving && (
        <div className="p-4 text-xs text-slate-500">Loading your assigned institute(s)...</div>
      )}

      {cloudUser && !resolving && memberReady && (
        <div className="space-y-4">
          {/* Institute Selector / Creator */}
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#C89B3C]" />
                <span>Active Institute:</span>
              </span>
              {institutes.length > 0 ? (
                <select
                  aria-label="Active Institute"
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0B1F3A]"
                >
                  {institutes.map((inst) => (
                    <option key={inst.schoolId} value={inst.schoolId}>
                      {inst.schoolName} ({inst.schoolId})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-mono text-slate-700">{selectedSchoolId}</span>
              )}
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg font-semibold text-slate-700 inline-flex items-center gap-1"
                title="Copy direct mobile link for this institute's Principal"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Principal Link'}</span>
              </button>
            </div>

            {isSuperAdmin && (
              <div className="flex flex-wrap gap-2">
                {institutes.length < 3 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleQuickSetupThree}
                    className="px-3 py-1.5 bg-[#C89B3C] text-[#0B1F3A] font-bold rounded-lg hover:bg-[#DCB860] disabled:opacity-50"
                  >
                    Quick Setup 3 Institutes
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNewInstForm((v) => !v)}
                  className="px-3 py-1.5 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-[#132D52] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Institute
                </button>
              </div>
            )}
          </div>

          {isSuperAdmin && showNewInstForm && (
            <form
              onSubmit={handleCreateInstitute}
              className="border border-[#C89B3C]/50 bg-[#FBF4E2]/50 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
            >
              <input
                type="text"
                required
                value={newInstName}
                onChange={(e) => setNewInstName(e.target.value)}
                placeholder="Institute Name (e.g. SGTB Senior Wing)"
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="text"
                value={newInstPrincipalName}
                onChange={(e) => setNewInstPrincipalName(e.target.value)}
                placeholder="Principal Name (optional)"
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 px-3 py-1.5 bg-[#0B1F3A] text-white font-bold rounded-lg hover:bg-[#132D52]"
                >
                  Create Institute
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewInstForm(false)}
                  className="px-3 py-1.5 border border-slate-300 bg-white rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {canManageSelected && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Push Controls */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0B1F3A]">Push This PC Data to Cloud</span>
                  <span className="text-[11px] text-slate-500">Last: {lastSyncedLabel}</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Is PC ke local SQLite database ka summary{' '}
                  <strong className="text-[#0B1F3A]">{activeInstitute?.schoolName || selectedSchoolId}</strong>{' '}
                  mein sync hoga.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePushSnapshot(false)}
                    className="px-4 py-2 bg-[#0B1F3A] text-white font-bold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {busy ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-[#F4C44E]" />
                    )}
                    <span>Push Live Snapshot to Cloud Now</span>
                  </button>
                </div>
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => setAutoSync(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Auto-sync after local edits (10s debounce, stays inside free limit)</span>
                </label>
                {snapshot && (
                  <p className="text-[11px] text-emerald-700 font-medium">
                    Currently synced: {snapshot.totalStudents} students · ₹
                    {snapshot.totalFeeCollected.toLocaleString('en-IN')} collected ·{' '}
                    {snapshot.overallPassPct}% pass ({snapshot.examName})
                  </p>
                )}
              </div>

              {/* Authorize Operator / Principal Email */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A]">
                    <Users className="w-4 h-4 text-[#C89B3C]" />
                    <span>
                      {isSuperAdmin
                        ? 'Authorize Operator (Admin) & Principal Emails'
                        : 'Authorize Principal Email (Read-Only)'}
                    </span>
                  </div>
                  {(invites.length > 0 || members.length > 0) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSyncAllAccess}
                      className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded text-[11px] font-semibold text-[#0B1F3A] inline-flex items-center gap-1 disabled:opacity-50"
                      title="Re-sync all authorized emails so every principal can sign in from mobile"
                    >
                      <RefreshCw className="w-3 h-3" /> Sync All Access
                    </button>
                  )}
                </div>
                <form onSubmit={handleAuthorizeEmail} className="flex flex-wrap sm:flex-nowrap gap-2">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder={inviteRole === 'Admin' ? 'operator@gmail.com' : 'principal@gmail.com'}
                    className="flex-1 min-w-[160px] px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                  {isSuperAdmin && (
                    <select
                      aria-label="Role"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'Principal' | 'Admin')}
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-[#0B1F3A]"
                    >
                      <option value="Principal">Principal</option>
                      <option value="Admin">Operator (Admin)</option>
                    </select>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] font-bold rounded-lg hover:bg-[#DCB860] flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <MailPlus className="w-3.5 h-3.5" /> Authorize
                  </button>
                </form>

                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {invites
                    .filter((inv) => inv.status === 'Pending')
                    .map((inv) => (
                      <div
                        key={inv.inviteId}
                        className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                      >
                        <div className="truncate">
                          <span className="font-semibold text-slate-800">{inv.email}</span>
                          <span className="ml-2 text-[10px] text-amber-700 font-medium">
                            Pending {inv.role === 'Admin' ? 'Operator' : 'Principal'}
                          </span>
                        </div>
                        {(isSuperAdmin || inv.role === 'Principal') && (
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv)}
                            className="text-red-600 hover:text-red-800 p-1"
                            title="Remove invite"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  {members
                    .filter((m) => m.status === 'Active')
                    .map((mem) => (
                      <div
                        key={mem.uid}
                        className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5"
                      >
                        <div className="truncate">
                          <span className="font-semibold text-slate-800">{mem.email}</span>
                          <span className="ml-2 text-[10px] text-emerald-700 font-medium">
                            Active {mem.role === 'Admin' ? 'Operator' : 'Principal'}
                          </span>
                        </div>
                        {(isSuperAdmin || mem.role === 'Principal') && (
                          <button
                            type="button"
                            onClick={() => handleRevokeMember(mem)}
                            className="text-red-600 hover:text-red-800 p-1"
                            title="Revoke access"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  {invites.filter((i) => i.status === 'Pending').length === 0 &&
                    members.filter((m) => m.status === 'Active').length === 0 && (
                      <p className="text-[11px] text-slate-500">
                        No Operator or Principal emails authorized for this institute yet.
                      </p>
                    )}
                </div>
              </div>
            </div>
          )}

          {canManageSelected && (
            <div className="border border-[#0B1F3A]/20 rounded-xl p-4 bg-white space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div>
                  <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-[#C89B3C]" />
                    <span>Full Cloud Backup &amp; Restore (All School Data)</span>
                  </h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Students, teachers, classes, sections, marks, fees, accounting, attendance, timetable aur settings ko cloud mein save ya wapas restore karein. Login passwords security ke liye cloud par save nahi hote.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => refreshCloudBackups(selectedSchoolId)}
                    className="px-3 py-2 border border-slate-300 bg-white text-slate-700 font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${backupsLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleFullCloudBackup}
                    className="px-4 py-2 bg-[#0B1F3A] text-white font-bold rounded-lg hover:bg-[#132D52] inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5 text-[#F4C44E]" />
                    <span>Backup All Data to Cloud</span>
                  </button>
                </div>
              </div>

              {backupProgress && (
                <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-800 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{backupProgress}</span>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3 text-left">Saved On</th>
                      <th className="py-2 px-3 text-left">Session</th>
                      <th className="py-2 px-3 text-left">Data Summary</th>
                      <th className="py-2 px-3 text-left">Saved By</th>
                      <th className="py-2 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cloudBackups.map((b) => {
                      const savedLabel =
                        b.createdAt && typeof b.createdAt.toDate === 'function'
                          ? b.createdAt.toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                          : b.backupId;
                      return (
                        <React.Fragment key={b.backupId}>
                          <tr className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                              {savedLabel}
                            </td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3A] whitespace-nowrap">
                              {b.sessionName}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-700">
                              {b.studentCount} students · {b.teacherCount} teachers · {b.classCount} classes · {b.marksCount} marks · {b.feeTxCount} fees
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600 truncate max-w-[140px]">
                              {b.createdByName}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setConfirmRestoreId(confirmRestoreId === b.backupId ? null : b.backupId);
                                }}
                                className="px-2.5 py-1 bg-emerald-700 text-white rounded font-semibold hover:bg-emerald-800 inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <CloudDownload className="w-3 h-3" />
                                <span>Restore from Cloud</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setConfirmRestoreId(null);
                                  setConfirmDeleteId(confirmDeleteId === b.backupId ? null : b.backupId);
                                }}
                                className="text-red-600 hover:text-red-800 p-1 align-middle disabled:opacity-50"
                                title="Delete cloud backup"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          {confirmRestoreId === b.backupId && (
                            <tr className="bg-amber-50">
                              <td colSpan={5} className="py-2.5 px-3">
                                <div className="space-y-2 text-[11px] text-amber-900">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                      Confirm restore? Pehle local database ka safety snapshot save hoga, fir is cloud backup ({b.studentCount} students, {b.marksCount} marks, {b.feeTxCount} fee receipts) se data restore hoga.
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleRestoreFromCloud(b.backupId)}
                                        className="px-3 py-1 bg-amber-700 text-white font-bold rounded hover:bg-amber-800"
                                      >
                                        Yes, Restore Now
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRestoreId(null)}
                                        className="px-2.5 py-1 border border-amber-300 bg-white text-amber-900 font-semibold rounded"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-amber-950">
                                    <input
                                      type="checkbox"
                                      checked={preserveSettingsOnRestore}
                                      onChange={(e) => setPreserveSettingsOnRestore(e.target.checked)}
                                      className="rounded border-amber-400"
                                    />
                                    <span>
                                      Keep my current saved settings (School Profile, Module Controls, Report Card preferences &amp; Permissions) — uncheck karein agar cloud wali saved settings bhi restore karni hain.
                                    </span>
                                  </label>
                                </div>
                              </td>
                            </tr>
                          )}
                          {confirmDeleteId === b.backupId && (
                            <tr className="bg-red-50">
                              <td colSpan={5} className="py-2 px-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-red-900">
                                  <span>Delete this cloud backup permanently? Local database will remain safe.</span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleDeleteCloudBackup(b.backupId)}
                                      className="px-3 py-1 bg-red-600 text-white font-bold rounded hover:bg-red-700"
                                    >
                                      Yes, Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2.5 py-1 border border-red-300 bg-white text-red-900 font-semibold rounded"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {!backupsLoading && cloudBackups.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-5 text-center text-slate-500">
                          Abhi koi full cloud backup save nahi hai. Upar &ldquo;Backup All Data to Cloud&rdquo; button dabakar pehla backup save karein.
                        </td>
                      </tr>
                    )}
                    {backupsLoading && cloudBackups.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-5 text-center text-slate-500">
                          Loading saved cloud backups...
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
