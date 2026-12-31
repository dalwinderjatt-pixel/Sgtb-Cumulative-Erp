import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  CalendarDays,
  ClipboardList,
  ClipboardPaste,
  Download,
  Eye,
  FileSpreadsheet,
  LayoutGrid,
  Lock,
  MessageSquare,
  PenLine,
  Printer,
  RotateCcw,
  Save,
  Search,
  TrendingUp,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  filterExamsForClass,
  getConsolidatedExamLabel,
  getExamScopeLabel,
  isBoardClass10Or12,
  isPreboardExam,
  pickEquivalentExamId,
  shortExamCodeLabel,
} from '../../shared/config/exams';
import { erpRpc, onDataChanged } from '../services/apiClient';
import {
  exportMultiSheetExcel,
  exportPrintPdf,
  exportRowsToExcel,
  openPrintPreview,
  printDocument,
  parseExcelOrCsvFile,
  parseExcelRawSheets,
  parseExcelWorkbookBySheet,
  RawExcelSheet,
} from '../utils/excel';
import { StackedCategoryBarChart, VerticalBarChart } from './Charts';
import { PreboardReportCard } from './PreboardReportCard';
import { SchoolCampusVisual, SchoolCrest } from './SchoolCrest';

interface AcademicsViewProps {
  masters: any;
  sessionId: number;
  initialSubTab?: 'marks' | 'report_card' | 'cumulative' | 'merit' | 'blank_slip' | 'progress' | 'remedial';
  initialStudentId?: number | null;
  initialClassId?: number | null;
  initialSectionId?: number | null;
  navTick?: number;
  onSessionChange?: (sessionId: number) => void;
  onSubTabChange?: (subTab: string) => void;
}

