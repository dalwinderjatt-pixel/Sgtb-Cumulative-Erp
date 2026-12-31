import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  CheckCircle,
  Download,
  Eye,
  Lock,
  Minus,
  Printer,
  ShieldCheck,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import { getExamScopeLabel, shortExamCodeLabel } from '../../shared/config/exams';
import { DEFAULT_PRINCIPAL_PORTAL_OPTIONS } from '../../shared/config/modules';
import { AuthUser } from '../../shared/types/erp';
import { erpRpc, onDataChanged } from '../services/apiClient';
import { exportPrintPdf, exportRowsToExcel, openPrintPreview } from '../utils/excel';
import { HorizontalBarList, PerformanceTrendChart } from './Charts';
import { SchoolCrest } from './SchoolCrest';
import principalAvatar from '../assets/images/principal_avatar_1798351863695.jpg';

interface PrincipalDashboardProps {
  masters: any;
  sessionId: number;
  currentUser: AuthUser;
  initialTab?: 'overview' | 'approvals' | 'teachers' | 'report';
  navTick?: number;
  onRefreshMasters: () => void;
  onOpenStudentProgress: (studentId: number) => void;
}

export const PrincipalDashboardView: React.FC<PrincipalDashboardProps> = ({
  masters,
  sessionId,
  currentUser,
  initialTab = 'overview',
  navTick = 0,
  onRefreshMasters,
  onOpenStudentProgress,
}) => {
  const [selectedExamId, setSelectedExamId] = useState<number>(
    masters?.exams?.find((e: any) => e.code === 'HY')?.id || masters?.exams?.[0]?.id || 0
  );
  const [dash, setDash] = useState<any>(null);
  const [analysis, setAnalysis] = useState<any>(null);
  const [eligibility, setEligibility] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'approvals' | 'teachers' | 'report'>(initialTab);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, navTick]);

  const portalOpts = {
    ...DEFAULT_PRINCIPAL_PORTAL_OPTIONS,
    ...(masters?.moduleConfig?.principalPortalOptions || {}),
  };

  useEffect(() => {
    if (activeTab === 'approvals' && !portalOpts.showApprovals) setActiveTab('overview');
    if (activeTab === 'teachers' && !portalOpts.showTeachers) setActiveTab('overview');
    if (activeTab === 'report' && !portalOpts.showReport) setActiveTab('overview');
  }, [activeTab, portalOpts.showApprovals, portalOpts.showTeachers, portalOpts.showReport]);

  const loadData = async () => {
    setError('');
    try {
      const [d, a, el] = await Promise.all([
        erpRpc('dashboard:get', { sessionId, examId: selectedExamId }),
        erpRpc('results:meritAndAnalysis', { sessionId, examId: selectedExamId, weakThreshold: 33 }),
        selectedExamId && portalOpts.showApprovals
          ? erpRpc('fees:eligibility', { sessionId, examId: selectedExamId })
          : Promise.resolve([]),
      ]);
      setDash(d);
      setAnalysis(a);
      setEligibility(el);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => onDataChanged(() => setLiveTick((t) => t + 1)), []);

  useEffect(() => {
    if (selectedExamId) loadData();
  }, [sessionId, selectedExamId, liveTick]);

  const handleExportPrincipalExcel = () => {
    if (!analysis) return;
    exportRowsToExcel(
      analysis.classPerformance.map((cp: any) => ({
        Class: cp.className,
        Total_Students: cp.totalStudents,
        Passed: cp.passedCount,
        Failed: cp.failedCount,
        Pass_Percentage: cp.passPercentage,
        Class_Average_Pct: cp.averagePercentage,
        Topper: cp.topStudent,
      })),
      'SGTB_Principal_Report.xlsx',
      'Class Performance'
    );
  };

  const profile = masters?.profile;
  const kpis = dash?.kpis || {};
  const defaulters = eligibility.filter((e) => e.isDefaulter);

  return (
    <div className="space-y-5">
      {/* Executive Principal Banner (Mobile-Responsive) */}
      <div className="no-print bg-[#0B1F3A] text-white rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={
              profile?.principalPhotoData && String(profile.principalPhotoData).startsWith('data:image/')
                ? profile.principalPhotoData
                : principalAvatar
            }
            alt="Principal"
            className="w-14 h-14 rounded-full object-cover border-2 border-[#C89B3C] shrink-0"
            referrerPolicy="no-referrer"
          />
          <div>
            <p className="text-xs text-[#DCB860] font-medium">
              Principal Governance Portal · {currentUser.role} (View-Only)
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              {profile?.principalName || currentUser.fullName}
            </h2>
            <p className="text-xs text-slate-300">
              {profile?.schoolName} · Barapura, Pilibhit
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(Number(e.target.value))}
            className="px-3 py-2 text-xs bg-[#132D52] border border-white/20 text-white rounded-lg"
          >
            {(masters?.exams || []).map((ex: any) => (
              <option key={ex.id} value={ex.id}>
                Exam: {ex.name}
                {ex.applicableClasses && ex.applicableClasses !== 'ALL'
                  ? ` (${getExamScopeLabel(ex.applicableClasses)})`
                  : ''}
              </option>
            ))}
          </select>
          <button
            onClick={() => openPrintPreview({ title: 'Principal Executive Report', landscape: false, suggestedFileName: 'SGTB_Principal_Report.pdf' })}
            className="px-3.5 py-2 bg-white text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Print Preview</span>
          </button>
          <button
            onClick={() => exportPrintPdf({ landscape: false, suggestedFileName: 'SGTB_Principal_Report.pdf' })}
            className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#DCB860] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
          <button
            onClick={handleExportPrincipalExcel}
            className="px-3.5 py-2 bg-white/10 text-white text-xs font-semibold rounded-lg hover:bg-white/20 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="no-print flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
        {[
          { id: 'overview', label: 'Executive Overview', show: true },
          { id: 'approvals', label: 'Exam Locks & Fee Status', show: portalOpts.showApprovals },
          { id: 'teachers', label: 'Teacher Performance', show: portalOpts.showTeachers },
          { id: 'report', label: 'Printable Principal Report', show: portalOpts.showReport },
        ]
          .filter((t) => t.show)
          .map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === t.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="no-print p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {error && <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {/* Mobile-Responsive Summary KPI Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">Student Strength</p>
          <p className="text-xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">{kpis.totalStudents ?? 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">Attendance</p>
          <p className="text-xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
            {kpis.totalMarkedToday ? ((kpis.presentToday / kpis.totalMarkedToday) * 100).toFixed(1) : '0.0'}%
          </p>
        </div>
        {portalOpts.showFees && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">Fee Collected</p>
              <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                ₹{(kpis.monthlyFeeCollection ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">Fee Dues</p>
              <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-0.5">
                ₹{(kpis.totalFeeDues ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
          </>
        )}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">Pass Rate</p>
          <p className="text-xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">{Number(kpis.overallPassPercentage ?? 0).toFixed(1)}%</p>
        </div>
        {portalOpts.showWeakStudents && (
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">Weak Students</p>
            <p className="text-xl font-bold text-red-700 font-mono tabular-nums mt-0.5">{analysis?.weakStudents?.length ?? 0}</p>
          </div>
        )}
      </div>

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(() => {
            const trendSeries: any[] = dash?.schoolPerformanceTrend || [];
            const summary = dash?.schoolPerformanceSummary || null;
            const status = summary?.trendStatus || 'insufficient';
            const delta = summary?.deltaAvgPct;
            const isUp = status === 'increased';
            const isDown = status === 'decreased';
            const VerdictIcon = isUp ? ArrowUpRight : isDown ? ArrowDownRight : status === 'unchanged' ? Minus : TrendingUp;
            const verdictCls = isUp
              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
              : isDown
                ? 'text-red-800 bg-red-50 border-red-200'
                : status === 'unchanged'
                  ? 'text-slate-700 bg-slate-50 border-slate-200'
                  : 'text-amber-900 bg-amber-50/70 border-amber-200';
            const verdictText = isUp
              ? `Increased (+${Number(delta || 0).toFixed(1)}%) vs ${summary.previousExamName}`
              : isDown
                ? `Decreased (${Number(delta || 0).toFixed(1)}%) vs ${summary.previousExamName}`
                : status === 'unchanged'
                  ? `Unchanged (0.0%) vs ${summary.previousExamName}`
                  : summary?.conductedExamsCount === 1
                    ? `Baseline: ${summary.latestExamName} (${Number(summary.latestAvgPct || 0).toFixed(1)}%)`
                    : 'Pending exam marks';

            return (
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-[#1D74E4]" />
                      <span>Whole-School Academic Performance Trend</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Class 10 &amp; 12: UT-I, Half Yearly, Preboard I (80 Th + 20 Pr), Preboard II (80 Th + 20 Pr) · All other classes: UT-I, Half Yearly, UT-II, Annual
                    </p>
                  </div>
                  <div className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 font-mono tabular-nums ${verdictCls}`}>
                    <VerdictIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{verdictText}</span>
                  </div>
                </div>
                <PerformanceTrendChart
                  height={220}
                  data={trendSeries.map((pt: any) => ({
                    label: pt.examName,
                    subLabel: shortExamCodeLabel(pt.examCode || ''),
                    averagePct: pt.averagePct,
                    passPct: pt.passPct,
                    diffFromPrev: pt.diffFromPrev,
                    studentsCount: pt.studentsCount,
                  }))}
                  emptyText="No examination marks entered yet for school-wide trend analysis."
                />
              </div>
            );
          })()}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Class-wise Examination Performance</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-2.5 text-left">Class</th>
                    <th className="py-2 px-2.5 text-right">Students</th>
                    <th className="py-2 px-2.5 text-right">Pass %</th>
                    <th className="py-2 px-2.5 text-right">Avg %</th>
                    <th className="py-2 px-2.5 text-left">Topper</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(analysis?.classPerformance || []).map((cp: any) => (
                    <tr key={cp.classId}>
                      <td className="py-2 px-2.5 font-semibold text-slate-900">{cp.className}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{cp.totalStudents}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">{Number(cp.passPercentage || 0).toFixed(1)}%</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{Number(cp.averagePercentage || 0).toFixed(1)}%</td>
                      <td className="py-2 px-2.5 text-slate-700">{cp.topStudent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Top 10 Students (Click for Progress Card)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-2 text-left">Rank</th>
                    <th className="py-2 px-2 text-left">Student</th>
                    <th className="py-2 px-2 text-left">Class</th>
                    <th className="py-2 px-2 text-right">%</th>
                    <th className="py-2 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(analysis?.top10 || []).map((st: any) => (
                    <tr key={st.studentId} className="hover:bg-slate-50">
                      <td className="py-2 px-2 font-mono tabular-nums font-bold text-[#A67C24]">#{st.overallRank}</td>
                      <td className="py-2 px-2 font-medium text-slate-900">{st.studentName}</td>
                      <td className="py-2 px-2 text-slate-600">{st.className}-{st.sectionName}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">{Number(st.percentage || 0).toFixed(1)}%</td>
                      <td className="py-2 px-2 text-right">
                        <button
                          onClick={() => onOpenStudentProgress(st.studentId)}
                          className="text-xs font-semibold text-[#0B1F3A] hover:underline"
                        >
                          Progress Card
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Subject-wise Failure Analysis</h3>
            <HorizontalBarList
              data={(dash?.subjectFailureAnalysis || []).map((sf: any) => ({
                label: sf.subjectName,
                value: sf.failedCount,
                maxValue: Math.max(1, sf.appeared),
                subLabel: `Avg ${Number(sf.avgPct ?? 0).toFixed(1)}%`,
                color: sf.failedCount > 0 ? '#DC2626' : '#16A34A',
              }))}
              suffix=" fails"
            />
          </div>

          {portalOpts.showWeakStudents && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Weak Students &amp; Remedial Suggestions</h3>
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {(analysis?.remedialSuggestions || []).map((rs: any) => (
                  <div key={rs.studentId} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {rs.studentName} ({rs.className}-{rs.sectionName})
                      </span>
                      <button
                        onClick={() => onOpenStudentProgress(rs.studentId)}
                        className="font-mono tabular-nums text-red-700 font-bold hover:underline"
                      >
                        {Number(rs.percentage || 0).toFixed(1)}% · View Card
                      </button>
                    </div>
                    <p className="text-slate-600 mt-1">Weak in: {rs.weakSubjects.join(', ')}</p>
                    <p className="text-slate-500 mt-0.5">{rs.suggestion}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'approvals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Examination Marks Lock & Result Approval</h3>
            <div className="space-y-3">
              {(masters?.exams || []).map((ex: any) => (
                <div key={ex.id} className="p-3.5 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{ex.name}</p>
                    <p className="text-xs text-slate-500">
                      Classes: <span className="font-semibold text-slate-700">{getExamScopeLabel(ex.applicableClasses)}</span> · Weightage: {ex.weightage}% · Status:{' '}
                      <span className="font-semibold text-slate-800">
                        {ex.isApproved ? `Approved by ${ex.approvedBy}` : ex.isLocked ? 'Locked' : 'Unlocked / Open'}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                        ex.isLocked
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-300 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {ex.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      <span>{ex.isLocked ? 'Marks Locked' : 'Marks Open'}</span>
                    </span>
                    <span
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                        ex.isApproved
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {ex.isApproved ? <CheckCircle className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      <span>{ex.isApproved ? 'Result Approved' : 'Pending Approval'}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Fee Defaulter Exam Eligibility Status (View-Only)</h3>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-2 text-left">Student</th>
                    <th className="py-2 px-2 text-left">Class</th>
                    <th className="py-2 px-2 text-right">Due</th>
                    <th className="py-2 px-2 text-left">Status</th>
                    <th className="py-2 px-2 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {defaulters.map((d) => (
                    <tr key={d.studentId}>
                      <td className="py-2 px-2 font-medium text-slate-900">{d.studentName}</td>
                      <td className="py-2 px-2 text-slate-600">{d.className}-{d.sectionName}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-red-700 font-semibold">
                        ₹{d.balanceDue.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-2 text-slate-600">{d.overrideApproved ? 'Override Approved' : 'Blocked (Fee Due)'}</td>
                      <td className="py-2 px-2 text-right">
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded">
                          View Only
                        </span>
                      </td>
                    </tr>
                  ))}
                  {defaulters.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">All students have cleared fee eligibility.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'teachers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Teacher Academic Performance Dashboard</h3>
              <p className="text-xs text-slate-500">Based strictly on subject-wise and class-wise academic outcomes</p>
            </div>
            <Award className="w-5 h-5 text-[#C89B3C]" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-left">Code</th>
                  <th className="py-2.5 px-3 text-left">Teacher Name</th>
                  <th className="py-2.5 px-3 text-left">Primary Subject</th>
                  <th className="py-2.5 px-3 text-right">Students Assessed</th>
                  <th className="py-2.5 px-3 text-right">Pass %</th>
                  <th className="py-2.5 px-3 text-right">Subject Average %</th>
                  <th className="py-2.5 px-3 text-right">Failures</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(analysis?.teacherPerformance || []).map((tp: any) => (
                  <tr key={tp.teacherId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-slate-500">{tp.employeeCode}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{tp.teacherName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{tp.primarySubject}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{tp.studentsTaught}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">{tp.passPercentage}%</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#0B1F3A]">{tp.subjectAveragePct ?? 0}%</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">{tp.failCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable A4 Principal Report */}
      {activeTab === 'report' && (
        <div className="bg-white border border-slate-300 rounded-xl p-8 max-w-[210mm] mx-auto shadow-sm">
          <div className="flex items-center justify-between border-b-2 border-[#0B1F3A] pb-4 mb-5">
            <div className="flex items-center gap-3">
              <SchoolCrest size={54} logoData={profile?.logoData} />
              <div>
                <h2 className="text-lg font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                <p className="text-xs text-slate-600">{profile?.address}</p>
                <p className="text-xs font-semibold text-[#A67C24] mt-0.5">
                  PRINCIPAL EXECUTIVE ACADEMIC & FINANCIAL REPORT
                </p>
              </div>
            </div>
            <div className="text-right text-xs text-slate-600">
              <p>Date: {new Date().toLocaleDateString('en-IN')}</p>
              <p>Session: {masters?.sessions?.find((s: any) => s.id === sessionId)?.name}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 mb-6 text-xs">
            <div className="border border-slate-200 p-3 rounded">
              <p className="text-slate-500">Total Students</p>
              <p className="text-lg font-bold font-mono tabular-nums">{kpis.totalStudents ?? 0}</p>
            </div>
            <div className="border border-slate-200 p-3 rounded">
              <p className="text-slate-500">Overall Pass %</p>
              <p className="text-lg font-bold font-mono tabular-nums">{Number(kpis.overallPassPercentage ?? 0).toFixed(1)}%</p>
            </div>
            {portalOpts.showFees && (
              <>
                <div className="border border-slate-200 p-3 rounded">
                  <p className="text-slate-500">Total Fee Dues</p>
                  <p className="text-lg font-bold font-mono tabular-nums">₹{(kpis.totalFeeDues ?? 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="border border-slate-200 p-3 rounded">
                  <p className="text-slate-500">Net Cash Balance</p>
                  <p className="text-lg font-bold font-mono tabular-nums">₹{(kpis.netCashBalance ?? 0).toLocaleString('en-IN')}</p>
                </div>
              </>
            )}
          </div>

          <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide mb-2">1. Class-wise Result Summary</h4>
          <div className="overflow-x-auto print:overflow-visible mb-5">
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="py-1.5 px-2 text-left">Class</th>
                <th className="py-1.5 px-2 text-right">Appeared</th>
                <th className="py-1.5 px-2 text-right">Passed</th>
                <th className="py-1.5 px-2 text-right">Failed</th>
                <th className="py-1.5 px-2 text-right">Pass %</th>
                <th className="py-1.5 px-2 text-right">Avg %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(analysis?.classPerformance || []).map((cp: any) => (
                <tr key={cp.classId}>
                  <td className="py-1.5 px-2 font-medium">{cp.className}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{cp.totalStudents}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{cp.passedCount}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{cp.failedCount}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{Number(cp.passPercentage || 0).toFixed(1)}%</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{Number(cp.averagePercentage || 0).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide mb-2">2. School Toppers (Top 10)</h4>
          <div className="overflow-x-auto print:overflow-visible mb-5">
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100">
              <tr>
                <th className="py-1.5 px-2 text-left">Rank</th>
                <th className="py-1.5 px-2 text-left">Student Name</th>
                <th className="py-1.5 px-2 text-left">Father Name</th>
                <th className="py-1.5 px-2 text-left">Class</th>
                <th className="py-1.5 px-2 text-right">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(analysis?.top10 || []).map((t: any) => (
                <tr key={t.studentId}>
                  <td className="py-1.5 px-2 font-mono">{t.overallRank}</td>
                  <td className="py-1.5 px-2 font-semibold">{t.studentName}</td>
                  <td className="py-1.5 px-2">{t.fatherName}</td>
                  <td className="py-1.5 px-2">{t.className}-{t.sectionName}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{Number(t.percentage || 0).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide mb-2">3. Remedial Action Recommendations</h4>
          <ul className="list-disc pl-5 text-xs space-y-1 text-slate-700 mb-10">
            {(analysis?.remedialSuggestions || []).slice(0, 8).map((r: any) => (
              <li key={r.studentId}>
                <strong>{r.studentName}</strong> ({r.className}-{r.sectionName}, {Number(r.percentage || 0).toFixed(1)}%): {r.weakSubjects.join(', ')} — {r.suggestion}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap justify-between gap-2 pt-8 text-xs font-semibold text-[#0B1F3A]">
            <span>Prepared by: Exam & Academic Office</span>
            <span>Principal Signature: ______________________</span>
          </div>
        </div>
      )}
    </div>
  );
};
