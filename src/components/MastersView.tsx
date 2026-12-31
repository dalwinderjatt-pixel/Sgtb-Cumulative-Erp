import React, { useEffect, useState } from 'react';
import { Copy, Download, Edit2, Eye, EyeOff, Plus, Power, RotateCcw, Save, Shield, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import {
  filterExamsForClass,
  getExamScopeLabel,
  isPreboardExam,
  resolveExamApplicableScope,
} from '../../shared/config/exams';
import {
  AppModuleConfig,
  createDefaultModuleConfig,
  ERP_MODULES,
  ErpModuleKey,
  normalizeModuleConfig,
  PrincipalPortalOptions,
} from '../../shared/config/modules';
import { AuthUser } from '../../shared/types/erp';
import { erpRpc } from '../services/apiClient';
import { optimizeImageDataUrl } from '../utils/imageOptimize';

interface MastersViewProps {
  masters: any;
  sessionId: number;
  currentUser?: AuthUser | null;
  navTick?: number;
  initialTab?:
    | 'profile'
    | 'sessions'
    | 'classes'
    | 'subjects'
    | 'exams'
    | 'grading'
    | 'fees'
    | 'teachers'
    | 'rooms'
    | 'meta'
    | 'users';
  onRefresh: () => void;
}

export const MastersView: React.FC<MastersViewProps> = ({ masters, sessionId, currentUser, navTick = 0, initialTab = 'profile', onRefresh }) => {
  const [tab, setTab] = useState<
    | 'profile'
    | 'sessions'
    | 'classes'
    | 'subjects'
    | 'exams'
    | 'grading'
    | 'fees'
    | 'teachers'
    | 'rooms'
    | 'meta'
    | 'users'
  >(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, navTick]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // School Profile state
  const [profile, setProfile] = useState(masters?.profile || {});
  useEffect(() => {
    if (masters?.profile) setProfile(masters.profile);
  }, [masters]);

  // Users & Permissions
  const [usersData, setUsersData] = useState<{
    users: any[];
    rolePermissions: any[];
    moduleConfig?: AppModuleConfig;
    hasActiveAdmin?: boolean;
  }>({ users: [], rolePermissions: [] });
  const [newUser, setNewUser] = useState({ username: '', fullName: '', role: 'Teacher', password: '' });
  const [moduleConfigDraft, setModuleConfigDraft] = useState<AppModuleConfig>(() =>
    normalizeModuleConfig(masters?.moduleConfig)
  );
  const [savingModuleCfg, setSavingModuleCfg] = useState(false);

  useEffect(() => {
    if (masters?.moduleConfig) {
      setModuleConfigDraft(normalizeModuleConfig(masters.moduleConfig));
    }
  }, [masters?.moduleConfig]);

  useEffect(() => {
    if (tab === 'users') {
      erpRpc('users:list')
        .then((res) => {
          setUsersData(res);
          if (res?.moduleConfig) {
            setModuleConfigDraft(normalizeModuleConfig(res.moduleConfig));
          }
        })
        .catch(() => {});
    }
  }, [tab]);

  const canEditModuleControls = currentUser?.role === 'Admin';
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetPasscode, setResetPasscode] = useState('');

  const persistModuleConfig = async (nextCfg: AppModuleConfig, customMessage?: string) => {
    if (!canEditModuleControls) return;
    setSavingModuleCfg(true);
    setMsg('');
    setErr('');
    try {
      const saved = await erpRpc('users:saveModuleConfig', nextCfg);
      setModuleConfigDraft(normalizeModuleConfig(saved));
      setMsg(customMessage || 'Settings saved permanently.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message || 'Unable to save module settings.');
    } finally {
      setSavingModuleCfg(false);
    }
  };

  const toggleGlobalModule = (key: ErpModuleKey) => {
    const isOff = moduleConfigDraft.disabledModules.includes(key);
    const nextDisabled = isOff
      ? moduleConfigDraft.disabledModules.filter((k) => k !== key)
      : [...moduleConfigDraft.disabledModules, key];
    const next = { ...moduleConfigDraft, disabledModules: nextDisabled };
    setModuleConfigDraft(next);
    void persistModuleConfig(next, `Module "${key}" ${isOff ? 'enabled' : 'disabled'} and saved permanently.`);
  };

  const togglePrincipalModule = (key: ErpModuleKey) => {
    const nextVal = moduleConfigDraft.principalVisibleModules[key] === false ? true : false;
    const next = {
      ...moduleConfigDraft,
      principalVisibleModules: {
        ...moduleConfigDraft.principalVisibleModules,
        [key]: nextVal,
      },
    };
    setModuleConfigDraft(next);
    void persistModuleConfig(next, `Principal visibility updated and saved permanently.`);
  };

  const togglePrincipalOption = (optKey: keyof PrincipalPortalOptions) => {
    const next = {
      ...moduleConfigDraft,
      principalPortalOptions: {
        ...moduleConfigDraft.principalPortalOptions,
        [optKey]: !moduleConfigDraft.principalPortalOptions[optKey],
      },
    };
    setModuleConfigDraft(next);
    void persistModuleConfig(next, 'Principal Governance section setting saved permanently.');
  };

  const handleSaveModuleConfig = async () => {
    await persistModuleConfig(moduleConfigDraft, 'Module availability and Principal visibility settings saved permanently.');
  };

  // Quick Add Forms State
  const [newSession, setNewSession] = useState({ name: '', startDate: '2027-04-01', endDate: '2028-03-31', isCurrent: 0 });
  const [newClass, setNewClass] = useState({ name: '', code: '', stream: 'General', sortOrder: 21 });
  const [newSection, setNewSection] = useState({ classId: masters?.classes?.[0]?.id || 1, name: '', roomId: '', classTeacherId: '' });
  const [classStatusFilter, setClassStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sectionStatusFilter, setSectionStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<number | null>(null);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<number | null>(null);
  const [newSubject, setNewSubject] = useState({ code: '', name: '', subjectType: 'Core', defaultMaxMarks: 100, defaultPassingMarks: 33 });
  const [newAlloc, setNewAlloc] = useState({
    classId: masters?.classes?.[8]?.id || masters?.classes?.[0]?.id || 1,
    subjectId: masters?.subjects?.[0]?.id || 1,
    teacherId: masters?.teachers?.[0]?.id || 1,
    maxMarks: 100,
    passingMarks: 33,
    periodsPerWeek: 5,
    labType: 'none',
    isOptional: 0,
  });
  const [newExam, setNewExam] = useState({ name: '', code: '', examDate: '2026-12-20', maxMarks: 80, passingMarks: 27, weightage: 0, sortOrder: 7, applicableClasses: 'ALL' });
  const [editingClass, setEditingClass] = useState<any | null>(null);
  const [editingSection, setEditingSection] = useState<any | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<any | null>(null);
  const [confirmDeleteTeacherId, setConfirmDeleteTeacherId] = useState<number | null>(null);
  const [editingExam, setEditingExam] = useState<any | null>(null);
  const [editingAlloc, setEditingAlloc] = useState<any | null>(null);

  // Class-wise & Subject-wise Exam Marking Scheme Matrix
  const [schemeClassId, setSchemeClassId] = useState<number>(masters?.classes?.[12]?.id || masters?.classes?.[0]?.id || 1);
  const [copyFromClassId, setCopyFromClassId] = useState<number>(masters?.classes?.[0]?.id || 1);
  const [schemeMatrix, setSchemeMatrix] = useState<
    Record<
      string,
      {
        maxMarks: number;
        passingMarks: number;
        theoryMaxMarks?: number;
        practicalMaxMarks?: number;
        isApplicable: boolean;
        isCustom: boolean;
      }
    >
  >({});
  const [allocTotalsDraft, setAllocTotalsDraft] = useState<Record<number, { maxMarks: number; passingMarks: number }>>({});

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length > 0) {
      if (!activeCls.some((c: any) => c.id === schemeClassId)) {
        setSchemeClassId(activeCls[0].id);
      }
      if (!activeCls.some((c: any) => c.id === copyFromClassId)) {
        setCopyFromClassId(activeCls[0].id);
      }
      if (!activeCls.some((c: any) => c.id === newSection.classId)) {
        setNewSection((prev) => ({ ...prev, classId: activeCls[0].id }));
      }
      if (!activeCls.some((c: any) => c.id === newAlloc.classId)) {
        setNewAlloc((prev) => ({ ...prev, classId: activeCls[0].id }));
      }
    }
  }, [masters]);

  useEffect(() => {
    const classAllocs = (masters?.allocations || []).filter((a: any) => a.classId === schemeClassId && a.isActive);
    const schemeClassObj = (masters?.classes || []).find((c: any) => c.id === schemeClassId);
    const activeExams = filterExamsForClass((masters?.exams || []).filter((e: any) => e.isActive), schemeClassObj);
    const cfgList = masters?.examSubjectConfigs || [];

    const nextMatrix: Record<
      string,
      {
        maxMarks: number;
        passingMarks: number;
        theoryMaxMarks?: number;
        practicalMaxMarks?: number;
        isApplicable: boolean;
        isCustom: boolean;
      }
    > = {};
    const nextTotals: Record<number, { maxMarks: number; passingMarks: number }> = {};

    for (const alloc of classAllocs) {
      nextTotals[alloc.id] = {
        maxMarks: Number(alloc.maxMarks ?? 100),
        passingMarks: Number(alloc.passingMarks ?? 33),
      };
      for (const ex of activeExams) {
        const isPb = isPreboardExam(ex);
        const custom = cfgList.find(
          (c: any) => c.classId === schemeClassId && c.subjectId === alloc.subjectId && c.examId === ex.id
        );
        if (custom) {
          const cMax = Number(custom.maxMarks);
          const defTh = cMax === 100 ? 80 : Math.round(cMax * 0.8);
          const thMax =
            custom.theoryMaxMarks !== null && custom.theoryMaxMarks !== undefined
              ? Number(custom.theoryMaxMarks)
              : defTh;
          const prMax =
            custom.practicalMaxMarks !== null && custom.practicalMaxMarks !== undefined
              ? Number(custom.practicalMaxMarks)
              : Math.max(0, cMax - thMax);
          nextMatrix[`${alloc.subjectId}-${ex.id}`] = {
            maxMarks: cMax,
            passingMarks: Number(custom.passingMarks),
            ...(isPb ? { theoryMaxMarks: thMax, practicalMaxMarks: prMax } : {}),
            isApplicable: Boolean(custom.isApplicable),
            isCustom: true,
          };
        } else {
          const baseExMax = Number((ex as any).maxMarks ?? 100);
          const defMax =
            baseExMax < 100
              ? alloc.maxMarks === 50
                ? Math.round(baseExMax / 2)
                : baseExMax
              : Number(alloc.maxMarks ?? baseExMax);
          const defPass =
            alloc.maxMarks !== 50 && defMax === baseExMax && (ex as any).passingMarks !== undefined
              ? Number((ex as any).passingMarks)
              : Math.max(1, Math.round(defMax * 0.33));
          const defTh = defMax === 100 ? 80 : Math.round(defMax * 0.8);
          const defPr = Math.max(0, defMax - defTh);
          nextMatrix[`${alloc.subjectId}-${ex.id}`] = {
            maxMarks: defMax,
            passingMarks: defPass,
            ...(isPb ? { theoryMaxMarks: defTh, practicalMaxMarks: defPr } : {}),
            isApplicable: true,
            isCustom: false,
          };
        }
      }
    }
    setSchemeMatrix(nextMatrix);
    setAllocTotalsDraft(nextTotals);
  }, [masters, schemeClassId]);

  const [newGrade, setNewGrade] = useState({ grade: '', minPercentage: 0, maxPercentage: 0, gradePoint: 0, remarks: '' });
  const [newFeeHead, setNewFeeHead] = useState({ name: '', code: '', frequency: 'Monthly' });
  const [newAccount, setNewAccount] = useState({ code: '', name: '', accountType: 'Expense', openingBalance: 0, isCashOrBank: 0 });
  const computeNextTeacherCode = (teachersList: any[]): string => {
    let maxNum = 0;
    const existingLower = new Set<string>();
    for (const t of teachersList || []) {
      const code = String(t?.employeeCode || '').trim();
      if (!code) continue;
      existingLower.add(code.toLowerCase());
      const m = code.match(/^TCH[-_ ]?(\d+)$/i) || code.match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    let nextNum = Math.max(1, maxNum + 1);
    while (true) {
      const candidate = `TCH-${String(nextNum).padStart(3, '0')}`;
      if (!existingLower.has(candidate.toLowerCase())) return candidate;
      nextNum += 1;
    }
  };
  const nextTeacherEmpCode = masters?.nextTeacherCode || computeNextTeacherCode(masters?.teachers || []);
  const [newTeacher, setNewTeacher] = useState({ employeeCode: nextTeacherEmpCode, name: '', qualification: '', phone: '', email: '', primarySubject: '', maxPeriodsPerDay: 5 });
  const [empCodeManual, setEmpCodeManual] = useState(false);

  useEffect(() => {
    if (!empCodeManual && nextTeacherEmpCode) {
      setNewTeacher((prev) => (prev.employeeCode === nextTeacherEmpCode ? prev : { ...prev, employeeCode: nextTeacherEmpCode }));
    }
  }, [nextTeacherEmpCode, empCodeManual]);
  const [newRoom, setNewRoom] = useState({ roomNumber: '', roomName: '', roomType: 'Exam Hall', rows: 8, cols: 3, seatsPerDesk: 2 });
  const [newMeta, setNewMeta] = useState({ masterType: 'house', name: '', code: '' });

  const runAction = async (action: string, payload: any, successText: string): Promise<boolean> => {
    setMsg('');
    setErr('');
    try {
      await erpRpc(action, payload);
      setMsg(successText);
      onRefresh();
      return true;
    } catch (e: any) {
      setErr(e.message || 'Operation failed.');
      return false;
    }
  };

  const handleSaveClassMarkingScheme = async () => {
    setMsg('');
    setErr('');
    try {
      const classAllocs = (masters?.allocations || []).filter((a: any) => a.classId === schemeClassId && a.isActive);
      const schemeClassObj = (masters?.classes || []).find((c: any) => c.id === schemeClassId);
      const activeExams: any[] = filterExamsForClass((masters?.exams || []).filter((e: any) => e.isActive), schemeClassObj);

      // 1. Update consolidated total max/pass marks on any changed class_subject_allocations
      for (const alloc of classAllocs) {
        const draftTotal = allocTotalsDraft[alloc.id];
        if (
          draftTotal &&
          (Number(draftTotal.maxMarks) !== Number(alloc.maxMarks) || Number(draftTotal.passingMarks) !== Number(alloc.passingMarks))
        ) {
          if (Number(draftTotal.maxMarks) <= 0 || Number(draftTotal.passingMarks) < 0 || Number(draftTotal.passingMarks) > Number(draftTotal.maxMarks)) {
            throw new Error(`Invalid total marks for ${alloc.subjectName}.`);
          }
          await erpRpc('masters:saveAllocation', {
            ...alloc,
            maxMarks: Number(draftTotal.maxMarks),
            passingMarks: Number(draftTotal.passingMarks),
          });
        }
      }

      // 2. Save all per-exam subject overrides for this class
      const entries: Array<{
        subjectId: number;
        examId: number;
        maxMarks: number;
        passingMarks: number;
        theoryMaxMarks?: number | null;
        practicalMaxMarks?: number | null;
        isApplicable: boolean;
      }> = [];
      for (const alloc of classAllocs) {
        for (const ex of activeExams) {
          const cell = schemeMatrix[`${alloc.subjectId}-${ex.id}`];
          if (!cell) continue;
          const isPb = isPreboardExam(ex);
          entries.push({
            subjectId: alloc.subjectId,
            examId: ex.id,
            maxMarks: Number(cell.maxMarks),
            passingMarks: Number(cell.passingMarks),
            ...(isPb
              ? {
                  theoryMaxMarks: Number(cell.theoryMaxMarks ?? (cell.maxMarks === 100 ? 80 : Math.round(cell.maxMarks * 0.8))),
                  practicalMaxMarks: Number(
                    cell.practicalMaxMarks ??
                      Math.max(
                        0,
                        cell.maxMarks - (cell.theoryMaxMarks ?? (cell.maxMarks === 100 ? 80 : Math.round(cell.maxMarks * 0.8)))
                      )
                  ),
                }
              : {}),
            isApplicable: cell.isApplicable,
          });
        }
      }

      await erpRpc('exams:saveSubjectConfigBatch', {
        sessionId,
        classId: schemeClassId,
        entries,
      });

      setMsg('Marking scheme saved — all linked marks, grades, report cards, cumulative sheets & analytics updated automatically.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleImageUpload = (field: 'logoData' | 'buildingImageData' | 'principalPhotoData', file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErr('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      const optimized = await optimizeImageDataUrl(rawDataUrl, field);
      setProfile((p: any) => ({ ...p, [field]: optimized }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 p-2 rounded-xl">
        {[
          { id: 'profile', label: 'School Profile & Print' },
          { id: 'sessions', label: 'Academic Sessions' },
          { id: 'classes', label: 'Classes & Sections' },
          { id: 'subjects', label: 'Subjects & Allocations' },
          { id: 'exams', label: 'Exam Types & Weightages' },
          { id: 'grading', label: 'Grading Rules' },
          { id: 'fees', label: 'Fee, Income & Expense Heads' },
          { id: 'teachers', label: 'Teacher Master' },
          { id: 'rooms', label: 'Room Master' },
          { id: 'meta', label: 'Houses, Categories & Modes' },
          { id: 'users', label: 'Users & Roles' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id as any);
              setMsg('');
              setErr('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
              tab === t.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{err}</div>}

      {/* 1. School Profile & Print Settings */}
      {tab === 'profile' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="text-base font-bold text-[#0B1F3A]">School Profile, Print & Footer Attribution Settings</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">School Name</label>
              <input value={profile.schoolName || ''} onChange={(e) => setProfile({ ...profile, schoolName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Short Name</label>
              <input value={profile.shortName || ''} onChange={(e) => setProfile({ ...profile, shortName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Principal Name</label>
              <input value={profile.principalName || ''} onChange={(e) => setProfile({ ...profile, principalName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Full Address</label>
              <input value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Phone</label>
              <input value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email</label>
              <input value={profile.email || ''} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Affiliation Number</label>
              <input value={profile.affiliationNo || ''} onChange={(e) => setProfile({ ...profile, affiliationNo: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">UDISE Code</label>
              <input value={profile.udiseCode || ''} onChange={(e) => setProfile({ ...profile, udiseCode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Print Header Note</label>
              <input value={profile.printHeaderNote || ''} onChange={(e) => setProfile({ ...profile, printHeaderNote: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Show Building Illustration on Report Card</label>
              <select
                value={profile.showSchoolBuildingOnReportCard ? 1 : 0}
                onChange={(e) => setProfile({ ...profile, showSchoolBuildingOnReportCard: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value={1}>Yes (Show)</option>
                <option value={0}>No (Hide)</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Footer Attribution Settings</label>
              <input value={profile.footerAttribution || ''} onChange={(e) => setProfile({ ...profile, footerAttribution: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Upload Custom School Logo (PNG/JPG)</label>
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Logo Image</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('logoData', e.target.files?.[0])} />
              </label>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Upload School Building Image</label>
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Building Photo</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('buildingImageData', e.target.files?.[0])} />
              </label>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Upload Principal Photo (PNG/JPG)</label>
              <div className="flex items-center gap-2.5">
                {profile.principalPhotoData && String(profile.principalPhotoData).startsWith('data:image/') && (
                  <img
                    src={profile.principalPhotoData}
                    alt="Principal preview"
                    className="w-10 h-10 rounded-full object-cover border border-[#C89B3C] shrink-0"
                  />
                )}
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{profile.principalPhotoData ? 'Change Photo' : 'Choose Principal Photo'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('principalPhotoData', e.target.files?.[0])} />
                </label>
                {profile.principalPhotoData && (
                  <button
                    type="button"
                    onClick={() => setProfile({ ...profile, principalPhotoData: '' })}
                    className="px-2.5 py-2 text-[11px] font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              onClick={() => runAction('masters:saveProfile', profile, 'School profile & print settings saved permanently.')}
              className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save School Profile</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                setMsg('');
                setErr('');
                try {
                  const bundle = await erpRpc('settings:exportBundle');
                  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `SGTB_ERP_Settings_${new Date().toISOString().slice(0, 10)}.json`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                  setMsg('All settings (Profile, Module Controls, Report Card preferences, Active/Inactive Classes & Sections) exported cleanly.');
                } catch (e: any) {
                  setErr(e?.message || 'Failed to export settings.');
                }
              }}
              className="px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export All Settings (.json)</span>
            </button>
            <label className="px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Restore Settings (.json)</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setMsg('');
                  setErr('');
                  try {
                    const text = await file.text();
                    const parsed = JSON.parse(text);
                    await erpRpc('settings:importBundle', parsed);
                    setMsg('Settings restored and saved permanently.');
                    onRefresh();
                  } catch (ex: any) {
                    setErr(ex?.message || 'Invalid settings JSON file.');
                  }
                }}
              />
            </label>
          </div>
          <p className="text-[11px] text-slate-500">
            All changes to School Profile, Module Controls, Report Card options, and Classes/Sections Active status are automatically saved inside the permanent ERP database.
          </p>
        </div>
      )}

      {/* 2. Academic Sessions */}
      {tab === 'sessions' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="text-base font-bold text-[#0B1F3A]">Academic Sessions</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end">
            <div>
              <label className="block font-semibold mb-1">Session Name</label>
              <input placeholder="2028–2029" value={newSession.name} onChange={(e) => setNewSession({ ...newSession, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Start Date</label>
              <input type="date" value={newSession.startDate} onChange={(e) => setNewSession({ ...newSession, startDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">End Date</label>
              <input type="date" value={newSession.endDate} onChange={(e) => setNewSession({ ...newSession, endDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Set Current</label>
              <select value={newSession.isCurrent} onChange={(e) => setNewSession({ ...newSession, isCurrent: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                <option value={0}>No</option>
                <option value={1}>Yes</option>
              </select>
            </div>
            <button onClick={() => runAction('masters:saveSession', newSession, 'Academic session saved.')} className="px-4 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Session</span>
            </button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-t border-slate-200">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="py-2 px-3 text-left">Session</th>
                <th className="py-2 px-3 text-left">Start</th>
                <th className="py-2 px-3 text-left">End</th>
                <th className="py-2 px-3 text-left">Status</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(masters?.sessions || []).map((s: any) => (
                <tr key={s.id}>
                  <td className="py-2 px-3 font-semibold">{s.name}</td>
                  <td className="py-2 px-3 font-mono tabular-nums">{s.startDate}</td>
                  <td className="py-2 px-3 font-mono tabular-nums">{s.endDate}</td>
                  <td className="py-2 px-3">{s.isCurrent ? 'Current Active' : s.isActive ? 'Active' : 'Inactive'}</td>
                  <td className="py-2 px-3 text-right">
                    {!s.isCurrent && (
                      <button
                        onClick={() => runAction('masters:saveSession', { ...s, isCurrent: 1 }, `${s.name} set as current session.`)}
                        className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                      >
                        Set Current
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* 3. Classes & Sections */}
      {tab === 'classes' && (() => {
        const allClsList = masters?.allClasses || masters?.classes || [];
        const allSecList = masters?.allSections || masters?.sections || [];
        const activeClsCount = allClsList.filter((c: any) => Number(c.isActive) !== 0).length;
        const inactiveClsCount = allClsList.length - activeClsCount;
        const activeSecCount = allSecList.filter((s: any) => Number(s.isActive) !== 0 && Number(s.classIsActive ?? 1) !== 0).length;
        const inactiveSecCount = allSecList.length - activeSecCount;

        const filteredClasses = allClsList.filter((c: any) => {
          const active = Number(c.isActive) !== 0;
          if (classStatusFilter === 'active') return active;
          if (classStatusFilter === 'inactive') return !active;
          return true;
        });

        const filteredSections = allSecList.filter((s: any) => {
          const secSelfActive = Number(s.isActive) !== 0;
          const clsActive = Number(s.classIsActive ?? 1) !== 0;
          const effectiveActive = secSelfActive && clsActive;
          if (sectionStatusFilter === 'active') return effectiveActive;
          if (sectionStatusFilter === 'inactive') return !effectiveActive;
          return true;
        });

        return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">Classes (Nursery to XII)</h3>
                <p className="text-[11px] text-slate-500">
                  Active: <strong className="text-emerald-700">{activeClsCount}</strong> · Inactive (Hidden everywhere): <strong className="text-rose-700">{inactiveClsCount}</strong>
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px] font-semibold">
                {(['all', 'active', 'inactive'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setClassStatusFilter(f)}
                    className={`px-2.5 py-1 rounded-md capitalize ${
                      classStatusFilter === f ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-200/60'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <input placeholder="Class Name (e.g. XIII)" value={newClass.name} onChange={(e) => setNewClass({ ...newClass, name: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Code (e.g. XIII)" value={newClass.code} onChange={(e) => setNewClass({ ...newClass, code: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input list="class-stream-options" placeholder="Stream" value={newClass.stream} onChange={(e) => setNewClass({ ...newClass, stream: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input type="number" min={1} placeholder="Order" value={newClass.sortOrder} onChange={(e) => setNewClass({ ...newClass, sortOrder: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono" />
              <button
                type="button"
                onClick={async () => {
                  const nameTrim = newClass.name.trim();
                  const codeTrim = newClass.code.trim();
                  if (!nameTrim || !codeTrim) {
                    setErr('Class Name and Code are required.');
                    return;
                  }
                  const ok = await runAction(
                    'masters:saveClass',
                    { ...newClass, name: nameTrim, code: codeTrim },
                    `Class "${nameTrim}" added (with default Section A).`
                  );
                  if (ok) {
                    setNewClass({ name: '', code: '', stream: 'General', sortOrder: Number(newClass.sortOrder || 21) + 1 });
                  }
                }}
                className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-[#132E54] inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Class
              </button>
            </div>
            <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10">
                  <tr>
                    <th className="py-2 px-2 text-left">Name</th>
                    <th className="py-2 px-2 text-left">Code</th>
                    <th className="py-2 px-2 text-left">Stream</th>
                    <th className="py-2 px-2 text-center">Status</th>
                    <th className="py-2 px-2 text-center w-14">Order</th>
                    <th className="py-2 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClasses.map((c: any) => {
                    const isEd = editingClass?.id === c.id;
                    const isActive = Number(c.isActive) !== 0;
                    const isConfirmDel = confirmDeleteClassId === c.id;
                    const saveEditedClass = async () => {
                      const nameTrim = String(editingClass.name || '').trim();
                      const codeTrim = String(editingClass.code || '').trim();
                      if (!nameTrim || !codeTrim) {
                        setErr('Class Name and Code are required.');
                        return;
                      }
                      const ok = await runAction(
                        'masters:saveClass',
                        { ...editingClass, name: nameTrim, code: codeTrim },
                        `Class "${nameTrim}" saved permanently.`
                      );
                      if (ok) {
                        setEditingClass(null);
                      }
                    };
                    return (
                      <tr key={c.id} className={isEd ? 'bg-amber-50/60' : !isActive ? 'bg-slate-50/80 opacity-75' : ''}>
                        <td className="py-2 px-2 font-semibold">
                          {isEd ? (
                            <input
                              value={editingClass.name}
                              onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedClass();
                                if (e.key === 'Escape') setEditingClass(null);
                              }}
                              className="w-full min-w-[100px] px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                          ) : (
                            <span className={!isActive ? 'line-through text-slate-500' : 'text-slate-900'}>{c.name}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono">
                          {isEd ? (
                            <input
                              value={editingClass.code}
                              onChange={(e) => setEditingClass({ ...editingClass, code: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedClass();
                                if (e.key === 'Escape') setEditingClass(null);
                              }}
                              className="w-24 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                            />
                          ) : (
                            c.code
                          )}
                        </td>
                        <td className="py-2 px-2 text-slate-600">
                          {isEd ? (
                            <input
                              list="class-stream-options"
                              value={editingClass.stream}
                              onChange={(e) => setEditingClass({ ...editingClass, stream: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedClass();
                                if (e.key === 'Escape') setEditingClass(null);
                              }}
                              className="w-full min-w-[110px] px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                          ) : (
                            c.stream
                          )}
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          {isEd ? (
                            <select
                              value={Number(editingClass.isActive) !== 0 ? 1 : 0}
                              onChange={(e) => setEditingClass({ ...editingClass, isActive: Number(e.target.value) })}
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px] font-semibold"
                            >
                              <option value={1}>Active</option>
                              <option value={0}>Inactive</option>
                            </select>
                          ) : (
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {isActive ? 'Active' : 'Inactive'}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-mono">
                          {isEd ? (
                            <input
                              type="number"
                              min={1}
                              value={editingClass.sortOrder}
                              onChange={(e) => setEditingClass({ ...editingClass, sortOrder: Number(e.target.value) })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedClass();
                                if (e.key === 'Escape') setEditingClass(null);
                              }}
                              className="w-12 px-1 py-1 border border-slate-300 rounded bg-white text-center font-mono"
                            />
                          ) : (
                            c.sortOrder
                          )}
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap space-x-2">
                          {isEd ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void saveEditedClass()}
                                className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                              >
                                <Save className="w-3 h-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingClass(null)}
                                className="text-xs font-semibold text-slate-500 hover:underline inline-flex items-center gap-0.5"
                              >
                                <X className="w-3 h-3" /> Cancel
                              </button>
                            </>
                          ) : isConfirmDel ? (
                            <span className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded px-2 py-0.5">
                              <span className="text-[11px] font-semibold text-rose-800">Delete?</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await runAction('masters:deleteClass', { id: c.id }, `Class "${c.name}" deleted.`);
                                  if (ok) setConfirmDeleteClassId(null);
                                  else setConfirmDeleteClassId(null);
                                }}
                                className="text-[11px] font-bold text-rose-700 hover:underline"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClassId(null)}
                                className="text-[11px] font-semibold text-slate-600 hover:underline"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteClassId(null);
                                  setEditingClass({ ...c });
                                }}
                                className="text-xs font-semibold text-[#0B4EA2] hover:underline inline-flex items-center gap-0.5"
                              >
                                <Edit2 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteClassId(null);
                                  void runAction(
                                    'masters:saveClass',
                                    { ...c, isActive: isActive ? 0 : 1 },
                                    `Class "${c.name}" ${isActive ? 'deactivated (hidden from all lists)' : 'activated'} and saved.`
                                  );
                                }}
                                className={`text-xs font-bold hover:underline ${
                                  isActive ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {isActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClassId(c.id)}
                                className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                                title="Delete unused class"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredClasses.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No {classStatusFilter} classes found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <datalist id="class-stream-options">
                <option value="General" />
                <option value="Pre-Primary" />
                <option value="Primary" />
                <option value="Middle" />
                <option value="Secondary" />
                <option value="Science" />
                <option value="Science (Maths / Bio)" />
                <option value="Science Mathematics" />
                <option value="Science Biology" />
                <option value="Commerce" />
                <option value="Humanities" />
              </datalist>
            </div>
            <p className="text-[11px] text-slate-500 bg-[#F8FBFF] border border-[#C6D5E8] rounded-lg px-3 py-2">
              <strong>Note:</strong> Inactive classes &amp; sections are hidden from all dropdowns, lists, attendance, fees, report cards, and analytics, while historical records remain safely preserved.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">Sections &amp; Class Teachers</h3>
                <p className="text-[11px] text-slate-500">
                  Active: <strong className="text-emerald-700">{activeSecCount}</strong> · Inactive/Hidden: <strong className="text-rose-700">{inactiveSecCount}</strong>
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px] font-semibold">
                {(['all', 'active', 'inactive'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSectionStatusFilter(f)}
                    className={`px-2.5 py-1 rounded-md capitalize ${
                      sectionStatusFilter === f ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-200/60'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <select value={newSection.classId} onChange={(e) => setNewSection({ ...newSection, classId: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                {(masters?.classes?.length ? masters.classes : allClsList).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input
                placeholder="Section (e.g. A, B, C)"
                value={newSection.name}
                onChange={(e) => setNewSection({ ...newSection, name: e.target.value })}
                className="px-2.5 py-2 border border-slate-300 rounded-lg uppercase"
              />
              <select value={newSection.classTeacherId} onChange={(e) => setNewSection({ ...newSection, classTeacherId: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                <option value="">Class Teacher (Optional)</option>
                {(masters?.teachers || []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button
                type="button"
                onClick={async () => {
                  const secName = newSection.name.trim().toUpperCase();
                  if (!newSection.classId || !secName) {
                    setErr('Please choose a Class and enter a Section name.');
                    return;
                  }
                  const ok = await runAction(
                    'masters:saveSection',
                    {
                      classId: newSection.classId,
                      name: secName,
                      classTeacherId: newSection.classTeacherId ? Number(newSection.classTeacherId) : null,
                    },
                    `Section "${secName}" added.`
                  );
                  if (ok) {
                    setNewSection((prev) => ({ ...prev, name: '', classTeacherId: '' }));
                  }
                }}
                className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-[#132E54] inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Section
              </button>
            </div>
            <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10">
                  <tr>
                    <th className="py-2 px-2 text-left">Class</th>
                    <th className="py-2 px-2 text-left">Sec</th>
                    <th className="py-2 px-2 text-left">Class Teacher</th>
                    <th className="py-2 px-2 text-center">Status</th>
                    <th className="py-2 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSections.map((s: any) => {
                    const isEd = editingSection?.id === s.id;
                    const secSelfActive = Number(s.isActive) !== 0;
                    const clsActive = Number(s.classIsActive ?? 1) !== 0;
                    const effectiveActive = secSelfActive && clsActive;
                    const isConfirmDel = confirmDeleteSectionId === s.id;
                    const saveEditedSection = async () => {
                      const secName = String(editingSection.name || '').trim().toUpperCase();
                      if (!editingSection.classId || !secName) {
                        setErr('Class and Section name are required.');
                        return;
                      }
                      const ok = await runAction(
                        'masters:saveSection',
                        { ...editingSection, name: secName },
                        `Section "${secName}" saved permanently.`
                      );
                      if (ok) {
                        setEditingSection(null);
                      }
                    };
                    return (
                      <tr key={s.id} className={isEd ? 'bg-amber-50/60' : !effectiveActive ? 'bg-slate-50/80 opacity-75' : ''}>
                        <td className="py-2 px-2 font-medium">
                          {isEd ? (
                            <select
                              value={editingSection.classId}
                              onChange={(e) => setEditingSection({ ...editingSection, classId: Number(e.target.value) })}
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                            >
                              {allClsList.map((c: any) => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                              ))}
                            </select>
                          ) : (
                            <span className={!clsActive ? 'line-through text-slate-500' : ''}>{s.className}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-semibold">
                          {isEd ? (
                            <input
                              value={editingSection.name}
                              onChange={(e) => setEditingSection({ ...editingSection, name: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedSection();
                                if (e.key === 'Escape') setEditingSection(null);
                              }}
                              className="w-16 px-2 py-1 border border-slate-300 rounded bg-white uppercase"
                            />
                          ) : (
                            <span className={!effectiveActive ? 'line-through text-slate-500' : ''}>{s.name}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-slate-600">
                          {isEd ? (
                            <select
                              value={editingSection.classTeacherId ?? ''}
                              onChange={(e) =>
                                setEditingSection({
                                  ...editingSection,
                                  classTeacherId: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                            >
                              <option value="">Unassigned</option>
                              {(masters?.teachers || []).map((t: any) => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                          ) : (
                            s.classTeacherName || '—'
                          )}
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          {isEd ? (
                            <select
                              value={Number(editingSection.isActive) !== 0 ? 1 : 0}
                              onChange={(e) => setEditingSection({ ...editingSection, isActive: Number(e.target.value) })}
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px] font-semibold"
                            >
                              <option value={1}>Active</option>
                              <option value={0}>Inactive</option>
                            </select>
                          ) : !secSelfActive ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              Inactive
                            </span>
                          ) : !clsActive ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200" title="Parent class is inactive">
                              Class Off
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap space-x-2">
                          {isEd ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void saveEditedSection()}
                                className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                              >
                                <Save className="w-3 h-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSection(null)}
                                className="text-xs font-semibold text-slate-500 hover:underline inline-flex items-center gap-0.5"
                              >
                                <X className="w-3 h-3" /> Cancel
                              </button>
                            </>
                          ) : isConfirmDel ? (
                            <span className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded px-2 py-0.5">
                              <span className="text-[11px] font-semibold text-rose-800">Delete?</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await runAction('masters:deleteSection', { id: s.id }, `Section "${s.className}-${s.name}" deleted.`);
                                  setConfirmDeleteSectionId(null);
                                }}
                                className="text-[11px] font-bold text-rose-700 hover:underline"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSectionId(null)}
                                className="text-[11px] font-semibold text-slate-600 hover:underline"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteSectionId(null);
                                  setEditingSection({ ...s });
                                }}
                                className="text-xs font-semibold text-[#0B4EA2] hover:underline inline-flex items-center gap-0.5"
                              >
                                <Edit2 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteSectionId(null);
                                  void runAction(
                                    'masters:saveSection',
                                    { ...s, isActive: secSelfActive ? 0 : 1 },
                                    `Section "${s.className}-${s.name}" ${secSelfActive ? 'deactivated (hidden from all lists)' : 'activated'} and saved.`
                                  );
                                }}
                                className={`text-xs font-bold hover:underline ${
                                  secSelfActive ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {secSelfActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSectionId(s.id)}
                                className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                                title="Delete unused section"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredSections.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No {sectionStatusFilter} sections found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}

      {/* 4. Subjects & Class-Section Subject Allocation */}
      {tab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Subject Master</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input placeholder="Code (e.g. AI)" value={newSubject.code} onChange={(e) => setNewSubject({ ...newSubject, code: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Subject Name" value={newSubject.name} onChange={(e) => setNewSubject({ ...newSubject, name: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <select value={newSubject.subjectType} onChange={(e) => setNewSubject({ ...newSubject, subjectType: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                <option value="Core">Core</option>
                <option value="Language">Language</option>
                <option value="Elective">Elective</option>
                <option value="Co-Scholastic">Co-Scholastic</option>
              </select>
              <button onClick={() => runAction('masters:saveSubject', newSubject, 'Subject saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add Subject</button>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="py-2 px-2 text-left">Code</th>
                    <th className="py-2 px-2 text-left">Subject</th>
                    <th className="py-2 px-2 text-left">Type</th>
                    <th className="py-2 px-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(masters?.subjects || []).map((sub: any) => (
                    <tr key={sub.id}>
                      <td className="py-1.5 px-2 font-mono">{sub.code}</td>
                      <td className="py-1.5 px-2 font-medium">{sub.name}</td>
                      <td className="py-1.5 px-2 text-slate-600">{sub.subjectType}</td>
                      <td className="py-1.5 px-2 text-right">
                        <button
                          onClick={() => runAction('masters:saveSubject', { ...sub, isActive: sub.isActive ? 0 : 1 }, 'Subject updated.')}
                          className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                        >
                          {sub.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Class-wise Subject &amp; Teacher Allocation</h3>
            <div className="grid grid-cols-2 sm:grid-cols-8 gap-2 text-xs items-center">
              <select value={newAlloc.classId} onChange={(e) => setNewAlloc({ ...newAlloc, classId: Number(e.target.value) })} className="px-2 py-2 border border-slate-300 rounded-lg">
                {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={newAlloc.subjectId} onChange={(e) => setNewAlloc({ ...newAlloc, subjectId: Number(e.target.value) })} className="px-2 py-2 border border-slate-300 rounded-lg">
                {(masters?.subjects || []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={newAlloc.teacherId} onChange={(e) => setNewAlloc({ ...newAlloc, teacherId: Number(e.target.value) })} className="px-2 py-2 border border-slate-300 rounded-lg">
                {(masters?.teachers || []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input type="number" placeholder="Total Max" value={newAlloc.maxMarks} onChange={(e) => setNewAlloc({ ...newAlloc, maxMarks: Number(e.target.value) })} className="px-2 py-2 border border-slate-300 rounded-lg" />
              <input type="number" placeholder="Pass" value={newAlloc.passingMarks} onChange={(e) => setNewAlloc({ ...newAlloc, passingMarks: Number(e.target.value) })} className="px-2 py-2 border border-slate-300 rounded-lg" />
              <select value={newAlloc.labType} onChange={(e) => setNewAlloc({ ...newAlloc, labType: e.target.value })} className="px-2 py-2 border border-slate-300 rounded-lg">
                <option value="none">Regular</option>
                <option value="science_lab">Science Lab</option>
                <option value="computer_lab">Computer Lab</option>
                <option value="maths_lab">Maths Lab</option>
                <option value="library">Library</option>
              </select>
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#0B2347] cursor-pointer whitespace-nowrap px-1">
                <input
                  type="checkbox"
                  checked={Boolean(newAlloc.isOptional)}
                  onChange={(e) => setNewAlloc({ ...newAlloc, isOptional: e.target.checked ? 1 : 0 })}
                />
                <span>Choice</span>
              </label>
              <button onClick={() => runAction('masters:saveAllocation', { ...newAlloc, sessionId }, 'Subject allocated.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Allocate</button>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="py-2 px-2 text-left">Class</th>
                    <th className="py-2 px-2 text-left">Subject</th>
                    <th className="py-2 px-2 text-left">Teacher</th>
                    <th className="py-2 px-2 text-center">Choice</th>
                    <th className="py-2 px-2 text-right">Max</th>
                    <th className="py-2 px-2 text-right">Pass</th>
                    <th className="py-2 px-2 text-right">Periods/Wk</th>
                    <th className="py-2 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(masters?.allocations || []).map((a: any) => {
                    const isEd = editingAlloc?.id === a.id;
                    return (
                      <tr key={a.id} className={isEd ? 'bg-amber-50/40' : ''}>
                        <td className="py-1.5 px-2 font-medium">{a.className}</td>
                        <td className="py-1.5 px-2">{a.subjectName}</td>
                        <td className="py-1.5 px-2 text-slate-600">
                          {isEd ? (
                            <select
                              value={editingAlloc.teacherId ?? ''}
                              onChange={(e) => setEditingAlloc({ ...editingAlloc, teacherId: e.target.value ? Number(e.target.value) : null })}
                              className="px-1.5 py-1 border border-slate-300 rounded text-xs"
                            >
                              <option value="">Unassigned</option>
                              {(masters?.teachers || []).map((t: any) => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                          ) : (
                            a.teacherName || 'Unassigned'
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          {isEd ? (
                            <input
                              type="checkbox"
                              checked={Boolean(editingAlloc.isOptional)}
                              onChange={(e) => setEditingAlloc({ ...editingAlloc, isOptional: e.target.checked ? 1 : 0 })}
                            />
                          ) : a.isOptional ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#FFF7DC] border border-[#D4A43C] text-[#0B1F3A] text-[10px] font-bold">
                              Choice
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">Core</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {isEd ? (
                            <input
                              type="number"
                              value={editingAlloc.maxMarks}
                              onChange={(e) => setEditingAlloc({ ...editingAlloc, maxMarks: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-slate-300 rounded text-right font-mono"
                            />
                          ) : (
                            a.maxMarks
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {isEd ? (
                            <input
                              type="number"
                              value={editingAlloc.passingMarks}
                              onChange={(e) => setEditingAlloc({ ...editingAlloc, passingMarks: Number(e.target.value) })}
                              className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono"
                            />
                          ) : (
                            a.passingMarks
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {isEd ? (
                            <input
                              type="number"
                              value={editingAlloc.periodsPerWeek}
                              onChange={(e) => setEditingAlloc({ ...editingAlloc, periodsPerWeek: Number(e.target.value) })}
                              className="w-12 px-1.5 py-1 border border-slate-300 rounded text-right font-mono"
                            />
                          ) : (
                            a.periodsPerWeek
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right whitespace-nowrap space-x-2">
                          {isEd ? (
                            <>
                              <button
                                onClick={async () => {
                                  await runAction('masters:saveAllocation', editingAlloc, 'Allocation updated.');
                                  setEditingAlloc(null);
                                }}
                                className="text-xs font-bold text-emerald-700 hover:underline"
                              >
                                Save
                              </button>
                              <button onClick={() => setEditingAlloc(null)} className="text-xs font-semibold text-slate-500 hover:underline">
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => setEditingAlloc({ ...a })}
                                className="text-xs font-semibold text-[#0B4EA2] hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => runAction('masters:saveAllocation', { ...a, isActive: a.isActive ? 0 : 1 }, 'Allocation updated.')}
                                className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                              >
                                {a.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. Exam Types, Weightages & Class/Subject Marking Scheme */}
      {tab === 'exams' && (() => {
        const classAllocs = (masters?.allocations || []).filter((a: any) => a.classId === schemeClassId && a.isActive);
        const schemeClassObj = masters?.classes?.find((c: any) => c.id === schemeClassId);
        const activeExams = filterExamsForClass((masters?.exams || []).filter((e: any) => e.isActive), schemeClassObj);
        const selectedClassName = schemeClassObj?.name || '';
        const customRulesCount = (masters?.examSubjectConfigs || []).filter((c: any) => c.classId === schemeClassId).length;
        const allActiveExams = (masters?.exams || []).filter((e: any) => e.isActive);
        const regularWeightSum = allActiveExams
          .filter((e: any) => resolveExamApplicableScope(e) !== 'BOARD_10_12')
          .reduce((s: number, e: any) => s + Number(e.weightage || 0), 0);
        const boardWeightSum = allActiveExams
          .filter((e: any) => resolveExamApplicableScope(e) !== 'NON_BOARD')
          .reduce((s: number, e: any) => s + Number(e.weightage || 0), 0);

        return (
          <div className="space-y-5">
            {/* Global Exam Types */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#0B1F3A]">Exam Types & Global Default Marks</h3>
                  <p className="text-xs text-slate-500">
                    Classes Nur–IX &amp; XI: UT-I (20, 10%), Half Yearly (80, 40%), UT-II (20, 10%), Annual (80, 40%). Classes 10 &amp; 12: UT-I (20, 10%), Half Yearly (80, 40%), Preboard I (80 Th + 20 Pr = 100, 10%), Preboard II (80 Th + 20 Pr = 100, 40%).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        'exams:applyStandardDefaults',
                        { sessionId },
                        'Standard exam max marks applied: UT-I (20), Half Yearly (80), UT-II (20), Annual (80), Preboard I (80 Th + 20 Pr = 100), Preboard II (80 Th + 20 Pr = 100).'
                      )
                    }
                    className="px-3.5 py-2 bg-[#E0B145] hover:bg-[#F4C44E] text-[#0B1F3A] text-xs font-bold rounded-lg shadow-xs transition-colors"
                  >
                    Set Standard Exam Defaults
                  </button>
                  <span className="text-xs font-mono tabular-nums font-bold text-[#0B1F3A] bg-slate-100 px-3 py-1.5 rounded-lg">
                    Nur–IX &amp; XI: {regularWeightSum}% · Class 10 &amp; 12: {boardWeightSum}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-8 gap-2 text-xs">
                <input placeholder="Exam Name" value={newExam.name} onChange={(e) => setNewExam({ ...newExam, name: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="Code (e.g. UT3)" value={newExam.code} onChange={(e) => setNewExam({ ...newExam, code: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <select
                  value={newExam.applicableClasses}
                  onChange={(e) => setNewExam({ ...newExam, applicableClasses: e.target.value })}
                  className="px-2 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Classes</option>
                  <option value="NON_BOARD">Nur–IX &amp; XI</option>
                  <option value="BOARD_10_12">Class 10 &amp; 12</option>
                </select>
                <input type="date" value={newExam.examDate} onChange={(e) => setNewExam({ ...newExam, examDate: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="Max Marks" value={newExam.maxMarks} onChange={(e) => setNewExam({ ...newExam, maxMarks: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="Pass Marks" value={newExam.passingMarks} onChange={(e) => setNewExam({ ...newExam, passingMarks: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="Weightage %" value={newExam.weightage} onChange={(e) => setNewExam({ ...newExam, weightage: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <button onClick={() => runAction('exams:save', { ...newExam, sessionId }, 'Exam type saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add Exam</button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="py-2 px-3 text-left">Exam</th>
                      <th className="py-2 px-3 text-left">Code</th>
                      <th className="py-2 px-3 text-left">Applicable Classes</th>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-right">Max Marks</th>
                      <th className="py-2 px-3 text-right">Pass Marks</th>
                      <th className="py-2 px-3 text-right">Weightage %</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(masters?.exams || []).map((ex: any) => {
                      const isEd = editingExam?.id === ex.id;
                      const scope = resolveExamApplicableScope(isEd ? editingExam : ex);
                      return (
                        <tr key={ex.id} className={isEd ? 'bg-amber-50/40' : ''}>
                          <td className="py-2 px-3 font-semibold">
                            {isEd ? (
                              <input
                                value={editingExam.name}
                                onChange={(e) => setEditingExam({ ...editingExam, name: e.target.value })}
                                className="w-36 px-2 py-1 border border-slate-300 rounded"
                              />
                            ) : (
                              ex.name
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {isEd ? (
                              <input
                                value={editingExam.code}
                                onChange={(e) => setEditingExam({ ...editingExam, code: e.target.value })}
                                className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                              />
                            ) : (
                              ex.code
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {isEd ? (
                              <select
                                value={scope}
                                onChange={(e) => setEditingExam({ ...editingExam, applicableClasses: e.target.value })}
                                className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                              >
                                <option value="ALL">All Classes</option>
                                <option value="NON_BOARD">Classes Nur–IX &amp; XI</option>
                                <option value="BOARD_10_12">Class 10 &amp; 12 Only</option>
                              </select>
                            ) : (
                              <span
                                className={`text-[11px] font-semibold ${
                                  scope === 'BOARD_10_12'
                                    ? 'text-[#0B4EA2]'
                                    : scope === 'NON_BOARD'
                                    ? 'text-slate-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {getExamScopeLabel(scope)}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {isEd ? (
                              <input
                                type="date"
                                value={editingExam.examDate || ''}
                                onChange={(e) => setEditingExam({ ...editingExam, examDate: e.target.value })}
                                className="px-2 py-1 border border-slate-300 rounded font-mono"
                              />
                            ) : (
                              ex.examDate || '—'
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0B1F3A]">
                            {isEd ? (
                              <input
                                type="number"
                                value={editingExam.maxMarks}
                                onChange={(e) => setEditingExam({ ...editingExam, maxMarks: Number(e.target.value) })}
                                className="w-16 px-2 py-1 border border-slate-300 rounded text-right font-mono"
                              />
                            ) : (
                              ex.maxMarks
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {isEd ? (
                              <input
                                type="number"
                                value={editingExam.passingMarks}
                                onChange={(e) => setEditingExam({ ...editingExam, passingMarks: Number(e.target.value) })}
                                className="w-16 px-2 py-1 border border-slate-300 rounded text-right font-mono"
                              />
                            ) : (
                              ex.passingMarks
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                            {isEd ? (
                              <input
                                type="number"
                                value={editingExam.weightage}
                                onChange={(e) => setEditingExam({ ...editingExam, weightage: Number(e.target.value) })}
                                className="w-16 px-2 py-1 border border-slate-300 rounded text-right font-mono"
                              />
                            ) : (
                              `${ex.weightage}%`
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap space-x-2">
                            {isEd ? (
                              <>
                                <button
                                  onClick={async () => {
                                    await runAction('exams:save', editingExam, `${editingExam.name} marks & weightage updated.`);
                                    setEditingExam(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded font-semibold"
                                >
                                  <Save className="w-3 h-3" /> Save
                                </button>
                                <button
                                  onClick={() => setEditingExam(null)}
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded text-slate-600 font-semibold"
                                >
                                  <X className="w-3 h-3" /> Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => setEditingExam({ ...ex })}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4EA2] hover:underline"
                                >
                                  <Edit2 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  onClick={() => runAction('exams:save', { ...ex, isActive: ex.isActive ? 0 : 1 }, 'Exam status updated.')}
                                  className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                                >
                                  {ex.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Class-wise & Subject-wise Marking Scheme Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#F4C44E] flex items-center justify-center shrink-0 mt-0.5">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A]">Class-wise & Subject-wise Exam Marking Scheme</h3>
                    <p className="text-xs text-slate-500">
                      Set custom Max Marks, Pass Marks, or Exam Applicability per class and subject (for Class 10 &amp; 12 Preboard I &amp; II, set custom <strong>Th</strong> Theory + <strong>Pr</strong> Practical/IA max marks such as 70+30, 80+20, or 50+50). Unedited cells inherit global defaults.
                    </p>
                  </div>
                </div>
                {customRulesCount > 0 && (
                  <span className="px-2.5 py-1 rounded bg-[#FFF8DB] border border-[#E0B145] text-[#0B1F3A] text-[11px] font-bold">
                    {customRulesCount} custom subject-exam rule(s) active for {selectedClassName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block font-bold text-[#0B1F3A] mb-1">Select Class</label>
                    <select
                      value={schemeClassId}
                      onChange={(e) => setSchemeClassId(Number(e.target.value))}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold min-w-[140px]"
                    >
                      {(masters?.classes || []).map((c: any) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end gap-1.5">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Copy Custom Rules From</label>
                      <select
                        value={copyFromClassId}
                        onChange={(e) => setCopyFromClassId(Number(e.target.value))}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {(masters?.classes || [])
                          .filter((c: any) => c.id !== schemeClassId)
                          .map((c: any) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          'exams:copyClassSubjectConfig',
                          { sessionId, fromClassId: copyFromClassId, toClassId: schemeClassId },
                          `Copied custom marking rules into ${selectedClassName}.`
                        )
                      }
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-semibold flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        'exams:clearClassSubjectConfig',
                        { sessionId, classId: schemeClassId },
                        `Reset ${selectedClassName} subject marking rules back to global exam defaults.`
                      )
                    }
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Class to Defaults
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveClassMarkingScheme}
                    disabled={classAllocs.length === 0}
                    className="px-4 py-1.5 bg-[#0B1F3A] hover:bg-[#132D52] disabled:opacity-50 text-white font-semibold rounded-lg flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Class Marking Scheme
                  </button>
                </div>
              </div>

              {classAllocs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                  No subjects are allocated to {selectedClassName} yet. Switch to <strong>Subjects & Allocations</strong> to allocate subjects first.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse border border-slate-300">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th className="py-2 px-3 text-left border border-slate-500">Subject ({selectedClassName})</th>
                        <th className="py-2 px-2 text-center border border-slate-500 bg-[#0E274A]">
                          <div>Consolidated Total</div>
                          <div className="text-[10px] font-normal text-slate-200">Max / Pass</div>
                        </th>
                        {activeExams.map((ex: any) => {
                          const isPb = isPreboardExam(ex);
                          const defTh = Number(ex.maxMarks) === 100 ? 80 : Math.round(Number(ex.maxMarks || 100) * 0.8);
                          const defPr = Math.max(0, Number(ex.maxMarks || 100) - defTh);
                          return (
                            <th key={ex.id} className="py-2 px-2 text-center border border-slate-500 bg-[#0E274A]">
                              <div>{ex.name}</div>
                              <div className="text-[10px] font-normal text-slate-200">
                                {isPb
                                  ? `Default: ${defTh} Th + ${defPr} Pr = ${ex.maxMarks} / Pass ${ex.passingMarks}`
                                  : `Default: ${ex.maxMarks} / Pass ${ex.passingMarks}`}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {classAllocs.map((alloc: any) => {
                        const totalDraft = allocTotalsDraft[alloc.id] || {
                          maxMarks: alloc.maxMarks,
                          passingMarks: alloc.passingMarks,
                        };
                        return (
                          <tr key={alloc.id} className="hover:bg-slate-50/60">
                            <td className="py-2 px-3 border border-slate-200 font-semibold text-[#0B1F3A] whitespace-nowrap">
                              {alloc.subjectName}
                              <span className="ml-1.5 text-[10px] font-mono text-slate-500">({alloc.subjectCode})</span>
                            </td>
                            <td className="py-2 px-2 border border-slate-200 bg-slate-50/60">
                              <div className="flex items-center justify-center gap-1">
                                <input
                                  type="number"
                                  title="Consolidated Max Marks"
                                  value={totalDraft.maxMarks}
                                  onChange={(e) => {
                                    const maxVal = Number(e.target.value);
                                    setAllocTotalsDraft((prev) => ({
                                      ...prev,
                                      [alloc.id]: {
                                        maxMarks: maxVal,
                                        passingMarks: Math.max(1, Math.round(maxVal * 0.33)),
                                      },
                                    }));
                                  }}
                                  className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono tabular-nums bg-white"
                                />
                                <span className="text-slate-400">/</span>
                                <input
                                  type="number"
                                  title="Consolidated Pass Marks"
                                  value={totalDraft.passingMarks}
                                  onChange={(e) =>
                                    setAllocTotalsDraft((prev) => ({
                                      ...prev,
                                      [alloc.id]: { ...totalDraft, passingMarks: Number(e.target.value) },
                                    }))
                                  }
                                  className="w-12 px-1.5 py-1 border border-slate-300 rounded text-right font-mono tabular-nums bg-white"
                                />
                              </div>
                            </td>
                            {activeExams.map((ex: any) => {
                              const key = `${alloc.subjectId}-${ex.id}`;
                              const isPb = isPreboardExam(ex);
                              const fallbackTh = Number(ex.maxMarks) === 100 ? 80 : Math.round(Number(ex.maxMarks || 100) * 0.8);
                              const fallbackPr = Math.max(0, Number(ex.maxMarks || 100) - fallbackTh);
                              const cell = schemeMatrix[key] || {
                                maxMarks: ex.maxMarks,
                                passingMarks: ex.passingMarks,
                                ...(isPb ? { theoryMaxMarks: fallbackTh, practicalMaxMarks: fallbackPr } : {}),
                                isApplicable: true,
                                isCustom: false,
                              };
                              const thVal = Number(cell.theoryMaxMarks ?? fallbackTh);
                              const prVal = Number(cell.practicalMaxMarks ?? fallbackPr);
                              return (
                                <td
                                  key={key}
                                  className={`py-2 px-2 border border-slate-200 ${
                                    !cell.isApplicable
                                      ? 'bg-slate-100/80'
                                      : cell.isCustom
                                      ? 'bg-[#FFF8DB]/60'
                                      : 'bg-white'
                                  }`}
                                >
                                  <div className="flex flex-col items-center gap-1">
                                    {isPb && (
                                      <div className="flex items-center gap-1 text-[10px] text-slate-600 font-semibold">
                                        <span>Th</span>
                                        <input
                                          type="number"
                                          min={0}
                                          title={`${alloc.subjectName} — ${ex.name} Theory Max Marks`}
                                          disabled={!cell.isApplicable}
                                          value={thVal}
                                          onChange={(e) => {
                                            const nextTh = Math.max(0, Number(e.target.value));
                                            const nextMax = nextTh + prVal;
                                            const autoPass = nextMax === 100 ? 33 : Math.max(1, Math.round(nextMax * 0.33));
                                            setSchemeMatrix((prev) => ({
                                              ...prev,
                                              [key]: {
                                                ...cell,
                                                theoryMaxMarks: nextTh,
                                                practicalMaxMarks: prVal,
                                                maxMarks: nextMax,
                                                passingMarks: autoPass,
                                                isCustom: true,
                                              },
                                            }));
                                          }}
                                          className="w-12 px-1 py-0.5 border border-indigo-300 rounded text-right font-mono tabular-nums text-[11px] bg-white disabled:opacity-40"
                                        />
                                        <span>+ Pr</span>
                                        <input
                                          type="number"
                                          min={0}
                                          title={`${alloc.subjectName} — ${ex.name} Practical/IA Max Marks`}
                                          disabled={!cell.isApplicable}
                                          value={prVal}
                                          onChange={(e) => {
                                            const nextPr = Math.max(0, Number(e.target.value));
                                            const nextMax = thVal + nextPr;
                                            const autoPass = nextMax === 100 ? 33 : Math.max(1, Math.round(nextMax * 0.33));
                                            setSchemeMatrix((prev) => ({
                                              ...prev,
                                              [key]: {
                                                ...cell,
                                                theoryMaxMarks: thVal,
                                                practicalMaxMarks: nextPr,
                                                maxMarks: nextMax,
                                                passingMarks: autoPass,
                                                isCustom: true,
                                              },
                                            }));
                                          }}
                                          className="w-11 px-1 py-0.5 border border-emerald-300 rounded text-right font-mono tabular-nums text-[11px] bg-white disabled:opacity-40"
                                        />
                                      </div>
                                    )}
                                    <div className="flex items-center gap-1">
                                      {isPb && <span className="text-[10px] text-slate-500 font-semibold">Max</span>}
                                      <input
                                        type="number"
                                        title={`${alloc.subjectName} — ${ex.name} Max Marks`}
                                        disabled={!cell.isApplicable}
                                        value={cell.maxMarks}
                                        onChange={(e) => {
                                          const maxVal = Number(e.target.value);
                                          const autoPass = maxVal === 80 ? 27 : maxVal === 20 ? 7 : Math.max(1, Math.round(maxVal * 0.33));
                                          const nextTh = isPb ? Math.max(0, maxVal - prVal) : undefined;
                                          setSchemeMatrix((prev) => ({
                                            ...prev,
                                            [key]: {
                                              ...cell,
                                              maxMarks: maxVal,
                                              passingMarks: autoPass,
                                              ...(isPb ? { theoryMaxMarks: nextTh, practicalMaxMarks: prVal } : {}),
                                              isCustom: true,
                                            },
                                          }));
                                        }}
                                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono tabular-nums bg-white disabled:opacity-40"
                                      />
                                      <span className="text-slate-400">/</span>
                                      <input
                                        type="number"
                                        title={`${alloc.subjectName} — ${ex.name} Passing Marks`}
                                        disabled={!cell.isApplicable}
                                        value={cell.passingMarks}
                                        onChange={(e) =>
                                          setSchemeMatrix((prev) => ({
                                            ...prev,
                                            [key]: {
                                              ...cell,
                                              passingMarks: Number(e.target.value),
                                              isCustom: true,
                                            },
                                          }))
                                        }
                                        className="w-12 px-1.5 py-1 border border-slate-300 rounded text-right font-mono tabular-nums bg-white disabled:opacity-40"
                                      />
                                    </div>
                                    <label className="flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={cell.isApplicable}
                                        onChange={(e) =>
                                          setSchemeMatrix((prev) => ({
                                            ...prev,
                                            [key]: { ...cell, isApplicable: e.target.checked, isCustom: true },
                                          }))
                                        }
                                      />
                                      <span>{cell.isApplicable ? (cell.isCustom ? 'Custom' : 'Default') : 'Exempt (EX)'}</span>
                                    </label>
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 6. Grading Rules */}
      {tab === 'grading' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">Configurable Grading Boundaries</h3>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <input placeholder="Grade (e.g. A1)" value={newGrade.grade} onChange={(e) => setNewGrade({ ...newGrade, grade: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input type="number" placeholder="Min %" value={newGrade.minPercentage} onChange={(e) => setNewGrade({ ...newGrade, minPercentage: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input type="number" placeholder="Max %" value={newGrade.maxPercentage} onChange={(e) => setNewGrade({ ...newGrade, maxPercentage: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input type="number" placeholder="Grade Point" value={newGrade.gradePoint} onChange={(e) => setNewGrade({ ...newGrade, gradePoint: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input placeholder="Remarks" value={newGrade.remarks} onChange={(e) => setNewGrade({ ...newGrade, remarks: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <button onClick={() => runAction('exams:saveGradingRule', newGrade, 'Grading boundary saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Save Rule</button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="py-2 px-3 text-left">Grade</th>
                <th className="py-2 px-3 text-right">Min %</th>
                <th className="py-2 px-3 text-right">Max %</th>
                <th className="py-2 px-3 text-right">Grade Point</th>
                <th className="py-2 px-3 text-left">Remarks</th>
                <th className="py-2 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(masters?.gradingRules || []).map((g: any) => (
                <tr key={g.id}>
                  <td className="py-2 px-3 font-bold text-[#0B1F3A]">{g.grade}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{g.minPercentage}%</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{g.maxPercentage}%</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{g.gradePoint}</td>
                  <td className="py-2 px-3">{g.remarks}</td>
                  <td className="py-2 px-3 text-right">
                    <button onClick={() => runAction('exams:saveGradingRule', { ...g, isActive: g.isActive ? 0 : 1 }, 'Grading rule updated.')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">
                      {g.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* 7. Fee Heads & Income/Expense Accounts */}
      {tab === 'fees' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Fee Heads Master</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <input placeholder="Fee Head Name" value={newFeeHead.name} onChange={(e) => setNewFeeHead({ ...newFeeHead, name: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Code" value={newFeeHead.code} onChange={(e) => setNewFeeHead({ ...newFeeHead, code: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <select value={newFeeHead.frequency} onChange={(e) => setNewFeeHead({ ...newFeeHead, frequency: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
                <option value="One-Time">One-Time</option>
              </select>
              <button onClick={() => runAction('fees:saveHead', newFeeHead, 'Fee head saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add Head</button>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="py-2 px-2 text-left">Name</th>
                  <th className="py-2 px-2 text-left">Code</th>
                  <th className="py-2 px-2 text-left">Frequency</th>
                  <th className="py-2 px-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters?.feeHeads || []).map((fh: any) => (
                  <tr key={fh.id}>
                    <td className="py-2 px-2 font-medium">{fh.name}</td>
                    <td className="py-2 px-2 font-mono">{fh.code}</td>
                    <td className="py-2 px-2">{fh.frequency}</td>
                    <td className="py-2 px-2 text-right">
                      <button onClick={() => runAction('fees:saveHead', { ...fh, isActive: fh.isActive ? 0 : 1 }, 'Fee head updated.')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">
                        {fh.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Income, Expense & Cash/Bank Accounts</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <input placeholder="Code (e.g. 5006)" value={newAccount.code} onChange={(e) => setNewAccount({ ...newAccount, code: e.target.value })} className="px-2 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Head Name" value={newAccount.name} onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })} className="px-2 py-2 border border-slate-300 rounded-lg col-span-2" />
              <select value={newAccount.accountType} onChange={(e) => setNewAccount({ ...newAccount, accountType: e.target.value })} className="px-2 py-2 border border-slate-300 rounded-lg">
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
                <option value="Asset">Asset</option>
                <option value="Liability">Liability</option>
              </select>
              <button onClick={() => runAction('accounting:saveAccount', newAccount, 'Account head saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add</button>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="py-2 px-2 text-left">Code</th>
                    <th className="py-2 px-2 text-left">Account Name</th>
                    <th className="py-2 px-2 text-left">Type</th>
                    <th className="py-2 px-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(masters?.accounts || []).map((ac: any) => (
                    <tr key={ac.id}>
                      <td className="py-2 px-2 font-mono">{ac.code}</td>
                      <td className="py-2 px-2 font-medium">{ac.name}</td>
                      <td className="py-2 px-2">{ac.accountType}</td>
                      <td className="py-2 px-2 text-right">
                        <button onClick={() => runAction('accounting:saveAccount', { ...ac, isActive: ac.isActive ? 0 : 1 }, 'Account updated.')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">
                          {ac.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. Teacher Master */}
      {tab === 'teachers' && (() => {
        const allTeachers = masters?.teachers || [];
        const activeCount = allTeachers.filter((t: any) => Number(t.isActive) !== 0).length;
        const inactiveCount = allTeachers.length - activeCount;

        return (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">Teacher Master</h3>
              <p className="text-[11px] text-slate-500">
                Total: <strong>{allTeachers.length}</strong> · Active: <strong className="text-emerald-700">{activeCount}</strong> · Inactive: <strong className="text-rose-700">{inactiveCount}</strong>
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <div className="relative">
              <input
                placeholder={`Auto (${nextTeacherEmpCode})`}
                title="Auto-generated Emp ID (you can also edit if needed)"
                value={newTeacher.employeeCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmpCodeManual(val.trim() !== '' && val.trim() !== nextTeacherEmpCode);
                  setNewTeacher({ ...newTeacher, employeeCode: val });
                }}
                className="w-full px-2.5 py-2 pr-11 border border-slate-300 rounded-lg font-mono bg-slate-50/70"
              />
              {empCodeManual ? (
                <button
                  type="button"
                  onClick={() => {
                    setEmpCodeManual(false);
                    setNewTeacher((prev) => ({ ...prev, employeeCode: nextTeacherEmpCode }));
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-bold text-[#0B4EA2] hover:underline"
                  title="Reset to auto-generated ID"
                >
                  Auto
                </button>
              ) : (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-emerald-700 pointer-events-none">
                  Auto
                </span>
              )}
            </div>
            <input
              placeholder="Full Name *"
              value={newTeacher.name}
              onChange={(e) => setNewTeacher({ ...newTeacher, name: e.target.value })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Qualification"
              value={newTeacher.qualification}
              onChange={(e) => setNewTeacher({ ...newTeacher, qualification: e.target.value })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Primary Subject"
              value={newTeacher.primarySubject}
              onChange={(e) => setNewTeacher({ ...newTeacher, primarySubject: e.target.value })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Phone"
              value={newTeacher.phone}
              onChange={(e) => setNewTeacher({ ...newTeacher, phone: e.target.value })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={async () => {
                const empCode = newTeacher.employeeCode.trim() || nextTeacherEmpCode;
                const fullName = newTeacher.name.trim();
                if (!fullName) {
                  setErr('Full Name is required.');
                  return;
                }
                const ok = await runAction(
                  'masters:saveTeacher',
                  { ...newTeacher, employeeCode: empCode, name: fullName },
                  `Teacher "${fullName}" (${empCode}) added.`
                );
                if (ok) {
                  setEmpCodeManual(false);
                  setNewTeacher({
                    employeeCode: nextTeacherEmpCode,
                    name: '',
                    qualification: '',
                    phone: '',
                    email: '',
                    primarySubject: '',
                    maxPeriodsPerDay: 5,
                  });
                }
              }}
              className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-[#132E54] inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Teacher
            </button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="py-2 px-3 text-left">Code</th>
                <th className="py-2 px-3 text-left">Name</th>
                <th className="py-2 px-3 text-left">Qualification</th>
                <th className="py-2 px-3 text-left">Primary Subject</th>
                <th className="py-2 px-3 text-left">Phone</th>
                <th className="py-2 px-3 text-center">Status</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allTeachers.map((t: any) => {
                const isEd = editingTeacher?.id === t.id;
                const isActive = Number(t.isActive) !== 0;
                const isConfirmDel = confirmDeleteTeacherId === t.id;
                const saveEditedTeacher = async () => {
                  const empCode = String(editingTeacher.employeeCode || '').trim();
                  const fullName = String(editingTeacher.name || '').trim();
                  if (!empCode || !fullName) {
                    setErr('Employee Code and Full Name are required.');
                    return;
                  }
                  const ok = await runAction(
                    'masters:saveTeacher',
                    { ...editingTeacher, employeeCode: empCode, name: fullName },
                    `Teacher "${fullName}" saved permanently.`
                  );
                  if (ok) {
                    setEditingTeacher(null);
                  }
                };
                return (
                <tr key={t.id} className={isEd ? 'bg-amber-50/60' : !isActive ? 'bg-slate-50/80 opacity-75' : ''}>
                  <td className="py-2 px-3 font-mono">
                    {isEd ? (
                      <input
                        value={editingTeacher.employeeCode}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, employeeCode: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedTeacher();
                          if (e.key === 'Escape') setEditingTeacher(null);
                        }}
                        className="w-24 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                    ) : (
                      t.employeeCode
                    )}
                  </td>
                  <td className="py-2 px-3 font-semibold">
                    {isEd ? (
                      <input
                        value={editingTeacher.name}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedTeacher();
                          if (e.key === 'Escape') setEditingTeacher(null);
                        }}
                        className="w-full min-w-[140px] px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                    ) : (
                      <span className={!isActive ? 'line-through text-slate-500' : 'text-slate-900'}>{t.name}</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-slate-600">
                    {isEd ? (
                      <input
                        value={editingTeacher.qualification || ''}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, qualification: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedTeacher();
                          if (e.key === 'Escape') setEditingTeacher(null);
                        }}
                        className="w-full min-w-[100px] px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                    ) : (
                      t.qualification || '—'
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {isEd ? (
                      <input
                        value={editingTeacher.primarySubject || ''}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, primarySubject: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedTeacher();
                          if (e.key === 'Escape') setEditingTeacher(null);
                        }}
                        className="w-full min-w-[110px] px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                    ) : (
                      t.primarySubject || '—'
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono">
                    {isEd ? (
                      <input
                        value={editingTeacher.phone || ''}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, phone: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedTeacher();
                          if (e.key === 'Escape') setEditingTeacher(null);
                        }}
                        className="w-28 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                      />
                    ) : (
                      t.phone || '—'
                    )}
                  </td>
                  <td className="py-2 px-3 text-center whitespace-nowrap">
                    {isEd ? (
                      <select
                        value={Number(editingTeacher.isActive) !== 0 ? 1 : 0}
                        onChange={(e) => setEditingTeacher({ ...editingTeacher, isActive: Number(e.target.value) })}
                        className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px] font-semibold"
                      >
                        <option value={1}>Active</option>
                        <option value={0}>Inactive</option>
                      </select>
                    ) : (
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {isActive ? 'Active' : 'Inactive'}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap space-x-2">
                    {isEd ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void saveEditedTeacher()}
                          className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                        >
                          <Save className="w-3 h-3" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTeacher(null)}
                          className="text-xs font-semibold text-slate-500 hover:underline inline-flex items-center gap-0.5"
                        >
                          <X className="w-3 h-3" /> Cancel
                        </button>
                      </>
                    ) : isConfirmDel ? (
                      <span className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-800">Delete?</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await runAction('masters:deleteTeacher', { id: t.id }, `Teacher "${t.name}" deleted.`);
                            setConfirmDeleteTeacherId(null);
                          }}
                          className="text-[11px] font-bold text-rose-700 hover:underline"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTeacherId(null)}
                          className="text-[11px] font-semibold text-slate-600 hover:underline"
                        >
                          No
                        </button>
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteTeacherId(null);
                            setEditingTeacher({ ...t });
                          }}
                          className="text-xs font-semibold text-[#0B4EA2] hover:underline inline-flex items-center gap-0.5"
                        >
                          <Edit2 className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteTeacherId(null);
                            void runAction(
                              'masters:saveTeacher',
                              { ...t, isActive: isActive ? 0 : 1 },
                              `Teacher "${t.name}" ${isActive ? 'deactivated' : 'activated'} and saved.`
                            );
                          }}
                          className={`text-xs font-bold hover:underline ${
                            isActive ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTeacherId(t.id)}
                          className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                          title="Delete teacher"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
                );
              })}
              {allTeachers.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No teachers added yet. Add a teacher above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
        );
      })()}

      {/* 9. Room Master */}
      {tab === 'rooms' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">Room Master (Classrooms, Exam Halls & Labs)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-xs">
            <input placeholder="Room No" value={newRoom.roomNumber} onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input placeholder="Room Name" value={newRoom.roomName} onChange={(e) => setNewRoom({ ...newRoom, roomName: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg col-span-2" />
            <select value={newRoom.roomType} onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
              <option value="Classroom">Classroom</option>
              <option value="Exam Hall">Exam Hall</option>
              <option value="Science Lab">Science Lab</option>
              <option value="Computer Lab">Computer Lab</option>
              <option value="Maths Lab">Maths Lab</option>
              <option value="Library">Library</option>
            </select>
            <input type="number" placeholder="Rows" value={newRoom.rows} onChange={(e) => setNewRoom({ ...newRoom, rows: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input type="number" placeholder="Cols" value={newRoom.cols} onChange={(e) => setNewRoom({ ...newRoom, cols: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <button onClick={() => runAction('masters:saveRoom', newRoom, 'Room saved.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add Room</button>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="py-2 px-3 text-left">Room No</th>
                <th className="py-2 px-3 text-left">Name</th>
                <th className="py-2 px-3 text-left">Type</th>
                <th className="py-2 px-3 text-right">Layout</th>
                <th className="py-2 px-3 text-right">Capacity</th>
                <th className="py-2 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(masters?.rooms || []).map((r: any) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-mono font-semibold">{r.roomNumber}</td>
                  <td className="py-2 px-3">{r.roomName}</td>
                  <td className="py-2 px-3">{r.roomType}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{r.rows}R × {r.cols}C × {r.seatsPerDesk}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{r.capacity}</td>
                  <td className="py-2 px-3 text-right">
                    <button onClick={() => runAction('masters:saveRoom', { ...r, isActive: r.isActive ? 0 : 1 }, 'Room updated.')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">
                      {r.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* 10. Houses, Categories, Payment Modes, Co-Scholastic, Result Codes */}
      {tab === 'meta' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">Houses, Student Categories, Payment Modes & Co-Scholastic Areas</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <select value={newMeta.masterType} onChange={(e) => setNewMeta({ ...newMeta, masterType: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
              <option value="house">House Master</option>
              <option value="category">Student Category</option>
              <option value="payment_mode">Payment Mode</option>
              <option value="co_scholastic">Co-Scholastic Area</option>
              <option value="result_code">Exam Result Code</option>
            </select>
            <input placeholder="Name" value={newMeta.name} onChange={(e) => setNewMeta({ ...newMeta, name: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <input placeholder="Short Code" value={newMeta.code} onChange={(e) => setNewMeta({ ...newMeta, code: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
            <button onClick={() => runAction('masters:saveMeta', newMeta, 'Master item added.')} className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg">Add Entry</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {['house', 'category', 'payment_mode', 'co_scholastic', 'result_code'].map((mType) => (
              <div key={mType} className="border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs font-bold text-[#0B1F3A] uppercase mb-2">{mType.replace('_', ' ')}</p>
                <div className="space-y-1.5">
                  {(masters?.meta || []).filter((m: any) => m.masterType === mType).map((m: any) => (
                    <div key={m.id} className="flex items-center justify-between text-xs">
                      <span className={m.isActive ? 'text-slate-800' : 'text-slate-400 line-through'}>{m.name}</span>
                      <button onClick={() => runAction('masters:saveMeta', { ...m, isActive: m.isActive ? 0 : 1 }, 'Updated.')} className="text-[11px] font-semibold text-[#0B1F3A] hover:underline">
                        {m.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. User Roles, Module Controls & Principal Visibility */}
      {tab === 'users' && (
        <div className="space-y-5">
          {/* Admin Controls: Module ON/OFF & Principal Visibility */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#C89B3C]" />
                  <h3 className="text-base font-bold text-[#0B1F3A]">
                    Module Control &amp; Principal Visibility Settings
                  </h3>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Admin yahan se kisi bhi unused module ko completely <strong>OFF</strong> kar sakte hain aur decide kar sakte hain ki <strong>Principal</strong> ko kaun-kaun se modules aur sections dikhai dein.
                </p>
              </div>
              {canEditModuleControls && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const defCfg = createDefaultModuleConfig();
                      setModuleConfigDraft(defCfg);
                      void persistModuleConfig(defCfg, 'All modules enabled and saved permanently.');
                    }}
                    className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Enable All
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveModuleConfig}
                    disabled={savingModuleCfg}
                    className="px-4 py-1.5 bg-[#0B1F3A] hover:bg-[#132D52] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingModuleCfg ? 'Saving...' : 'Save Access Settings'}
                  </button>
                </div>
              )}
            </div>

            {!canEditModuleControls && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                View-only mode: Only an active <strong>Admin</strong> account can modify module ON/OFF toggles and Principal visibility rules.
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Module</th>
                    <th className="py-2.5 px-3 text-left hidden sm:table-cell">Group</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Module Status (App-wide)</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Show to Principal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ERP_MODULES.map((mod) => {
                    const isLockedAdmin = Boolean(mod.coreLockedForAdmin);
                    const isGloballyOff = !isLockedAdmin && moduleConfigDraft.disabledModules.includes(mod.key);
                    const visibleToPrincipal =
                      !isGloballyOff && moduleConfigDraft.principalVisibleModules[mod.key] !== false;
                    return (
                      <tr key={mod.key} className={isGloballyOff ? 'bg-slate-50/90' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`font-bold ${isGloballyOff ? 'text-slate-500 line-through' : 'text-[#0B1F3A]'}`}>
                              {mod.label}
                            </span>
                            {isLockedAdmin && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                                Required for Admin
                              </span>
                            )}
                            {mod.principalOnlyModule && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FFF8DB] border border-[#E0B145] text-[10px] font-semibold text-[#0B1F3A]">
                                Principal Portal
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{mod.description}</p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 hidden sm:table-cell whitespace-nowrap">{mod.group}</td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditModuleControls || isLockedAdmin}
                            onClick={() => toggleGlobalModule(mod.key)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition-colors disabled:opacity-50 ${
                              !isGloballyOff
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                : 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            {isGloballyOff ? 'OFF' : 'ON'}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditModuleControls || isGloballyOff}
                            onClick={() => togglePrincipalModule(mod.key)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition-colors disabled:opacity-45 ${
                              visibleToPrincipal
                                ? 'bg-[#EFF6FF] text-[#0B4EA2] border-[#93C5FD] hover:bg-[#DBEAFE]'
                                : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {visibleToPrincipal ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            {isGloballyOff ? 'Module OFF' : visibleToPrincipal ? 'Visible' : 'Hidden'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Principal Portal Inner Sections Control */}
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3">
              <div>
                <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">
                  Principal Governance Portal — Inner Sections
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Control which financial &amp; governance sections are shown inside the Principal Governance portal.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {[
                  { key: 'showFees' as const, label: 'Fees, Dues & Cash Balance', desc: 'Show fee collection, dues & net cash balance figures' },
                  { key: 'showApprovals' as const, label: 'Exam Locks & Fee Overrides', desc: 'Allow Principal to lock exams & approve fee overrides' },
                  { key: 'showTeachers' as const, label: 'Teacher Performance Tab', desc: 'Show subject-wise teacher pass % & averages' },
                  { key: 'showReport' as const, label: 'Printable Principal Report', desc: 'Show executive printable report tab' },
                  { key: 'showWeakStudents' as const, label: 'Weak Students & Remedial Alerts', desc: 'Show weak student counts and remedial suggestions' },
                ].map((opt) => {
                  const enabled = moduleConfigDraft.principalPortalOptions[opt.key];
                  return (
                    <label
                      key={opt.key}
                      className={`p-3 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        enabled ? 'bg-white border-[#0B4EA2]/40' : 'bg-slate-100 border-slate-200 opacity-75'
                      } ${!canEditModuleControls ? 'pointer-events-none' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={!canEditModuleControls}
                        onChange={() => togglePrincipalOption(opt.key)}
                        className="mt-0.5 w-4 h-4 accent-[#0B1F3A]"
                      />
                      <span className="min-w-0">
                        <span className="block font-bold text-[#0B1F3A]">{opt.label}</span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">{opt.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Staff & Principal Accounts (Super Admin Managed) */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#0B1F3A]" />
                  <h3 className="text-base font-bold text-[#0B1F3A]">
                    Principal &amp; Staff Accounts (Managed by Super Admin)
                  </h3>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Only <strong>Admin (Super Admin)</strong> can create the <strong>Principal</strong> role, add staff users, reset passcodes, or activate/deactivate accounts.
                </p>
              </div>
              {canEditModuleControls && !usersData.users.some((u) => u.role === 'Principal' && u.active) && (
                <button
                  type="button"
                  onClick={() =>
                    setNewUser({
                      username: 'principal',
                      fullName: masters?.profile?.principalName || 'Principal',
                      role: 'Principal',
                      password: '',
                    })
                  }
                  className="px-3 py-1.5 bg-[#FFF8DB] border border-[#E0B145] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#FDE68A]"
                >
                  + Quick Setup Principal Role
                </button>
              )}
            </div>

            {canEditModuleControls ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <input placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="Full Name" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg font-semibold">
                  <option value="Principal">Principal</option>
                  <option value="Admin">Admin (Super Admin)</option>
                  <option value="Accountant">Accountant</option>
                  <option value="Exam Coordinator">Exam Coordinator</option>
                  <option value="Teacher">Teacher</option>
                </select>
                <input type="password" placeholder="Passcode (min 4)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
                <button
                  onClick={async () => {
                    try {
                      await erpRpc('users:create', newUser);
                      setMsg(`${newUser.role} account "${newUser.username}" created successfully.`);
                      setErr('');
                      setNewUser({ username: '', fullName: '', role: 'Teacher', password: '' });
                      erpRpc('users:list').then(setUsersData).catch(() => {});
                    } catch (e: any) {
                      setErr(e.message || 'Unable to create user.');
                    }
                  }}
                  className="px-3 py-2 bg-[#0B1F3A] text-[#F4C44E] font-bold rounded-lg hover:bg-[#132D52]"
                >
                  Create Role / User
                </button>
              </div>
            ) : (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                View-only mode: Only <strong>Admin (Super Admin)</strong> can create Principal/Staff accounts, reset passcodes, or change account status.
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="py-2 px-3 text-left">Username</th>
                    <th className="py-2 px-3 text-left">Full Name</th>
                    <th className="py-2 px-3 text-left">Role</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersData.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2 px-3 font-mono">{u.username}</td>
                      <td className="py-2 px-3 font-medium">{u.fullName}</td>
                      <td className="py-2 px-3">
                        <span className={`font-bold ${u.role === 'Admin' ? 'text-[#0B1F3A]' : u.role === 'Principal' ? 'text-[#A67C24]' : 'text-slate-700'}`}>
                          {u.role === 'Admin' ? 'Admin (Super Admin)' : u.role}
                        </span>{' '}
                        <span className={`ml-1.5 text-[11px] font-semibold ${u.active ? 'text-emerald-700' : 'text-red-600'}`}>
                          ({u.active ? 'Active' : 'Inactive'})
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap space-x-3">
                        {canEditModuleControls && (
                          <>
                            {resetUserId === u.id ? (
                              <span className="inline-flex items-center gap-1.5">
                                <input
                                  type="password"
                                  placeholder="New passcode"
                                  value={resetPasscode}
                                  onChange={(e) => setResetPasscode(e.target.value)}
                                  className="w-28 px-2 py-1 border border-slate-300 rounded text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await erpRpc('users:resetPassword', { userId: u.id, password: resetPasscode });
                                      setMsg(`Passcode updated for "${u.username}".`);
                                      setErr('');
                                      setResetUserId(null);
                                      setResetPasscode('');
                                    } catch (e: any) {
                                      setErr(e.message || 'Unable to reset passcode.');
                                    }
                                  }}
                                  className="px-2 py-1 bg-[#0B1F3A] text-white rounded text-[11px] font-semibold"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetUserId(null);
                                    setResetPasscode('');
                                  }}
                                  className="text-[11px] text-slate-500 hover:underline"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetUserId(u.id);
                                  setResetPasscode('');
                                }}
                                className="text-xs font-semibold text-[#1D74E4] hover:underline"
                              >
                                Reset Passcode
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await runAction('users:toggleActive', { userId: u.id, active: u.active ? 0 : 1 }, 'User updated.');
                                erpRpc('users:list').then(setUsersData).catch(() => {});
                              }}
                              className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                            >
                              {u.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
