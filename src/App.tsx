import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Grid,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { createDefaultModuleConfig, getFirstAllowedModule, isModuleAllowedForUser } from '../shared/config/modules';
import { AuthUser } from '../shared/types/erp';
import { AcademicsView } from './components/AcademicsView';
import { AttendanceView } from './components/AttendanceView';
import { CloudErrorBoundary } from './components/CloudErrorBoundary';
import { CloudSyncPanel } from './components/CloudSyncPanel';
import { DashboardView } from './components/DashboardView';
import { FeesAccountingView } from './components/FeesAccountingView';
import { LoginScreen } from './components/LoginScreen';
import { MastersView } from './components/MastersView';
import { PrincipalDashboardView } from './components/PrincipalDashboardView';
import { BackupRestoreView, ReportsCenterView } from './components/ReportsBackupView';
import { SchoolCampusVisual, SchoolCrest } from './components/SchoolCrest';
import { StudentsView } from './components/StudentsView';
import { TimetableSeatingView } from './components/TimetableSeatingView';
import { AuthStatus, erpRpc, getAuthStatus, logoutUser, onDataChanged, restoreSession, setUnauthorizedHandler } from './services/apiClient';
import { getUrlSchoolId } from './services/firebaseClient';
import { exportPrintPdf, printDocument, PrintPreviewOptions, registerPrintPreviewHandler } from './utils/excel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

interface NavItem {
  id: string;
  label: string;
  group: string;
  icon: React.FC<{ className?: string }>;
}

const STUDENT_CHILD_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'form', label: 'Add Student' },
  { id: 'list', label: 'Student List' },
  { id: 'profile', label: 'Student Profile' },
  { id: 'bulk_import', label: 'Bulk Import (Excel)' },
  { id: 'tc', label: 'Transfer Certificate' },
  { id: 'promote', label: 'Student Promotion' },
  { id: 'withdrawal', label: 'Withdrawal' },
];

const FEE_CHILD_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'structure', label: 'Fee Configuration' },
  { id: 'collect', label: 'Fee Collection' },
  { id: 'fee_ledger', label: 'Fee Ledger' },
  { id: 'defaulters', label: 'Fee Dues / Defaulters' },
  { id: 'receipt', label: 'Fee Receipts' },
  { id: 'reports', label: 'Fee Reports' },
];

const ACCOUNTING_CHILD_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'daybook', label: 'Daybook' },
  { id: 'cashbook', label: 'Cashbook' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'income', label: 'Income' },
  { id: 'expense', label: 'Expense' },
  { id: 'trial', label: 'Trial Balance' },
  { id: 'reports', label: 'Reports' },
];

const EXAM_CHILD_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'exam_master', label: 'Exam Master' },
  { id: 'exams', label: 'Marks Entry' },
  { id: 'report_card', label: 'Report Card' },
  { id: 'cumulative', label: 'Cumulative Marksheet' },
  { id: 'merit', label: 'Merit List' },
  { id: 'result_analysis', label: 'Result Analysis' },
  { id: 'progress', label: 'Progress Card' },
  { id: 'remedial', label: 'Remedial Tracker' },
];

