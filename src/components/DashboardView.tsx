import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Grid,
  IndianRupee,
  Layers,
  Minus,
  Printer,
  RefreshCw,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { filterExamsForClass, getExamScopeLabel, pickEquivalentExamId, shortExamCodeLabel } from '../../shared/config/exams';
import { isModuleAllowedForUser } from '../../shared/config/modules';
import { AuthUser } from '../../shared/types/erp';
import { erpRpc, onDataChanged } from '../services/apiClient';
import {
  AreaLineChart,
  DonutChart,
  HorizontalBarList,
  PerformanceTrendChart,
  StackedCategoryBarChart,
  VerticalBarChart,
} from './Charts';

interface DashboardViewProps {
  masters: any;
  sessionId: number;
  currentUser?: AuthUser | null;
  onNavigate: (moduleId: string, params?: any) => void;
}

const GRADE_COLORS: Record<string, string> = {
  A1: '#16A34A',
  A2: '#1D74E4',
  B1: '#EAB308',
  B2: '#F97316',
  C1: '#8B5CF6',
  C2: '#64748B',
  D: '#EC4899',
  E: '#DC2626',
};

export const DashboardView: React.FC<DashboardViewProps> = ({ masters, sessionId, currentUser, onNavigate }) => {
  const canShow = (mod: string) => isModuleAllowedForUser(mod, currentUser?.role, masters?.moduleConfig);
  const showFees = canShow('fees');
  const showAccounting = canShow('accounting');
  const showAttendance = canShow('attendance');
  const showExams = canShow('exams');
  const [classId, setClassId] = useState<string>('');
  const [sectionId, setSectionId] = useState<string>('');
  const [examId, setExamId] = useState<string>('');
  const [month, setMonth] = useState<string>('2026-12');
  const [fromDate, setFromDate] = useState<string>('2026-04-01');
  const [toDate, setToDate] = useState<string>('2027-03-31');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await erpRpc('dashboard:get', {
        sessionId,
        classId: classId ? Number(classId) : undefined,
        sectionId: sectionId ? Number(sectionId) : undefined,
        examId: examId ? Number(examId) : undefined,
        month,
        fromDate,
        toDate,
      });
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => onDataChanged(() => setLiveTick((t) => t + 1)), []);

  useEffect(() => {
    loadDashboard();
  }, [sessionId, classId, sectionId, examId, month, fromDate, toDate, liveTick]);

  const filteredSections = (masters?.sections || []).filter(
    (s: any) => !classId || s.classId === Number(classId)
  );

  const selectedClassObj = (masters?.classes || []).find((c: any) => String(c.id) === classId) || null;
  const activeExams = (masters?.exams || []).filter((ex: any) => ex.isActive !== 0);
  const availableExams = selectedClassObj ? filterExamsForClass(activeExams, selectedClassObj) : activeExams;

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (classId && activeCls.length > 0 && !activeCls.some((c: any) => String(c.id) === classId)) {
      setClassId('');
      setSectionId('');
      return;
    }
    if (sectionId && !filteredSections.some((s: any) => String(s.id) === sectionId)) {
      setSectionId('');
    }
    if (examId && selectedClassObj && !availableExams.some((ex: any) => String(ex.id) === examId)) {
      const eq = pickEquivalentExamId(Number(examId), activeExams, selectedClassObj);
      setExamId(eq ? String(eq) : '');
    }
  }, [masters, classId]);

  const markNotificationRead = async (id: number) => {
    if (currentUser?.role === 'Principal') return;
    try {
      await erpRpc('notifications:markRead', { id });
      loadDashboard();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const kpis = data?.kpis || {};
  const attPct =
    kpis.totalMarkedToday > 0
      ? Number(((kpis.presentToday / kpis.totalMarkedToday) * 100).toFixed(1))
      : 0;
  const totalClasses = (masters?.classes || []).filter((c: any) => c.isActive !== 0).length;
  const totalSections = (masters?.sections || []).filter((s: any) => s.isActive !== 0).length;
  const totalTeachers = (masters?.teachers || []).filter((t: any) => t.isActive !== 0).length;

  const gradeDonutSegments = (data?.gradeDistribution || []).map((g: any) => ({
    label: g.grade,
    value: Number(g.count || 0),
    color: GRADE_COLORS[g.grade] || '#475569',
  }));

  const attendanceDonutSegments = [
    { label: 'Present', value: Number(kpis.presentToday || 0), color: '#16A34A' },
    { label: 'Absent', value: Number(kpis.absentToday || 0), color: '#DC2626' },
    { label: 'Leave', value: Number(kpis.leaveToday || 0), color: '#EAB308' },
  ];

  return (
    <div className="space-y-4">
      {/* Primary KPI Strip (Matching Reference Layouts 1, 3, 4, 5) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="text-left bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-[#1D74E4] text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-600 truncate">Total Students</p>
            <p className="text-xl font-extrabold text-[#0B1F3A] font-mono tabular-nums">
              {(kpis.totalStudents ?? 0).toLocaleString('en-IN')}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('masters')}
          className="text-left bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-600 truncate">Total Classes</p>
            <p className="text-xl font-extrabold text-[#0B1F3A] font-mono tabular-nums">
              {totalClasses}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('masters')}
          className="text-left bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-[#7C3AED] text-white flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-600 truncate">Total Sections</p>
            <p className="text-xl font-extrabold text-[#0B1F3A] font-mono tabular-nums">
              {totalSections}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('masters')}
          className="text-left bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-lg bg-[#D97706] text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-600 truncate">Total Teachers</p>
            <p className="text-xl font-extrabold text-[#0B1F3A] font-mono tabular-nums">
              {totalTeachers}
            </p>
          </div>
        </button>

        {showFees && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="text-left bg-[#FDF2F8] border border-[#FBCFE8] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-lg bg-[#DB2777] text-white flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-600 truncate">Fee Collected (Mo)</p>
                <p className="text-lg font-extrabold text-[#9D174D] font-mono tabular-nums truncate">
                  ₹{(kpis.monthlyFeeCollection ?? 0).toLocaleString('en-IN')}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('fees', 'defaulters')}
              className="text-left bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 hover:shadow-sm transition-shadow flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-lg bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-600 truncate">Total Fee Dues</p>
                <p className="text-lg font-extrabold text-[#B91C1C] font-mono tabular-nums truncate">
                  ₹{(kpis.totalFeeDues ?? 0).toLocaleString('en-IN')}
                </p>
              </div>
            </button>
          </>
        )}
      </div>

      {/* Secondary Finance & Academic Strip (Matching Reference Layout 5) */}
      {(showAccounting || showAttendance || showExams) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {showAccounting && (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 truncate">Total Income (YTD)</p>
                  <p className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                    ₹{(kpis.totalIncome ?? 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <TrendingUp className="w-5 h-5 text-emerald-600 shrink-0" />
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 truncate">Total Expenses (YTD)</p>
                  <p className="text-base font-bold text-rose-700 font-mono tabular-nums mt-0.5">
                    ₹{(kpis.totalExpenses ?? 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <Wallet className="w-5 h-5 text-rose-600 shrink-0" />
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 truncate">Net Cash & Bank</p>
                  <p className="text-base font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                    ₹{(kpis.netCashBalance ?? 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <IndianRupee className="w-5 h-5 text-[#1D74E4] shrink-0" />
              </div>
            </>
          )}

          {showAttendance && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 truncate">
                  Attendance ({kpis.attendanceDate || 'Latest'})
                </p>
                <p className="text-base font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                  {kpis.presentToday ?? 0}/{kpis.totalMarkedToday ?? 0} ({attPct.toFixed(1)}%)
                </p>
              </div>
              <ClipboardCheck className="w-5 h-5 text-teal-600 shrink-0" />
            </div>
          )}

          {showExams && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-2 col-span-2 sm:col-span-1">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 truncate">Overall Pass %</p>
                <p className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                  {Number(kpis.overallPassPercentage ?? 0).toFixed(1)}%
                </p>
              </div>
              <Award className="w-5 h-5 text-[#C89B3C] shrink-0" />
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-end gap-3 justify-between">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 flex-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Class</label>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId('');
              }}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Classes</option>
              {(masters?.classes || []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Section</label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Sections</option>
              {filteredSections.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.className} - {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Examination</label>
            <select
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Default (Half Yearly)</option>
              {availableExams.map((ex: any) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                  {!selectedClassObj && ex.applicableClasses && ex.applicableClasses !== 'ALL'
                    ? ` · ${getExamScopeLabel(ex.applicableClasses)}`
                    : ''}{' '}
                  ({ex.weightage}%)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Month</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>
        <button
          onClick={loadDashboard}
          className="px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      {/* Charts Row 1: Class-wise Student Strength, Fee Collection Trend, Result Overview Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`${showFees || showExams ? 'lg:col-span-4' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-xl p-4`}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#1D74E4]" />
              <span>Student Strength (Class-wise)</span>
            </h3>
            <span className="text-[11px] text-slate-500">Active</span>
          </div>
          <VerticalBarChart
            height={185}
            primaryColor="#1D74E4"
            data={(data?.classCounts || []).map((c: any) => ({
              label: c.code,
              value: c.studentCount,
            }))}
          />
        </div>

        {showFees && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#16A34A]" />
                <span>Fee Collection Trend (Monthly)</span>
              </h3>
              <span className="text-[11px] text-slate-500">Amount (₹)</span>
            </div>
            <AreaLineChart
              height={185}
              strokeColor="#16A34A"
              fillColor="#22C55E"
              valuePrefix="₹"
              data={(data?.feeTrend || []).map((f: any) => ({
                label: f.month.slice(5),
                value: Math.round(f.collected),
              }))}
            />
          </div>
        )}

        {showExams && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#0B1F3A]" />
                <span>Result Overview &amp; Grade Mix</span>
              </h3>
              <span className="text-[11px] text-slate-500">CBSE Scale</span>
            </div>
            <DonutChart
              segments={gradeDonutSegments}
              centerTitle={`${Number(kpis.overallPassPercentage ?? 0).toFixed(1)}%`}
              centerSubtitle="Pass Rate"
              emptyText="No graded marks for selection"
            />
          </div>
        )}
      </div>

      {/* Charts Row 2: Income vs Expenses, Attendance Donut, Class-wise Performance */}
      {(showAccounting || showAttendance || showExams) && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {showAccounting && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Income vs Expenses (Session)</h3>
              {showFees && (
                <span className="text-[11px] font-mono font-semibold text-emerald-700">
                  Today Fee: ₹{(kpis.feeCollectionToday ?? 0).toLocaleString('en-IN')}
                </span>
              )}
            </div>
            <VerticalBarChart
              height={175}
              primaryColor="#16A34A"
              valuePrefix="₹"
              data={[
                { label: 'Income', value: Math.round(kpis.totalIncome || 0) },
                { label: 'Expenses', value: Math.round(kpis.totalExpenses || 0) },
                {
                  label: 'Surplus',
                  value: Math.max(0, Math.round((kpis.totalIncome || 0) - (kpis.totalExpenses || 0))),
                },
              ]}
            />
          </div>
        )}

        {showAttendance && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Attendance Overview ({kpis.attendanceDate || 'Today'})</h3>
              <button onClick={() => onNavigate('attendance')} className="text-[11px] font-semibold text-[#1D74E4] hover:underline">
                Mark →
              </button>
            </div>
            <DonutChart
              segments={attendanceDonutSegments}
              centerTitle={`${attPct.toFixed(1)}%`}
              centerSubtitle="Present"
              emptyText="No attendance marked yet"
            />
          </div>
        )}

        {showExams && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Class-wise Exam Average</h3>
              <button onClick={() => onNavigate('merit')} className="text-[11px] font-semibold text-[#1D74E4] hover:underline">
                Analysis →
              </button>
            </div>
            <HorizontalBarList
              suffix="%"
              data={(data?.classWisePerformance || []).map((cp: any) => ({
                label: cp.className,
                value: cp.avgPct || 0,
                maxValue: 100,
                subLabel: `${cp.studentsAssessed} stu`,
                color: (cp.avgPct || 0) >= 60 ? '#1D74E4' : '#D97706',
              }))}
            />
          </div>
        )}
      </div>
      )}

      {/* Whole-School Performance Trend Graph (Increase / Decrease vs Previous Exam) */}
      {showExams && (() => {
        const trendSeries: any[] = data?.schoolPerformanceTrend || [];
        const summary = data?.schoolPerformanceSummary || null;
        const status: string = summary?.trendStatus || 'insufficient';
        const delta = summary?.deltaAvgPct;
        const passDelta = summary?.deltaPassPct;
        const overallDelta = summary?.overallDeltaFromFirst;

        const scopeTitle = selectedClassObj
          ? `${selectedClassObj.name} — Performance Trend`
          : 'Whole-School Performance Trend';

        const verdictConfig =
          status === 'increased'
            ? {
                wrap: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                iconWrap: 'bg-emerald-600 text-white',
                Icon: ArrowUpRight,
                headline: `Performance Increased (+${Number(delta || 0).toFixed(1)}%)`,
                detail: `${summary.previousExamName} (${Number(summary.previousAvgPct || 0).toFixed(1)}%) → ${summary.latestExamName} (${Number(summary.latestAvgPct || 0).toFixed(1)}%)`,
              }
            : status === 'decreased'
              ? {
                  wrap: 'bg-red-50 border-red-200 text-red-900',
                  iconWrap: 'bg-red-600 text-white',
                  Icon: ArrowDownRight,
                  headline: `Performance Decreased (${Number(delta || 0).toFixed(1)}%)`,
                  detail: `${summary.previousExamName} (${Number(summary.previousAvgPct || 0).toFixed(1)}%) → ${summary.latestExamName} (${Number(summary.latestAvgPct || 0).toFixed(1)}%)`,
                }
              : status === 'unchanged'
                ? {
                    wrap: 'bg-slate-50 border-slate-200 text-slate-900',
                    iconWrap: 'bg-slate-600 text-white',
                    Icon: Minus,
                    headline: 'Performance Unchanged (0.0%)',
                    detail: `${summary.previousExamName} (${Number(summary.previousAvgPct || 0).toFixed(1)}%) → ${summary.latestExamName} (${Number(summary.latestAvgPct || 0).toFixed(1)}%)`,
                  }
                : {
                    wrap: 'bg-amber-50/70 border-amber-200 text-amber-950',
                    iconWrap: 'bg-amber-600 text-white',
                    Icon: TrendingUp,
                    headline:
                      summary?.conductedExamsCount === 1
                        ? `Baseline Recorded (${Number(summary.latestAvgPct || 0).toFixed(1)}%)`
                        : 'Waiting for Exam Comparison Data',
                    detail:
                      summary?.conductedExamsCount === 1
                        ? `Marks entered for ${summary.latestExamName}. Enter marks for the next exam to see increase or decrease.`
                        : 'Enter marks for at least two examinations to track whole-school improvement or decline.',
                  };

        const VerdictIcon = verdictConfig.Icon;

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-[#1D74E4]" />
                  <span>{scopeTitle} (Exam-by-Exam Graph)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Nur–IX &amp; XI: UT-I, Half Yearly, UT-II, Annual · Class 10 &amp; 12: UT-I, Half Yearly, Preboard I (80 Th + 20 Pr), Preboard II (80 Th + 20 Pr)
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  Enter Marks
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('merit')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#132D52]"
                >
                  Compare Exams →
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* Explicit Increase / Decrease Verdict Bar */}
              <div className={`rounded-xl border px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 ${verdictConfig.wrap}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${verdictConfig.iconWrap}`}>
                    <VerdictIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-tight font-mono tabular-nums">
                      {verdictConfig.headline}
                    </p>
                    <p className="text-[11px] opacity-85 mt-0.5 leading-snug">
                      {verdictConfig.detail}
                    </p>
                  </div>
                </div>

                {summary && summary.conductedExamsCount > 0 && (
                  <div className="flex flex-wrap items-center gap-4 text-xs shrink-0">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide opacity-70 font-semibold">Latest Avg</p>
                      <p className="font-bold font-mono tabular-nums text-sm">
                        {Number(summary.latestAvgPct || 0).toFixed(1)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide opacity-70 font-semibold">Latest Pass %</p>
                      <p className="font-bold font-mono tabular-nums text-sm">
                        {Number(summary.latestPassPct || 0).toFixed(1)}%
                        {passDelta !== null && passDelta !== undefined && (
                          <span className={`ml-1 text-[11px] ${passDelta > 0 ? 'text-emerald-700' : passDelta < 0 ? 'text-red-700' : 'text-slate-600'}`}>
                            ({passDelta > 0 ? `+${Number(passDelta).toFixed(1)}` : Number(passDelta).toFixed(1)}%)
                          </span>
                        )}
                      </p>
                    </div>
                    {overallDelta !== null && overallDelta !== undefined && summary.conductedExamsCount >= 3 && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wide opacity-70 font-semibold">
                          vs {summary.firstExamName}
                        </p>
                        <p className={`font-bold font-mono tabular-nums text-sm ${overallDelta > 0 ? 'text-emerald-700' : overallDelta < 0 ? 'text-red-700' : ''}`}>
                          {overallDelta > 0 ? `▲ +${Number(overallDelta).toFixed(1)}%` : overallDelta < 0 ? `▼ ${Number(overallDelta).toFixed(1)}%` : '0.0%'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Trend Graph */}
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/30">
                <PerformanceTrendChart
                  height={238}
                  data={trendSeries.map((pt: any) => ({
                    label: pt.examName,
                    subLabel: shortExamCodeLabel(pt.examCode || ''),
                    averagePct: pt.averagePct,
                    passPct: pt.passPct,
                    diffFromPrev: pt.diffFromPrev,
                    studentsCount: pt.studentsCount,
                  }))}
                  emptyText="No examination marks recorded yet to draw the whole-school performance graph."
                  emptyActionLabel="Enter Exam Marks"
                  onEmptyAction={() => onNavigate('exams')}
                />
              </div>

              {/* Compact Stage Metrics Strip */}
              {trendSeries.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {trendSeries.map((pt: any) => {
                    const hasAvg = pt.averagePct !== null && pt.averagePct !== undefined;
                    const diff = pt.diffFromPrev;
                    return (
                      <div key={pt.stageKey || pt.examCode} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#0B1F3A] leading-tight">{pt.examName}</p>
                          {diff !== null && diff !== undefined ? (
                            <span
                              className={`text-[10px] font-mono tabular-nums font-bold whitespace-nowrap ${
                                diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-red-700' : 'text-slate-600'
                              }`}
                            >
                              {diff > 0 ? `▲ +${Number(diff).toFixed(1)}%` : diff < 0 ? `▼ ${Number(diff).toFixed(1)}%` : '0.0%'}
                            </span>
                          ) : hasAvg ? (
                            <span className="text-[10px] font-semibold text-slate-500">Base</span>
                          ) : (
                            <span className="text-[10px] text-slate-400">Pending</span>
                          )}
                        </div>
                        <p className="text-lg font-extrabold text-[#0B1F3A] font-mono tabular-nums mt-1">
                          {hasAvg ? `${Number(pt.averagePct).toFixed(1)}%` : '—'}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          {hasAvg
                            ? `Pass: ${pt.passPct !== null && pt.passPct !== undefined ? `${Number(pt.passPct).toFixed(1)}%` : '—'} · ${pt.studentsCount || 0} stu`
                            : 'No marks entered'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* School Result Analysis: Student Categories (Classwise) with Graph & Examwise Avg Difference */}
      {showExams && (() => {
        const cats = data?.resultCategories || { below33: 0, range33to60: 0, range60to75: 0, above75: 0, total: 0 };
        const catTotal = Math.max(1, Number(cats.total || 0));
        const pctShare = (n: number) => (cats.total > 0 ? ((n / catTotal) * 100).toFixed(1) : '0.0');
        const catRows: any[] = data?.resultCategoriesByClass || [];
        const examTrend: any[] = data?.examAverageTrend || [];

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-[#1D74E4]" />
                  <span>School Result Analysis — Classwise Categories &amp; Exam Comparison</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  0.0%–32.9%, 33.0%–60.0%, 60.1%–74.9%, 75.0%–100.0% ({cats.below33 + cats.range33to60 + cats.range60to75 + cats.above75} = {cats.totalStudents || cats.total || 0} students{cats.pending > 0 ? `, ${cats.pending} pending` : ''})
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('merit', 'blank_slip')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  Blank Marks Slip
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('merit')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#132D52]"
                >
                  Full Analysis →
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* 4 Category Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-red-800">Below 33%</p>
                    <p className="text-xl font-extrabold text-red-700 font-mono tabular-nums mt-0.5">
                      {cats.below33 ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-red-600">Slow Learners</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-red-700 bg-white/80 px-2 py-1 rounded border border-red-200">
                    {pctShare(cats.below33 ?? 0)}%
                  </span>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-amber-900">33.0% – 60.0%</p>
                    <p className="text-xl font-extrabold text-amber-700 font-mono tabular-nums mt-0.5">
                      {cats.range33to60 ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-amber-700">Average Band</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-amber-800 bg-white/80 px-2 py-1 rounded border border-amber-200">
                    {pctShare(cats.range33to60 ?? 0)}%
                  </span>
                </div>

                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-blue-900">60.1% – 74.9%</p>
                    <p className="text-xl font-extrabold text-blue-700 font-mono tabular-nums mt-0.5">
                      {cats.range60to75 ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-blue-700">First Division</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-blue-800 bg-white/80 px-2 py-1 rounded border border-blue-200">
                    {pctShare(cats.range60to75 ?? 0)}%
                  </span>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-emerald-900">75.0% &amp; Above</p>
                    <p className="text-xl font-extrabold text-emerald-700 font-mono tabular-nums mt-0.5">
                      {cats.above75 ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-700">Distinction</p>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-800 bg-white/80 px-2 py-1 rounded border border-emerald-200">
                    {pctShare(cats.above75 ?? 0)}%
                  </span>
                </div>
              </div>

              {/* Graph + Examwise Average Difference */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-8 border border-slate-200 rounded-lg p-3.5 bg-slate-50/30">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-[#0B1F3A]">Classwise Student Category Graph</h4>
                    <span className="text-[11px] text-slate-500">Count (Avg %)</span>
                  </div>
                  <StackedCategoryBarChart
                    height={215}
                    data={catRows.map((c: any) => ({
                      label: c.className,
                      below33: Number(c.below33 || 0),
                      range33to60: Number(c.range33to60 || 0),
                      range60to75: Number(c.range60to75 || 0),
                      above75: Number(c.above75 || 0),
                      total: Number(c.total || 0),
                      averagePct: Number(c.averagePct || 0),
                    }))}
                  />
                </div>

                <div className="lg:col-span-4 border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col">
                  <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#0B1F3A]">Exam-wise Avg % &amp; Difference</h4>
                    <span className="text-[10px] text-slate-500">vs Previous</span>
                  </div>
                  <div className="overflow-x-auto flex-1">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3 text-left font-semibold">Exam</th>
                          <th className="py-2 px-2 text-right font-semibold">Avg %</th>
                          <th className="py-2 px-3 text-right font-semibold">Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {examTrend.map((ex: any) => {
                          const diff = ex.diffFromPrev;
                          return (
                            <tr key={ex.examId} className="hover:bg-slate-50">
                              <td className="py-2 px-3">
                                <p className="font-semibold text-slate-900">{ex.examName}</p>
                                <p className="text-[10px] text-slate-500">
                                  {ex.studentsCount} students
                                  {ex.applicableClasses && ex.applicableClasses !== 'ALL'
                                    ? ` · ${getExamScopeLabel(ex.applicableClasses)}`
                                    : ''}
                                </p>
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                                {ex.averagePct !== null && ex.averagePct !== undefined ? `${Number(ex.averagePct).toFixed(1)}%` : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                                {diff === null || diff === undefined ? (
                                  <span className="text-slate-400">—</span>
                                ) : diff > 0 ? (
                                  <span className="text-emerald-700">+{Number(diff).toFixed(1)}%</span>
                                ) : diff < 0 ? (
                                  <span className="text-red-700">{Number(diff).toFixed(1)}%</span>
                                ) : (
                                  <span className="text-slate-600">0.0%</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {examTrend.length === 0 && (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-slate-500">
                              No exam records available.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Classwise Category Breakdown Table */}
              {catRows.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th className="py-2 px-3 text-left font-semibold">Class</th>
                        <th className="py-2 px-2.5 text-center font-semibold">Assessed</th>
                        <th className="py-2 px-2.5 text-center font-semibold bg-red-800/80">Below 33%</th>
                        <th className="py-2 px-2.5 text-center font-semibold bg-amber-700/80">33.0–60.0%</th>
                        <th className="py-2 px-2.5 text-center font-semibold bg-blue-800/80">60.1–74.9%</th>
                        <th className="py-2 px-2.5 text-center font-semibold bg-emerald-800/80">75.0%+</th>
                        <th className="py-2 px-2.5 text-center font-semibold bg-[#163661]">Total</th>
                        <th className="py-2 px-3 text-right font-semibold">Avg %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {catRows.map((row: any, idx: number) => {
                        const rowSum = Number(row.below33 || 0) + Number(row.range33to60 || 0) + Number(row.range60to75 || 0) + Number(row.above75 || 0);
                        return (
                          <tr key={row.className} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="py-1.5 px-3 font-semibold text-[#0B1F3A]">{row.className}</td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums font-semibold">
                              {row.totalStudents ?? row.total}
                              {row.pending > 0 && <span className="ml-1 text-[10px] text-amber-700">({row.pending} P)</span>}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-red-700 font-bold">{row.below33}</td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-amber-800 font-semibold">{row.range33to60}</td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-blue-700 font-semibold">{row.range60to75}</td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-emerald-700 font-bold">{row.above75}</td>
                            <td className="py-1.5 px-2.5 text-center font-mono tabular-nums font-bold text-[#0B1F3A] bg-slate-50">{rowSum}</td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                              {Number(row.averagePct || 0).toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-[#FFF8DB] font-bold border-t-2 border-slate-300">
                        <td className="py-2 px-3 text-[#0B1F3A]">School Total</td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums">
                          {cats.totalStudents || cats.total}
                          {cats.pending > 0 && <span className="ml-1 text-[10px] text-amber-800">({cats.pending} P)</span>}
                        </td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-red-800">{cats.below33}</td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-amber-900">{cats.range33to60}</td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-blue-900">{cats.range60to75}</td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-emerald-900">{cats.above75}</td>
                        <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[#0B1F3A]">
                          {Number(cats.below33 || 0) + Number(cats.range33to60 || 0) + Number(cats.range60to75 || 0) + Number(cats.above75 || 0)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#0B1F3A]">
                          {catRows.length > 0 && cats.total > 0
                            ? `${(
                                catRows.reduce((s: number, r: any) => s + Number(r.averagePct || 0) * Number(r.total || 0), 0) /
                                cats.total
                              ).toFixed(1)}%`
                            : '0.0%'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Lower Row: Top 10 Students, Weak Students Alert & Subject Failure, Upcoming Exams + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#C89B3C]" />
              <span>Top 10 Students</span>
            </h3>
            <button
              onClick={() => onNavigate('merit')}
              className="text-xs font-semibold text-[#1D74E4] hover:underline"
            >
              View All →
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-2.5 text-left font-semibold">#</th>
                  <th className="py-2 px-2.5 text-left font-semibold">Roll</th>
                  <th className="py-2 px-2.5 text-left font-semibold">Student Name</th>
                  <th className="py-2 px-2.5 text-left font-semibold">Class</th>
                  <th className="py-2 px-2.5 text-right font-semibold">%</th>
                  <th className="py-2 px-2.5 text-center font-semibold">Grd</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.top10Students || []).map((s: any, idx: number) => (
                  <tr key={s.studentId} className="hover:bg-slate-50">
                    <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-700">{s.rollNo}</td>
                    <td className="py-1.5 px-2.5 font-semibold text-slate-900 truncate max-w-[120px]">
                      {s.studentName}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                      {s.className}-{s.sectionName}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                      {Number(s.percentage || 0).toFixed(1)}%
                    </td>
                    <td className="py-1.5 px-2.5 text-center font-bold text-emerald-700">{s.grade}</td>
                  </tr>
                ))}
                {(!data?.top10Students || data.top10Students.length === 0) && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No exam marks available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span>Weak Students Alert</span>
            </h3>
            <button
              onClick={() => onNavigate('remedial')}
              className="text-xs font-semibold text-red-700 hover:underline"
            >
              Remedial →
            </button>
          </div>
          <div className="p-3 space-y-3 flex-1">
            <div className="overflow-x-auto max-h-48 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2 text-left font-semibold">Student</th>
                    <th className="py-1.5 px-2 text-left font-semibold">Class</th>
                    <th className="py-1.5 px-2 text-right font-semibold">%</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Fails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.weakStudents || []).slice(0, 6).map((w: any) => (
                    <tr key={w.studentId}>
                      <td className="py-1.5 px-2 font-medium text-slate-900">{w.studentName}</td>
                      <td className="py-1.5 px-2 text-slate-600">{w.className}-{w.sectionName}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-red-700 font-bold">
                        {Number(w.percentage || 0).toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">{w.failedSubjects}</td>
                    </tr>
                  ))}
                  {(!data?.weakStudents || data.weakStudents.length === 0) && (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500">
                        No weak student alerts triggered.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-200 pt-2.5">
              <p className="text-[11px] font-bold text-slate-700 mb-2">Subject-wise Failure Analysis</p>
              <HorizontalBarList
                data={(data?.subjectFailureAnalysis || []).slice(0, 3).map((sf: any) => ({
                  label: sf.subjectName,
                  value: sf.failedCount,
                  maxValue: Math.max(1, sf.appeared),
                  subLabel: `Avg ${Number(sf.avgPct ?? 0).toFixed(1)}%`,
                  color: sf.failedCount > 0 ? '#DC2626' : '#16A34A',
                }))}
                suffix=" fails"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#1D74E4]" />
                <span>Upcoming Exams</span>
              </h3>
              <button onClick={() => onNavigate('exams')} className="text-xs font-semibold text-[#1D74E4] hover:underline">
                Manage →
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {(data?.upcomingExams || []).slice(0, 4).map((ex: any) => (
                <div key={ex.id} className="px-4 py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{ex.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {ex.examDate || 'Scheduled'} · Weightage {ex.weightage}%
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      ex.isApproved ? 'text-emerald-700' : ex.isLocked ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  >
                    {ex.isApproved ? 'Approved' : ex.isLocked ? 'Locked' : 'Open'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50/70">
              <Bell className="w-4 h-4 text-[#C89B3C]" />
              <h3 className="text-sm font-bold text-[#0B1F3A]">Important Notifications</h3>
            </div>
            <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
              {(data?.notifications || []).slice(0, 5).map((n: any) => (
                <div key={n.id} className="px-4 py-2.5 text-xs flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {n.title} · <span className="text-slate-500 font-normal">{n.category}</span>
                    </p>
                    <p className="text-slate-600 mt-0.5 leading-snug">{n.message}</p>
                  </div>
                  {!n.isRead && currentUser?.role !== 'Principal' && (
                    <button
                      onClick={() => markNotificationRead(n.id)}
                      title="Mark as read"
                      className="text-slate-400 hover:text-emerald-700 shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Quick Actions Strip (Matching Reference Layouts 1, 3, 4, 5) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">Quick Actions</h3>
          <span className="text-[11px] text-slate-500">Direct module shortcuts</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          {[
            { label: 'Add Student', mod: 'students', icon: UserPlus, color: 'text-blue-600 bg-blue-50' },
            { label: 'Collect Fee', mod: 'fees', icon: IndianRupee, color: 'text-amber-600 bg-amber-50' },
            { label: 'Enter Marks', mod: 'exams', icon: BookOpen, color: 'text-indigo-600 bg-indigo-50' },
            { label: 'Report Card', mod: 'report_card', icon: FileText, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'Cumulative', mod: 'cumulative', icon: FileSpreadsheet, color: 'text-sky-600 bg-sky-50' },
            { label: 'Timetable', mod: 'timetable', icon: Calendar, color: 'text-rose-600 bg-rose-50' },
            { label: 'Seating Plan', mod: 'seating', icon: Grid, color: 'text-purple-600 bg-purple-50' },
            { label: 'Admit Card', mod: 'admit_cards', sub: 'admit_cards', icon: ClipboardCheck, color: 'text-cyan-600 bg-cyan-50' },
            { label: 'Fee Defaulters', mod: 'fees', sub: 'defaulters', icon: AlertTriangle, color: 'text-red-600 bg-red-50' },
            { label: 'Backup', mod: 'backup', icon: Database, color: 'text-teal-600 bg-teal-50' },
          ]
            .filter((qa) => canShow(qa.mod))
            .map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={() => onNavigate(qa.mod, qa.sub)}
                className="flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-[#FBF4E2] hover:border-[#C89B3C] transition-colors text-center"
              >
                <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${qa.color}`}>
                  <Icon className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-[#0B1F3A] whitespace-nowrap">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Transactions & Section Strength Quick Summary */}
      <div className={`grid grid-cols-1 ${showFees ? 'lg:grid-cols-2' : ''} gap-4`}>
        {showFees && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Recent Fee Receipts</h3>
              <button onClick={() => onNavigate('fees')} className="text-xs font-semibold text-[#1D74E4] hover:underline">
                Collect Fee →
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {(data?.recentTransactions || []).slice(0, 5).map((t: any) => (
                <div key={t.id} className="px-4 py-2 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{t.studentName}</p>
                    <p className="text-[11px] text-slate-500">
                      {t.receiptNo} · {t.className} · {t.paymentMode}
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <p className="font-mono tabular-nums font-bold text-emerald-700">
                      ₹{Number(t.netPaid).toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">{t.paymentDate}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Section-wise Student Count</h3>
            {canShow('reports') && (
              <button onClick={() => onNavigate('reports')} className="text-xs font-semibold text-[#1D74E4] hover:underline flex items-center gap-1">
                <Printer className="w-3.5 h-3.5" /> Print Center
              </button>
            )}
          </div>
          <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(data?.sectionCounts || []).slice(0, 12).map((sc: any) => (
              <div key={sc.sectionId} className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200/70 rounded-lg">
                <span className="font-medium text-slate-700">{sc.className}-{sc.sectionName}</span>
                <span className="font-mono tabular-nums font-bold text-[#0B1F3A]">{sc.studentCount}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
