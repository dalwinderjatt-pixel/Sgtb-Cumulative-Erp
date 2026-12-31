import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, Eye, Printer, Sparkles, Users } from 'lucide-react';
import { filterExamsForClass, getExamScopeLabel, pickEquivalentExamId } from '../../shared/config/exams';
import { erpRpc } from '../services/apiClient';
import { exportPrintPdf, openPrintPreview } from '../utils/excel';
import { SchoolCrest } from './SchoolCrest';

interface TimetableSeatingProps {
  masters: any;
  sessionId: number;
  initialSubTab?: 'timetable' | 'seating' | 'desk_slips' | 'room_board' | 'admit_cards';
  navTick?: number;
}

const DAYS = [
  { id: 1, name: 'Monday' },
  { id: 2, name: 'Tuesday' },
  { id: 3, name: 'Wednesday' },
  { id: 4, name: 'Thursday' },
  { id: 5, name: 'Friday' },
  { id: 6, name: 'Saturday' },
];

const PERIODS = [1, 2, 3, 4, 5, 6, 7];

export const TimetableSeatingView: React.FC<TimetableSeatingProps> = ({
  masters,
  sessionId,
  initialSubTab = 'timetable',
  navTick = 0,
}) => {
  const [subTab, setSubTab] = useState(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navTick]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Timetable State
  const [ttViewMode, setTtViewMode] = useState<'class' | 'teacher' | 'room'>('class');
  const [ttClassId, setTtClassId] = useState<number>(masters?.classes?.[8]?.id || 1);
  const [ttSectionId, setTtSectionId] = useState<number>(0);
  const [ttTeacherId, setTtTeacherId] = useState<number>(masters?.teachers?.[0]?.id || 1);
  const [ttRoomId, setTtRoomId] = useState<number>(masters?.rooms?.[0]?.id || 1);
  const [ttData, setTtData] = useState<{ slots: any[]; warnings: string[] }>({ slots: [], warnings: [] });

  const ttSections = (masters?.sections || []).filter((s: any) => s.classId === ttClassId);
  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length > 0 && !activeCls.some((c: any) => c.id === ttClassId)) {
      setTtClassId(activeCls[0].id);
    }
  }, [masters]);

  useEffect(() => {
    if (ttSections.length === 0) {
      if (ttSectionId !== 0) setTtSectionId(0);
    } else if (!ttSections.some((s: any) => s.id === ttSectionId)) {
      setTtSectionId(ttSections[0].id);
    }
  }, [ttClassId, masters]);

  const loadTimetable = async () => {
    try {
      const params: any = { sessionId };
      if (ttViewMode === 'class') {
        params.classId = ttClassId;
        if (ttSectionId) params.sectionId = ttSectionId;
      } else if (ttViewMode === 'teacher') {
        params.teacherId = ttTeacherId;
      } else {
        params.roomId = ttRoomId;
      }
      const res = await erpRpc('timetable:get', params);
      setTtData(res);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (subTab === 'timetable') loadTimetable();
  }, [subTab, sessionId, ttViewMode, ttClassId, ttSectionId, ttTeacherId, ttRoomId]);

  const handleAutoGenerateTimetable = async () => {
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc('timetable:autoGenerate', { sessionId });
      setMsg(
        `Timetable generated for Classes VI–XI Streams (7 periods × 6 days).${
          res.warnings.length ? ` ${res.warnings.length} soft constraint warning(s) listed below.` : ' Zero conflicts!'
        }`
      );
      loadTimetable();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  // Exam Seating Plan & Admit Cards State
  const [seatExamId, setSeatExamId] = useState<number>(masters?.exams?.[2]?.id || masters?.exams?.[0]?.id || 1);
  const [seatRoomId, setSeatRoomId] = useState<number>(masters?.rooms?.[7]?.id || masters?.rooms?.[0]?.id || 1);
  const [seatClassIds, setSeatClassIds] = useState<number[]>([
    masters?.classes?.[11]?.id || 1,
    masters?.classes?.[12]?.id || 2,
  ]);
  const [seatDate, setSeatDate] = useState('2026-12-07');
  const [reportingTime, setReportingTime] = useState('08:30 AM');
  const [examTime, setExamTime] = useState('09:00 AM - 12:00 PM');
  const [seatingData, setSeatingData] = useState<any>(null);
  const [swapSeatId, setSwapSeatId] = useState<number | null>(null);

  const [admitClassId, setAdmitClassId] = useState<number>(masters?.classes?.[12]?.id || masters?.classes?.[0]?.id || 1);
  const [admitData, setAdmitData] = useState<any>(null);

  const activeExamsAll = (masters?.exams || []).filter((e: any) => e.isActive !== 0);
  const admitClassObj = (masters?.classes || []).find((c: any) => c.id === admitClassId) || null;
  const admitExams = filterExamsForClass(activeExamsAll, admitClassObj);

  useEffect(() => {
    const activeCls = masters?.classes || [];
    if (activeCls.length > 0) {
      if (!activeCls.some((c: any) => c.id === admitClassId)) {
        setAdmitClassId(activeCls[0].id);
      }
      const validSeatIds = seatClassIds.filter((id) => activeCls.some((c: any) => c.id === id));
      if (validSeatIds.length !== seatClassIds.length) {
        setSeatClassIds(validSeatIds.length > 0 ? validSeatIds : activeCls.slice(0, 2).map((c: any) => c.id));
      }
    }
  }, [masters]);

  useEffect(() => {
    if (subTab === 'admit_cards' && admitExams.length > 0 && !admitExams.some((e: any) => e.id === seatExamId)) {
      const eq = pickEquivalentExamId(seatExamId, activeExamsAll, admitClassObj);
      if (eq) setSeatExamId(eq);
    }
  }, [subTab, admitClassId, masters?.exams]);

  const loadSeating = async () => {
    if (!seatExamId || !seatRoomId) return;
    try {
      const res = await erpRpc('seating:get', { sessionId, examId: seatExamId, roomId: seatRoomId });
      setSeatingData(res);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (['seating', 'desk_slips', 'room_board'].includes(subTab)) {
      loadSeating();
    }
  }, [subTab, sessionId, seatExamId, seatRoomId]);

  useEffect(() => {
    if (subTab === 'admit_cards') {
      erpRpc('admitCards:get', { sessionId, examId: seatExamId, classId: admitClassId })
        .then(setAdmitData)
        .catch((e) => setErr(e.message));
    }
  }, [subTab, sessionId, seatExamId, admitClassId]);

  const profile = masters?.profile;
  const sessionName = masters?.sessions?.find((s: any) => s.id === sessionId)?.name || '2026–2027';

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-1.5 bg-white border border-slate-200 p-2 rounded-xl">
        {[
          { id: 'timetable', label: 'School Timetable (VI–XI)' },
          { id: 'seating', label: 'Exam Seating Plan (8×3×2)' },
          { id: 'desk_slips', label: 'Desk Slips (6 per A4)' },
          { id: 'room_board', label: 'Exam Room Board' },
          { id: 'admit_cards', label: 'Admit Cards' },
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

      {/* 1. TIMETABLE */}
      {subTab === 'timetable' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">View By</label>
                <select value={ttViewMode} onChange={(e) => setTtViewMode(e.target.value as any)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                  <option value="class">Class Timetable</option>
                  <option value="teacher">Teacher Timetable</option>
                  <option value="room">Room Timetable</option>
                </select>
              </div>
              {ttViewMode === 'class' && (
                <>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Class</label>
                    <select value={ttClassId} onChange={(e) => setTtClassId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                      {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Section</label>
                    <select value={ttSectionId} onChange={(e) => setTtSectionId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                      {ttSections.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </>
              )}
              {ttViewMode === 'teacher' && (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Teacher</label>
                  <select value={ttTeacherId} onChange={(e) => setTtTeacherId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                    {(masters?.teachers || []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              )}
              {ttViewMode === 'room' && (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Room</label>
                  <select value={ttRoomId} onChange={(e) => setTtRoomId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                    {(masters?.rooms || []).map((r: any) => <option key={r.id} value={r.id}>{r.roomNumber} — {r.roomName}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={handleAutoGenerateTimetable} className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#DCB860] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Auto-Generate Constraint Timetable
              </button>
              <button
                onClick={() => openPrintPreview({ title: 'School Timetable', landscape: true, suggestedFileName: 'SGTB_Timetable.pdf' })}
                className="px-3.5 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5 text-[#F4C44E]" /> Print Preview
              </button>
              <button onClick={() => exportPrintPdf({ landscape: true, suggestedFileName: 'SGTB_Timetable.pdf' })} className="px-3.5 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Print Timetable
              </button>
            </div>
          </div>

          {ttData.warnings.length > 0 && (
            <div className="no-print p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Constraint Warnings</p>
              {ttData.warnings.slice(0, 5).map((w, i) => <p key={i}>• {w}</p>)}
            </div>
          )}

          <div className="bg-white border border-slate-300 rounded-xl p-5">
            <div className="flex items-center justify-between border-b-2 border-[#0B1F3A] pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <SchoolCrest size={44} logoData={profile?.logoData} />
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F3A]">{profile?.schoolName}</h3>
                  <p className="text-xs text-slate-600">
                    {ttViewMode === 'class'
                      ? `Class Timetable: ${masters?.classes?.find((c: any) => c.id === ttClassId)?.name}-${ttSections.find((s: any) => s.id === ttSectionId)?.name || ''}`
                      : ttViewMode === 'teacher'
                      ? `Teacher Timetable: ${masters?.teachers?.find((t: any) => t.id === ttTeacherId)?.name}`
                      : `Room Timetable: ${masters?.rooms?.find((r: any) => r.id === ttRoomId)?.roomName}`}
                    {' · '}Session {sessionName}
                  </p>
                </div>
              </div>
              <Calendar className="w-5 h-5 text-[#C89B3C]" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-slate-300">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="py-2 px-2 text-left border border-slate-500 w-24">Day</th>
                    {PERIODS.map((p) => (
                      <th key={p} className="py-2 px-2 text-center border border-slate-500">Period {p}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((d) => (
                    <tr key={d.id} className="divide-x divide-slate-300 border-b border-slate-300">
                      <td className="py-2 px-2 font-bold bg-slate-50 text-[#0B1F3A]">{d.name}</td>
                      {PERIODS.map((p) => {
                        const slot = ttData.slots.find((s) => s.dayOfWeek === d.id && s.periodNo === p);
                        return (
                          <td key={p} className="p-2 align-top min-w-[130px]">
                            {slot ? (
                              <div className="space-y-1">
                                <p className="font-semibold text-[#0B1F3A]">
                                  {slot.slotType === 'games'
                                    ? 'Games / Sports'
                                    : slot.slotType === 'library'
                                    ? 'Library'
                                    : slot.subjectName || 'Free / Study'}
                                </p>
                                {slot.slotType !== 'regular' && slot.slotType !== 'free' && (
                                  <p className="text-[10px] text-[#A67C24] font-semibold uppercase">{slot.slotType.replace('_', ' ')}</p>
                                )}
                                {ttViewMode === 'class' ? (
                                  <select
                                    value={slot.teacherId || ''}
                                    onChange={async (e) => {
                                      try {
                                        await erpRpc('timetable:saveSlot', {
                                          sessionId,
                                          classId: ttClassId,
                                          sectionId: ttSectionId,
                                          dayOfWeek: d.id,
                                          periodNo: p,
                                          subjectId: slot.subjectId,
                                          teacherId: e.target.value ? Number(e.target.value) : null,
                                          roomId: slot.roomId,
                                          slotType: slot.slotType,
                                        });
                                        loadTimetable();
                                      } catch (er: any) {
                                        setErr(er.message);
                                      }
                                    }}
                                    className="no-print w-full text-[11px] border border-slate-200 rounded px-1 py-0.5 bg-white"
                                  >
                                    <option value="">No Teacher</option>
                                    {(masters?.teachers || []).map((t: any) => (
                                      <option key={t.id} value={t.id}>{t.name}</option>
                                    ))}
                                  </select>
                                ) : (
                                  <p className="text-[11px] text-slate-600">
                                    {slot.className}-{slot.sectionName} {slot.roomNumber ? `(${slot.roomNumber})` : ''}
                                  </p>
                                )}
                                <p className="hidden print:block text-[10px] text-slate-600">
                                  {slot.teacherName || ''} {slot.roomNumber ? `· ${slot.roomNumber}` : ''}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. EXAM SEATING PLAN (8 ROWS x 3 COLS x 2 SEATS) */}
      {(subTab === 'seating' || subTab === 'desk_slips' || subTab === 'room_board') && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap gap-3 items-end justify-between">
              <div className="flex flex-wrap gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Exam</label>
                  <select value={seatExamId} onChange={(e) => setSeatExamId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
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
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Exam Room (8×3×2)</label>
                  <select value={seatRoomId} onChange={(e) => setSeatRoomId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                    {(masters?.rooms || []).map((r: any) => <option key={r.id} value={r.id}>{r.roomNumber} — {r.roomName} (Cap {r.capacity})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Exam Date</label>
                  <input type="date" value={seatDate} onChange={(e) => setSeatDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reporting Time</label>
                  <input value={reportingTime} onChange={(e) => setReportingTime(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg w-24" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Exam Time</label>
                  <input value={examTime} onChange={(e) => setExamTime(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg w-36" />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    setMsg('');
                    setErr('');
                    try {
                      const res = await erpRpc('seating:generate', {
                        sessionId,
                        examId: seatExamId,
                        roomId: seatRoomId,
                        classIds: seatClassIds,
                        examDate: seatDate,
                        reportingTime,
                        examTime,
                      });
                      setMsg(`Generated anti-cheating seating plan for ${res.seatedCount} students.`);
                      loadSeating();
                    } catch (e: any) {
                      setErr(e.message);
                    }
                  }}
                  className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] font-bold rounded-lg hover:bg-[#DCB860]"
                >
                  Auto-Assign Anti-Cheating Plan
                </button>
                <button
                  onClick={() =>
                    openPrintPreview({
                      title: subTab === 'seating' ? 'Exam Seating Plan (8×3×2)' : subTab === 'desk_slips' ? 'Desk Slips (6 per A4)' : 'Exam Room Board',
                      landscape: subTab === 'seating',
                      suggestedFileName: `SGTB_${subTab}.pdf`,
                    })
                  }
                  className="px-3.5 py-1.5 bg-[#1D74E4] text-white font-semibold rounded-lg flex items-center gap-1 hover:bg-[#155DBB]"
                >
                  <Eye className="w-3.5 h-3.5" /> Print Preview
                </button>
                <button
                  onClick={() =>
                    exportPrintPdf({
                      landscape: subTab === 'seating',
                      suggestedFileName: `SGTB_${subTab}.pdf`,
                    })
                  }
                  className="px-3.5 py-1.5 bg-[#0B1F3A] text-white font-semibold rounded-lg flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
              </div>
            </div>

            <div>
              <span className="font-semibold text-slate-600 mr-2">Select Classes to Interleave in Room:</span>
              <div className="inline-flex flex-wrap gap-1.5 mt-1">
                {(masters?.classes || []).filter((c: any) => c.sortOrder >= 9).map((c: any) => {
                  const checked = seatClassIds.includes(c.id);
                  return (
                    <label key={c.id} className={`px-2 py-0.5 rounded border cursor-pointer ${checked ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-white border-slate-300'}`}>
                      <input
                        type="checkbox"
                        className="hidden"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSeatClassIds([...seatClassIds, c.id]);
                          else setSeatClassIds(seatClassIds.filter((id) => id !== c.id));
                        }}
                      />
                      {c.name}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {seatingData?.conflicts?.length > 0 && (
            <div className="no-print p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              <strong>Anti-Cheating Conflict Check:</strong> {seatingData.conflicts.join(' · ')}
            </div>
          )}

          {/* Room-wise Seating Grid */}
          {subTab === 'seating' && seatingData && (
            <div className="bg-white border border-slate-300 rounded-xl p-6">
              <div className="flex items-center justify-between border-b-2 border-[#0B1F3A] pb-3 mb-4">
                <div className="flex items-center gap-3">
                  <SchoolCrest size={44} logoData={profile?.logoData} />
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3A]">{profile?.schoolName}</h3>
                    <p className="text-xs text-slate-600">EXAMINATION SEATING PLAN · Room {seatingData.room?.roomNumber} ({seatingData.room?.roomName})</p>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold">Click any two seats to swap manually</p>
                  <p>Total Seated: {seatingData.seats.length} / {seatingData.room?.capacity}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[1, 2, 3].map((col) => (
                  <div key={col} className="space-y-2">
                    <div className="text-center text-xs font-bold bg-[#0B1F3A] text-white py-1 rounded">
                      Column {col}
                    </div>
                    {Array.from({ length: seatingData.room?.rows || 8 }, (_, idx) => idx + 1).map((row) => {
                      const left = seatingData.seats.find((s: any) => s.rowNo === row && s.colNo === col && s.seatSide === 'LEFT');
                      const right = seatingData.seats.find((s: any) => s.rowNo === row && s.colNo === col && s.seatSide === 'RIGHT');
                      return (
                        <div key={row} className="border border-slate-300 rounded p-1.5 grid grid-cols-2 gap-1.5 text-[11px]">
                          {[
                            { side: 'L', seat: left },
                            { side: 'R', seat: right },
                          ].map((slot) => (
                            <button
                              key={slot.side}
                              type="button"
                              onClick={async () => {
                                if (!slot.seat || !seatingData.plan) return;
                                if (!swapSeatId) {
                                  setSwapSeatId(slot.seat.id);
                                } else if (swapSeatId === slot.seat.id) {
                                  setSwapSeatId(null);
                                } else {
                                  try {
                                    await erpRpc('seating:swap', {
                                      planId: seatingData.plan.id,
                                      seatAId: swapSeatId,
                                      seatBId: slot.seat.id,
                                    });
                                    setSwapSeatId(null);
                                    loadSeating();
                                  } catch (e: any) {
                                    setErr(e.message);
                                  }
                                }
                              }}
                              className={`p-1.5 rounded text-left border ${
                                slot.seat && swapSeatId === slot.seat.id
                                  ? 'border-[#C89B3C] bg-[#FBF4E2]'
                                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                              }`}
                            >
                              {slot.seat ? (
                                <>
                                  <p className="font-bold text-[#0B1F3A] truncate">
                                    R{row}·{slot.side} | {slot.seat.className}-{slot.seat.sectionName}
                                  </p>
                                  <p className="truncate font-medium">{slot.seat.studentName}</p>
                                  <p className="font-mono text-[10px] text-slate-500">Roll {slot.seat.rollNo}</p>
                                </>
                              ) : (
                                <span className="text-slate-400">R{row}·{slot.side} Empty</span>
                              )}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Desk Slips (A4, 3 Columns x 2 Rows = 6 slips per page) */}
          {subTab === 'desk_slips' && seatingData && (
            <div className="bg-white border border-slate-300 rounded-xl p-6 max-w-[210mm] mx-auto">
              <div className="grid grid-cols-3 gap-3">
                {seatingData.seats.map((st: any) => (
                  <div key={st.id} className="border-2 border-[#0B1F3A] rounded-lg p-3 text-[11px] print-avoid-break">
                    <div className="border-b border-[#C89B3C] pb-1 mb-1.5 flex justify-between items-center">
                      <span className="font-bold text-[#0B1F3A] text-[10px]">{profile?.shortName}</span>
                      <span className="font-mono font-bold text-[#A67C24]">Room {seatingData.room?.roomNumber}</span>
                    </div>
                    <p className="font-bold text-slate-900 truncate">{st.studentName}</p>
                    <p className="text-slate-600 truncate">S/o: {st.fatherName}</p>
                    <div className="mt-1.5 flex justify-between font-mono text-[10px] bg-slate-50 p-1 rounded">
                      <span>{st.className}-{st.sectionName}</span>
                      <span>Roll: <strong>{st.rollNo}</strong></span>
                      <span>R{st.rowNo}·C{st.colNo}·{st.seatSide[0]}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Room Board */}
          {subTab === 'room_board' && seatingData?.roomBoard && (
            <div className="bg-white border-4 border-[#0B1F3A] rounded-xl p-4 sm:p-8 print:p-8 max-w-[210mm] mx-auto text-center space-y-6">
              <div className="flex flex-col sm:flex-row print:flex-row items-center justify-center gap-3 sm:gap-4 print:gap-4 border-b-2 border-[#C89B3C] pb-4">
                <SchoolCrest size={60} logoData={profile?.logoData} />
                <div className="text-center sm:text-left print:text-left">
                  <h2 className="text-base sm:text-xl print:text-xl font-bold text-[#0B1F3A]">{profile?.schoolName}</h2>
                  <p className="text-xs text-slate-600">{profile?.address}</p>
                </div>
              </div>
              <div>
                <p className="text-sm font-bold text-[#A67C24] uppercase tracking-wider">Examination Room Display Board</p>
                <h1 className="text-2xl sm:text-4xl print:text-4xl font-bold text-[#0B1F3A] mt-2">
                  ROOM NO: {seatingData.roomBoard.roomNumber}
                </h1>
                <p className="text-xs sm:text-sm print:text-sm text-slate-600 mt-1">
                  Exam: {masters?.exams?.find((e: any) => e.id === seatExamId)?.name} · Reporting Time: {seatingData.roomBoard.reportingTime} · Exam Time: {seatingData.roomBoard.examTime}
                </p>
              </div>
              <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs sm:text-sm print:text-sm border border-[#0B1F3A]">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="py-2.5 px-3 sm:px-4 text-left">Class</th>
                    <th className="py-2.5 px-3 sm:px-4 text-center">Roll Number Range</th>
                    <th className="py-2.5 px-3 sm:px-4 text-right">Total Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {seatingData.roomBoard.classSummaries.map((cs: any) => (
                    <tr key={cs.className}>
                      <td className="py-2.5 px-3 sm:px-4 font-bold text-left">{cs.className}</td>
                      <td className="py-2.5 px-3 sm:px-4 font-mono">{cs.minRoll} — {cs.maxRoll}</td>
                      <td className="py-2.5 px-3 sm:px-4 font-mono text-right font-bold">{cs.count}</td>
                    </tr>
                  ))}
                  <tr className="bg-[#FBF4E2] font-bold">
                    <td colSpan={2} className="py-2.5 px-3 sm:px-4 text-right">Total Seated in Room:</td>
                    <td className="py-2.5 px-3 sm:px-4 text-right font-mono">{seatingData.roomBoard.totalStudents}</td>
                  </tr>
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. ADMIT CARDS */}
      {subTab === 'admit_cards' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-xs items-center">
              <select value={seatExamId} onChange={(e) => setSeatExamId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                {admitExams.map((ex: any) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
              </select>
              <select value={admitClassId} onChange={(e) => setAdmitClassId(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-300 rounded-lg">
                {(masters?.classes || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => openPrintPreview({ title: 'Examination Admit Cards', landscape: false, suggestedFileName: 'SGTB_Admit_Cards.pdf' })}
                className="px-3.5 py-1.5 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-[#DCB860]"
              >
                <Eye className="w-3.5 h-3.5" /> Print Preview
              </button>
              <button onClick={() => exportPrintPdf({ suggestedFileName: 'SGTB_Admit_Cards.pdf' })} className="px-4 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Print / Export Admit Cards PDF
              </button>
            </div>
          </div>

          {admitData && (
            <div className="space-y-4 max-w-[210mm] mx-auto">
              {admitData.admitCards.map((ac: any) => (
                <div key={ac.student.id} className="bg-white border-2 border-[#0B1F3A] rounded-xl p-5 print-avoid-break">
                  <div className="flex items-center justify-between border-b-2 border-[#C89B3C] pb-3 mb-3">
                    <div className="flex items-center gap-3">
                      <SchoolCrest size={48} logoData={profile?.logoData} />
                      <div>
                        <h3 className="text-sm font-bold text-[#0B1F3A]">{profile?.schoolName}</h3>
                        <p className="text-[11px] text-slate-600">{profile?.address}</p>
                        <p className="text-xs font-bold text-[#A67C24] mt-0.5">
                          ADMIT CARD · {admitData.exam?.name} ({sessionName})
                        </p>
                      </div>
                    </div>
                    <div className="w-16 h-20 border border-slate-300 rounded flex items-center justify-center text-[10px] text-slate-400">
                      {ac.student.photoData ? (
                        <img src={ac.student.photoData} alt={ac.student.name} className="w-full h-full object-cover rounded" />
                      ) : (
                        'Photo'
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2 text-xs mb-3">
                    <div>Name: <strong>{ac.student.name}</strong></div>
                    <div>Father: <strong>{ac.student.fatherName}</strong></div>
                    <div>Roll No: <strong className="font-mono">{ac.student.rollNo}</strong></div>
                    <div>Admission No: <strong className="font-mono">{ac.student.admissionNo || ac.student.studentCode}</strong></div>
                    <div>Class-Sec: <strong>{ac.student.className}-{ac.student.sectionName}</strong></div>
                    <div>Room No: <strong className="font-mono text-[#0B1F3A]">{ac.roomNumber}</strong></div>
                    <div>Reporting Time: <strong className="font-mono">{ac.reportingTime}</strong></div>
                    <div className="sm:col-span-2 print:col-span-2">Exam Time: <strong className="font-mono">{ac.examTime}</strong></div>
                  </div>

                  {!ac.eligible && (
                    <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded text-xs text-red-800 font-semibold">
                      Eligibility Hold: {ac.eligibilityReason}
                    </div>
                  )}

                  {admitData.schedules.length > 0 && (
                    <div className="overflow-x-auto print:overflow-visible mb-4">
                    <table className="w-full text-[11px] border border-slate-300">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="py-1 px-2 text-left">Exam Date</th>
                          <th className="py-1 px-2 text-left">Subject</th>
                          <th className="py-1 px-2 text-left">Timing</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {admitData.schedules.map((sch: any) => (
                          <tr key={sch.subjectId}>
                            <td className="py-1 px-2 font-mono">{sch.examDate}</td>
                            <td className="py-1 px-2 font-medium">{sch.subjectName}</td>
                            <td className="py-1 px-2 font-mono">{sch.examTime}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  )}

                  <div className="flex justify-between pt-4 text-xs font-semibold text-[#0B1F3A]">
                    <span>Student Signature</span>
                    <span>Principal Signature & Seal</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
