import React, { useEffect, useState } from 'react';
import { Cloud, Lock, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { AuthUser } from '../../shared/types/erp';
import { AuthStatus, claimInitialAdmin, loginUser } from '../services/apiClient';
import { SchoolCrest } from './SchoolCrest';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import principalAvatar from '../assets/images/principal_avatar_1798351863695.jpg';

interface LoginScreenProps {
  status: AuthStatus;
  initialNotice?: string;
  initialPortal?: 'principal' | 'staff';
  onAuthenticated: (user: AuthUser) => void;
  onOpenCloudViewer?: () => void;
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
      setError('Pehle Admin (Super Admin) account setup karein — uske baad Admin Principal ka role create karega.');
      return;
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
                onClick={onOpenCloudViewer}
                className="w-full py-2.5 px-4 border border-[#C89B3C] bg-[#FBF4E2] hover:bg-[#F5E7C1] text-[#0B1F3A] font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4 text-[#A67C24]" />
                <span>Principal Cloud View (Free — Google Sign-In)</span>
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

