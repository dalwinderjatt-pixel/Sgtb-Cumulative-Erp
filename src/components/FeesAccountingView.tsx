import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Coins,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Hourglass,
  IndianRupee,
  Landmark,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { getExamScopeLabel } from '../../shared/config/exams';
import { erpRpc } from '../services/apiClient';
import { exportPrintPdf, exportRowsToExcel, openPrintPreview } from '../utils/excel';
import { SchoolCrest } from './SchoolCrest';

export type FeesAccountingSubTab =
  | 'collect'
  | 'fee_ledger'
  | 'defaulters'
  | 'receipt'
  | 'income'
  | 'expense'
  | 'daybook'
  | 'cashbook'
  | 'ledger'
  | 'reports'
  | 'trial'
  | 'structure'
  | 'eligibility'
  | 'voucher';

interface FeesAccountingProps {
  masters: any;
  sessionId: number;
  initialSubTab?: FeesAccountingSubTab;
  initialStudentId?: number | null;
  navTick?: number;
  onSessionChange?: (sessionId: number) => void;
}

const MONTH_OPTIONS = [
  'All Months',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
];

function formatDisplayDate(raw?: string | null): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatInr(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return num.toLocaleString('en-IN');
}

export const FeesAccountingView: React.FC<FeesAccountingProps> = ({
  masters,
  sessionId,
  initialSubTab = 'collect',
  initialStudentId = null,
  navTick = 0,
  onSessionChange,
}) => {
  const normalizeTab = (t?: FeesAccountingSubTab): FeesAccountingSubTab => {
    if (!t) return 'collect';
    if (t === 'trial') return 'reports';
    return t;
  };

  const [subTab, setSubTab] = useState<FeesAccountingSubTab>(normalizeTab(initialSubTab));
  useEffect(() => {
    setSubTab(normalizeTab(initialSubTab));
  }, [initialSubTab, navTick]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Top Filter State (matches Attachment 2 filter bar)
  const [filterClassId, setFilterClassId] = useState<number>(0); // 0 = All Classes
  const [filterSectionId, setFilterSectionId] = useState<number>(0); // 0 = All Sections
  const [filterMonth, setFilterMonth] = useState<string>('All Months');
  const [filterFeeHeadId, setFilterFeeHeadId] = useState<number>(0); // 0 = All Fee Heads
  const [searchDraft, setSearchDraft] = useState<{
    classId: number;
    sectionId: number;
    month: string;
    feeHeadId: number;
  }>({
    classId: 0,
    sectionId: 0,
    month: 'All Months',
    feeHeadId: 0,
  });

  // Fees Data State
  const [feeSummary, setFeeSummary] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [feeStructure, setFeeStructure] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(initialStudentId || 0);
  const [activeReceipt, setActiveReceipt] = useState<any>(null);
  const [receiptPaymentModeDraft, setReceiptPaymentModeDraft] = useState<string>('UPI');

  // Collect Fee Modal State
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [collectForm, setCollectForm] = useState({
    studentId: initialStudentId || 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMode: 'UPI',
    monthLabel: 'December 2026',
    discountAmount: 0,
    lateFeeAmount: 0,
    referenceNo: '',
    remarks: '',
  });
  const [collectHeadAmounts, setCollectHeadAmounts] = useState<Record<number, number>>({});

  // Fee Config Form
  const [structForm, setStructForm] = useState({
    classId: masters?.classes?.[12]?.id || masters?.classes?.[8]?.id || masters?.classes?.[0]?.id || 1,
    feeHeadId: masters?.feeHeads?.[0]?.id || 1,
    amount: 1500,
  });

  // Exam Eligibility State
  const [eligExamId, setEligExamId] = useState<number>(masters?.exams?.[2]?.id || masters?.exams?.[0]?.id || 1);
  const [eligibility, setEligibility] = useState<any[]>([]);

  // Accounting State
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState('2027-03-31');
  const [ledgerAccountId, setLedgerAccountId] = useState<number>(masters?.accounts?.[0]?.id || 1);
  const [acctReports, setAcctReports] = useState<any>(null);

  const [voucherForm, setVoucherForm] = useState({
    voucherType: 'Payment' as 'Receipt' | 'Payment' | 'Journal' | 'Contra',
    entryDate: new Date().toISOString().slice(0, 10),
    narration: '',
    debitAccountId: masters?.accounts?.find((a: any) => a.accountType === 'Expense')?.id || masters?.accounts?.[6]?.id || 1,
    creditAccountId: masters?.accounts?.find((a: any) => a.accountType === 'Asset')?.id || masters?.accounts?.[0]?.id || 1,
    amount: 0,
  });

  // Print target control so Print Ledger vs Print Receipt prints the exact document requested
  const [printFocus, setPrintFocus] = useState<'ledger' | 'receipt' | 'section'>('receipt');

  const filterSections = useMemo(
    () =>
      filterClassId
        ? (masters?.sections || []).filter((s: any) => s.classId === filterClassId)
        : [],
    [masters, filterClassId]
  );

  useEffect(() => {
    if (filterClassId === 0) {
      setFilterSectionId(0);
    } else if (filterSectionId && !filterSections.some((s: any) => s.id === filterSectionId)) {
      setFilterSectionId(0);
    }
  }, [filterClassId, filterSections]);

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length === 0) return;
    if (filterClassId && !activeCls.some((c: any) => c.id === filterClassId)) {
      setFilterClassId(0);
      setFilterSectionId(0);
    }
    if (!activeCls.some((c: any) => c.id === structForm.classId)) {
      setStructForm((prev) => ({ ...prev, classId: activeCls[0].id }));
    }
  }, [masters]);

  const loadFees = async (clsId = searchDraft.classId, secId = searchDraft.sectionId) => {
    try {
      const [sum, txns, str] = await Promise.all([
        erpRpc('fees:summary', {
          sessionId,
          classId: clsId || undefined,
          sectionId: secId || undefined,
        }),
        erpRpc('fees:transactions', { sessionId }),
        erpRpc('fees:structure', { sessionId }),
      ]);
      setFeeSummary(sum);
      setTransactions(txns);
      setFeeStructure(str);

      const preferredStu =
        initialStudentId && sum.some((s: any) => s.studentId === initialStudentId)
          ? initialStudentId
          : selectedStudentId && sum.some((s: any) => s.studentId === selectedStudentId)
          ? selectedStudentId
          : sum[0]?.studentId || 0;

      if (preferredStu) {
        setSelectedStudentId(preferredStu);
        const matchedTxn =
          txns.find((t: any) => t.studentId === preferredStu && t.status === 'Posted') ||
          txns.find((t: any) => t.studentId === preferredStu) ||
          txns[0] ||
          null;
        if (matchedTxn) {
          setActiveReceipt(matchedTxn);
          setReceiptPaymentModeDraft(matchedTxn.paymentMode || 'UPI');
        }
      } else if (txns[0] && !activeReceipt) {
        setActiveReceipt(txns[0]);
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const loadAccounting = async () => {
    try {
      const rep = await erpRpc('accounting:reports', {
        fromDate,
        toDate,
        accountId: ledgerAccountId,
      });
      setAcctReports(rep);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadFees(searchDraft.classId, searchDraft.sectionId);
    loadAccounting();
  }, [sessionId]);

  useEffect(() => {
    if (initialStudentId && feeSummary.length > 0) {
      setSelectedStudentId(initialStudentId);
      const txn =
        transactions.find((t) => t.studentId === initialStudentId && t.status === 'Posted') ||
        transactions.find((t) => t.studentId === initialStudentId);
      if (txn) {
        setActiveReceipt(txn);
        setReceiptPaymentModeDraft(txn.paymentMode || 'UPI');
      }
    }
  }, [initialStudentId, feeSummary.length, transactions.length]);

  useEffect(() => {
    if (subTab === 'eligibility' && eligExamId) {
      erpRpc('fees:eligibility', { sessionId, examId: eligExamId }).then(setEligibility).catch(() => {});
    }
  }, [subTab, sessionId, eligExamId]);

  useEffect(() => {
    if (['daybook', 'cashbook', 'ledger', 'reports', 'income', 'expense'].includes(subTab)) {
      loadAccounting();
    }
  }, [subTab, fromDate, toDate, ledgerAccountId]);

  const handleApplyFilter = () => {
    const next = {
      classId: filterClassId,
      sectionId: filterSectionId,
      month: filterMonth,
      feeHeadId: filterFeeHeadId,
    };
    setSearchDraft(next);
    loadFees(next.classId, next.sectionId);
  };

  const handleResetFilter = () => {
    setFilterClassId(0);
    setFilterSectionId(0);
    setFilterMonth('All Months');
    setFilterFeeHeadId(0);
    const next = { classId: 0, sectionId: 0, month: 'All Months', feeHeadId: 0 };
    setSearchDraft(next);
    loadFees(0, 0);
  };

  // Pre-fill Collect Fee Modal items based on selected student's class fee structure
  const openCollectModalForStudent = (studentIdToCollect?: number) => {
    const targetId = studentIdToCollect || selectedStudentId || feeSummary[0]?.studentId || 0;
    const stuRow = feeSummary.find((s) => s.studentId === targetId);
    const classIdForStu = stuRow?.classId || searchDraft.classId || masters?.classes?.[0]?.id;
    const classHeads = feeStructure.filter((fs) => fs.classId === classIdForStu);

    const headMap: Record<number, number> = {};
    if (classHeads.length > 0) {
      for (const ch of classHeads) {
        headMap[ch.feeHeadId] = Number(ch.amount || 0);
      }
    } else if (masters?.feeHeads?.length) {
      const firstHead = masters.feeHeads[0];
      headMap[firstHead.id] = stuRow?.balanceDue > 0 ? Math.min(5000, stuRow.balanceDue) : 4000;
    }

    setCollectHeadAmounts(headMap);
    setCollectForm((prev) => ({
      ...prev,
      studentId: targetId,
      monthLabel: searchDraft.month !== 'All Months' ? `${searchDraft.month} 2026` : prev.monthLabel,
      discountAmount: 0,
      lateFeeAmount: 0,
      referenceNo: '',
      remarks: '',
    }));
    setShowCollectModal(true);
  };

  const collectGrossTotal = Object.values(collectHeadAmounts).reduce((acc, v) => acc + Number(v || 0), 0);
  const collectNetPayable = Math.max(
    0,
    collectGrossTotal + Number(collectForm.lateFeeAmount || 0) - Number(collectForm.discountAmount || 0)
  );

  const handleCollectFeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const items = Object.entries(collectHeadAmounts)
        .filter(([, amt]) => Number(amt) > 0)
        .map(([fhId, amt]) => ({ feeHeadId: Number(fhId), amount: Number(amt) }));

      if (items.length === 0) {
        setErr('Enter at least one Fee Head amount greater than zero.');
        return;
      }

      const res = await erpRpc('fees:collect', {
        sessionId,
        studentId: collectForm.studentId,
        paymentDate: collectForm.paymentDate,
        paymentMode: collectForm.paymentMode,
        discountAmount: Number(collectForm.discountAmount || 0),
        lateFeeAmount: Number(collectForm.lateFeeAmount || 0),
        monthLabel: collectForm.monthLabel,
        referenceNo: collectForm.referenceNo,
        remarks: collectForm.remarks,
        items,
      });
      setShowCollectModal(false);
      setSelectedStudentId(collectForm.studentId);
      setMsg(
        `Fee collected successfully. Receipt ${res.receiptNo} (₹${formatInr(res.netPaid)}) posted to Cashbook & Ledger.`
      );
      await loadFees(searchDraft.classId, searchDraft.sectionId);
      await loadAccounting();
      // Auto-select newly created receipt
      const latestTxns = await erpRpc('fees:transactions', { sessionId, studentId: collectForm.studentId });
      if (latestTxns[0]) {
        setActiveReceipt(latestTxns[0]);
        setReceiptPaymentModeDraft(latestTxns[0].paymentMode || 'UPI');
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handlePostVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const amt = Number(voucherForm.amount);
      const res = await erpRpc('accounting:postJournal', {
        voucherType: voucherForm.voucherType,
        entryDate: voucherForm.entryDate,
        narration: voucherForm.narration,
        lines: [
          {
            accountId: Number(voucherForm.debitAccountId),
            debit: amt,
            credit: 0,
            lineNarration: voucherForm.narration,
          },
          {
            accountId: Number(voucherForm.creditAccountId),
            debit: 0,
            credit: amt,
            lineNarration: voucherForm.narration,
          },
        ],
      });
      setMsg(`Balanced Double-Entry Voucher ${res.voucherNo} posted.`);
      setVoucherForm({ ...voucherForm, narration: '', amount: 0 });
      await loadAccounting();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleSelectLedgerStudent = (stu: any) => {
    setSelectedStudentId(stu.studentId);
    const stuTxn =
      transactions.find((t) => t.studentId === stu.studentId && t.status === 'Posted') ||
      transactions.find((t) => t.studentId === stu.studentId) ||
      null;
    if (stuTxn) {
      setActiveReceipt(stuTxn);
      setReceiptPaymentModeDraft(stuTxn.paymentMode || 'UPI');
    } else {
      // Preview provisional fee slip for student without payment yet
      const clsStr = feeStructure.filter((fs) => fs.classId === stu.classId);
      setActiveReceipt({
        id: 0,
        receiptNo: 'PENDING',
        studentId: stu.studentId,
        studentName: stu.studentName,
        studentCode: stu.studentCode,
        fatherName: stu.fatherName,
        rollNo: stu.rollNo,
        classId: stu.classId,
        className: stu.className,
        sectionName: stu.sectionName,
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMode: receiptPaymentModeDraft,
        monthLabel: searchDraft.month === 'All Months' ? 'Annual Session' : searchDraft.month,
        grossAmount: stu.expectedTotal,
        discountAmount: 0,
        lateFeeAmount: 0,
        netPaid: stu.expectedTotal,
        status: 'Due Preview',
        items:
          clsStr.length > 0
            ? clsStr.map((fs) => ({ feeHeadId: fs.feeHeadId, feeHeadName: fs.feeHeadName, amount: fs.amount }))
            : [{ feeHeadId: 1, feeHeadName: 'Tuition & Session Fee', amount: stu.expectedTotal }],
      });
    }
  };

  const profile = masters?.profile;
  const sessionName = masters?.sessions?.find((s: any) => s.id === sessionId)?.name || '2026–2027';

  // Filtered ledger rows (client-side month / fee head refinement on top of server class+section query)
  const filteredSummary = useMemo(() => {
    return feeSummary.filter((s) => {
      if (searchDraft.feeHeadId > 0) {
        const hasHead = feeStructure.some(
          (fs) => fs.classId === s.classId && fs.feeHeadId === searchDraft.feeHeadId && fs.amount > 0
        );
        if (!hasHead) return false;
      }
      if (searchDraft.month !== 'All Months' && s.lastPaymentDate) {
        // Keep all students visible in class register so paid/partial/due statuses remain clear
        return true;
      }
      return true;
    });
  }, [feeSummary, feeStructure, searchDraft]);

  // 6 Pastel KPI metrics from real DB data
  const kpiStats = useMemo(() => {
    const totalStudents = filteredSummary.length;
    let paidCount = 0;
    let partialCount = 0;
    let dueCount = 0;
    let expectedSum = 0;
    let collectedSum = 0;
    let outstandingSum = 0;

    for (const s of filteredSummary) {
      const exp = Number(s.expectedTotal || 0);
      const paid = Number(s.totalPaid || 0);
      const due = Math.max(0, Number(s.balanceDue || 0));
      expectedSum += exp;
      collectedSum += paid;
      outstandingSum += due;
      if (due <= 0 && exp > 0) paidCount++;
      else if (paid > 0 && due > 0) partialCount++;
      else if (due > 0) dueCount++;
    }
    const collectionPct = expectedSum > 0 ? ((collectedSum / expectedSum) * 100).toFixed(1) : '0.0';
    return {
      totalStudents,
      paidCount,
      partialCount,
      dueCount,
      expectedSum,
      collectedSum,
      outstandingSum,
      collectionPct,
    };
  }, [filteredSummary]);

  const defaulters = useMemo(() => filteredSummary.filter((s) => s.balanceDue > 0), [filteredSummary]);
  const selectedFeeStudent = feeSummary.find((s) => s.studentId === (collectForm.studentId || selectedStudentId));

  const selectedClassName =
    masters?.classes?.find((c: any) => c.id === searchDraft.classId)?.name || 'All Classes';
  const selectedSectionName =
    masters?.sections?.find((s: any) => s.id === searchDraft.sectionId)?.name || '';
  const ledgerHeaderLabel =
    searchDraft.classId > 0
      ? `Class ${selectedClassName}${selectedSectionName ? ` – ${selectedSectionName}` : ''}`
      : 'All Classes';
  const monthBadgeLabel = searchDraft.month === 'All Months' ? 'Session' : searchDraft.month;

  // Accounting summaries for Bottom 4 Cards & Income/Expense tabs
  const incomesList: any[] = acctReports?.incomeExpense?.incomes || [];
  const expensesList: any[] = acctReports?.incomeExpense?.expenses || [];
  const totalIncomeAmount = incomesList.reduce((acc, r) => acc + Math.max(0, Number(r.closingBalance || 0)), 0);
  const totalExpenseAmount = expensesList.reduce((acc, r) => acc + Math.max(0, Number(r.closingBalance || 0)), 0);
  const openingCashBalance = Number(acctReports?.cashbook?.openingBalance || 0);
  const computedClosingBalance = openingCashBalance + totalIncomeAmount - totalExpenseAmount;

  // Receipt line items fallback so itemized table always populates cleanly
  const activeReceiptItems: Array<{ feeHeadId: number; feeHeadName: string; amount: number }> = useMemo(() => {
    if (!activeReceipt) return [];
    if (Array.isArray(activeReceipt.items) && activeReceipt.items.length > 0) {
      return activeReceipt.items;
    }
    return [
      {
        feeHeadId: 1,
        feeHeadName: activeReceipt.monthLabel ? `Fee (${activeReceipt.monthLabel})` : 'Tuition Fee',
        amount: Number(activeReceipt.grossAmount || activeReceipt.netPaid || 0),
      },
    ];
  }, [activeReceipt]);

  const topTabs: Array<{ id: FeesAccountingSubTab; label: string; icon: React.ComponentType<any>; accent: string }> = [
    { id: 'collect', label: 'Fee Collection', icon: Coins, accent: 'text-[#F4C44E]' },
    { id: 'fee_ledger', label: 'Fee Ledger', icon: BookOpen, accent: 'text-[#1D4E89]' },
    { id: 'defaulters', label: 'Dues / Defaulters', icon: AlertCircle, accent: 'text-[#DC2626]' },
    { id: 'receipt', label: 'Fee Receipt', icon: Receipt, accent: 'text-[#0B2347]' },
    { id: 'income', label: 'Income', icon: TrendingUp, accent: 'text-[#15803D]' },
    { id: 'expense', label: 'Expense', icon: ClipboardList, accent: 'text-[#0B2347]' },
    { id: 'daybook', label: 'Daybook', icon: CalendarDays, accent: 'text-[#1D4E89]' },
    { id: 'cashbook', label: 'Cashbook', icon: Wallet, accent: 'text-[#1D4E89]' },
    { id: 'ledger', label: 'Ledger', icon: FileText, accent: 'text-[#1D4E89]' },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet, accent: 'text-[#1D4E89]' },
  ];

  const isMainSplitView = subTab === 'collect' || subTab === 'fee_ledger';

  return (
    <div className="space-y-3">
      {/* Top Page Header (Exact Attachment 2) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#FFF6D6] border border-[#E6C565] flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-[#B8860B]" />
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-[#0B1F3A] tracking-tight font-display">
            Fees &amp; Accounting
          </h2>
        </div>

        {/* Discreet secondary configuration triggers (keeps 10-tab row exact) */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('structure')}
            className={`px-2.5 py-1 rounded-md border font-semibold transition-colors ${
              subTab === 'structure'
                ? 'bg-[#0B2347] text-white border-[#0B2347]'
                : 'bg-white text-[#0B2347] border-slate-300 hover:bg-slate-50'
            }`}
          >
            Fee Config
          </button>
          <button
            type="button"
            onClick={() => setSubTab('eligibility')}
            className={`px-2.5 py-1 rounded-md border font-semibold transition-colors ${
              subTab === 'eligibility'
                ? 'bg-[#0B2347] text-white border-[#0B2347]'
                : 'bg-white text-[#0B2347] border-slate-300 hover:bg-slate-50'
            }`}
          >
            Exam Eligibility
          </button>
          <button
            type="button"
            onClick={() => setSubTab('voucher')}
            className={`px-2.5 py-1 rounded-md border font-semibold transition-colors ${
              subTab === 'voucher'
                ? 'bg-[#0B2347] text-white border-[#0B2347]'
                : 'bg-white text-[#0B2347] border-slate-300 hover:bg-slate-50'
            }`}
          >
            + Post Voucher
          </button>
        </div>
      </div>

      {/* 10-Tab Strip (Exact Attachment 2) */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5 bg-[#EAF0F8] border border-[#C6D5E8] rounded-xl p-1.5">
        {topTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setMsg('');
                setErr('');
              }}
              className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap border ${
                active
                  ? 'bg-[#0B2347] text-white border-[#0B2347] shadow-xs'
                  : 'bg-white text-[#0B1F3A] border-[#D5E1EF] hover:bg-[#F5F9FF]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#F4C44E]' : t.accent}`} />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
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

      {/* Filter Bar (Exact Attachment 2) */}
      {['collect', 'fee_ledger', 'defaulters', 'receipt'].includes(subTab) && (
        <div className="no-print bg-white border border-[#C6D5E8] rounded-xl p-2.5 shadow-xs flex flex-wrap items-end gap-2.5 text-xs">
          <div className="min-w-[130px] flex-1">
            <label className="block text-[11px] font-bold text-[#0B2347] mb-1">Academic Session</label>
            <select
              value={sessionId}
              onChange={(e) => onSessionChange?.(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-[#0B1F3A] font-medium"
            >
              {(masters?.sessions || []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[100px] flex-1">
            <label className="block text-[11px] font-bold text-[#0B2347] mb-1">Class</label>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-[#0B1F3A] font-medium"
            >
              <option value={0}>All Classes</option>
              {(masters?.classes || []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[95px] flex-1">
            <label className="block text-[11px] font-bold text-[#0B2347] mb-1">Section</label>
            <select
              value={filterSectionId}
              onChange={(e) => setFilterSectionId(Number(e.target.value))}
              disabled={filterClassId === 0}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-[#0B1F3A] font-medium disabled:bg-slate-100"
            >
              <option value={0}>All</option>
              {filterSections.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[120px] flex-1">
            <label className="block text-[11px] font-bold text-[#0B2347] mb-1">Month</label>
            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-[#0B1F3A] font-medium"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[140px] flex-1">
            <label className="block text-[11px] font-bold text-[#0B2347] mb-1">Fee Head</label>
            <select
              value={filterFeeHeadId}
              onChange={(e) => setFilterFeeHeadId(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-[#0B1F3A] font-medium"
            >
              <option value={0}>All Fee Heads</option>
              {(masters?.feeHeads || []).map((fh: any) => (
                <option key={fh.id} value={fh.id}>
                  {fh.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleApplyFilter}
              className="px-4 py-1.5 bg-[#104A9B] hover:bg-[#0D3C7D] text-white font-bold rounded-md flex items-center gap-1.5 shadow-xs"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={handleResetFilter}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#0B1F3A] font-semibold rounded-md flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}

      {/* 6 Pastel KPI Summary Cards (Exact Attachment 2) */}
      {['collect', 'fee_ledger', 'defaulters', 'receipt'].includes(subTab) && (
        <div className="no-print grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <div className="rounded-xl border border-[#B3CEF0] bg-[#DCEBFB] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-white/70 flex items-center justify-center shrink-0">
              <Users className="w-4.5 h-4.5 text-[#154A8A]" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#0B2347] truncate">Total Students</p>
              <p className="text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight">
                {kpiStats.totalStudents}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#A5DFB3] bg-[#DCF2E1] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#14532D] truncate">Fee Paid</p>
              <p className="text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight">
                {kpiStats.paidCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#F5D680] bg-[#FEF3C7] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-[#D97706] text-white flex items-center justify-center shrink-0">
              <Hourglass className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#78350F] truncate">Partial Paid</p>
              <p className="text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight">
                {kpiStats.partialCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#F2B8C9] bg-[#FCE7F3] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-[#DC2626] text-white flex items-center justify-center shrink-0">
              <XCircle className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#881337] truncate">Fee Due</p>
              <p className="text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight">
                {kpiStats.dueCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#9DC3F2] bg-[#DBEAFE] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-[#0B2347] text-[#F4C44E] flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#0B2347] truncate">Collected Amount</p>
              <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight truncate">
                ₹ {formatInr(kpiStats.collectedSum)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#F2CE6D] bg-[#FEF3C7] px-3 py-2.5 flex items-center gap-2.5 shadow-xs">
            <div className="w-8 h-8 rounded-full bg-[#FFFBEB] border border-[#D97706] text-[#B45309] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#78350F] truncate">Outstanding</p>
              <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums leading-tight truncate">
                ₹ {formatInr(kpiStats.outstandingSum)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 1. MAIN FEES & ACCOUNTING SPLIT WORKSPACE (Exact Attachment 2) */}
      {isMainSplitView && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
            {/* LEFT 8 COLS: Student Fee Ledger Table */}
            <div
              className={`xl:col-span-8 bg-white border border-[#9AB4D4] rounded-xl overflow-hidden shadow-xs flex flex-col ${
                printFocus === 'receipt' ? 'no-print' : ''
              }`}
            >
              {/* Navy Card Header */}
              <div className="bg-[#0B2347] text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Receipt className="w-4 h-4 text-[#F4C44E] shrink-0" />
                  <h3 className="text-xs sm:text-sm font-bold truncate">
                    Student Fee Ledger – {ledgerHeaderLabel} ({monthBadgeLabel})
                  </h3>
                </div>
                <div className="no-print flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => openCollectModalForStudent(selectedStudentId)}
                    className="px-2.5 py-1 bg-[#F4C44E] hover:bg-[#F7D170] text-[#0B1F3A] font-extrabold rounded flex items-center gap-1 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Collect Fee</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintFocus('ledger');
                      setTimeout(() => {
                        openPrintPreview({
                          title: `Student Fee Ledger — ${ledgerHeaderLabel}`,
                          landscape: true,
                          suggestedFileName: `SGTB_Fee_Ledger_${ledgerHeaderLabel.replace(/\s+/g, '_')}.pdf`,
                        });
                      }, 40);
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-slate-100 text-[#0B1F3A] font-bold rounded flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#0B2347]" />
                    <span>Print Ledger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportRowsToExcel(
                        filteredSummary.map((s, idx) => ({
                          S_No: idx + 1,
                          Roll_No: s.rollNo,
                          Student_Name: s.studentName,
                          Class: `${s.className}-${s.sectionName}`,
                          Fee_Amount: s.expectedTotal,
                          Paid_Amount: s.totalPaid,
                          Balance: s.balanceDue,
                          Status:
                            s.balanceDue <= 0 && s.expectedTotal > 0
                              ? 'Paid'
                              : s.totalPaid > 0
                              ? 'Partial'
                              : 'Due',
                          Last_Payment: s.lastPaymentDate || '',
                        })),
                        `SGTB_Fee_Ledger_${sessionName}.xlsx`
                      )
                    }
                    className="px-2.5 py-1 bg-white hover:bg-slate-100 text-[#0B1F3A] font-bold rounded flex items-center gap-1"
                  >
                    <span className="px-1 py-0.2 bg-[#15803D] text-white text-[9px] font-extrabold rounded">XE</span>
                    <span>Export Excel</span>
                  </button>
                </div>
              </div>

              {/* Ledger Table */}
              <div className="overflow-x-auto print:overflow-visible flex-1 max-h-[380px] overflow-y-auto print:max-h-none">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#0E2B57] text-white sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-2 text-center border border-[#355687] w-11">S.No.</th>
                      <th className="py-2 px-2 text-center border border-[#355687] w-14">Roll No.</th>
                      <th className="py-2 px-2.5 text-left border border-[#355687]">Student Name</th>
                      <th className="py-2 px-2 text-center border border-[#355687]">Fee Amount (₹)</th>
                      <th className="py-2 px-2 text-center border border-[#355687]">Paid Amount (₹)</th>
                      <th className="py-2 px-2 text-center border border-[#355687]">Balance (₹)</th>
                      <th className="py-2 px-2.5 text-center border border-[#355687]">Payment Status</th>
                      <th className="py-2 px-2.5 text-center border border-[#355687]">Last Payment</th>
                      <th className="no-print py-2 px-2 text-center border border-[#355687] w-20">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSummary.map((stu, idx) => {
                      const status =
                        stu.balanceDue <= 0 && stu.expectedTotal > 0
                          ? 'Paid'
                          : stu.totalPaid > 0
                          ? 'Partial'
                          : 'Due';
                      const isSelected = stu.studentId === selectedStudentId;
                      const statusCellClass =
                        status === 'Paid'
                          ? 'bg-[#DCF2E1] text-[#14532D]'
                          : status === 'Partial'
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#FCE7F3] text-[#991B1B]';

                      return (
                        <tr
                          key={stu.studentId}
                          onClick={() => handleSelectLedgerStudent(stu)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#FFF5CC]'
                              : idx % 2 === 1
                              ? 'bg-slate-50/70 hover:bg-[#F3F8FF]'
                              : 'bg-white hover:bg-[#F3F8FF]'
                          }`}
                        >
                          <td className="py-1.5 px-2 text-center font-mono border border-[#CBD8EA]">{idx + 1}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-semibold border border-[#CBD8EA]">
                            {stu.rollNo}
                          </td>
                          <td className="py-1.5 px-2.5 font-semibold text-[#0B1F3A] border border-[#CBD8EA]">
                            <div>{stu.studentName}</div>
                            {searchDraft.classId === 0 && (
                              <span className="text-[10px] font-normal text-slate-500">
                                Class {stu.className}–{stu.sectionName}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-[#CBD8EA]">
                            {formatInr(stu.expectedTotal)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-[#CBD8EA]">
                            {formatInr(stu.totalPaid)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold border border-[#CBD8EA]">
                            {formatInr(stu.balanceDue)}
                          </td>
                          <td className={`py-1.5 px-2 text-center font-bold border border-[#CBD8EA] ${statusCellClass}`}>
                            <span className="inline-flex items-center justify-center gap-1">
                              {status === 'Paid' && <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />}
                              {status === 'Partial' && <Hourglass className="w-3.5 h-3.5 text-[#D97706]" />}
                              {status === 'Due' && <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />}
                              <span>{status}</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono text-[11px] border border-[#CBD8EA] whitespace-nowrap">
                            {formatDisplayDate(stu.lastPaymentDate)}
                          </td>
                          <td className="no-print py-1.5 px-2 text-center border border-[#CBD8EA]">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                title="Collect Fee"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectLedgerStudent(stu);
                                  openCollectModalForStudent(stu.studentId);
                                }}
                                className="p-1 rounded bg-[#EBF2FC] hover:bg-[#D4E3FA] text-[#0B2347] border border-[#B7CBE4]"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="View Receipt"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectLedgerStudent(stu);
                                }}
                                className="p-1 rounded bg-[#EBF2FC] hover:bg-[#D4E3FA] text-[#0B2347] border border-[#B7CBE4]"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSummary.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-500">
                          No student fee records match the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* RIGHT 4 COLS: Fee Receipt Card (Exact Attachment 2) */}
            <div
              className={`xl:col-span-4 bg-white border border-[#9AB4D4] rounded-xl overflow-hidden shadow-xs flex flex-col ${
                printFocus === 'ledger' ? 'no-print' : ''
              }`}
            >
              {/* Navy Card Header */}
              <div className="bg-[#0B2347] text-white px-3.5 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#F4C44E]" />
                  <h3 className="text-xs sm:text-sm font-bold">Fee Receipt</h3>
                </div>
                {activeReceipt && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrintFocus('receipt');
                      setTimeout(() => {
                        openPrintPreview({
                          title: `Fee Receipt — ${activeReceipt.receiptNo}`,
                          landscape: false,
                          suggestedFileName: `${activeReceipt.receiptNo}_${activeReceipt.studentName}.pdf`,
                        });
                      }, 40);
                    }}
                    className="no-print px-2 py-0.5 bg-[#C89B3C] text-[#0B1F3A] text-[10px] font-bold rounded flex items-center gap-1 hover:bg-[#DCB860]"
                  >
                    <Eye className="w-3 h-3" /> Preview
                  </button>
                )}
              </div>

              {activeReceipt ? (
                <div className="p-3 flex-1 flex flex-col justify-between space-y-2.5 text-xs">
                  {/* School Crest Mini Header visible in Print Mode */}
                  <div className="hidden print:flex items-center justify-between border-b-2 border-[#C89B3C] pb-2 mb-2">
                    <div className="flex items-center gap-2">
                      <SchoolCrest size={42} logoData={profile?.logoData} />
                      <div>
                        <h4 className="text-sm font-extrabold text-[#0B1F3A] uppercase">
                          {profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'}
                        </h4>
                        <p className="text-[10px] text-slate-600">{profile?.address}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-extrabold text-[#A67C24]">OFFICIAL FEE RECEIPT</p>
                      <p className="text-[11px] font-mono font-bold">{activeReceipt.receiptNo}</p>
                    </div>
                  </div>

                  {/* Receipt Key-Value Metadata */}
                  <div className="space-y-1 text-[11.5px]">
                    <div className="grid grid-cols-12 border-b border-slate-200/80 pb-1">
                      <span className="col-span-5 text-slate-600 font-semibold">Receipt No.</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <span className="col-span-6 font-mono font-bold text-[#0B1F3A]">{activeReceipt.receiptNo}</span>
                    </div>
                    <div className="grid grid-cols-12 border-b border-slate-200/80 pb-1">
                      <span className="col-span-5 text-slate-600 font-semibold">Receipt Date</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <span className="col-span-6 font-semibold text-slate-900">
                        {formatDisplayDate(activeReceipt.paymentDate)}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 border-b border-slate-200/80 pb-1">
                      <span className="col-span-5 text-slate-600 font-semibold">Student Name</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <span className="col-span-6 font-bold text-[#0B1F3A]">{activeReceipt.studentName}</span>
                    </div>
                    <div className="grid grid-cols-12 border-b border-slate-200/80 pb-1">
                      <span className="col-span-5 text-slate-600 font-semibold">Roll No.</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <span className="col-span-6 font-mono font-semibold text-slate-900">{activeReceipt.rollNo}</span>
                    </div>
                    <div className="grid grid-cols-12 border-b border-slate-200/80 pb-1">
                      <span className="col-span-5 text-slate-600 font-semibold">Class / Sec.</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <span className="col-span-6 font-bold text-[#0B1F3A]">
                        {activeReceipt.className} – {activeReceipt.sectionName}
                      </span>
                    </div>
                  </div>

                  {/* Line-Item Fee Head Table */}
                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full text-[11.5px] border-collapse border border-[#8BA3C7]">
                      <thead className="bg-[#0E2B57] text-white">
                        <tr>
                          <th className="py-1.5 px-2 text-center border border-[#355687] w-10">S.No.</th>
                          <th className="py-1.5 px-2 text-left border border-[#355687]">Fee Head</th>
                          <th className="py-1.5 px-2 text-right border border-[#355687]">Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeReceiptItems.map((it, idx) => (
                          <tr key={`${it.feeHeadId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="py-1 px-2 text-center font-mono border border-[#CBD8EA]">{idx + 1}</td>
                            <td className="py-1 px-2 font-medium text-slate-800 border border-[#CBD8EA]">
                              {it.feeHeadName}
                            </td>
                            <td className="py-1 px-2 text-right font-mono tabular-nums border border-[#CBD8EA]">
                              {formatInr(it.amount)}
                            </td>
                          </tr>
                        ))}
                        {Number(activeReceipt.discountAmount || 0) > 0 && (
                          <tr>
                            <td className="py-1 px-2 text-center font-mono border border-[#CBD8EA]">–</td>
                            <td className="py-1 px-2 font-medium text-emerald-700 border border-[#CBD8EA]">
                              Discount / Scholarship
                            </td>
                            <td className="py-1 px-2 text-right font-mono tabular-nums text-emerald-700 border border-[#CBD8EA]">
                              -{formatInr(activeReceipt.discountAmount)}
                            </td>
                          </tr>
                        )}
                        {Number(activeReceipt.lateFeeAmount || 0) > 0 && (
                          <tr>
                            <td className="py-1 px-2 text-center font-mono border border-[#CBD8EA]">+</td>
                            <td className="py-1 px-2 font-medium text-amber-700 border border-[#CBD8EA]">Late Fee</td>
                            <td className="py-1 px-2 text-right font-mono tabular-nums text-amber-700 border border-[#CBD8EA]">
                              +{formatInr(activeReceipt.lateFeeAmount)}
                            </td>
                          </tr>
                        )}
                        <tr className="bg-[#FDE68A] font-extrabold text-[#0B1F3A]">
                          <td colSpan={2} className="py-1.5 px-2 text-right border border-[#D4A43C]">
                            Total Amount
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-[#D4A43C]">
                            ₹ {formatInr(activeReceipt.netPaid)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Payment Mode Row & Action Buttons */}
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-12 items-center gap-1 text-[11.5px]">
                      <span className="col-span-5 text-slate-700 font-semibold">Payment Mode</span>
                      <span className="col-span-1 text-center font-bold">:</span>
                      <div className="col-span-6">
                        <select
                          value={activeReceipt.paymentMode || receiptPaymentModeDraft}
                          onChange={(e) => setReceiptPaymentModeDraft(e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-semibold text-[#0B1F3A] text-xs"
                        >
                          {(masters?.meta || [])
                            .filter((m: any) => m.masterType === 'payment_mode')
                            .map((m: any) => (
                              <option key={m.id} value={m.name}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div className="no-print grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPrintFocus('receipt');
                          setTimeout(() => {
                            openPrintPreview({
                              title: `Fee Receipt — ${activeReceipt.receiptNo}`,
                              landscape: false,
                              suggestedFileName: `${activeReceipt.receiptNo}_${activeReceipt.studentName}.pdf`,
                            });
                          }, 40);
                        }}
                        className="px-3 py-1.5 bg-[#0B2347] hover:bg-[#133568] text-white text-xs font-bold rounded-md flex items-center justify-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Receipt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintFocus('receipt');
                          setTimeout(() => {
                            exportPrintPdf({
                              landscape: false,
                              suggestedFileName: `${activeReceipt.receiptNo}_${activeReceipt.studentName}.pdf`,
                            });
                          }, 40);
                        }}
                        className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#0B1F3A] text-xs font-bold rounded-md flex items-center justify-center gap-1.5"
                      >
                        <span className="px-1 bg-[#DC2626] text-white text-[9px] font-extrabold rounded">PDF</span>
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-500 flex-1 flex flex-col items-center justify-center gap-2">
                  <Receipt className="w-8 h-8 text-slate-300" />
                  <p>Select any student row from the Fee Ledger to inspect or print their Fee Receipt.</p>
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM 4 SUMMARY CARDS (Exact Attachment 2) */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* 1. Fee Collection Summary */}
            <div className="bg-white border border-[#9AB4D4] rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className="bg-[#0B2347] text-white px-3 py-2 flex items-center gap-2 text-xs font-bold">
                <Coins className="w-4 h-4 text-[#F4C44E] shrink-0" />
                <span className="truncate">Fee Collection Summary ({monthBadgeLabel})</span>
              </div>
              <table className="w-full text-[11.5px] border-collapse flex-1">
                <thead className="bg-[#EAF2FC] text-[#0B2347]">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left border-b border-[#CBD8EA]">Particulars</th>
                    <th className="py-1.5 px-2.5 text-right border-b border-[#CBD8EA]">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-1.5 px-2.5 text-slate-700 font-medium">
                      Total Fee ({kpiStats.totalStudents} Students)
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                      {formatInr(kpiStats.expectedSum)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 text-slate-700 font-medium">Amount Collected</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                      {formatInr(kpiStats.collectedSum)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 text-slate-700 font-medium">Pending / Outstanding</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                      {formatInr(kpiStats.outstandingSum)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td className="py-1.5 px-2.5 text-[#0B2347]">Collection (%)</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#0B1F3A]">
                      {kpiStats.collectionPct} %
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 2. Income Summary */}
            <div className="bg-white border border-[#A5DFB3] rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className="bg-[#15803D] text-white px-3 py-2 flex items-center gap-2 text-xs font-bold">
                <TrendingUp className="w-4 h-4 text-[#DCFCE7] shrink-0" />
                <span className="truncate">Income Summary ({monthBadgeLabel})</span>
              </div>
              <table className="w-full text-[11.5px] border-collapse flex-1">
                <thead className="bg-[#ECFDF5] text-[#14532D]">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left border-b border-[#A5DFB3]">Income Head</th>
                    <th className="py-1.5 px-2.5 text-right border-b border-[#A5DFB3]">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {incomesList.slice(0, 3).map((inc: any) => (
                    <tr key={inc.accountId}>
                      <td className="py-1.5 px-2.5 text-slate-700 font-medium truncate max-w-[140px]">
                        {inc.name}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                        {formatInr(inc.closingBalance)}
                      </td>
                    </tr>
                  ))}
                  {incomesList.length === 0 && (
                    <tr>
                      <td colSpan={2} className="py-4 text-center text-slate-400">
                        No income entries yet
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-[#FDE68A] font-extrabold text-[#0B1F3A] border-t border-[#D4A43C]">
                    <td className="py-1.5 px-2.5">Total Income</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                      ₹ {formatInr(totalIncomeAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 3. Expense Summary */}
            <div className="bg-white border border-[#F2B8C9] rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className="bg-[#DC2626] text-white px-3 py-2 flex items-center gap-2 text-xs font-bold">
                <TrendingDown className="w-4 h-4 text-[#FEE2E2] shrink-0" />
                <span className="truncate">Expense Summary ({monthBadgeLabel})</span>
              </div>
              <table className="w-full text-[11.5px] border-collapse flex-1">
                <thead className="bg-[#FEF2F2] text-[#991B1B]">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left border-b border-[#FECACA]">Expense Head</th>
                    <th className="py-1.5 px-2.5 text-right border-b border-[#FECACA]">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {expensesList.slice(0, 4).map((exp: any) => (
                    <tr key={exp.accountId}>
                      <td className="py-1.5 px-2.5 text-slate-700 font-medium truncate max-w-[140px]">
                        {exp.name}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                        {formatInr(exp.closingBalance)}
                      </td>
                    </tr>
                  ))}
                  {expensesList.length === 0 && (
                    <tr>
                      <td colSpan={2} className="py-4 text-center text-slate-400">
                        No expense entries yet
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-[#FDE68A] font-extrabold text-[#0B1F3A] border-t border-[#D4A43C]">
                    <td className="py-1.5 px-2.5">Total Expense</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                      ₹ {formatInr(totalExpenseAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 4. Account Balance */}
            <div className="bg-white border border-[#9AB4D4] rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className="bg-[#0B2347] text-white px-3 py-2 flex items-center gap-2 text-xs font-bold">
                <Landmark className="w-4 h-4 text-[#F4C44E] shrink-0" />
                <span className="truncate">Account Balance</span>
              </div>
              <div className="flex-1 flex flex-col justify-between divide-y divide-slate-200 text-xs">
                <div className="px-3 py-2 flex items-center justify-between bg-white">
                  <span className="font-semibold text-slate-700">Opening Balance</span>
                  <span className="font-mono tabular-nums font-bold text-[#0B1F3A]">
                    ₹ {formatInr(openingCashBalance)}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between bg-[#ECFDF5]">
                  <span className="font-semibold text-[#14532D]">Total Income</span>
                  <span className="font-mono tabular-nums font-bold text-[#15803D]">
                    ₹ {formatInr(totalIncomeAmount)}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between bg-[#FEF2F2]">
                  <span className="font-semibold text-[#991B1B]">Total Expense</span>
                  <span className="font-mono tabular-nums font-bold text-[#DC2626]">
                    ₹ {formatInr(totalExpenseAmount)}
                  </span>
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between bg-[#FDE68A] border-t border-[#D4A43C]">
                  <span className="font-extrabold text-[#0B1F3A] text-xs sm:text-sm">Closing Balance</span>
                  <span className="font-mono tabular-nums font-extrabold text-[#0B1F3A] text-sm sm:text-base">
                    ₹ {formatInr(computedClosingBalance)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* 2. FEE RECEIPT & PAYMENT HISTORY WORKSPACE */}
      {subTab === 'receipt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 bg-white border-2 border-[#0B2347] rounded-xl p-5">
            {activeReceipt ? (
              <>
                <div className="no-print flex flex-wrap justify-between items-center gap-2 mb-3">
                  <span className="text-xs font-bold text-[#0B1F3A]">Official Fee Receipt</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openPrintPreview({
                          title: `Fee Receipt — ${activeReceipt.receiptNo}`,
                          landscape: false,
                          suggestedFileName: `${activeReceipt.receiptNo}.pdf`,
                        })
                      }
                      className="px-3 py-1 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded flex items-center gap-1 hover:bg-[#DCB860]"
                    >
                      <Eye className="w-3.5 h-3.5" /> Print Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPrintPdf({ suggestedFileName: `${activeReceipt.receiptNo}.pdf` })}
                      className="px-3 py-1 bg-[#0B2347] text-white text-xs font-semibold rounded flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print / PDF
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between border-b-2 border-[#C89B3C] pb-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <SchoolCrest size={44} logoData={profile?.logoData} />
                    <div>
                      <h4 className="text-sm font-bold text-[#0B1F3A]">{profile?.schoolName}</h4>
                      <p className="text-[11px] text-slate-600">{profile?.address}</p>
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-bold text-[#A67C24]">FEE RECEIPT</p>
                    <p className="font-mono font-bold">{activeReceipt.receiptNo}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-1.5 text-xs mb-3">
                  <div>
                    Student: <strong>{activeReceipt.studentName}</strong> ({activeReceipt.studentCode})
                  </div>
                  <div>
                    Class: <strong>{activeReceipt.className}-{activeReceipt.sectionName}</strong> (Roll{' '}
                    {activeReceipt.rollNo})
                  </div>
                  <div>
                    Father: <strong>{activeReceipt.fatherName}</strong>
                  </div>
                  <div>
                    Date &amp; Mode:{' '}
                    <strong className="font-mono">
                      {activeReceipt.paymentDate} · {activeReceipt.paymentMode}
                    </strong>
                  </div>
                </div>
                <div className="overflow-x-auto print:overflow-visible mb-3">
                  <table className="w-full text-xs border border-slate-300 border-collapse">
                    <thead className="bg-[#0B2347] text-white">
                      <tr>
                        <th className="py-1.5 px-2 text-center border border-[#355687] w-10">S.No.</th>
                        <th className="py-1.5 px-2 text-left border border-[#355687]">
                          Fee Head ({activeReceipt.monthLabel})
                        </th>
                        <th className="py-1.5 px-2 text-right border border-[#355687]">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeReceiptItems.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-2 text-center font-mono border border-slate-300">{idx + 1}</td>
                          <td className="py-1.5 px-2 border border-slate-300">{it.feeHeadName}</td>
                          <td className="py-1.5 px-2 text-right font-mono border border-slate-300">
                            ₹{formatInr(it.amount)}
                          </td>
                        </tr>
                      ))}
                      {activeReceipt.discountAmount > 0 && (
                        <tr>
                          <td className="py-1.5 px-2 text-center font-mono border border-slate-300">–</td>
                          <td className="py-1.5 px-2 border border-slate-300">Discount / Scholarship</td>
                          <td className="py-1.5 px-2 text-right font-mono border border-slate-300">
                            - ₹{formatInr(activeReceipt.discountAmount)}
                          </td>
                        </tr>
                      )}
                      {activeReceipt.lateFeeAmount > 0 && (
                        <tr>
                          <td className="py-1.5 px-2 text-center font-mono border border-slate-300">+</td>
                          <td className="py-1.5 px-2 border border-slate-300">Late Fee</td>
                          <td className="py-1.5 px-2 text-right font-mono border border-slate-300">
                            + ₹{formatInr(activeReceipt.lateFeeAmount)}
                          </td>
                        </tr>
                      )}
                      <tr className="bg-[#FDE68A] text-[#0B1F3A] font-bold">
                        <td colSpan={2} className="py-1.5 px-2 border border-slate-300">
                          Net Paid ({activeReceipt.status})
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono border border-slate-300">
                          ₹{formatInr(activeReceipt.netPaid)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-between text-[11px] text-slate-600 pt-2">
                  <span>Session: {sessionName}</span>
                  <span>Authorized Cashier / Accountant</span>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 text-center py-8">Select a receipt from Payment History.</p>
            )}
          </div>

          <div className="no-print lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="bg-[#0B2347] text-white px-4 py-2.5 flex justify-between items-center text-xs">
              <span className="font-bold">Payment History ({transactions.length} Receipts)</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCollectModalForStudent(selectedStudentId)}
                  className="px-2.5 py-1 bg-[#F4C44E] text-[#0B1F3A] font-bold rounded flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Collect Fee
                </button>
                <button
                  type="button"
                  onClick={() => exportRowsToExcel(transactions, 'SGTB_Fee_Transactions.xlsx')}
                  className="px-2.5 py-1 bg-white text-[#0B1F3A] font-semibold rounded"
                >
                  Export Excel
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5 text-left">Receipt</th>
                    <th className="py-2 px-2.5 text-left">Student</th>
                    <th className="py-2 px-2.5 text-left">Date</th>
                    <th className="py-2 px-2.5 text-right">Paid</th>
                    <th className="py-2 px-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setActiveReceipt(t)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        activeReceipt?.id === t.id ? 'bg-[#FFF5CC]' : ''
                      }`}
                    >
                      <td className="py-1.5 px-2.5 font-mono">{t.receiptNo}</td>
                      <td className="py-1.5 px-2.5 font-medium">
                        {t.studentName}{' '}
                        <span className="text-[10px] text-slate-500">
                          ({t.className}-{t.sectionName})
                        </span>
                      </td>
                      <td className="py-1.5 px-2.5 font-mono">{t.paymentDate}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold">₹{formatInr(t.netPaid)}</td>
                      <td className="py-1.5 px-2.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveReceipt(t);
                          }}
                          className="text-[#0B1F3A] font-semibold hover:underline"
                        >
                          View
                        </button>
                        {t.status === 'Posted' && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await erpRpc('fees:cancelOrRefund', {
                                  transactionId: t.id,
                                  action: 'Cancelled',
                                  reason: 'Authorized cancellation',
                                });
                                setMsg(`Receipt ${t.receiptNo} cancelled and reversed in accounting.`);
                                await loadFees(searchDraft.classId, searchDraft.sectionId);
                                await loadAccounting();
                              } catch (errCancel: any) {
                                setErr(errCancel.message);
                              }
                            }}
                            className="text-red-700 hover:underline inline-flex items-center gap-0.5"
                          >
                            <RotateCcw className="w-3 h-3" /> Cancel
                          </button>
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

      {/* 3. FEE DEFAULTERS & NOTICE */}
      {subTab === 'defaulters' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="no-print flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Fee Defaulters Register &amp; Notice ({defaulters.length} Students Due)
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportRowsToExcel(defaulters, 'SGTB_Fee_Defaulters.xlsx')}
                className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg"
              >
                Export Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  openPrintPreview({
                    title: 'Fee Defaulters Register & Notice',
                    landscape: false,
                    suggestedFileName: 'SGTB_Fee_Defaulters_Notice.pdf',
                  })
                }
                className="px-3 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button
                type="button"
                onClick={() => exportPrintPdf({ suggestedFileName: 'SGTB_Fee_Defaulters_Notice.pdf' })}
                className="px-3 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Print Notice
              </button>
            </div>
          </div>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-[#0B2347] text-white">
                <tr>
                  <th className="py-2 px-3 text-left">Student ID</th>
                  <th className="py-2 px-3 text-left">Student Name</th>
                  <th className="py-2 px-3 text-left">Father Name</th>
                  <th className="py-2 px-3 text-left">Class</th>
                  <th className="py-2 px-3 text-left">Mobile</th>
                  <th className="py-2 px-3 text-right">Expected</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-right">Balance Due</th>
                  <th className="no-print py-2 px-3 text-center">Collect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {defaulters.map((d) => (
                  <tr key={d.studentId}>
                    <td className="py-2 px-3 font-mono">{d.studentCode}</td>
                    <td className="py-2 px-3 font-semibold">{d.studentName}</td>
                    <td className="py-2 px-3">{d.fatherName}</td>
                    <td className="py-2 px-3">
                      {d.className}-{d.sectionName}
                    </td>
                    <td className="py-2 px-3 font-mono">{d.parentMobile}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">₹{formatInr(d.expectedTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">₹{formatInr(d.totalPaid)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-red-700">
                      ₹{formatInr(d.balanceDue)}
                    </td>
                    <td className="no-print py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => openCollectModalForStudent(d.studentId)}
                        className="px-2 py-1 bg-[#F4C44E] text-[#0B1F3A] font-bold rounded text-[11px]"
                      >
                        Collect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. INCOME & EXPENSE MANAGEMENT TABS */}
      {(subTab === 'income' || subTab === 'expense') && acctReports && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              {subTab === 'income' ? (
                <TrendingUp className="w-4 h-4 text-[#15803D]" />
              ) : (
                <TrendingDown className="w-4 h-4 text-[#DC2626]" />
              )}
              <span>{subTab === 'income' ? 'Record Other Income Voucher' : 'Record Expense Voucher'}</span>
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMsg('');
                setErr('');
                try {
                  const cashOrBankId =
                    masters?.accounts?.find((a: any) => a.accountType === 'Asset')?.id ||
                    masters?.accounts?.[0]?.id ||
                    1;
                  const amt = Number(voucherForm.amount);
                  const res = await erpRpc('accounting:postJournal', {
                    voucherType: subTab === 'income' ? 'Receipt' : 'Payment',
                    entryDate: voucherForm.entryDate,
                    narration: voucherForm.narration,
                    lines:
                      subTab === 'income'
                        ? [
                            { accountId: cashOrBankId, debit: amt, credit: 0, lineNarration: voucherForm.narration },
                            {
                              accountId: Number(voucherForm.creditAccountId),
                              debit: 0,
                              credit: amt,
                              lineNarration: voucherForm.narration,
                            },
                          ]
                        : [
                            {
                              accountId: Number(voucherForm.debitAccountId),
                              debit: amt,
                              credit: 0,
                              lineNarration: voucherForm.narration,
                            },
                            { accountId: cashOrBankId, debit: 0, credit: amt, lineNarration: voucherForm.narration },
                          ],
                  });
                  setMsg(`Voucher ${res.voucherNo} recorded.`);
                  setVoucherForm({ ...voucherForm, narration: '', amount: 0 });
                  await loadAccounting();
                } catch (errV: any) {
                  setErr(errV.message);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold mb-1">
                  {subTab === 'income' ? 'Income Account' : 'Expense Account'}
                </label>
                <select
                  value={subTab === 'income' ? voucherForm.creditAccountId : voucherForm.debitAccountId}
                  onChange={(e) =>
                    setVoucherForm(
                      subTab === 'income'
                        ? { ...voucherForm, creditAccountId: Number(e.target.value) }
                        : { ...voucherForm, debitAccountId: Number(e.target.value) }
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  {(masters?.accounts || [])
                    .filter((a: any) =>
                      subTab === 'income' ? a.accountType === 'Income' : a.accountType === 'Expense'
                    )
                    .map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={voucherForm.entryDate}
                    onChange={(e) => setVoucherForm({ ...voucherForm, entryDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={voucherForm.amount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Narration / Particulars *</label>
                <input
                  required
                  value={voucherForm.narration}
                  onChange={(e) => setVoucherForm({ ...voucherForm, narration: e.target.value })}
                  placeholder={subTab === 'income' ? 'Admission fee / misc receipt...' : 'Electricity, salary, stationery...'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className={`w-full py-2 font-bold text-white rounded-lg ${
                  subTab === 'income' ? 'bg-[#15803D] hover:bg-[#166534]' : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                }`}
              >
                Save {subTab === 'income' ? 'Income' : 'Expense'} Entry
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div
              className={`px-4 py-2.5 text-white text-xs font-bold flex justify-between items-center ${
                subTab === 'income' ? 'bg-[#15803D]' : 'bg-[#DC2626]'
              }`}
            >
              <span>{subTab === 'income' ? 'Income Head Summary' : 'Expense Head Summary'}</span>
              <span className="font-mono">
                Total: ₹{formatInr(subTab === 'income' ? totalIncomeAmount : totalExpenseAmount)}
              </span>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-left">Code</th>
                  <th className="py-2 px-3 text-left">Account Head</th>
                  <th className="py-2 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(subTab === 'income' ? incomesList : expensesList).map((row: any) => (
                  <tr key={row.accountId}>
                    <td className="py-2 px-3 font-mono">{row.code}</td>
                    <td className="py-2 px-3 font-semibold">{row.name}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                      ₹{formatInr(row.closingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. FEE STRUCTURE */}
      {subTab === 'structure' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Class-wise Fee Structure</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <select
              value={structForm.classId}
              onChange={(e) => setStructForm({ ...structForm, classId: Number(e.target.value) })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            >
              {(masters?.classes || []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={structForm.feeHeadId}
              onChange={(e) => setStructForm({ ...structForm, feeHeadId: Number(e.target.value) })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg"
            >
              {(masters?.feeHeads || []).map((fh: any) => (
                <option key={fh.id} value={fh.id}>
                  {fh.name} ({fh.frequency})
                </option>
              ))}
            </select>
            <input
              type="number"
              value={structForm.amount}
              onChange={(e) => setStructForm({ ...structForm, amount: Number(e.target.value) })}
              className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await erpRpc('fees:saveStructure', { ...structForm, sessionId });
                  setMsg('Fee structure updated.');
                  await loadFees(searchDraft.classId, searchDraft.sectionId);
                } catch (e: any) {
                  setErr(e.message);
                }
              }}
              className="px-3 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg"
            >
              Set Fee Amount
            </button>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-left">Class</th>
                  <th className="py-2 px-3 text-left">Fee Head</th>
                  <th className="py-2 px-3 text-left">Frequency</th>
                  <th className="py-2 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {feeStructure.map((fs) => (
                  <tr key={fs.id}>
                    <td className="py-2 px-3 font-semibold">{fs.className}</td>
                    <td className="py-2 px-3">{fs.feeHeadName}</td>
                    <td className="py-2 px-3">{fs.frequency}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                      ₹{formatInr(fs.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. EXAM ELIGIBILITY */}
      {subTab === 'eligibility' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Exam Eligibility &amp; Fee Defaulter Overrides</h3>
              <p className="text-xs text-slate-500">
                Every blocked student displays the exact due reason. Principal/Admin can grant or revoke exam eligibility.
              </p>
            </div>
            <select
              value={eligExamId}
              onChange={(e) => setEligExamId(Number(e.target.value))}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            >
              {(masters?.exams || []).map((ex: any) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                  {ex.applicableClasses && ex.applicableClasses !== 'ALL'
                    ? ` (${getExamScopeLabel(ex.applicableClasses)})`
                    : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-left">Student</th>
                  <th className="py-2 px-3 text-left">Class</th>
                  <th className="py-2 px-3 text-right">Due Balance</th>
                  <th className="py-2 px-3 text-left">Eligibility Status &amp; Reason</th>
                  <th className="py-2 px-3 text-right">Principal Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eligibility.map((el) => (
                  <tr key={el.studentId}>
                    <td className="py-2 px-3 font-semibold">{el.studentName}</td>
                    <td className="py-2 px-3">
                      {el.className}-{el.sectionName}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">₹{formatInr(el.balanceDue)}</td>
                    <td className={`py-2 px-3 font-medium ${el.eligible ? 'text-emerald-700' : 'text-red-700'}`}>
                      {el.eligible ? 'Eligible' : 'Blocked'} — {el.statusReason}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {el.isDefaulter && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await erpRpc('fees:overrideEligibility', {
                                sessionId,
                                examId: eligExamId,
                                studentId: el.studentId,
                                dueAmount: el.balanceDue,
                                isApproved: !el.overrideApproved,
                                reason: !el.overrideApproved ? 'Approved by Principal Office' : 'Override revoked',
                              });
                              const updated = await erpRpc('fees:eligibility', { sessionId, examId: eligExamId });
                              setEligibility(updated);
                            } catch (e: any) {
                              setErr(e.message);
                            }
                          }}
                          className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3 h-3" /> {el.overrideApproved ? 'Revoke' : 'Approve'}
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

      {/* 7. POST DOUBLE-ENTRY VOUCHER */}
      {subTab === 'voucher' && (
        <form onSubmit={handlePostVoucher} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 max-w-2xl space-y-4 text-xs">
          <h3 className="text-base font-bold text-[#0B1F3A]">Post Double-Entry Accounting Voucher</h3>
          <p className="text-slate-500">
            Every entry enforces balanced Debit = Credit before posting to Daybook, Cashbook, and Ledger.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Voucher Type</label>
              <select
                value={voucherForm.voucherType}
                onChange={(e) => setVoucherForm({ ...voucherForm, voucherType: e.target.value as any })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="Payment">Payment (Expense)</option>
                <option value="Receipt">Receipt (Other Income)</option>
                <option value="Journal">Journal Voucher</option>
                <option value="Contra">Contra (Cash/Bank)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Date</label>
              <input
                type="date"
                required
                value={voucherForm.entryDate}
                onChange={(e) => setVoucherForm({ ...voucherForm, entryDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Debit Account (Dr.)</label>
              <select
                value={voucherForm.debitAccountId}
                onChange={(e) => setVoucherForm({ ...voucherForm, debitAccountId: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {(masters?.accounts || []).map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} ({a.accountType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Credit Account (Cr.)</label>
              <select
                value={voucherForm.creditAccountId}
                onChange={(e) => setVoucherForm({ ...voucherForm, creditAccountId: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {(masters?.accounts || []).map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} ({a.accountType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Amount (₹)</label>
              <input
                type="number"
                min={1}
                required
                value={voucherForm.amount}
                onChange={(e) => setVoucherForm({ ...voucherForm, amount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Narration *</label>
              <input
                required
                value={voucherForm.narration}
                onChange={(e) => setVoucherForm({ ...voucherForm, narration: e.target.value })}
                placeholder="Voucher narration..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" /> Post Balanced Voucher
          </button>
        </form>
      )}

      {/* 8. ACCOUNTING REPORTS (DAYBOOK, CASHBOOK, LEDGER, REPORTS / TRIAL BALANCE) */}
      {['daybook', 'cashbook', 'ledger', 'reports'].includes(subTab) && acctReports && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs items-center">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              <span>to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
              {subTab === 'ledger' && (
                <select
                  value={ledgerAccountId}
                  onChange={(e) => setLedgerAccountId(Number(e.target.value))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                >
                  {(masters?.accounts || []).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  openPrintPreview({
                    title: `Accounting Report (${subTab.toUpperCase()})`,
                    landscape: false,
                    suggestedFileName: `SGTB_${subTab}.pdf`,
                  })
                }
                className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button
                type="button"
                onClick={() => exportPrintPdf({ suggestedFileName: `SGTB_${subTab}.pdf` })}
                className="px-3.5 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          {subTab === 'daybook' && (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs border border-slate-200">
                <thead className="bg-[#0B2347] text-white">
                  <tr>
                    <th className="py-2 px-2.5 text-left">Date</th>
                    <th className="py-2 px-2.5 text-left">Voucher No</th>
                    <th className="py-2 px-2.5 text-left">Type</th>
                    <th className="py-2 px-2.5 text-left">Account</th>
                    <th className="py-2 px-2.5 text-left">Narration</th>
                    <th className="py-2 px-2.5 text-right">Debit (₹)</th>
                    <th className="py-2 px-2.5 text-right">Credit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {acctReports.daybook.map((d: any, i: number) => (
                    <tr key={i}>
                      <td className="py-1.5 px-2.5 font-mono">{d.entryDate}</td>
                      <td className="py-1.5 px-2.5 font-mono">{d.voucherNo}</td>
                      <td className="py-1.5 px-2.5">{d.voucherType}</td>
                      <td className="py-1.5 px-2.5 font-medium">
                        {d.accountCode} · {d.accountName}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-600">{d.narration}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {d.debit > 0 ? formatInr(d.debit) : ''}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {d.credit > 0 ? formatInr(d.credit) : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'cashbook' && (
            <div className="space-y-3">
              <div className="flex flex-wrap justify-between gap-2 text-xs bg-slate-50 border border-slate-200 p-3 rounded-lg font-mono">
                <span>
                  Opening Cash &amp; Bank: <strong>₹{formatInr(acctReports.cashbook.openingBalance)}</strong>
                </span>
                <span>
                  Closing Cash &amp; Bank:{' '}
                  <strong className="text-[#0B1F3A]">₹{formatInr(acctReports.cashbook.closingBalance)}</strong>
                </span>
              </div>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full text-xs border border-slate-200">
                  <thead className="bg-[#0B2347] text-white">
                    <tr>
                      <th className="py-2 px-2.5 text-left">Date</th>
                      <th className="py-2 px-2.5 text-left">Voucher</th>
                      <th className="py-2 px-2.5 text-left">Account</th>
                      <th className="py-2 px-2.5 text-left">Narration</th>
                      <th className="py-2 px-2.5 text-right">Receipt (₹)</th>
                      <th className="py-2 px-2.5 text-right">Payment (₹)</th>
                      <th className="py-2 px-2.5 text-right">Balance (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {acctReports.cashbook.rows.map((r: any, i: number) => (
                      <tr key={i}>
                        <td className="py-1.5 px-2.5 font-mono">{r.entryDate}</td>
                        <td className="py-1.5 px-2.5 font-mono">{r.voucherNo}</td>
                        <td className="py-1.5 px-2.5">{r.accountName}</td>
                        <td className="py-1.5 px-2.5">{r.narration}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-emerald-700">
                          {r.receiptAmount > 0 ? formatInr(r.receiptAmount) : ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-red-700">
                          {r.paymentAmount > 0 ? formatInr(r.paymentAmount) : ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-bold">{formatInr(r.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'ledger' && (
            <div className="space-y-3">
              {acctReports.ledger.account && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap justify-between gap-2 text-xs">
                  <span>
                    Account:{' '}
                    <strong>
                      {acctReports.ledger.account.code} — {acctReports.ledger.account.name}
                    </strong>
                  </span>
                  <span className="font-mono">
                    Closing Balance: <strong>₹{formatInr(acctReports.ledger.account.closingBalance)}</strong>
                  </span>
                </div>
              )}
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full text-xs border border-slate-200">
                  <thead className="bg-[#0B2347] text-white">
                    <tr>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Voucher No</th>
                      <th className="py-2 px-3 text-left">Narration</th>
                      <th className="py-2 px-3 text-right">Debit (₹)</th>
                      <th className="py-2 px-3 text-right">Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {acctReports.ledger.rows.map((r: any, i: number) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-mono">{r.entryDate}</td>
                        <td className="py-1.5 px-3 font-mono">{r.voucherNo}</td>
                        <td className="py-1.5 px-3">{r.narration}</td>
                        <td className="py-1.5 px-3 text-right font-mono">
                          {r.debit > 0 ? formatInr(r.debit) : ''}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono">
                          {r.credit > 0 ? formatInr(r.credit) : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'reports' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div>
                <h4 className="text-xs font-bold text-[#0B1F3A] uppercase mb-2">Trial Balance</h4>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-xs border border-slate-200">
                    <thead className="bg-[#0B2347] text-white">
                      <tr>
                        <th className="py-1.5 px-2 text-left">Code</th>
                        <th className="py-1.5 px-2 text-left">Account</th>
                        <th className="py-1.5 px-2 text-right">Debit</th>
                        <th className="py-1.5 px-2 text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {acctReports.trialBalance.map((t: any) => (
                        <tr key={t.accountId}>
                          <td className="py-1.5 px-2 font-mono">{t.code}</td>
                          <td className="py-1.5 px-2 font-medium">{t.name}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatInr(t.totalDebit)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatInr(t.totalCredit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#0B1F3A] uppercase mb-2">Income &amp; Expense Statement</h4>
                <div className="border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                  <div>
                    <p className="font-bold text-emerald-800 mb-1">Incomes</p>
                    {incomesList.map((inc: any) => (
                      <div key={inc.accountId} className="flex justify-between py-0.5">
                        <span>{inc.name}</span>
                        <span className="font-mono">₹{formatInr(inc.closingBalance)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-slate-200 pt-2">
                    <p className="font-bold text-red-800 mb-1">Expenses</p>
                    {expensesList.map((exp: any) => (
                      <div key={exp.accountId} className="flex justify-between py-0.5">
                        <span>{exp.name}</span>
                        <span className="font-mono">₹{formatInr(exp.closingBalance)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border-t-2 border-[#0B1F3A] pt-2 flex justify-between font-bold text-[#0B1F3A]">
                    <span>Net Surplus / (Deficit)</span>
                    <span className="font-mono">₹{formatInr(acctReports.incomeExpense.netSurplus)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* COLLECT FEE MODAL */}
      {showCollectModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white border-2 border-[#0B2347] rounded-xl max-w-xl w-full shadow-2xl overflow-hidden my-auto">
            <div className="bg-[#0B2347] text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#F4C44E]" />
                <h4 className="text-sm font-bold">Collect Student Fee &amp; Generate Receipt</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowCollectModal(false)}
                className="p-1 rounded hover:bg-white/10 text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCollectFeeSubmit} className="p-4 sm:p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#0B1F3A] mb-1">Student</label>
                <select
                  value={collectForm.studentId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setCollectForm({ ...collectForm, studentId: id });
                    const stu = feeSummary.find((s) => s.studentId === id);
                    if (stu) {
                      const clsHeads = feeStructure.filter((fs) => fs.classId === stu.classId);
                      const nextMap: Record<number, number> = {};
                      clsHeads.forEach((ch) => {
                        nextMap[ch.feeHeadId] = Number(ch.amount || 0);
                      });
                      if (Object.keys(nextMap).length > 0) setCollectHeadAmounts(nextMap);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  {feeSummary.map((s) => (
                    <option key={s.studentId} value={s.studentId}>
                      Roll {s.rollNo} — {s.studentName} ({s.className}-{s.sectionName}) · Due: ₹{formatInr(s.balanceDue)}
                    </option>
                  ))}
                </select>
              </div>

              {selectedFeeStudent && (
                <div className="p-2.5 bg-[#F8FBFF] border border-[#C6D5E8] rounded-lg flex flex-wrap justify-between gap-2 font-mono tabular-nums">
                  <span>Expected: ₹{formatInr(selectedFeeStudent.expectedTotal)}</span>
                  <span>Paid: ₹{formatInr(selectedFeeStudent.totalPaid)}</span>
                  <span className="font-bold text-red-700">Balance Due: ₹{formatInr(selectedFeeStudent.balanceDue)}</span>
                </div>
              )}

              {/* Fee Heads Breakdown */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-50 px-3 py-1.5 border-b border-slate-200 font-bold text-[#0B2347]">
                  Fee Heads Breakdown
                </div>
                <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                  {(masters?.feeHeads || []).map((fh: any) => (
                    <div key={fh.id} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 truncate">{fh.name}</span>
                      <input
                        type="number"
                        min={0}
                        value={collectHeadAmounts[fh.id] ?? 0}
                        onChange={(e) =>
                          setCollectHeadAmounts({
                            ...collectHeadAmounts,
                            [fh.id]: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={collectForm.paymentDate}
                    onChange={(e) => setCollectForm({ ...collectForm, paymentDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Mode</label>
                  <select
                    value={collectForm.paymentMode}
                    onChange={(e) => setCollectForm({ ...collectForm, paymentMode: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  >
                    {(masters?.meta || [])
                      .filter((m: any) => m.masterType === 'payment_mode')
                      .map((m: any) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Month / Period</label>
                  <input
                    value={collectForm.monthLabel}
                    onChange={(e) => setCollectForm({ ...collectForm, monthLabel: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={collectForm.discountAmount}
                    onChange={(e) => setCollectForm({ ...collectForm, discountAmount: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Late Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={collectForm.lateFeeAmount}
                    onChange={(e) => setCollectForm({ ...collectForm, lateFeeAmount: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ref. / UTR No.</label>
                  <input
                    value={collectForm.referenceNo}
                    onChange={(e) => setCollectForm({ ...collectForm, referenceNo: e.target.value })}
                    placeholder="Optional"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-2.5 bg-[#0B2347] text-white rounded-lg flex justify-between items-center">
                <span className="font-semibold">Net Payable:</span>
                <span className="text-base font-extrabold font-mono tabular-nums text-[#F4C44E]">
                  ₹{formatInr(collectNetPayable)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCollectModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#F4C44E] hover:bg-[#F7D170] text-[#0B1F3A] font-extrabold rounded-lg"
                >
                  Save &amp; Generate Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
