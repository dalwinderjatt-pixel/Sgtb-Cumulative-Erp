import React from 'react';
import {
  formatDobShort,
  formatDobWordsUpper,
  isClass12,
  numberToWordsUpper,
} from '../../shared/config/exams';
import { SchoolCrest } from './SchoolCrest';

interface PreboardReportCardProps {
  stu: any;
  profile: any;
  sessionName: string;
  examName: string;
  classNameLabel: string;
  sectionNameLabel: string;
  classObj?: { code?: string; name?: string } | null;
}

const fmtMark = (val: number | null | undefined): string => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
  const n = Number(val);
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
};

const withHonorific = (raw: string | undefined, prefix: 'MR.' | 'MRS.'): string => {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '—';
  if (/^(MR|MRS|MS|DR|SHRI|SMT|LATE)\.?\s+/.test(s)) return s;
  return `${prefix} ${s}`;
};

export const PreboardReportCard: React.FC<PreboardReportCardProps> = ({
  stu,
  profile,
  sessionName,
  examName,
  classNameLabel,
  sectionNameLabel,
  classObj,
}) => {
  const isXII = isClass12(classObj || { name: classNameLabel });
  const yearMatch = String(sessionName || '').match(/(\d{4})\s*$/);
  const examYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());

  const shortClassCode = String(classObj?.code || classNameLabel || '')
    .replace(/^class\s*/i, '')
    .replace(/^XII/i, '12')
    .replace(/^X$/i, '10')
    .trim();
  const classSecLabel = [shortClassCode, sectionNameLabel].filter(Boolean).join('-');

  const schoolNameEn = String(profile?.schoolName || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL').toUpperCase();
  const schoolAddressEn = String(profile?.address || 'DABKA, BARAPURA').toUpperCase();
  const schoolCode = String(profile?.affiliationNo || profile?.schoolCode || '').trim();
  const todayStr = `${new Date().getMonth() + 1}/${new Date().getDate()}/${new Date().getFullYear()}`;

  const activeSubjects: any[] = (stu.subjects || []).filter((s: any) => s.result !== 'EX');
  let mainSubjects = activeSubjects.filter((s: any) => !s.isAdditional);
  const additionalSubjects = activeSubjects.filter((s: any) => Boolean(s.isAdditional));

  // Mirror CBSE screenshot ordering: highest marks first when Best-of-5 is applied
  if (stu.bestOfFiveApplied) {
    mainSubjects = [...mainSubjects].sort((a, b) => {
      const sa = a.marksObtained !== null && a.marksObtained !== undefined ? Number(a.marksObtained) : -1;
      const sb = b.marksObtained !== null && b.marksObtained !== undefined ? Number(b.marksObtained) : -1;
      return sb - sa;
    });
  }

  const renderSubjectRow = (sub: any) => {
    const eb = (sub.examBreakdown || [])[0] || {};
    const code = String(eb.resultCode || '').toUpperCase();
    const isAbsent = code === 'AB' || sub.result === 'FAIL (AB)';
    const isNA = code === 'NA';
    const hasNumeric = !isAbsent && !isNA && sub.marksObtained !== null && sub.marksObtained !== undefined;
    const isFail = sub.result === 'FAIL' || sub.result === 'FAIL (AB)';

    const theoryCell = isAbsent
      ? 'AB'
      : isNA
      ? 'NA'
      : sub.theoryMarks !== null && sub.theoryMarks !== undefined
      ? fmtMark(sub.theoryMarks)
      : '—';
    const pracCell = isAbsent
      ? 'AB'
      : isNA
      ? 'NA'
      : sub.practicalMarks !== null && sub.practicalMarks !== undefined
      ? fmtMark(sub.practicalMarks)
      : '—';
    const totalCell = hasNumeric ? fmtMark(sub.marksObtained) : '';
    const wordsCell = hasNumeric ? numberToWordsUpper(sub.marksObtained) : '';
    const gradeCell = hasNumeric ? String(sub.grade || '') : '';

    return (
      <tr key={sub.subjectId} className="text-[12px] leading-snug">
        <td className="border-r border-black px-2 py-2 text-center font-semibold font-mono tabular-nums align-middle">
          {sub.subjectCode || '—'}
        </td>
        <td className="border-r border-black px-2.5 py-2 text-left font-bold uppercase align-middle">
          {String(sub.displaySubjectName || sub.subjectName || '').toUpperCase()}
        </td>
        <td className="border-r border-black px-1.5 py-2 text-center font-mono tabular-nums align-middle">
          {theoryCell}
        </td>
        <td className="border-r border-black px-1.5 py-2 text-center font-mono tabular-nums align-middle">
          {pracCell}
        </td>
        <td className="border-r border-black px-1.5 py-2 text-center font-bold font-mono tabular-nums align-middle">
          {totalCell ? (
            <span className={isFail ? 'underline decoration-black decoration-2 underline-offset-2' : ''}>
              {totalCell}
            </span>
          ) : null}
        </td>
        <td className="border-r border-black px-2.5 py-2 text-left text-[11px] font-medium uppercase align-middle">
          {wordsCell}
        </td>
        <td className="px-2 py-2 text-center font-semibold align-middle">
          {gradeCell}
        </td>
      </tr>
    );
  };

  return (
    <div
      className="w-[210mm] max-w-full min-h-[278mm] mx-auto bg-white text-black px-7 py-6 border border-slate-300 shadow-sm print:w-full print:min-h-0 print:border-0 print:shadow-none print:px-4 print:py-3 flex flex-col justify-between"
      style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
    >
      <div>
        {/* Crest & Bilingual Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-2">
            <SchoolCrest size={84} logoData={profile?.logoData} />
          </div>
          <h1 className="text-[22px] font-bold leading-tight text-black tracking-wide">
            श्री गुरु तेग बहादुर प्लैटिनम स्कूल
          </h1>
          <h2 className="text-[19px] font-extrabold leading-tight text-black tracking-wider mt-1">
            {schoolNameEn}
          </h2>
          <p className="text-[12px] font-medium text-[#4A4373] mt-1">
            अंक विवरणिका सह प्रमाणपत्र
          </p>
          <p className="text-[14px] font-bold underline decoration-black underline-offset-4 mt-1.5 tracking-wide">
            MARKSHEET STATEMENT CUM CERTIFICATE
          </p>
          <p className="text-[13px] font-bold mt-1">
            {isXII ? `उच्च माध्यमिक विद्यालय परीक्षा, ${examYear}` : `माध्यमिक विद्यालय परीक्षा, ${examYear}`}
          </p>
          <p className="text-[13px] font-bold underline decoration-black underline-offset-4 mt-0.5 tracking-wide">
            {isXII ? `SENIOR SECONDARY SCHOOL EXAMINATION, ${examYear}` : `SECONDARY SCHOOL EXAMINATION, ${examYear}`}
          </p>
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-700 mt-1">
            {examName}
          </p>
        </div>

        {/* Bilingual Student Certification Block */}
        <div className="mt-5 text-[12px] leading-6 text-black space-y-0.5">
          <p className="font-medium">यह प्रमाणित किया जाता है कि</p>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-5 font-bold">This is to certify that</span>
            <span className="col-span-7 font-bold uppercase">{String(stu.studentName || '').toUpperCase()}</span>
          </div>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-5 font-bold">अनुक्रमांक / Roll No.</span>
            <span className="col-span-4 font-bold font-mono tabular-nums">
              {stu.admissionNo || stu.studentCode || stu.rollNo}
            </span>
            <span className="col-span-3 font-bold text-left">{classSecLabel}</span>
          </div>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-5 font-bold">माता का नाम / Mother&apos;s Name</span>
            <span className="col-span-7 font-bold uppercase">{withHonorific(stu.motherName, 'MRS.')}</span>
          </div>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-5 font-bold">पिता / अभिभावक का नाम / Father&apos;s / Guardian&apos;s Name</span>
            <span className="col-span-7 font-bold uppercase">{withHonorific(stu.fatherName, 'MR.')}</span>
          </div>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-5 font-bold">जन्म तिथि / Date of Birth</span>
            <span className="col-span-2 font-bold font-mono tabular-nums">{formatDobShort(stu.dob)}</span>
            <span className="col-span-5 font-bold text-[11px] uppercase">{formatDobWordsUpper(stu.dob)}</span>
          </div>
          <div className="grid grid-cols-12 gap-x-2 items-baseline border-b border-slate-200 pb-0.5">
            <span className="col-span-3 font-bold">विद्यालय / School</span>
            <span className="col-span-2 font-bold font-mono tabular-nums text-[11px]">
              {schoolCode ? `${schoolCode}-` : ''}
            </span>
            <span className="col-span-7 font-bold text-[11px] uppercase">
              {schoolNameEn}, {schoolAddressEn}
            </span>
          </div>
          <p className="font-bold pt-1 text-[12px]">
            की शैक्षणिक उपलब्धियां निम्नानुसार हैं has scholastic Achievements as under:
          </p>
        </div>

        {/* Marks Table (Exact Screenshot Columns) */}
        <div className="mt-2.5 overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse border-[1.5px] border-black text-black">
            <colgroup>
              <col style={{ width: '11%' }} />
              <col style={{ width: '31%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '21%' }} />
              <col style={{ width: '11%' }} />
            </colgroup>
            <thead className="bg-[#E6E6E6] text-[10.5px] font-bold">
              <tr>
                <th rowSpan={2} className="border border-black px-1.5 py-2 text-center leading-tight">
                  SUB. CODE /<br />विषय कोड
                </th>
                <th rowSpan={2} className="border border-black px-2 py-2 text-center leading-tight">
                  SUBJECT / विषय
                </th>
                <th colSpan={4} className="border border-black px-2 py-1.5 text-center tracking-wide">
                  प्राप्तांक &nbsp; MARKS OBTAINED
                </th>
                <th rowSpan={2} className="border border-black px-1 py-2 text-center leading-tight">
                  स्थितीय ग्रेड /<br />POSITIONAL<br />GRADE
                </th>
              </tr>
              <tr>
                <th className="border border-black px-1 py-1.5 text-center leading-tight">
                  लिखित /<br />THEORY
                </th>
                <th className="border border-black px-1 py-1.5 text-center leading-tight">
                  आं.मू.<br />I A / प्रा.<br />PR
                </th>
                <th className="border border-black px-1 py-1.5 text-center leading-tight">
                  योग /<br />TOTAL
                </th>
                <th className="border border-black px-1.5 py-1.5 text-center leading-tight">
                  योग (शब्दों में) /<br />TOTAL (IN WORDS)
                </th>
              </tr>
            </thead>
            <tbody>
              {mainSubjects.map((sub) => renderSubjectRow(sub))}

              {additionalSubjects.length > 0 && (
                <>
                  <tr>
                    <td className="border-r border-black py-1.5" />
                    <td className="border-r border-black px-2.5 py-1.5 text-center text-[11.5px] font-bold uppercase tracking-wide">
                      ADDITIONAL SUBJECT
                    </td>
                    <td className="border-r border-black py-1.5" />
                    <td className="border-r border-black py-1.5" />
                    <td className="border-r border-black py-1.5" />
                    <td className="border-r border-black py-1.5" />
                    <td className="py-1.5" />
                  </tr>
                  {additionalSubjects.map((sub) => renderSubjectRow(sub))}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Result & Best-of-5 Percentage Summary */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-[14px] font-bold">
          <span>
            RESULT / परिणाम &nbsp;&nbsp;
            <span className={stu.finalResult === 'FAIL' ? 'text-black' : 'text-black'}>
              {stu.finalResult === 'PENDING' ? 'PENDING' : stu.finalResult === 'PASS' ? 'PASS' : 'FAIL'}
            </span>
          </span>
          <span className="font-mono tabular-nums">
            <span style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>PERCENTAGE</span>
            &nbsp;&nbsp;&nbsp;{Number(stu.percentage || 0).toFixed(2)}%
          </span>
        </div>

        {stu.bestOfFiveApplied && (
          <p className="mt-1.5 text-center text-[10px] italic text-slate-600">
            * Percentage &amp; Result calculated from best 5 scoring subjects out of {activeSubjects.length} ({Number(stu.totalObtained || 0)}/{Number(stu.totalMax || 500)}). Lowest-scoring subject shown under Additional Subject.
          </p>
        )}
      </div>

      {/* Footer Place, Date & Signatures */}
      <div className="mt-14 pt-6 flex items-end justify-between text-[12px] font-bold">
        <div className="space-y-2">
          <p>बड़ापुरा &nbsp; BARAPURA</p>
          <p className="font-normal">
            दिनांक Dated: <span className="font-semibold font-mono tabular-nums">{todayStr}</span>
          </p>
        </div>
        <div className="text-center min-w-[200px]">
          <div className="border-t border-black pt-1.5 text-[11px] font-bold uppercase tracking-wide">
            Principal / Controller of Exams
          </div>
        </div>
      </div>
    </div>
  );
};