const EXAM_CHILD_IDS = EXAM_CHILD_ITEMS.map((c) => c.id);

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview', icon: LayoutDashboard },
  { id: 'principal', label: 'Principal Governance', group: 'Overview', icon: ShieldCheck },
  { id: 'masters', label: 'School Setup', group: 'Administration', icon: Settings },
  { id: 'students', label: 'Student Management', group: 'Administration', icon: Users },
  { id: 'fees', label: 'Fee Management', group: 'Finance', icon: IndianRupee },
  { id: 'examination_group', label: 'Examination', group: 'Academics', icon: BookOpen },
  { id: 'attendance', label: 'Attendance', group: 'Administration', icon: ClipboardCheck },
  { id: 'timetable', label: 'Timetable', group: 'Operations', icon: Calendar },
  { id: 'seating', label: 'Seating Plan', group: 'Operations', icon: Grid },
  { id: 'admit_cards', label: 'Admit Card', group: 'Operations', icon: CreditCard },
  { id: 'accounting', label: 'Accounting', group: 'Finance', icon: FileSpreadsheet },
  { id: 'reports', label: 'Reports & Print', group: 'System', icon: Printer },
  { id: 'backup', label: 'Backup & Restore', group: 'System', icon: Database },
  { id: 'users', label: 'Users & Permissions', group: 'Administration', icon: UserCog },
  { id: 'settings', label: 'Settings', group: 'Administration', icon: Settings },
];

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [bootError, setBootError] = useState('');

  const [masters, setMasters] = useState<any>(null);
  const [mastersError, setMastersError] = useState('');
  const [sessionMessage, setSessionMessage] = useState('');
  const [sessionId, setSessionId] = useState<number>(2);
  const [activeModule, setActiveModule] = useState<string>('dashboard');
  const [studentMenuOpen, setStudentMenuOpen] = useState<boolean>(false);
  const [feeMenuOpen, setFeeMenuOpen] = useState<boolean>(false);
  const [examMenuOpen, setExamMenuOpen] = useState<boolean>(false);
  const [accountingMenuOpen, setAccountingMenuOpen] = useState<boolean>(false);
  const [preferredLoginPortal, setPreferredLoginPortal] = useState<'principal' | 'staff'>('staff');
  const [subTarget, setSubTarget] = useState<string | undefined>(undefined);
  const [selectedProgressStudentId, setSelectedProgressStudentId] = useState<number | null>(null);
  const [selectedTargetClassId, setSelectedTargetClassId] = useState<number | null>(null);
  const [selectedTargetSectionId, setSelectedTargetSectionId] = useState<number | null>(null);
  const [selectedFeeStudentId, setSelectedFeeStudentId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [academicsSubTab, setAcademicsSubTab] = useState<string>('');
  const [cloudViewerOpen, setCloudViewerOpen] = useState<boolean>(() => Boolean(getUrlSchoolId()));
  const [printPreview, setPrintPreview] = useState<{
    active: boolean;
    title: string;
    landscape: boolean;
    suggestedFileName: string;
    zoom: number;
  }>({
    active: false,
    title: 'Document Print Preview',
    landscape: false,
    suggestedFileName: 'SGTB_Document.pdf',
    zoom: 1,
  });

  const loadAuthStatus = async () => {
    try {
      const st = await getAuthStatus();
      setAuthStatus(st);
    } catch (e: any) {
      setBootError(e.message || 'Unable to reach ERP backend.');
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [, restoredUser] = await Promise.all([loadAuthStatus(), restoreSession()]);
        if (active && restoredUser) {
          setPreferredLoginPortal(restoredUser.role === 'Principal' ? 'principal' : 'staff');
          setActiveModule(restoredUser.role === 'Principal' ? 'principal' : 'dashboard');
          setCurrentUser(restoredUser);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    })();
    setUnauthorizedHandler((msg) => {
      setCurrentUser(null);
      setMasters(null);
      setMastersError('');
      setSessionMessage(msg || 'Your session expired. Please sign in again.');
      loadAuthStatus();
    });
    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  const getInitialPreviewZoom = (landscape: boolean) => {
    if (typeof window === 'undefined') return 1;
    const w = window.innerWidth;
    if (w < 480) return landscape ? 0.4 : 0.45;
    if (w < 768) return landscape ? 0.55 : 0.75;
    return 1;
  };

  useEffect(() => {
    registerPrintPreviewHandler((opts: PrintPreviewOptions) => {
      const isLandscape = Boolean(opts.landscape);
      setPrintPreview({
        active: true,
        title: opts.title || 'Print Preview',
        landscape: isLandscape,
        suggestedFileName: opts.suggestedFileName || 'SGTB_Document.pdf',
        zoom: getInitialPreviewZoom(isLandscape),
      });
    });
    return () => registerPrintPreviewHandler(null);
  }, []);

  useEffect(() => {
    if (!printPreview.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPrintPreview((p) => ({ ...p, active: false }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [printPreview.active]);

  const loadMasters = async (targetSessionId?: number) => {
    setMastersError('');
    try {
      const data = await erpRpc('masters:getAll', targetSessionId ? { sessionId: targetSessionId } : {});
      setMasters(data);
      if (!targetSessionId && data.activeSessionId) {
        setSessionId(data.activeSessionId);
      }
    } catch (e: any) {
      setMastersError(e?.message || 'Unable to load school master configuration.');
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadMasters();
    }
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    return onDataChanged((action) => {
      if (
        action.startsWith('masters:') ||
        action.startsWith('users:') ||
        action.startsWith('settings:') ||
        action.startsWith('exams:') ||
        action === 'fees:saveHead' ||
        action === 'accounting:saveAccount' ||
        action === 'backups:importFullData'
      ) {
        loadMasters(sessionId || undefined);
        if (action === 'masters:saveProfile' || action === 'settings:importBundle' || action === 'backups:importFullData') {
          loadAuthStatus();
        }
      }
    });
  }, [currentUser, sessionId]);

  const moduleConfig = masters?.moduleConfig || createDefaultModuleConfig();

  useEffect(() => {
    if (!currentUser || !masters) return;
    if (!isModuleAllowedForUser(activeModule, currentUser.role, moduleConfig)) {
      setActiveModule(getFirstAllowedModule(currentUser.role, moduleConfig));
      setSubTarget(undefined);
    }
  }, [masters, currentUser, activeModule]);

  const handleNavigate = (moduleId: string, subTab?: string) => {
    setActiveModule(moduleId);
    const resolvedSub =
      subTab !== undefined
        ? subTab
        : moduleId === 'students'
        ? 'profile'
        : moduleId === 'fees'
        ? 'collect'
        : moduleId === 'accounting'
        ? 'daybook'
        : undefined;
    setSubTarget(resolvedSub);
    if (moduleId === 'students') setStudentMenuOpen(true);
    if (moduleId === 'fees') setFeeMenuOpen(true);
    if (EXAM_CHILD_IDS.includes(moduleId)) setExamMenuOpen(true);
    if (moduleId === 'accounting') setAccountingMenuOpen(true);
    if (moduleId === 'cumulative') setSidebarHidden(true);
    setMobileMenuOpen(false);
  };

  const handleLogout = async (nextPortal?: 'principal' | 'staff') => {
    const fallbackPortal = nextPortal || (currentUser?.role === 'Principal' ? 'principal' : 'staff');
    try {
      await logoutUser();
    } finally {
      setPreferredLoginPortal(fallbackPortal);
      setCurrentUser(null);
      setMasters(null);
      setMastersError('');
      setSessionMessage('');
      loadAuthStatus();
    }
  };

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-2">
          <h2 className="text-base font-bold text-red-700">ERP Connection Error</h2>
          <p className="text-xs text-slate-600">{bootError}</p>
        </div>
      </div>
    );
  }

  if (!authStatus || authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-xs text-slate-600">
        Initializing Shri Guru Teg Bahadur Platinum School ERP...
      </div>
    );
  }

  if (!currentUser) {
    if (cloudViewerOpen) {
      return (
        <CloudErrorBoundary>
          <CloudSyncPanel
            mode="viewer"
            masters={masters}
            onClose={() => setCloudViewerOpen(false)}
          />
        </CloudErrorBoundary>
      );
    }
    return (
      <LoginScreen
        status={authStatus}
        initialNotice={sessionMessage}
        initialPortal={preferredLoginPortal}
        onOpenCloudViewer={() => setCloudViewerOpen(true)}
        onAuthenticated={(u) => {
          setSessionMessage('');
          setMastersError('');
          setPreferredLoginPortal(u.role === 'Principal' ? 'principal' : 'staff');
          setActiveModule(u.role === 'Principal' ? 'principal' : 'dashboard');
          setCurrentUser(u);
        }}
      />
    );
  }

  const profile = masters?.profile;
  const activeExamChild = EXAM_CHILD_ITEMS.find((c) => c.id === activeModule);
  const currentNav =
    NAV_ITEMS.find((n) => n.id === activeModule) ||
    (activeExamChild
      ? { id: activeExamChild.id, label: activeExamChild.label, group: 'Examination', icon: BookOpen }
      : NAV_ITEMS[0]);
  const ActiveIcon = currentNav.icon;
  const isExamContext = EXAM_CHILD_IDS.includes(activeModule);
  const isStudentContext = activeModule === 'students';
  const isFinanceContext = activeModule === 'fees' || activeModule === 'accounting';
  const activeSessionName =
    masters?.sessions?.find((s: any) => s.id === sessionId)?.name || '2026–2027';
  const unreadCount = Number(masters?.unreadNotificationsCount || 0);
  const formattedDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className={`min-h-screen bg-[#F1F5F9] text-slate-900 flex flex-col ${printPreview.active ? 'erp-print-preview-mode' : ''}`}>
      {/* Interactive Print Preview Chrome Toolbar */}
      {printPreview.active && (
        <>
          <div className="print-preview-chrome bg-[#0B1F3A] text-white border-b-2 border-[#E0B145] px-3 sm:px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-50 shadow-md">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-lg bg-[#E0B145] text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-white truncate">{printPreview.title}</p>
                <p className="text-[10px] sm:text-[11px] text-[#F4C44E] truncate">
                  A4 {printPreview.landscape ? 'Landscape (297mm × 210mm)' : 'Portrait (210mm × 297mm)'} · Tap Close or Esc
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs w-full sm:w-auto justify-end">
              <div className="flex items-center bg-[#132D52] rounded-lg p-0.5 border border-white/15">
                <button
                  type="button"
                  onClick={() => setPrintPreview((p) => ({ ...p, landscape: false }))}
                  className={`px-2 sm:px-2.5 py-1 rounded-md font-semibold transition-colors ${!printPreview.landscape ? 'bg-[#E0B145] text-[#0B1F3A]' : 'text-slate-200 hover:text-white'}`}
                >
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreview((p) => ({ ...p, landscape: true }))}
                  className={`px-2 sm:px-2.5 py-1 rounded-md font-semibold transition-colors ${printPreview.landscape ? 'bg-[#E0B145] text-[#0B1F3A]' : 'text-slate-200 hover:text-white'}`}
                >
                  Landscape
                </button>
              </div>

              <select
                aria-label="Preview Zoom"
                value={printPreview.zoom}
                onChange={(e) => setPrintPreview((p) => ({ ...p, zoom: Number(e.target.value) }))}
                className="px-2 py-1.5 rounded-lg bg-[#132D52] border border-white/15 text-white font-semibold"
              >
                <option value={0.4}>40%</option>
                <option value={0.45}>45%</option>
                <option value={0.55}>55%</option>
                <option value={0.75}>75%</option>
                <option value={0.9}>90%</option>
                <option value={1}>100%</option>
                <option value={1.15}>115%</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  printDocument({
                    landscape: printPreview.landscape,
                    suggestedFileName: printPreview.suggestedFileName,
                  })
                }
                className="px-2.5 sm:px-3.5 py-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold rounded-lg flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> <span className="hidden xs:inline sm:inline">Print</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportPrintPdf({
                    landscape: printPreview.landscape,
                    suggestedFileName: printPreview.suggestedFileName,
                  })
                }
                className="px-2.5 sm:px-3.5 py-1.5 bg-[#1D74E4] hover:bg-[#155DBB] text-white font-semibold rounded-lg flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setPrintPreview((p) => ({ ...p, active: false }))}
                className="px-3 sm:px-3.5 py-1.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold rounded-lg flex items-center gap-1 shadow-xs"
              >
                <X className="w-3.5 h-3.5" /> <span>Close Preview</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrintPreview((p) => ({ ...p, active: false }))}
            className="print-preview-chrome sm:hidden fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold shadow-lg border border-white/25 flex items-center gap-1.5"
          >
            <X className="w-4 h-4" /> Close Preview
          </button>
        </>
      )}

      {/* Top Full-Width Institutional Navy Header Banner */}
      <header className="no-print bg-gradient-to-r from-[#07162B] via-[#0B1F3A] to-[#122D54] text-white border-b-2 border-[#E0B145] flex items-stretch sticky top-0 z-40 shadow-sm">
        {/* Left Sidebar Crest Corner Lockup */}
        <div className={`hidden ${sidebarHidden ? '' : 'lg:flex lg:w-60'} shrink-0 bg-[#081931] border-r border-[#163259] flex-col items-center justify-center py-2 px-3 text-center`}>
          <SchoolCrest size={48} logoData={profile?.logoData} className="drop-shadow-sm" />
          <p className="text-xs font-extrabold tracking-wider text-white leading-none mt-1">SGTB</p>
          <p className="text-[10px] font-bold tracking-wide text-slate-200 leading-tight">PLATINUM SCHOOL</p>
        </div>

        <div className="flex-1 min-w-0 px-2.5 sm:px-3 lg:px-5 py-2 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-white/10 text-white hover:bg-white/20 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarHidden((v) => !v)}
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/10 text-white hover:bg-white/20 text-xs font-semibold shrink-0 transition-colors"
              title={sidebarHidden ? 'Show Side Menu Bar' : 'Hide Side Menu Bar'}
              aria-label={sidebarHidden ? 'Show Side Menu Bar' : 'Hide Side Menu Bar'}
            >
              {sidebarHidden ? <PanelLeftOpen className="w-4 h-4 text-[#F4C44E]" /> : <PanelLeftClose className="w-4 h-4 text-[#F4C44E]" />}
              <span>{sidebarHidden ? 'Show Menu' : 'Hide Menu'}</span>
            </button>

            <SchoolCrest size={38} logoData={profile?.logoData} className={`${sidebarHidden ? '' : 'lg:hidden'} shrink-0 drop-shadow-sm`} />

            <div className="min-w-0">
              <h1 className="text-xs sm:text-base lg:text-lg font-extrabold tracking-tight text-white leading-tight truncate">
                {profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
              </h1>
              <p className="text-[10px] sm:text-xs text-slate-200 truncate">
                {profile?.address || 'Village Dabka, Barapura, Distt. Pilibhit, Uttar Pradesh – 262121'}
                {profile?.affiliationNo ? `  |  ${profile.affiliationNo}` : '  |  CBSE'}
              </p>
              <div className="hidden sm:inline-block mt-1 px-3 py-0.5 rounded-full bg-gradient-to-r from-[#F4C44E] to-[#DDA429] text-[#0B1F3A] text-[11px] font-bold tracking-tight">
                {isStudentContext
                  ? 'School ERP – Student Management'
                  : isFinanceContext
                  ? 'School ERP – Fees & Accounting'
                  : isExamContext
                  ? 'School ERP – Examination & Result Management'
                  : 'School ERP – Academic & Administrative Management System'}
              </div>
            </div>
          </div>

        <div className="flex items-center gap-3 lg:gap-4 shrink-0">
          <div className="hidden xl:block overflow-hidden rounded-lg border border-white/15">
            <SchoolCampusVisual buildingImageData={profile?.buildingImageData} className="h-[68px] w-60" />
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-[10px] text-slate-300 font-medium leading-none mb-1">Academic Session</span>
              <select
                aria-label="Academic Session"
                value={sessionId}
                onChange={(e) => {
                  const sid = Number(e.target.value);
                  setSessionId(sid);
                  loadMasters(sid);
                }}
                className="px-2.5 py-1 text-xs font-bold border border-[#E0B145]/60 rounded-md bg-white text-[#0B1F3A] focus:outline-none"
              >
                {(masters?.sessions || []).map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => handleNavigate('dashboard')}
              title="View Important Notifications"
              className="relative p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-white/15">
              {currentUser.role !== 'Principal' && !moduleConfig.disabledModules.includes('principal') && (
                <button
                  type="button"
                  onClick={() => handleLogout('principal')}
                  title="Switch to Separate Principal Profile Login"
                  className="px-2.5 py-1.5 rounded-lg bg-[#E0B145] hover:bg-[#F4C44E] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Principal Login</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNavigate(currentUser.role === 'Principal' ? 'principal' : 'dashboard')}
                className="flex items-center gap-2 text-left hover:opacity-90 transition-opacity"
              >
                <div className="w-8 h-8 rounded-full bg-[#E0B145] text-[#0B1F3A] flex items-center justify-center shrink-0">
                  {currentUser.role === 'Principal' ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <UserCheck className="w-4 h-4" />
                  )}
                </div>
                <div className="leading-tight">
                  <p className="text-xs font-bold text-white max-w-[115px] truncate">{currentUser.fullName}</p>
                  <p className="text-[11px] text-[#F4C44E]">
                    {currentUser.role === 'Admin'
                      ? 'Super Admin'
                      : currentUser.role === 'Principal'
                      ? 'Principal Profile'
                      : currentUser.role}
                  </p>
                </div>
              </button>
              <button
                onClick={() => handleLogout()}
                title="Sign Out"
                className="ml-1 p-1.5 rounded-lg bg-white/10 hover:bg-red-600/80 text-white transition-colors"
                aria-label="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
        </div>
      </header>

      {/* Body Wrapper: Left Navy Sidebar + Main Content Viewport */}
      <div className="flex-1 flex min-h-0 relative">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/45 z-40 lg:hidden"
          />
        )}

        <aside
          className={`no-print fixed inset-y-0 left-0 z-50 w-60 bg-[#081931] text-white flex flex-col border-r border-[#163259] transition-transform shrink-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          } ${sidebarHidden ? 'lg:hidden' : 'lg:static lg:translate-x-0'}`}
        >
          <div className="hidden lg:flex px-3 py-2 border-b border-white/10 items-center justify-between">
            <span className="text-[11px] font-bold tracking-wide uppercase text-[#F4C44E]">Navigation Menu</span>
            <button
              type="button"
              onClick={() => setSidebarHidden(true)}
              className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white flex items-center gap-1 transition-colors"
              title="Hide Side Menu Bar"
            >
              <PanelLeftClose className="w-3.5 h-3.5 text-[#F4C44E]" />
              <span>Hide</span>
            </button>
          </div>
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between lg:hidden">
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#F4C44E] block">School ERP Menu</span>
              <span className="text-[11px] text-slate-300 truncate block">
                {currentUser.fullName} · {currentUser.role}
              </span>
            </div>
            <button onClick={() => setMobileMenuOpen(false)} className="text-slate-300 hover:text-white p-1" aria-label="Close menu">
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
            {NAV_ITEMS.filter((item) => isModuleAllowedForUser(item.id, currentUser.role, moduleConfig)).map((item) => {
              const Icon = item.icon;
              if (item.id === 'students' || item.id === 'fees' || item.id === 'examination_group' || item.id === 'accounting') {
                const isGroupActive =
                  item.id === 'examination_group'
                    ? isExamContext
                    : activeModule === item.id;
                const isOpen =
                  item.id === 'students'
                    ? studentMenuOpen
                    : item.id === 'fees'
                    ? feeMenuOpen
                    : item.id === 'accounting'
                    ? accountingMenuOpen
                    : examMenuOpen;
                const toggleOpen = () => {
                  if (item.id === 'students') {
                    setStudentMenuOpen((v) => !v);
                    if (activeModule !== 'students') handleNavigate('students', 'profile');
                  } else if (item.id === 'fees') {
                    setFeeMenuOpen((v) => !v);
                    if (activeModule !== 'fees') handleNavigate('fees', 'collect');
                  } else if (item.id === 'accounting') {
                    setAccountingMenuOpen((v) => !v);
                    if (activeModule !== 'accounting') handleNavigate('accounting', 'daybook');
                  } else {
                    setExamMenuOpen((v) => !v);
                  }
                };
                const children =
                  item.id === 'students'
                    ? STUDENT_CHILD_ITEMS
                    : item.id === 'fees'
                    ? FEE_CHILD_ITEMS
                    : item.id === 'accounting'
                    ? ACCOUNTING_CHILD_ITEMS
                    : EXAM_CHILD_ITEMS;

                return (
                  <div key={item.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={toggleOpen}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors text-left ${
                        isGroupActive
                          ? 'bg-gradient-to-r from-[#F5C542] to-[#DCA224] text-[#0B1F3A] font-bold shadow-sm'
                          : 'text-slate-200 hover:bg-white/10 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isGroupActive ? 'text-[#0B1F3A]' : 'text-[#E0B145]'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isOpen ? (
                        <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${isGroupActive ? 'text-[#0B1F3A]' : 'text-slate-400'}`} />
                      ) : (
                        <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isGroupActive ? 'text-[#0B1F3A]' : 'text-slate-400'}`} />
                      )}
                    </button>
                    {isOpen && (
                      <div className="bg-[#061327] rounded-lg py-1.5 px-1.5 space-y-0.5 border border-[#163259]">
                        {children.map((sub) => {
                          const subActive =
                            item.id === 'examination_group'
                              ? activeModule === sub.id
                              : activeModule === item.id && (subTarget || (item.id === 'students' ? 'profile' : item.id === 'fees' ? 'collect' : 'daybook')) === sub.id;
                          return (
                            <button
                              key={`${item.id}-${sub.id}`}
                              type="button"
                              onClick={() =>
                                item.id === 'examination_group'
                                  ? handleNavigate(sub.id)
                                  : handleNavigate(item.id, sub.id)
                              }
                              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs text-left transition-colors ${
                                subActive
                                  ? 'bg-gradient-to-r from-[#F5C542] to-[#DCA224] text-[#0B1F3A] font-bold shadow-xs'
                                  : 'text-slate-200 hover:bg-white/10 font-medium'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${subActive ? 'bg-[#0B1F3A]' : 'bg-white'}`} />
                              <span className="truncate">{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
              const active = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors text-left ${
                    active
                      ? 'bg-gradient-to-r from-[#F5C542] to-[#DCA224] text-[#0B1F3A] font-bold shadow-sm'
                      : 'text-slate-200 hover:bg-white/10 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0B1F3A]' : 'text-[#E0B145]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {!active && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-white/10 space-y-2">
            <div className="px-3 py-2 rounded-lg bg-[#0F2749] border border-[#1E3F6E]">
              <p className="text-[10px] text-slate-300">Academic Session</p>
              <p className="text-xs font-bold text-[#F4C44E] font-mono tabular-nums">{activeSessionName}</p>
            </div>
            {currentUser.role !== 'Principal' && !moduleConfig.disabledModules.includes('principal') && (
              <button
                type="button"
                onClick={() => handleLogout('principal')}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#E0B145] hover:bg-[#F4C44E] text-[#0B1F3A] text-xs font-bold transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Principal Profile Login</span>
              </button>
            )}
            <button
              onClick={() => handleLogout()}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-red-600/80 text-white text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Sub-Header Bar with Page Title & Date (omitted on screens that render their own dedicated top header) */}
          {!['cumulative', 'students', 'fees', 'accounting'].includes(activeModule) &&
            !(
              ['exams', 'report_card', 'merit', 'result_analysis', 'progress', 'remedial'].includes(activeModule) &&
              academicsSubTab === 'cumulative'
            ) && (
          <div className="no-print bg-white border-b border-slate-200 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#F4C44E] flex items-center justify-center shrink-0">
                <ActiveIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0B1F3A] leading-tight truncate">
                  {currentNav.label}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {currentNav.group} · {profile?.shortName || 'SGTB Platinum School'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <button
                type="button"
                onClick={() => {
                  const isLand =
                    activeModule === 'cumulative' ||
                    academicsSubTab === 'cumulative' ||
                    activeModule === 'timetable' ||
                    activeModule === 'seating';
                  setPrintPreview({
                    active: true,
                    title: `${currentNav.label} — Print Preview`,
                    landscape: isLand,
                    suggestedFileName: `SGTB_${currentNav.id}.pdf`,
                    zoom: getInitialPreviewZoom(isLand),
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#0B1F3A] hover:bg-[#132D52] text-white font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5 text-[#F4C44E]" />
                <span>Print Preview</span>
              </button>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#0B1F3A]" />
                <span>{formattedDate}</span>
              </span>
              <select
                aria-label="Mobile Academic Session"
                value={sessionId}
                onChange={(e) => {
                  const sid = Number(e.target.value);
                  setSessionId(sid);
                  loadMasters(sid);
                }}
                className="sm:hidden px-2 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-[#0B1F3A]"
              >
                {(masters?.sessions || []).map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          )}

          {currentUser.role === 'Principal' && !printPreview.active && (
            <div className="no-print bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-1.5 flex items-center gap-2 text-xs text-amber-900">
              <Eye className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                <strong>View-Only Mode:</strong> Principal account sirf data aur reports dekh, print aur export kar sakta hai. Koi bhi data entry, edit ya update disabled hai.
              </span>
            </div>
          )}

          <main
            className={
              printPreview.active
                ? 'preview-paper-backdrop flex-1 bg-slate-700/95 p-2 sm:p-6 overflow-auto'
                : `flex-1 p-2.5 sm:p-4 lg:p-5 w-full mx-auto overflow-x-hidden ${
                    sidebarHidden || activeModule === 'cumulative' || academicsSubTab === 'cumulative'
                      ? 'max-w-none'
                      : 'max-w-[1480px]'
                  }`
            }
          >
            <div
              className={printPreview.active ? 'preview-paper-sheet p-3 sm:p-6 rounded-sm' : ''}
              style={
                printPreview.active
                  ? ({
                      width: printPreview.landscape ? '297mm' : '210mm',
                      minHeight: printPreview.landscape ? '210mm' : '297mm',
                      ...(printPreview.zoom !== 1 ? { zoom: printPreview.zoom } : {}),
                    } as React.CSSProperties)
                  : undefined
              }
            >
            {!masters ? (
              mastersError ? (
                <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
                  <p className="text-sm font-bold text-red-700">Unable to load school database</p>
                  <p className="text-xs text-slate-600">{mastersError}</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => loadMasters(sessionId)}
                      className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg"
                    >
                      Retry
                    </button>
                    <button
                      onClick={() => handleLogout()}
                      className="px-4 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                  Loading school database...
                </div>
              )
            ) : (
              <>
                {!isModuleAllowedForUser(activeModule, currentUser.role, moduleConfig) ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3 max-w-md mx-auto my-8">
                    <ShieldCheck className="w-9 h-9 text-slate-400 mx-auto" />
                    <h3 className="text-base font-bold text-[#0B1F3A]">Module Turned Off or Hidden</h3>
                    <p className="text-xs text-slate-600">
                      This module is currently turned off or restricted for your role by the Administrator.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleNavigate(getFirstAllowedModule(currentUser.role, moduleConfig))}
                      className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg"
                    >
                      Go to Available Module
                    </button>
                  </div>
                ) : (
                <>
                {activeModule === 'dashboard' && (
                  <DashboardView
                    masters={masters}
                    sessionId={sessionId}
                    currentUser={currentUser}
                    onNavigate={handleNavigate}
                  />
                )}
                {activeModule === 'principal' &&
                  (currentUser.role === 'Principal' ? (
                    <PrincipalDashboardView
                      masters={masters}
                      sessionId={sessionId}
                      currentUser={currentUser}
                      onRefreshMasters={() => loadMasters(sessionId)}
                      onOpenStudentProgress={(stuId) => {
                        setSelectedProgressStudentId(stuId);
                        handleNavigate('progress', 'progress');
                      }}
                    />
                  ) : (
                    <div className="bg-white border border-amber-200 rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto my-8">
                      <ShieldCheck className="w-10 h-10 text-[#C89B3C] mx-auto" />
                      <h3 className="text-base font-bold text-[#0B1F3A]">Separate Principal Profile Required</h3>
                      <p className="text-xs text-slate-600">
                        Principal Governance &amp; Executive Controls require signing in through the dedicated Principal Profile Login portal.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleLogout('principal')}
                        className="px-4 py-2 bg-[#0B1F3A] text-[#F4C44E] text-xs font-bold rounded-lg hover:bg-[#132D52]"
                      >
                        Switch to Principal Profile Login
                      </button>
                    </div>
                  ))}
                {activeModule === 'students' && (
                  <StudentsView
                    masters={masters}
                    sessionId={sessionId}
                    initialMode={(subTarget as any) || 'profile'}
                    onOpenReportCard={(stuId, clsId, secId) => {
                      setSelectedProgressStudentId(stuId);
                      setSelectedTargetClassId(clsId);
                      setSelectedTargetSectionId(secId);
                      handleNavigate('report_card', 'report_card');
                    }}
                    onOpenFeeReceipt={(stuId) => {
                      setSelectedFeeStudentId(stuId);
                      handleNavigate('fees', 'collect');
                    }}
                    onBack={() => handleNavigate('dashboard')}
                  />
                )}
                {activeModule === 'attendance' && <AttendanceView masters={masters} sessionId={sessionId} />}
                {['exams', 'report_card', 'cumulative', 'merit', 'result_analysis', 'progress', 'remedial'].includes(activeModule) && (
                  <AcademicsView
                    masters={masters}
                    sessionId={sessionId}
                    initialSubTab={
                      subTarget === 'blank_slip'
                        ? 'blank_slip'
                        : activeModule === 'exams'
                        ? 'marks'
                        : activeModule === 'result_analysis'
                        ? 'merit'
                        : (activeModule as 'report_card' | 'cumulative' | 'merit' | 'progress' | 'remedial')
                    }
                    initialStudentId={selectedProgressStudentId}
                    initialClassId={selectedTargetClassId}
                    initialSectionId={selectedTargetSectionId}
                    onSessionChange={(sid) => {
                      setSessionId(sid);
                      loadMasters(sid);
                    }}
                    onSubTabChange={(nextSub) => {
                      setAcademicsSubTab(nextSub);
                      if (nextSub === 'cumulative') {
                        setSidebarHidden(true);
                      }
                    }}
                  />
                )}
                {['fees', 'accounting'].includes(activeModule) && (
                  <FeesAccountingView
                    masters={masters}
                    sessionId={sessionId}
                    initialSubTab={
                      subTarget
                        ? (subTarget as any)
                        : activeModule === 'accounting'
                        ? 'daybook'
                        : 'collect'
                    }
                    initialStudentId={selectedFeeStudentId}
                    onSessionChange={(sid) => {
                      setSessionId(sid);
                      loadMasters(sid);
                    }}
                  />
                )}
                {['timetable', 'seating', 'desk_slips', 'room_board', 'admit_cards'].includes(activeModule) && (
                  <TimetableSeatingView
                    masters={masters}
                    sessionId={sessionId}
                    initialSubTab={(subTarget as any) || (activeModule as any)}
                  />
                )}
                {activeModule === 'reports' && (
                  <ReportsCenterView
                    onOpenPrintTarget={(mod, sub) => handleNavigate(mod, sub)}
                    isModuleAllowed={(mod) => isModuleAllowedForUser(mod, currentUser.role, moduleConfig)}
                  />
                )}
                {['masters', 'exam_master', 'users', 'settings'].includes(activeModule) && (
                  <MastersView
                    masters={masters}
                    sessionId={sessionId}
                    currentUser={currentUser}
                    initialTab={
                      activeModule === 'exam_master'
                        ? 'exams'
                        : activeModule === 'users'
                        ? 'users'
                        : 'profile'
                    }
                    onRefresh={() => loadMasters(sessionId)}
                  />
                )}
                {activeModule === 'backup' && (
                  <BackupRestoreView
                    sessionId={sessionId}
                    masters={masters}
                    readOnly={currentUser.role === 'Principal'}
                  />
                )}
                </>
                )}
              </>
            )}
            </div>
          </main>

          {/* Institutional Footer Strip */}
          <footer className="no-print bg-[#07162B] text-slate-200 border-t-2 border-[#E0B145] px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <Monitor className="w-4 h-4 text-[#F4C44E] shrink-0" />
              <span className="font-bold text-white whitespace-nowrap">
                SGTB Platinum School ERP
              </span>
              <span className="text-slate-300 font-mono text-[11px]">v1.0.0</span>
              <span aria-hidden="true" className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-[#F4C44E] hidden sm:inline font-medium whitespace-nowrap">
                Session {activeSessionName}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-slate-200 font-medium truncate">
              <PWAInstallButton compact />
              <span>{profile?.footerAttribution || 'Designed & Developed by Mr. Dalwinder Singh'}</span>
            </div>
          </footer>
        </div>
      </div>
      <OfflineIndicator />
    </div>
  );
}