export const AcademicsView: React.FC<AcademicsViewProps> = ({
  masters,
  sessionId,
  initialSubTab = 'marks',
  initialStudentId = null,
  initialClassId = null,
  initialSectionId = null,
  navTick = 0,
  onSessionChange,
  onSubTabChange,
}) => {
  const [subTab, setSubTab] = useState(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navTick]);

  useEffect(() => {
    onSubTabChange?.(subTab);
  }, [subTab]);

  const [classId, setClassId] = useState<number>(initialClassId || masters?.classes?.[12]?.id || masters?.classes?.[8]?.id || masters?.classes?.[0]?.id || 1);
  const [sectionId, setSectionId] = useState<number>(initialSectionId || 0);
  const [examId, setExamId] = useState<number>(masters?.exams?.[1]?.id || masters?.exams?.[0]?.id || 1);
  const [marksEntryMode, setMarksEntryMode] = useState<'SINGLE' | 'TWO_EXAMS'>('SINGLE');
  const [exam2Id, setExam2Id] = useState<number>(() => {
    const examsList = masters?.exams || [];
    const firstId = examsList[1]?.id || examsList[0]?.id || 1;
    const second = examsList.find((e: any) => e.id !== firstId);
    return second?.id || firstId;
  });
  const [subjectId, setSubjectId] = useState<number>(0);

  useEffect(() => {
    if (initialClassId) setClassId(initialClassId);
    if (initialSectionId) setSectionId(initialSectionId);
  }, [initialClassId, initialSectionId]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const activeClasses = masters?.classes || [];
  const selectedClassObj = activeClasses.find((c: any) => c.id === classId) || null;
  const activeExamsAll: any[] = (masters?.exams || []).filter((e: any) => e.isActive !== 0);
  const classExams: any[] = filterExamsForClass(activeExamsAll, selectedClassObj);
  const sections = (masters?.sections || []).filter((s: any) => s.classId === classId);
  const allocatedSubjects = (masters?.allocations || []).filter((a: any) => a.classId === classId && a.isActive);

  useEffect(() => {
    if (classExams.length === 0) return;
    if (!classExams.some((e: any) => e.id === examId)) {
      const eq = pickEquivalentExamId(examId, activeExamsAll, selectedClassObj);
      if (eq) setExamId(eq);
    }
    if (classExams.length >= 2 && (!exam2Id || exam2Id === examId || !classExams.some((e: any) => e.id === exam2Id))) {
      const remaining = classExams.filter((e: any) => e.id !== examId);
      const eq2 = remaining.length > 0 ? pickEquivalentExamId(exam2Id, remaining, selectedClassObj) : 0;
      if (eq2) setExam2Id(eq2);
    }
  }, [classId, examId, masters?.exams]);

  useEffect(() => {
    if (activeClasses.length > 0 && !activeClasses.some((c: any) => c.id === classId)) {
      setClassId(activeClasses[0].id);
    }
  }, [masters]);

  useEffect(() => {
    if (sections.length === 0) {
      if (sectionId !== 0) setSectionId(0);
    } else if (!sections.some((s: any) => s.id === sectionId)) {
      setSectionId(sections[0].id);
    }
  }, [classId, masters]);

  useEffect(() => {
    if (allocatedSubjects.length > 0 && !allocatedSubjects.some((a: any) => a.subjectId === subjectId)) {
      setSubjectId(allocatedSubjects[0].subjectId);
    }
  }, [classId, masters]);

  // ---- MARKS ENTRY STATE ----
  const [marksSheet, setMarksSheet] = useState<any>({
    rows: [],
    auditHistory: [],
    defaultMaxMarks: 80,
    defaultPassingMarks: 27,
    isCustomRule: false,
    isApplicable: true,
  });
  const [marksSheet2, setMarksSheet2] = useState<any>({
    rows: [],
    auditHistory: [],
    defaultMaxMarks: 80,
    defaultPassingMarks: 27,
    isCustomRule: false,
    isApplicable: true,
  });
  const [draftMarks, setDraftMarks] = useState<
    Record<number, { marksObtained: string; theoryMarks?: string; practicalMarks?: string; resultCode: string; remarks: string }>
  >({});
  const [draftMarks2, setDraftMarks2] = useState<
    Record<number, { marksObtained: string; theoryMarks?: string; practicalMarks?: string; resultCode: string; remarks: string }>
  >({});
  const [savingMarks, setSavingMarks] = useState(false);
  const [allowNegative, setAllowNegative] = useState(false);
  const [showUnoptedStudents, setShowUnoptedStudents] = useState(false);
  const [showChoiceModal, setShowChoiceModal] = useState(false);
  const [choiceLoading, setChoiceLoading] = useState(false);
  const [choiceSaving, setChoiceSaving] = useState(false);
  const [choiceStudents, setChoiceStudents] = useState<any[]>([]);
  const [choiceDraft, setChoiceDraft] = useState<Record<number, { excluded: number[]; streamGroup: string }>>({});
  const [choiceClassId, setChoiceClassId] = useState<number>(classId);
  const [choiceSectionId, setChoiceSectionId] = useState<number>(sectionId);
  const [choiceSelectedIds, setChoiceSelectedIds] = useState<number[]>([]);
  const [choiceSearch, setChoiceSearch] = useState<string>('');
  const [choiceLangFilter, setChoiceLangFilter] = useState<string>('ALL');
  const [choiceBulkSubjectId, setChoiceBulkSubjectId] = useState<number>(0);
  const [choiceMergingPus, setChoiceMergingPus] = useState(false);

  const isPusAlloc = (a: any) => {
    const code = String(a?.subjectCode || '').trim().toUpperCase();
    const normName = String(a?.subjectName || '').trim().toLowerCase().replace(/\s+/g, '');
    return (
      code === 'PUS' ||
      normName === 'p/u/s' ||
      normName === 'pus' ||
      /punjabi.*urdu.*sanskrit/i.test(String(a?.subjectName || ''))
    );
  };

  const extractThirdLangKey = (streamGroup?: string): 'PUNJABI' | 'URDU' | 'SANSKRIT' | null => {
    const raw = String(streamGroup || '').trim();
    if (!raw) return null;
    if (/\bpunjabi\b/i.test(raw)) return 'PUNJABI';
    if (/\burdu\b/i.test(raw)) return 'URDU';
    if (/\bsanskrit\b/i.test(raw)) return 'SANSKRIT';
    return null;
  };

  const THIRD_LANG_LABELS: Record<'PUNJABI' | 'URDU' | 'SANSKRIT', string> = {
    PUNJABI: 'Punjabi',
    URDU: 'Urdu',
    SANSKRIT: 'Sanskrit',
  };

  const mathAlloc = allocatedSubjects.find((a: any) => /math/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`));
  const bioAlloc = allocatedSubjects.find((a: any) => /bio/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`));
  const hasMathBioChoice = Boolean(mathAlloc && bioAlloc);

  const pusAlloc = allocatedSubjects.find(isPusAlloc);
  const hasPusAlloc = Boolean(pusAlloc);
  const thirdLangAllocs = [
    allocatedSubjects.find((a: any) => /\bpunjabi\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
    allocatedSubjects.find((a: any) => /\burdu\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
    allocatedSubjects.find((a: any) => /\bsanskrit\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
  ].filter(Boolean);
  const hasThirdLangChoice = thirdLangAllocs.length >= 2 || hasPusAlloc;

  const modalSections = (masters?.sections || []).filter((s: any) => s.classId === choiceClassId);
  const modalAllocatedSubjects = (masters?.allocations || []).filter((a: any) => a.classId === choiceClassId && a.isActive);
  const modalMathAlloc = modalAllocatedSubjects.find((a: any) => /math/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`));
  const modalBioAlloc = modalAllocatedSubjects.find((a: any) => /bio/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`));
  const modalHasMathBioChoice = Boolean(modalMathAlloc && modalBioAlloc);
  const modalPusAlloc = modalAllocatedSubjects.find(isPusAlloc);
  const modalThirdLangs = [
    {
      key: 'PUNJABI' as const,
      label: 'Punjabi',
      alloc: modalAllocatedSubjects.find((a: any) => /\bpunjabi\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
    },
    {
      key: 'URDU' as const,
      label: 'Urdu',
      alloc: modalAllocatedSubjects.find((a: any) => /\burdu\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
    },
    {
      key: 'SANSKRIT' as const,
      label: 'Sanskrit',
      alloc: modalAllocatedSubjects.find((a: any) => /\bsanskrit\b/i.test(`${a.subjectName || ''} ${a.subjectCode || ''}`) && !isPusAlloc(a)),
    },
  ].filter((t) => Boolean(t.alloc));
  const modalHasSeparateThirdLangs = modalThirdLangs.length >= 2;
  const modalIsPusMode = Boolean(modalPusAlloc) && !modalHasSeparateThirdLangs;
  const modalHasThirdLangChoice = modalHasSeparateThirdLangs || Boolean(modalPusAlloc);

  const loadSubjectChoiceData = async (targetClassId: number, targetSectionId: number) => {
    if (!targetClassId) return;
    setChoiceLoading(true);
    setChoiceSelectedIds([]);
    try {
      const secParam = targetSectionId > 0 ? { sectionId: targetSectionId } : {};
      const [stuList, choiceRes] = await Promise.all([
        erpRpc('students:list', { sessionId, classId: targetClassId, ...secParam, status: 'Active' }),
        erpRpc('students:subjectChoices', { sessionId, classId: targetClassId, ...secParam }),
      ]);
      const exclMap = choiceRes?.excludedByStudent || {};
      const draft: Record<number, { excluded: number[]; streamGroup: string }> = {};
      for (const s of stuList || []) {
        draft[s.id] = {
          excluded: Array.isArray(exclMap[s.id]) ? [...exclMap[s.id]] : [],
          streamGroup: s.streamGroup || '',
        };
      }
      setChoiceStudents(stuList || []);
      setChoiceDraft(draft);
      const classAllocs = (masters?.allocations || []).filter((a: any) => a.classId === targetClassId && a.isActive);
      if (classAllocs.length > 0) {
        setChoiceBulkSubjectId(classAllocs[0].subjectId);
      }
    } catch (e: any) {
      setErr(e.message);
      setShowChoiceModal(false);
    } finally {
      setChoiceLoading(false);
    }
  };

  const openSubjectChoiceModal = async () => {
    if (!classId) return;
    setErr('');
    setMsg('');
    const initSec = sectionId || 0;
    setChoiceClassId(classId);
    setChoiceSectionId(initSec);
    setChoiceSearch('');
    setChoiceLangFilter('ALL');
    setShowChoiceModal(true);
    await loadSubjectChoiceData(classId, initSec);
  };

  const toggleChoiceSubject = (stuId: number, subId: number) => {
    setChoiceDraft((prev) => {
      const cur = prev[stuId] || { excluded: [], streamGroup: '' };
      const isExcluded = cur.excluded.includes(subId);
      const nextExcluded = isExcluded ? cur.excluded.filter((id) => id !== subId) : [...cur.excluded, subId];
      return { ...prev, [stuId]: { ...cur, excluded: nextExcluded } };
    });
  };

  const applyThirdLangKey = (studentIds: number[], langKey: 'PUNJABI' | 'URDU' | 'SANSKRIT' | null) => {
    if (studentIds.length === 0) return;
    if (modalIsPusMode && modalPusAlloc) {
      setChoiceDraft((prev) => {
        const next = { ...prev };
        for (const stuId of studentIds) {
          const cur = next[stuId] || { excluded: [], streamGroup: '' };
          const baseExcluded = cur.excluded.filter((id) => id !== modalPusAlloc.subjectId);
          next[stuId] = {
            excluded: baseExcluded,
            streamGroup: langKey ? THIRD_LANG_LABELS[langKey] : '',
          };
        }
        return next;
      });
      return;
    }
    const targetSubId = langKey ? modalThirdLangs.find((t) => t.key === langKey)?.alloc?.subjectId ?? null : null;
    const langIds = new Set<number>(modalThirdLangs.map((t) => t.alloc.subjectId));
    setChoiceDraft((prev) => {
      const next = { ...prev };
      for (const stuId of studentIds) {
        const cur = next[stuId] || { excluded: [], streamGroup: '' };
        const base = cur.excluded.filter((id) => !langIds.has(id));
        const otherExcluded = Array.from(langIds).filter((id) => id !== targetSubId);
        next[stuId] = {
          excluded: [...base, ...otherExcluded],
          streamGroup: langKey ? THIRD_LANG_LABELS[langKey] : '',
        };
      }
      return next;
    });
  };

  const handleMergeThirdLangToPus = async () => {
    if (!choiceClassId) return;
    setChoiceMergingPus(true);
    setErr('');
    setMsg('');
    try {
      const res = await erpRpc('exams:mergeThirdLangToPus', {
        sessionId,
        classId: choiceClassId,
      });
      if (res?.pusSubjectId && thirdLangAllocs.some((t: any) => t.subjectId === subjectId)) {
        setSubjectId(res.pusSubjectId);
      }
      await loadSubjectChoiceData(choiceClassId, choiceSectionId);
      setChoiceLangFilter('ALL');
      setMsg(
        `Combined Punjabi / Urdu / Sanskrit into single "${res?.pusSubjectName || 'P/U/S'}" subject (${res?.taggedStudentsCount || 0} students tagged, ${res?.migratedMarksCount || 0} marks preserved).`
      );
    } catch (e: any) {
      setErr(e?.message || 'Unable to combine subjects into P/U/S.');
    } finally {
      setChoiceMergingPus(false);
    }
  };

  const applyBulkSubjectOpt = (studentIds: number[], subId: number, opted: boolean) => {
    if (studentIds.length === 0 || !subId) return;
    setChoiceDraft((prev) => {
      const next = { ...prev };
      for (const stuId of studentIds) {
        const cur = next[stuId] || { excluded: [], streamGroup: '' };
        const cleaned = cur.excluded.filter((id) => id !== subId);
        next[stuId] = { ...cur, excluded: opted ? cleaned : [...cleaned, subId] };
      }
      return next;
    });
  };

  const applyMathBioPreset = (stuId: number, preset: 'PCM' | 'PCB' | 'PCMB') => {
    if (!modalMathAlloc || !modalBioAlloc) return;
    setChoiceDraft((prev) => {
      const cur = prev[stuId] || { excluded: [], streamGroup: '' };
      const cleaned = cur.excluded.filter((id) => id !== modalMathAlloc.subjectId && id !== modalBioAlloc.subjectId);
      if (preset === 'PCM') {
        return { ...prev, [stuId]: { excluded: [...cleaned, modalBioAlloc.subjectId], streamGroup: 'PCM (Maths)' } };
      }
      if (preset === 'PCB') {
        return { ...prev, [stuId]: { excluded: [...cleaned, modalMathAlloc.subjectId], streamGroup: 'PCB (Biology)' } };
      }
      return { ...prev, [stuId]: { excluded: cleaned, streamGroup: 'PCMB (Both)' } };
    });
  };

  const applyMathBioPresetBulk = (studentIds: number[], preset: 'PCM' | 'PCB' | 'PCMB') => {
    if (!modalMathAlloc || !modalBioAlloc || studentIds.length === 0) return;
    setChoiceDraft((prev) => {
      const next = { ...prev };
      for (const stuId of studentIds) {
        const cur = next[stuId] || { excluded: [], streamGroup: '' };
        const cleaned = cur.excluded.filter((id) => id !== modalMathAlloc.subjectId && id !== modalBioAlloc.subjectId);
        if (preset === 'PCM') {
          next[stuId] = { excluded: [...cleaned, modalBioAlloc.subjectId], streamGroup: 'PCM (Maths)' };
        } else if (preset === 'PCB') {
          next[stuId] = { excluded: [...cleaned, modalMathAlloc.subjectId], streamGroup: 'PCB (Biology)' };
        } else {
          next[stuId] = { excluded: cleaned, streamGroup: 'PCMB (Both)' };
        }
      }
      return next;
    });
  };

  const handleSaveClassSubjectChoices = async () => {
    setChoiceSaving(true);
    setErr('');
    setMsg('');
    try {
      const updates = choiceStudents.map((s) => ({
        studentId: s.id,
        excludedSubjectIds: choiceDraft[s.id]?.excluded || [],
        streamGroup: choiceDraft[s.id]?.streamGroup || '',
      }));
      await erpRpc('students:saveSubjectChoicesBatch', {
        sessionId,
        classId: choiceClassId,
        updates,
      });
      const savedClassName = (masters?.classes || []).find((c: any) => c.id === choiceClassId)?.name || clsName;
      setShowChoiceModal(false);
      setMsg(`Saved subject choices for ${updates.length} students in Class ${savedClassName}.`);
      if (choiceClassId === classId) {
        loadMarksSheet();
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setChoiceSaving(false);
    }
  };

  const buildDraftMapFromRows = (rows: any[]) => {
    const map: Record<number, { marksObtained: string; theoryMarks?: string; practicalMarks?: string; resultCode: string; remarks: string }> = {};
    for (const r of rows || []) {
      map[r.studentId] = {
        marksObtained: r.marksObtained === null || r.marksObtained === undefined ? '' : String(r.marksObtained),
        theoryMarks: r.theoryMarks === null || r.theoryMarks === undefined ? '' : String(r.theoryMarks),
        practicalMarks: r.practicalMarks === null || r.practicalMarks === undefined ? '' : String(r.practicalMarks),
        resultCode: r.resultCode || 'NUMERIC',
        remarks: r.remarks || '',
      };
    }
    return map;
  };

  const loadMarksSheet = async () => {
    if (!examId || !classId || !sectionId || !subjectId) return;
    setErr('');
    try {
      const needExam2 = marksEntryMode === 'TWO_EXAMS' && exam2Id && exam2Id !== examId;
      const [data1, data2] = await Promise.all([
        erpRpc('marks:sheet', { sessionId, examId, classId, sectionId, subjectId }),
        needExam2 ? erpRpc('marks:sheet', { sessionId, examId: exam2Id, classId, sectionId, subjectId }) : Promise.resolve(null),
      ]);
      setMarksSheet(data1);
      setDraftMarks(buildDraftMapFromRows(data1.rows));
      if (data2) {
        setMarksSheet2(data2);
        setDraftMarks2(buildDraftMapFromRows(data2.rows));
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => onDataChanged(() => setLiveTick((t) => t + 1)), []);

  useEffect(() => {
    if (subTab === 'marks') loadMarksSheet();
  }, [subTab, sessionId, examId, exam2Id, marksEntryMode, classId, sectionId, subjectId, liveTick]);

  const handleSaveMarks = async () => {
    setMsg('');
    setErr('');
    setSavingMarks(true);
    try {
      const buildEntries = (
        sheet: any,
        rows: any[],
        draftMap: Record<number, { marksObtained: string; theoryMarks?: string; practicalMarks?: string; resultCode: string; remarks: string }>
      ) => {
        const isPbSheet = Boolean(sheet?.isPreboard);
        return (rows || [])
          .filter((r: any) => r.isOpted !== false)
          .map((r: any) => {
            const d = draftMap[r.studentId] || {
              marksObtained: '',
              theoryMarks: '',
              practicalMarks: '',
              resultCode: 'NUMERIC',
              remarks: '',
            };
            const isNum = d.resultCode === 'NUMERIC';
            if (isPbSheet) {
              const tTrim = String(d.theoryMarks ?? '').trim();
              const pTrim = String(d.practicalMarks ?? '').trim();
              const tVal = isNum && tTrim !== '' ? Number(tTrim) : null;
              const pVal = isNum && pTrim !== '' ? Number(pTrim) : null;
              const totalVal = isNum && (tVal !== null || pVal !== null) ? (tVal ?? 0) + (pVal ?? 0) : null;
              const fallbackTrim = String(d.marksObtained ?? '').trim();
              return {
                studentId: r.studentId,
                marksObtained: isNum ? (totalVal !== null ? totalVal : fallbackTrim !== '' ? Number(fallbackTrim) : null) : null,
                theoryMarks: tVal,
                practicalMarks: pVal,
                resultCode: d.resultCode,
                remarks: d.remarks,
              };
            }
            const trimmed = String(d.marksObtained ?? '').trim();
            return {
              studentId: r.studentId,
              marksObtained: isNum && trimmed !== '' ? Number(trimmed) : null,
              resultCode: d.resultCode,
              remarks: d.remarks,
            };
          });
      };

      const isTwoMode = marksEntryMode === 'TWO_EXAMS' && exam2Id && exam2Id !== examId;
      const e1Locked = Boolean(marksSheet.exam?.isLocked);
      const e2Locked = Boolean(marksSheet2.exam?.isLocked);

      if (!isTwoMode) {
        await erpRpc('marks:saveBatch', {
          sessionId,
          examId,
          classId,
          sectionId,
          subjectId,
          maxMarks: marksSheet.defaultMaxMarks,
          allowNegative,
          entries: buildEntries(marksSheet, marksSheet.rows, draftMarks),
        });
        setMsg('Marks saved with audit log.');
      } else {
        const savedNames: string[] = [];
        if (!e1Locked) {
          await erpRpc('marks:saveBatch', {
            sessionId,
            examId,
            classId,
            sectionId,
            subjectId,
            maxMarks: marksSheet.defaultMaxMarks,
            allowNegative,
            entries: buildEntries(marksSheet, marksSheet.rows, draftMarks),
          });
          savedNames.push(marksSheet.exam?.name || 'Exam 1');
        }
        if (!e2Locked) {
          await erpRpc('marks:saveBatch', {
            sessionId,
            examId: exam2Id,
            classId,
            sectionId,
            subjectId,
            maxMarks: marksSheet2.defaultMaxMarks,
            allowNegative,
            entries: buildEntries(marksSheet2, marksSheet2.rows, draftMarks2),
          });
          savedNames.push(marksSheet2.exam?.name || 'Exam 2');
        }
        if (savedNames.length === 0) {
          throw new Error('Both selected exams are locked. Unlock at least one exam first.');
        }
        const skippedNote =
          e1Locked || e2Locked
            ? ` (Skipped locked: ${[e1Locked ? marksSheet.exam?.name : '', e2Locked ? marksSheet2.exam?.name : ''].filter(Boolean).join(', ')})`
            : '';
        setMsg(`Saved marks for ${savedNames.join(' & ')} with audit log.${skippedNote}`);
      }
      loadMarksSheet();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSavingMarks(false);
    }
  };

  const handleMarksImport = async (file?: File) => {
    if (!file) return;
    try {
      const rows = await parseExcelOrCsvFile(file);
      const next = { ...draftMarks };
      for (const row of rows) {
        const roll = Number(row.Roll_No || row.Roll || 0);
        const match = marksSheet.rows.find((r: any) => r.rollNo === roll || r.studentCode === row.Student_ID);
        if (match) {
          const rawVal = String(row.Marks_Obtained ?? row.Marks ?? '').trim();
          const upper = rawVal.toUpperCase();
          if (upper === 'AB' || upper === 'EX' || upper === 'NA') {
            next[match.studentId] = { marksObtained: '', resultCode: upper, remarks: String(row.Remarks || '') };
          } else {
            next[match.studentId] = { marksObtained: rawVal, resultCode: 'NUMERIC', remarks: String(row.Remarks || '') };
          }
        }
      }
      setDraftMarks(next);
      setMsg('Excel marks loaded into grid. Review and click Save Marks.');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  // ---- ALL-SUBJECTS & MULTI-EXAM BULK IMPORT (1 Class + 1 Section + All Subjects + 1 or More Exams) ----
  interface AllSubPreviewBatch {
    examId: number;
    examName: string;
    examCode: string;
    isLocked: boolean;
    sourceLabel: string;
    matchedSubjects: Array<{
      header: string;
      subjectId: number;
      subjectName: string;
      subjectCode: string;
      defaultMaxMarks: number;
      sheetRows: any[];
      updatedCount: number;
    }>;
    unmatchedHeaders: string[];
    studentRows: Array<{
      studentId: number;
      rollNo: number;
      studentCode: string;
      studentName: string;
      values: Record<number, { marksObtained: number | null; resultCode: string; raw: string; skip: boolean }>;
    }>;
    totalEntries: number;
    unmatchedStudentCount: number;
  }

  const [allSubBusy, setAllSubBusy] = useState(false);
  const [allSubPreview, setAllSubPreview] = useState<{
    fileName: string;
    batches: AllSubPreviewBatch[];
    unmatchedSheets: string[];
    totalEntries: number;
  } | null>(null);
  const [activePreviewExamIdx, setActivePreviewExamIdx] = useState(0);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteErr, setPasteErr] = useState('');
  const [pasteBusy, setPasteBusy] = useState(false);

  const normalizeKey = (val: unknown) =>
    String(val ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const SUBJECT_ALIAS_MAP: Record<string, string[]> = {
    math: ['mathematics', 'maths'],
    maths: ['mathematics', 'math'],
    mathematics: ['math', 'maths'],
    sst: ['socialscience', 'socialstudies', 'sstd'],
    social: ['socialscience', 'socialstudies'],
    socialstudies: ['socialscience', 'sst'],
    socialscience: ['socialstudies', 'sst'],
    eng: ['english'],
    hin: ['hindi'],
    sci: ['science'],
    phy: ['physics'],
    chem: ['chemistry'],
    bio: ['biology'],
    comp: ['computer', 'computerscience', 'informationtechnology', 'it'],
    computer: ['computerscience', 'comp', 'it', 'informationtechnology'],
    cs: ['computerscience', 'computer'],
    it: ['informationtechnology', 'computer', 'computerscience'],
    eco: ['economics'],
    hist: ['history'],
    his: ['history'],
    geo: ['geography'],
    pol: ['politicalscience'],
    polsci: ['politicalscience'],
    acc: ['accountancy', 'accounts'],
    accounts: ['accountancy'],
    bst: ['businessstudies'],
    bus: ['businessstudies'],
    pbi: ['punjabi'],
    punj: ['punjabi'],
    pus: ['punjabi', 'urdu', 'sanskrit', 'thirdlanguage', 'language3', 'pus'],
    urdu: ['urdu', 'pus'],
    drawing: ['drawing', 'art', 'artandcraft', 'artcraft', 'finearts'],
    draw: ['drawing', 'art', 'artandcraft', 'artcraft', 'finearts'],
    art: ['drawing', 'art', 'artandcraft', 'artcraft', 'finearts'],
    pe: ['physicaleducation', 'phe', 'ped'],
    ped: ['physicaleducation', 'phe', 'pe'],
    phe: ['physicaleducation', 'pe', 'ped'],
    gk: ['generalknowledge', 'gk'],
    generalknowledge: ['gk', 'generalknowledge'],
    sans: ['sanskrit', 'pus'],
    soc: ['sociology'],
    sociology: ['soc'],
  };

  const EXAM_ALIAS_MAP: Record<string, string[]> = {
    pt1: ['pt1', 'periodictest1', 'ut1', 'unittest1', 'test1', 'pa1', 'fa1'],
    ut1: ['pt1', 'periodictest1', 'ut1', 'unittest1', 'test1', 'pa1', 'fa1'],
    pt2: ['pt2', 'periodictest2', 'ut2', 'unittest2', 'test2', 'pa2', 'fa2'],
    ut2: ['pt2', 'periodictest2', 'ut2', 'unittest2', 'test2', 'pa2', 'fa2'],
    pt3: ['pt3', 'periodictest3', 'ut3', 'unittest3', 'test3', 'pa3', 'fa3'],
    ut3: ['pt3', 'periodictest3', 'ut3', 'unittest3', 'test3', 'pa3', 'fa3'],
    pt4: ['pt4', 'periodictest4', 'ut4', 'unittest4', 'test4', 'pa4', 'fa4'],
    hy: ['hy', 'halfyearly', 'midterm', 'term1', 'sa1', 'sem1', 'firstterm'],
    halfyearly: ['hy', 'halfyearly', 'midterm', 'term1', 'sa1', 'sem1', 'firstterm'],
    term1: ['hy', 'halfyearly', 'midterm', 'term1', 'sa1', 'sem1'],
    midterm: ['hy', 'halfyearly', 'midterm', 'term1', 'sa1'],
    annual: ['annual', 'ann', 'final', 'finalexam', 'term2', 'sa2', 'sem2', 'yearly', 'secondterm'],
    final: ['annual', 'ann', 'final', 'finalexam', 'term2', 'sa2', 'sem2', 'yearly'],
    term2: ['annual', 'ann', 'final', 'finalexam', 'term2', 'sa2', 'sem2'],
    ann: ['annual', 'ann', 'final', 'finalexam', 'term2', 'sa2'],
  };

  const IGNORE_IMPORT_HEADERS = new Set([
    'roll',
    'rollno',
    'studentid',
    'studentcode',
    'admissionno',
    'admno',
    'studentname',
    'name',
    'fathername',
    'father',
    'mothername',
    'mother',
    'dob',
    'class',
    'section',
    'exam',
    'examname',
    'examcode',
    'term',
    'remarks',
    'remark',
    'total',
    'grandtotal',
    'percentage',
    'percent',
    'grade',
    'result',
    'rank',
    'srno',
    'sno',
    'serialno',
    'maxmarks',
    'attendance',
  ]);

  const stripExamExtras = (label: string) =>
    String(label ?? '')
      .replace(/\(.*?\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\bIV\b/gi, '4')
      .replace(/\bIII\b/gi, '3')
      .replace(/\bII\b/gi, '2')
      .replace(/\bI\b/gi, '1');

  const isTotalLikeHeader = (label: string) => {
    const k = normalizeKey(stripExamExtras(label));
    return k === 'total' || k === 'tot' || k === 'grandtotal' || k === 'max' || k === 'maxmarks' || k === 'pct' || k === 'percentage' || k === 'grade' || k === 'result' || k === 'rank';
  };

  const matchExamByLabel = (label: string, examList: any[]) => {
    const cleaned = stripExamExtras(label);
    const key = normalizeKey(cleaned);
    if (!key || isTotalLikeHeader(label)) return null;
    const exact = examList.find(
      (ex) => normalizeKey(stripExamExtras(ex.name)) === key || normalizeKey(stripExamExtras(ex.code)) === key
    );
    if (exact) return exact;

    const aliases = EXAM_ALIAS_MAP[key] || [];
    if (aliases.length > 0) {
      const hit = examList.find((ex) => {
        const n = normalizeKey(stripExamExtras(ex.name));
        const c = normalizeKey(stripExamExtras(ex.code));
        return aliases.includes(n) || aliases.includes(c);
      });
      if (hit) return hit;
    }

    if (key.length >= 2) {
      const partial = examList.filter((ex) => {
        const n = normalizeKey(stripExamExtras(ex.name));
        const c = normalizeKey(stripExamExtras(ex.code));
        return n.includes(key) || key.includes(n) || (c.length >= 2 && key.includes(c));
      });
      if (partial.length === 1) return partial[0];
    }
    return null;
  };

  const matchAllocatedSubject = (header: string, allocs: any[], usedIds: Set<number>) => {
    const hKey = normalizeKey(header);
    if (!hKey || IGNORE_IMPORT_HEADERS.has(hKey)) return null;

    const candidates = allocs.filter((a) => !usedIds.has(a.subjectId));
    const exact = candidates.find(
      (a) => normalizeKey(a.subjectName) === hKey || normalizeKey(a.subjectCode) === hKey
    );
    if (exact) return exact;

    const aliases = SUBJECT_ALIAS_MAP[hKey] || [];
    if (aliases.length > 0) {
      const aliasHit = candidates.find((a) => {
        const n = normalizeKey(a.subjectName);
        const c = normalizeKey(a.subjectCode);
        return aliases.includes(n) || aliases.includes(c);
      });
      if (aliasHit) return aliasHit;
    }

    if (hKey.length >= 3) {
      const partial = candidates.filter((a) => {
        const n = normalizeKey(a.subjectName);
        return n.startsWith(hKey) || hKey.startsWith(n);
      });
      if (partial.length === 1) return partial[0];
    }
    return null;
  };

  const buildExamTemplateRows = async (targetExamId: number) => {
    const sheets = await Promise.all(
      allocatedSubjects.map(async (alloc: any) => ({
        alloc,
        sheet: await erpRpc('marks:sheet', {
          sessionId,
          examId: targetExamId,
          classId,
          sectionId,
          subjectId: alloc.subjectId,
        }),
      }))
    );

    const baseRows = sheets[0]?.sheet?.rows || [];
    const rowMapBySub: Record<number, Record<number, any>> = {};
    for (const s of sheets) {
      rowMapBySub[s.alloc.subjectId] = {};
      for (const r of s.sheet?.rows || []) {
        rowMapBySub[s.alloc.subjectId][r.studentId] = r;
      }
    }

    return baseRows.length > 0
      ? baseRows.map((stu: any) => {
          const row: Record<string, any> = {
            Roll_No: stu.rollNo,
            Student_ID: stu.studentCode,
            Student_Name: stu.studentName,
            Father_Name: stu.fatherName,
          };
          for (const s of sheets) {
            const subRow = rowMapBySub[s.alloc.subjectId]?.[stu.studentId];
            row[s.alloc.subjectName] =
              subRow && subRow.isOpted === false
                ? 'NA'
                : subRow && subRow.resultCode && subRow.resultCode !== 'NUMERIC'
                ? subRow.resultCode
                : subRow?.marksObtained ?? '';
          }
          return row;
        })
      : [
          (() => {
            const sample: Record<string, any> = {
              Roll_No: 1,
              Student_ID: 'SGTB-2026-0001',
              Student_Name: 'Aarav Sharma',
              Father_Name: 'Ramesh Sharma',
            };
            for (const s of sheets) sample[s.alloc.subjectName] = '';
            return sample;
          })(),
        ];
  };

  const handleDownloadAllSubjectsTemplate = async () => {
    if (!examId || !classId || !sectionId || allocatedSubjects.length === 0) return;
    setAllSubBusy(true);
    setErr('');
    setMsg('');
    try {
      const exportRows = await buildExamTemplateRows(examId);
      const exObj = (masters?.exams || []).find((e: any) => e.id === examId);
      const exLabel = exObj?.code || exObj?.name || 'Exam';
      exportRowsToExcel(
        exportRows,
        `All_Subjects_Marks_Template_${clsName}_${secName}_${exLabel}.xlsx`,
        exObj?.name?.slice(0, 31) || 'All_Subjects'
      );
      setMsg(
        `All-Subjects Excel template downloaded (${allocatedSubjects.length} subjects) for Class ${clsName}-${secName}. Fill marks and click "Import All Subjects / Exams".`
      );
    } catch (e: any) {
      setErr(e.message || 'Failed to generate all-subjects template.');
    } finally {
      setAllSubBusy(false);
    }
  };

  const handleDownloadAllExamsTemplate = async () => {
    const examList = classExams;
    if (!classId || !sectionId || allocatedSubjects.length === 0 || examList.length === 0) return;
    setAllSubBusy(true);
    setErr('');
    setMsg('');
    try {
      const workbookSheets = await Promise.all(
        examList.map(async (ex: any) => ({
          sheetName: ex.name || ex.code || `Exam_${ex.id}`,
          rows: await buildExamTemplateRows(ex.id),
        }))
      );
      exportMultiSheetExcel(
        workbookSheets,
        `All_Exams_All_Subjects_${clsName}_${secName}.xlsx`
      );
      setMsg(
        `All-Exams workbook downloaded (${workbookSheets.length} exam sheets × ${allocatedSubjects.length} subjects) for Class ${clsName}-${secName}. Fill marks on each exam tab and click "Import All Subjects / Exams".`
      );
    } catch (e: any) {
      setErr(e.message || 'Failed to generate all-exams template.');
    } finally {
      setAllSubBusy(false);
    }
  };

  const buildPreviewBatch = async (
    targetExam: any,
    rows: Array<Record<string, any>>,
    sourceLabel: string
  ): Promise<AllSubPreviewBatch | null> => {
    const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    const usedIds = new Set<number>();
    const matchedPairs: Array<{ header: string; alloc: any }> = [];
    const unmatchedHeaders: string[] = [];

    for (const h of headers) {
      const key = normalizeKey(h);
      if (!key || IGNORE_IMPORT_HEADERS.has(key)) continue;
      const found = matchAllocatedSubject(h, allocatedSubjects, usedIds);
      if (found) {
        usedIds.add(found.subjectId);
        matchedPairs.push({ header: h, alloc: found });
      } else {
        unmatchedHeaders.push(h);
      }
    }

    if (matchedPairs.length === 0) return null;

    const fetchedSheets = await Promise.all(
      matchedPairs.map(async (mp) => ({
        ...mp,
        sheet: await erpRpc('marks:sheet', {
          sessionId,
          examId: targetExam.id,
          classId,
          sectionId,
          subjectId: mp.alloc.subjectId,
        }),
      }))
    );

    const baseRoster: any[] = fetchedSheets[0]?.sheet?.rows || [];
    const getFieldByKeys = (row: Record<string, any>, targets: string[]) => {
      for (const k of Object.keys(row)) {
        if (targets.includes(normalizeKey(k))) return row[k];
      }
      return undefined;
    };

    const studentRows: AllSubPreviewBatch['studentRows'] = [];
    const updatedCountBySub: Record<number, number> = {};
    for (const fs of fetchedSheets) updatedCountBySub[fs.alloc.subjectId] = 0;

    let totalEntries = 0;
    let unmatchedStudentCount = 0;

    for (const rawRow of rows) {
      const rawRoll = Number(getFieldByKeys(rawRow, ['rollno', 'roll']) || 0);
      const rawCode = String(
        getFieldByKeys(rawRow, ['studentid', 'studentcode', 'admissionno', 'admno']) || ''
      ).trim();
      const rawName = normalizeKey(getFieldByKeys(rawRow, ['studentname', 'name']) || '');

      const match = baseRoster.find(
        (stu) =>
          (rawCode && String(stu.studentCode || '').trim().toLowerCase() === rawCode.toLowerCase()) ||
          (rawRoll > 0 && stu.rollNo === rawRoll) ||
          (rawName && normalizeKey(stu.studentName) === rawName)
      );

      if (!match) {
        if (rawRoll > 0 || rawCode || rawName) unmatchedStudentCount++;
        continue;
      }

      const values: Record<
        number,
        { marksObtained: number | null; resultCode: string; raw: string; skip: boolean }
      > = {};
      for (const fs of fetchedSheets) {
        const cellRaw = String(rawRow[fs.header] ?? '').trim();
        const upper = cellRaw.toUpperCase();
        if (!cellRaw) {
          values[fs.alloc.subjectId] = { marksObtained: null, resultCode: 'NUMERIC', raw: '', skip: true };
          continue;
        }
        if (upper === 'AB' || upper === 'EX' || upper === 'NA') {
          values[fs.alloc.subjectId] = { marksObtained: null, resultCode: upper, raw: upper, skip: false };
          updatedCountBySub[fs.alloc.subjectId]++;
          totalEntries++;
        } else {
          const num = Number(cellRaw);
          if (Number.isFinite(num)) {
            values[fs.alloc.subjectId] = {
              marksObtained: num,
              resultCode: 'NUMERIC',
              raw: String(num),
              skip: false,
            };
            updatedCountBySub[fs.alloc.subjectId]++;
            totalEntries++;
          } else {
            values[fs.alloc.subjectId] = {
              marksObtained: null,
              resultCode: 'NUMERIC',
              raw: cellRaw,
              skip: true,
            };
          }
        }
      }

      studentRows.push({
        studentId: match.studentId,
        rollNo: match.rollNo,
        studentCode: match.studentCode,
        studentName: match.studentName,
        values,
      });
    }

    if (studentRows.length === 0) return null;

    return {
      examId: targetExam.id,
      examName: targetExam.name,
      examCode: targetExam.code || '',
      isLocked: Boolean(targetExam.isLocked),
      sourceLabel,
      matchedSubjects: fetchedSheets.map((fs) => ({
        header: fs.header,
        subjectId: fs.alloc.subjectId,
        subjectName: fs.alloc.subjectName,
        subjectCode: fs.alloc.subjectCode || '',
        defaultMaxMarks: Number(fs.sheet?.defaultMaxMarks || 80),
        sheetRows: fs.sheet?.rows || [],
        updatedCount: updatedCountBySub[fs.alloc.subjectId] || 0,
      })),
      unmatchedHeaders,
      studentRows,
      totalEntries,
      unmatchedStudentCount,
    };
  };

  const tryBuildMatrixBatches = async (
    rawSheets: RawExcelSheet[],
    examList: any[]
  ): Promise<{ batches: AllSubPreviewBatch[]; unmatchedSheets: string[]; unmatchedNotes: string[] } | null> => {
    const allBatches: AllSubPreviewBatch[] = [];
    const unmatchedSheets: string[] = [];
    const unmatchedNotes: string[] = [];
    let detectedAnyMatrix = false;

    for (const sh of rawSheets) {
      const { matrix, merges, sheetName } = sh;
      if (matrix.length < 3) continue;

      // Scan top 6 rows for a 2-row merged Subject x Exam header pair
      let headerIdx = -1;
      for (let r = 0; r < Math.min(6, matrix.length - 2); r++) {
        const subRow = matrix[r + 1] || [];
        let examHits = 0;
        let totalHits = 0;
        for (const cell of subRow) {
          const text = String(cell ?? '').trim();
          if (!text) continue;
          if (isTotalLikeHeader(text)) totalHits++;
          else if (matchExamByLabel(text, examList)) examHits++;
        }
        if (examHits >= 2 && (examHits + totalHits) >= 3) {
          headerIdx = r;
          break;
        }
      }

      if (headerIdx === -1) continue;
      detectedAnyMatrix = true;

      const subIdx = headerIdx + 1;
      const maxCols = Math.max(
        (matrix[headerIdx] || []).length,
        (matrix[subIdx] || []).length
      );

      // Copy & fill merged subject header cells
      const topHeaders: string[] = Array.from({ length: maxCols }, (_, c) =>
        String(matrix[headerIdx]?.[c] ?? '').trim()
      );
      const subHeaders: string[] = Array.from({ length: maxCols }, (_, c) =>
        String(matrix[subIdx]?.[c] ?? '').trim()
      );

      for (const m of merges) {
        if (m.s.r <= headerIdx && m.e.r >= headerIdx) {
          const val = String(matrix[m.s.r]?.[m.s.c] ?? '').trim();
          if (val) {
            for (let c = m.s.c; c <= Math.min(m.e.c, maxCols - 1); c++) {
              if (!topHeaders[c]) topHeaders[c] = val;
            }
          }
        }
      }

      // Identify Roll / Student_ID / Student_Name columns
      let rollCol = -1;
      let idCol = -1;
      let nameCol = -1;
      for (let c = 0; c < maxCols; c++) {
        const tk = normalizeKey(topHeaders[c]);
        const sk = normalizeKey(subHeaders[c]);
        if (rollCol === -1 && (['roll', 'rollno', 'rno'].includes(tk) || ['roll', 'rollno', 'rno'].includes(sk))) {
          rollCol = c;
        } else if (
          idCol === -1 &&
          (['studentid', 'studentcode', 'admno', 'admissionno'].includes(tk) ||
            ['studentid', 'studentcode', 'admno', 'admissionno'].includes(sk))
        ) {
          idCol = c;
        } else if (
          nameCol === -1 &&
          (['studentname', 'name', 'student'].includes(tk) || ['studentname', 'name', 'student'].includes(sk))
        ) {
          nameCol = c;
        }
      }

      // Forward-fill unmerged blank subject headers across exam/total sub-columns
      let lastSubjectLabel = '';
      const colsByExam = new Map<
        number,
        { exam: any; cols: Array<{ colIdx: number; headerLabel: string; subLabel: string; alloc: any }> }
      >();

      for (let c = 0; c < maxCols; c++) {
        if (c === rollCol || c === idCol || c === nameCol) continue;
        const topText = topHeaders[c];
        const subText = subHeaders[c];
        const examMatch = subText ? matchExamByLabel(subText, examList) : null;
        const isTot = subText ? isTotalLikeHeader(subText) : false;

        if (topText && !IGNORE_IMPORT_HEADERS.has(normalizeKey(topText))) {
          lastSubjectLabel = topText;
        }
        if (!subText || isTot) continue;
        if (!examMatch) {
          unmatchedNotes.push(`Sub-column "${subText}"`);
          continue;
        }
        if (!lastSubjectLabel) continue;

        const alloc = matchAllocatedSubject(lastSubjectLabel, allocatedSubjects, new Set());
        if (!alloc) {
          const note = `Subject "${lastSubjectLabel}"`;
          if (!unmatchedNotes.includes(note)) unmatchedNotes.push(note);
          continue;
        }

        const bucket = colsByExam.get(examMatch.id) || { exam: examMatch, cols: [] };
        if (!bucket.cols.some((x) => x.alloc.subjectId === alloc.subjectId)) {
          bucket.cols.push({ colIdx: c, headerLabel: lastSubjectLabel, subLabel: subText, alloc });
        }
        colsByExam.set(examMatch.id, bucket);
      }

      if (colsByExam.size === 0) {
        unmatchedSheets.push(`${sheetName} (no matching subjects/exams)`);
        continue;
      }

      // Build one preview batch per matched exam
      for (const bucket of colsByExam.values()) {
        const fetchedSheets = await Promise.all(
          bucket.cols.map(async (col) => ({
            ...col,
            sheet: await erpRpc('marks:sheet', {
              sessionId,
              examId: bucket.exam.id,
              classId,
              sectionId,
              subjectId: col.alloc.subjectId,
            }),
          }))
        );

        const baseRoster: any[] = fetchedSheets[0]?.sheet?.rows || [];
        const studentRows: AllSubPreviewBatch['studentRows'] = [];
        const updatedCountBySub: Record<number, number> = {};
        for (const fs of fetchedSheets) updatedCountBySub[fs.alloc.subjectId] = 0;

        let totalEntries = 0;
        let unmatchedStudentCount = 0;

        for (let r = subIdx + 1; r < matrix.length; r++) {
          const row = matrix[r] || [];
          const hasAny = row.some((v) => String(v ?? '').trim() !== '');
          if (!hasAny) continue;

          const rawRoll = rollCol >= 0 ? Number(row[rollCol] || 0) : 0;
          const rawCode = idCol >= 0 ? String(row[idCol] ?? '').trim() : '';
          const rawName = nameCol >= 0 ? normalizeKey(row[nameCol] ?? '') : '';

          const match = baseRoster.find(
            (stu) =>
              (rawCode && String(stu.studentCode || '').trim().toLowerCase() === rawCode.toLowerCase()) ||
              (rawRoll > 0 && stu.rollNo === rawRoll) ||
              (rawName && normalizeKey(stu.studentName) === rawName)
          );

          if (!match) {
            if (rawRoll > 0 || rawCode || rawName) unmatchedStudentCount++;
            continue;
          }

          const values: Record<
            number,
            { marksObtained: number | null; resultCode: string; raw: string; skip: boolean }
          > = {};

          for (const fs of fetchedSheets) {
            const cellRaw = String(row[fs.colIdx] ?? '').trim();
            const upper = cellRaw.toUpperCase();
            if (!cellRaw) {
              values[fs.alloc.subjectId] = { marksObtained: null, resultCode: 'NUMERIC', raw: '', skip: true };
              continue;
            }
            if (upper === 'AB' || upper === 'EX' || upper === 'NA') {
              values[fs.alloc.subjectId] = { marksObtained: null, resultCode: upper, raw: upper, skip: false };
              updatedCountBySub[fs.alloc.subjectId]++;
              totalEntries++;
            } else {
              const num = Number(cellRaw);
              if (Number.isFinite(num)) {
                values[fs.alloc.subjectId] = {
                  marksObtained: num,
                  resultCode: 'NUMERIC',
                  raw: String(num),
                  skip: false,
                };
                updatedCountBySub[fs.alloc.subjectId]++;
                totalEntries++;
              } else {
                values[fs.alloc.subjectId] = { marksObtained: null, resultCode: 'NUMERIC', raw: cellRaw, skip: true };
              }
            }
          }

          studentRows.push({
            studentId: match.studentId,
            rollNo: match.rollNo,
            studentCode: match.studentCode,
            studentName: match.studentName,
            values,
          });
        }

        if (studentRows.length > 0) {
          allBatches.push({
            examId: bucket.exam.id,
            examName: bucket.exam.name,
            examCode: bucket.exam.code || '',
            isLocked: Boolean(bucket.exam.isLocked),
            sourceLabel: `Matrix: ${sheetName} (${bucket.cols[0]?.subLabel || ''})`,
            matchedSubjects: fetchedSheets.map((fs) => ({
              header: `${fs.headerLabel} [${fs.subLabel}]`,
              subjectId: fs.alloc.subjectId,
              subjectName: fs.alloc.subjectName,
              subjectCode: fs.alloc.subjectCode || '',
              defaultMaxMarks: Number(fs.sheet?.defaultMaxMarks || 80),
              sheetRows: fs.sheet?.rows || [],
              updatedCount: updatedCountBySub[fs.alloc.subjectId] || 0,
            })),
            unmatchedHeaders: Array.from(new Set(unmatchedNotes)),
            studentRows,
            totalEntries,
            unmatchedStudentCount,
          });
        }
      }
    }

    if (!detectedAnyMatrix) return null;
    return { batches: allBatches, unmatchedSheets, unmatchedNotes };
  };

  const handleAllSubjectsImportFile = async (file?: File) => {
    const examList = classExams.length > 0 ? classExams : masters?.exams || [];
    if (!file || !classId || !sectionId || allocatedSubjects.length === 0 || examList.length === 0) return;
    setAllSubBusy(true);
    setErr('');
    setMsg('');
    try {
      // 1. Auto-detect 2-row merged Subject x Exam matrix format (e.g. UT I (20) | H.Y (80) | TOTAL (100))
      const rawSheets = await parseExcelRawSheets(file);
      const matrixResult = await tryBuildMatrixBatches(rawSheets, examList);
      if (matrixResult && matrixResult.batches.length > 0) {
        setActivePreviewExamIdx(0);
        setAllSubPreview({
          fileName: file.name,
          batches: matrixResult.batches,
          unmatchedSheets: matrixResult.unmatchedSheets,
          totalEntries: matrixResult.batches.reduce((s, b) => s + (b.isLocked ? 0 : b.totalEntries), 0),
        });
        return;
      }

      // 2. Fallback: Standard multi-sheet (1 tab per exam) or single-sheet Excel/CSV
      const sheets = await parseExcelWorkbookBySheet(file);
      if (sheets.length === 0) {
        setErr('Uploaded Excel/CSV file is empty.');
        return;
      }

      const batches: AllSubPreviewBatch[] = [];
      const unmatchedSheets: string[] = [];
      const selectedExamObj = examList.find((e: any) => e.id === examId) || examList[0];

      const getExamColKey = (rows: Array<Record<string, any>>) => {
        for (const r of rows) {
          for (const k of Object.keys(r)) {
            if (['exam', 'examname', 'examcode', 'term'].includes(normalizeKey(k))) {
              return k;
            }
          }
        }
        return null;
      };

      if (sheets.length === 1) {
        const single = sheets[0];
        const examCol = getExamColKey(single.rows);
        if (examCol) {
          // Single sheet with an Exam column (stacked rows for multiple exams)
          const grouped = new Map<number, { exam: any; rows: Array<Record<string, any>> }>();
          for (const r of single.rows) {
            const label = String(r[examCol] || '').trim();
            if (!label) continue;
            const matchedEx = matchExamByLabel(label, examList);
            if (!matchedEx) {
              if (!unmatchedSheets.includes(`Exam "${label}"`)) unmatchedSheets.push(`Exam "${label}"`);
              continue;
            }
            const cur = grouped.get(matchedEx.id) || { exam: matchedEx, rows: [] };
            cur.rows.push(r);
            grouped.set(matchedEx.id, cur);
          }
          for (const g of grouped.values()) {
            const b = await buildPreviewBatch(g.exam, g.rows, `Column: ${examCol}`);
            if (b) batches.push(b);
          }
        } else {
          // Single sheet without Exam column -> match tab name if possible, else use selected Exam dropdown
          const tabMatch = matchExamByLabel(single.sheetName, examList) || selectedExamObj;
          const b = await buildPreviewBatch(tabMatch, single.rows, `Sheet: ${single.sheetName}`);
          if (b) batches.push(b);
        }
      } else {
        // Multi-sheet workbook: 1 tab per Exam
        for (const sh of sheets) {
          const matchedEx = matchExamByLabel(sh.sheetName, examList);
          if (!matchedEx) {
            unmatchedSheets.push(sh.sheetName);
            continue;
          }
          const b = await buildPreviewBatch(matchedEx, sh.rows, `Sheet: ${sh.sheetName}`);
          if (b) {
            batches.push(b);
          } else {
            unmatchedSheets.push(`${sh.sheetName} (no matching subjects/students)`);
          }
        }
      }

      if (batches.length === 0) {
        setErr(
          'No exams/subjects matched this class. Download "All-Exams Template" (1 tab per exam) or "All-Subjects Template" and check tab/column names.'
        );
        return;
      }

      setActivePreviewExamIdx(0);
      setAllSubPreview({
        fileName: file.name,
        batches,
        unmatchedSheets,
        totalEntries: batches.reduce((s, b) => s + (b.isLocked ? 0 : b.totalEntries), 0),
      });
    } catch (e: any) {
      setErr(e.message || 'Failed to read Excel workbook.');
    } finally {
      setAllSubBusy(false);
    }
  };

  // Parses Excel TSV clipboard text properly (supports quoted cells with embedded newlines like "UT I\n(20)")
  const parseTsvToMatrix = (raw: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      const next = raw[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else if (ch === '\r' && next === '\n') {
          cell += ' ';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          cell += ' ';
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"' && cell.length === 0) {
          inQuotes = true;
        } else if (ch === '\t') {
          row.push(cell.trim());
          cell = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(cell.trim());
          rows.push(row);
          row = [];
          cell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell.trim());
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell.trim());
      rows.push(row);
    }
    // Trim trailing completely blank lines (keep internal blank cells/lines intact)
    while (rows.length > 0 && rows[rows.length - 1].every((c) => c === '')) {
      rows.pop();
    }
    return rows;
  };

  const applySingleColumnValuesToDraft = (
    startStudentId: number | null,
    lines: string[],
    pairByRoll = false,
    targetExam: 1 | 2 = 1
  ): number => {
    const sheetRows = targetExam === 2 ? marksSheet2.rows : marksSheet.rows;
    const visibleRows = (
      showUnoptedStudents ? sheetRows : sheetRows.filter((r: any) => r.isOpted !== false)
    ).filter((r: any) => r.isOpted !== false);

    if (visibleRows.length === 0) return 0;

    const setter = targetExam === 2 ? setDraftMarks2 : setDraftMarks;
    let applied = 0;
    setter((prev) => {
      const next = { ...prev };
      if (pairByRoll) {
        // Expecting [RollNo, Mark] rows
        for (const rawLine of lines) {
          const parts = rawLine.split('\t').map((p) => p.trim());
          const rollNum = Number(parts[0]);
          const valStr = String(parts[1] ?? '').trim();
          if (!Number.isFinite(rollNum) || !valStr) continue;
          const target = visibleRows.find((r: any) => Number(r.rollNo) === rollNum);
          if (!target) continue;
          const upper = valStr.toUpperCase();
          const cur = next[target.studentId] || { marksObtained: '', resultCode: 'NUMERIC', remarks: '' };
          if (['AB', 'ABSENT', 'A'].includes(upper)) {
            next[target.studentId] = { ...cur, resultCode: 'AB', marksObtained: '' };
            applied++;
          } else if (['EX', 'EXEMPT', 'EXEMPTED'].includes(upper)) {
            next[target.studentId] = { ...cur, resultCode: 'EX', marksObtained: '' };
            applied++;
          } else if (['NA', 'N/A'].includes(upper)) {
            next[target.studentId] = { ...cur, resultCode: 'NA', marksObtained: '' };
            applied++;
          } else {
            const num = Number(valStr);
            if (Number.isFinite(num)) {
              next[target.studentId] = { ...cur, resultCode: 'NUMERIC', marksObtained: String(num) };
              applied++;
            }
          }
        }
        return next;
      }

      const startIdx = startStudentId
        ? visibleRows.findIndex((r: any) => r.studentId === startStudentId)
        : 0;
      if (startIdx < 0) return prev;

      for (let i = 0; i < lines.length && startIdx + i < visibleRows.length; i++) {
        const valStr = String(lines[i] ?? '').trim();
        if (valStr === '') continue; // Skip blank cell — don't erase existing mark
        const target = visibleRows[startIdx + i];
        const upper = valStr.toUpperCase();
        const cur = next[target.studentId] || { marksObtained: '', resultCode: 'NUMERIC', remarks: '' };
        if (['AB', 'ABSENT', 'A'].includes(upper)) {
          next[target.studentId] = { ...cur, resultCode: 'AB', marksObtained: '' };
          applied++;
        } else if (['EX', 'EXEMPT', 'EXEMPTED'].includes(upper)) {
          next[target.studentId] = { ...cur, resultCode: 'EX', marksObtained: '' };
          applied++;
        } else if (['NA', 'N/A'].includes(upper)) {
          next[target.studentId] = { ...cur, resultCode: 'NA', marksObtained: '' };
          applied++;
        } else {
          const num = Number(valStr);
          if (Number.isFinite(num)) {
            next[target.studentId] = { ...cur, resultCode: 'NUMERIC', marksObtained: String(num) };
            applied++;
          }
        }
      }
      return next;
    });
    return applied;
  };

  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    studentId: number,
    rollNo: number,
    targetExam: 1 | 2 = 1
  ) => {
    const targetSheet = targetExam === 2 ? marksSheet2 : marksSheet;
    if (targetSheet.exam?.isLocked) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    const matrix = parseTsvToMatrix(text);
    const isCodeOnly =
      matrix.length === 1 &&
      matrix[0].length === 1 &&
      ['AB', 'ABSENT', 'EX', 'EXEMPT', 'NA', 'N/A'].includes(matrix[0][0].toUpperCase());
    if (matrix.length <= 1 && !isCodeOnly) {
      // Single numeric value — let native input paste work normally
      return;
    }
    e.preventDefault();
    const values = matrix.map((row) => row[0] ?? '');
    const count = applySingleColumnValuesToDraft(studentId, values, false, targetExam);
    if (count > 0) {
      setErr('');
      setMsg(
        `Pasted ${count} mark${count === 1 ? '' : 's'} into ${targetSheet.exam?.name || `Exam ${targetExam}`} starting from Roll ${rollNo}. Click Save Marks to save.`
      );
    }
  };

  const handleApplyPastedMarks = async () => {
    setPasteErr('');
    if (!pasteText.trim()) {
      setPasteErr('Pehle Excel se marks copy karke neeche box mein paste karein (Ctrl+V).');
      return;
    }
    const matrix = parseTsvToMatrix(pasteText);
    if (matrix.length === 0) {
      setPasteErr('No valid rows found in pasted text.');
      return;
    }

    const examList = classExams.length > 0 ? classExams : masters?.exams || [];
    const maxCols = matrix.reduce((m, r) => Math.max(m, r.length), 0);

    // Case A & B: Multi-column table with headers (either 2-row Subject×Exam matrix OR 1-row Subject table)
    if (maxCols >= 3 && matrix.length >= 2) {
      setPasteBusy(true);
      try {
        // A. Try 2-row merged Subject × Exam matrix (like UT I (20) | H.Y (80) | TOTAL (100))
        const rawSheets: RawExcelSheet[] = [{ sheetName: 'Pasted Excel', matrix, merges: [] }];
        const matrixResult = await tryBuildMatrixBatches(rawSheets, examList);
        if (matrixResult && matrixResult.batches.length > 0) {
          setShowPasteModal(false);
          setPasteText('');
          setActivePreviewExamIdx(0);
          setAllSubPreview({
            fileName: 'Pasted from Excel (Matrix)',
            batches: matrixResult.batches,
            unmatchedSheets: matrixResult.unmatchedSheets,
            totalEntries: matrixResult.batches.reduce((s, b) => s + (b.isLocked ? 0 : b.totalEntries), 0),
          });
          return;
        }

        // B. Try 1-row header table (Roll No | Student Name | English | Hindi | ...) for selected Exam
        const headers = matrix[0].map((h, i) => h || `Col_${i + 1}`);
        const objRows = matrix.slice(1).map((r) => {
          const obj: Record<string, any> = {};
          headers.forEach((h, i) => {
            obj[h] = r[i] ?? '';
          });
          return obj;
        });
        const selectedExamObj = examList.find((e: any) => e.id === examId) || examList[0];
        if (selectedExamObj) {
          const batch = await buildPreviewBatch(selectedExamObj, objRows, 'Pasted from Excel');
          if (batch) {
            setShowPasteModal(false);
            setPasteText('');
            setActivePreviewExamIdx(0);
            setAllSubPreview({
              fileName: 'Pasted from Excel',
              batches: [batch],
              unmatchedSheets: [],
              totalEntries: batch.isLocked ? 0 : batch.totalEntries,
            });
            return;
          }
        }
      } catch (e: any) {
        setPasteErr(e.message || 'Failed to parse pasted Excel table.');
        return;
      } finally {
        setPasteBusy(false);
      }
    }

    // Case C: Single-subject paste (either [Mark] per row OR [RollNo, Mark] per row)
    if (marksSheet.exam?.isLocked) {
      setPasteErr('Ye exam locked hai. Pehle Unlock karein.');
      return;
    }

    const isTwoColRollPair =
      maxCols === 2 &&
      matrix.some((r) => r.length >= 2 && Number.isFinite(Number(r[0])) && r[0] !== '' && r[1] !== '');

    let dataRows = matrix;
    // Skip optional header row like "Marks" / "Roll No\tMarks"
    if (dataRows.length > 1) {
      const firstCell = (dataRows[0][0] || '').toLowerCase();
      const secondCell = (dataRows[0][1] || '').toLowerCase();
      if (
        /roll|mark|score|student|obtained/.test(firstCell) ||
        /mark|score|obtained/.test(secondCell)
      ) {
        dataRows = dataRows.slice(1);
      }
    }

    let applied = 0;
    if (isTwoColRollPair) {
      applied = applySingleColumnValuesToDraft(
        null,
        dataRows.map((r) => `${r[0] ?? ''}\t${r[1] ?? ''}`),
        true
      );
    } else {
      applied = applySingleColumnValuesToDraft(
        null,
        dataRows.map((r) => r[0] ?? ''),
        false
      );
    }

    if (applied === 0) {
      setPasteErr(
        'Koi matching marks/headers nahi mile. Single column marks paste karein ya Excel se Roll No + Subject headers ke saath copy karein.'
      );
      return;
    }

    setShowPasteModal(false);
    setPasteText('');
    setErr('');
    setMsg(
      `Pasted ${applied} mark${applied === 1 ? '' : 's'} into ${marksSheet.subject?.name || 'current subject'}. Please check and click "Save Marks".`
    );
  };

  const handleConfirmAllSubjectsImport = async () => {
    if (!allSubPreview) return;
    setAllSubBusy(true);
    setErr('');
    setMsg('');
    try {
      let savedExams = 0;
      let savedSubjects = 0;
      let savedEntries = 0;
      const skippedLocked: string[] = [];

      for (const batch of allSubPreview.batches) {
        if (batch.isLocked) {
          skippedLocked.push(batch.examName);
          continue;
        }
        const importByStudent: Record<
          number,
          Record<number, { marksObtained: number | null; resultCode: string; skip: boolean }>
        > = {};
        for (const sRow of batch.studentRows) {
          importByStudent[sRow.studentId] = sRow.values;
        }

        let batchHadSave = false;
        for (const sub of batch.matchedSubjects) {
          if (sub.updatedCount === 0) continue;
          const entries = sub.sheetRows
            .filter((r: any) => r.isOpted !== false)
            .map((r: any) => {
              const incoming = importByStudent[r.studentId]?.[sub.subjectId];
              if (incoming && !incoming.skip) {
                savedEntries++;
                return {
                  studentId: r.studentId,
                  marksObtained: incoming.resultCode === 'NUMERIC' ? incoming.marksObtained : null,
                  resultCode: incoming.resultCode,
                  remarks: r.remarks || '',
                };
              }
              return {
                studentId: r.studentId,
                marksObtained: r.resultCode === 'NUMERIC' ? r.marksObtained ?? null : null,
                resultCode: r.resultCode || 'NUMERIC',
                remarks: r.remarks || '',
              };
            });

          await erpRpc('marks:saveBatch', {
            sessionId,
            examId: batch.examId,
            classId,
            sectionId,
            subjectId: sub.subjectId,
            maxMarks: sub.defaultMaxMarks,
            allowNegative,
            entries,
          });
          savedSubjects++;
          batchHadSave = true;
        }
        if (batchHadSave) savedExams++;
      }

      setAllSubPreview(null);
      const lockedNote =
        skippedLocked.length > 0 ? ` (Skipped locked exams: ${skippedLocked.join(', ')})` : '';
      setMsg(
        `Imported ${savedEntries} marks across ${savedSubjects} subject sheets in ${savedExams} exam(s) for Class ${clsName}-${secName}!${lockedNote}`
      );
      loadMarksSheet();
    } catch (e: any) {
      setErr(e.message || 'Failed to save imported marks.');
    } finally {
      setAllSubBusy(false);
    }
  };

  // ---- REPORT CARD STATE ----
  const [rcExamMode, setRcExamMode] = useState<'SINGLE' | 'HALF_YEARLY_CONSOLIDATED' | 'ANNUAL_CONSOLIDATED'>('HALF_YEARLY_CONSOLIDATED');
  const [rcSingleExamId, setRcSingleExamId] = useState<number>(examId);
  useEffect(() => {
    if (classExams.length > 0 && !classExams.some((e: any) => e.id === rcSingleExamId)) {
      const eq = pickEquivalentExamId(rcSingleExamId, activeExamsAll, selectedClassObj);
      if (eq) setRcSingleExamId(eq);
    }
  }, [classId, masters?.exams]);
  const [rcData, setRcData] = useState<any>(null);
  const [rcStudentId, setRcStudentId] = useState<number>(initialStudentId || 0);
  const [rcPrintScope, setRcPrintScope] = useState<'single' | 'class'>('single');
  const [rcShowPhoto, setRcShowPhoto] = useState<boolean>(() => {
    if (masters?.uiPreferences?.rcShowPhoto !== undefined) {
      return masters.uiPreferences.rcShowPhoto !== false;
    }
    try {
      const saved = localStorage.getItem('sgtb_rc_show_photo');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [rcShowCoScholasticValues, setRcShowCoScholasticValues] = useState<boolean>(() => {
    if (masters?.uiPreferences?.rcShowCoScholastic !== undefined) {
      return masters.uiPreferences.rcShowCoScholastic !== false;
    }
    try {
      const saved = localStorage.getItem('sgtb_rc_show_coscholastic');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [rcShowAttendanceValues, setRcShowAttendanceValues] = useState<boolean>(() => {
    if (masters?.uiPreferences?.rcShowAttendance !== undefined) {
      return masters.uiPreferences.rcShowAttendance !== false;
    }
    try {
      const saved = localStorage.getItem('sgtb_rc_show_attendance');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const prefs = masters?.uiPreferences;
    if (!prefs) return;
    if (prefs.rcShowPhoto !== undefined) {
      const val = prefs.rcShowPhoto !== false;
      setRcShowPhoto(val);
      try {
        localStorage.setItem('sgtb_rc_show_photo', String(val));
      } catch {
        // ignore storage errors
      }
    }
    if (prefs.rcShowCoScholastic !== undefined) {
      const val = prefs.rcShowCoScholastic !== false;
      setRcShowCoScholasticValues(val);
      try {
        localStorage.setItem('sgtb_rc_show_coscholastic', String(val));
      } catch {
        // ignore storage errors
      }
    }
    if (prefs.rcShowAttendance !== undefined) {
      const val = prefs.rcShowAttendance !== false;
      setRcShowAttendanceValues(val);
      try {
        localStorage.setItem('sgtb_rc_show_attendance', String(val));
      } catch {
        // ignore storage errors
      }
    }
  }, [masters?.uiPreferences]);

  const toggleRcShowPhoto = (checked: boolean) => {
    setRcShowPhoto(checked);
    try {
      localStorage.setItem('sgtb_rc_show_photo', String(checked));
    } catch {
      // ignore storage errors
    }
    void erpRpc('settings:savePreferences', { rcShowPhoto: checked }).catch(() => {});
  };

  const toggleRcShowCoScholasticValues = (checked: boolean) => {
    setRcShowCoScholasticValues(checked);
    try {
      localStorage.setItem('sgtb_rc_show_coscholastic', String(checked));
    } catch {
      // ignore storage errors
    }
    void erpRpc('settings:savePreferences', { rcShowCoScholastic: checked }).catch(() => {});
  };

  const toggleRcShowAttendanceValues = (checked: boolean) => {
    setRcShowAttendanceValues(checked);
    try {
      localStorage.setItem('sgtb_rc_show_attendance', String(checked));
    } catch {
      // ignore storage errors
    }
    void erpRpc('settings:savePreferences', { rcShowAttendance: checked }).catch(() => {});
  };

  useEffect(() => {
    if (initialStudentId) {
      setRcStudentId(initialStudentId);
      setRcPrintScope('single');
    }
  }, [initialStudentId]);

  const loadReportCard = async () => {
    if (!classId || !sectionId) return;
    setErr('');
    try {
      const res = await erpRpc('results:class', {
        sessionId,
        classId,
        sectionId,
        examMode: rcExamMode,
        examId: rcSingleExamId,
      });
      setRcData(res);
      const preferred = initialStudentId && res.students.some((s: any) => s.studentId === initialStudentId)
        ? initialStudentId
        : rcStudentId && res.students.some((s: any) => s.studentId === rcStudentId)
        ? rcStudentId
        : res.students[0]?.studentId || 0;
      setRcStudentId(preferred);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (subTab === 'report_card') loadReportCard();
  }, [subTab, sessionId, classId, sectionId, rcExamMode, rcSingleExamId, liveTick]);

  const activeReportStudent = rcData?.students?.find((s: any) => s.studentId === rcStudentId) || rcData?.students?.[0];
  const classLabelForRc = masters?.classes?.find((c: any) => c.id === classId)?.name || 'Class';
  const sectionLabelForRc = sections.find((s: any) => s.id === sectionId)?.name || '';

  // ---- CUMULATIVE MARKSHEET STATE ----
  const getBoardCumDefaultKeys = (examsList: any[]) => {
    const pbKeys = examsList.filter((ex: any) => isPreboardExam(ex)).map((ex: any) => `EXAM_${ex.id}`);
    return ['HALF_YEARLY_CONSOLIDATED', ...pbKeys];
  };
  const [cumSelectedKeys, setCumSelectedKeys] = useState<string[]>(() =>
    isBoardClass10Or12(selectedClassObj) ? getBoardCumDefaultKeys(classExams) : ['ANNUAL_CONSOLIDATED']
  );
  const [cumShowCustomLayout, setCumShowCustomLayout] = useState(false);
  const [cumIncludeGradeDist, setCumIncludeGradeDist] = useState(true);
  const [cumIncludeSubjectAvg, setCumIncludeSubjectAvg] = useState(true);
  const [cumData, setCumData] = useState<any>(null);
  const [cumLoading, setCumLoading] = useState(false);

  useEffect(() => {
    const isBoard = isBoardClass10Or12(selectedClassObj);
    if (isBoard) {
      const boardKeys = getBoardCumDefaultKeys(classExams);
      const hasInvalidBoardKey =
        cumSelectedKeys.includes('ANNUAL_CONSOLIDATED') ||
        cumSelectedKeys.some((k) => k.startsWith('EXAM_') && !classExams.some((ex: any) => `EXAM_${ex.id}` === k));
      if (hasInvalidBoardKey) {
        setCumSelectedKeys(boardKeys);
        setCumShowCustomLayout(false);
      }
    } else {
      const hasInvalidRegularKey = cumSelectedKeys.some(
        (k) => k.startsWith('EXAM_') && !classExams.some((ex: any) => `EXAM_${ex.id}` === k)
      );
      if (hasInvalidRegularKey) {
        setCumSelectedKeys(['ANNUAL_CONSOLIDATED']);
        setCumShowCustomLayout(false);
      }
    }
  }, [classId, masters?.exams]);

  const loadCumulative = async () => {
    if (!classId) return;
    setCumLoading(true);
    setErr('');
    try {
      const res = await erpRpc('results:cumulative', {
        sessionId,
        classId,
        sectionId: sectionId || undefined,
        selectedKeys: cumSelectedKeys,
      });
      setCumData(res);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setCumLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'cumulative') loadCumulative();
  }, [subTab, sessionId, classId, sectionId, cumSelectedKeys, liveTick]);

  // ---- MERIT & ANALYSIS STATE ----
  const [weakThreshold, setWeakThreshold] = useState(33);
  const [meritData, setMeritData] = useState<any>(null);
  const [meritExamMode, setMeritExamMode] = useState<'SINGLE' | 'HALF_YEARLY_CONSOLIDATED' | 'ANNUAL_CONSOLIDATED'>('SINGLE');
  const [meritClassFilter, setMeritClassFilter] = useState<number>(0);
  const [analysisTab, setAnalysisTab] = useState<'categories' | 'slow' | 'teachers' | 'top10' | 'exam_diff'>('categories');
  const [teacherViewMode, setTeacherViewMode] = useState<'teacherwise' | 'classwise'>('classwise');
  const [teacherFilterId, setTeacherFilterId] = useState<number>(0);
  const [top10ViewMode, setTop10ViewMode] = useState<'class_section' | 'class'>('class_section');
  const [meritSectionFilter, setMeritSectionFilter] = useState<string>('');
  useEffect(() => {
    if (subTab === 'merit') {
      erpRpc('results:meritAndAnalysis', {
        sessionId,
        examId: meritExamMode === 'SINGLE' ? examId : undefined,
        examMode: meritExamMode,
        classId: meritClassFilter || undefined,
        weakThreshold,
      })
        .then(setMeritData)
        .catch((e) => setErr(e.message));
    }
  }, [subTab, sessionId, examId, meritExamMode, meritClassFilter, weakThreshold, liveTick]);

  // ---- BLANK MARKS SLIP STATE ----
  const [slipSectionId, setSlipSectionId] = useState<number>(0); // 0 = All Sections
  const [slipSubjectId, setSlipSubjectId] = useState<number>(0); // 0 = All Subjects Matrix
  const [slipData, setSlipData] = useState<any>(null);
  const [slipLoading, setSlipLoading] = useState(false);

  const loadBlankSlip = async () => {
    if (!classId || !examId) return;
    setSlipLoading(true);
    setErr('');
    try {
      const res = await erpRpc('marks:blankSlip', {
        sessionId,
        classId,
        sectionId: slipSectionId || undefined,
        examId,
        subjectId: slipSubjectId || undefined,
      });
      setSlipData(res);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSlipLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'blank_slip') {
      loadBlankSlip();
    }
  }, [subTab, sessionId, classId, slipSectionId, examId, slipSubjectId, liveTick]);

  useEffect(() => {
    if (sections && sections.length > 0) {
      if (slipSectionId !== 0 && !sections.some((s: any) => s.id === slipSectionId)) {
        setSlipSectionId(sections[0].id);
      }
    }
  }, [classId, sections, slipSectionId]);

  useEffect(() => {
    if (slipSubjectId && !allocatedSubjects.some((a: any) => a.subjectId === slipSubjectId)) {
      setSlipSubjectId(0);
    }
  }, [classId, allocatedSubjects, slipSubjectId]);

  // ---- STUDENT PROGRESS CARD STATE ----
  const [progressStudentId, setProgressStudentId] = useState<number>(initialStudentId || 1);
  const [allClassStudents, setAllClassStudents] = useState<any[]>([]);
  const [progressData, setProgressData] = useState<any>(null);

  useEffect(() => {
    if (initialStudentId) setProgressStudentId(initialStudentId);
  }, [initialStudentId]);

  useEffect(() => {
    if (subTab === 'progress') {
      erpRpc('students:list', { sessionId, status: 'Active' })
        .then((list: any[]) => {
          setAllClassStudents(list);
          const targetId = progressStudentId && list.some((s) => s.id === progressStudentId) ? progressStudentId : list[0]?.id;
          if (targetId) {
            setProgressStudentId(targetId);
            erpRpc('results:studentProgress', { sessionId, studentId: targetId })
              .then(setProgressData)
              .catch((e) => setErr(e.message));
          }
        })
        .catch((e) => setErr(e.message));
    }
  }, [subTab, sessionId]);

  useEffect(() => {
    if (subTab === 'progress' && progressStudentId) {
      erpRpc('results:studentProgress', { sessionId, studentId: progressStudentId }).then(setProgressData).catch(() => {});
    }
  }, [progressStudentId, liveTick]);

  // ---- REMEDIAL TRACKER STATE ----
  const [remedials, setRemedials] = useState<any[]>([]);
  const [newRem, setNewRem] = useState({
    studentId: 0,
    subjectId: allocatedSubjects[0]?.subjectId || masters?.subjects?.[0]?.id || 1,
    assignedTeacherId: masters?.teachers?.[0]?.id || 1,
    weaknessReason: '',
    planDescription: '',
    startDate: new Date().toISOString().slice(0, 10),
    reviewDate: '2027-01-20',
    baselineMarks: 22,
    targetMarks: 50,
    status: 'Planned',
    followupRemarks: '',
  });

  const loadRemedials = async () => {
    try {
      const [list, stuList] = await Promise.all([
        erpRpc('remedial:list', { sessionId }),
        erpRpc('students:list', { sessionId, status: 'Active' }),
      ]);
      setRemedials(list);
      setAllClassStudents(stuList);
      if (!newRem.studentId && stuList[0]) {
        setNewRem((r) => ({ ...r, studentId: stuList[0].id }));
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (subTab === 'remedial') loadRemedials();
  }, [subTab, sessionId]);

  const profile = masters?.profile;
  const sessionName = masters?.sessions?.find((s: any) => s.id === sessionId)?.name || '2026–2027';
  const clsName = masters?.classes?.find((c: any) => c.id === classId)?.name || '';
  const secName = sections.find((s: any) => s.id === sectionId)?.name || '';

  return (
    <div className="space-y-4">
      {/* Sub-module Navigation */}
      <div className="no-print flex flex-wrap gap-1.5 bg-white border border-slate-200 p-2 rounded-xl">
        {[
          { id: 'marks', label: 'Marks Entry & Lock' },
          { id: 'report_card', label: 'Report Card (A4 Portrait)' },
          { id: 'cumulative', label: 'Cumulative Marksheet (A4 Landscape)' },
          { id: 'merit', label: 'Merit List & Result Analysis' },
          { id: 'blank_slip', label: 'Blank Marks Slip' },
          { id: 'progress', label: 'Student Progress Card' },
          { id: 'remedial', label: 'Remedial Action Tracker' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSubTab(t.id as any);
              setMsg('');
              setErr('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
              subTab === t.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="no-print p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {err && <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{err}</div>}

      {/* 1. MARKS ENTRY */}
      {subTab === 'marks' && (() => {
        const activeExamsList = classExams;
        const isTwoMode = marksEntryMode === 'TWO_EXAMS' && activeExamsList.length >= 2 && exam2Id && exam2Id !== examId;
        const e1Name = marksSheet.exam?.name || activeExamsList.find((e: any) => e.id === examId)?.name || 'Exam 1';
        const e2Name = marksSheet2.exam?.name || activeExamsList.find((e: any) => e.id === exam2Id)?.name || 'Exam 2';
        const e1Locked = Boolean(marksSheet.exam?.isLocked);
        const e2Locked = Boolean(marksSheet2.exam?.isLocked);
        const visibleRows1 = showUnoptedStudents ? marksSheet.rows : marksSheet.rows.filter((r: any) => r.isOpted !== false);
        const sheet2ByStudent = new Map<number, any>((marksSheet2.rows || []).map((r2: any) => [r2.studentId, r2]));
        const focusNextMarksRow = (col: 1 | 2, nextIdx: number) => {
          const el = document.querySelector<HTMLInputElement>(`input[data-marks-col="${col}"][data-marks-row="${nextIdx}"]`);
          if (el && !el.disabled) {
            el.focus();
            el.select();
          }
        };

        return (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Entry Mode</label>
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setMarksEntryMode('SINGLE')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                      marksEntryMode === 'SINGLE' ? 'bg-[#0B1F3A] text-white' : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    1 Exam
                  </button>
                  <button
                    type="button"
                    disabled={activeExamsList.length < 2}
                    onClick={() => {
                      if (exam2Id === examId) {
                        const alt = activeExamsList.find((e: any) => e.id !== examId);
                        if (alt?.id) setExam2Id(alt.id);
                      }
                      setMarksEntryMode('TWO_EXAMS');
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-40 ${
                      marksEntryMode === 'TWO_EXAMS' ? 'bg-[#0B1F3A] text-[#F4C44E]' : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                    title="Enter marks for 2 exams side-by-side together"
                  >
                    2 Exams
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">{marksEntryMode === 'TWO_EXAMS' ? 'Exam 1' : 'Exam'}</label>
                <select
                  value={examId}
                  onChange={(e) => {
                    const nextE1 = Number(e.target.value);
                    setExamId(nextE1);
                    if (nextE1 === exam2Id) {
                      const alt = activeExamsList.find((ex: any) => ex.id !== nextE1);
                      if (alt?.id) setExam2Id(alt.id);
                    }
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                >
                  {activeExamsList.map((ex: any) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.weightage}%) {ex.isLocked ? '[Locked]' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {marksEntryMode === 'TWO_EXAMS' && (
                <div>
                  <label className="block font-semibold text-indigo-700 mb-1">Exam 2</label>
                  <select
                    value={exam2Id}
                    onChange={(e) => setExam2Id(Number(e.target.value))}
                    className="px-2.5 py-1.5 border border-indigo-300 bg-indigo-50/40 rounded-lg font-medium text-[#0B1F3A]"
                  >
                    {activeExamsList
                      .filter((ex: any) => ex.id !== examId)
                      .map((ex: any) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name} ({ex.weightage}%) {ex.isLocked ? '[Locked]' : ''}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Class</label>
                <select value={classId} onChange={(e) => setClassId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Section</label>
                <select value={sectionId} onChange={(e) => setSectionId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  {sections.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Subject</label>
                <select value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  {allocatedSubjects.map((a: any) => <option key={a.subjectId} value={a.subjectId}>{a.subjectName}</option>)}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 mr-2">
                <input type="checkbox" checked={allowNegative} onChange={(e) => setAllowNegative(e.target.checked)} />
                <span>Allow Negative</span>
              </label>
              <label className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg cursor-pointer hover:bg-slate-50 flex items-center gap-1">
                <Upload className="w-3.5 h-3.5" /> Import Excel
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    handleMarksImport(f);
                  }}
                />
              </label>
              <label
                className={`px-3 py-1.5 bg-[#0B1F3A] text-[#F4C44E] text-xs font-bold rounded-lg cursor-pointer hover:bg-[#132D52] flex items-center gap-1 ${
                  allSubBusy || allocatedSubjects.length === 0 ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <Upload className="w-3.5 h-3.5" /> Import All Subjects / Exams
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    handleAllSubjectsImportFile(f);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={allSubBusy || allocatedSubjects.length === 0}
                onClick={() => {
                  setPasteErr('');
                  setPasteText('');
                  setShowPasteModal(true);
                }}
                className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1"
              >
                <ClipboardPaste className="w-3.5 h-3.5" /> Paste from Excel
              </button>
              <button
                type="button"
                disabled={allSubBusy || allocatedSubjects.length === 0}
                onClick={handleDownloadAllSubjectsTemplate}
                className="px-3 py-1.5 border border-emerald-600/40 text-xs font-semibold rounded-lg flex items-center gap-1 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> All-Subjects Template
              </button>
              <button
                type="button"
                disabled={allSubBusy || allocatedSubjects.length === 0}
                onClick={handleDownloadAllExamsTemplate}
                className="px-3 py-1.5 border border-[#C89B3C] text-xs font-bold rounded-lg flex items-center gap-1 bg-[#FFF8DB] text-[#0B1F3A] hover:bg-[#FDE68A] disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#A67C24]" /> All-Exams Template
              </button>
              <button
                type="button"
                onClick={() => {
                  const sampleRows = (marksSheet?.rows || []).length > 0
                    ? marksSheet.rows.map((r: any) => ({
                        Roll_No: r.rollNo,
                        Student_ID: r.studentCode,
                        Student_Name: r.studentName,
                        Father_Name: r.fatherName,
                        Max_Marks: marksSheet.defaultMaxMarks,
                        Marks_Obtained: r.marksObtained ?? '',
                        Remarks: r.remarks || '',
                      }))
                    : [
                        {
                          Roll_No: 1,
                          Student_ID: 'SGTB-2026-0001',
                          Student_Name: 'Aarav Sharma',
                          Father_Name: 'Ramesh Sharma',
                          Max_Marks: 80,
                          Marks_Obtained: 72,
                          Remarks: '',
                        },
                      ];
                  exportRowsToExcel(sampleRows, `Marks_Template_${clsName}_${secName}.xlsx`, 'Template');
                }}
                className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg flex items-center gap-1 bg-white text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Download Marks Template
              </button>
              <button
                onClick={() => {
                  if (isTwoMode) {
                    exportRowsToExcel(
                      marksSheet.rows.map((r: any) => {
                        const r2 = sheet2ByStudent.get(r.studentId);
                        const d1 = draftMarks[r.studentId];
                        const d2 = draftMarks2[r.studentId];
                        const m1 = d1?.resultCode === 'NUMERIC' && d1.marksObtained !== '' ? Number(d1.marksObtained) : null;
                        const m2 = d2?.resultCode === 'NUMERIC' && d2.marksObtained !== '' ? Number(d2.marksObtained) : null;
                        return {
                          Student_ID: r.studentCode,
                          Roll_No: r.rollNo,
                          Student_Name: r.studentName,
                          Father_Name: r.fatherName,
                          [`${e1Name}_Max`]: marksSheet.defaultMaxMarks,
                          [`${e1Name}_Marks`]: d1?.resultCode === 'NUMERIC' ? d1.marksObtained : d1?.resultCode || '',
                          [`${e1Name}_Result`]: r.result,
                          [`${e2Name}_Max`]: marksSheet2.defaultMaxMarks,
                          [`${e2Name}_Marks`]: d2?.resultCode === 'NUMERIC' ? d2.marksObtained : d2?.resultCode || '',
                          [`${e2Name}_Result`]: r2?.result || '',
                          Combined_Total: m1 !== null || m2 !== null ? (m1 ?? 0) + (m2 ?? 0) : '',
                        };
                      }),
                      `Marks_${clsName}_${secName}_${e1Name}_${e2Name}.xlsx`
                    );
                  } else {
                    exportRowsToExcel(
                      marksSheet.rows.map((r: any) => ({
                        Student_ID: r.studentCode,
                        Roll_No: r.rollNo,
                        Student_Name: r.studentName,
                        Father_Name: r.fatherName,
                        Max_Marks: r.maxMarks,
                        Marks_Obtained: r.resultCode === 'NUMERIC' ? r.marksObtained ?? '' : r.resultCode,
                        Grade: r.grade,
                        Result: r.result,
                      })),
                      `Marks_${clsName}_${secName}.xlsx`
                    );
                  }
                }}
                className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel
              </button>
              {allocatedSubjects.length > 0 && (
                <button
                  type="button"
                  onClick={openSubjectChoiceModal}
                  className="px-3 py-1.5 border border-[#C89B3C] bg-[#FFF8DB] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#FDE68A] flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  {hasThirdLangChoice && hasMathBioChoice
                    ? hasPusAlloc && thirdLangAllocs.length < 2
                      ? 'Subject Choice (Maths/Bio · P/U/S)'
                      : 'Subject Choice (Maths/Bio · Pun/Urdu/Skt)'
                    : hasPusAlloc && thirdLangAllocs.length < 2
                    ? 'Subject Choice (P/U/S: Punjabi / Urdu / Sanskrit)'
                    : hasThirdLangChoice
                    ? 'Subject Choice (Punjabi / Urdu / Sanskrit)'
                    : hasMathBioChoice
                    ? 'Subject Choice (Maths / Bio)'
                    : 'Subject Choice'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSlipSectionId(sectionId || 0);
                  setSlipSubjectId(subjectId || 0);
                  setSubTab('blank_slip');
                }}
                className="px-3 py-1.5 border border-slate-300 bg-white text-[#0B1F3A] text-xs font-semibold rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <ClipboardList className="w-3.5 h-3.5" /> Blank Slip
              </button>
              <button
                onClick={handleSaveMarks}
                disabled={savingMarks || (isTwoMode ? e1Locked && e2Locked : e1Locked)}
                className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] disabled:opacity-50 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {savingMarks ? 'Saving...' : isTwoMode ? 'Save Both Exams Marks' : 'Save Marks'}
              </button>
            </div>
          </div>

          {e1Locked && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between">
              <span>Marks entry is locked for {e1Name}. Blank marks remain unassigned (never zeroed).</span>
              <button
                onClick={async () => {
                  try {
                    await erpRpc('exams:lockOrApprove', { examId, action: 'unlock' });
                    loadMarksSheet();
                  } catch (e: any) {
                    setErr(e.message);
                  }
                }}
                className="font-semibold underline flex items-center gap-1"
              >
                <Unlock className="w-3.5 h-3.5" /> Unlock {e1Name}
              </button>
            </div>
          )}

          {isTwoMode && e2Locked && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between">
              <span>Marks entry is locked for {e2Name}. Blank marks remain unassigned (never zeroed).</span>
              <button
                onClick={async () => {
                  try {
                    await erpRpc('exams:lockOrApprove', { examId: exam2Id, action: 'unlock' });
                    loadMarksSheet();
                  } catch (e: any) {
                    setErr(e.message);
                  }
                }}
                className="font-semibold underline flex items-center gap-1"
              >
                <Unlock className="w-3.5 h-3.5" /> Unlock {e2Name}
              </button>
            </div>
          )}

          {marksSheet.isApplicable === false && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              This subject is currently marked as <strong>Exempt (EX)</strong> for {e1Name} in {clsName} under Exam Master.
            </div>
          )}

          {isTwoMode && marksSheet2.isApplicable === false && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              This subject is currently marked as <strong>Exempt (EX)</strong> for {e2Name} in {clsName} under Exam Master.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className={`${isTwoMode ? 'lg:col-span-12' : 'lg:col-span-8'} bg-white border border-slate-200 rounded-xl overflow-hidden`}>
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {isTwoMode ? (
                    <span className="font-bold text-[#0B1F3A]">
                      2-Exam Marks Entry · {e1Name} (Max {marksSheet.defaultMaxMarks}{marksSheet.isPreboard ? `: ${marksSheet.theoryMaxMarks ?? 80} Th + ${marksSheet.practicalMaxMarks ?? 20} Pr` : ''}) + {e2Name} (Max {marksSheet2.defaultMaxMarks}{marksSheet2.isPreboard ? `: ${marksSheet2.theoryMaxMarks ?? 80} Th + ${marksSheet2.practicalMaxMarks ?? 20} Pr` : ''}) · Combined Max {Number(marksSheet.defaultMaxMarks || 0) + Number(marksSheet2.defaultMaxMarks || 0)}
                    </span>
                  ) : (
                    <span className="font-bold text-[#0B1F3A]">
                      Marks Entry Sheet · Max Marks: {marksSheet.defaultMaxMarks}
                      {marksSheet.isPreboard
                        ? ` (Theory ${marksSheet.theoryMaxMarks ?? 80} + Practical/IA ${marksSheet.practicalMaxMarks ?? 20})`
                        : ''}{' '}
                      · Pass Marks: {marksSheet.defaultPassingMarks ?? Math.max(1, Math.round((marksSheet.defaultMaxMarks || 100) * 0.33))}
                    </span>
                  )}
                  {(marksSheet.isCustomRule || (isTwoMode && marksSheet2.isCustomRule)) && (
                    <span className="px-2 py-0.5 rounded bg-[#FFF8DB] border border-[#E0B145] text-[#0B1F3A] text-[10px] font-bold">
                      Custom Class-Subject Rule
                    </span>
                  )}
                  {(marksSheet.excludedCount || 0) > 0 && (
                    <>
                      <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[10px] font-bold">
                        Showing {marksSheet.optedCount} opted · {marksSheet.excludedCount} opted out
                      </span>
                      <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showUnoptedStudents}
                          onChange={(e) => setShowUnoptedStudents(e.target.checked)}
                        />
                        <span>Show All Students</span>
                      </label>
                    </>
                  )}
                </div>
                <span className="text-slate-500">Leave blank if unmarked (blank ≠ 0). Use AB / EX / NA codes · Press Enter to move down.</span>
              </div>
              <div className="overflow-x-auto">
                {(() => {
                  const isPb1 = Boolean(marksSheet.isPreboard);
                  const isPb2 = Boolean(marksSheet2.isPreboard);
                  const tMax1 = Number(marksSheet.theoryMaxMarks ?? 80);
                  const pMax1 = Number(marksSheet.practicalMaxMarks ?? 20);
                  const tMax2 = Number(marksSheet2.theoryMaxMarks ?? 80);
                  const pMax2 = Number(marksSheet2.practicalMaxMarks ?? 20);
                  const focusPbCell = (col: string, nextIdx: number) => {
                    const el = document.querySelector<HTMLInputElement>(`input[data-marks-col="${col}"][data-marks-row="${nextIdx}"]`);
                    if (el && !el.disabled) {
                      el.focus();
                      el.select();
                    }
                  };

                  return (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    {isTwoMode ? (
                      <>
                        <tr>
                          <th rowSpan={2} className="py-2 px-3 text-right border-r border-slate-200">Roll</th>
                          <th rowSpan={2} className="py-2 px-3 text-left border-r border-slate-200">Student Name</th>
                          <th rowSpan={2} className="py-2 px-3 text-left border-r border-slate-200">Father Name</th>
                          <th colSpan={isPb1 ? 5 : 3} className="py-1.5 px-3 text-center bg-slate-100/90 text-[#0B1F3A] font-bold border-r border-slate-200">
                            {e1Name} (Max {marksSheet.defaultMaxMarks}){e1Locked ? ' 🔒' : ''}
                          </th>
                          <th colSpan={isPb2 ? 5 : 3} className="py-1.5 px-3 text-center bg-indigo-50/80 text-indigo-900 font-bold border-r border-slate-200">
                            {e2Name} (Max {marksSheet2.defaultMaxMarks}){e2Locked ? ' 🔒' : ''}
                          </th>
                          <th rowSpan={2} className="py-2 px-3 text-center bg-emerald-50/60 text-emerald-900 font-bold">
                            Total<br /><span className="font-mono text-[10px] font-normal">/{Number(marksSheet.defaultMaxMarks || 0) + Number(marksSheet2.defaultMaxMarks || 0)}</span>
                          </th>
                        </tr>
                        <tr className="border-t border-slate-200">
                          <th className="py-1.5 px-2 text-left bg-slate-100/50">Code</th>
                          {isPb1 ? (
                            <>
                              <th className="py-1.5 px-2 text-right bg-slate-100/50">Th /{tMax1}</th>
                              <th className="py-1.5 px-2 text-right bg-slate-100/50">Pr /{pMax1}</th>
                              <th className="py-1.5 px-2 text-right bg-slate-100/50">Tot</th>
                            </>
                          ) : (
                            <th className="py-1.5 px-2 text-right bg-slate-100/50">Marks</th>
                          )}
                          <th className="py-1.5 px-2 text-center bg-slate-100/50 border-r border-slate-200">Result</th>
                          <th className="py-1.5 px-2 text-left bg-indigo-50/50">Code</th>
                          {isPb2 ? (
                            <>
                              <th className="py-1.5 px-2 text-right bg-indigo-50/50">Th /{tMax2}</th>
                              <th className="py-1.5 px-2 text-right bg-indigo-50/50">Pr /{pMax2}</th>
                              <th className="py-1.5 px-2 text-right bg-indigo-50/50">Tot</th>
                            </>
                          ) : (
                            <th className="py-1.5 px-2 text-right bg-indigo-50/50">Marks</th>
                          )}
                          <th className="py-1.5 px-2 text-center bg-indigo-50/50 border-r border-slate-200">Result</th>
                        </tr>
                      </>
                    ) : isPb1 ? (
                      <tr>
                        <th className="py-2 px-3 text-right">Roll</th>
                        <th className="py-2 px-3 text-left">Student Name</th>
                        <th className="py-2 px-3 text-left">Father Name</th>
                        <th className="py-2 px-2 text-left">Code</th>
                        <th className="py-2 px-2 text-right">Theory /{tMax1}</th>
                        <th className="py-2 px-2 text-right">Pr/IA /{pMax1}</th>
                        <th className="py-2 px-2 text-right">Total /{Number(marksSheet.defaultMaxMarks || 100)}</th>
                        <th className="py-2 px-3 text-center">Grade</th>
                        <th className="py-2 px-3 text-center">Result</th>
                      </tr>
                    ) : (
                      <tr>
                        <th className="py-2 px-3 text-right">Roll</th>
                        <th className="py-2 px-3 text-left">Student Name</th>
                        <th className="py-2 px-3 text-left">Father Name</th>
                        <th className="py-2 px-3 text-right">Max</th>
                        <th className="py-2 px-3 text-left">Code</th>
                        <th className="py-2 px-3 text-left">Marks</th>
                        <th className="py-2 px-3 text-center">Grade</th>
                        <th className="py-2 px-3 text-center">Result</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows1.map((r: any, rowIdx: number) => {
                      const isUnopted = r.isOpted === false;
                      const d = draftMarks[r.studentId] || {
                        marksObtained: '',
                        theoryMarks: '',
                        practicalMarks: '',
                        resultCode: 'NUMERIC',
                        remarks: '',
                      };
                      const isNum = d.resultCode === 'NUMERIC';
                      const tStr1 = String(d.theoryMarks ?? '').trim();
                      const pStr1 = String(d.practicalMarks ?? '').trim();
                      const tVal1 = isNum && tStr1 !== '' ? Number(tStr1) : null;
                      const pVal1 = isNum && pStr1 !== '' ? Number(pStr1) : null;
                      const pbSum1 = tVal1 !== null || pVal1 !== null ? (tVal1 ?? 0) + (pVal1 ?? 0) : null;
                      const numVal = isPb1
                        ? pbSum1 !== null
                          ? pbSum1
                          : isNum && d.marksObtained.trim() !== ''
                          ? Number(d.marksObtained)
                          : null
                        : isNum && d.marksObtained.trim() !== ''
                        ? Number(d.marksObtained)
                        : null;
                      const effectiveMax = Number(marksSheet.defaultMaxMarks || r.maxMarks);
                      const invalidT1 = !isUnopted && isPb1 && isNum && tVal1 !== null && (tVal1 > tMax1 || (!allowNegative && tVal1 < 0));
                      const invalidP1 = !isUnopted && isPb1 && isNum && pVal1 !== null && (pVal1 > pMax1 || (!allowNegative && pVal1 < 0));
                      const invalid =
                        invalidT1 ||
                        invalidP1 ||
                        (!isUnopted && !isPb1 && isNum && numVal !== null && (numVal > effectiveMax || (!allowNegative && numVal < 0)));

                      const r2 = sheet2ByStudent.get(r.studentId);
                      const d2 = draftMarks2[r.studentId] || {
                        marksObtained: '',
                        theoryMarks: '',
                        practicalMarks: '',
                        resultCode: 'NUMERIC',
                        remarks: '',
                      };
                      const isNum2 = d2.resultCode === 'NUMERIC';
                      const tStr2 = String(d2.theoryMarks ?? '').trim();
                      const pStr2 = String(d2.practicalMarks ?? '').trim();
                      const tVal2 = isNum2 && tStr2 !== '' ? Number(tStr2) : null;
                      const pVal2 = isNum2 && pStr2 !== '' ? Number(pStr2) : null;
                      const pbSum2 = tVal2 !== null || pVal2 !== null ? (tVal2 ?? 0) + (pVal2 ?? 0) : null;
                      const numVal2 = isPb2
                        ? pbSum2 !== null
                          ? pbSum2
                          : isNum2 && d2.marksObtained.trim() !== ''
                          ? Number(d2.marksObtained)
                          : null
                        : isNum2 && d2.marksObtained.trim() !== ''
                        ? Number(d2.marksObtained)
                        : null;
                      const effectiveMax2 = Number(marksSheet2.defaultMaxMarks || r2?.maxMarks || 0);
                      const invalidT2 = isTwoMode && !isUnopted && isPb2 && isNum2 && tVal2 !== null && (tVal2 > tMax2 || (!allowNegative && tVal2 < 0));
                      const invalidP2 = isTwoMode && !isUnopted && isPb2 && isNum2 && pVal2 !== null && (pVal2 > pMax2 || (!allowNegative && pVal2 < 0));
                      const invalid2 =
                        invalidT2 ||
                        invalidP2 ||
                        (isTwoMode && !isUnopted && !isPb2 && isNum2 && numVal2 !== null && (numVal2 > effectiveMax2 || (!allowNegative && numVal2 < 0)));

                      const combinedMarks =
                        numVal !== null || numVal2 !== null ? (numVal ?? 0) + (numVal2 ?? 0) : null;

                      return (
                        <tr key={r.studentId} className={isUnopted ? 'bg-slate-50 text-slate-400' : invalid || invalid2 ? 'bg-red-50' : ''}>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{r.rollNo}</td>
                          <td className="py-2 px-3 font-medium">
                            <span className={isUnopted ? 'text-slate-500' : 'text-slate-900'}>{r.studentName}</span>
                            {(() => {
                              const currentSub = allocatedSubjects.find((a: any) => a.subjectId === subjectId);
                              const langKey = currentSub && isPusAlloc(currentSub) ? extractThirdLangKey(r.streamGroup) : null;
                              return langKey ? (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FFF8DB] border border-[#C89B3C]/60 text-[#0B1F3A] text-[10px] font-bold">
                                  {THIRD_LANG_LABELS[langKey]}
                                </span>
                              ) : null;
                            })()}
                            {isUnopted && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">
                                Not Opted
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{r.fatherName}</td>
                          {!isTwoMode && !isPb1 && (
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {isUnopted ? '—' : effectiveMax}
                              {!isUnopted && r.maxMarks !== effectiveMax && (
                                <span className="ml-1 text-[10px] text-amber-700" title={`Previously saved with Max ${r.maxMarks}`}>
                                  (was {r.maxMarks})
                                </span>
                              )}
                            </td>
                          )}
                          <td className="py-2 px-2">
                            <select
                              value={d.resultCode}
                              disabled={isUnopted || e1Locked}
                              onChange={(e) =>
                                setDraftMarks({
                                  ...draftMarks,
                                  [r.studentId]: {
                                    ...d,
                                    resultCode: e.target.value,
                                    marksObtained: e.target.value === 'NUMERIC' ? d.marksObtained : '',
                                    theoryMarks: e.target.value === 'NUMERIC' ? d.theoryMarks : '',
                                    practicalMarks: e.target.value === 'NUMERIC' ? d.practicalMarks : '',
                                  },
                                })
                              }
                              className="px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                            >
                              <option value="NUMERIC">Numeric</option>
                              <option value="AB">AB</option>
                              <option value="EX">EX</option>
                              <option value="NA">NA</option>
                            </select>
                          </td>
                          {isPb1 ? (
                            <>
                              <td className="py-2 px-1.5">
                                <input
                                  type="number"
                                  step="0.5"
                                  data-marks-col="1t"
                                  data-marks-row={rowIdx}
                                  disabled={isUnopted || !isNum || e1Locked}
                                  value={!isUnopted && isNum ? d.theoryMarks ?? '' : ''}
                                  placeholder={isUnopted ? 'N/O' : isNum ? `/${tMax1}` : d.resultCode}
                                  onChange={(e) => {
                                    const tv = e.target.value;
                                    const pv = String(d.practicalMarks ?? '').trim();
                                    const sumStr =
                                      tv.trim() !== '' || pv !== ''
                                        ? String((tv.trim() !== '' ? Number(tv) : 0) + (pv !== '' ? Number(pv) : 0))
                                        : '';
                                    setDraftMarks({
                                      ...draftMarks,
                                      [r.studentId]: { ...d, theoryMarks: tv, marksObtained: sumStr },
                                    });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      focusPbCell('1t', rowIdx + 1);
                                    }
                                  }}
                                  className={`w-16 px-1.5 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 ${
                                    invalidT1 ? 'border-red-500 bg-white' : 'border-slate-300'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-1.5">
                                <input
                                  type="number"
                                  step="0.5"
                                  data-marks-col="1p"
                                  data-marks-row={rowIdx}
                                  disabled={isUnopted || !isNum || e1Locked}
                                  value={!isUnopted && isNum ? d.practicalMarks ?? '' : ''}
                                  placeholder={isUnopted ? 'N/O' : isNum ? `/${pMax1}` : d.resultCode}
                                  onChange={(e) => {
                                    const pv = e.target.value;
                                    const tv = String(d.theoryMarks ?? '').trim();
                                    const sumStr =
                                      tv !== '' || pv.trim() !== ''
                                        ? String((tv !== '' ? Number(tv) : 0) + (pv.trim() !== '' ? Number(pv) : 0))
                                        : '';
                                    setDraftMarks({
                                      ...draftMarks,
                                      [r.studentId]: { ...d, practicalMarks: pv, marksObtained: sumStr },
                                    });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      focusPbCell('1p', rowIdx + 1);
                                    }
                                  }}
                                  className={`w-16 px-1.5 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 ${
                                    invalidP1 ? 'border-red-500 bg-white' : 'border-slate-300'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                                {isUnopted ? '—' : isNum ? (numVal !== null ? numVal : '—') : d.resultCode}
                              </td>
                            </>
                          ) : (
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.5"
                                data-marks-col={1}
                                data-marks-row={rowIdx}
                                disabled={isUnopted || !isNum || e1Locked}
                                value={!isUnopted && isNum ? d.marksObtained : ''}
                                placeholder={isUnopted ? 'N/O' : isNum ? 'Blank' : d.resultCode}
                                onChange={(e) =>
                                  setDraftMarks({
                                    ...draftMarks,
                                    [r.studentId]: { ...d, marksObtained: e.target.value },
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    focusNextMarksRow(1, rowIdx + 1);
                                  }
                                }}
                                onPaste={(e) => handleCellPaste(e, r.studentId, r.rollNo, 1)}
                                className={`w-20 px-2 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 ${
                                  invalid ? 'border-red-500 bg-white' : 'border-slate-300'
                                }`}
                              />
                            </td>
                          )}
                          {!isTwoMode && <td className="py-2 px-3 text-center font-semibold">{r.grade || '—'}</td>}
                          <td className={`py-2 px-2 text-center font-semibold ${isTwoMode ? 'border-r border-slate-200' : ''} ${isUnopted ? 'text-slate-500' : r.result === 'FAIL' || r.result === 'Absent' ? 'text-red-700' : 'text-emerald-700'}`}>
                            {r.result}
                          </td>

                          {isTwoMode && (
                            <>
                              <td className="py-2 px-2 bg-indigo-50/20">
                                <select
                                  value={d2.resultCode}
                                  disabled={isUnopted || e2Locked}
                                  onChange={(e) =>
                                    setDraftMarks2({
                                      ...draftMarks2,
                                      [r.studentId]: {
                                        ...d2,
                                        resultCode: e.target.value,
                                        marksObtained: e.target.value === 'NUMERIC' ? d2.marksObtained : '',
                                        theoryMarks: e.target.value === 'NUMERIC' ? d2.theoryMarks : '',
                                        practicalMarks: e.target.value === 'NUMERIC' ? d2.practicalMarks : '',
                                      },
                                    })
                                  }
                                  className="px-2 py-1 border border-indigo-200 rounded text-xs disabled:bg-slate-100 bg-white"
                                >
                                  <option value="NUMERIC">Numeric</option>
                                  <option value="AB">AB</option>
                                  <option value="EX">EX</option>
                                  <option value="NA">NA</option>
                                </select>
                              </td>
                              {isPb2 ? (
                                <>
                                  <td className="py-2 px-1.5 bg-indigo-50/20">
                                    <input
                                      type="number"
                                      step="0.5"
                                      data-marks-col="2t"
                                      data-marks-row={rowIdx}
                                      disabled={isUnopted || !isNum2 || e2Locked}
                                      value={!isUnopted && isNum2 ? d2.theoryMarks ?? '' : ''}
                                      placeholder={isUnopted ? 'N/O' : isNum2 ? `/${tMax2}` : d2.resultCode}
                                      onChange={(e) => {
                                        const tv = e.target.value;
                                        const pv = String(d2.practicalMarks ?? '').trim();
                                        const sumStr =
                                          tv.trim() !== '' || pv !== ''
                                            ? String((tv.trim() !== '' ? Number(tv) : 0) + (pv !== '' ? Number(pv) : 0))
                                            : '';
                                        setDraftMarks2({
                                          ...draftMarks2,
                                          [r.studentId]: { ...d2, theoryMarks: tv, marksObtained: sumStr },
                                        });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          focusPbCell('2t', rowIdx + 1);
                                        }
                                      }}
                                      className={`w-16 px-1.5 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 bg-white ${
                                        invalidT2 ? 'border-red-500' : 'border-indigo-200'
                                      }`}
                                    />
                                  </td>
                                  <td className="py-2 px-1.5 bg-indigo-50/20">
                                    <input
                                      type="number"
                                      step="0.5"
                                      data-marks-col="2p"
                                      data-marks-row={rowIdx}
                                      disabled={isUnopted || !isNum2 || e2Locked}
                                      value={!isUnopted && isNum2 ? d2.practicalMarks ?? '' : ''}
                                      placeholder={isUnopted ? 'N/O' : isNum2 ? `/${pMax2}` : d2.resultCode}
                                      onChange={(e) => {
                                        const pv = e.target.value;
                                        const tv = String(d2.theoryMarks ?? '').trim();
                                        const sumStr =
                                          tv !== '' || pv.trim() !== ''
                                            ? String((tv !== '' ? Number(tv) : 0) + (pv.trim() !== '' ? Number(pv) : 0))
                                            : '';
                                        setDraftMarks2({
                                          ...draftMarks2,
                                          [r.studentId]: { ...d2, practicalMarks: pv, marksObtained: sumStr },
                                        });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          focusPbCell('2p', rowIdx + 1);
                                        }
                                      }}
                                      className={`w-16 px-1.5 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 bg-white ${
                                        invalidP2 ? 'border-red-500' : 'border-indigo-200'
                                      }`}
                                    />
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-indigo-950 bg-indigo-50/20">
                                    {isUnopted ? '—' : isNum2 ? (numVal2 !== null ? numVal2 : '—') : d2.resultCode}
                                  </td>
                                </>
                              ) : (
                                <td className="py-2 px-2 bg-indigo-50/20">
                                  <input
                                    type="number"
                                    step="0.5"
                                    data-marks-col={2}
                                    data-marks-row={rowIdx}
                                    disabled={isUnopted || !isNum2 || e2Locked}
                                    value={!isUnopted && isNum2 ? d2.marksObtained : ''}
                                    placeholder={isUnopted ? 'N/O' : isNum2 ? 'Blank' : d2.resultCode}
                                    onChange={(e) =>
                                      setDraftMarks2({
                                        ...draftMarks2,
                                        [r.studentId]: { ...d2, marksObtained: e.target.value },
                                      })
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        focusNextMarksRow(2, rowIdx + 1);
                                      }
                                    }}
                                    onPaste={(e) => handleCellPaste(e, r.studentId, r.rollNo, 2)}
                                    className={`w-20 px-2 py-1 border rounded font-mono tabular-nums text-right disabled:bg-slate-100 bg-white ${
                                      invalid2 ? 'border-red-500' : 'border-indigo-200'
                                    }`}
                                  />
                                </td>
                              )}
                              <td className={`py-2 px-2 text-center font-semibold bg-indigo-50/20 border-r border-slate-200 ${isUnopted ? 'text-slate-500' : r2?.result === 'FAIL' || r2?.result === 'Absent' ? 'text-red-700' : 'text-emerald-700'}`}>
                                {r2?.result || 'Pending'}
                              </td>
                              <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-[#0B1F3A] bg-emerald-50/20">
                                {isUnopted ? '—' : combinedMarks !== null ? combinedMarks : '—'}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                  );
                })()}
              </div>
            </div>

            <div className={`${isTwoMode ? 'lg:col-span-12' : 'lg:col-span-4'} bg-white border border-slate-200 rounded-xl p-4`}>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-[#0B1F3A]">Marks Audit History ({e1Name})</h4>
                {!e1Locked && (
                  <button
                    onClick={async () => {
                      try {
                        await erpRpc('exams:lockOrApprove', { examId, action: 'lock' });
                        loadMarksSheet();
                      } catch (e: any) {
                        setErr(e.message);
                      }
                    }}
                    className="text-[11px] font-semibold text-amber-800 flex items-center gap-1 hover:underline"
                  >
                    <Lock className="w-3 h-3" /> Lock Exam
                  </button>
                )}
              </div>
              <div className={`space-y-2 ${isTwoMode ? 'max-h-56 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 space-y-0' : 'max-h-96'} overflow-y-auto text-xs`}>
                {marksSheet.auditHistory.map((ah: any) => (
                  <div key={ah.id} className="p-2 bg-slate-50 border border-slate-200 rounded">
                    <p className="font-semibold text-slate-900">
                      Roll {ah.rollNo} · {ah.studentName}
                    </p>
                    <p className="text-slate-600 font-mono text-[11px]">
                      {ah.oldMarks ?? 'NEW'} ({ah.oldCode ?? '-'}) → {ah.newMarks} ({ah.newCode})
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {ah.changedBy} · {ah.changedAt}
                    </p>
                  </div>
                ))}
                {marksSheet.auditHistory.length === 0 && (
                  <p className="text-slate-500 text-center py-6 col-span-full">No recent modifications recorded for this subject.</p>
                )}
              </div>
            </div>
          </div>

          {showChoiceModal && (() => {
            const modalClsName = (masters?.classes || []).find((c: any) => c.id === choiceClassId)?.name || clsName;
            const modalSecName =
              choiceSectionId === 0
                ? 'All Sections'
                : modalSections.find((s: any) => s.id === choiceSectionId)?.name || '';

            const modalLangOptions: Array<{ key: 'PUNJABI' | 'URDU' | 'SANSKRIT'; label: string }> = modalIsPusMode
              ? [
                  { key: 'PUNJABI', label: 'Punjabi' },
                  { key: 'URDU', label: 'Urdu' },
                  { key: 'SANSKRIT', label: 'Sanskrit' },
                ]
              : modalThirdLangs.map((t) => ({ key: t.key, label: t.label }));

            const getStudentThirdLangKeys = (stuId: number): Array<'PUNJABI' | 'URDU' | 'SANSKRIT'> => {
              const draft = choiceDraft[stuId];
              const excl = draft?.excluded || [];
              if (modalIsPusMode && modalPusAlloc) {
                if (excl.includes(modalPusAlloc.subjectId)) return [];
                const key = extractThirdLangKey(draft?.streamGroup);
                return key ? [key] : [];
              }
              return modalThirdLangs.filter((t) => !excl.includes(t.alloc.subjectId)).map((t) => t.key);
            };

            const thirdLangCounts: Record<string, number> = { UNASSIGNED_OR_MULTI: 0 };
            for (const tl of modalLangOptions) thirdLangCounts[tl.key] = 0;
            for (const s of choiceStudents) {
              const keys = getStudentThirdLangKeys(s.id);
              if (keys.length === 1) {
                thirdLangCounts[keys[0]] = (thirdLangCounts[keys[0]] || 0) + 1;
              } else {
                thirdLangCounts.UNASSIGNED_OR_MULTI++;
              }
            }

            const q = choiceSearch.trim().toLowerCase();
            const filteredChoiceStudents = choiceStudents.filter((s) => {
              if (q) {
                const matchQ =
                  String(s.name || '').toLowerCase().includes(q) ||
                  String(s.fatherName || '').toLowerCase().includes(q) ||
                  String(s.rollNo || '').toLowerCase().includes(q);
                if (!matchQ) return false;
              }
              if (modalHasThirdLangChoice && choiceLangFilter !== 'ALL') {
                const keys = getStudentThirdLangKeys(s.id);
                if (choiceLangFilter === 'UNASSIGNED_OR_MULTI') {
                  return keys.length !== 1;
                }
                return keys.includes(choiceLangFilter as any);
              }
              return true;
            });

            const visibleIds = filteredChoiceStudents.map((s) => s.id);
            const selectedVisibleCount = visibleIds.filter((id) => choiceSelectedIds.includes(id)).length;
            const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
            const targetBulkIds = choiceSelectedIds.length > 0 ? choiceSelectedIds : visibleIds;

            return (
              <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-2 sm:p-5">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
                  <div className="bg-[#0B1F3A] text-white px-5 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold">
                        Classwise Bulk Subject Choice — Class {modalClsName} ({modalSecName})
                      </h3>
                      <p className="text-[11px] text-slate-200 mt-0.5">
                        {modalIsPusMode
                          ? 'Single P/U/S mode active: Checkboxes se students bulk mein select karke Punjabi / Urdu / Sanskrit tag karein — Report Card par student ka exact subject name print hoga.'
                          : modalHasThirdLangChoice
                          ? 'Checkboxes se students bulk mein select karein aur Punjabi / Urdu / Sanskrit assign karein, ya combine karke single P/U/S column banayein.'
                          : modalHasMathBioChoice
                          ? 'Checkboxes se bulk ya individual PCM (Maths), PCB (Biology), PCMB (Both) aur optional subjects tick karein.'
                          : 'Tick the subjects opted by each student. Unchecked subjects are excluded from Marks Entry & Report Cards.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowChoiceModal(false)}
                      className="p-1.5 rounded-lg hover:bg-white/15 text-white"
                      aria-label="Close subject choice modal"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {modalHasSeparateThirdLangs && (
                    <div className="px-4 py-2 bg-[#FFF8DB] border-b border-[#E0B145]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#0B1F3A] font-medium">
                        Abhi <strong>Punjabi, Urdu, Sanskrit</strong> alag-alag columns mein hain. Ek hi <strong>P/U/S</strong> column mein rakhna chahte hain? (Marks Entry, Excel Import aur Marksheet mein sirf 1 column dikhega, aur Report Card par student ki language print hogi.)
                      </span>
                      <button
                        type="button"
                        onClick={handleMergeThirdLangToPus}
                        disabled={choiceMergingPus || choiceLoading}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F4C44E] font-bold hover:bg-[#132D52] disabled:opacity-50 whitespace-nowrap"
                      >
                        {choiceMergingPus ? 'Combining...' : 'Combine into Single P/U/S'}
                      </button>
                    </div>
                  )}

                  {/* Classwise Filter + Bulk Selection Bar */}
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-end justify-between gap-2.5">
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-0.5">Class</label>
                          <select
                            value={choiceClassId}
                            onChange={(e) => {
                              const nextCls = Number(e.target.value);
                              const secsForCls = (masters?.sections || []).filter((s: any) => s.classId === nextCls);
                              const nextSec = choiceSectionId === 0 ? 0 : secsForCls[0]?.id || 0;
                              setChoiceClassId(nextCls);
                              setChoiceSectionId(nextSec);
                              setChoiceLangFilter('ALL');
                              loadSubjectChoiceData(nextCls, nextSec);
                            }}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0B1F3A]"
                          >
                            {(masters?.classes || []).map((c: any) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-0.5">Section</label>
                          <select
                            value={choiceSectionId}
                            onChange={(e) => {
                              const nextSec = Number(e.target.value);
                              setChoiceSectionId(nextSec);
                              loadSubjectChoiceData(choiceClassId, nextSec);
                            }}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0B1F3A]"
                          >
                            <option value={0}>All Sections (Entire Class)</option>
                            {modalSections.map((s: any) => (
                              <option key={s.id} value={s.id}>
                                Section {s.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-0.5">Search Student</label>
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                            <input
                              type="text"
                              value={choiceSearch}
                              onChange={(e) => setChoiceSearch(e.target.value)}
                              placeholder="Name or Roll No..."
                              className="pl-7 pr-2.5 py-1.5 border border-slate-300 rounded-lg bg-white w-44"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Filter pills showing how many students have Punjabi / Urdu / Sanskrit */}
                      {modalHasThirdLangChoice && (
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setChoiceLangFilter('ALL')}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                              choiceLangFilter === 'ALL'
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            All ({choiceStudents.length})
                          </button>
                          {modalLangOptions.map((tl) => (
                            <button
                              key={tl.key}
                              type="button"
                              onClick={() => setChoiceLangFilter(tl.key)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                                choiceLangFilter === tl.key
                                  ? 'bg-[#C89B3C] text-[#0B1F3A] border-[#A67C24]'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {tl.label}: {thirdLangCounts[tl.key] || 0}
                            </button>
                          ))}
                          {thirdLangCounts.UNASSIGNED_OR_MULTI > 0 && (
                            <button
                              type="button"
                              onClick={() => setChoiceLangFilter('UNASSIGNED_OR_MULTI')}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                                choiceLangFilter === 'UNASSIGNED_OR_MULTI'
                                  ? 'bg-amber-600 text-white border-amber-700'
                                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              {modalIsPusMode ? 'Untagged' : 'Unassigned/Multi'}: {thirdLangCounts.UNASSIGNED_OR_MULTI}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bulk Apply Actions Bar */}
                    {modalAllocatedSubjects.length > 0 && choiceStudents.length > 0 && (
                      <div className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-[#0B1F3A] mr-1">
                            {choiceSelectedIds.length > 0
                              ? `Selected (${choiceSelectedIds.length} students):`
                              : `All Listed (${visibleIds.length} students):`}
                          </span>

                          {modalHasThirdLangChoice && (
                            <>
                              {modalLangOptions.map((tl) => (
                                <button
                                  key={tl.key}
                                  type="button"
                                  onClick={() => applyThirdLangKey(targetBulkIds, tl.key)}
                                  className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#F4C44E] hover:bg-[#132D52] font-bold text-[11px]"
                                  title={`Sets ${tl.label} for ${targetBulkIds.length} students`}
                                >
                                  Set → {tl.label}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => applyThirdLangKey(targetBulkIds, null)}
                                className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 font-semibold text-[11px]"
                              >
                                Clear 3rd Lang
                              </button>
                            </>
                          )}

                          {modalHasMathBioChoice && (
                            <>
                              <button
                                type="button"
                                onClick={() => applyMathBioPresetBulk(targetBulkIds, 'PCM')}
                                className="px-2 py-1 rounded-lg bg-[#0B1F3A] text-white font-bold text-[11px]"
                              >
                                Bulk PCM
                              </button>
                              <button
                                type="button"
                                onClick={() => applyMathBioPresetBulk(targetBulkIds, 'PCB')}
                                className="px-2 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px]"
                              >
                                Bulk PCB
                              </button>
                              <button
                                type="button"
                                onClick={() => applyMathBioPresetBulk(targetBulkIds, 'PCMB')}
                                className="px-2 py-1 rounded-lg bg-[#C89B3C] text-[#0B1F3A] font-bold text-[11px]"
                              >
                                Bulk PCMB
                              </button>
                            </>
                          )}
                        </div>

                        {/* Any-Subject Bulk Tick / Untick */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={choiceBulkSubjectId}
                            onChange={(e) => setChoiceBulkSubjectId(Number(e.target.value))}
                            className="px-2 py-1 border border-slate-300 rounded-lg text-[11px] font-semibold bg-white"
                          >
                            {modalAllocatedSubjects.map((a: any) => (
                              <option key={a.subjectId} value={a.subjectId}>
                                {a.subjectName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => applyBulkSubjectOpt(targetBulkIds, choiceBulkSubjectId, true)}
                            className="px-2.5 py-1 rounded-lg border border-emerald-600/40 bg-emerald-50 text-emerald-900 font-bold text-[11px] hover:bg-emerald-100"
                          >
                            ✓ Opt In
                          </button>
                          <button
                            type="button"
                            onClick={() => applyBulkSubjectOpt(targetBulkIds, choiceBulkSubjectId, false)}
                            className="px-2.5 py-1 rounded-lg border border-red-300 bg-red-50 text-red-800 font-bold text-[11px] hover:bg-red-100"
                          >
                            ✕ Opt Out
                          </button>
                          {choiceSelectedIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setChoiceSelectedIds([])}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-600 underline hover:text-slate-900"
                            >
                              Unselect All
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 overflow-auto flex-1">
                    {choiceLoading ? (
                      <div className="py-12 text-center text-xs text-slate-500">Loading students and saved subject choices...</div>
                    ) : modalAllocatedSubjects.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-500">
                        No active subjects allocated to Class {modalClsName}. Allocate subjects first in Masters.
                      </div>
                    ) : choiceStudents.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-500">
                        No active students found in Class {modalClsName} ({modalSecName}).
                      </div>
                    ) : filteredChoiceStudents.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-500">No students match the current filter/search.</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-slate-100 text-[#0B1F3A] border-b border-slate-300 sticky top-0 z-10">
                            <tr>
                              <th className="py-2 px-2 text-center w-9">
                                <input
                                  type="checkbox"
                                  checked={allVisibleSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setChoiceSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                                    } else {
                                      const visibleSet = new Set(visibleIds);
                                      setChoiceSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
                                    }
                                  }}
                                  className="w-4 h-4 accent-[#0B1F3A] cursor-pointer"
                                  aria-label="Select all visible students"
                                />
                              </th>
                              <th className="py-2 px-2 text-right whitespace-nowrap">Roll</th>
                              <th className="py-2 px-2.5 text-left whitespace-nowrap">Student Name</th>
                              {modalHasThirdLangChoice && (
                                <th className="py-2 px-2.5 text-center whitespace-nowrap bg-[#FFF8DB] border-x border-[#E0B145]/40">
                                  <div>3rd Language (1-Click)</div>
                                  <div className="text-[9.5px] font-normal text-slate-600">Select Pun / Urdu / Skt</div>
                                </th>
                              )}
                              {modalHasMathBioChoice && (
                                <th className="py-2 px-2.5 text-center whitespace-nowrap">Stream Preset</th>
                              )}
                              {modalAllocatedSubjects.map((a: any) => {
                                const optedCount = choiceStudents.filter(
                                  (s) => !(choiceDraft[s.id]?.excluded || []).includes(a.subjectId)
                                ).length;
                                const allFilteredOpted =
                                  filteredChoiceStudents.length > 0 &&
                                  filteredChoiceStudents.every(
                                    (s) => !(choiceDraft[s.id]?.excluded || []).includes(a.subjectId)
                                  );
                                return (
                                  <th key={a.subjectId} className="py-2 px-2 text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center gap-1">
                                      <input
                                        type="checkbox"
                                        checked={allFilteredOpted}
                                        onChange={(e) => applyBulkSubjectOpt(visibleIds, a.subjectId, e.target.checked)}
                                        className="w-3.5 h-3.5 accent-[#0B1F3A] cursor-pointer"
                                        title={`Toggle ${a.subjectName} for all listed students`}
                                      />
                                      <span>{a.subjectName}</span>
                                    </div>
                                    <div className="text-[9.5px] font-normal text-slate-500">
                                      Opted: {optedCount}/{choiceStudents.length}
                                    </div>
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {filteredChoiceStudents.map((s: any) => {
                              const isSelected = choiceSelectedIds.includes(s.id);
                              const draft = choiceDraft[s.id] || { excluded: [], streamGroup: s.streamGroup || '' };
                              const hasMath = modalMathAlloc ? !draft.excluded.includes(modalMathAlloc.subjectId) : false;
                              const hasBio = modalBioAlloc ? !draft.excluded.includes(modalBioAlloc.subjectId) : false;
                              const activePreset = hasMath && hasBio ? 'PCMB' : hasMath ? 'PCM' : hasBio ? 'PCB' : '';
                              const activeLangKeys = getStudentThirdLangKeys(s.id);
                              return (
                                <tr
                                  key={s.id}
                                  className={isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}
                                >
                                  <td className="py-2 px-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setChoiceSelectedIds((prev) => [...prev, s.id]);
                                        } else {
                                          setChoiceSelectedIds((prev) => prev.filter((id) => id !== s.id));
                                        }
                                      }}
                                      className="w-4 h-4 accent-[#0B1F3A] cursor-pointer"
                                      aria-label={`Select ${s.name}`}
                                    />
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono font-bold text-slate-700 whitespace-nowrap">
                                    {choiceSectionId === 0 && s.sectionName ? (
                                      <span className="mr-1 px-1 py-0.5 rounded bg-slate-200 text-slate-700 text-[9.5px]">
                                        {s.sectionName}
                                      </span>
                                    ) : null}
                                    {s.rollNo}
                                  </td>
                                  <td className="py-2 px-2.5 font-semibold text-slate-900 whitespace-nowrap">
                                    {s.name}
                                    <div className="text-[10px] font-normal text-slate-500">{s.fatherName}</div>
                                  </td>
                                  {modalHasThirdLangChoice && (
                                    <td className="py-2 px-2 whitespace-nowrap bg-[#FFFDF2] border-x border-[#E0B145]/30">
                                      <div className="flex items-center justify-center gap-1">
                                        {modalLangOptions.map((tl) => {
                                          const isChosen =
                                            activeLangKeys.length === 1 && activeLangKeys[0] === tl.key;
                                          return (
                                            <button
                                              key={tl.key}
                                              type="button"
                                              onClick={() => applyThirdLangKey([s.id], tl.key)}
                                              className={`px-2 py-1 rounded text-[10.5px] font-bold border transition-colors ${
                                                isChosen
                                                  ? 'bg-[#0B1F3A] text-[#F4C44E] border-[#0B1F3A]'
                                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                              }`}
                                            >
                                              {tl.label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  )}
                                  {modalHasMathBioChoice && (
                                    <td className="py-2 px-2.5 whitespace-nowrap">
                                      <div className="flex items-center justify-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => applyMathBioPreset(s.id, 'PCM')}
                                          className={`px-2 py-1 rounded text-[10px] font-bold border ${
                                            activePreset === 'PCM'
                                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          PCM
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => applyMathBioPreset(s.id, 'PCB')}
                                          className={`px-2 py-1 rounded text-[10px] font-bold border ${
                                            activePreset === 'PCB'
                                              ? 'bg-emerald-700 text-white border-emerald-700'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          PCB
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => applyMathBioPreset(s.id, 'PCMB')}
                                          className={`px-2 py-1 rounded text-[10px] font-bold border ${
                                            activePreset === 'PCMB'
                                              ? 'bg-[#C89B3C] text-[#0B1F3A] border-[#C89B3C]'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          PCMB
                                        </button>
                                      </div>
                                    </td>
                                  )}
                                  {modalAllocatedSubjects.map((a: any) => {
                                    const opted = !draft.excluded.includes(a.subjectId);
                                    return (
                                      <td key={a.subjectId} className="py-2 px-2 text-center">
                                        <input
                                          type="checkbox"
                                          checked={opted}
                                          onChange={() => toggleChoiceSubject(s.id, a.subjectId)}
                                          className="w-4 h-4 accent-[#0B1F3A] cursor-pointer"
                                          aria-label={`${s.name} - ${a.subjectName}`}
                                        />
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

                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Class <strong>{modalClsName}</strong> · Students: <strong>{choiceStudents.length}</strong> · Allocated Subjects: <strong>{modalAllocatedSubjects.length}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowChoiceModal(false)}
                        className="px-3.5 py-1.5 border border-slate-300 bg-white rounded-lg font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveClassSubjectChoices}
                        disabled={choiceSaving || choiceLoading || choiceStudents.length === 0}
                        className="px-4 py-1.5 bg-[#0B1F3A] text-white rounded-lg font-semibold hover:bg-[#132D52] disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {choiceSaving ? 'Saving...' : `Save Choices (${modalClsName})`}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* PASTE FROM EXCEL MODAL */}
          {showPasteModal && (
            <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-6">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[88vh]">
                <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
                      <ClipboardPaste className="w-4 h-4 text-[#F4C44E]" />
                      Paste Marks from Excel — Class {clsName}-{secName}
                    </h3>
                    <p className="text-[11px] text-[#F4C44E]">
                      Single column, Subject table, ya 2-row merged Subject × Exam matrix — seedha Ctrl+C → Ctrl+V karein
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPasteModal(false)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                    aria-label="Close Paste Modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 space-y-3 overflow-y-auto text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-[11px] text-slate-700">
                    <div className="font-bold text-[#0B1F3A]">Supported Copy-Paste Formats:</div>
                    <div>
                      <strong>1. Single Column:</strong> Excel se sirf marks copy karein (e.g. <code>18</code>, <code>20</code>, <code>AB</code>) — current subject mein upar se neeche fill ho jayega. (<em>Tip:</em> kisi bhi marks cell mein seedha <code>Ctrl+V</code> karke bhi paste kar sakte hain!)
                    </div>
                    <div>
                      <strong>2. Roll No + Marks (2 columns):</strong> Exact Roll No match karke fill hoga.
                    </div>
                    <div>
                      <strong>3. Full Table / All Subjects &amp; Exams:</strong> Headers ke saath copy karein (e.g. <code>Roll No | Student Name | English | Hindi...</code> ya <code>UT I (20) | H.Y (80) | TOTAL (100)</code>) — preview modal khul jayega aur <code>TOTAL</code> skip ho jayega.
                    </div>
                  </div>

                  {pasteErr && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800 text-[11px] font-medium">
                      {pasteErr}
                    </div>
                  )}

                  <textarea
                    value={pasteText}
                    onChange={(e) => {
                      setPasteText(e.target.value);
                      if (pasteErr) setPasteErr('');
                    }}
                    placeholder={'Yahan click karein aur Ctrl+V dabayein...\n\nExample (Single column):\n18\n20\nAB\n15\n\nExample (All subjects / exams):\nRoll No\tStudent Name\tEnglish\tHindi\t...'}
                    rows={11}
                    autoFocus
                    className="w-full p-3 border border-slate-300 rounded-lg font-mono text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 whitespace-pre overflow-x-auto"
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      Blank cells skip hoti hain — purane saved marks delete nahi hote.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPasteModal(false)}
                        className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 font-semibold hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={pasteBusy || !pasteText.trim()}
                        onClick={handleApplyPastedMarks}
                        className="px-4 py-1.5 bg-[#0B1F3A] text-[#F4C44E] font-bold rounded-lg hover:bg-[#132D52] disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        {pasteBusy ? 'Reading...' : 'Preview & Apply'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ALL-SUBJECTS / MULTI-EXAM IMPORT PREVIEW MODAL */}
          {allSubPreview && (() => {
            const activeBatch =
              allSubPreview.batches[activePreviewExamIdx] || allSubPreview.batches[0];
            return (
              <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-6">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-bold truncate">
                        Bulk Marks Import Preview — Class {clsName}-{secName} ({allSubPreview.batches.length}{' '}
                        {allSubPreview.batches.length === 1 ? 'Exam' : 'Exams'})
                      </h3>
                      <p className="text-[11px] text-[#F4C44E] truncate">
                        File: {allSubPreview.fileName} · Blank cells are skipped (existing marks stay safe)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAllSubPreview(null)}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                      aria-label="Close Preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
                    {/* Exam Switcher Tabs */}
                    <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-200">
                      {allSubPreview.batches.map((b, idx) => (
                        <button
                          key={b.examId}
                          type="button"
                          onClick={() => setActivePreviewExamIdx(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                            idx === activePreviewExamIdx
                              ? 'bg-[#0B1F3A] text-[#F4C44E]'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {b.isLocked && <Lock className="w-3 h-3 text-red-400" />}
                          <span>{b.examName}</span>
                          <span className="font-mono text-[10px] opacity-80">
                            ({b.totalEntries})
                          </span>
                        </button>
                      ))}
                    </div>

                    {allSubPreview.unmatchedSheets.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                        <strong>Ignored unmatched sheets / exam labels:</strong>{' '}
                        {allSubPreview.unmatchedSheets.join(', ')}
                      </div>
                    )}

                    {activeBatch && (
                      <>
                        {activeBatch.isLocked && (
                          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                            {activeBatch.examName} is currently LOCKED and will be skipped when saving. Unlock it first if you want to update it.
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                            Source: {activeBatch.sourceLabel}
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                            Students: {activeBatch.studentRows.length}
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-[#0B1F3A] font-semibold">
                            Subjects: {activeBatch.matchedSubjects.length}
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                            Cells in Exam: {activeBatch.totalEntries}
                          </span>
                          {activeBatch.unmatchedStudentCount > 0 && (
                            <span className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 font-semibold">
                              Unmatched Rows: {activeBatch.unmatchedStudentCount}
                            </span>
                          )}
                        </div>

                        {activeBatch.unmatchedHeaders.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                            <strong>Ignored unmatched columns:</strong>{' '}
                            {activeBatch.unmatchedHeaders.join(', ')}
                          </div>
                        )}

                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-[11px]">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 sticky top-0">
                              <tr>
                                <th className="py-2 px-2 text-left whitespace-nowrap">Roll</th>
                                <th className="py-2 px-2 text-left whitespace-nowrap">Student</th>
                                {activeBatch.matchedSubjects.map((sub) => (
                                  <th key={sub.subjectId} className="py-2 px-2 text-center whitespace-nowrap">
                                    <div>{sub.subjectName}</div>
                                    <div className="text-[10px] font-normal text-slate-500">
                                      Max {sub.defaultMaxMarks} · {sub.updatedCount} filled
                                    </div>
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeBatch.studentRows.slice(0, 60).map((stu) => (
                                <tr key={stu.studentId} className="hover:bg-slate-50">
                                  <td className="py-1.5 px-2 font-mono">{stu.rollNo}</td>
                                  <td className="py-1.5 px-2 font-medium text-slate-900 whitespace-nowrap">
                                    {stu.studentName}
                                  </td>
                                  {activeBatch.matchedSubjects.map((sub) => {
                                    const cell = stu.values[sub.subjectId];
                                    return (
                                      <td
                                        key={sub.subjectId}
                                        className={`py-1.5 px-2 text-center font-mono ${
                                          !cell || cell.skip
                                            ? 'text-slate-300'
                                            : cell.resultCode !== 'NUMERIC'
                                            ? 'text-amber-700 font-bold'
                                            : 'text-emerald-700 font-semibold'
                                        }`}
                                      >
                                        {!cell || cell.skip ? '—' : cell.raw}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {activeBatch.studentRows.length > 60 && (
                          <p className="text-[11px] text-slate-500">
                            Showing first 60 of {activeBatch.studentRows.length} matched students. All matched rows will be saved.
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Total marks cells to save across unlocked exams:{' '}
                      <strong>{allSubPreview.totalEntries}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllSubPreview(null)}
                        className="px-3.5 py-1.5 border border-slate-300 bg-white rounded-lg font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={allSubBusy || allSubPreview.totalEntries === 0}
                        onClick={handleConfirmAllSubjectsImport}
                        className="px-4 py-1.5 bg-[#0B1F3A] text-white rounded-lg font-bold hover:bg-[#132D52] disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5 text-[#F4C44E]" />
                        {allSubBusy
                          ? 'Saving...'
                          : allSubPreview.batches.length > 1
                          ? `Confirm & Save All ${allSubPreview.batches.length} Exams`
                          : 'Confirm & Save All Subjects'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
        );
      })()}

      {/* 2. REPORT CARD — EXACT A4 PORTRAIT PRINT LAYOUT */}
      {subTab === 'report_card' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Class</label>
                <select value={classId} onChange={(e) => setClassId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Section</label>
                <select value={sectionId} onChange={(e) => setSectionId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  {sections.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Roll No / Student</label>
                <select
                  value={rcPrintScope === 'class' ? 'ALL' : rcStudentId}
                  onChange={(e) => {
                    if (e.target.value === 'ALL') {
                      setRcPrintScope('class');
                    } else {
                      setRcPrintScope('single');
                      setRcStudentId(Number(e.target.value));
                    }
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg w-full sm:w-auto sm:min-w-[200px]"
                >
                  <option value="ALL">
                    All Students — Class {classLabelForRc}{sectionLabelForRc ? `-${sectionLabelForRc}` : ''} ({(rcData?.students || []).length})
                  </option>
                  {(rcData?.students || []).map((s: any) => (
                    <option key={s.studentId} value={s.studentId}>
                      Roll {s.rollNo} — {s.studentName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Print Scope</label>
                <select
                  value={rcPrintScope}
                  onChange={(e) => setRcPrintScope(e.target.value as 'single' | 'class')}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-[#0B1F3A]"
                >
                  <option value="single">Single Student</option>
                  <option value="class">Entire Class ({(rcData?.students || []).length} Cards)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Report Type</label>
                <select value={rcExamMode} onChange={(e) => setRcExamMode(e.target.value as any)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  <option value="HALF_YEARLY_CONSOLIDATED">{getConsolidatedExamLabel('HALF_YEARLY_CONSOLIDATED', selectedClassObj)}</option>
                  <option value="ANNUAL_CONSOLIDATED">{getConsolidatedExamLabel('ANNUAL_CONSOLIDATED', selectedClassObj)}</option>
                  <option value="SINGLE">Single Examination</option>
                </select>
              </div>
              {rcExamMode === 'SINGLE' && (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Select Exam</label>
                  <select value={classExams.some((e: any) => e.id === rcSingleExamId) ? rcSingleExamId : (classExams[0]?.id || rcSingleExamId)} onChange={(e) => setRcSingleExamId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                    {classExams.map((ex: any) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
                  </select>
                </div>
              )}
              <div className="flex flex-wrap items-end gap-2 pb-1">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer select-none font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    checked={rcShowPhoto}
                    onChange={(e) => toggleRcShowPhoto(e.target.checked)}
                    className="rounded border-slate-400 text-[#0B1F3A]"
                  />
                  <span>Show Student Photo</span>
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer select-none font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    checked={rcShowCoScholasticValues}
                    onChange={(e) => toggleRcShowCoScholasticValues(e.target.checked)}
                    className="rounded border-slate-400 text-[#0B1F3A]"
                  />
                  <span>Fill Co-Scholastic Grades</span>
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer select-none font-semibold text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    checked={rcShowAttendanceValues}
                    onChange={(e) => toggleRcShowAttendanceValues(e.target.checked)}
                    className="rounded border-slate-400 text-[#0B1F3A]"
                  />
                  <span>Fill Attendance Values</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={loadReportCard} className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg">
                Refresh
              </button>
              <button
                onClick={() => {
                  const isBulk = rcPrintScope === 'class';
                  openPrintPreview({
                    title: isBulk
                      ? `Bulk Report Cards — Class ${classLabelForRc}${sectionLabelForRc ? `-${sectionLabelForRc}` : ''} (${(rcData?.students || []).length} Students)`
                      : `Report Card — ${activeReportStudent?.studentName || 'Student'}`,
                    landscape: false,
                    suggestedFileName: isBulk
                      ? `Bulk_ReportCards_Class_${classLabelForRc}${sectionLabelForRc ? `_${sectionLabelForRc}` : ''}.pdf`
                      : `ReportCard_${activeReportStudent?.studentName || 'Student'}.pdf`,
                  });
                }}
                className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" /> {rcPrintScope === 'class' ? 'Bulk Print Preview' : 'Print Preview'}
              </button>
              <button
                onClick={() => {
                  setRcPrintScope('class');
                  setTimeout(() => {
                    openPrintPreview({
                      title: `Bulk Report Cards — Class ${classLabelForRc}${sectionLabelForRc ? `-${sectionLabelForRc}` : ''} (${(rcData?.students || []).length} Students)`,
                      landscape: false,
                      suggestedFileName: `Bulk_ReportCards_Class_${classLabelForRc}${sectionLabelForRc ? `_${sectionLabelForRc}` : ''}.pdf`,
                    });
                  }, 50);
                }}
                disabled={!rcData?.students?.length}
                className="px-3.5 py-1.5 border border-[#C89B3C] bg-[#FFF7DC] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#FDE68A] disabled:opacity-50"
              >
                <Users className="w-3.5 h-3.5" /> Bulk Class Preview ({(rcData?.students || []).length})
              </button>
              <button
                onClick={() => {
                  const isBulk = rcPrintScope === 'class';
                  exportPrintPdf({
                    landscape: false,
                    suggestedFileName: isBulk
                      ? `Bulk_ReportCards_Class_${classLabelForRc}${sectionLabelForRc ? `_${sectionLabelForRc}` : ''}.pdf`
                      : `ReportCard_${activeReportStudent?.studentName || 'Student'}.pdf`,
                  });
                }}
                className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> {rcPrintScope === 'class' ? 'Bulk Print / Export Class PDF' : 'Print / Export A4 Portrait PDF'}
              </button>
            </div>
          </div>

          {rcPrintScope === 'class' && (rcData?.students || []).length > 0 && (
            <div className="no-print bg-[#FFF7DC] border border-[#D4A43C] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0B1F3A]">
              <span className="font-semibold">
                Bulk Class Print Mode Active: Showing all <strong>{rcData.students.length}</strong> Report Cards for{' '}
                <strong>Class {classLabelForRc}{sectionLabelForRc ? ` – ${sectionLabelForRc}` : ''}</strong> (1 student per A4 page).
              </span>
              <button
                type="button"
                onClick={() => setRcPrintScope('single')}
                className="px-2.5 py-1 bg-white border border-slate-300 rounded font-semibold hover:bg-slate-50"
              >
                Switch to Single Student
              </button>
            </div>
          )}

          {((rcPrintScope === 'class' && (rcData?.students || []).length > 0) || activeReportStudent) ? (() => {
            const studentsToRender =
              rcPrintScope === 'class' ? (rcData?.students || []) : activeReportStudent ? [activeReportStudent] : [];
            const examsUsed: any[] = rcData?.examsUsed || [];
            const isMultiExam = examsUsed.length > 1;
            const formatRcDob = (raw?: string) => {
              if (!raw) return '—';
              const d = new Date(raw);
              if (Number.isNaN(d.getTime())) return raw;
              return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
            };
            const formatRcNum = (v: number | null | undefined) => {
              if (v === null || v === undefined) return '—';
              return Number.isInteger(v) ? String(v) : Number(v).toFixed(1).replace(/\.0$/, '');
            };
            const shortRcExamName = (ex: any) => {
              const code = (ex.code || '').toUpperCase();
              if (code === 'UT1') return 'UT-I';
              if (code === 'UT2') return 'UT-II';
              if (code === 'HY') return 'Half Yearly';
              if (code === 'ANN') return 'Annual';
              if (code === 'PB1') return 'Preboard I';
              if (code === 'PB2') return 'Preboard II';
              return ex.name;
            };
            const isPreboardReportCard =
              rcExamMode === 'SINGLE' && examsUsed.length === 1 && isPreboardExam(examsUsed[0]);
            const reportBannerSubtitle =
              rcExamMode === 'HALF_YEARLY_CONSOLIDATED'
                ? 'HALF-YEARLY CONSOLIDATED RESULT'
                : rcExamMode === 'ANNUAL_CONSOLIDATED'
                ? isBoardClass10Or12(selectedClassObj)
                  ? 'FINAL CONSOLIDATED RESULT (WITH PREBOARDS)'
                  : 'ANNUAL CONSOLIDATED RESULT'
                : `${examsUsed[0]?.name?.toUpperCase() || 'EXAMINATION'} RESULT`;

            return (
              <div className={`overflow-x-auto pb-2 print:overflow-visible print:pb-0 ${studentsToRender.length > 1 ? 'space-y-6 print:space-y-0' : ''}`}>
                {studentsToRender.map((stu: any, stuIdx: number) => {
                  const examColumnTotals = examsUsed.map((ex) => {
                    let sum = 0;
                    let anyVal = false;
                    for (const sub of stu.subjects || []) {
                      const eb = (sub.examBreakdown || []).find((k: any) => k.examId === ex.id);
                      if (eb && eb.resultCode === 'NUMERIC' && eb.marksObtained !== null && eb.marksObtained !== undefined) {
                        sum += Number(eb.marksObtained);
                        anyVal = true;
                      }
                    }
                    return anyVal ? formatRcNum(sum) : '—';
                  });
                  const att = stu.attendance || { totalDays: 0, presentDays: 0, percentage: null };
                  const totalMaxRounded = Math.round(Number(stu.totalMax || 0));
                  const allSubjects100 =
                    (stu.subjects || []).length > 0 &&
                    (stu.subjects || []).every((s: any) => Number(s.maxMarks) === 100);
                  const isLastStudent = stuIdx === studentsToRender.length - 1;

                  if (isPreboardReportCard) {
                    return (
                      <div key={stu.studentId} className={!isLastStudent ? 'print-page-break' : ''}>
                        {studentsToRender.length > 1 && (
                          <div className="no-print max-w-[210mm] mx-auto mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 px-1">
                            <span>Preboard Marksheet {stuIdx + 1} of {studentsToRender.length}</span>
                            <span>Roll {String(stu.rollNo).padStart(2, '0')} · {stu.studentName}</span>
                          </div>
                        )}
                        <PreboardReportCard
                          stu={stu}
                          profile={profile}
                          sessionName={sessionName}
                          examName={examsUsed[0]?.name || 'Preboard'}
                          classNameLabel={classLabelForRc}
                          sectionNameLabel={sectionLabelForRc}
                          classObj={selectedClassObj}
                        />
                      </div>
                    );
                  }

                  return (
                    <div
                      key={stu.studentId}
                      className={!isLastStudent ? 'print-page-break' : ''}
                    >
                      {studentsToRender.length > 1 && (
                        <div className="no-print max-w-[210mm] mx-auto mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 px-1">
                          <span>Report Card {stuIdx + 1} of {studentsToRender.length}</span>
                          <span>Roll {String(stu.rollNo).padStart(2, '0')} · {stu.studentName}</span>
                        </div>
                      )}
                      {/*
                        LOCKED REPORT CARD LAYOUT (A4 Portrait) — DO NOT MODIFY WITHOUT EXPLICIT USER REQUEST.
                        Locked specs:
                        - Header: School name 22px–24px bold, address 11.5px, crest left + non-overlapping framed campus visual right
                        - Student Info Row (.rc-student-info-row): ALWAYS 1 horizontal row; Student Photo optional via rcShowPhoto toggle
                        - Marks Table: Compact readable 12.5px text, fits 10–12 subjects on 1 A4 page
                        - Summary Strip (.rc-three-col-row): Percentage / Grade / Result ALWAYS 1 row (3 cols)
                        - Co-Scholastic & Attendance (.rc-two-col-row): ALWAYS 1 row (2 cols)
                        - Teacher's & Principal's Remarks (.rc-two-col-row): ALWAYS 1 row (2 cols), h-24 height
                        - Signatures (.rc-three-col-row): Class Teacher / Parent's Signature / Principal ALWAYS 1 row (3 cols)
                      */}
                      <div className="rc-a4-card bg-white border-2 border-[#C89B3C] w-full max-w-[210mm] mx-auto shadow-md text-slate-900 overflow-hidden print-avoid-break">
                {/* Top Curved Institutional Banner */}
                <div className="relative bg-[#0B2347] text-white overflow-hidden">
                  <div className="relative z-10 px-3.5 pt-2 pb-2.5 flex items-center justify-between gap-2.5">
                    {/* Left School Emblem */}
                    <div className="flex flex-col items-center shrink-0 w-[76px]">
                      <SchoolCrest size={46} logoData={profile?.logoData} />
                      <span className="text-[10.5px] font-extrabold tracking-wider text-white leading-tight mt-0.5">SGTB</span>
                      <span className="text-[7.5px] font-bold tracking-tight text-slate-200 leading-none whitespace-nowrap">PLATINUM SCHOOL</span>
                    </div>

                    {/* Center School Title & Affiliation Badge (strictly clear of both logo and building photo) */}
                    <div className="text-center flex-1 px-1.5 min-w-0">
                      <h1 className="text-[22px] font-extrabold tracking-wide text-white leading-[1.12] uppercase font-display">
                        {profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
                      </h1>
                      <p className="text-[11px] text-slate-100 mt-0.5 font-medium leading-snug">
                        {profile?.address || 'Village Dabka, Barapura, Distt. Pilibhit, Uttar Pradesh – 262121'}
                      </p>
                      <div className="mt-1 inline-block px-3.5 py-0.5 rounded-full bg-[#F4D06F] text-[#0B1F3A] text-[10.5px] font-extrabold tracking-wide shadow-xs">
                        {profile?.affiliationNo ? `(${profile.affiliationNo} Affiliated)` : '(CBSE Affiliated)'}
                      </div>
                    </div>

                    {/* Right Dedicated Campus Photo (never behind School Name or Address) */}
                    {profile?.showSchoolBuildingOnReportCard !== 0 ? (
                      <div className="shrink-0 w-[132px] h-[78px] rounded-md overflow-hidden border border-[#F4D06F]/70 bg-white/10 shadow-sm">
                        <SchoolCampusVisual buildingImageData={profile?.buildingImageData} className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="shrink-0 w-[76px]" />
                    )}
                  </div>

                  {/* Curved Gold & White Wave Bottom Divider */}
                  <svg
                    viewBox="0 0 800 32"
                    preserveAspectRatio="none"
                    className="block w-full h-3.5 relative z-10 -mb-px"
                    aria-hidden="true"
                  >
                    <path d="M0,18 Q180,2 400,18 T800,16 L800,32 L0,32 Z" fill="#D4A43C" />
                    <path d="M0,24 Q180,7 400,23 T800,21 L800,32 L0,32 Z" fill="#FFFFFF" />
                  </svg>
                </div>

                {/* Inner Printable Document Body */}
                <div className="px-3.5 pt-0.5 pb-2 space-y-2">
                  {/* Title Ribbon + Consolidated Result Pill + Session */}
                  <div className="flex flex-col items-center text-center">
                    <div className="flex items-center justify-center gap-2">
                      {/* Left Laurel */}
                      <svg width="22" height="20" viewBox="0 0 26 24" fill="none" aria-hidden="true">
                        <path d="M22 21C14 19 8 12 8 3" stroke="#C89B3C" strokeWidth="1.8" strokeLinecap="round" />
                        <ellipse cx="10" cy="6" rx="3" ry="1.6" transform="rotate(-30 10 6)" fill="#C89B3C" />
                        <ellipse cx="11" cy="11" rx="3.2" ry="1.6" transform="rotate(-20 11 11)" fill="#C89B3C" />
                        <ellipse cx="14" cy="16" rx="3.2" ry="1.6" transform="rotate(-10 14 16)" fill="#C89B3C" />
                        <ellipse cx="6" cy="9" rx="2.8" ry="1.5" transform="rotate(25 6 9)" fill="#D4A43C" />
                        <ellipse cx="8" cy="15" rx="2.8" ry="1.5" transform="rotate(30 8 15)" fill="#D4A43C" />
                      </svg>

                      <div className="px-6 py-0.5 bg-[#0E2B57] border-2 border-[#D4A43C] rounded shadow-xs">
                        <span className="text-[17px] font-extrabold tracking-widest text-white uppercase font-display">
                          REPORT CARD
                        </span>
                      </div>

                      {/* Right Laurel */}
                      <svg width="22" height="20" viewBox="0 0 26 24" fill="none" aria-hidden="true">
                        <path d="M4 21C12 19 18 12 18 3" stroke="#C89B3C" strokeWidth="1.8" strokeLinecap="round" />
                        <ellipse cx="16" cy="6" rx="3" ry="1.6" transform="rotate(30 16 6)" fill="#C89B3C" />
                        <ellipse cx="15" cy="11" rx="3.2" ry="1.6" transform="rotate(20 15 11)" fill="#C89B3C" />
                        <ellipse cx="12" cy="16" rx="3.2" ry="1.6" transform="rotate(10 12 16)" fill="#C89B3C" />
                        <ellipse cx="20" cy="9" rx="2.8" ry="1.5" transform="rotate(-25 20 9)" fill="#D4A43C" />
                        <ellipse cx="18" cy="15" rx="2.8" ry="1.5" transform="rotate(-30 18 15)" fill="#D4A43C" />
                      </svg>
                    </div>

                    <div className="mt-0.5 px-5 py-0.5 rounded-full bg-[#F8E7B2] border border-[#D4A43C] text-[#0B1F3A] text-[11.5px] font-extrabold tracking-wide uppercase">
                      {reportBannerSubtitle}
                    </div>
                    <p className="mt-0.5 text-[12px] font-bold text-[#0B1F3A]">
                      Academic Session : {sessionName}
                    </p>
                  </div>

                  {/* Student Information Card (ALWAYS 1 compact horizontal row) */}
                  <div className="rc-student-info-row border border-[#9AB4D4] rounded-lg bg-[#F8FBFF] p-2 flex items-center gap-3 print-avoid-break">
                    {/* Student Passport Photo (Optional) */}
                    {rcShowPhoto && (
                      <div className="w-[70px] h-[82px] rounded-md border-2 border-[#1D3E6E] bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                        {stu.photoData ? (
                          <img
                            src={stu.photoData}
                            alt={stu.studentName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <svg viewBox="0 0 64 76" className="w-full h-full bg-[#E6EFFA]" aria-label="Student Portrait Placeholder">
                            <circle cx="32" cy="26" r="13" fill="#94A3B8" />
                            <path d="M12 68 C12 50 52 50 52 68 Z" fill="#64748B" />
                          </svg>
                        )}
                      </div>
                    )}

                    {/* Middle 4 Rows */}
                    <div className="flex-1 min-w-0 grid grid-cols-12 gap-y-0.5 text-[12.5px] leading-snug">
                      <div className="col-span-5 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Student Name</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-6 font-bold text-[#0B1F3A] border-b border-slate-200/90 pb-0.5 truncate">{stu.studentName}</div>

                      <div className="col-span-5 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Father&apos;s Name</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-6 font-semibold text-slate-900 border-b border-slate-200/90 pb-0.5 truncate">{stu.fatherName}</div>

                      <div className="col-span-5 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Mother&apos;s Name</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-6 font-semibold text-slate-900 border-b border-slate-200/90 pb-0.5 truncate">{stu.motherName || '—'}</div>

                      <div className="col-span-5 text-slate-700 font-semibold">Date of Birth</div>
                      <div className="col-span-1 text-center font-bold">:</div>
                      <div className="col-span-6 font-semibold text-slate-900">{formatRcDob(stu.dob)}</div>
                    </div>

                    {/* Vertical Divider */}
                    <div className="w-px self-stretch bg-[#B7CBE4] shrink-0" />

                    {/* Right 4 Rows */}
                    <div className="w-[210px] shrink-0 grid grid-cols-12 gap-y-0.5 text-[12.5px] leading-snug">
                      <div className="col-span-6 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Admission No.</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-5 font-mono font-bold text-[#0B1F3A] border-b border-slate-200/90 pb-0.5 whitespace-nowrap">
                        {stu.admissionNo || stu.studentCode}
                      </div>

                      <div className="col-span-6 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Roll No.</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-5 font-mono font-bold text-[#0B1F3A] border-b border-slate-200/90 pb-0.5">
                        {String(stu.rollNo).padStart(2, '0')}
                      </div>

                      <div className="col-span-6 text-slate-700 font-semibold border-b border-slate-200/90 pb-0.5">Class</div>
                      <div className="col-span-1 text-center font-bold border-b border-slate-200/90 pb-0.5">:</div>
                      <div className="col-span-5 font-bold text-[#0B1F3A] border-b border-slate-200/90 pb-0.5">{stu.className}</div>

                      <div className="col-span-6 text-slate-700 font-semibold">Section</div>
                      <div className="col-span-1 text-center font-bold">:</div>
                      <div className="col-span-5 font-bold text-[#0B1F3A]">{stu.sectionName}</div>
                    </div>
                  </div>

                  {/* Scholastic Marks Table */}
                  <div className="overflow-visible">
                  <table className="w-full text-[12.5px] leading-tight border-collapse border border-[#8BA3C7]">
                    <thead className="bg-[#0E2B57] text-white text-[12px]">
                      <tr>
                        <th rowSpan={isMultiExam ? 2 : 1} className="py-1 px-1.5 text-center border border-[#6E89B2] w-10">
                          S.No.
                        </th>
                        <th rowSpan={isMultiExam ? 2 : 1} className="py-1 px-2 text-left border border-[#6E89B2]">
                          Subject
                        </th>
                        {isMultiExam ? (
                          <th colSpan={examsUsed.length} className="py-0.5 px-1.5 text-center border border-[#6E89B2] bg-[#14376D]">
                            Marks Obtained
                          </th>
                        ) : (
                          <th className="py-1 px-2 text-center border border-[#6E89B2]">
                            Marks ({examsUsed[0]?.maxMarks || 100})
                          </th>
                        )}
                        <th rowSpan={isMultiExam ? 2 : 1} className="py-1 px-1.5 text-center border border-[#6E89B2] leading-tight w-24">
                          <div>{isMultiExam ? 'Weighted' : 'Total'}</div>
                          <div>Marks</div>
                          <div className="text-[10px] font-normal text-slate-200">
                            {isMultiExam
                              ? `(${Math.round(examsUsed.reduce((sum: number, ex: any) => sum + Number(ex.maxMarks || 0), 0)) || (rcExamMode === 'HALF_YEARLY_CONSOLIDATED' ? 100 : isBoardClass10Or12(selectedClassObj) ? 300 : 200)})`
                              : `(${examsUsed[0]?.maxMarks || 100})`}
                          </div>
                        </th>
                        <th rowSpan={isMultiExam ? 2 : 1} className="py-1 px-1.5 text-center border border-[#6E89B2] w-14">
                          Grade
                        </th>
                        <th rowSpan={isMultiExam ? 2 : 1} className="py-1 px-1.5 text-center border border-[#6E89B2] w-16">
                          Result
                        </th>
                      </tr>
                      {isMultiExam && (
                        <tr>
                          {examsUsed.map((ex: any) => (
                            <th
                              key={ex.id}
                              className="py-0.5 px-1.5 text-center border border-[#6E89B2] bg-[#163B74] text-[10.5px] font-semibold leading-tight"
                            >
                              <div>{shortRcExamName(ex)}</div>
                              <div className="font-normal text-slate-200">({ex.maxMarks})</div>
                            </th>
                          ))}
                        </tr>
                      )}
                    </thead>
                    <tbody>
                      {(stu.subjects || []).map((sub: any, idx: number) => {
                        const gradeCellBg =
                          sub.grade === 'E' || sub.grade === 'AB'
                            ? 'bg-red-50 text-red-800'
                            : sub.grade
                            ? 'bg-[#DCF2E1] text-[#0B1F3A]'
                            : 'bg-slate-50 text-slate-500';
                        const resLabel =
                          sub.result === 'PASS'
                            ? 'Pass'
                            : sub.result === 'PENDING'
                            ? 'Pending'
                            : sub.result === 'EX'
                            ? 'EX'
                            : 'Fail';
                        return (
                          <tr key={sub.subjectId} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="py-1 px-1.5 text-center font-mono tabular-nums border border-[#B7C7DF]">{idx + 1}</td>
                            <td className="py-1 px-2 font-semibold text-slate-900 border border-[#B7C7DF]">{sub.displaySubjectName || sub.subjectName}</td>
                            {isMultiExam ? (
                              examsUsed.map((ex: any) => {
                                const eb = (sub.examBreakdown || []).find((k: any) => k.examId === ex.id);
                                const val =
                                  eb?.resultCode === 'NUMERIC'
                                    ? formatRcNum(eb.marksObtained)
                                    : eb?.resultCode && eb.resultCode !== 'BLANK'
                                    ? eb.resultCode
                                    : '—';
                                const hasCustomCap = eb && Number(eb.configuredMaxMarks) !== Number(ex.maxMarks);
                                return (
                                  <td key={ex.id} className="py-1 px-1.5 text-center font-mono tabular-nums font-medium border border-[#B7C7DF]">
                                    <span>{val}</span>
                                    {hasCustomCap && val !== '—' && val !== 'EX' && (
                                      <span className="text-[9.5px] text-slate-500 ml-0.5">/{eb.configuredMaxMarks}</span>
                                    )}
                                  </td>
                                );
                              })
                            ) : (
                              <td className="py-1 px-2 text-center font-mono tabular-nums font-medium border border-[#B7C7DF]">
                                {sub.marksObtained !== null ? formatRcNum(sub.marksObtained) : sub.grade || '—'}
                              </td>
                            )}
                            <td className="py-1 px-1.5 text-center font-mono tabular-nums font-bold text-[#0B1F3A] border border-[#B7C7DF]">
                              {sub.weightedMarks !== null ? Number(sub.weightedMarks).toFixed(1) : '—'}
                            </td>
                            <td className={`py-1 px-1.5 text-center font-bold border border-[#B7C7DF] ${gradeCellBg}`}>
                              {sub.grade || '—'}
                            </td>
                            <td
                              className={`py-1 px-1.5 text-center font-bold border border-[#B7C7DF] ${
                                sub.result.includes('FAIL') ? 'text-red-700' : 'text-[#0B1F3A]'
                              }`}
                            >
                              {resLabel}
                            </td>
                          </tr>
                        );
                      })}
                      {/* Total Footer Row */}
                      <tr className="bg-[#FFF7DC] font-bold text-[#0B1F3A] text-[13px]">
                        <td colSpan={2} className="py-1 px-2 text-center border border-[#8BA3C7]">
                          Total ({totalMaxRounded})
                        </td>
                        {isMultiExam ? (
                          examColumnTotals.map((tot, eIdx) => (
                            <td key={eIdx} className="py-1 px-1.5 text-center font-mono tabular-nums border border-[#8BA3C7]">
                              {tot}
                            </td>
                          ))
                        ) : (
                          <td className="py-1 px-2 text-center font-mono tabular-nums border border-[#8BA3C7]">
                            {formatRcNum(stu.rawTotalObtained)}
                          </td>
                        )}
                        <td className="py-1 px-1.5 text-center font-mono tabular-nums border border-[#8BA3C7]">
                          {Number(stu.totalObtained || 0).toFixed(1)}
                        </td>
                        <td className="py-1 px-1.5 border border-[#8BA3C7]" />
                        <td className="py-1 px-1.5 border border-[#8BA3C7]" />
                      </tr>
                    </tbody>
                  </table>
                  </div>

                  {/* Three Pastel Summary Strips (ALWAYS 1 row) */}
                  <div className="rc-three-col-row grid grid-cols-3 gap-2 text-[12.5px] print-avoid-break">
                    <div className="px-2 py-1 rounded-md bg-[#F7E7EC] border border-[#E5BAC5] text-center font-bold text-[#0B1F3A] whitespace-nowrap">
                      <span className="font-semibold text-slate-700">Total Marks :</span>{' '}
                      <span className="font-mono tabular-nums">{formatRcNum(stu.totalObtained)} / {totalMaxRounded}</span>
                    </div>
                    <div className="px-2 py-1 rounded-md bg-[#DCF2E1] border border-[#A8DBB5] text-center font-bold text-[#0B1F3A] whitespace-nowrap">
                      <span className="font-semibold text-slate-700">Grade :</span>{' '}
                      <span>{stu.grade || '—'}</span>
                    </div>
                    <div className="px-1.5 py-1 rounded-md bg-[#DCEBFB] border border-[#A5C8EE] text-center font-bold text-[#0B1F3A] truncate">
                      <span className="font-semibold text-slate-700">Result :</span>{' '}
                      <span className={stu.finalResult === 'PASS' ? 'text-[#0B1F3A]' : 'text-red-700'}>
                        {stu.finalResult}
                      </span>
                    </div>
                  </div>

                  {/* Co-Scholastic Areas & Attendance Grid (ALWAYS side-by-side in 1 row) */}
                  <div className="rc-two-col-row grid grid-cols-2 gap-2.5 items-stretch print-avoid-break">
                    {/* Left: Co-Scholastic Areas */}
                    <div className="min-w-0 border border-[#9AB4D4] rounded-lg overflow-hidden flex flex-col">
                      <div className="bg-[#DCEBFB] px-2.5 py-1 border-b border-[#9AB4D4] flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B2347]">
                        <Users className="w-3.5 h-3.5 text-[#0B2347] shrink-0" />
                        <span>Co-Scholastic Areas</span>
                      </div>
                      <div className="p-1.5 flex-1 bg-white">
                        <table className="w-full text-[12px] border-collapse border border-[#B7C7DF]">
                          <thead className="bg-[#EAF2FC] text-[#0B2347]">
                            <tr>
                              <th className="py-0.5 px-1.5 text-center border border-[#B7C7DF] w-9">S.No.</th>
                              <th className="py-0.5 px-2 text-left border border-[#B7C7DF]">Areas</th>
                              <th className="py-0.5 px-1.5 text-center border border-[#B7C7DF] w-13">Grade</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(stu.coScholastic || []).map((cs: any, idx: number) => (
                              <tr key={cs.areaName}>
                                <td className="py-0.5 px-1.5 text-center font-mono border border-[#B7C7DF]">{idx + 1}</td>
                                <td className="py-0.5 px-2 border border-[#B7C7DF] text-slate-800 font-medium">{cs.areaName}</td>
                                <td className="py-0.5 px-1.5 text-center font-bold border border-[#B7C7DF]">
                                  {rcShowCoScholasticValues ? cs.grade || '—' : '\u00A0'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Right: Attendance */}
                    <div className="min-w-0 border border-[#9AB4D4] rounded-lg overflow-hidden flex flex-col">
                      <div className="bg-[#DCEBFB] px-2.5 py-1 border-b border-[#9AB4D4] flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B2347]">
                        <CalendarDays className="w-3.5 h-3.5 text-[#0B2347] shrink-0" />
                        <span>Attendance</span>
                      </div>
                      <div className="px-2.5 py-1.5 flex-1 bg-white flex flex-col justify-center text-[12.5px]">
                        <div className="grid grid-cols-12 items-center py-1 border-b border-slate-200">
                          <span className="col-span-7 font-semibold text-slate-700">Total Working Days</span>
                          <span className="col-span-1 text-center font-bold">:</span>
                          <span className="col-span-4 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                            {rcShowAttendanceValues ? (att.totalDays > 0 ? att.totalDays : '—') : '\u00A0'}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 items-center py-1 border-b border-slate-200">
                          <span className="col-span-7 font-semibold text-slate-700">Total Present Days</span>
                          <span className="col-span-1 text-center font-bold">:</span>
                          <span className="col-span-4 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                            {rcShowAttendanceValues ? (att.totalDays > 0 ? att.presentDays : '—') : '\u00A0'}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 items-center py-1">
                          <span className="col-span-7 font-semibold text-slate-700">Attendance Percentage</span>
                          <span className="col-span-1 text-center font-bold">:</span>
                          <span className="col-span-4 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                            {rcShowAttendanceValues ? (att.percentage !== null ? `${Number(att.percentage).toFixed(1)} %` : '—') : '\u00A0'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Teacher's Remarks & Principal's Remarks (ALWAYS side-by-side in 1 row) */}
                  <div className="rc-two-col-row grid grid-cols-2 gap-2.5 print-avoid-break">
                    <div className="min-w-0 border border-[#9AB4D4] rounded-lg overflow-hidden">
                      <div className="bg-[#DCEBFB] px-2.5 py-1 border-b border-[#9AB4D4] flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B2347]">
                        <PenLine className="w-3.5 h-3.5 text-[#0B2347] shrink-0" />
                        <span>Teacher&apos;s Remarks</span>
                      </div>
                      <div className="h-24 bg-white" />
                    </div>
                    <div className="min-w-0 border border-[#9AB4D4] rounded-lg overflow-hidden">
                      <div className="bg-[#DCEBFB] px-2.5 py-1 border-b border-[#9AB4D4] flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B2347]">
                        <MessageSquare className="w-3.5 h-3.5 text-[#0B2347] shrink-0" />
                        <span>Principal&apos;s Remarks</span>
                      </div>
                      <div className="h-24 bg-white" />
                    </div>
                  </div>

                  {/* Three Signatures — Class Teacher, Parent's Signature, Principal (ALWAYS 1 row) */}
                  <div className="rc-three-col-row pt-5 pb-0.5 grid grid-cols-3 items-end text-[12.5px] font-bold text-[#0B1F3A] print-avoid-break">
                    <div className="text-center border-r border-slate-300 px-3">
                      <div className="w-36 mx-auto border-b border-slate-600 mb-1" />
                      <span>Class Teacher</span>
                    </div>
                    <div className="text-center border-r border-slate-300 px-3">
                      <div className="w-36 mx-auto border-b border-slate-600 mb-1" />
                      <span>Parent&apos;s Signature</span>
                    </div>
                    <div className="text-center px-3">
                      <div className="w-36 mx-auto border-b border-slate-600 mb-1" />
                      <span>Principal</span>
                    </div>
                  </div>
                </div>

                {/* Curved Bottom Navy & Gold Motto Banner */}
                <div className="relative bg-[#0B2347] text-white overflow-hidden">
                  <svg
                    viewBox="0 0 800 22"
                    preserveAspectRatio="none"
                    className="block w-full h-2.5 -mt-px"
                    aria-hidden="true"
                  >
                    <path d="M0,0 L800,0 L800,8 Q400,24 0,8 Z" fill="#FFFFFF" />
                    <path d="M0,6 Q400,22 800,6 L800,11 Q400,27 0,11 Z" fill="#D4A43C" />
                  </svg>
                  <div className="py-1.5 px-4 flex items-center justify-center gap-3 text-[11.5px] font-bold tracking-wider text-white">
                    <span className="text-[#E5B94C]" aria-hidden="true">✦</span>
                    <span>Discipline</span>
                    <span className="text-[#E5B94C]">|</span>
                    <span>Knowledge</span>
                    <span className="text-[#E5B94C]">|</span>
                    <span>Character</span>
                    <span className="text-[#E5B94C]">|</span>
                    <span>Service</span>
                    <span className="text-[#E5B94C]" aria-hidden="true">✦</span>
                  </div>
                </div>
              </div>
                    </div>
                  );
                })}
              </div>
            );
          })() : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              Select a Class and Section with active students to generate Report Cards.
            </div>
          )}
        </div>
      )}

      {/* 3. CUMULATIVE MARKSHEET — EXACT REFERENCE A4 LANDSCAPE LAYOUT */}
      {subTab === 'cumulative' && (
        <div className="space-y-3.5">
          {/* Top Title & Action Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] text-[#F4C44E] flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#0B1F3A] leading-tight">Cumulative Marksheet</h3>
                <p className="text-xs text-slate-600">
                  Class-wise Consolidated Result (
                  {isBoardClass10Or12(selectedClassObj)
                    ? 'UT-I + Half Yearly (Cons.) · Preboard I (80 Th + 20 Pr) · Preboard II (80 Th + 20 Pr)'
                    : 'UT-I + Half Yearly + UT-II + Annual'}
                  )
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!cumData) {
                    setErr('Cumulative marksheet is still loading. Click Generate and try again.');
                    return;
                  }
                  const safeCls = (clsName || 'Class').replace(/[^\w\-]+/g, '_');
                  openPrintPreview({
                    title: `Cumulative Marksheet — ${clsName}`,
                    landscape: true,
                    suggestedFileName: `Cumulative_Marksheet_${safeCls}.pdf`,
                  });
                }}
                className="px-3.5 py-2 bg-[#E0B145] hover:bg-[#F4C44E] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cumData) {
                    setErr('Cumulative marksheet is still loading. Click Generate and try again.');
                    return;
                  }
                  const safeCls = (clsName || 'Class').replace(/[^\w\-]+/g, '_');
                  exportPrintPdf({ landscape: true, suggestedFileName: `Cumulative_Marksheet_${safeCls}.pdf` });
                }}
                className="px-3.5 py-2 bg-[#0B57D0] hover:bg-[#0947AD] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cumData) {
                    setErr('Cumulative marksheet is still loading. Click Generate and try again.');
                    return;
                  }
                  const safeCls = (clsName || 'Class').replace(/[^\w\-]+/g, '_');
                  exportPrintPdf({ landscape: true, suggestedFileName: `Cumulative_Marksheet_${safeCls}.pdf` });
                }}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <span className="px-1 py-0.5 rounded bg-[#DC2626] text-white text-[9px] font-bold leading-none">PDF</span>
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setErr('');
                  setMsg('');
                  if (!cumData || !cumData.students || cumData.students.length === 0) {
                    setErr('No student records found for the selected Class/Section. Please add students or select another class before exporting Excel.');
                    return;
                  }
                  const safeCls = (clsName || 'Class').replace(/[^\w\-]+/g, '_');
                  const lastBlk = cumData.blocks[cumData.blocks.length - 1];
                  const isConsBreak =
                    cumData.blocks.length === 1 &&
                    (lastBlk?.key === 'ANNUAL_CONSOLIDATED' || lastBlk?.key === 'HALF_YEARLY_CONSOLIDATED') &&
                    (lastBlk?.data?.examsUsed?.length || 0) > 1;
                  const isMultiBlk = cumData.blocks.length > 1;
                  const isPbBlkExcel = (blk: any) =>
                    blk?.data?.examsUsed?.length === 1 && isPreboardExam(blk.data.examsUsed[0]);
                  const hasPbBlkExcel = cumData.blocks.some((b: any) =>
                    (b.data?.examsUsed || []).some((ex: any) => isPreboardExam(ex))
                  );
                  const isMultiBlkWithPbExcel = isMultiBlk && hasPbBlkExcel;
                  const brExams: any[] = isConsBreak ? lastBlk.data.examsUsed : [];
                  const getExamCap = (ex: any, subId: number) => {
                    const sampleSub = cumData.students
                      .map((s: any) => s.examResults?.[s.examResults.length - 1]?.subjects?.find((x: any) => x.subjectId === subId))
                      .find((x: any) => x && x.examBreakdown?.some((k: any) => k.examId === ex.id));
                    const ebObj = sampleSub?.examBreakdown?.find((k: any) => k.examId === ex.id);
                    const cfgOverride = (masters?.examSubjectConfigs || []).find(
                      (cfg: any) => cfg.classId === classId && cfg.subjectId === subId && cfg.examId === ex.id
                    );
                    return Number(ebObj?.configuredMaxMarks ?? cfgOverride?.maxMarks ?? ex.maxMarks ?? 0);
                  };
                  const getBlkCap = (bIdx: number, subId: number) => {
                    const sampleSub = cumData.students
                      .map((s: any) => s.examResults?.[bIdx]?.subjects?.find((x: any) => x.subjectId === subId))
                      .find((x: any) => x && Number(x.rawMaxMarks) > 0);
                    if (sampleSub?.rawMaxMarks) return Number(sampleSub.rawMaxMarks);
                    const blk = cumData.blocks[bIdx];
                    return (blk?.data?.examsUsed || []).reduce((sum: number, ex: any) => sum + getExamCap(ex, subId), 0);
                  };
                  const resolveLocalGradeExcel = (pctVal: number): string => {
                    const activeRules = (masters?.gradingRules || [])
                      .filter((r: any) => r.isActive !== 0)
                      .sort((a: any, b: any) => Number(b.minPercentage) - Number(a.minPercentage));
                    if (activeRules.length > 0) {
                      const matched = activeRules.find(
                        (r: any) => pctVal + 0.0001 >= Number(r.minPercentage) && pctVal <= Number(r.maxPercentage) + 0.0001
                      );
                      if (matched) return matched.grade;
                    }
                    if (pctVal >= 91) return 'A1';
                    if (pctVal >= 81) return 'A2';
                    if (pctVal >= 71) return 'B1';
                    if (pctVal >= 61) return 'B2';
                    if (pctVal >= 51) return 'C1';
                    if (pctVal >= 41) return 'C2';
                    if (pctVal >= 33) return 'D';
                    return 'E';
                  };
                  const rawRecords = cumData.students.map((st: any) => {
                    const lastEx = st.examResults[st.examResults.length - 1];
                    const row: Record<string, any> = {
                      Roll_No: st.rollNo,
                      Student_Name: st.studentName,
                      Father_Name: st.fatherName,
                    };
                    let grandRawObt = 0;
                    let grandRawMax = 0;
                    let failedCount = 0;
                    let hasAnyNum = false;
                    const subTotals: Record<number, { rawTotal: number | null; subMax: number }> = {};

                    (cumData.subjects || []).forEach((sub: any) => {
                      if (isConsBreak) {
                        const subCell = (lastEx?.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                        const bks = subCell?.examBreakdown || [];
                        let sumNum = 0;
                        let hasNum = false;
                        let hasAB = false;
                        let allEX = true;
                        let subMax = 0;
                        brExams.forEach((ex: any, eIdx: number) => {
                          const eb = bks.find((k: any) => k.examId === ex.id) || bks[eIdx];
                          const cap = Number(eb?.configuredMaxMarks ?? eb?.maxMarks ?? getExamCap(ex, sub.subjectId));
                          if (eb?.resultCode !== 'EX' && eb?.resultCode !== 'NA') {
                            allEX = false;
                            subMax += cap;
                          }
                          if (eb?.resultCode === 'NUMERIC' && eb?.marksObtained !== null && eb?.marksObtained !== undefined) {
                            hasNum = true;
                            hasAnyNum = true;
                            sumNum += Number(eb.marksObtained);
                            row[`${sub.subjectName}_${ex.code}(${cap})`] = Number(eb.marksObtained);
                          } else {
                            if (eb?.resultCode === 'AB') hasAB = true;
                            row[`${sub.subjectName}_${ex.code}(${cap})`] =
                              eb?.resultCode && eb.resultCode !== 'BLANK' ? eb.resultCode : '';
                          }
                        });
                        const roundedT = hasNum ? Math.round(sumNum) : null;
                        row[`${sub.subjectName}_T(${subMax})`] =
                          roundedT !== null ? roundedT : allEX ? 'EX' : hasAB ? 'AB' : '';
                        subTotals[sub.subjectId] = { rawTotal: roundedT, subMax };
                        if (!allEX) {
                          grandRawMax += subMax;
                          if (roundedT !== null) {
                            grandRawObt += roundedT;
                            if (subMax > 0 && (roundedT / subMax) * 100 + 0.0001 < 33) failedCount++;
                          } else if (hasAB) {
                            failedCount++;
                          }
                        }
                      } else {
                        let sumNum = 0;
                        let hasNum = false;
                        let hasAB = false;
                        let allEX = true;
                        let subMax = 0;
                        st.examResults.forEach((er: any, bIdx: number) => {
                          const blk = cumData.blocks[bIdx];
                          const subCell = (er.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                          const cap = Number(subCell?.rawMaxMarks || getBlkCap(bIdx, sub.subjectId));
                          const isEX = subCell?.grade === 'EX' || subCell?.result === 'EX';
                          if (!isEX) {
                            allEX = false;
                            subMax += cap;
                          }
                          if (isPbBlkExcel(blk)) {
                            const exId = blk.data.examsUsed[0].id;
                            const cfgO = (masters?.examSubjectConfigs || []).find(
                              (cfg: any) => cfg.classId === classId && cfg.subjectId === sub.subjectId && cfg.examId === exId
                            );
                            const defTh = cap === 100 ? 80 : Math.round(cap * 0.8);
                            const thCap =
                              cfgO?.theoryMaxMarks !== null && cfgO?.theoryMaxMarks !== undefined
                                ? Number(cfgO.theoryMaxMarks)
                                : defTh;
                            const prCap =
                              cfgO?.practicalMaxMarks !== null && cfgO?.practicalMaxMarks !== undefined
                                ? Number(cfgO.practicalMaxMarks)
                                : Math.max(0, cap - thCap);
                            const nonNumCode =
                              subCell?.grade === 'AB' || subCell?.result === 'FAIL (AB)'
                                ? 'AB'
                                : isEX
                                ? 'EX'
                                : subCell?.grade === 'NA'
                                ? 'NA'
                                : null;
                            row[`${sub.subjectName}_${er.label}_Th(${thCap})`] = nonNumCode
                              ? nonNumCode
                              : subCell?.theoryMarks !== null && subCell?.theoryMarks !== undefined
                              ? Number(subCell.theoryMarks)
                              : '';
                            row[`${sub.subjectName}_${er.label}_Pr(${prCap})`] = nonNumCode
                              ? nonNumCode
                              : subCell?.practicalMarks !== null && subCell?.practicalMarks !== undefined
                              ? Number(subCell.practicalMarks)
                              : '';
                          }
                          if (subCell?.marksObtained !== null && subCell?.marksObtained !== undefined) {
                            hasNum = true;
                            hasAnyNum = true;
                            sumNum += Number(subCell.marksObtained);
                            row[`${sub.subjectName}_${er.label}(${cap})`] = Math.round(Number(subCell.marksObtained));
                          } else {
                            if (subCell?.grade === 'AB' || subCell?.result === 'FAIL (AB)') hasAB = true;
                            row[`${sub.subjectName}_${er.label}(${cap})`] = subCell?.grade || '';
                          }
                        });
                        const roundedT = hasNum ? Math.round(sumNum) : null;
                        if (cumData.blocks.length > 1 && !hasPbBlkExcel) {
                          row[`${sub.subjectName}_T(${subMax})`] =
                            roundedT !== null ? roundedT : allEX ? 'EX' : hasAB ? 'AB' : '';
                        }
                        subTotals[sub.subjectId] = { rawTotal: roundedT, subMax };
                        if (!allEX) {
                          grandRawMax += subMax;
                          if (roundedT !== null) {
                            grandRawObt += roundedT;
                            if (subMax > 0 && (roundedT / subMax) * 100 + 0.0001 < 33) failedCount++;
                          } else if (hasAB) {
                            failedCount++;
                          }
                        }
                      }
                    });
                    const pct = grandRawMax > 0 ? Number(((grandRawObt / grandRawMax) * 100).toFixed(1)) : 0;
                    const grade = isMultiBlk
                      ? hasAnyNum
                        ? resolveLocalGradeExcel(pct)
                        : '—'
                      : lastEx?.grade || resolveLocalGradeExcel(pct);
                    const finalResult = isMultiBlk
                      ? !hasAnyNum
                        ? 'PENDING'
                        : failedCount === 0 && pct >= 33
                        ? 'PASS'
                        : 'NEEDS IMPROVEMENT'
                      : lastEx?.finalResult || 'PENDING';
                    return {
                      row,
                      grandObt: Math.round(grandRawObt),
                      grandMax: Math.round(grandRawMax),
                      pct,
                      grade,
                      finalResult,
                      rank: lastEx?.rank ?? 0,
                      subTotals,
                    };
                  });

                  if (isMultiBlk) {
                    const sorted = [...rawRecords].sort((a, b) => b.pct - a.pct);
                    let curRank = 0;
                    let lastPct = -1;
                    sorted.forEach((r, idx) => {
                      if (r.pct !== lastPct) {
                        curRank = idx + 1;
                        lastPct = r.pct;
                      }
                      r.rank = curRank;
                    });
                  }

                  const overallGrandMax = rawRecords.reduce((mx: number, r: any) => Math.max(mx, r.grandMax), 0);
                  const rows = rawRecords.map((r: any) =>
                    isMultiBlkWithPbExcel
                      ? { ...r.row }
                      : {
                          ...r.row,
                          [`Total(${overallGrandMax})`]: r.grandObt,
                          Percentage: r.pct,
                          Grade: r.grade,
                          Result: r.finalResult === 'PASS' ? 'Pass' : r.finalResult === 'PENDING' ? 'Pending' : 'Imp',
                          Rank: r.rank,
                        }
                  );

                  const sheets: Array<{ sheetName: string; rows: Array<Record<string, any>> }> = [
                    { sheetName: 'Cumulative Marksheet', rows },
                  ];

                  if (cumIncludeGradeDist && !isMultiBlkWithPbExcel) {
                    const grades = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E'];
                    const countRow: Record<string, any> = { Metric: 'No. of Students' };
                    const pctRow: Record<string, any> = { Metric: 'Percentage (%)' };
                    grades.forEach((g) => {
                      const cnt = rawRecords.filter((r: any) => r.grade === g).length;
                      countRow[g] = cnt;
                      pctRow[g] = rawRecords.length > 0 ? Number(((cnt / rawRecords.length) * 100).toFixed(1)) : 0;
                    });
                    countRow.Total = rawRecords.length;
                    pctRow.Total = rawRecords.length > 0 ? 100 : 0;
                    sheets.push({ sheetName: 'Grade Distribution', rows: [countRow, pctRow] });
                  }

                  if (cumIncludeSubjectAvg) {
                    const avgMarksRow: Record<string, any> = { Metric: 'Average Marks' };
                    const avgPctRow: Record<string, any> = { Metric: 'Average %' };
                    (cumData.subjects || []).forEach((sub: any) => {
                      const vals = rawRecords
                        .map((r: any) => r.subTotals[sub.subjectId]?.rawTotal)
                        .filter((v: any): v is number => v !== null && v !== undefined);
                      const maxVals = rawRecords
                        .map((r: any) => r.subTotals[sub.subjectId]?.subMax || 0)
                        .filter((v: number) => v > 0);
                      const maxM = maxVals.length > 0 ? Math.max(...maxVals) : Number(sub.maxMarks || 0);
                      const avg = vals.length > 0 ? vals.reduce((a: number, b: number) => a + b, 0) / vals.length : 0;
                      avgMarksRow[sub.subjectName] = Math.round(avg);
                      avgPctRow[sub.subjectName] = maxM > 0 ? Number(((avg / maxM) * 100).toFixed(1)) : 0;
                    });
                    sheets.push({ sheetName: 'Subject Average', rows: [avgMarksRow, avgPctRow] });
                  }

                  const fileName = `Cumulative_Marksheet_${safeCls}.xlsx`;
                  if (sheets.length > 1) {
                    exportMultiSheetExcel(sheets, fileName);
                  } else {
                    exportRowsToExcel(rows, fileName, 'Cumulative Marksheet');
                  }
                  setMsg(`Excel exported successfully: ${fileName}`);
                }}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <span className="px-1 py-0.5 rounded bg-[#16A34A] text-white text-[9px] font-bold leading-none">XE</span>
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setCumShowCustomLayout((v) => !v)}
                className={`px-3.5 py-2 border text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors ${
                  cumShowCustomLayout
                    ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                    : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Layout
              </button>
            </div>
          </div>

          {/* Filter Card Bar */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end text-xs">
              <div className="lg:col-span-3">
                <label className="block font-bold text-[#0B1F3A] mb-1">Academic Session</label>
                <select
                  value={sessionId}
                  onChange={(e) => onSessionChange?.(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  {(masters?.sessions || []).map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block font-bold text-[#0B1F3A] mb-1">Class</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  {(masters?.classes || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block font-bold text-[#0B1F3A] mb-1">Section</label>
                <select
                  value={sectionId}
                  onChange={(e) => setSectionId(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value={0}>All Sections</option>
                  {sections.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3">
                <label className="block font-bold text-[#0B1F3A] mb-1">Exam Type</label>
                <select
                  value={(() => {
                    const isBoard = isBoardClass10Or12(selectedClassObj);
                    if (isBoard) {
                      const boardKeys = getBoardCumDefaultKeys(classExams);
                      const isBoardDefault =
                        !cumShowCustomLayout &&
                        cumSelectedKeys.length === boardKeys.length &&
                        boardKeys.every((k) => cumSelectedKeys.includes(k));
                      if (isBoardDefault) return 'ALL_EXAMS_BOARD';
                    }
                    return cumShowCustomLayout || cumSelectedKeys.length > 1 ? 'CUSTOM_MULTI' : cumSelectedKeys[0];
                  })()}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'CUSTOM_MULTI') {
                      setCumShowCustomLayout(true);
                    } else if (val === 'ALL_EXAMS_BOARD') {
                      setCumShowCustomLayout(false);
                      setCumSelectedKeys(getBoardCumDefaultKeys(classExams));
                    } else {
                      setCumShowCustomLayout(false);
                      setCumSelectedKeys([val]);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  {isBoardClass10Or12(selectedClassObj) ? (
                    <option value="ALL_EXAMS_BOARD">All Exams (HY Cons. · Preboard I · Preboard II)</option>
                  ) : (
                    <option value="ANNUAL_CONSOLIDATED">Annual Consolidated</option>
                  )}
                  <option value="HALF_YEARLY_CONSOLIDATED">Half-Yearly Consolidated (UT-I + Half Yearly)</option>
                  {classExams.map((ex: any) => (
                    <option key={ex.id} value={`EXAM_${ex.id}`}>
                      {ex.name}
                    </option>
                  ))}
                  <option value="CUSTOM_MULTI">Custom Multi-Exam Comparison</option>
                </select>
              </div>
              <div className="lg:col-span-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={cumLoading}
                  onClick={loadCumulative}
                  className="flex-1 px-3 py-2 bg-[#0B4EA2] hover:bg-[#083D82] disabled:opacity-60 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Search className="w-3.5 h-3.5" /> {cumLoading ? 'Loading...' : 'Generate'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErr('');
                    setMsg('');
                    setCumSelectedKeys(
                      isBoardClass10Or12(selectedClassObj)
                        ? getBoardCumDefaultKeys(classExams)
                        : ['ANNUAL_CONSOLIDATED']
                    );
                    setCumShowCustomLayout(false);
                    setCumIncludeGradeDist(true);
                    setCumIncludeSubjectAvg(true);
                    setSectionId(sections[0]?.id || 0);
                  }}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5 text-[#0B4EA2]" /> Print Options:
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cumIncludeGradeDist}
                    onChange={(e) => setCumIncludeGradeDist(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#0B1F3A] rounded cursor-pointer"
                  />
                  <span className="font-medium text-slate-800">Grade-wise Distribution</span>
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cumIncludeSubjectAvg}
                    onChange={(e) => setCumIncludeSubjectAvg(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#0B1F3A] rounded cursor-pointer"
                  />
                  <span className="font-medium text-slate-800">Subject-wise Average</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !(cumIncludeGradeDist || cumIncludeSubjectAvg);
                  setCumIncludeGradeDist(next);
                  setCumIncludeSubjectAvg(next);
                }}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                  cumIncludeGradeDist || cumIncludeSubjectAvg
                    ? 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                    : 'bg-[#FFF8DB] border-[#E0B145] text-[#0B1F3A] hover:bg-[#FEF0B8]'
                }`}
              >
                {cumIncludeGradeDist || cumIncludeSubjectAvg ? 'Print Without Summary' : 'Include Both in Print'}
              </button>
            </div>

            {cumShowCustomLayout && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-600 mr-1">Dynamic Columns:</span>
                {[
                  ...classExams.map((ex: any) => ({ key: `EXAM_${ex.id}`, label: ex.name })),
                  { key: 'HALF_YEARLY_CONSOLIDATED', label: 'Half-Yearly Consolidated' },
                  ...(isBoardClass10Or12(selectedClassObj)
                    ? []
                    : [{ key: 'ANNUAL_CONSOLIDATED', label: 'Annual Consolidated' }]),
                ].map((opt) => {
                  const checked = cumSelectedKeys.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`px-2.5 py-1 rounded border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] font-semibold'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="hidden"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setCumSelectedKeys([...cumSelectedKeys, opt.key]);
                          } else if (cumSelectedKeys.length > 1) {
                            setCumSelectedKeys(cumSelectedKeys.filter((k) => k !== opt.key));
                          }
                        }}
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {cumData && (() => {
            const totalStudentsCount = cumData.students.length;
            const lastBlock = cumData.blocks[cumData.blocks.length - 1];
            const isSingleConsolidatedBreakdown =
              cumData.blocks.length === 1 &&
              (lastBlock?.key === 'ANNUAL_CONSOLIDATED' || lastBlock?.key === 'HALF_YEARLY_CONSOLIDATED') &&
              (lastBlock?.data?.examsUsed?.length || 0) > 1;
            const isMultiBlock = cumData.blocks.length > 1;
            const isPreboardBlock = (b: any) =>
              b?.data?.examsUsed?.length === 1 && isPreboardExam(b.data.examsUsed[0]);
            const hasPreboardBlock = cumData.blocks.some((b: any) =>
              (b.data?.examsUsed || []).some((ex: any) => isPreboardExam(ex))
            );
            const isMultiBlockWithPreboard = isMultiBlock && hasPreboardBlock;
            const showTotalColumn = (isSingleConsolidatedBreakdown || isMultiBlock) && !hasPreboardBlock;
            const getPreboardSplitCaps = (b: any, totalCap: number, subjectId: number) => {
              const exId = b?.data?.examsUsed?.[0]?.id;
              const cfgO = (masters?.examSubjectConfigs || []).find(
                (cfg: any) => cfg.classId === classId && cfg.subjectId === subjectId && cfg.examId === exId
              );
              const defTh = totalCap === 100 ? 80 : Math.round(totalCap * 0.8);
              const thCap =
                cfgO?.theoryMaxMarks !== null && cfgO?.theoryMaxMarks !== undefined
                  ? Number(cfgO.theoryMaxMarks)
                  : defTh;
              const prCap =
                cfgO?.practicalMaxMarks !== null && cfgO?.practicalMaxMarks !== undefined
                  ? Number(cfgO.practicalMaxMarks)
                  : Math.max(0, totalCap - thCap);
              return { thCap, prCap };
            };
            const breakdownExams: Array<{ id: number; code: string; name: string; weightage: number; maxMarks: number }> =
              isSingleConsolidatedBreakdown ? lastBlock.data.examsUsed : [];

            const sampleExamResults = cumData.students[0]?.examResults || [];
            const sampleFinalSubjects = sampleExamResults[sampleExamResults.length - 1]?.subjects || [];
            const shortExamLabel = (codeOrName: string) => shortExamCodeLabel(codeOrName);
            const shortExamHeader = (ex: { id: number; code: string; weightage: number; maxMarks: number }, subjectId?: number) => {
              const label = shortExamLabel(ex.code || '');
              const subObj = subjectId ? sampleFinalSubjects.find((s: any) => s.subjectId === subjectId) : null;
              const ebObj = subObj?.examBreakdown?.find((k: any) => k.examId === ex.id);
              const cfgOverride = subjectId
                ? (masters?.examSubjectConfigs || []).find(
                    (cfg: any) => cfg.classId === classId && cfg.subjectId === subjectId && cfg.examId === ex.id
                  )
                : null;
              const cap = Number(ebObj?.configuredMaxMarks ?? cfgOverride?.maxMarks ?? ex.maxMarks ?? 0);
              return { label, cap };
            };

            const getBlockHeader = (b: any, bIdx: number, subjectId: number) => {
              let label = b.label;
              if (b.key === 'HALF_YEARLY_CONSOLIDATED') {
                label = 'HY Cons.';
              } else if (b.key === 'ANNUAL_CONSOLIDATED') {
                label = 'Ann. Cons.';
              } else if (b.data?.examsUsed?.length === 1) {
                label = shortExamLabel(b.data.examsUsed[0].code || b.label);
              }
              const fromStudents = cumData.students
                .map((s: any) => s.examResults?.[bIdx]?.subjects?.find((x: any) => x.subjectId === subjectId))
                .find((x: any) => x && Number(x.rawMaxMarks) > 0);
              let cap = Number(fromStudents?.rawMaxMarks ?? 0);
              if (!cap) {
                cap = (b.data?.examsUsed || []).reduce((sum: number, ex: any) => sum + shortExamHeader(ex, subjectId).cap, 0);
              }
              if (!cap) {
                cap = Number(fromStudents?.maxMarks ?? 0);
              }
              return { label, cap };
            };

            const subjectHeaderMaxMap: Record<number, number> = {};
            (cumData.subjects || []).forEach((sub: any) => {
              if (isSingleConsolidatedBreakdown) {
                subjectHeaderMaxMap[sub.subjectId] = breakdownExams.reduce(
                  (sum, ex) => sum + shortExamHeader(ex, sub.subjectId).cap,
                  0
                );
              } else {
                subjectHeaderMaxMap[sub.subjectId] = cumData.blocks.reduce(
                  (sum: number, b: any, bIdx: number) => sum + getBlockHeader(b, bIdx, sub.subjectId).cap,
                  0
                );
              }
            });

            const resolveLocalGrade = (pct: number): string => {
              const activeRules = (masters?.gradingRules || [])
                .filter((r: any) => r.isActive !== 0)
                .sort((a: any, b: any) => Number(b.minPercentage) - Number(a.minPercentage));
              if (activeRules.length > 0) {
                const matched = activeRules.find(
                  (r: any) => pct + 0.0001 >= Number(r.minPercentage) && pct <= Number(r.maxPercentage) + 0.0001
                );
                if (matched) return matched.grade;
              }
              if (pct >= 91) return 'A1';
              if (pct >= 81) return 'A2';
              if (pct >= 71) return 'B1';
              if (pct >= 61) return 'B2';
              if (pct >= 51) return 'C1';
              if (pct >= 41) return 'C2';
              if (pct >= 33) return 'D';
              return 'E';
            };

            // Compute raw rounded T marks and grand totals per student for the selected exam(s)
            const computedRows = (cumData.students || []).map((st: any) => {
              const finalEr = st.examResults[st.examResults.length - 1];
              const subjectData: Record<number, { rawTotal: number | null; displayTotal: string; subMax: number; allEX: boolean; hasAB: boolean }> = {};
              let grandObtained = 0;
              let grandMax = 0;
              let failedCount = 0;
              let hasAnyNumeric = false;

              (cumData.subjects || []).forEach((sub: any) => {
                let sumNumeric = 0;
                let hasNumeric = false;
                let hasAB = false;
                let allEX = true;
                let subMax = 0;

                if (isSingleConsolidatedBreakdown) {
                  const subCell = (finalEr?.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                  const bks = subCell?.examBreakdown || [];
                  breakdownExams.forEach((ex, eIdx) => {
                    const eb = bks.find((k: any) => k.examId === ex.id) || bks[eIdx];
                    const cap = Number(eb?.configuredMaxMarks ?? eb?.maxMarks ?? shortExamHeader(ex, sub.subjectId).cap);
                    if (eb?.resultCode !== 'EX' && eb?.resultCode !== 'NA') {
                      allEX = false;
                      subMax += cap;
                    }
                    if (eb?.resultCode === 'NUMERIC' && eb?.marksObtained !== null && eb?.marksObtained !== undefined) {
                      hasNumeric = true;
                      hasAnyNumeric = true;
                      sumNumeric += Number(eb.marksObtained);
                    } else if (eb?.resultCode === 'AB') {
                      hasAB = true;
                    }
                  });
                } else {
                  st.examResults.forEach((er: any, bIdx: number) => {
                    const subCell = (er.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                    const cap = Number(subCell?.rawMaxMarks || getBlockHeader(cumData.blocks[bIdx], bIdx, sub.subjectId).cap);
                    const isEX = subCell?.result === 'EX' || subCell?.grade === 'EX';
                    if (!isEX) {
                      allEX = false;
                      subMax += cap;
                    }
                    if (subCell?.marksObtained !== null && subCell?.marksObtained !== undefined) {
                      hasNumeric = true;
                      hasAnyNumeric = true;
                      sumNumeric += Number(subCell.marksObtained);
                    } else if (subCell?.result === 'FAIL (AB)' || subCell?.grade === 'AB') {
                      hasAB = true;
                    }
                  });
                }

                const roundedTotal = hasNumeric ? Math.round(sumNumeric) : null;
                const displayTotal =
                  roundedTotal !== null
                    ? String(roundedTotal)
                    : allEX
                    ? 'EX'
                    : hasAB
                    ? 'AB'
                    : '—';

                subjectData[sub.subjectId] = {
                  rawTotal: roundedTotal,
                  displayTotal,
                  subMax,
                  allEX,
                  hasAB,
                };

                if (!allEX) {
                  grandMax += subMax;
                  if (roundedTotal !== null) {
                    grandObtained += roundedTotal;
                    if (subMax > 0 && (roundedTotal / subMax) * 100 + 0.0001 < 33) {
                      failedCount++;
                    }
                  } else if (hasAB) {
                    failedCount++;
                  }
                }
              });

              const pct = grandMax > 0 ? Number(((grandObtained / grandMax) * 100).toFixed(1)) : 0;
              const grade = isMultiBlock ? (hasAnyNumeric ? resolveLocalGrade(pct) : '—') : finalEr?.grade || resolveLocalGrade(pct);
              const finalResult = isMultiBlock
                ? !hasAnyNumeric
                  ? 'PENDING'
                  : failedCount === 0 && pct >= 33
                  ? 'PASS'
                  : 'NEEDS IMPROVEMENT'
                : finalEr?.finalResult || 'PENDING';

              return {
                studentId: st.studentId,
                subjectData,
                grandObtained: Math.round(grandObtained),
                grandMax: Math.round(grandMax),
                pct,
                grade,
                finalResult,
                rank: finalEr?.rank ?? 0,
              };
            });

            // Recompute ranks consistently across the displayed percentage when multi-exam custom mode is active
            if (isMultiBlock) {
              const sorted = [...computedRows].sort((a, b) => b.pct - a.pct);
              let curRank = 0;
              let lastPct = -1;
              sorted.forEach((r, idx) => {
                if (r.pct !== lastPct) {
                  curRank = idx + 1;
                  lastPct = r.pct;
                }
                r.rank = curRank;
              });
            }

            const computedByStudentId = new Map<number, any>(computedRows.map((r: any) => [r.studentId, r]));
            const grandTotalMax = computedRows.reduce((max: number, r: any) => (r.grandMax > max ? r.grandMax : max), 0) ||
              (cumData.subjects || []).reduce((sum: number, sub: any) => sum + Number(subjectHeaderMaxMap[sub.subjectId] || 0), 0);

            const formatMark = (v: number | null | undefined) => {
              if (v === null || v === undefined) return '—';
              return Number.isInteger(v) ? String(v) : Number(v).toFixed(1).replace(/\.0$/, '');
            };

            const gradeBadgeCls = (g: string) => {
              if (g === 'A1' || g === 'A2') return 'bg-[#16A34A] text-white';
              if (g === 'B1') return 'bg-[#38BDF8] text-white';
              if (g === 'B2') return 'bg-[#1D74E4] text-white';
              if (g === 'C1' || g === 'C2') return 'bg-[#D97706] text-white';
              if (g === 'E') return 'bg-[#DC2626] text-white';
              return 'bg-slate-600 text-white';
            };

            const orderedGrades = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E'];
            const gradeCountMap = new Map<string, number>();
            computedRows.forEach((r: any) => {
              if (r.grade) gradeCountMap.set(r.grade, (gradeCountMap.get(r.grade) || 0) + 1);
            });

            const rawSubjectAverages = (cumData.subjects || []).map((sub: any) => {
              const vals = computedRows
                .map((r: any) => r.subjectData[sub.subjectId]?.rawTotal)
                .filter((v: any): v is number => v !== null && v !== undefined);
              const avg = vals.length > 0 ? vals.reduce((a: number, b: number) => a + b, 0) / vals.length : 0;
              const maxM = Number(subjectHeaderMaxMap[sub.subjectId] || 0);
              const avgPct = maxM > 0 ? (avg / maxM) * 100 : 0;
              return {
                subjectId: sub.subjectId,
                subjectName: sub.subjectName,
                averageMarks: Math.round(avg),
                averagePercentage: avgPct,
                maxMarks: maxM,
              };
            });

            return (
              <div className="cum-print-sheet bg-white border border-slate-300 p-4 lg:p-5 rounded-xl space-y-4">
                {/* Institutional A4 Landscape Marksheet Header */}
                <div className="relative flex flex-col items-center text-center pb-2">
                  <div className="sm:absolute sm:left-6 sm:top-0 mb-2 sm:mb-0 flex flex-col items-center">
                    <SchoolCrest size={52} logoData={profile?.logoData} />
                    <span className="text-[11px] font-extrabold text-[#0B1F3A] leading-none mt-1">SGTB</span>
                    <span className="text-[9px] font-bold text-[#0B1F3A] tracking-tight leading-tight">PLATINUM SCHOOL</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1F3A] tracking-tight">
                    {profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
                  </h2>
                  <p className="text-xs text-slate-600 font-medium">
                    {profile?.address || 'Village Dabka, Barapura, Distt. Pilibhit, Uttar Pradesh – 262121'}
                    {profile?.affiliationNo ? `  (${profile.affiliationNo})` : '  (CBSE)'}
                  </p>
                  <div className="mt-2 px-6 py-1 rounded-full bg-[#0B1F3A] border-2 border-[#E0B145] text-white text-xs font-bold tracking-wide uppercase shadow-xs">
                    CUMULATIVE MARKSHEET ({cumData.blocks.map((b: any) => b.label).join(isMultiBlockWithPreboard ? ' · ' : ' + ').toUpperCase()})
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs font-bold text-[#0B1F3A] border-t border-slate-200 pt-2">
                  <span>Class : {clsName} {sectionId ? `- ${secName}` : '(All Sections)'}</span>
                  <span>Academic Session : {sessionName}</span>
                </div>

                <div className="cum-scroll-container">
                  <table className="cum-table w-full text-[11px] bg-white">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th rowSpan={2} className="cum-sticky-col-1 z-40 bg-[#0B1F3A] py-1.5 px-1.5 text-center border-r border-b border-black">Roll<br />No.</th>
                        <th rowSpan={2} className="cum-sticky-col-2 z-40 bg-[#0B1F3A] py-1.5 px-2 text-left border-r border-b border-black whitespace-nowrap">Student Name</th>
                        <th rowSpan={2} className="bg-[#0B1F3A] py-1.5 px-2 text-left border-r border-b border-black whitespace-nowrap">Father&apos;s Name</th>
                        {cumData.subjects.map((sub: any) => {
                          const blocksColSpan = cumData.blocks.reduce(
                            (sum: number, b: any) => sum + (isPreboardBlock(b) ? 3 : 1),
                            0
                          );
                          return (
                          <th
                            key={sub.subjectId}
                            colSpan={
                              isSingleConsolidatedBreakdown
                                ? breakdownExams.length + 1
                                : showTotalColumn
                                ? blocksColSpan + 1
                                : blocksColSpan
                            }
                            className="py-1 px-1.5 text-center border-r border-b border-black bg-[#0E274A]"
                          >
                            <div className="font-bold leading-tight whitespace-nowrap">{sub.subjectName}</div>
                            {!isMultiBlockWithPreboard && (
                              <div className="text-[10px] font-semibold text-slate-200">
                                ({subjectHeaderMaxMap[sub.subjectId] ?? sub.maxMarks})
                              </div>
                            )}
                          </th>
                          );
                        })}
                        {!isMultiBlockWithPreboard && (
                          <>
                            <th rowSpan={2} className="py-1.5 px-1.5 text-center border-r border-b border-black bg-[#0E274A]">
                              <div>Total</div>
                              <div className="text-[10px] font-normal">({grandTotalMax})</div>
                            </th>
                            <th rowSpan={2} className="py-1.5 px-1.5 text-center border-r border-b border-black bg-[#0E274A]">%</th>
                            <th rowSpan={2} className="py-1.5 px-1.5 text-center border-r border-b border-black bg-[#0E274A]">Grade</th>
                            <th rowSpan={2} className="py-1.5 px-1.5 text-center border-r border-b border-black bg-[#0E274A]">Result</th>
                            <th rowSpan={2} className="py-1.5 px-1.5 text-center border-b border-black bg-[#0E274A]">Rank</th>
                          </>
                        )}
                      </tr>
                      <tr>
                        {cumData.subjects.map((sub: any) =>
                          isSingleConsolidatedBreakdown ? (
                            <React.Fragment key={sub.subjectId}>
                              {breakdownExams.map((ex) => {
                                const h = shortExamHeader(ex, sub.subjectId);
                                return (
                                  <th
                                    key={`${sub.subjectId}-${ex.id}`}
                                    className="py-1 px-1 text-center border-r border-b border-black text-[9px] font-semibold bg-[#DCE6F5] text-[#0B1F3A] leading-tight whitespace-nowrap"
                                  >
                                    <div>{h.label}</div>
                                    <div className="font-normal">({h.cap})</div>
                                  </th>
                                );
                              })}
                              <th className="py-1 px-1.5 text-center border-r border-b border-black text-[10px] font-extrabold bg-[#CFE0F5] text-[#0B1F3A]">
                                T
                              </th>
                            </React.Fragment>
                          ) : (
                            <React.Fragment key={sub.subjectId}>
                              {cumData.blocks.map((b: any, bIdx: number) => {
                                const bh = getBlockHeader(b, bIdx, sub.subjectId);
                                if (isPreboardBlock(b)) {
                                  const { thCap, prCap } = getPreboardSplitCaps(b, bh.cap, sub.subjectId);
                                  const prefix = isMultiBlock ? `${bh.label} ` : '';
                                  return (
                                    <React.Fragment key={`${sub.subjectId}-${b.key}`}>
                                      <th className="py-1 px-1 text-center border-r border-b border-black text-[9px] font-semibold bg-[#DCE6F5] text-[#0B1F3A] leading-tight whitespace-nowrap">
                                        <div>{prefix}Th</div>
                                        <div className="font-normal">({thCap})</div>
                                      </th>
                                      <th className="py-1 px-1 text-center border-r border-b border-black text-[9px] font-semibold bg-[#E2F0E9] text-[#0B1F3A] leading-tight whitespace-nowrap">
                                        <div>{prefix}Pr</div>
                                        <div className="font-normal">({prCap})</div>
                                      </th>
                                      <th className="py-1 px-1 text-center border-r border-b border-black text-[9px] font-extrabold bg-[#CFE0F5] text-[#0B1F3A] leading-tight whitespace-nowrap">
                                        <div>{prefix}Tot</div>
                                        <div className="font-normal">({bh.cap})</div>
                                      </th>
                                    </React.Fragment>
                                  );
                                }
                                return (
                                  <th
                                    key={`${sub.subjectId}-${b.key}`}
                                    className="py-1 px-1.5 text-center border-r border-b border-black text-[9px] font-semibold bg-[#DCE6F5] text-[#0B1F3A] leading-tight whitespace-nowrap"
                                  >
                                    <div>{bh.label}</div>
                                    <div className="font-normal">({bh.cap})</div>
                                  </th>
                                );
                              })}
                              {showTotalColumn && (
                                <th className="py-1 px-1.5 text-center border-r border-b border-black text-[10px] font-extrabold bg-[#CFE0F5] text-[#0B1F3A]">
                                  T
                                </th>
                              )}
                            </React.Fragment>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {cumData.students.map((st: any, idx: number) => {
                        const finalEr = st.examResults[st.examResults.length - 1];
                        const comp = computedByStudentId.get(st.studentId);
                        const rowBg = idx % 2 === 1 ? 'bg-[#F1F5F9]' : 'bg-white';
                        return (
                          <tr key={st.studentId} className={rowBg}>
                            <td className={`cum-sticky-col-1 z-10 py-1 px-1.5 text-center font-mono tabular-nums border-r border-b border-black font-semibold text-slate-800 ${rowBg}`}>
                              {st.rollNo}
                            </td>
                            <td className={`cum-sticky-col-2 z-10 py-1 px-2 font-semibold border-r border-b border-black whitespace-nowrap text-slate-900 ${rowBg}`}>
                              {st.studentName}
                            </td>
                            <td className="py-1 px-2 border-r border-b border-black whitespace-nowrap text-slate-700">
                              {st.fatherName}
                            </td>
                            {cumData.subjects.map((sub: any) => {
                              const subComp = comp?.subjectData?.[sub.subjectId];
                              if (isSingleConsolidatedBreakdown) {
                                const subCell = (finalEr?.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                                const bks = subCell?.examBreakdown || [];
                                return (
                                  <React.Fragment key={sub.subjectId}>
                                    {breakdownExams.map((ex, eIdx) => {
                                      const eb = bks.find((k: any) => k.examId === ex.id) || bks[eIdx];
                                      const val =
                                        eb?.resultCode === 'NUMERIC'
                                          ? formatMark(eb?.marksObtained)
                                          : eb?.resultCode && eb.resultCode !== 'BLANK'
                                          ? eb.resultCode
                                          : '—';
                                      return (
                                        <td
                                          key={`${sub.subjectId}-${ex.id}`}
                                          className="py-1 px-1 text-center font-mono tabular-nums border-r border-b border-black text-slate-700"
                                        >
                                          {val}
                                        </td>
                                      );
                                    })}
                                    <td className="py-1 px-1.5 text-center font-mono tabular-nums font-bold border-r border-b border-black bg-[#FFF8DB] text-[#0B1F3A]">
                                      {subComp?.displayTotal ?? '—'}
                                    </td>
                                  </React.Fragment>
                                );
                              }
                              return (
                                <React.Fragment key={sub.subjectId}>
                                  {st.examResults.map((er: any, bIdx: number) => {
                                    const blk = cumData.blocks[bIdx];
                                    const subCell = (er.subjects || []).find((x: any) => x.subjectId === sub.subjectId);
                                    const isSingleOnly = !showTotalColumn;
                                    if (isPreboardBlock(blk)) {
                                      const eb0 = (subCell?.examBreakdown || [])[0];
                                      const code = String(eb0?.resultCode || '').toUpperCase();
                                      const nonNumCode =
                                        code === 'AB' || subCell?.result === 'FAIL (AB)' || subCell?.grade === 'AB'
                                          ? 'AB'
                                          : code === 'EX' || subCell?.result === 'EX' || subCell?.grade === 'EX'
                                          ? 'EX'
                                          : code === 'NA' || subCell?.grade === 'NA'
                                          ? 'NA'
                                          : null;
                                      const thVal = nonNumCode
                                        ? nonNumCode
                                        : subCell?.theoryMarks !== null && subCell?.theoryMarks !== undefined
                                        ? formatMark(subCell.theoryMarks)
                                        : '—';
                                      const prVal = nonNumCode
                                        ? nonNumCode
                                        : subCell?.practicalMarks !== null && subCell?.practicalMarks !== undefined
                                        ? formatMark(subCell.practicalMarks)
                                        : '—';
                                      const totVal =
                                        subCell?.marksObtained !== null && subCell?.marksObtained !== undefined
                                          ? String(Math.round(Number(subCell.marksObtained)))
                                          : nonNumCode || subCell?.grade || '—';
                                      return (
                                        <React.Fragment key={`${sub.subjectId}-${er.key}`}>
                                          <td className="py-1 px-1 text-center font-mono tabular-nums border-r border-b border-black text-slate-700">
                                            {thVal}
                                          </td>
                                          <td className="py-1 px-1 text-center font-mono tabular-nums border-r border-b border-black text-slate-700 bg-emerald-50/20">
                                            {prVal}
                                          </td>
                                          <td className="py-1 px-1 text-center font-mono tabular-nums font-bold border-r border-b border-black bg-[#FFF8DB] text-[#0B1F3A]">
                                            {totVal}
                                          </td>
                                        </React.Fragment>
                                      );
                                    }
                                    const cellVal =
                                      subCell?.marksObtained !== null && subCell?.marksObtained !== undefined
                                        ? isSingleOnly
                                          ? String(Math.round(Number(subCell.marksObtained)))
                                          : formatMark(subCell.marksObtained)
                                        : subCell?.grade || '—';
                                    return (
                                      <td
                                        key={`${sub.subjectId}-${er.key}`}
                                        className={`py-1 px-1.5 text-center font-mono tabular-nums border-r border-b border-black ${
                                          isSingleOnly ? 'font-bold bg-[#FFF8DB] text-[#0B1F3A]' : 'text-slate-700'
                                        }`}
                                      >
                                        {cellVal}
                                      </td>
                                    );
                                  })}
                                  {showTotalColumn && (
                                    <td className="py-1 px-1.5 text-center font-mono tabular-nums font-bold border-r border-b border-black bg-[#FFF8DB] text-[#0B1F3A]">
                                      {subComp?.displayTotal ?? '—'}
                                    </td>
                                  )}
                                </React.Fragment>
                              );
                            })}
                            {!isMultiBlockWithPreboard && (
                              <>
                                <td className="py-1 px-1.5 text-center font-mono tabular-nums font-bold border-r border-b border-black bg-slate-50 text-[#0B1F3A]">
                                  {Math.round(Number(comp?.grandObtained ?? 0)).toLocaleString('en-IN')}
                                  {comp?.grandMax !== undefined && comp.grandMax !== grandTotalMax && grandTotalMax > 0 && (
                                    <span className="ml-0.5 text-[9px] font-normal text-slate-500">/{comp.grandMax}</span>
                                  )}
                                </td>
                                <td className="py-1 px-1.5 text-center font-mono tabular-nums font-semibold border-r border-b border-black bg-slate-50 text-[#0B1F3A]">
                                  {Number(comp?.pct ?? 0).toFixed(1)}
                                </td>
                                <td className="py-1 px-1.5 text-center border-r border-b border-black bg-slate-50">
                                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${gradeBadgeCls(comp?.grade || '')}`}>
                                    {comp?.grade || '—'}
                                  </span>
                                </td>
                                <td className={`py-1 px-1.5 text-center font-semibold border-r border-b border-black bg-slate-50 ${comp?.finalResult === 'PASS' ? 'text-[#0B1F3A]' : 'text-red-700'}`}>
                                  {comp?.finalResult === 'PASS' ? 'Pass' : comp?.finalResult === 'PENDING' ? 'Pending' : 'Imp'}
                                </td>
                                <td className="py-1 px-1.5 text-center font-mono tabular-nums font-bold border-b border-black bg-slate-50 text-[#0B1F3A]">
                                  {comp?.rank ?? '—'}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {isMultiBlockWithPreboard ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 text-[11px] text-amber-900">
                    <strong>Note:</strong> UT-I + Half Yearly is consolidated, while Preboard I and Preboard II are displayed separately without combining their marks. Select a single exam (e.g. Preboard I, Preboard II, or Half-Yearly Consolidated) to view Total, Percentage, Grade, Result, Rank, and summary analytics.
                  </div>
                ) : (
                  <>
                {/* Last Page Summary — Grade-wise Distribution & Subject-wise Average (Optional in Print/Preview) */}
                <div className={`print-page-break ${cumIncludeGradeDist || cumIncludeSubjectAvg ? '' : 'no-print'}`} />
                <div className={`pt-1 grid grid-cols-1 lg:grid-cols-2 gap-4 ${cumIncludeGradeDist || cumIncludeSubjectAvg ? '' : 'no-print'}`}>
                  <div
                    className={`border border-slate-300 rounded-xl overflow-hidden bg-white shadow-xs transition-opacity ${
                      !cumIncludeGradeDist ? 'no-print opacity-55' : !cumIncludeSubjectAvg ? 'lg:col-span-2' : ''
                    }`}
                  >
                    <div className="bg-[#EEF4FC] px-3.5 py-2 border-b border-slate-300 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-[#0B4EA2]" />
                        <h4 className="text-xs font-bold text-[#0B1F3A]">
                          Grade-wise Distribution <span className="font-semibold text-slate-600">(Out of {totalStudentsCount} Students)</span>
                        </h4>
                      </div>
                      {!cumIncludeGradeDist && (
                        <span className="no-print text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                          Excluded from Print
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-300 rounded">
                        <thead className="bg-[#F1F5FA] text-[#0B1F3A]">
                          <tr>
                            <th className="py-1.5 px-2.5 text-center border border-slate-300 font-bold">Grade</th>
                            {orderedGrades.map((g) => (
                              <th key={g} className="py-1.5 px-2 text-center border border-slate-300 font-bold">{g}</th>
                            ))}
                            <th className="py-1.5 px-2.5 text-center border border-slate-300 font-bold">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="py-1.5 px-2.5 font-semibold border border-slate-300 whitespace-nowrap text-slate-800">No. of Students</td>
                            {orderedGrades.map((g) => (
                              <td key={g} className="py-1.5 px-2 text-center font-mono tabular-nums border border-slate-300 text-slate-800">
                                {gradeCountMap.get(g) || 0}
                              </td>
                            ))}
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums font-bold border border-slate-300 text-[#0B1F3A]">
                              {totalStudentsCount}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2.5 font-semibold border border-slate-300 whitespace-nowrap text-slate-800">Percentage (%)</td>
                            {orderedGrades.map((g) => {
                              const cnt = gradeCountMap.get(g) || 0;
                              const pct = totalStudentsCount > 0 ? ((cnt / totalStudentsCount) * 100).toFixed(1) : '0.0';
                              return (
                                <td key={g} className="py-1.5 px-2 text-center font-mono tabular-nums border border-slate-300 text-slate-700">
                                  {pct}
                                </td>
                              );
                            })}
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums font-bold border border-slate-300 text-[#0B1F3A]">
                              {totalStudentsCount > 0 ? '100.0' : '0.0'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div
                    className={`border border-slate-300 rounded-xl overflow-hidden bg-white shadow-xs transition-opacity ${
                      !cumIncludeSubjectAvg ? 'no-print opacity-55' : !cumIncludeGradeDist ? 'lg:col-span-2' : ''
                    }`}
                  >
                    <div className="bg-[#EEF4FC] px-3.5 py-2 border-b border-slate-300 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Award className="w-4 h-4 text-[#0B4EA2]" />
                        <h4 className="text-xs font-bold text-[#0B1F3A]">
                          Subject-wise Average <span className="font-semibold text-slate-600">({clsName}{sectionId ? ` - ${secName}` : ''})</span>
                        </h4>
                      </div>
                      {!cumIncludeSubjectAvg && (
                        <span className="no-print text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                          Excluded from Print
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-300 rounded">
                        <thead className="bg-[#F1F5FA] text-[#0B1F3A]">
                          <tr>
                            <th className="py-1.5 px-2.5 text-center border border-slate-300 font-bold">Subject</th>
                            {rawSubjectAverages.map((sa: any) => (
                              <th key={sa.subjectId} className="py-1.5 px-2 text-center border border-slate-300 font-bold whitespace-nowrap">
                                {sa.subjectName}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="py-1.5 px-2.5 font-semibold border border-slate-300 whitespace-nowrap text-slate-800">Average Marks</td>
                            {rawSubjectAverages.map((sa: any) => (
                              <td key={sa.subjectId} className="py-1.5 px-2 text-center font-mono tabular-nums border border-slate-300 text-slate-800">
                                {sa.averageMarks}
                              </td>
                            ))}
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2.5 font-semibold border border-slate-300 whitespace-nowrap text-slate-800">Average %</td>
                            {rawSubjectAverages.map((sa: any) => (
                              <td key={sa.subjectId} className="py-1.5 px-2 text-center font-mono tabular-nums font-semibold border border-slate-300 text-[#0B1F3A]">
                                {Number(sa.averagePercentage || 0).toFixed(1)}
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* 4. MERIT LIST & RESULT ANALYSIS */}
      {subTab === 'merit' && (() => {
        const selectedExamObj =
          meritExamMode === 'HALF_YEARLY_CONSOLIDATED'
            ? { name: 'Half-Yearly Consolidated', code: 'HY_CONS' }
            : meritExamMode === 'ANNUAL_CONSOLIDATED'
            ? { name: 'Annual Consolidated', code: 'ANN_CONS' }
            : (masters?.exams || []).find((ex: any) => ex.id === examId);
        const catTotals = meritData?.categoryTotals || { below33: 0, range33to60: 0, range60to75: 0, above75: 0, total: 0 };
        const catDenom = Math.max(1, Number(catTotals.total || 0));
        const pctShare = (n: number) => (catTotals.total > 0 ? ((n / catDenom) * 100).toFixed(1) : '0.0');
        const classPerf: any[] = meritData?.classPerformance || [];
        const slowGroups: any[] = meritData?.slowLearnersByClass || [];
        const top10Groups: any[] = meritData?.top10ByClass || [];
        const top10SectionGroups: any[] = (meritData?.top10ByClassSection || []).filter(
          (g: any) => !meritSectionFilter || g.sectionName === meritSectionFilter
        );
        const availableMeritSections: string[] = Array.from(
          new Set<string>((meritData?.top10ByClassSection || []).map((g: any) => String(g.sectionName || '')))
        ).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const teacherOverall: any[] = (meritData?.teacherPerformance || []).filter(
          (tp: any) => !teacherFilterId || tp.teacherId === teacherFilterId
        );
        const teacherClasswise: any[] = (meritData?.teacherClasswisePerformance || []).filter(
          (tc: any) => !teacherFilterId || tc.teacherId === teacherFilterId
        );
        const examComp = meritData?.examwiseComparison || { exams: [], schoolAverages: [], classRows: [] };

        const exportActiveAnalysis = () => {
          if (!meritData) return;
          if (analysisTab === 'categories') {
            exportRowsToExcel(
              classPerf.map((c: any) => ({
                Class: c.className,
                Total_Students: c.totalStudents,
                Assessed: c.appearedCount,
                Passed: c.passedCount,
                Failed: c.failedCount,
                Below_33: c.below33,
                Band_33_to_60: c.range33to60,
                Band_60_1_to_74_9: c.range60to75,
                Above_75: c.above75,
                Average_Pct: c.averagePercentage,
                Pass_Pct: c.passPercentage,
                Highest_Pct: c.highestPercentage,
                Lowest_Pct: c.lowestPercentage,
                Topper: c.topStudent,
              })),
              `SGTB_Classwise_Result_Analysis_${selectedExamObj?.code || 'Exam'}.xlsx`
            );
          } else if (analysisTab === 'slow') {
            const rows: any[] = [];
            for (const g of slowGroups) {
              for (const s of g.students) {
                rows.push({
                  Class: g.className,
                  Section: s.sectionName,
                  Roll_No: s.rollNo,
                  Student_Name: s.studentName,
                  Father_Name: s.fatherName,
                  Percentage: s.percentage,
                  Failed_Subjects_Count: s.failedSubjectsCount,
                  Weak_Subjects: (s.weakSubjects || []).join(', '),
                });
              }
            }
            exportRowsToExcel(rows, `SGTB_Slow_Learners_Classwise_${selectedExamObj?.code || 'Exam'}.xlsx`);
          } else if (analysisTab === 'teachers') {
            if (teacherViewMode === 'teacherwise') {
              exportRowsToExcel(
                teacherOverall.map((t: any) => ({
                  Emp_Code: t.employeeCode,
                  Teacher: t.teacherName,
                  Primary_Subject: t.primarySubject,
                  Classes_Count: t.classesTaughtCount,
                  Students: t.studentsTaught,
                  Papers: t.papersEvaluated,
                  Avg_Pct: t.subjectAveragePct,
                  Pass_Pct: t.passPercentage,
                  Highest_Pct: t.highestPct,
                  Lowest_Pct: t.lowestPct,
                  Pass_Count: t.passCount,
                  Fail_Count: t.failCount,
                })),
                `SGTB_Teacher_Performance_Summary_${selectedExamObj?.code || 'Exam'}.xlsx`
              );
            } else {
              exportRowsToExcel(
                teacherClasswise.map((t: any) => ({
                  Class: t.className,
                  Subject: t.subjectName,
                  Teacher: t.teacherName,
                  Emp_Code: t.employeeCode,
                  Students: t.studentsAssessed,
                  Average_Pct: t.averagePct,
                  Pass_Pct: t.passPercentage,
                  Highest_Pct: t.highestPct,
                  Lowest_Pct: t.lowestPct,
                  Pass_Count: t.passCount,
                  Fail_Count: t.failCount,
                })),
                `SGTB_Teacher_Performance_Classwise_${selectedExamObj?.code || 'Exam'}.xlsx`
              );
            }
          } else if (analysisTab === 'top10') {
            const rows: any[] = [];
            if (top10ViewMode === 'class_section') {
              for (const g of top10SectionGroups) {
                for (const s of g.students) {
                  rows.push({
                    Class: g.className,
                    Section: g.sectionName,
                    Section_Rank: s.sectionRank,
                    Roll_No: s.rollNo,
                    Student_Name: s.studentName,
                    Father_Name: s.fatherName,
                    Total_Obtained: s.totalObtained,
                    Total_Max: s.totalMax,
                    Percentage: Number(s.percentage || 0).toFixed(1),
                    Grade: s.grade,
                  });
                }
              }
              exportRowsToExcel(rows, `SGTB_Top10_Class_Section_${selectedExamObj?.code || 'Exam'}.xlsx`);
            } else {
              for (const g of top10Groups) {
                for (const s of g.students) {
                  rows.push({
                    Class: g.className,
                    Class_Rank: s.classRank,
                    Section: s.sectionName,
                    Roll_No: s.rollNo,
                    Student_Name: s.studentName,
                    Father_Name: s.fatherName,
                    Total_Obtained: s.totalObtained,
                    Total_Max: s.totalMax,
                    Percentage: Number(s.percentage || 0).toFixed(1),
                    Grade: s.grade,
                  });
                }
              }
              exportRowsToExcel(rows, `SGTB_Top10_Classwise_${selectedExamObj?.code || 'Exam'}.xlsx`);
            }
          } else if (analysisTab === 'exam_diff') {
            const rows = (examComp.classRows || []).map((cr: any) => {
              const obj: Record<string, any> = { Class: cr.className };
              for (const ex of examComp.exams || []) {
                const cell = cr.byExam?.[ex.id];
                obj[`${ex.code}_Avg%`] = cell?.avgPct ?? '';
                obj[`${ex.code}_Diff`] = cell?.diffFromPrev ?? '';
              }
              obj['Overall_Delta%'] = cr.overallDelta;
              return obj;
            });
            exportRowsToExcel(rows, 'SGTB_Examwise_Average_Difference.xlsx');
          }
        };

        const isLandscapeAnalysis = analysisTab === 'categories' || analysisTab === 'exam_diff';

        return (
        <div className="space-y-4">
          {/* Controls */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-3 text-xs items-end">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Examination</label>
                  <select
                    value={meritExamMode === 'SINGLE' ? `EXAM_${examId}` : meritExamMode}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'HALF_YEARLY_CONSOLIDATED' || val === 'ANNUAL_CONSOLIDATED') {
                        setMeritExamMode(val);
                      } else if (val.startsWith('EXAM_')) {
                        setMeritExamMode('SINGLE');
                        setExamId(Number(val.replace('EXAM_', '')));
                      }
                    }}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {(meritClassFilter
                      ? filterExamsForClass(activeExamsAll, activeClasses.find((c: any) => c.id === meritClassFilter))
                      : activeExamsAll
                    ).map((ex: any) => (
                      <option key={ex.id} value={`EXAM_${ex.id}`}>
                        {ex.name}
                        {!meritClassFilter && ex.applicableClasses && ex.applicableClasses !== 'ALL'
                          ? ` (${getExamScopeLabel(ex.applicableClasses)})`
                          : ''}
                      </option>
                    ))}
                    <option value="HALF_YEARLY_CONSOLIDATED">Half-Yearly Consolidated</option>
                    <option value="ANNUAL_CONSOLIDATED">
                      {meritClassFilter && isBoardClass10Or12(activeClasses.find((c: any) => c.id === meritClassFilter))
                        ? 'Final Consolidated (with Preboards)'
                        : 'Annual Consolidated'}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Class Filter</label>
                  <select
                    value={meritClassFilter}
                    onChange={(e) => {
                      const nextCid = Number(e.target.value);
                      setMeritClassFilter(nextCid);
                      if (nextCid && meritExamMode === 'SINGLE') {
                        const targetCls = activeClasses.find((c: any) => c.id === nextCid);
                        const eq = pickEquivalentExamId(examId, activeExamsAll, targetCls);
                        if (eq && eq !== examId) setExamId(eq);
                      }
                    }}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={0}>All Classes</option>
                    {(masters?.classes || []).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                {analysisTab === 'slow' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Slow Learner Cutoff (%)</label>
                    <input
                      type="number"
                      min={10}
                      max={70}
                      value={weakThreshold}
                      onChange={(e) => setWeakThreshold(Number(e.target.value))}
                      className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                {analysisTab === 'teachers' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Teacher Filter</label>
                    <select
                      value={teacherFilterId}
                      onChange={(e) => setTeacherFilterId(Number(e.target.value))}
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={0}>All Teachers</option>
                      {(masters?.teachers || []).map((t: any) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportActiveAnalysis}
                  className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openPrintPreview({
                      title: `Result Analysis — ${selectedExamObj?.name || 'Exam'}`,
                      landscape: isLandscapeAnalysis,
                      suggestedFileName: 'SGTB_Result_Analysis.pdf',
                    })
                  }
                  className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
                >
                  <Eye className="w-3.5 h-3.5" /> Print Preview
                </button>
                <button
                  type="button"
                  onClick={() => exportPrintPdf({ landscape: isLandscapeAnalysis, suggestedFileName: 'SGTB_Result_Analysis.pdf' })}
                  className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
              </div>
            </div>

            {/* Inner Analysis Tabs */}
            <div className="flex flex-wrap gap-1.5 border-t border-slate-200 pt-3">
              {[
                { id: 'categories', label: 'Categories & Classwise % Avg' },
                { id: 'slow', label: `Slow Learners Classwise (${meritData?.weakStudents?.length ?? 0})` },
                { id: 'teachers', label: 'Teachers Performance (Teacherwise / Classwise)' },
                { id: 'top10', label: 'Top 10 (Class & Section)' },
                { id: 'exam_diff', label: 'Exam-wise Avg Difference' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAnalysisTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    analysisTab === tab.id
                      ? 'bg-[#1D74E4] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {meritData && (
            <div className="space-y-4">
              {/* Printable institutional header for analysis */}
              <div className="hidden print:flex items-center justify-between border-b-2 border-[#0B1F3A] pb-2 mb-2">
                <div className="flex items-center gap-2.5">
                  <SchoolCrest size={42} logoData={profile?.logoData} />
                  <div>
                    <h2 className="text-sm font-extrabold text-[#0B1F3A]">{profile?.schoolName}</h2>
                    <p className="text-[10px] text-slate-600">
                      Result Analysis · {selectedExamObj?.name || 'Exam'} · Session {sessionName}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-[#0B1F3A] uppercase">
                  {analysisTab === 'categories'
                    ? 'Classwise Categories & Average'
                    : analysisTab === 'slow'
                    ? 'Slow Learners (Classwise)'
                    : analysisTab === 'teachers'
                    ? `Teachers Performance (${teacherViewMode})`
                    : analysisTab === 'top10'
                    ? 'Top 10 Merit List (Classwise)'
                    : 'Exam-wise Average Difference'}
                </span>
              </div>

              {/* TAB 1: CATEGORIES & CLASSWISE % AVG */}
              {analysisTab === 'categories' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-red-900">Below 33%</p>
                        <p className="text-2xl font-extrabold text-red-700 font-mono tabular-nums">{catTotals.below33}</p>
                        <p className="text-[11px] text-red-600 font-semibold">Slow Learners</p>
                      </div>
                      <span className="text-xs font-mono font-bold bg-white px-2 py-1 rounded border border-red-200 text-red-700">
                        {pctShare(catTotals.below33)}%
                      </span>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-amber-900">33.0% – 60.0%</p>
                        <p className="text-2xl font-extrabold text-amber-700 font-mono tabular-nums">{catTotals.range33to60}</p>
                        <p className="text-[11px] text-amber-700 font-semibold">Average Band</p>
                      </div>
                      <span className="text-xs font-mono font-bold bg-white px-2 py-1 rounded border border-amber-200 text-amber-800">
                        {pctShare(catTotals.range33to60)}%
                      </span>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-blue-900">60.1% – 74.9%</p>
                        <p className="text-2xl font-extrabold text-blue-700 font-mono tabular-nums">{catTotals.range60to75}</p>
                        <p className="text-[11px] text-blue-700 font-semibold">First Division</p>
                      </div>
                      <span className="text-xs font-mono font-bold bg-white px-2 py-1 rounded border border-blue-200 text-blue-800">
                        {pctShare(catTotals.range60to75)}%
                      </span>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-emerald-900">75.0% &amp; Above</p>
                        <p className="text-2xl font-extrabold text-emerald-700 font-mono tabular-nums">{catTotals.above75}</p>
                        <p className="text-[11px] text-emerald-700 font-semibold">Distinction</p>
                      </div>
                      <span className="text-xs font-mono font-bold bg-white px-2 py-1 rounded border border-emerald-200 text-emerald-800">
                        {pctShare(catTotals.above75)}%
                      </span>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <BarChart3 className="w-4 h-4 text-[#1D74E4]" />
                        <span>Classwise Student Category Graph ({selectedExamObj?.name})</span>
                      </h3>
                      <span className="text-xs text-slate-500">Total Assessed: {catTotals.total}</span>
                    </div>
                    <StackedCategoryBarChart
                      height={230}
                      data={(meritData.categoriesByClass || []).map((c: any) => ({
                        label: c.className,
                        below33: Number(c.below33 || 0),
                        range33to60: Number(c.range33to60 || 0),
                        range60to75: Number(c.range60to75 || 0),
                        above75: Number(c.above75 || 0),
                        total: Number(c.total || 0),
                        averagePct: Number(c.averagePercentage || 0),
                      }))}
                    />
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#0B1F3A]">Classwise % Average, Pass % &amp; Category Breakdown</h3>
                      <span className="text-xs text-slate-500">{classPerf.length} classes</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#0B1F3A] text-white">
                          <tr>
                            <th className="py-2.5 px-3 text-left">Class</th>
                            <th className="py-2.5 px-2 text-center">Students</th>
                            <th className="py-2.5 px-2 text-center">Assessed</th>
                            <th className="py-2.5 px-2 text-center">Pass</th>
                            <th className="py-2.5 px-2 text-center">Fail</th>
                            <th className="py-2.5 px-2 text-center bg-red-800/80">&lt; 33%</th>
                            <th className="py-2.5 px-2 text-center bg-amber-700/80">33.0–60.0%</th>
                            <th className="py-2.5 px-2 text-center bg-blue-800/80">60.1–74.9%</th>
                            <th className="py-2.5 px-2 text-center bg-emerald-800/80">75.0%+</th>
                            <th className="py-2.5 px-2 text-center bg-[#163661]">Total</th>
                            <th className="py-2.5 px-2.5 text-right">Avg %</th>
                            <th className="py-2.5 px-2.5 text-right">Pass %</th>
                            <th className="py-2.5 px-2.5 text-right">High %</th>
                            <th className="py-2.5 px-2.5 text-right">Low %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {classPerf.map((c: any, idx: number) => {
                            const rowSum = Number(c.below33 || 0) + Number(c.range33to60 || 0) + Number(c.range60to75 || 0) + Number(c.above75 || 0);
                            return (
                              <tr key={c.classId} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                <td className="py-2 px-3 font-bold text-[#0B1F3A]">{c.className}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{c.totalStudents}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">
                                  {c.appearedCount}
                                  {c.pendingCount > 0 && <span className="ml-1 text-[10px] text-amber-700">({c.pendingCount} P)</span>}
                                </td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-700 font-semibold">{c.passedCount}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-700 font-semibold">{c.failedCount}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-700 font-bold">{c.below33}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-amber-800 font-semibold">{c.range33to60}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-blue-700 font-semibold">{c.range60to75}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-700 font-bold">{c.above75}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums font-bold text-[#0B1F3A] bg-slate-50">{rowSum}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-extrabold text-[#0B1F3A]">{Number(c.averagePercentage || 0).toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">{Number(c.passPercentage || 0).toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">{Number(c.highestPercentage || 0).toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">{Number(c.lowestPercentage || 0).toFixed(1)}%</td>
                              </tr>
                            );
                          })}
                          {classPerf.length > 0 && (() => {
                            const totStu = classPerf.reduce((s: number, c: any) => s + Number(c.totalStudents || 0), 0);
                            const totApp = classPerf.reduce((s: number, c: any) => s + Number(c.appearedCount || 0), 0);
                            const totPass = classPerf.reduce((s: number, c: any) => s + Number(c.passedCount || 0), 0);
                            const totFail = classPerf.reduce((s: number, c: any) => s + Number(c.failedCount || 0), 0);
                            const totSum = Number(catTotals.below33 || 0) + Number(catTotals.range33to60 || 0) + Number(catTotals.range60to75 || 0) + Number(catTotals.above75 || 0);
                            const weightedAvg = totApp > 0 ? classPerf.reduce((s: number, c: any) => s + Number(c.averagePercentage || 0) * Number(c.appearedCount || 0), 0) / totApp : 0;
                            const passPctAll = totStu > 0 ? (totPass / totStu) * 100 : 0;
                            const highAll = Math.max(...classPerf.map((c: any) => Number(c.highestPercentage || 0)));
                            const lowAll = Math.min(...classPerf.map((c: any) => Number(c.lowestPercentage || 0)));
                            return (
                              <tr className="bg-[#FFF8DB] font-bold border-t-2 border-slate-300">
                                <td className="py-2 px-3 text-[#0B1F3A]">School Total</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{totStu}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{totApp}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-800">{totPass}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-800">{totFail}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-800">{catTotals.below33}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-amber-900">{catTotals.range33to60}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-blue-900">{catTotals.range60to75}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-900">{catTotals.above75}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-[#0B1F3A]">{totSum}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#0B1F3A]">{weightedAvg.toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-emerald-800">{passPctAll.toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-800">{highAll.toFixed(1)}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-800">{lowAll.toFixed(1)}%</td>
                              </tr>
                            );
                          })()}
                          {classPerf.length === 0 && (
                            <tr>
                              <td colSpan={14} className="py-8 text-center text-slate-500">No marks records available for the selected exam.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SLOW LEARNERS CLASSWISE */}
              {analysisTab === 'slow' && (
                <div className="space-y-4">
                  {slowGroups.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      No slow learners found below {weakThreshold}% (or with failed subjects) for {selectedExamObj?.name}.
                    </div>
                  ) : (
                    slowGroups.map((grp: any) => (
                      <div key={grp.classId} className="bg-white border border-slate-200 rounded-xl overflow-hidden break-inside-avoid">
                        <div className="px-4 py-2.5 border-b border-red-200 bg-red-50 flex items-center justify-between">
                          <h4 className="text-sm font-bold text-red-900 flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 text-red-600" />
                            <span>Class {grp.className} — Slow Learners</span>
                          </h4>
                          <span className="text-xs font-bold text-red-800">{grp.count} student(s)</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <tr>
                                <th className="py-2 px-3 text-center">Roll</th>
                                <th className="py-2 px-3 text-left">Student Name</th>
                                <th className="py-2 px-3 text-left">Father&apos;s Name</th>
                                <th className="py-2 px-2 text-center">Sec</th>
                                <th className="py-2 px-3 text-right">Total %</th>
                                <th className="py-2 px-2 text-center">Fails</th>
                                <th className="py-2 px-3 text-left">Weak / Failed Subjects</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {grp.students.map((w: any) => (
                                <tr key={w.studentId} className="hover:bg-slate-50">
                                  <td className="py-2 px-3 text-center font-mono tabular-nums font-semibold">{w.rollNo}</td>
                                  <td className="py-2 px-3 font-semibold text-slate-900">{w.studentName}</td>
                                  <td className="py-2 px-3 text-slate-600">{w.fatherName}</td>
                                  <td className="py-2 px-2 text-center">{w.sectionName}</td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-red-700">{Number(w.percentage || 0).toFixed(1)}%</td>
                                  <td className="py-2 px-2 text-center font-mono tabular-nums">{w.failedSubjectsCount}</td>
                                  <td className="py-2 px-3 text-red-800 font-medium">
                                    {(w.weakSubjects || []).length > 0 ? w.weakSubjects.join(', ') : 'Overall Low Score'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 3: TEACHERS PERFORMANCE (TEACHERWISE & CLASSWISE) */}
              {analysisTab === 'teachers' && (
                <div className="space-y-4">
                  <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTeacherViewMode('classwise')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          teacherViewMode === 'classwise' ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        Classwise × Subject × Teacher
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeacherViewMode('teacherwise')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          teacherViewMode === 'teacherwise' ? 'bg-[#0B1F3A] text-white' : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        Teacherwise Overall Summary
                      </button>
                    </div>
                    <span className="text-xs text-slate-600">
                      Showing {teacherViewMode === 'classwise' ? teacherClasswise.length : teacherOverall.length} rows
                    </span>
                  </div>

                  {teacherViewMode === 'classwise' ? (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">
                          Subject Teachers Performance — Classwise ({selectedExamObj?.name})
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-[#0B1F3A] text-white">
                            <tr>
                              <th className="py-2.5 px-3 text-left">Class</th>
                              <th className="py-2.5 px-3 text-left">Subject</th>
                              <th className="py-2.5 px-3 text-left">Teacher</th>
                              <th className="py-2.5 px-2 text-center">Students</th>
                              <th className="py-2.5 px-2.5 text-right">Avg %</th>
                              <th className="py-2.5 px-2.5 text-right">Pass %</th>
                              <th className="py-2.5 px-2 text-center">Pass</th>
                              <th className="py-2.5 px-2 text-center">Fail</th>
                              <th className="py-2.5 px-2.5 text-right">High %</th>
                              <th className="py-2.5 px-2.5 text-right">Low %</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {teacherClasswise.map((tc: any, idx: number) => (
                              <tr key={`${tc.teacherId}-${tc.classId}-${tc.subjectId}`} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                <td className="py-2 px-3 font-bold text-[#0B1F3A]">{tc.className}</td>
                                <td className="py-2 px-3 font-semibold text-slate-800">{tc.subjectName}</td>
                                <td className="py-2 px-3 text-slate-700">
                                  <span className="font-semibold text-slate-900">{tc.teacherName}</span>
                                  {tc.employeeCode ? <span className="text-[10px] text-slate-400 ml-1">({tc.employeeCode})</span> : null}
                                </td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{tc.studentsAssessed}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                                  {tc.averagePct ?? 0}%
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                                  {tc.passPercentage}%
                                </td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-700">{tc.passCount}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-700">{tc.failCount}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">{tc.highestPct ?? 0}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">{tc.lowestPct ?? 0}%</td>
                              </tr>
                            ))}
                            {teacherClasswise.length === 0 && (
                              <tr>
                                <td colSpan={10} className="py-8 text-center text-slate-500">
                                  No teacher-subject-class marks data found. Assign teachers in Masters → Class-Subject Allocation.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">
                          Subject Teachers Performance — Teacherwise Overall ({selectedExamObj?.name})
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-[#0B1F3A] text-white">
                            <tr>
                              <th className="py-2.5 px-3 text-left">Teacher</th>
                              <th className="py-2.5 px-3 text-left">Primary Subject</th>
                              <th className="py-2.5 px-2 text-center">Classes</th>
                              <th className="py-2.5 px-2 text-center">Students</th>
                              <th className="py-2.5 px-2 text-center">Papers</th>
                              <th className="py-2.5 px-2.5 text-right">Avg %</th>
                              <th className="py-2.5 px-2.5 text-right">Pass %</th>
                              <th className="py-2.5 px-2 text-center">Pass</th>
                              <th className="py-2.5 px-2 text-center">Fail</th>
                              <th className="py-2.5 px-2.5 text-right">High %</th>
                              <th className="py-2.5 px-2.5 text-right">Low %</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {teacherOverall.map((tp: any, idx: number) => (
                              <tr key={tp.teacherId} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                <td className="py-2 px-3">
                                  <span className="font-bold text-[#0B1F3A]">{tp.teacherName}</span>
                                  {tp.employeeCode ? <span className="text-[10px] text-slate-400 ml-1">({tp.employeeCode})</span> : null}
                                </td>
                                <td className="py-2 px-3 text-slate-700">{tp.primarySubject || '—'}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{tp.classesTaughtCount}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{tp.studentsTaught}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums">{tp.papersEvaluated}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                                  {tp.subjectAveragePct ?? 0}%
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                                  {tp.passPercentage}%
                                </td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-700">{tp.passCount}</td>
                                <td className="py-2 px-2 text-center font-mono tabular-nums text-red-700">{tp.failCount}</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">{tp.highestPct ?? 0}%</td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600">{tp.lowestPct ?? 0}%</td>
                              </tr>
                            ))}
                            {teacherOverall.length === 0 && (
                              <tr>
                                <td colSpan={11} className="py-8 text-center text-slate-500">
                                  No teacher evaluation records available for the selected exam.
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

              {/* TAB 4: TOP 10 CLASS & SECTION WISE & OVERALL MERIT */}
              {analysisTab === 'top10' && (
                <div className="space-y-4">
                  {/* View Toggle: Class & Section Wise vs Combined Class Wise */}
                  <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTop10ViewMode('class_section')}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          top10ViewMode === 'class_section'
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Class &amp; Section Wise ({top10SectionGroups.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTop10ViewMode('class')}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          top10ViewMode === 'class'
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Class Wise Combined ({top10Groups.length})
                      </button>
                    </div>
                    {top10ViewMode === 'class_section' && availableMeritSections.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-600">Section:</span>
                        <select
                          value={meritSectionFilter}
                          onChange={(e) => setMeritSectionFilter(e.target.value)}
                          className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">All Sections</option>
                          {availableMeritSections.map((secName) => (
                            <option key={secName} value={secName}>Section {secName}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Class & Section Wise Top 10 */}
                  {top10ViewMode === 'class_section' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {top10SectionGroups.map((grp: any) => (
                        <div key={`${grp.classId}-${grp.sectionName}`} className="bg-white border border-slate-200 rounded-xl overflow-hidden break-inside-avoid">
                          <div className="px-4 py-2.5 border-b border-slate-200 bg-[#FFF8DB] flex items-center justify-between gap-2">
                            <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                              <Award className="w-4 h-4 text-[#C89B3C]" />
                              <span>Top 10 — {grp.className} (Sec {grp.sectionName})</span>
                            </h4>
                            <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                              {grp.students.length} of {grp.totalInSection} ranked
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-1.5 px-2 text-center">Rank</th>
                                  <th className="py-1.5 px-2 text-center">Roll</th>
                                  <th className="py-1.5 px-2 text-left">Student</th>
                                  <th className="py-1.5 px-2 text-left">Father</th>
                                  <th className="py-1.5 px-2 text-right">%</th>
                                  <th className="py-1.5 px-2 text-center">Grd</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {grp.students.map((t: any) => (
                                  <tr key={t.studentId} className="hover:bg-slate-50">
                                    <td className="py-1.5 px-2 text-center font-mono font-bold text-[#A67C24]">#{t.sectionRank}</td>
                                    <td className="py-1.5 px-2 text-center font-mono tabular-nums">{t.rollNo}</td>
                                    <td className="py-1.5 px-2 font-semibold text-slate-900">{t.studentName}</td>
                                    <td className="py-1.5 px-2 text-slate-600 truncate max-w-[120px]">{t.fatherName}</td>
                                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">{Number(t.percentage || 0).toFixed(1)}%</td>
                                    <td className="py-1.5 px-2 text-center font-bold text-emerald-700">{t.grade}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                      {top10SectionGroups.length === 0 && (
                        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                          No marks records available for the selected class/section.
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Classwise Combined Top 10 */
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {top10Groups.map((grp: any) => (
                        <div key={grp.classId} className="bg-white border border-slate-200 rounded-xl overflow-hidden break-inside-avoid">
                          <div className="px-4 py-2.5 border-b border-slate-200 bg-[#FFF8DB] flex items-center justify-between">
                            <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                              <Award className="w-4 h-4 text-[#C89B3C]" />
                              <span>Top 10 — Class {grp.className}</span>
                            </h4>
                            <span className="text-[11px] font-semibold text-slate-700">{grp.students.length} ranked</span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-1.5 px-2 text-center">Rank</th>
                                  <th className="py-1.5 px-2 text-center">Roll</th>
                                  <th className="py-1.5 px-2 text-left">Student</th>
                                  <th className="py-1.5 px-2 text-left">Father</th>
                                  <th className="py-1.5 px-2 text-right">%</th>
                                  <th className="py-1.5 px-2 text-center">Grd</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {grp.students.map((t: any) => (
                                  <tr key={t.studentId} className="hover:bg-slate-50">
                                    <td className="py-1.5 px-2 text-center font-mono font-bold text-[#A67C24]">#{t.classRank}</td>
                                    <td className="py-1.5 px-2 text-center font-mono tabular-nums">{t.rollNo}</td>
                                    <td className="py-1.5 px-2 font-semibold text-slate-900">
                                      {t.studentName}
                                      <span className="text-[10px] text-slate-400 ml-1">({t.sectionName})</span>
                                    </td>
                                    <td className="py-1.5 px-2 text-slate-600 truncate max-w-[120px]">{t.fatherName}</td>
                                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">{Number(t.percentage || 0).toFixed(1)}%</td>
                                    <td className="py-1.5 px-2 text-center font-bold text-emerald-700">{t.grade}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Overall School Top 10 & Subject Toppers */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                      <div className="flex items-center gap-2 mb-3">
                        <Award className="w-4 h-4 text-[#C89B3C]" />
                        <h3 className="text-sm font-bold text-[#0B1F3A]">Overall Merit List (Top 10 with Tie Handling)</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                              <th className="py-2 px-2 text-left">Rank</th>
                              <th className="py-2 px-2 text-left">Student</th>
                              <th className="py-2 px-2 text-left">Father</th>
                              <th className="py-2 px-2 text-left">Class</th>
                              <th className="py-2 px-2 text-right">%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(meritData.top10 || []).map((t: any) => (
                              <tr key={t.studentId}>
                                <td className="py-2 px-2 font-mono font-bold text-[#A67C24]">#{t.overallRank}</td>
                                <td className="py-2 px-2 font-semibold">{t.studentName}</td>
                                <td className="py-2 px-2 text-slate-600">{t.fatherName}</td>
                                <td className="py-2 px-2">{t.className}-{t.sectionName}</td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">{Number(t.percentage || 0).toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                      <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Subject-wise Toppers Across Classes</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs max-h-80 overflow-y-auto">
                        {(meritData.subjectToppers || []).slice(0, 20).map((st: any, idx: number) => (
                          <div key={idx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                            <p className="text-[11px] text-[#A67C24] font-semibold">{st.className} · {st.subjectName}</p>
                            <p className="font-bold text-slate-900 mt-0.5">{st.studentName}</p>
                            <p className="text-slate-600 font-mono">
                              {meritExamMode === 'SINGLE'
                                ? st.marksObtained
                                : Math.round(Number(st.weightedMarks ?? st.marksObtained ?? 0))}
                              /{st.maxMarks} ({Number(st.percentage || 0).toFixed(1)}%)
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: EXAM-WISE AVERAGE DIFFERENCE */}
              {analysisTab === 'exam_diff' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(examComp.schoolAverages || []).map((ex: any) => (
                      <div key={ex.examId} className="bg-white border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-bold text-slate-600 truncate">{ex.examName}</p>
                        <p className="text-2xl font-extrabold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                          {ex.averagePct !== null && ex.averagePct !== undefined ? `${Number(ex.averagePct).toFixed(1)}%` : '—'}
                        </p>
                        <div className="flex items-center justify-between mt-1 text-[11px]">
                          <span className="text-slate-500">{ex.studentsCount} stu</span>
                          {ex.diffFromPrev !== null && ex.diffFromPrev !== undefined ? (
                            <span
                              className={`font-mono font-bold ${
                                ex.diffFromPrev > 0
                                  ? 'text-emerald-700'
                                  : ex.diffFromPrev < 0
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {ex.diffFromPrev > 0 ? `+${Number(ex.diffFromPrev).toFixed(1)}%` : `${Number(ex.diffFromPrev).toFixed(1)}%`} vs prev
                            </span>
                          ) : (
                            <span className="text-slate-400">Baseline</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-[#0B1F3A] mb-2">School Average % Across Examinations</h3>
                    <VerticalBarChart
                      height={190}
                      primaryColor="#1D74E4"
                      valueSuffix="%"
                      data={(examComp.schoolAverages || [])
                        .filter((e: any) => e.averagePct !== null && e.averagePct !== undefined)
                        .map((e: any) => ({
                          label: e.examCode || e.examName,
                          value: Number(e.averagePct || 0),
                        }))}
                      emptyText="No marks entered across exams yet"
                    />
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                      <h3 className="text-sm font-bold text-[#0B1F3A]">Classwise Exam-to-Exam Average % &amp; Difference</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#0B1F3A] text-white">
                          <tr>
                            <th className="py-2.5 px-3 text-left">Class</th>
                            {(examComp.exams || []).map((ex: any) => (
                              <React.Fragment key={ex.id}>
                                <th className="py-2.5 px-2.5 text-right">{ex.code || ex.name} Avg %</th>
                                <th className="py-2.5 px-2 text-right bg-[#163661]">Diff</th>
                              </React.Fragment>
                            ))}
                            <th className="py-2.5 px-3 text-right bg-[#A67C24]">Overall Δ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(examComp.classRows || []).map((cr: any, idx: number) => (
                            <tr key={cr.classId} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                              <td className="py-2 px-3 font-bold text-[#0B1F3A]">{cr.className}</td>
                              {(examComp.exams || []).map((ex: any) => {
                                const cell = cr.byExam?.[ex.id];
                                const d = cell?.diffFromPrev;
                                return (
                                  <React.Fragment key={ex.id}>
                                    <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                                      {cell?.notApplicable ? (
                                        <span className="text-[10px] font-sans font-normal text-slate-400">N/A</span>
                                      ) : cell?.avgPct !== null && cell?.avgPct !== undefined ? (
                                        `${Number(cell.avgPct).toFixed(1)}%`
                                      ) : (
                                        '—'
                                      )}
                                    </td>
                                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold bg-slate-50/70">
                                      {cell?.notApplicable ? (
                                        <span className="text-slate-300">—</span>
                                      ) : d === null || d === undefined ? (
                                        <span className="text-slate-400">—</span>
                                      ) : d > 0 ? (
                                        <span className="text-emerald-700">+{Number(d).toFixed(1)}%</span>
                                      ) : d < 0 ? (
                                        <span className="text-red-700">{Number(d).toFixed(1)}%</span>
                                      ) : (
                                        <span className="text-slate-500">0.0%</span>
                                      )}
                                    </td>
                                  </React.Fragment>
                                );
                              })}
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-extrabold">
                                {cr.overallDelta > 0 ? (
                                  <span className="text-emerald-700">+{Number(cr.overallDelta).toFixed(1)}%</span>
                                ) : cr.overallDelta < 0 ? (
                                  <span className="text-red-700">{Number(cr.overallDelta).toFixed(1)}%</span>
                                ) : (
                                  <span className="text-slate-600">0.0%</span>
                                )}
                              </td>
                            </tr>
                          ))}
                          {(!examComp.classRows || examComp.classRows.length === 0) && (
                            <tr>
                              <td colSpan={2 + (examComp.exams || []).length * 2} className="py-8 text-center text-slate-500">
                                No marks entries found to compare across exams.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        );
      })()}

      {/* 4B. CLASSWISE BLANK MARKS SLIP (FULL A4 PORTRAIT FIT) */}
      {subTab === 'blank_slip' && (() => {
        const slipStudents: any[] = slipData?.students || [];
        const slipClsLabel = slipData?.classInfo?.name || clsName;
        const slipSecLabel =
          slipSectionId === 0
            ? 'ALL'
            : slipData?.sectionInfo?.name || sections.find((s: any) => s.id === slipSectionId)?.name || secName || 'A';
        const slipExamLabel = slipData?.examInfo?.name || classExams.find((e: any) => e.id === examId)?.name || classExams[0]?.name || 'UT-I';
        const selectedSlipSubject = slipSubjectId
          ? (slipData?.subjects || []).find((s: any) => s.subjectId === slipSubjectId) ||
            allocatedSubjects.find((a: any) => a.subjectId === slipSubjectId)
          : null;

        const classCode = slipClsLabel.replace(/^class\s*/i, '').trim();
        const secCode = slipSecLabel.replace(/^sec(tion)?\s*/i, '').trim();
        const classSecCode = secCode ? `${classCode}-${secCode}` : classCode;

        // 30 rows per column × 2 columns = 60 students per A4 Portrait full page
        const rowsPerCol = 30;
        const pageCapacity = rowsPerCol * 2;
        const slipPages: any[][] = [];
        for (let offset = 0; offset < slipStudents.length; offset += pageCapacity) {
          slipPages.push(slipStudents.slice(offset, offset + pageCapacity));
        }
        if (slipPages.length === 0) {
          slipPages.push([]);
        }

        const handleExportBlankSlipExcel = () => {
          const rows = slipStudents.map((s: any) => ({
            Roll_No: s.rollNo,
            Section: s.sectionName || slipSecLabel,
            Student_Name: (s.studentName || '').toUpperCase(),
            Marks_Obtained: '',
          }));
          exportRowsToExcel(
            rows,
            `Blank_Marks_Slip_${classSecCode}_${slipExamLabel}.xlsx`
          );
        };

        return (
          <div className="space-y-4">
            <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Class</label>
                  <select
                    value={classId}
                    onChange={(e) => {
                      const cid = Number(e.target.value);
                      setClassId(cid);
                      const classSecs = (masters?.sections || []).filter((s: any) => s.classId === cid);
                      setSlipSectionId(classSecs[0]?.id || 0);
                      setSlipSubjectId(0);
                    }}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {(masters?.classes || []).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Section</label>
                  <select
                    value={slipSectionId}
                    onChange={(e) => setSlipSectionId(Number(e.target.value))}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={0}>All Sections</option>
                    {sections.map((s: any) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Exam</label>
                  <select
                    value={examId}
                    onChange={(e) => setExamId(Number(e.target.value))}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {classExams.map((ex: any) => (
                      <option key={ex.id} value={ex.id}>{ex.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Subject</label>
                  <select
                    value={slipSubjectId}
                    onChange={(e) => setSlipSubjectId(Number(e.target.value))}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={0}>Blank (Write by Hand)</option>
                    {allocatedSubjects.map((a: any) => (
                      <option key={a.subjectId} value={a.subjectId}>{a.subjectName}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportBlankSlipExcel}
                  className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openPrintPreview({
                      title: `Blank Marks Slip — ${classSecCode} (${slipExamLabel})`,
                      landscape: false,
                      suggestedFileName: `Blank_Marks_Slip_${classSecCode}.pdf`,
                    })
                  }
                  className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
                >
                  <Eye className="w-3.5 h-3.5" /> Print Preview (A4 Portrait)
                </button>
                <button
                  type="button"
                  onClick={() => printDocument({ landscape: false, suggestedFileName: `Blank_Marks_Slip_${classSecCode}.pdf` })}
                  className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#132D52]"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => exportPrintPdf({ landscape: false, suggestedFileName: `Blank_Marks_Slip_${classSecCode}.pdf` })}
                  className="px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Save PDF
                </button>
              </div>
            </div>

            {slipLoading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                Loading blank marks slip...
              </div>
            ) : (
              <div className="space-y-6 print:space-y-0">
                {slipPages.map((pageStudents, pageIdx) => {
                  const hasNextPage = pageIdx < slipPages.length - 1;
                  return (
                    <div
                      key={pageIdx}
                      className={`blank-slip-a4-page border-2 border-black p-3 sm:p-4 font-sans shadow-sm ${
                        hasNextPage ? 'blank-slip-page-break' : ''
                      }`}
                    >
                      {/* Top Header & Metadata Bar */}
                      <div>
                        <div className="no-print text-[10px] text-right text-slate-500 font-medium mb-1">
                          A4 Portrait Full Page · {slipStudents.length} Students · Page {pageIdx + 1} of {slipPages.length}
                        </div>

                        <div className="text-center pb-1.5 border-b-2 border-black">
                          <h1 className="text-base sm:text-lg font-black tracking-tight text-black uppercase leading-tight">
                            {profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
                          </h1>
                          <div className="text-[11px] font-black uppercase text-black tracking-wide mt-0.5 flex items-center justify-center gap-2">
                            <span>SESSION {sessionName}</span>
                            <span>|</span>
                            <span>CLASS / SECTION: {classSecCode}</span>
                            {slipPages.length > 1 && (
                              <>
                                <span>|</span>
                                <span>PAGE {pageIdx + 1}/{slipPages.length}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-12 items-center gap-2 text-[11px] font-black border-b-2 border-black py-1.5 px-1.5 mb-2 bg-slate-100 text-black">
                          <div className="col-span-4 truncate">
                            <span>EXAMINATION: </span>
                            <span className="font-extrabold uppercase">{slipExamLabel}</span>
                          </div>
                          <div className="col-span-5 flex items-end gap-1.5">
                            <span className="shrink-0">SUBJECT:</span>
                            {selectedSlipSubject ? (
                              <span className="font-extrabold uppercase truncate">{selectedSlipSubject.subjectName}</span>
                            ) : (
                              <span className="flex-1 border-b border-black h-3.5" />
                            )}
                          </div>
                          <div className="col-span-3 flex items-end justify-end gap-1.5">
                            <span className="shrink-0">MAX MARKS:</span>
                            {selectedSlipSubject?.maxMarks ? (
                              <span className="font-mono font-extrabold">{selectedSlipSubject.maxMarks}</span>
                            ) : (
                              <span className="w-12 border-b border-black h-3.5" />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Dual-Column 30×2 Full-Height Table */}
                      <div className="blank-slip-table-wrap overflow-x-auto">
                        <table className="blank-slip-table bg-white text-black">
                          <colgroup>
                            <col className="slip-col-roll" />
                            <col className="slip-col-name" />
                            <col className="slip-col-marks" />
                            <col className="slip-col-roll" />
                            <col className="slip-col-name" />
                            <col className="slip-col-marks" />
                          </colgroup>
                          <thead className="bg-black text-white">
                            <tr className="text-[10px] font-bold uppercase">
                              <th className="py-1 px-0.5 text-center">Roll</th>
                              <th className="py-1 px-1.5 text-left">Student Name</th>
                              <th className="py-1 px-0.5 text-center">Marks</th>
                              <th className="py-1 px-0.5 text-center">Roll</th>
                              <th className="py-1 px-1.5 text-left">Student Name</th>
                              <th className="py-1 px-0.5 text-center">Marks</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: rowsPerCol }).map((_, i) => {
                              const left = pageStudents[i];
                              const right = pageStudents[i + rowsPerCol];
                              return (
                                <tr key={i} className="h-[22px] text-[10.5px] leading-tight">
                                  <td className="text-center font-bold font-mono tabular-nums px-0.5">
                                    {left ? left.rollNo : ''}
                                  </td>
                                  <td className="px-1.5 font-bold uppercase">
                                    {left ? left.studentName : ''}
                                  </td>
                                  <td className="text-center">&nbsp;</td>

                                  <td className="text-center font-bold font-mono tabular-nums px-0.5">
                                    {right ? right.rollNo : ''}
                                  </td>
                                  <td className="px-1.5 font-bold uppercase">
                                    {right ? right.studentName : ''}
                                  </td>
                                  <td className="text-center">&nbsp;</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Bottom Verification & Signatures (Guaranteed Single-Line Rows on A4 Portrait) */}
                      <div className="mt-2 pt-2 border-t border-black space-y-2.5 text-[10.5px] font-black text-black shrink-0">
                        <div className="blank-slip-sign-row">
                          <div className="flex items-end gap-1.5 flex-1 min-w-0">
                            <span className="shrink-0">Subject Teacher Sign:</span>
                            <span className="inline-block w-28 border-b border-black h-3" />
                          </div>
                          <div className="flex items-end gap-4 shrink-0">
                            <div className="flex items-end gap-1">
                              <span>PASS:</span>
                              <span className="inline-block w-12 border-b border-black h-3" />
                            </div>
                            <div className="flex items-end gap-1">
                              <span>FAIL:</span>
                              <span className="inline-block w-12 border-b border-black h-3" />
                            </div>
                            <div className="flex items-end gap-1">
                              <span>ABSENT:</span>
                              <span className="inline-block w-12 border-b border-black h-3" />
                            </div>
                          </div>
                        </div>

                        <div className="blank-slip-sign-row">
                          <div className="flex items-end gap-1.5">
                            <span>Date:</span>
                            <span className="inline-block w-28 border-b border-black h-3" />
                          </div>
                          <div className="flex items-end gap-1.5">
                            <span>Checked By:</span>
                            <span className="inline-block w-32 border-b border-black h-3" />
                          </div>
                          <div className="flex items-end gap-1.5">
                            <span>Data Entry:</span>
                            <span className="inline-block w-32 border-b border-black h-3" />
                          </div>
                        </div>

                        <div className="blank-slip-sign-row">
                          <div className="flex items-end gap-1.5">
                            <span>Principal Sign:</span>
                            <span className="inline-block w-40 border-b border-black h-3" />
                          </div>
                          <div className="flex items-end gap-1.5">
                            <span>Verified By:</span>
                            <span className="inline-block w-40 border-b border-black h-3" />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* 5. STUDENT INDIVIDUAL PROGRESS CARD */}
      {subTab === 'progress' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs w-full sm:w-auto">
              <label className="font-semibold text-slate-600">Select Student:</label>
              <select value={progressStudentId} onChange={(e) => setProgressStudentId(Number(e.target.value))} className="px-3 py-1.5 border border-slate-300 rounded-lg w-full sm:w-auto sm:min-w-[260px]">
                {allClassStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.className}-{s.sectionName} · Roll {s.rollNo})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() =>
                  openPrintPreview({
                    title: `Progress Card — ${progressData?.student?.name || 'Student'}`,
                    landscape: false,
                    suggestedFileName: `ProgressCard_${progressData?.student?.name || 'Student'}.pdf`,
                  })
                }
                className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button onClick={() => exportPrintPdf({ suggestedFileName: `ProgressCard_${progressData?.student?.name || 'Student'}.pdf` })} className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Print / Export PDF
              </button>
            </div>
          </div>

          {progressData && (
            <div className="bg-white border border-slate-300 rounded-xl p-4 sm:p-6 max-w-4xl mx-auto space-y-5">
              <div className="flex flex-col sm:flex-row print:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#0B1F3A] pb-3">
                <div className="flex items-center gap-3">
                  <SchoolCrest size={50} logoData={profile?.logoData} />
                  <div>
                    <h2 className="text-base font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                    <p className="text-xs text-[#A67C24] font-semibold">INDIVIDUAL STUDENT PROGRESS CARD · {sessionName}</p>
                  </div>
                </div>
                <div className="text-left sm:text-right print:text-right text-xs">
                  <p className="font-bold text-[#0B1F3A]">{progressData.student.name}</p>
                  <p>{progressData.student.className}-{progressData.student.sectionName} · Roll {progressData.student.rollNo}</p>
                  <p>Attendance: <strong>{Number(progressData.attendance.percentage || 0).toFixed(1)}%</strong> ({progressData.attendance.presentDays}/{progressData.attendance.totalDays} days)</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-bold text-[#0B1F3A] mb-2 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" /> Exam-wise Performance Growth
                  </h4>
                  <VerticalBarChart
                    height={160}
                    valueSuffix="%"
                    data={progressData.examSeries.map((es: any) => ({
                      label: es.examCode,
                      value: es.percentage,
                    }))}
                  />
                </div>
                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <p className="font-bold text-emerald-900">Academic Strengths (≥ 75%)</p>
                    <p className="text-emerald-800 mt-1">{progressData.strengths.length ? progressData.strengths.join(', ') : 'Developing across subjects'}</p>
                  </div>
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <p className="font-bold text-amber-900">Focus / Weak Subjects (&lt; 40%)</p>
                    <p className="text-amber-800 mt-1">{progressData.weakSubjects.length ? progressData.weakSubjects.join(', ') : 'No critical subject gaps'}</p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs border border-slate-300">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="py-2 px-3 text-left">Exam</th>
                    <th className="py-2 px-3 text-right">Total Marks</th>
                    <th className="py-2 px-3 text-right">Percentage</th>
                    <th className="py-2 px-3 text-center">Grade</th>
                    <th className="py-2 px-3 text-center">Class Rank</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {progressData.examSeries.map((es: any) => (
                    <tr key={es.examId}>
                      <td className="py-2 px-3 font-semibold">{es.examName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{es.totalObtained} / {es.totalMax}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{Number(es.percentage || 0).toFixed(1)}%</td>
                      <td className="py-2 px-3 text-center">{es.grade || '—'}</td>
                      <td className="py-2 px-3 text-center font-mono">{es.rank || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. REMEDIAL ACTION TRACKER */}
      {subTab === 'remedial' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Create Remedial Action Plan</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <select value={newRem.studentId} onChange={(e) => setNewRem({ ...newRem, studentId: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                {allClassStudents.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.className}-{s.sectionName})</option>)}
              </select>
              <select value={newRem.subjectId} onChange={(e) => setNewRem({ ...newRem, subjectId: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                {(masters?.subjects || []).map((sub: any) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
              </select>
              <select value={newRem.assignedTeacherId} onChange={(e) => setNewRem({ ...newRem, assignedTeacherId: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg">
                {(masters?.teachers || []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input placeholder="Weakness Reason" value={newRem.weaknessReason} onChange={(e) => setNewRem({ ...newRem, weaknessReason: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="Remedial Plan" value={newRem.planDescription} onChange={(e) => setNewRem({ ...newRem, planDescription: e.target.value })} className="px-2.5 py-2 border border-slate-300 rounded-lg sm:col-span-2" />
              <input type="number" placeholder="Baseline Marks" value={newRem.baselineMarks} onChange={(e) => setNewRem({ ...newRem, baselineMarks: Number(e.target.value) })} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <button
                onClick={async () => {
                  try {
                    await erpRpc('remedial:save', { ...newRem, sessionId });
                    setMsg('Remedial action plan recorded.');
                    loadRemedials();
                  } catch (e: any) {
                    setErr(e.message);
                  }
                }}
                className="px-4 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg"
              >
                Assign Remedial Plan
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left">Student</th>
                  <th className="py-2.5 px-3 text-left">Subject</th>
                  <th className="py-2.5 px-3 text-left">Teacher</th>
                  <th className="py-2.5 px-3 text-left">Plan & Follow-up</th>
                  <th className="py-2.5 px-3 text-right">Baseline → Current</th>
                  <th className="py-2.5 px-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {remedials.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3 font-semibold">{r.studentName} ({r.className}-{r.sectionName})</td>
                    <td className="py-2.5 px-3">{r.subjectName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{r.teacherName || '—'}</td>
                    <td className="py-2.5 px-3 max-w-xs">
                      <p className="font-medium text-slate-800">{r.planDescription}</p>
                      <p className="text-slate-500">{r.followupRemarks}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.baselineMarks} → {r.currentMarks ?? '—'} (Target {r.targetMarks})
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={r.status}
                        onChange={async (e) => {
                          try {
                            await erpRpc('remedial:save', { ...r, status: e.target.value });
                            loadRemedials();
                          } catch (er: any) {
                            setErr(er.message);
                          }
                        }}
                        className="px-2 py-1 border border-slate-300 rounded text-xs"
                      >
                        <option value="Planned">Planned</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Improved">Improved</option>
                        <option value="Completed">Completed</option>
                      </select>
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
