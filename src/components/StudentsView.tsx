import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Award,
  BadgeCheck,
  BookOpen,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  Droplets,
  Eye,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  History,
  Home,
  IdCard,
  Info,
  Mail,
  MapPin,
  Minus,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  School,
  Search,
  Shield,
  Tag,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Student } from '../../shared/types/erp';
import { erpRpc } from '../services/apiClient';
import { exportPrintPdf, exportRowsToExcel, openPrintPreview, parseExcelOrCsvFile } from '../utils/excel';
import { SchoolCrest } from './SchoolCrest';

export type StudentViewMode =
  | 'profile'
  | 'list'
  | 'form'
  | 'bulk_import'
  | 'promote'
  | 'withdrawal'
  | 'register_print'
  | 'idcard_print'
  | 'tc_print'
  | 'admission_form_print';

interface StudentsViewProps {
  masters: any;
  sessionId: number;
  initialMode?: string | null;
  initialPrintMode?: 'register' | 'idcard' | 'tc' | null;
  navTick?: number;
  onOpenReportCard?: (studentId: number, classId: number, sectionId: number) => void;
  onOpenFeeReceipt?: (studentId: number) => void;
  onBack?: () => void;
}

type ProfileSubTab = 'profile' | 'academic' | 'attendance' | 'fees' | 'documents' | 'history';

