import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Eye, Printer, Save } from 'lucide-react';
import { erpRpc } from '../services/apiClient';
import { exportPrintPdf, exportRowsToExcel, openPrintPreview } from '../utils/excel';
import { SchoolCrest } from './SchoolCrest';

interface AttendanceViewProps {
  masters: any;
  sessionId: number;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ masters, sessionId }) => {
  const [classId, setClassId] = useState<number>(masters?.classes?.[12]?.id || masters?.classes?.[8]?.id || masters?.classes?.[0]?.id || 1);
  const [sectionId, setSectionId] = useState<number>(0);
  const [date, setDate] = useState<string>('2026-12-26');
  const [sheet, setSheet] = useState<any>({ rows: [], monthlySummary: [], lowAttendanceAlerts: [] });
  const [entries, setEntries] = useState<Record<number, { status: 'Present' | 'Absent' | 'Leave' | 'Holiday'; remarks: string }>>({});
  const [tab, setTab] = useState<'daily' | 'monthly' | 'register'>('daily');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const sections = (masters?.sections || []).filter((s: any) => s.classId === classId);

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length > 0 && !activeCls.some((c: any) => c.id === classId)) {
      setClassId(activeCls[0].id);
    }
  }, [masters]);

  useEffect(() => {
    if (sections.length === 0) {
      if (sectionId !== 0) setSectionId(0);
    } else if (!sections.some((s: any) => s.id === sectionId)) {
      setSectionId(sections[0].id);
    }
  }, [classId, masters]);

  const loadSheet = async () => {
    if (!sectionId) return;
    setErr('');
    try {
      const data = await erpRpc('attendance:sheet', { sessionId, classId, sectionId, date });
      setSheet(data);
      const map: Record<number, { status: any; remarks: string }> = {};
      for (const r of data.rows) {
        map[r.studentId] = { status: r.status || 'Present', remarks: r.remarks || '' };
      }
      setEntries(map);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadSheet();
  }, [sessionId, classId, sectionId, date]);

  const markAll = (status: 'Present' | 'Absent' | 'Holiday') => {
    const next: Record<number, { status: any; remarks: string }> = {};
    for (const r of sheet.rows) {
      next[r.studentId] = { status, remarks: entries[r.studentId]?.remarks || '' };
    }
    setEntries(next);
  };

  const handleSave = async () => {
    setMsg('');
    setErr('');
    try {
      const payloadEntries = sheet.rows.map((r: any) => ({
        studentId: r.studentId,
        status: entries[r.studentId]?.status || 'Present',
        remarks: entries[r.studentId]?.remarks || '',
      }));
      await erpRpc('attendance:saveBatch', { sessionId, classId, sectionId, date, entries: payloadEntries });
      setMsg(`Attendance saved for ${payloadEntries.length} students on ${date}.`);
      loadSheet();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const profile = masters?.profile;
  const clsName = masters?.classes?.find((c: any) => c.id === classId)?.name || '';
  const secName = sections.find((s: any) => s.id === sectionId)?.name || '';

  return (
    <div className="space-y-4">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Class</label>
            <select value={classId} onChange={(e) => setClassId(Number(e.target.value))} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
              {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Section</label>
            <select value={sectionId} onChange={(e) => setSectionId(Number(e.target.value))} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
              {sections.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setTab('daily')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${tab === 'daily' ? 'bg-[#0B1F3A] text-white' : 'border border-slate-300'}`}>
            Daily Attendance
          </button>
          <button onClick={() => setTab('monthly')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${tab === 'monthly' ? 'bg-[#0B1F3A] text-white' : 'border border-slate-300'}`}>
            Monthly & Alerts ({sheet.lowAttendanceAlerts.length})
          </button>
          <button onClick={() => setTab('register')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${tab === 'register' ? 'bg-[#0B1F3A] text-white' : 'border border-slate-300'}`}>
            Attendance Register
          </button>
        </div>
      </div>

      {msg && <div className="no-print p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {err && <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{err}</div>}

      {tab === 'daily' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Daily Roll Call · {clsName}-{secName} · {date}
            </h3>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => markAll('Present')} className="px-2.5 py-1 text-xs border border-emerald-300 text-emerald-800 rounded-lg hover:bg-emerald-50 flex items-center gap-1">
                <Check className="w-3 h-3" /> All Present
              </button>
              <button onClick={() => markAll('Holiday')} className="px-2.5 py-1 text-xs border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50">
                Mark Holiday
              </button>
              <button onClick={handleSave} className="px-3.5 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Save Attendance
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-right">Roll</th>
                  <th className="py-2.5 px-3 text-left">Student Name</th>
                  <th className="py-2.5 px-3 text-left">Father Name</th>
                  <th className="py-2.5 px-3 text-left">Status</th>
                  <th className="py-2.5 px-3 text-left">Remarks</th>
                  <th className="py-2.5 px-3 text-left">Parent Mobile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheet.rows.map((r: any) => {
                  const st = entries[r.studentId]?.status || 'Present';
                  return (
                    <tr key={r.studentId}>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{r.rollNo}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900">{r.studentName}</td>
                      <td className="py-2 px-3 text-slate-600">{r.fatherName}</td>
                      <td className="py-2 px-3">
                        <div className="inline-flex gap-1">
                          {(['Present', 'Absent', 'Leave', 'Holiday'] as const).map((opt) => (
                            <button
                              key={opt}
                              onClick={() => setEntries({ ...entries, [r.studentId]: { ...entries[r.studentId], status: opt, remarks: entries[r.studentId]?.remarks || '' } })}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                                st === opt
                                  ? opt === 'Present'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : opt === 'Absent'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                  : 'bg-white text-slate-600 border-slate-300'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          value={entries[r.studentId]?.remarks || ''}
                          onChange={(e) => setEntries({ ...entries, [r.studentId]: { status: st, remarks: e.target.value } })}
                          placeholder="Optional note"
                          className="px-2 py-1 border border-slate-200 rounded w-40"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">{r.parentMobile}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'monthly' && (
        <div className="space-y-4">
          {sheet.lowAttendanceAlerts.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Low Attendance Alert (&lt; 75%) — Parent Notification Ready</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {sheet.lowAttendanceAlerts.map((a: any) => (
                  <div key={a.studentId} className="bg-white border border-amber-200 p-2.5 rounded-lg flex justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">{a.studentName} (Roll {a.rollNo})</p>
                      <p className="text-slate-500 font-mono">Parent: {a.parentMobile}</p>
                    </div>
                    <span className="font-mono font-bold text-red-700">{Number(a.percentage || 0).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Monthly Attendance Summary ({date.slice(0, 7)})</h3>
              <button
                onClick={() =>
                  exportRowsToExcel(
                    sheet.monthlySummary.map((m: any) => ({
                      Roll_No: m.rollNo,
                      Student_Name: m.studentName,
                      Marked_Days: m.markedDays,
                      Present: m.presentDays,
                      Absent: m.absentDays,
                      Leave: m.leaveDays,
                      Attendance_Pct: m.percentage,
                    })),
                    `Attendance_${clsName}_${secName}_${date.slice(0, 7)}.xlsx`
                  )
                }
                className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-lg"
              >
                Export Excel
              </button>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-right">Roll</th>
                  <th className="py-2 px-3 text-left">Student Name</th>
                  <th className="py-2 px-3 text-right">Marked Days</th>
                  <th className="py-2 px-3 text-right">Present</th>
                  <th className="py-2 px-3 text-right">Absent</th>
                  <th className="py-2 px-3 text-right">Leave</th>
                  <th className="py-2 px-3 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheet.monthlySummary.map((m: any) => (
                  <tr key={m.studentId}>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{m.rollNo}</td>
                    <td className="py-2 px-3 font-medium">{m.studentName}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{m.markedDays}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700">{m.presentDays}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700">{m.absentDays}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{m.leaveDays}</td>
                    <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${m.percentage < 75 ? 'text-red-700' : 'text-[#0B1F3A]'}`}>
                      {Number(m.percentage || 0).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'register' && (
        <div className="space-y-3">
          <div className="no-print flex justify-end gap-2">
            <button
              onClick={() => openPrintPreview({ title: `Attendance Register — ${clsName} ${secName}`, landscape: false, suggestedFileName: `Attendance_Register_${clsName}_${secName}.pdf` })}
              className="px-3.5 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
            >
              <Eye className="w-3.5 h-3.5" /> Print Preview
            </button>
            <button onClick={() => exportPrintPdf({ suggestedFileName: `Attendance_Register_${clsName}_${secName}.pdf` })} className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print / Export PDF
            </button>
          </div>
          <div className="bg-white border border-slate-300 p-4 sm:p-6 print:p-6 rounded-xl max-w-[210mm] mx-auto">
            <div className="flex flex-col sm:flex-row print:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#0B1F3A] pb-3 mb-4">
              <div className="flex items-center gap-3">
                <SchoolCrest size={48} logoData={profile?.logoData} />
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                  <p className="text-xs text-slate-600">{profile?.address}</p>
                </div>
              </div>
              <div className="text-left sm:text-right print:text-right text-xs">
                <p className="font-bold text-[#0B1F3A]">ATTENDANCE REGISTER</p>
                <p>{clsName} - {secName} · Month: {date.slice(0, 7)}</p>
              </div>
            </div>
            <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-xs border border-slate-300">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="py-1.5 px-2 text-right">Roll</th>
                  <th className="py-1.5 px-2 text-left">Student Name</th>
                  <th className="py-1.5 px-2 text-right">Working Days</th>
                  <th className="py-1.5 px-2 text-right">Present</th>
                  <th className="py-1.5 px-2 text-right">Absent</th>
                  <th className="py-1.5 px-2 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sheet.monthlySummary.map((m: any) => (
                  <tr key={m.studentId}>
                    <td className="py-1.5 px-2 text-right font-mono">{m.rollNo}</td>
                    <td className="py-1.5 px-2 font-medium">{m.studentName}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{m.markedDays}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{m.presentDays}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{m.absentDays}</td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold">{Number(m.percentage || 0).toFixed(1)}%</td>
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
