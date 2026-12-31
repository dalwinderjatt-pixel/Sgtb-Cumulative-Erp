export type ErpModuleKey =
  | 'dashboard'
  | 'principal'
  | 'masters'
  | 'students'
  | 'fees'
  | 'accounting'
  | 'exams'
  | 'attendance'
  | 'timetable'
  | 'seating'
  | 'admit_cards'
  | 'reports'
  | 'backup'
  | 'users'
  | 'settings';

export interface ErpModuleMeta {
  key: ErpModuleKey;
  label: string;
  description: string;
  group: string;
  coreLockedForAdmin?: boolean;
  principalOnlyModule?: boolean;
}

export const ERP_MODULES: ErpModuleMeta[] = [
  { key: 'dashboard', label: 'Dashboard', description: 'School overview KPIs, charts, alerts & quick actions', group: 'Overview' },
  { key: 'principal', label: 'Principal Governance', description: 'Dedicated Principal executive overview & approvals portal', group: 'Overview', principalOnlyModule: true },
  { key: 'masters', label: 'School Setup', description: 'Classes, sections, subjects, teachers, rooms & sessions', group: 'Administration' },
  { key: 'students', label: 'Student Management', description: 'Admissions, student profiles, TC, promotion & bulk import', group: 'Administration' },
  { key: 'fees', label: 'Fee Management', description: 'Fee structure, collection, ledger, defaulters & receipts', group: 'Finance' },
  { key: 'accounting', label: 'Accounting', description: 'Daybook, cashbook, ledger, income, expense & trial balance', group: 'Finance' },
  { key: 'exams', label: 'Examination & Results', description: 'Exam master, marks entry, report cards, cumulative & merit', group: 'Academics' },
  { key: 'attendance', label: 'Attendance', description: 'Daily class attendance marking & registers', group: 'Operations' },
  { key: 'timetable', label: 'Timetable', description: 'Class, teacher & room timetable builder', group: 'Operations' },
  { key: 'seating', label: 'Seating Plan', description: 'Exam room seating plans, desk slips & room boards', group: 'Operations' },
  { key: 'admit_cards', label: 'Admit Card', description: 'Student examination admit card generation & print', group: 'Operations' },
  { key: 'reports', label: 'Reports & Print', description: 'Centralized printable reports & PDF hub', group: 'System' },
  { key: 'backup', label: 'Backup & Restore', description: 'Database snapshots, verification & safe restore', group: 'System' },
  { key: 'users', label: 'Users & Permissions', description: 'Staff accounts, module toggles & Principal access controls', group: 'Administration', coreLockedForAdmin: true },
  { key: 'settings', label: 'Settings', description: 'School profile, logo, building photo & branding', group: 'Administration', coreLockedForAdmin: true },
];

export interface PrincipalPortalOptions {
  showFees: boolean;
  showApprovals: boolean;
  showTeachers: boolean;
  showReport: boolean;
  showWeakStudents: boolean;
}

export interface AppModuleConfig {
  disabledModules: ErpModuleKey[];
  principalVisibleModules: Record<string, boolean>;
  principalPortalOptions: PrincipalPortalOptions;
}

export const DEFAULT_PRINCIPAL_PORTAL_OPTIONS: PrincipalPortalOptions = {
  showFees: true,
  showApprovals: true,
  showTeachers: true,
  showReport: true,
  showWeakStudents: true,
};

export const EXAM_NAV_CHILD_IDS = [
  'exam_master',
  'exams',
  'report_card',
  'cumulative',
  'merit',
  'result_analysis',
  'blank_slip',
  'progress',
  'remedial',
];

export function resolveNavModuleKey(navId: string): ErpModuleKey {
  if (navId === 'examination_group' || EXAM_NAV_CHILD_IDS.includes(navId)) return 'exams';
  if (navId === 'desk_slips' || navId === 'room_board') return 'seating';
  const match = ERP_MODULES.find((m) => m.key === navId);
  return match ? match.key : 'dashboard';
}

export function createDefaultModuleConfig(): AppModuleConfig {
  const principalVisibleModules: Record<string, boolean> = {};
  for (const mod of ERP_MODULES) {
    principalVisibleModules[mod.key] = true;
  }
  return {
    disabledModules: [],
    principalVisibleModules,
    principalPortalOptions: { ...DEFAULT_PRINCIPAL_PORTAL_OPTIONS },
  };
}

export function normalizeModuleConfig(raw: any): AppModuleConfig {
  const validKeys = new Set<string>(ERP_MODULES.map((m) => m.key));
  const lockedKeys = new Set<string>(ERP_MODULES.filter((m) => m.coreLockedForAdmin).map((m) => m.key));

  const disabledInput = Array.isArray(raw?.disabledModules) ? raw.disabledModules : [];
  const disabledModules = Array.from(
    new Set<ErpModuleKey>(
      disabledInput.filter((k: any): k is ErpModuleKey => typeof k === 'string' && validKeys.has(k) && !lockedKeys.has(k))
    )
  );

  const principalVisibleModules: Record<string, boolean> = {};
  for (const mod of ERP_MODULES) {
    const incoming = raw?.principalVisibleModules?.[mod.key];
    principalVisibleModules[mod.key] = typeof incoming === 'boolean' ? incoming : true;
  }

  const rawOpts = raw?.principalPortalOptions || {};
  const principalPortalOptions: PrincipalPortalOptions = {
    showFees: typeof rawOpts.showFees === 'boolean' ? rawOpts.showFees : true,
    showApprovals: typeof rawOpts.showApprovals === 'boolean' ? rawOpts.showApprovals : true,
    showTeachers: typeof rawOpts.showTeachers === 'boolean' ? rawOpts.showTeachers : true,
    showReport: typeof rawOpts.showReport === 'boolean' ? rawOpts.showReport : true,
    showWeakStudents: typeof rawOpts.showWeakStudents === 'boolean' ? rawOpts.showWeakStudents : true,
  };

  return { disabledModules, principalVisibleModules, principalPortalOptions };
}

export function isModuleAllowedForUser(
  moduleOrNavId: string,
  role: string | undefined,
  config: AppModuleConfig | undefined | null
): boolean {
  const key = resolveNavModuleKey(moduleOrNavId);
  const cfg = config || createDefaultModuleConfig();

  // Admin can never be locked out of Users/Permissions or Settings
  if (role === 'Admin' && (key === 'users' || key === 'settings')) {
    return true;
  }

  // Globally turned-off modules are hidden/blocked for everyone (including Principal & Admin)
  if (cfg.disabledModules.includes(key)) {
    return false;
  }

  // Principal Governance portal itself is only for Principal role
  if (key === 'principal' && role !== 'Principal') {
    return false;
  }

  // Admin-controlled Principal visibility
  if (role === 'Principal' && cfg.principalVisibleModules[key] === false) {
    return false;
  }

  return true;
}

export function getFirstAllowedModule(role: string | undefined, config: AppModuleConfig | undefined | null): string {
  const order: ErpModuleKey[] =
    role === 'Principal'
      ? ['principal', 'dashboard', 'students', 'exams', 'attendance', 'fees', 'accounting', 'timetable', 'seating', 'admit_cards', 'reports', 'masters', 'backup', 'settings', 'users']
      : ['dashboard', 'students', 'exams', 'fees', 'accounting', 'attendance', 'timetable', 'seating', 'admit_cards', 'reports', 'masters', 'backup', 'users', 'settings'];

  for (const mod of order) {
    if (isModuleAllowedForUser(mod, role, config)) return mod;
  }
  return role === 'Admin' ? 'users' : 'dashboard';
}