function formatPrettyDate(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function resolveInitialMode(initialMode?: string | null, initialPrintMode?: 'register' | 'idcard' | 'tc' | null): StudentViewMode {
  if (initialPrintMode === 'register' || initialMode === 'register') return 'register_print';
  if (initialPrintMode === 'idcard' || initialMode === 'idcard') return 'idcard_print';
  if (initialPrintMode === 'tc' || initialMode === 'tc') return 'tc_print';
  if (initialMode === 'form' || initialMode === 'add') return 'form';
  if (initialMode === 'list') return 'list';
  if (initialMode === 'bulk_import') return 'bulk_import';
  if (initialMode === 'promote') return 'promote';
  if (initialMode === 'withdrawal') return 'withdrawal';
  return 'profile';
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  masters,
  sessionId,
  initialMode,
  initialPrintMode,
  navTick = 0,
  onOpenReportCard,
  onOpenFeeReceipt,
  onBack,
}) => {
  const defaultClassId =
    masters?.classes?.find((c: any) => c.code === 'X')?.id ||
    masters?.classes?.[12]?.id ||
    masters?.classes?.[8]?.id ||
    masters?.classes?.[0]?.id ||
    '';

  const [students, setStudents] = useState<Student[]>([]);
  const [classId, setClassId] = useState<string>(defaultClassId ? String(defaultClassId) : '');
  const [sectionId, setSectionId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('Active');
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [mode, setMode] = useState<StudentViewMode>(() => resolveInitialMode(initialMode, initialPrintMode));
  const [profileTab, setProfileTab] = useState<ProfileSubTab>('profile');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  const [historyDocs, setHistoryDocs] = useState<{
    history: any[];
    documents: any[];
    attendance: { workingDays: number; presentDays: number; absentDays: number; leaveDays: number; percentage: number };
  }>({
    history: [],
    documents: [],
    attendance: { workingDays: 0, presentDays: 0, absentDays: 0, leaveDays: 0, percentage: 0 },
  });
  const [studentAcademic, setStudentAcademic] = useState<any>(null);
  const [studentFeeInfo, setStudentFeeInfo] = useState<{ summary: any; transactions: any[] }>({ summary: null, transactions: [] });
  const [newDoc, setNewDoc] = useState({ docType: 'Aadhaar / ID', docName: '' });

  // Bulk import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importLoading, setImportLoading] = useState(false);
  const [importStats, setImportStats] = useState<{ total: number; classes: Record<string, number> } | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const buildEmptyForm = (): any => ({
    admissionNo: '',
    rollNo: 0,
    name: '',
    fatherName: '',
    motherName: '',
    dob: '2013-01-01',
    gender: 'Male',
    classId: Number(classId) || masters?.classes?.[8]?.id || masters?.classes?.[0]?.id || 1,
    sectionId: Number(sectionId) || '',
    category: 'General',
    religion: '',
    bloodGroup: '',
    aadhaarNo: '',
    studentMobile: '',
    parentMobile: '',
    motherMobile: '',
    email: '',
    address: '',
    village: 'Barapura',
    district: 'Pilibhit',
    state: 'Uttar Pradesh',
    pinCode: '262121',
    admissionDate: new Date().toISOString().slice(0, 10),
    previousSchool: '',
    lastClass: '',
    previousResult: 'Pass',
    streamGroup: '',
    house: 'Sahibzada Ajit Singh House',
    transport: 'No',
    scholarship: '',
    remarks: '',
    photoData: '',
    status: 'Active',
    excludedSubjectIds: [] as number[],
  });
  const [form, setForm] = useState<any>(() => buildEmptyForm());

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [promoTarget, setPromoTarget] = useState({
    targetSessionId: sessionId,
    targetClassId: masters?.classes?.[9]?.id || masters?.classes?.[0]?.id || 1,
    targetSectionId: '',
  });

  const [withdrawReason, setWithdrawReason] = useState('Parent Transfer');
  const [withdrawDate, setWithdrawDate] = useState(new Date().toISOString().slice(0, 10));
  const [withdrawAction, setWithdrawAction] = useState<'Transferred' | 'Withdrawn' | 'Inactive'>('Transferred');

  useEffect(() => {
    const resolved = resolveInitialMode(initialMode, initialPrintMode);
    if (resolved === 'form') {
      setForm(buildEmptyForm());
    }
    setMode(resolved);
    setMsg('');
    setErr('');
  }, [initialMode, initialPrintMode, navTick]);

  const sectionsFor = (cId: number | string) =>
    (masters?.sections || []).filter((s: any) => s.classId === Number(cId));

  useEffect(() => {
    if (classId && sectionId) {
      const valid = sectionsFor(classId).some((s: any) => String(s.id) === sectionId);
      if (!valid) setSectionId('');
    }
  }, [classId, masters]);

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length === 0) return;
    if (classId && !activeCls.some((c: any) => String(c.id) === classId)) {
      setClassId('');
      setSectionId('');
    }
    if (!activeCls.some((c: any) => c.id === Number(promoTarget.targetClassId))) {
      setPromoTarget((prev) => ({ ...prev, targetClassId: activeCls[0].id, targetSectionId: '' }));
    }
    if (!form.id && !activeCls.some((c: any) => c.id === Number(form.classId))) {
      const firstClsId = activeCls[0].id;
      const firstSecId = sectionsFor(firstClsId)[0]?.id || '';
      setForm((prev: any) => ({ ...prev, classId: firstClsId, sectionId: firstSecId }));
    }
  }, [masters]);

  const loadStudentDetails = async (stu: Student) => {
    try {
      const [hd, prog, sumList, txns] = await Promise.all([
        erpRpc<any>('students:history', { studentId: stu.id, sessionId }),
        erpRpc<any>('results:studentProgress', { sessionId, studentId: stu.id }).catch(() => null),
        erpRpc<any[]>('fees:summary', { sessionId, classId: stu.classId, sectionId: stu.sectionId }).catch(() => []),
        erpRpc<any[]>('fees:transactions', { sessionId, studentId: stu.id }).catch(() => []),
      ]);
      setHistoryDocs({
        history: hd?.history || [],
        documents: hd?.documents || [],
        attendance: hd?.attendance || { workingDays: 0, presentDays: 0, absentDays: 0, leaveDays: 0, percentage: 0 },
      });
      setStudentAcademic(prog);
      const matchedSum = (sumList || []).find((x: any) => x.studentId === stu.id) || null;
      setStudentFeeInfo({ summary: matchedSum, transactions: txns || [] });
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const loadStudents = async () => {
    setErr('');
    try {
      const list = await erpRpc<Student[]>('students:list', {
        sessionId,
        classId: classId ? Number(classId) : undefined,
        sectionId: sectionId ? Number(sectionId) : undefined,
        status: statusFilter,
        search,
      });
      setStudents(list);
      if (list.length > 0) {
        const keep = selectedStudent ? list.find((s) => s.id === selectedStudent.id) : null;
        const target = keep || list[0];
        setSelectedStudent(target);
        loadStudentDetails(target);
      } else {
        setSelectedStudent(null);
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadStudents();
  }, [sessionId, classId, sectionId, statusFilter, search]);

  useEffect(() => {
    if (form.classId && !form.sectionId) {
      const secs = sectionsFor(form.classId);
      if (secs[0]) setForm((f: any) => ({ ...f, sectionId: secs[0].id }));
    }
  }, [form.classId]);

  const selectStudentForProfile = (st: Student, targetTab: ProfileSubTab = 'profile') => {
    setSelectedStudent(st);
    setProfileTab(targetTab);
    setMode('profile');
    loadStudentDetails(st);
  };

  const openEditForm = async (stu: Student) => {
    setForm({ ...stu, excludedSubjectIds: [] });
    setMode('form');
    setMsg('');
    setErr('');
    try {
      const ch = await erpRpc<{ excludedByStudent: Record<number, number[]> }>('students:subjectChoices', {
        sessionId,
        studentId: stu.id,
      });
      const excluded = ch?.excludedByStudent?.[stu.id] || [];
      setForm((prev: any) => (prev.id === stu.id ? { ...prev, excludedSubjectIds: excluded } : prev));
    } catch {
      // Keep default empty exclusions if lookup fails
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const secId = form.sectionId || sectionsFor(form.classId)[0]?.id;
      const saved = await erpRpc<Student>('students:save', {
        ...form,
        sessionId,
        classId: Number(form.classId),
        sectionId: Number(secId),
        rollNo: form.rollNo ? Number(form.rollNo) : undefined,
        excludedSubjectIds: Array.isArray(form.excludedSubjectIds) ? form.excludedSubjectIds : [],
      });
      setMsg('Student record saved successfully.');
      setSelectedStudent(saved);
      setMode('profile');
      loadStudents();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedStudent) return;
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc<{ mode: string; message: string }>('students:delete', {
        studentId: selectedStudent.id,
      });
      setMsg(res.message);
      setSelectedStudent(null);
      await loadStudents();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleExecuteBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc<{ deleted: number; archived: number; total: number; message: string }>(
        'students:bulkDelete',
        { studentIds: selectedIds }
      );
      setMsg(res.message);
      setSelectedIds([]);
      setDeleteConfirmOpen(false);
      await loadStudents();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleQuickPhotoUpload = async (file?: File) => {
    if (!file || !selectedStudent) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const updated = await erpRpc<Student>('students:save', {
          ...selectedStudent,
          photoData: String(reader.result || ''),
        });
        setSelectedStudent(updated);
        setMsg(`Photograph updated for ${updated.name}.`);
        loadStudents();
      } catch (e: any) {
        setErr(e.message);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRecalculateRolls = async () => {
    if (!classId || !sectionId) {
      setErr('Please select both Class and Section to recalculate alphabetical Roll Numbers.');
      return;
    }
    setErr('');
    setMsg('');
    try {
      const res = await erpRpc('students:recalculateRoll', {
        sessionId,
        classId: Number(classId),
        sectionId: Number(sectionId),
      });
      setMsg(`Alphabetical roll numbers recalculated for ${res.updated} students starting from 1.`);
      loadStudents();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      students.map((s) => ({
        Student_ID: s.studentCode,
        Admission_No: s.admissionNo,
        Roll_No: s.rollNo,
        Student_Name: s.name,
        Father_Name: s.fatherName,
        Mother_Name: s.motherName,
        DOB: s.dob,
        Gender: s.gender,
        Class: s.className,
        Section: s.sectionName,
        Category: s.category,
        Parent_Mobile: s.parentMobile,
        Village: s.village,
        District: s.district,
        House: s.house,
        Status: s.status,
      })),
      'SGTB_Students_Register.xlsx',
      'Students'
    );
  };

  const handleSelectImportFile = async (file?: File) => {
    if (!file) return;
    setImportFile(file);
    setMsg('');
    setErr('');
    try {
      const rows = await parseExcelOrCsvFile(file);
      if (rows.length === 0) {
        setErr('No readable student records found in the selected Excel file.');
        setImportRows([]);
        setImportStats(null);
        return;
      }
      setImportRows(rows);
      const counts: Record<string, number> = {};
      rows.forEach((r) => {
        const clsPart = String(r.Class || r.class || r['Class Name'] || r.className || r._sheetName || 'Default Class').trim();
        const streamPart = String(r.Stream || r.stream || r.Branch || r.Group || '').trim();
        const c = streamPart && !clsPart.toLowerCase().includes(streamPart.toLowerCase()) ? `${clsPart} (${streamPart})` : clsPart;
        counts[c] = (counts[c] || 0) + 1;
      });
      setImportStats({ total: rows.length, classes: counts });
    } catch (e: any) {
      setErr('Failed to read file: ' + e.message);
      setImportRows([]);
      setImportStats(null);
    }
  };

  const handleExecuteBulkImport = async () => {
    if (importRows.length === 0) return;
    setImportLoading(true);
    setMsg('');
    setErr('');
    try {
      const defCls = Number(classId || masters?.classes?.[8]?.id || masters?.classes?.[0]?.id);
      const defSec = Number(sectionId || sectionsFor(defCls)[0]?.id || masters?.sections?.[0]?.id);
      const res = await erpRpc('students:bulkImport', {
        rows: importRows,
        sessionId,
        defaultClassId: defCls,
        defaultSectionId: defSec,
      });

      const breakdownSummary = res.classBreakdown && Object.keys(res.classBreakdown).length > 0
        ? Object.entries(res.classBreakdown).map(([c, n]) => `${c}: ${n}`).join(', ')
        : '';

      setMsg(
        `Imported ${res.imported} students across all classes! ${breakdownSummary ? `(${breakdownSummary})` : ''}${
          res.errors?.length ? ` · Warnings: ${res.errors.slice(0, 5).join('; ')}` : ''
        }`
      );
      setImportRows([]);
      setImportStats(null);
      setImportFile(null);
      setMode('list');
      loadStudents();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setImportLoading(false);
    }
  };

  const handlePromote = async () => {
    if (selectedIds.length === 0) {
      setErr('Select at least one student to promote.');
      return;
    }
    const targetSecId = Number(promoTarget.targetSectionId || sectionsFor(promoTarget.targetClassId)[0]?.id);
    if (!targetSecId) {
      setErr('Select a target section.');
      return;
    }
    try {
      const res = await erpRpc('students:promote', {
        studentIds: selectedIds,
        targetSessionId: Number(promoTarget.targetSessionId),
        targetClassId: Number(promoTarget.targetClassId),
        targetSectionId: targetSecId,
      });
      setMsg(`Promoted ${res.promoted} students.`);
      setSelectedIds([]);
      setMode('list');
      loadStudents();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const profile = masters?.profile;
  const sessionName = masters?.sessions?.find((s: any) => s.id === sessionId)?.name || '2026–2027';

  const modeHeading =
    mode === 'profile'
      ? 'Student Management - Student Profile'
      : mode === 'form'
      ? form.id
        ? `Edit Student Profile — ${form.name}`
        : 'Student Management - Add Student'
      : mode === 'list'
      ? 'Student Management - Student Directory'
      : mode === 'bulk_import'
      ? 'Student Management - Bulk Import (Excel / CSV)'
      : mode === 'promote'
      ? 'Student Management - Student Promotion'
      : mode === 'withdrawal'
      ? 'Student Management - Student Withdrawal'
      : mode === 'idcard_print'
      ? 'Student Management - Student ID Cards'
      : mode === 'tc_print'
      ? 'Student Management - Transfer Certificate'
      : mode === 'admission_form_print'
      ? 'Student Management - Admission Form'
      : 'Student Management - Admission Register';

  const att = historyDocs.attendance;
  const fullAddress =
    selectedStudent?.address ||
    [selectedStudent?.village, selectedStudent?.district, selectedStudent?.state, selectedStudent?.pinCode]
      .filter(Boolean)
      .join(', ') ||
    '—';

  return (
    <div className="space-y-3">
      {/* Hidden photo upload input for Quick Action -> Update Photo */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleQuickPhotoUpload(f);
          e.target.value = '';
        }}
      />

      {/* Exact Top Header Strip matching Screenshot 1 */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 pb-1 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#EBF2FC] border border-[#BFDBFE] text-[#0B2347] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 text-[#0B57D0]" />
          </div>
          <h2 className="text-base sm:text-xl font-extrabold text-[#0B1F3A] tracking-tight truncate">
            {modeHeading}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setForm(buildEmptyForm());
              setMode('form');
              setMsg('');
              setErr('');
            }}
            className="px-3 py-1.5 bg-[#0B57D0] hover:bg-[#0846AD] text-white font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Student</span>
          </button>

          {selectedStudent && (
            <button
              type="button"
              onClick={() => openEditForm(selectedStudent)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-[#BFDBFE] text-[#0B1F3A] font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5 text-[#0B57D0]" />
              <span>Edit</span>
            </button>
          )}

          {selectedStudent && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="px-3 py-1.5 bg-white hover:bg-red-50 border border-red-200 text-red-700 font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-600" />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (mode !== 'profile') {
                setMode('profile');
              } else if (onBack) {
                onBack();
              } else {
                setMode('list');
              }
            }}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#0B1F3A] font-semibold rounded-lg flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="no-print p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {err && (
        <div className="no-print p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')} className="text-red-700 hover:text-red-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== PROFILE MODE (EXACT ATTACHMENT 1) ==================== */}
      {mode === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* LEFT DIRECTORY SIDEBAR PANEL */}
          <div className="no-print lg:col-span-3 bg-[#F3F6FB] border border-[#D4E0EE] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A]">
              <Search className="w-3.5 h-3.5 text-[#0B57D0]" />
              <span>Search Student</span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Name / Adm. No. / Roll No."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B57D0]"
              />
            </div>

            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-5">
                <label className="block text-[11px] font-bold text-[#0B1F3A] mb-0.5">Class</label>
                <select
                  aria-label="Class"
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSectionId('');
                  }}
                  className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">All</option>
                  {(masters?.classes || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.code || c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-4">
                <label className="block text-[11px] font-bold text-[#0B1F3A] mb-0.5">Section</label>
                <select
                  aria-label="Section"
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">All</option>
                  {sectionsFor(classId).map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-3">
                <button
                  type="button"
                  onClick={loadStudents}
                  title="Search Students"
                  className="w-full py-1.5 bg-[#0B57D0] hover:bg-[#0846AD] text-white rounded-lg flex items-center justify-center shadow-xs"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[470px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#0B2347] text-white sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-2.5 text-center w-16 border-r border-white/15 font-bold">Roll No.</th>
                      <th className="py-2 px-3 text-left font-bold">Student Name</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => {
                      const isActive = selectedStudent?.id === st.id;
                      return (
                        <tr
                          key={st.id}
                          onClick={() => selectStudentForProfile(st, profileTab)}
                          className={`cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#FCE89C] text-[#0B1F3A] font-bold'
                              : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <td className="py-2 px-2.5 text-center font-mono tabular-nums border-r border-slate-100 font-bold">
                            {String(st.rollNo).padStart(2, '0')}
                          </td>
                          <td className="py-2 px-3 truncate max-w-[160px]">{st.name}</td>
                        </tr>
                      );
                    })}
                    {students.length === 0 && (
                      <tr>
                        <td colSpan={2} className="py-6 text-center text-slate-400">
                          No students found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* RIGHT PROFILE WORKSPACE */}
          <div className="lg:col-span-9 space-y-3 min-w-0">
            {!selectedStudent ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-[#0B1F3A]">Select a student to view profile</p>
                <p className="text-xs text-slate-500">
                  Choose a student from the left directory or adjust your Class / Section filters.
                </p>
              </div>
            ) : (
              <>
                {/* 1. TOP STUDENT IDENTITY CARD */}
                <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-3.5 flex flex-col sm:flex-row gap-3.5 items-stretch shadow-2xs">
                  {/* Passport Portrait */}
                  <div className="w-28 h-32 sm:w-32 sm:h-36 rounded-lg border border-slate-300 bg-slate-100 overflow-hidden shrink-0 mx-auto sm:mx-0 flex flex-col items-center justify-center relative group">
                    {selectedStudent.photoData ? (
                      <img
                        src={selectedStudent.photoData}
                        alt={selectedStudent.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                        <User className="w-11 h-11 text-slate-300" />
                        <span className="text-[10px] font-semibold mt-1 text-slate-500">
                          {selectedStudent.studentCode}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="no-print absolute bottom-1 right-1 p-1 rounded-md bg-white/90 border border-slate-300 text-[#0B2347] opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Update Photo"
                    >
                      <Camera className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Right Banner + Details */}
                  <div className="flex-1 min-w-0 space-y-2">
                    {/* Navy Identity Header Strip */}
                    <div className="bg-[#0B2347] text-white rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                        <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                          {selectedStudent.name}
                        </h3>
                        <span className="px-3 py-0.5 rounded-full bg-gradient-to-r from-[#F5C542] to-[#E0AC28] text-[#0B1F3A] text-xs font-extrabold font-mono tabular-nums">
                          Roll No. : {String(selectedStudent.rollNo).padStart(2, '0')}
                        </span>
                        <span className="text-xs font-semibold text-slate-100 font-mono tabular-nums">
                          Admission No. : {selectedStudent.admissionNo || selectedStudent.studentCode}
                        </span>
                      </div>

                      <span
                        className={`px-3 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1 ${
                          selectedStudent.status === 'Active'
                            ? 'bg-[#16A34A] text-white'
                            : selectedStudent.status === 'Transferred'
                            ? 'bg-amber-500 text-[#0B1F3A]'
                            : 'bg-red-600 text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{selectedStudent.status}</span>
                      </span>
                    </div>

                    {/* Two-Column Identity Details */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 text-xs">
                      <div className="divide-y divide-slate-100">
                        <div className="py-1 flex items-center gap-2">
                          <GraduationCap className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Class</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A] truncate">
                            {selectedStudent.className?.replace(/^Class\s+/i, '') || '—'}
                          </span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <UserCheck className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Section</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{selectedStudent.sectionName}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Date of Birth</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{formatPrettyDate(selectedStudent.dob)}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Gender</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{selectedStudent.gender}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <Droplets className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Blood Group</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{selectedStudent.bloodGroup || '—'}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Category</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{selectedStudent.category || 'General'}</span>
                        </div>
                      </div>

                      <div className="divide-y divide-slate-100">
                        <div className="py-1 flex items-center gap-2">
                          <CalendarCheck className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Admission Date</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{formatPrettyDate(selectedStudent.admissionDate)}</span>
                        </div>
                        <div className="py-1 flex items-start gap-2">
                          <Home className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0 mt-0.5" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Address</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A] leading-snug">{fullAddress}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Religion</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A]">{selectedStudent.religion || '—'}</span>
                        </div>
                        <div className="py-1 flex items-center gap-2">
                          <IdCard className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                          <span className="w-28 text-slate-600 font-semibold shrink-0">Aadhaar No.</span>
                          <span className="text-slate-400">:</span>
                          <span className="font-bold text-[#0B1F3A] font-mono tabular-nums">
                            {selectedStudent.aadhaarNo || '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. 6-TAB BAR */}
                <div className="no-print grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                  {[
                    { id: 'profile', label: 'Student Profile', icon: User },
                    { id: 'academic', label: 'Academic Record', icon: BookOpen },
                    { id: 'attendance', label: 'Attendance', icon: ClipboardList },
                    { id: 'fees', label: 'Fee Details', icon: CreditCard },
                    { id: 'documents', label: 'Documents', icon: FolderOpen },
                    { id: 'history', label: 'History', icon: History },
                  ].map((tab) => {
                    const TabIcon = tab.icon;
                    const active = profileTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setProfileTab(tab.id as ProfileSubTab)}
                        className={`px-3 py-2 rounded-lg text-xs flex items-center justify-center gap-1.5 border transition-colors ${
                          active
                            ? 'bg-[#0B2347] text-white border-[#0B2347] font-bold shadow-xs'
                            : 'bg-white text-[#0B1F3A] border-slate-300 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <TabIcon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#F4C44E]' : 'text-[#0B57D0]'}`} />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* 3. PROFILE TAB -> EXACT 3-COLUMN BENTO FROM ATTACHMENT 1 */}
                {profileTab === 'profile' && (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
                    {/* COLUMN 1: Parent/Guardian Details + Admission Information */}
                    <div className="md:col-span-5 space-y-3 flex flex-col">
                      <div className="border border-[#E5C25C] rounded-xl overflow-hidden bg-white shadow-2xs">
                        <div className="bg-gradient-to-r from-[#F9E08D] to-[#F4CC58] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] flex items-center gap-2 border-b border-[#E5C25C]">
                          <GraduationCap className="w-4 h-4 text-[#0B2347]" />
                          <span>Parent / Guardian Details</span>
                        </div>
                        <div className="px-3.5 py-1.5 divide-y divide-slate-100 text-xs">
                          <div className="py-1.5 flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Father&apos;s Name</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">{selectedStudent.fatherName || '—'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Mother&apos;s Name</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">{selectedStudent.motherName || '—'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Father&apos;s Mobile</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] font-mono tabular-nums">
                              {selectedStudent.parentMobile || '—'}
                            </span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Mother&apos;s Mobile</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] font-mono tabular-nums">
                              {selectedStudent.motherMobile || selectedStudent.studentMobile || '—'}
                            </span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-[#1D5FC7] shrink-0" />
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Email</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">{selectedStudent.email || '—'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="border border-[#E5C25C] rounded-xl overflow-hidden bg-white shadow-2xs flex-1">
                        <div className="bg-gradient-to-r from-[#F9E08D] to-[#F4CC58] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] flex items-center gap-2 border-b border-[#E5C25C]">
                          <FileText className="w-4 h-4 text-[#0B2347]" />
                          <span>Admission Information</span>
                        </div>
                        <div className="px-3.5 py-1.5 divide-y divide-slate-100 text-xs">
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Previous School</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">
                              {selectedStudent.previousSchool || profile?.shortName || 'S.G.T.B. Platinum School'}
                            </span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Last Class</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A]">{selectedStudent.lastClass || '—'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Previous Result</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A]">{selectedStudent.previousResult || 'Pass'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-28 text-slate-600 font-semibold shrink-0">Stream / Group</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A]">{selectedStudent.streamGroup || '—'}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* COLUMN 2: Attendance Summary + Other Information */}
                    <div className="md:col-span-4 space-y-3 flex flex-col">
                      <div className="border border-[#E5C25C] rounded-xl overflow-hidden bg-white shadow-2xs">
                        <div className="bg-gradient-to-r from-[#F9E08D] to-[#F4CC58] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] flex items-center gap-2 border-b border-[#E5C25C]">
                          <CalendarCheck className="w-4 h-4 text-[#0B2347]" />
                          <span className="truncate">Attendance Summary (Session {sessionName})</span>
                        </div>
                        <div className="p-2.5 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="bg-[#DCFCE7] border border-[#86EFAC] rounded-lg py-2 px-1.5 text-center">
                              <div className="w-5 h-5 rounded-full bg-[#16A34A] text-white flex items-center justify-center mx-auto mb-1">
                                <Check className="w-3 h-3" />
                              </div>
                              <p className="text-base font-extrabold text-[#14532D] font-mono tabular-nums leading-tight">
                                {String(att.presentDays).padStart(2, '0')}
                              </p>
                              <p className="text-[10px] font-semibold text-[#166534]">Present</p>
                            </div>

                            <div className="bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg py-2 px-1.5 text-center">
                              <div className="w-5 h-5 rounded-full bg-[#DC2626] text-white flex items-center justify-center mx-auto mb-1">
                                <X className="w-3 h-3" />
                              </div>
                              <p className="text-base font-extrabold text-[#7F1D1D] font-mono tabular-nums leading-tight">
                                {String(att.absentDays).padStart(2, '0')}
                              </p>
                              <p className="text-[10px] font-semibold text-[#991B1B]">Absent</p>
                            </div>

                            <div className="bg-[#DBEAFE] border border-[#93C5FD] rounded-lg py-2 px-1.5 text-center">
                              <div className="w-5 h-5 rounded-full bg-[#2563EB] text-white flex items-center justify-center mx-auto mb-1">
                                <Minus className="w-3 h-3" />
                              </div>
                              <p className="text-base font-extrabold text-[#1E3A8A] font-mono tabular-nums leading-tight">
                                {String(att.leaveDays).padStart(2, '0')}
                              </p>
                              <p className="text-[10px] font-semibold text-[#1D4ED8]">Leave</p>
                            </div>

                            <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg py-2 px-1.5 text-center">
                              <div className="w-5 h-5 rounded-md bg-[#F59E0B] text-white flex items-center justify-center mx-auto mb-1">
                                <Calendar className="w-3 h-3" />
                              </div>
                              <p className="text-base font-extrabold text-[#78350F] font-mono tabular-nums leading-tight">
                                {String(att.workingDays).padStart(2, '0')}
                              </p>
                              <p className="text-[10px] font-semibold text-[#92400E] leading-tight">Working Days</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-2">
                            <div className="col-span-7 bg-[#EEF4FC] border border-[#BFDBFE] rounded-lg px-2.5 py-2 flex items-center justify-center text-center text-[11px] font-bold text-[#0B1F3A]">
                              Attendance Percentage
                            </div>
                            <div className="col-span-5 bg-[#DCFCE7] border border-[#86EFAC] rounded-lg px-2.5 py-2 flex items-center justify-center text-sm font-extrabold text-[#15803D] font-mono tabular-nums">
                              {att.workingDays > 0 ? `${Number(att.percentage || 0).toFixed(1)} %` : '—'}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="border border-[#E5C25C] rounded-xl overflow-hidden bg-white shadow-2xs flex-1">
                        <div className="bg-gradient-to-r from-[#F9E08D] to-[#F4CC58] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] flex items-center gap-2 border-b border-[#E5C25C]">
                          <Info className="w-4 h-4 text-[#0B2347]" />
                          <span>Other Information</span>
                        </div>
                        <div className="px-3.5 py-1.5 divide-y divide-slate-100 text-xs">
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-24 text-slate-600 font-semibold shrink-0">House</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">{selectedStudent.house || '—'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-24 text-slate-600 font-semibold shrink-0">Transport</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A]">{selectedStudent.transport || 'No'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-24 text-slate-600 font-semibold shrink-0">Scholarship</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A]">{selectedStudent.scholarship || '—'}</span>
                          </div>
                          <div className="py-1.5 flex items-center gap-2">
                            <span className="w-24 text-slate-600 font-semibold shrink-0">Remarks</span>
                            <span className="text-slate-400">:</span>
                            <span className="font-bold text-[#0B1F3A] truncate">{selectedStudent.remarks || '—'}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* COLUMN 3: Quick Actions */}
                    <div className="md:col-span-3">
                      <div className="border border-[#E5C25C] rounded-xl overflow-hidden bg-white shadow-2xs h-full flex flex-col">
                        <div className="bg-gradient-to-r from-[#F9E08D] to-[#F4CC58] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] flex items-center gap-2 border-b border-[#E5C25C]">
                          <Zap className="w-4 h-4 text-[#0B2347]" />
                          <span>Quick Actions</span>
                        </div>
                        <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                          {[
                            {
                              label: 'Print ID Card',
                              icon: IdCard,
                              onClick: () => setMode('idcard_print'),
                            },
                            {
                              label: 'Admission Form',
                              icon: FileText,
                              onClick: () => setMode('admission_form_print'),
                            },
                            {
                              label: 'Transfer Certificate',
                              icon: Award,
                              onClick: () => setMode('tc_print'),
                            },
                            {
                              label: 'Student Report',
                              icon: BookOpen,
                              onClick: () => setProfileTab('academic'),
                            },
                            {
                              label: 'Generate Report Card',
                              icon: FileCheck,
                              onClick: () => {
                                if (onOpenReportCard) {
                                  onOpenReportCard(selectedStudent.id, selectedStudent.classId, selectedStudent.sectionId);
                                } else {
                                  setProfileTab('academic');
                                }
                              },
                            },
                            {
                              label: 'Fee Receipt',
                              icon: Receipt,
                              onClick: () => {
                                if (onOpenFeeReceipt) {
                                  onOpenFeeReceipt(selectedStudent.id);
                                } else {
                                  setProfileTab('fees');
                                }
                              },
                            },
                            {
                              label: 'View Documents',
                              icon: FolderOpen,
                              onClick: () => setProfileTab('documents'),
                            },
                            {
                              label: 'Update Photo',
                              icon: Camera,
                              onClick: () => photoInputRef.current?.click(),
                            },
                          ].map((act) => {
                            const ActIcon = act.icon;
                            return (
                              <button
                                key={act.label}
                                type="button"
                                onClick={act.onClick}
                                className="w-full px-3 py-2 bg-white hover:bg-[#EEF4FC] border border-slate-200 hover:border-[#93C5FD] rounded-lg text-xs font-bold text-[#0B1F3A] flex items-center gap-2.5 transition-colors text-left"
                              >
                                <ActIcon className="w-4 h-4 text-[#0B57D0] shrink-0" />
                                <span className="truncate">{act.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-TAB: ACADEMIC RECORD */}
                {profileTab === 'academic' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#0B1F3A]">
                        Academic Performance — {selectedStudent.name} ({sessionName})
                      </h4>
                      {onOpenReportCard && (
                        <button
                          type="button"
                          onClick={() => onOpenReportCard(selectedStudent.id, selectedStudent.classId, selectedStudent.sectionId)}
                          className="px-3 py-1.5 bg-[#0B2347] text-white text-xs font-bold rounded-lg flex items-center gap-1.5"
                        >
                          <FileCheck className="w-3.5 h-3.5 text-[#F4C44E]" /> Open Official Report Card
                        </button>
                      )}
                    </div>

                    {studentAcademic?.examSeries?.length ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border border-slate-200">
                          <thead className="bg-[#0B2347] text-white">
                            <tr>
                              <th className="py-2 px-3 text-left">Examination</th>
                              <th className="py-2 px-3 text-right">Marks Obtained</th>
                              <th className="py-2 px-3 text-right">Max Marks</th>
                              <th className="py-2 px-3 text-right">Percentage</th>
                              <th className="py-2 px-3 text-center">Grade</th>
                              <th className="py-2 px-3 text-center">Class Rank</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {studentAcademic.examSeries.map((ex: any) => (
                              <tr key={ex.examId} className="hover:bg-slate-50">
                                <td className="py-2 px-3 font-semibold">{ex.examName}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">{ex.totalObtained}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">{ex.totalMax}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{Number(ex.percentage || 0).toFixed(1)}%</td>
                                <td className="py-2 px-3 text-center font-bold text-[#0B2347]">{ex.grade || '—'}</td>
                                <td className="py-2 px-3 text-center font-mono tabular-nums">{ex.rank ? `#${ex.rank}` : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No marks recorded for this student in {sessionName}.</p>
                    )}
                  </div>
                )}

                {/* SUB-TAB: ATTENDANCE DETAILS */}
                {profileTab === 'attendance' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <h4 className="text-sm font-bold text-[#0B1F3A]">
                      Session Attendance Summary ({sessionName})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-xs">
                      <div className="p-3 rounded-lg bg-[#DCFCE7] border border-[#86EFAC]">
                        <p className="text-lg font-extrabold text-[#14532D] font-mono tabular-nums">{att.presentDays}</p>
                        <p className="font-semibold text-[#166534]">Present Days</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#FEE2E2] border border-[#FCA5A5]">
                        <p className="text-lg font-extrabold text-[#7F1D1D] font-mono tabular-nums">{att.absentDays}</p>
                        <p className="font-semibold text-[#991B1B]">Absent Days</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#DBEAFE] border border-[#93C5FD]">
                        <p className="text-lg font-extrabold text-[#1E3A8A] font-mono tabular-nums">{att.leaveDays}</p>
                        <p className="font-semibold text-[#1D4ED8]">Leave Days</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#FEF3C7] border border-[#FCD34D]">
                        <p className="text-lg font-extrabold text-[#78350F] font-mono tabular-nums">{att.workingDays}</p>
                        <p className="font-semibold text-[#92400E]">Working Days</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#EEF4FC] border border-[#BFDBFE]">
                        <p className="text-lg font-extrabold text-[#0B2347] font-mono tabular-nums">{Number(att.percentage || 0).toFixed(1)}%</p>
                        <p className="font-semibold text-[#0B57D0]">Attendance %</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-TAB: FEE DETAILS */}
                {profileTab === 'fees' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#0B1F3A]">
                        Fee Summary & Payment Receipts — {selectedStudent.name}
                      </h4>
                      {onOpenFeeReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenFeeReceipt(selectedStudent.id)}
                          className="px-3 py-1.5 bg-[#0B2347] text-white text-xs font-bold rounded-lg flex items-center gap-1.5"
                        >
                          <Receipt className="w-3.5 h-3.5 text-[#F4C44E]" /> Open in Fees & Accounting
                        </button>
                      )}
                    </div>

                    {studentFeeInfo.summary && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-[#EEF4FC] border border-[#BFDBFE]">
                          <p className="text-slate-600">Annual Fee Structure</p>
                          <p className="text-base font-extrabold text-[#0B1F3A] font-mono tabular-nums">
                            ₹{Number(studentFeeInfo.summary.expectedTotal).toLocaleString('en-IN')}
                          </p>
                        </div>
                        <div className="p-3 rounded-lg bg-[#DCFCE7] border border-[#86EFAC]">
                          <p className="text-[#166534]">Total Fee Paid</p>
                          <p className="text-base font-extrabold text-[#15803D] font-mono tabular-nums">
                            ₹{Number(studentFeeInfo.summary.totalPaid).toLocaleString('en-IN')}
                          </p>
                        </div>
                        <div className="p-3 rounded-lg bg-[#FEF3C7] border border-[#FCD34D]">
                          <p className="text-[#92400E]">Outstanding Balance</p>
                          <p className="text-base font-extrabold text-[#B45309] font-mono tabular-nums">
                            ₹{Number(studentFeeInfo.summary.balanceDue).toLocaleString('en-IN')}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border border-slate-200">
                        <thead className="bg-[#0B2347] text-white">
                          <tr>
                            <th className="py-2 px-3 text-left">Receipt No.</th>
                            <th className="py-2 px-3 text-left">Date</th>
                            <th className="py-2 px-3 text-left">Month / Period</th>
                            <th className="py-2 px-3 text-left">Mode</th>
                            <th className="py-2 px-3 text-right">Net Paid (₹)</th>
                            <th className="py-2 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentFeeInfo.transactions.map((t: any) => (
                            <tr key={t.id}>
                              <td className="py-2 px-3 font-mono font-semibold">{t.receiptNo}</td>
                              <td className="py-2 px-3 font-mono">{t.paymentDate}</td>
                              <td className="py-2 px-3">{t.monthLabel}</td>
                              <td className="py-2 px-3">{t.paymentMode}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                                ₹{Number(t.netPaid).toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    t.status === 'Posted'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-red-100 text-red-700'
                                  }`}
                                >
                                  {t.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {studentFeeInfo.transactions.length === 0 && (
                            <tr>
                              <td colSpan={6} className="py-6 text-center text-slate-400">
                                No fee receipts recorded yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* SUB-TAB: DOCUMENTS */}
                {profileTab === 'documents' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <h4 className="text-sm font-bold text-[#0B1F3A]">Student Documents & Verification</h4>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <input
                        placeholder="Document Type (e.g. Birth Certificate, Aadhaar)"
                        value={newDoc.docType}
                        onChange={(e) => setNewDoc({ ...newDoc, docType: e.target.value })}
                        className="px-3 py-1.5 border border-slate-300 rounded-lg w-full sm:w-56"
                      />
                      <input
                        placeholder="Document Reference / File Note"
                        value={newDoc.docName}
                        onChange={(e) => setNewDoc({ ...newDoc, docName: e.target.value })}
                        className="px-3 py-1.5 border border-slate-300 rounded-lg flex-1 min-w-[200px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!newDoc.docName.trim()) return;
                          try {
                            await erpRpc('students:addDoc', { studentId: selectedStudent.id, ...newDoc, verified: 1 });
                            setNewDoc({ docType: 'Aadhaar / ID', docName: '' });
                            loadStudentDetails(selectedStudent);
                          } catch (e: any) {
                            setErr(e.message);
                          }
                        }}
                        className="px-3.5 py-1.5 bg-[#0B2347] text-white font-bold rounded-lg"
                      >
                        Add Document
                      </button>
                    </div>
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                      {historyDocs.documents.map((d) => (
                        <li key={d.id} className="flex items-center justify-between px-3 py-2">
                          <span>
                            <strong>{d.docType}:</strong> {d.docName}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                            {d.verified ? 'Verified' : 'Pending'}
                          </span>
                        </li>
                      ))}
                      {historyDocs.documents.length === 0 && (
                        <li className="px-3 py-5 text-center text-slate-400">No documents attached yet.</li>
                      )}
                    </ul>
                  </div>
                )}

                {/* SUB-TAB: HISTORY & WITHDRAWAL */}
                {profileTab === 'history' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#0B1F3A]">Student Audit History & TC Issuance</h4>
                      <button
                        type="button"
                        onClick={() => openPrintPreview({ title: `Student Profile — ${selectedStudent.name}`, landscape: false, suggestedFileName: `${selectedStudent.studentCode}_Profile.pdf` })}
                        className="px-3 py-1 bg-[#F4C44E] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Print Preview Profile
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <input
                        value={withdrawReason}
                        onChange={(e) => setWithdrawReason(e.target.value)}
                        placeholder="Reason for Transfer / Withdrawal"
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg flex-1 min-w-[200px]"
                      />
                      <input
                        type="date"
                        value={withdrawDate}
                        onChange={(e) => setWithdrawDate(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await erpRpc('students:withdraw', {
                              studentId: selectedStudent.id,
                              action: 'Transferred',
                              reason: withdrawReason,
                              date: withdrawDate,
                            });
                            setMsg('Student marked as Transferred & TC issued.');
                            loadStudents();
                          } catch (e: any) {
                            setErr(e.message);
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-700 text-white font-bold rounded-lg"
                      >
                        Issue Transfer Certificate
                      </button>
                    </div>
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-52 overflow-y-auto">
                      {historyDocs.history.map((h) => (
                        <li key={h.id} className="px-3 py-2 flex flex-wrap justify-between gap-2">
                          <span>
                            <strong className="text-[#0B2347]">{h.eventType}:</strong> {h.details}
                          </span>
                          <span className="text-slate-500 font-mono">
                            {h.performedBy} · {String(h.createdAt || '').slice(0, 10)}
                          </span>
                        </li>
                      ))}
                      {historyDocs.history.length === 0 && (
                        <li className="px-3 py-5 text-center text-slate-400">No history events recorded.</li>
                      )}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== LIST MODE (STUDENT REGISTER TABLE) ==================== */}
      {mode === 'list' && (
        <div className="space-y-3">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, ID, roll, father, mobile..."
                  className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg w-56"
                />
              </div>
              <select
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSectionId('');
                }}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Classes</option>
                {(masters?.classes || []).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Sections</option>
                {sectionsFor(classId).map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.className} - {s.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Active">Active</option>
                <option value="Transferred">Transferred (TC)</option>
                <option value="Withdrawn">Withdrawn</option>
                <option value="ALL">All Statuses</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={handleRecalculateRolls}
                className="px-3 py-1.5 border border-slate-300 font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <ArrowUpDown className="w-3.5 h-3.5" /> Recalculate Roll No
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3 py-1.5 border border-slate-300 font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel
              </button>
              <button
                type="button"
                onClick={() => setMode('register_print')}
                className="px-3 py-1.5 border border-slate-300 font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print Register
              </button>
              <button
                type="button"
                onClick={() => setMode('idcard_print')}
                className="px-3 py-1.5 border border-slate-300 font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <BadgeCheck className="w-3.5 h-3.5" /> ID Cards
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-[#0B1F3A]">Student Directory · {students.length} records</span>
              <span className="text-slate-500">Click any student row to open full Student Profile</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0B2347] text-white">
                  <tr>
                    <th className="py-2 px-3 text-left">Student ID</th>
                    <th className="py-2 px-3 text-right">Roll</th>
                    <th className="py-2 px-3 text-left">Student Name</th>
                    <th className="py-2 px-3 text-left">Father Name</th>
                    <th className="py-2 px-3 text-left">Class</th>
                    <th className="py-2 px-3 text-left">DOB</th>
                    <th className="py-2 px-3 text-left">Parent Mobile</th>
                    <th className="py-2 px-3 text-left">Village</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((st) => (
                    <tr
                      key={st.id}
                      onClick={() => selectStudentForProfile(st, 'profile')}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2 px-3 font-mono text-slate-600">{st.studentCode}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                        {String(st.rollNo).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900">{st.name}</td>
                      <td className="py-2 px-3 text-slate-700">{st.fatherName}</td>
                      <td className="py-2 px-3">{st.className}-{st.sectionName}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-600">{st.dob}</td>
                      <td className="py-2 px-3 font-mono tabular-nums">{st.parentMobile}</td>
                      <td className="py-2 px-3 text-slate-600">{st.village}</td>
                      <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => selectStudentForProfile(st, 'profile')} className="font-semibold text-[#0B57D0] hover:underline">
                          Profile
                        </button>
                        <button
                          onClick={() => openEditForm(st)}
                          className="font-semibold text-[#A67C24] hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setSelectedStudent(st);
                            setMode('tc_print');
                          }}
                          className="font-semibold text-slate-600 hover:underline"
                        >
                          TC
                        </button>
                      </td>
                    </tr>
                  ))}
                  {students.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No students match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADD / EDIT FORM MODE ==================== */}
      {mode === 'form' && (
        <form onSubmit={handleSaveStudent} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-base font-bold text-[#0B1F3A]">
              {form.id ? `Edit Student — ${form.studentCode}` : 'New Student Admission'}
            </h3>
            <button type="button" onClick={() => setMode('profile')} className="text-xs font-semibold text-slate-600 hover:underline">
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Student Name *</label>
              <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Father Name *</label>
              <input required value={form.fatherName || ''} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mother Name</label>
              <input value={form.motherName || ''} onChange={(e) => setForm({ ...form, motherName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Date of Birth *</label>
              <input type="date" required value={form.dob || ''} onChange={(e) => setForm({ ...form, dob: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Class *</label>
              <select
                value={form.classId}
                onChange={(e) => {
                  const cid = Number(e.target.value);
                  const firstSec = sectionsFor(cid)[0]?.id || '';
                  setForm({ ...form, classId: cid, sectionId: firstSec, excludedSubjectIds: [] });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {(masters?.classes || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Section *</label>
              <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                {sectionsFor(form.classId).map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Roll Number (0 = Auto)</label>
              <input type="number" min={0} value={form.rollNo ?? 0} onChange={(e) => setForm({ ...form, rollNo: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Admission No</label>
              <input value={form.admissionNo || ''} onChange={(e) => setForm({ ...form, admissionNo: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Gender</label>
              <select value={form.gender || 'Male'} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Blood Group</label>
              <input value={form.bloodGroup || ''} placeholder="e.g. B+, O+" onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select value={form.category || 'General'} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                {(masters?.meta || []).filter((m: any) => m.masterType === 'category').map((m: any) => (
                  <option key={m.id} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Religion</label>
              <input value={form.religion || ''} placeholder="e.g. Sikh, Hindu, Muslim" onChange={(e) => setForm({ ...form, religion: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Father&apos;s Mobile *</label>
              <input required value={form.parentMobile || ''} onChange={(e) => setForm({ ...form, parentMobile: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mother&apos;s Mobile</label>
              <input value={form.motherMobile || ''} onChange={(e) => setForm({ ...form, motherMobile: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Email</label>
              <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Aadhaar No.</label>
              <input value={form.aadhaarNo || ''} placeholder="XXXX XXXX 1234" onChange={(e) => setForm({ ...form, aadhaarNo: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Admission Date</label>
              <input type="date" value={form.admissionDate || ''} onChange={(e) => setForm({ ...form, admissionDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Previous School</label>
              <input value={form.previousSchool || ''} onChange={(e) => setForm({ ...form, previousSchool: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Last Class</label>
              <input value={form.lastClass || ''} onChange={(e) => setForm({ ...form, lastClass: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Previous Result</label>
              <input value={form.previousResult || ''} onChange={(e) => setForm({ ...form, previousResult: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Stream / Group</label>
              <input value={form.streamGroup || ''} onChange={(e) => setForm({ ...form, streamGroup: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">House</label>
              <select value={form.house || ''} onChange={(e) => setForm({ ...form, house: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                {(masters?.meta || []).filter((m: any) => m.masterType === 'house').map((m: any) => (
                  <option key={m.id} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Transport</label>
              <select value={form.transport || 'No'} onChange={(e) => setForm({ ...form, transport: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                <option value="No">No</option>
                <option value="School Bus">School Bus</option>
                <option value="School Van">School Van</option>
                <option value="Self / Parent">Self / Parent</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Scholarship</label>
              <input value={form.scholarship || ''} onChange={(e) => setForm({ ...form, scholarship: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold mb-1">Address</label>
              <input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Remarks</label>
              <input value={form.remarks || ''} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Photograph</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const r = new FileReader();
                  r.onload = () => setForm({ ...form, photoData: String(r.result || '') });
                  r.readAsDataURL(file);
                }}
                className="w-full text-xs"
              />
            </div>
          </div>

          {/* Student Subject Choice (e.g. Class 11 & 12 Science: Mathematics vs Biology) */}
          {(() => {
            const classAllocs = (masters?.allocations || []).filter(
              (a: any) => a.classId === Number(form.classId) && a.isActive
            );
            if (classAllocs.length === 0) return null;
            const excluded: number[] = Array.isArray(form.excludedSubjectIds) ? form.excludedSubjectIds : [];
            const mathAlloc = classAllocs.find(
              (a: any) =>
                String(a.subjectCode || '').toUpperCase() === 'MATH' ||
                /math/i.test(String(a.subjectName || ''))
            );
            const bioAlloc = classAllocs.find(
              (a: any) =>
                String(a.subjectCode || '').toUpperCase() === 'BIO' ||
                /bio/i.test(String(a.subjectName || ''))
            );
            const hasMathBioPair = Boolean(mathAlloc && bioAlloc);

            const toggleSubject = (subId: number) => {
              const next = excluded.includes(subId)
                ? excluded.filter((id) => id !== subId)
                : [...excluded, subId];
              setForm({ ...form, excludedSubjectIds: next });
            };

            const applySciencePreset = (preset: 'PCM' | 'PCB' | 'PCMB') => {
              if (!mathAlloc || !bioAlloc) return;
              const base = excluded.filter((id) => id !== mathAlloc.subjectId && id !== bioAlloc.subjectId);
              if (preset === 'PCM') {
                setForm({
                  ...form,
                  excludedSubjectIds: [...base, bioAlloc.subjectId],
                  streamGroup: 'PCM (Mathematics)',
                });
              } else if (preset === 'PCB') {
                setForm({
                  ...form,
                  excludedSubjectIds: [...base, mathAlloc.subjectId],
                  streamGroup: 'PCB (Biology)',
                });
              } else {
                setForm({
                  ...form,
                  excludedSubjectIds: base,
                  streamGroup: 'PCMB (Maths + Biology)',
                });
              }
            };

            return (
              <div className="border border-[#C6D5E8] rounded-xl bg-[#F8FBFF] p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-[#0B2347] flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-[#0B57D0]" />
                      <span>Student Subjects &amp; Elective Choice (Maths / Biology)</span>
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Uncheck any optional subject this student does not study. Unchecked subjects are excluded from Marks Entry, Report Card, and Percentage.
                    </p>
                  </div>
                  {hasMathBioPair && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applySciencePreset('PCM')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                          excluded.includes(bioAlloc.subjectId) && !excluded.includes(mathAlloc.subjectId)
                            ? 'bg-[#0B2347] text-[#F4C44E] border-[#0B2347]'
                            : 'bg-white text-[#0B1F3A] border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        PCM (Maths)
                      </button>
                      <button
                        type="button"
                        onClick={() => applySciencePreset('PCB')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                          excluded.includes(mathAlloc.subjectId) && !excluded.includes(bioAlloc.subjectId)
                            ? 'bg-[#0B2347] text-[#F4C44E] border-[#0B2347]'
                            : 'bg-white text-[#0B1F3A] border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        PCB (Biology)
                      </button>
                      <button
                        type="button"
                        onClick={() => applySciencePreset('PCMB')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                          !excluded.includes(mathAlloc.subjectId) && !excluded.includes(bioAlloc.subjectId)
                            ? 'bg-[#0B2347] text-[#F4C44E] border-[#0B2347]'
                            : 'bg-white text-[#0B1F3A] border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        PCMB (Both)
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {classAllocs.map((a: any) => {
                    const checked = !excluded.includes(a.subjectId);
                    const isOpt = Boolean(a.isOptional) || /math|bio/i.test(String(a.subjectName || ''));
                    return (
                      <label
                        key={a.subjectId}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer font-semibold transition-colors ${
                          checked
                            ? isOpt
                              ? 'bg-[#FFF7DC] border-[#D4A43C] text-[#0B1F3A]'
                              : 'bg-white border-[#9AB4D4] text-[#0B1F3A]'
                            : 'bg-slate-100 border-slate-300 text-slate-400 line-through'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSubject(a.subjectId)}
                        />
                        <span>{a.subjectName}</span>
                        {a.isOptional ? (
                          <span className="text-[9px] font-bold px-1 rounded bg-[#0B2347] text-[#F4C44E]">Choice</span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="flex gap-2 pt-2">
            <button type="submit" className="px-5 py-2 bg-[#0B2347] text-white text-xs font-bold rounded-lg hover:bg-[#132D52]">
              Save Student Record
            </button>
          </div>
        </form>
      )}

      {/* ==================== BULK IMPORT MODE ==================== */}
      {mode === 'bulk_import' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-5 text-xs shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
              <span>Bulk Import Students Across All Classes (from Excel / CSV)</span>
            </div>
            <button
              type="button"
              onClick={() => { setMode('list'); setImportRows([]); setImportStats(null); }}
              className="px-2.5 py-1 text-slate-500 hover:text-slate-800 font-semibold"
            >
              Cancel
            </button>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 space-y-2 text-slate-700">
            <p className="font-semibold text-blue-900">
              💡 Multi-Class Excel Import Supported:
            </p>
            <p className="leading-relaxed">
              You can import students for <strong>ANY or ALL classes (Classes 6 to 12)</strong> in a single spreadsheet! Simply specify the class name in the <strong>Class</strong> column (or create separate sheet tabs per class).
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="font-semibold text-slate-800 text-[11px] mr-1">Accepted Class Names:</span>
              {['Class VI / 6 / 6th', 'Class VII / 7 / 7th', 'Class VIII / 8', 'Class IX / 9', 'Class X / 10', '11 Science / XI-SCI', '11 Commerce', '11 Humanities', '12 Science', '12 Commerce', '12 Humanities'].map((tag) => (
                <span key={tag} className="px-2 py-0.5 bg-white border border-blue-200 rounded text-[11px] font-mono text-blue-800">
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div>
              <label className="block font-semibold mb-1 text-slate-700">Default Class (if blank in Excel row)</label>
              <select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(''); }} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1 text-slate-700">Default Section (if blank in Excel row)</label>
              <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {sectionsFor(classId).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          {/* Download Templates */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700">Download Excel Templates:</label>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  exportRowsToExcel(
                    [
                      {
                        Class: '6-A',
                        Roll_No: 1,
                        Student_Name: 'AAYAT RAZA',
                        Father_Name: 'MOEEB MALIK',
                        Mother_Name: 'ASMA KHATOON',
                        DOB: '1/12/2014',
                      },
                      {
                        Class: '6-A',
                        Roll_No: 2,
                        Student_Name: 'ADITYA',
                        Father_Name: 'RAJA KUMAR GUPTA',
                        Mother_Name: 'KALPNA DEVI',
                        DOB: '11/25/2016',
                      },
                      {
                        Class: '6-A',
                        Roll_No: 3,
                        Student_Name: 'ALFAHAD HASAN',
                        Father_Name: 'SHAMSHUL QAMAR',
                        Mother_Name: 'FARAH NAZ',
                        DOB: '8/16/2014',
                      },
                      {
                        Class: '6-B',
                        Roll_No: 1,
                        Student_Name: 'AHMAD RAZA',
                        Father_Name: 'MOHD SHAKIR',
                        Mother_Name: 'HUSNARA',
                        DOB: '9/5/2014',
                      },
                      {
                        Class: '6-B',
                        Roll_No: 2,
                        Student_Name: 'AKSHAT VERMA',
                        Father_Name: 'RAMKISHAN',
                        Mother_Name: 'GUDIYA RANI',
                        DOB: '8/5/2013',
                      },
                    ],
                    'CENTRAL_STUDENT_MASTER_DATABASE_TEMPLATE.xlsx',
                    'Student_Master_Database'
                  );
                }}
                className="px-3.5 py-2 bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold rounded-lg hover:bg-emerald-100 flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                <span>Download Central Student Master Template (Excel)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  exportRowsToExcel(
                    [
                      {
                        Roll_No: '',
                        Student_Name: '',
                        Father_Name: '',
                        Mother_Name: '',
                        Class: '',
                        Section: '',
                        DOB: '',
                        Gender: '',
                        Category: '',
                        Parent_Mobile: '',
                        Village: '',
                        Admission_No: '',
                      },
                    ],
                    'SGTB_Blank_Student_Import_Template.xlsx',
                    'Blank_Template'
                  );
                }}
                className="px-3.5 py-2 bg-white border border-slate-300 text-slate-800 font-bold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-4 h-4 text-slate-600" />
                <span>Download Blank Excel Template</span>
              </button>
            </div>
          </div>

          {/* Select File */}
          <div className="pt-2">
            <label className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B2347] text-white font-bold rounded-lg cursor-pointer hover:bg-[#132D52] shadow-sm">
              <Upload className="w-4 h-4 text-[#F4C44E]" />
              <span>{importFile ? 'Choose Different File' : 'Select Excel / CSV File to Import'}</span>
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => handleSelectImportFile(e.target.files?.[0])} />
            </label>
            {importFile && (
              <span className="ml-3 text-slate-600 font-semibold font-mono">
                {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
              </span>
            )}
          </div>

          {/* File Preview Card */}
          {importStats && (
            <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div>
                  <h4 className="font-bold text-sm text-[#0B1F3A]">
                    Spreadsheet Preview · {importStats.total} Students Detected
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Verify detected classes below before confirming import:
                  </p>
                </div>
                <button
                  type="button"
                  disabled={importLoading}
                  onClick={handleExecuteBulkImport}
                  className="px-5 py-2 bg-emerald-700 text-white font-bold rounded-lg hover:bg-emerald-800 disabled:opacity-50 flex items-center gap-1.5 shadow"
                >
                  <Upload className="w-4 h-4 text-white" />
                  <span>{importLoading ? 'Importing Students...' : `Confirm & Import ${importStats.total} Students`}</span>
                </button>
              </div>

              {/* Class Breakdown Badges */}
              <div>
                <span className="font-semibold text-slate-700 text-[11px] block mb-1">Detected Classes Breakdown:</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(importStats.classes).map(([cName, count]) => (
                    <span key={cName} className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800 shadow-xs">
                      <strong>{cName}</strong>: {count} students
                    </span>
                  ))}
                </div>
              </div>

              {/* First 5 rows table preview */}
              <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table className="w-full text-[11px]">
                  <thead className="bg-[#0B1F3A] text-white">
                    <tr>
                      <th className="py-1 px-2 text-left">#</th>
                      <th className="py-1 px-2 text-left">Student Name</th>
                      <th className="py-1 px-2 text-left">Father Name</th>
                      <th className="py-1 px-2 text-left">Class</th>
                      <th className="py-1 px-2 text-left">Section</th>
                      <th className="py-1 px-2 text-left">Mobile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.slice(0, 5).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-1 px-2 font-mono text-slate-500">{i + 1}</td>
                        <td className="py-1 px-2 font-semibold text-slate-900">
                          {r.Student_Name || r.studentName || r.name || r['Student Name']}
                        </td>
                        <td className="py-1 px-2 text-slate-700">
                          {r.Father_Name || r.fatherName || r.father || r['Father Name']}
                        </td>
                        <td className="py-1 px-2 font-mono font-bold text-blue-800">
                          {r.Class || r.class || r.className || r._sheetName || 'Default'}
                        </td>
                        <td className="py-1 px-2 font-mono">
                          {r.Section || r.section || r.sectionName || 'A'}
                        </td>
                        <td className="py-1 px-2 text-slate-600">
                          {r.Parent_Mobile || r.parentMobile || r.Mobile || r.phone || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {importRows.length > 5 && (
                  <div className="p-2 text-center text-[10px] text-slate-500 bg-slate-50 border-t border-slate-100">
                    ...and {importRows.length - 5} more student rows in file
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== PROMOTION MODE ==================== */}
      {mode === 'promote' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">Student Class Promotion</h3>
              <p className="text-xs text-slate-500">Select students below and promote them to the target session, class, and section.</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs items-end">
              <select value={promoTarget.targetSessionId} onChange={(e) => setPromoTarget({ ...promoTarget, targetSessionId: Number(e.target.value) })} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                {(masters?.sessions || []).map((s: any) => <option key={s.id} value={s.id}>Session: {s.name}</option>)}
              </select>
              <select value={promoTarget.targetClassId} onChange={(e) => setPromoTarget({ ...promoTarget, targetClassId: Number(e.target.value), targetSectionId: '' })} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>To Class: {c.name}</option>)}
              </select>
              <select value={promoTarget.targetSectionId} onChange={(e) => setPromoTarget({ ...promoTarget, targetSectionId: e.target.value })} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                <option value="">Target Section</option>
                {sectionsFor(promoTarget.targetClassId).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button onClick={handlePromote} className="px-3.5 py-1.5 bg-[#0B2347] text-white font-semibold rounded-lg">
                Promote Selected ({selectedIds.length})
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B2347] text-white">
                <tr>
                  <th className="py-2 px-3 text-left">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === students.length && students.length > 0}
                      onChange={(e) => setSelectedIds(e.target.checked ? students.map((s) => s.id) : [])}
                    />
                  </th>
                  <th className="py-2 px-3 text-left">Student ID</th>
                  <th className="py-2 px-3 text-left">Name</th>
                  <th className="py-2 px-3 text-left">Current Class</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((st) => (
                  <tr key={st.id}>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(st.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                          )
                        }
                      />
                    </td>
                    <td className="py-2 px-3 font-mono">{st.studentCode}</td>
                    <td className="py-2 px-3 font-medium">{st.name}</td>
                    <td className="py-2 px-3">{st.className}-{st.sectionName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== WITHDRAWAL MODE ==================== */}
      {mode === 'withdrawal' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 max-w-2xl space-y-4 text-xs">
          <h3 className="text-base font-bold text-[#0B1F3A]">Student Withdrawal / TC Processing</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Student</label>
              <select
                value={selectedStudent?.id || ''}
                onChange={(e) => {
                  const found = students.find((s) => s.id === Number(e.target.value));
                  if (found) setSelectedStudent(found);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.className}-{s.sectionName} · Roll {s.rollNo})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Action</label>
              <select
                value={withdrawAction}
                onChange={(e) => setWithdrawAction(e.target.value as any)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="Transferred">Transferred (Issue TC)</option>
                <option value="Withdrawn">Withdrawn</option>
                <option value="Inactive">Mark Inactive</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Effective Date</label>
              <input type="date" value={withdrawDate} onChange={(e) => setWithdrawDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason *</label>
              <input value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <button
            type="button"
            disabled={!selectedStudent}
            onClick={async () => {
              if (!selectedStudent) return;
              try {
                await erpRpc('students:withdraw', {
                  studentId: selectedStudent.id,
                  action: withdrawAction,
                  reason: withdrawReason,
                  date: withdrawDate,
                });
                setMsg(`Processed ${withdrawAction} for ${selectedStudent.name}.`);
                loadStudents();
              } catch (e: any) {
                setErr(e.message);
              }
            }}
            className="px-4 py-2 bg-red-700 text-white font-bold rounded-lg hover:bg-red-800"
          >
            Confirm {withdrawAction}
          </button>
        </div>
      )}

      {/* ==================== PRINTABLE STUDENT REGISTER ==================== */}
      {mode === 'register_print' && (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <button onClick={() => setMode('profile')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">← Back to Profile</button>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => openPrintPreview({ title: 'Student Admission Register', landscape: true, suggestedFileName: 'SGTB_Student_Register.pdf' })}
                className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Print Preview</span>
              </button>
              <button onClick={() => exportPrintPdf({ landscape: true, suggestedFileName: 'SGTB_Student_Register.pdf' })} className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Export A4 Landscape PDF</span>
              </button>
            </div>
          </div>
          <div className="bg-white border border-slate-300 p-4 sm:p-6 print:p-6 rounded-xl">
            <div className="flex flex-col sm:flex-row print:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#0B1F3A] pb-3 mb-4">
              <div className="flex items-center gap-3">
                <SchoolCrest size={48} logoData={profile?.logoData} />
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                  <p className="text-xs text-slate-600">{profile?.address}</p>
                </div>
              </div>
              <div className="text-left sm:text-right print:text-right text-xs">
                <p className="font-bold text-[#0B1F3A]">STUDENT ADMISSION REGISTER</p>
                <p>Session: {sessionName} · Date: {new Date().toLocaleDateString('en-IN')}</p>
              </div>
            </div>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-[11px] border border-slate-300">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="py-1.5 px-2 text-left">Student ID</th>
                    <th className="py-1.5 px-2 text-center">Roll</th>
                    <th className="py-1.5 px-2 text-left">Student Name</th>
                    <th className="py-1.5 px-2 text-left">Father Name</th>
                    <th className="py-1.5 px-2 text-left">Class-Sec</th>
                    <th className="py-1.5 px-2 text-left">DOB</th>
                    <th className="py-1.5 px-2 text-left">Category</th>
                    <th className="py-1.5 px-2 text-left">Mobile</th>
                    <th className="py-1.5 px-2 text-left">Village</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((st) => (
                    <tr key={st.id}>
                      <td className="py-1.5 px-2 font-mono">{st.studentCode}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{st.rollNo}</td>
                      <td className="py-1.5 px-2 font-semibold">{st.name}</td>
                      <td className="py-1.5 px-2">{st.fatherName}</td>
                      <td className="py-1.5 px-2">{st.className}-{st.sectionName}</td>
                      <td className="py-1.5 px-2 font-mono">{st.dob}</td>
                      <td className="py-1.5 px-2">{st.category}</td>
                      <td className="py-1.5 px-2 font-mono">{st.parentMobile}</td>
                      <td className="py-1.5 px-2">{st.village}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PRINTABLE STUDENT ID CARDS ==================== */}
      {mode === 'idcard_print' && (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <button onClick={() => setMode('profile')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">← Back to Profile</button>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => openPrintPreview({ title: 'Student ID Cards', landscape: false, suggestedFileName: 'SGTB_Student_ID_Cards.pdf' })}
                className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Print Preview</span>
              </button>
              <button onClick={() => exportPrintPdf({ suggestedFileName: 'SGTB_Student_ID_Cards.pdf' })} className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Export ID Cards</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {students.map((st) => (
              <div key={st.id} className="bg-white border-2 border-[#0B1F3A] rounded-lg overflow-hidden print-avoid-break">
                <div className="bg-[#0B1F3A] text-white px-3 py-2 flex items-center gap-2 border-b-2 border-[#C89B3C]">
                  <SchoolCrest size={32} logoData={profile?.logoData} />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold leading-tight truncate">{profile?.schoolName}</p>
                    <p className="text-[9px] text-[#DCB860] truncate">Barapura, Pilibhit · Session {sessionName}</p>
                  </div>
                </div>
                <div className="p-3 flex gap-3 items-center text-[11px]">
                  {st.photoData ? (
                    <img src={st.photoData} alt={st.name} className="w-16 h-20 object-cover border border-slate-300 rounded shrink-0" />
                  ) : (
                    <div className="w-16 h-20 bg-slate-100 border border-slate-300 rounded flex items-center justify-center text-[9px] text-slate-400 shrink-0">
                      PHOTO
                    </div>
                  )}
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <p className="font-bold text-[#0B1F3A] text-xs truncate">{st.name}</p>
                    <p className="text-slate-600 truncate">S/o D/o: {st.fatherName}</p>
                    <p className="font-semibold">Class: {st.className}-{st.sectionName} · Roll: {st.rollNo}</p>
                    <p className="font-mono text-[10px]">ID: {st.studentCode} · DOB: {st.dob}</p>
                    <p className="font-mono text-[10px]">Mob: {st.parentMobile}</p>
                  </div>
                </div>
                <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex justify-between text-[9px] text-slate-600">
                  <span>{st.house}</span>
                  <span className="font-semibold text-[#0B1F3A]">Principal Signature</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== PRINTABLE ADMISSION FORM ==================== */}
      {mode === 'admission_form_print' && (
        selectedStudent ? (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <button type="button" onClick={() => setMode('profile')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">← Back to Profile</button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openPrintPreview({ title: `Admission Form — ${selectedStudent.name}`, landscape: false, suggestedFileName: `Admission_Form_${selectedStudent.studentCode}.pdf` })}
                className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button
                type="button"
                onClick={() => exportPrintPdf({ suggestedFileName: `Admission_Form_${selectedStudent.studentCode}.pdf` })}
                className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print / Export PDF
              </button>
            </div>
          </div>
          <div className="bg-white border-2 border-[#0B1F3A] p-6 max-w-[210mm] mx-auto space-y-4">
            <div className="flex items-center justify-between border-b-2 border-[#C89B3C] pb-3">
              <div className="flex items-center gap-3">
                <SchoolCrest size={54} logoData={profile?.logoData} />
                <div>
                  <h2 className="text-lg font-extrabold text-[#0B1F3A]">{profile?.schoolName}</h2>
                  <p className="text-xs text-slate-600">{profile?.address}</p>
                  <p className="text-xs font-bold text-[#A67C24] mt-1">STUDENT ADMISSION FORM · SESSION {sessionName}</p>
                </div>
              </div>
              {selectedStudent.photoData && (
                <img src={selectedStudent.photoData} alt={selectedStudent.name} className="w-20 h-24 object-cover border border-slate-300 rounded" />
              )}
            </div>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs border border-slate-300">
                <tbody className="divide-y divide-slate-200">
                  <tr><td className="py-2 px-3 font-semibold w-1/3">Admission No / Student ID</td><td className="py-2 px-3 font-mono font-bold">{selectedStudent.admissionNo || selectedStudent.studentCode}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Student Name</td><td className="py-2 px-3 font-bold">{selectedStudent.name}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Class / Section / Roll No.</td><td className="py-2 px-3">{selectedStudent.className} - {selectedStudent.sectionName} (Roll {String(selectedStudent.rollNo).padStart(2, '0')})</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Date of Birth</td><td className="py-2 px-3">{formatPrettyDate(selectedStudent.dob)}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Gender / Blood Group / Category</td><td className="py-2 px-3">{selectedStudent.gender} / {selectedStudent.bloodGroup || '—'} / {selectedStudent.category}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Father&apos;s Name & Mobile</td><td className="py-2 px-3">{selectedStudent.fatherName} ({selectedStudent.parentMobile})</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Mother&apos;s Name & Mobile</td><td className="py-2 px-3">{selectedStudent.motherName || '—'} ({selectedStudent.motherMobile || '—'})</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Residential Address</td><td className="py-2 px-3">{fullAddress}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">Previous School / Last Class</td><td className="py-2 px-3">{selectedStudent.previousSchool || '—'} · {selectedStudent.lastClass || '—'}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="flex justify-between pt-8 text-xs font-semibold text-[#0B1F3A]">
              <span>Parent / Guardian Signature</span>
              <span>Admission In-Charge</span>
              <span>Principal Signature & Seal</span>
            </div>
          </div>
        </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-xs text-slate-600">Select a student from Profile or Student Directory first to print their Admission Form.</p>
            <button type="button" onClick={() => setMode('profile')} className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg">
              Go to Student Profile
            </button>
          </div>
        )
      )}

      {/* ==================== PRINTABLE TRANSFER CERTIFICATE ==================== */}
      {mode === 'tc_print' && (
        selectedStudent ? (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setMode('profile')} className="text-xs font-semibold text-[#0B1F3A] hover:underline">← Back to Profile</button>
              <select
                value={selectedStudent.id}
                onChange={(e) => {
                  const found = students.find((s) => s.id === Number(e.target.value));
                  if (found) setSelectedStudent(found);
                }}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.className}-{s.sectionName})</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openPrintPreview({ title: `Transfer Certificate — ${selectedStudent.name}`, landscape: false, suggestedFileName: `TC_${selectedStudent.studentCode}.pdf` })}
                className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Print Preview</span>
              </button>
              <button type="button" onClick={() => exportPrintPdf({ suggestedFileName: `TC_${selectedStudent.studentCode}.pdf` })} className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Export TC PDF</span>
              </button>
            </div>
          </div>
          <div className="bg-white border-2 border-[#0B1F3A] p-4 sm:p-8 print:p-8 max-w-[210mm] mx-auto">
            <div className="flex flex-col sm:flex-row print:flex-row items-center justify-between gap-2 border-b-2 border-[#C89B3C] pb-4 mb-6">
              <SchoolCrest size={60} logoData={profile?.logoData} />
              <div className="text-center flex-1 px-2 sm:px-4 print:px-4">
                <h2 className="text-base sm:text-xl print:text-xl font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                <p className="text-xs text-slate-600">{profile?.address}</p>
                <p className="text-xs text-slate-500">Affiliation No: {profile?.affiliationNo} · UDISE: {profile?.udiseCode}</p>
                <p className="text-sm font-bold text-[#A67C24] mt-2 tracking-wide">TRANSFER CERTIFICATE</p>
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-xs font-mono mb-4">
              <span>TC No: {selectedStudent.tcNumber || `TC/2026/${selectedStudent.id}`}</span>
              <span>Student ID: {selectedStudent.studentCode}</span>
              <span>Admission No: {selectedStudent.admissionNo || '—'}</span>
            </div>
            <div className="overflow-x-auto print:overflow-visible mb-10">
              <table className="w-full text-xs border border-slate-300">
                <tbody className="divide-y divide-slate-200">
                  <tr><td className="py-2 px-3 w-1/2 font-semibold">1. Name of Student</td><td className="py-2 px-3 font-bold">{selectedStudent.name}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">2. Father&apos;s Name</td><td className="py-2 px-3">{selectedStudent.fatherName}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">3. Mother&apos;s Name</td><td className="py-2 px-3">{selectedStudent.motherName || '—'}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">4. Date of Birth (as per Admission Register)</td><td className="py-2 px-3 font-mono">{selectedStudent.dob}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">5. Category</td><td className="py-2 px-3">{selectedStudent.category}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">6. Date of First Admission</td><td className="py-2 px-3 font-mono">{selectedStudent.admissionDate}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">7. Class in which student last studied</td><td className="py-2 px-3">{selectedStudent.className} ({selectedStudent.sectionName})</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">8. Academic Session</td><td className="py-2 px-3">{sessionName}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">9. Reason for leaving</td><td className="py-2 px-3">{selectedStudent.withdrawalReason || 'Parent Request'}</td></tr>
                  <tr><td className="py-2 px-3 font-semibold">10. General Conduct</td><td className="py-2 px-3">Good</td></tr>
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-between gap-3 pt-10 text-xs font-semibold text-[#0B1F3A]">
              <span>Date of Issue: {selectedStudent.tcDate || new Date().toLocaleDateString('en-IN')}</span>
              <span>Class Teacher</span>
              <span>Principal Signature & Seal</span>
            </div>
          </div>
        </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-xs text-slate-600">No active student found for the selected filter. Pick a student from Profile or Directory to generate a Transfer Certificate.</p>
            <div className="flex items-center justify-center gap-2">
              <button type="button" onClick={() => { setClassId(''); setSectionId(''); setStatusFilter(''); }} className="px-4 py-1.5 border border-slate-300 text-[#0B1F3A] text-xs font-semibold rounded-lg hover:bg-slate-50">
                Show All Students
              </button>
              <button type="button" onClick={() => setMode('profile')} className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg">
                Back to Profile
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
};
