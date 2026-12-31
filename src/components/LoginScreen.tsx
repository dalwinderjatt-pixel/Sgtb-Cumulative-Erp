import React, { useEffect, useState } from 'react';
import { Cloud, Lock, RefreshCw, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { AuthUser } from '../../shared/types/erp';
import {
  AuthStatus,
  claimInitialAdmin,
  erpRpc,
  isElectronRuntime,
  loginUser,
  loginWithGoogle,
  logoutUser,
} from '../services/apiClient';
import {
  formatCloudError,
  resolveActiveGoogleSchoolId,
  signInCloudWithGoogle,
  syncLatestCloudDataAfterGoogleLogin,
} from '../services/firebaseClient';
import { SchoolCrest } from './SchoolCrest';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import principalAvatar from '../assets/images/principal_avatar_1798351863695.jpg';

interface LoginScreenProps {
  status: AuthStatus;
  initialNotice?: string;
  initialPortal?: 'principal' | 'staff';
  onAuthenticated: (
    user: AuthUser,
    meta?: { schoolId?: string; shouldPushLocal?: boolean }
  ) => void;
  onOpenCloudViewer?: (schoolId?: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  status,
  initialNotice,
  initialPortal = 'staff',
  onAuthenticated,
  onOpenCloudViewer,
}) => {
  const isClaimMode = !status.hasClaimedAdmin;
  const hasPrincipal = Boolean(status.hasPrincipalAccount);

  const [portal, setPortal] = useState<'principal' | 'staff'>(isClaimMode ? 'staff' : initialPortal);
  const [username, setUsername] = useState(
    isClaimMode ? 'admin' : initialPortal === 'principal' ? 'principal' : ''
  );
  const [fullName, setFullName] = useState('Super Admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(initialNotice || '');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');

  useEffect(() => {
    if (isClaimMode) {
      setPortal('staff');
      setUsername('admin');
    } else {
      setPortal(initialPortal);
      setUsername(initialPortal === 'principal' ? 'principal' : '');
    }
  }, [initialPortal, isClaimMode]);

  const handlePortalSwitch = (nextPortal: 'principal' | 'staff') => {
    if (isClaimMode && nextPortal === 'principal' && !hasPrincipal) {
      // Allow switching to Principal Login tab when user intends to sign in with Google
      // (Username/passcode still requires Admin setup first, which we note inside the card)
    }
    setPortal(nextPortal);
    setError('');
    setPassword('');
    setConfirmPassword('');
    setUsername(
      isClaimMode && nextPortal === 'staff'
        ? 'admin'
        : nextPortal === 'principal'
        ? 'principal'
        : ''
    );
  };

  const isAdminClaimSubmit = isClaimMode && portal === 'staff';

  const handleGoogleSignIn = async () => {
    setError('');
    setSyncProgress('Opening Google Sign-In...');
    setGoogleBusy(true);
    try {
      const firebaseUser = await signInCloudWithGoogle();
      setSyncProgress('Checking authorized school role...');
      const resolved = await resolveActiveGoogleSchoolId(firebaseUser);

      if (portal === 'staff' && resolved.role === 'Principal') {
        throw new Error(
          'Yeh Google account Principal role ke liye authorized hai. Kripya "Principal Login" tab par jakar Sign in with Google karein.'
        );
      }

      setSyncProgress('Verifying secure ERP session...');
      const idToken = await firebaseUser.getIdToken();
      const res = await loginWithGoogle(idToken, resolved.schoolId, portal);

      if (res.user.role === 'Admin') {
        const syncRes = await syncLatestCloudDataAfterGoogleLogin(res.schoolId, (msg) =>
          setSyncProgress(msg)
        );
        onAuthenticated(res.user, {
          schoolId: res.schoolId,
          shouldPushLocal: syncRes.shouldPushLocal,
        });
      } else {
        // Principal login: if Web DB is empty after container reset, open Live Principal Cloud View immediately
        if (!isElectronRuntime() && onOpenCloudViewer) {
          const state = await erpRpc<{ studentCount: number; marksCount: number; feeTxCount: number }>(
            'cloud:getSyncState'
          ).catch(() => ({ studentCount: 0, marksCount: 0, feeTxCount: 0 }));
          if (state.studentCount === 0 && state.marksCount === 0 && state.feeTxCount === 0) {
            await logoutUser().catch(() => {});
            onOpenCloudViewer(res.schoolId);
            return;
          }
        }
        onAuthenticated(res.user, { schoolId: res.schoolId });
      }
    } catch (err: any) {
      setError(formatCloudError(err));
    } finally {
      setSyncProgress('');
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (isAdminClaimSubmit && password !== confirmPassword) {
      setError('Passcodes do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = isAdminClaimSubmit
        ? await claimInitialAdmin({ username, fullName, password })
        : await loginUser(username, password, portal);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const isPrincipalPortal = portal === 'principal';

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-sm">
        {/* Left Institutional Panel */}
        <div className="md:col-span-5 bg-[#0B1F3A] text-white p-5 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4 sm:mb-6">
              <SchoolCrest size={52} />
              <div>
                <p className="text-xs text-[#DCB860] font-medium tracking-wide">
                  Academic Session 2026–2027
                </p>
                <h1 className="text-base sm:text-lg font-bold leading-tight text-white">
                  {status.schoolName}
                </h1>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4 sm:mb-6">
              {status.address}
            </p>
            <div className="border-t border-white/15 pt-4 sm:pt-5 space-y-2 text-xs text-slate-300">
              <p className="font-semibold text-[#DCB860]">Integrated Offline-First ERP</p>
              <p>Super Admin (Admin) controls all roles, modules &amp; Principal access</p>
              <p>Student Records · Roll Number Engine · Marks &amp; Report Cards</p>
              <p>Fees &amp; Double-Entry Accounting · Timetable · Exam Seating</p>
              <p>Result Analysis · Blank Marks Slip · Verified SQLite Backups</p>
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-5 sm:mt-8">
            Data stored locally in protected SQLite storage
          </p>
        </div>

        {/* Right Authentication Form */}
        <div className="md:col-span-7 p-5 sm:p-8 flex flex-col justify-center">
          {/* Login Portal Selector: Super Admin & Staff first, Principal second */}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-slate-100 border border-slate-200 rounded-xl mb-5 sm:mb-6">
            <button
              type="button"
              onClick={() => handlePortalSwitch('staff')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:py-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition-colors text-center ${
                !isPrincipalPortal
                  ? 'bg-[#0B1F3A] text-[#F4C44E] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{isClaimMode ? 'Super Admin Setup' : 'Super Admin & Staff'}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePortalSwitch('principal')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:py-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition-colors text-center ${
                isPrincipalPortal
                  ? 'bg-[#0B1F3A] text-[#F4C44E] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Principal Login</span>
            </button>
          </div>

          {!isPrincipalPortal ? (
            <div className="mb-5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#A67C24] mb-1">
                <Lock className="w-4 h-4" />
                <span>
                  {isAdminClaimSubmit ? 'First-Time Super Admin Setup' : 'Super Admin & Department Access'}
                </span>
              </div>
              <h2 className="text-2xl font-bold text-[#0B1F3A]">
                {isAdminClaimSubmit ? 'Create Super Admin Account' : 'Admin & Staff Sign In'}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {isAdminClaimSubmit
                  ? 'Admin (Super Admin) setups the ERP first and creates the Principal & staff accounts inside Users & Permissions.'
                  : 'Sign in as Admin (Super Admin), Accountant, Exam Coordinator, or Teacher.'}
              </p>
            </div>
          ) : (
            <div className="mb-5 flex items-center gap-3.5 p-3.5 rounded-xl bg-[#FBF4E2] border border-[#E0B145]/60">
              <img
                src={
                  status.principalPhotoData && status.principalPhotoData.startsWith('data:image/')
                    ? status.principalPhotoData
                    : principalAvatar
                }
                alt="Principal"
                className="w-12 h-12 rounded-full object-cover border-2 border-[#C89B3C] shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#A67C24]">
                  Principal Portal (Created by Super Admin)
                </p>
                <h2 className="text-lg font-bold text-[#0B1F3A] truncate">
                  {status.principalName || 'Principal Account'}
                </h2>
                <p className="text-xs text-slate-600">
                  {hasPrincipal
                    ? 'Sign in with the Principal username & passcode assigned by Admin (Super Admin).'
                    : 'No Principal account created yet. Please sign in as Admin (Super Admin) and create Principal in Users & Permissions.'}
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {syncProgress && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-blue-800 flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{syncProgress}</span>
            </div>
          )}

          {/* Persistent Google Account Sign-In (Works on both Web & EXE, auto-syncs last saved data) */}
          <div className="mb-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <button
              type="button"
              disabled={googleBusy || submitting}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1F3A] font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2.5 shadow-2xs disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>
                {googleBusy
                  ? 'Signing in & Syncing...'
                  : isPrincipalPortal
                  ? 'Principal Sign in with Google'
                  : 'Admin Sign in with Google'}
              </span>
            </button>
            <p className="text-[11px] text-slate-600 text-center leading-snug">
              {isPrincipalPortal
                ? 'Always saved login · Authorized Gmail se Web aur EXE dono par last saved data dikhega.'
                : 'Always saved login · Web aur EXE dono par same Gmail se login karein aur last saved data auto-restore payein.'}
            </p>
          </div>

          <div className="relative flex items-center justify-center mb-4">
            <div className="border-t border-slate-200 w-full" />
            <span className="bg-white px-2.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
              or offline passcode
            </span>
            <div className="border-t border-slate-200 w-full" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isAdminClaimSubmit && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Super Admin Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Super Admin"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isPrincipalPortal
                  ? 'Principal Username'
                  : isAdminClaimSubmit
                  ? 'Super Admin Username'
                  : 'Admin / Staff Username'}
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isPrincipalPortal ? 'principal' : 'e.g. admin, accountant, teacher'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isAdminClaimSubmit
                  ? 'Create Super Admin Passcode (min 4 characters)'
                  : isPrincipalPortal
                  ? 'Principal Passcode'
                  : 'Passcode'}
              </label>
              <input
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
              />
            </div>

            {isAdminClaimSubmit && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm Super Admin Passcode
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm passcode"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-2.5 px-4 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
                !isPrincipalPortal
                  ? 'bg-[#0B1F3A] hover:bg-[#132D52] text-[#F4C44E]'
                  : 'bg-[#0B1F3A] hover:bg-[#132D52] text-white'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Verifying...'
                  : isAdminClaimSubmit
                  ? 'Create Super Admin & Enter ERP'
                  : isPrincipalPortal
                  ? 'Sign In as Principal'
                  : 'Sign In to ERP'}
              </span>
            </button>
          </form>

          {!isPrincipalPortal && status.isUsingDefaultAdmin && (
            <p className="mt-3 text-center text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg py-1.5 px-3">
              Default Super Admin: <strong className="font-mono text-[#0B1F3A]">admin</strong> /{' '}
              <strong className="font-mono text-[#0B1F3A]">admin</strong> (naye Admin banate ya passcode badalte hi ye hat jayega)
            </p>
          )}

          {onOpenCloudViewer && (
            <div className="mt-5 pt-4 border-t border-slate-200 space-y-2 text-center">
              <button
                type="button"
                onClick={() => onOpenCloudViewer()}
                className="w-full py-2.5 px-4 border border-[#C89B3C] bg-[#FBF4E2] hover:bg-[#F5E7C1] text-[#0B1F3A] font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4 text-[#A67C24]" />
                <span>Principal Live Cloud Dashboard (Read-Only)</span>
              </button>
              <PWAInstallButton />
              <p className="text-[11px] text-slate-500">
                View live synced school KPIs, fees, attendance &amp; exam results from any phone or laptop.
              </p>
            </div>
          )}
        </div>
      </div>
      <OfflineIndicator />
    </div>
  );
};

