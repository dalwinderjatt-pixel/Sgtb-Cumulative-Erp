export type ExamApplicableScope = 'ALL' | 'NON_BOARD' | 'BOARD_10_12';

export interface ClassLike {
  id?: number;
  code?: string | null;
  name?: string | null;
}

export interface ExamLike {
  id?: number;
  code?: string | null;
  name?: string | null;
  applicableClasses?: string | null;
  applicable_classes?: string | null;
  sortOrder?: number;
  sort_order?: number;
  isActive?: number;
  is_active?: number;
}

const BOARD_CLASS_TOKENS = new Set(['10', '10TH', '12', '12TH', 'X', 'XII']);

/**
 * Returns true strictly for Class 10 (X) and Class 12 (XII and streams like XII-SCI/XII-COM/XII-HUM).
 * Uses whole-token matching so IX (9) and XI (11) are NEVER falsely matched.
 */
export function isBoardClass10Or12(cls?: ClassLike | null): boolean {
  if (!cls) return false;
  const code = String(cls.code || '').trim().toUpperCase();
  if (code) {
    if (
      code === 'X' ||
      code === '10' ||
      code === '10TH' ||
      code === 'XII' ||
      code === '12' ||
      code === '12TH' ||
      /^X[-_\s]/.test(code) ||
      /^10[-_\s]/.test(code) ||
      /^XII[-_\s]/.test(code) ||
      /^12[-_\s]/.test(code)
    ) {
      return true;
    }
  }
  const name = String(cls.name || '').trim().toUpperCase();
  if (name) {
    const tokens = name
      .replace(/[()[\],.:/]+/g, ' ')
      .split(/[\s\-_]+/)
      .filter(Boolean);
    if (tokens.some((t) => BOARD_CLASS_TOKENS.has(t))) {
      return true;
    }
  }
  return false;
}

export function normalizeExamScope(raw?: string | null): ExamApplicableScope | null {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'ALL' || val === 'NON_BOARD' || val === 'BOARD_10_12') {
    return val;
  }
  return null;
}

export function isPreboardExam(exam?: ExamLike | null): boolean {
  if (!exam) return false;
  const code = String(exam.code || '').trim().toUpperCase();
  const name = String(exam.name || '').trim().toUpperCase();
  return (
    code === 'PB1' ||
    code === 'PB2' ||
    code === 'PREBOARD1' ||
    code === 'PREBOARD2' ||
    code === 'PRE-BOARD-1' ||
    code === 'PRE-BOARD-2' ||
    /PRE[\s\-]*BOARD/i.test(name)
  );
}

export function isClass10(cls?: ClassLike | null): boolean {
  if (!cls) return false;
  const code = String(cls.code || '').trim().toUpperCase();
  if (code === 'X' || code === '10' || code === '10TH' || /^X[-_\s]/.test(code) || /^10[-_\s]/.test(code)) {
    return true;
  }
  const name = String(cls.name || '').trim().toUpperCase();
  if (!name) return false;
  const tokens = name.replace(/[()[\],.:/]+/g, ' ').split(/[\s\-_]+/).filter(Boolean);
  return tokens.some((t) => t === '10' || t === '10TH' || t === 'X');
}

export function isClass12(cls?: ClassLike | null): boolean {
  if (!cls) return false;
  const code = String(cls.code || '').trim().toUpperCase();
  if (code === 'XII' || code === '12' || code === '12TH' || /^XII[-_\s]/.test(code) || /^12[-_\s]/.test(code)) {
    return true;
  }
  const name = String(cls.name || '').trim().toUpperCase();
  if (!name) return false;
  const tokens = name.replace(/[()[\],.:/]+/g, ' ').split(/[\s\-_]+/).filter(Boolean);
  return tokens.some((t) => t === '12' || t === '12TH' || t === 'XII');
}

export function resolveExamApplicableScope(exam?: ExamLike | null): ExamApplicableScope {
  const explicit = normalizeExamScope(exam?.applicableClasses ?? exam?.applicable_classes);
  if (explicit) return explicit;

  const code = String(exam?.code || '').trim().toUpperCase();
  if (isPreboardExam(exam)) {
    return 'BOARD_10_12';
  }
  if (code === 'UT2' || code === 'ANN' || code === 'ANNUAL') {
    return 'NON_BOARD';
  }
  return 'ALL';
}

export function isExamApplicableToClass(exam?: ExamLike | null, cls?: ClassLike | null): boolean {
  if (!cls) return true;
  const scope = resolveExamApplicableScope(exam);
  if (scope === 'ALL') return true;
  const isBoard = isBoardClass10Or12(cls);
  return scope === 'BOARD_10_12' ? isBoard : !isBoard;
}

export function filterExamsForClass<T extends ExamLike>(exams: T[], cls?: ClassLike | null): T[] {
  if (!cls) return exams;
  return exams.filter((ex) => isExamApplicableToClass(ex, cls));
}

export function getExamScopeLabel(scope?: string | null): string {
  const norm = normalizeExamScope(scope) || 'ALL';
  if (norm === 'BOARD_10_12') return 'Class 10 & 12 Only';
  if (norm === 'NON_BOARD') return 'Classes Nur–IX & XI';
  return 'All Classes';
}

export function shortExamCodeLabel(exam?: { code?: string | null; name?: string | null } | string | null): string {
  const raw = typeof exam === 'string' ? exam : exam?.code || exam?.name || '';
  const c = String(raw).trim().toUpperCase();
  if (c === 'UT1') return 'UT-I';
  if (c === 'UT2') return 'UT-II';
  if (c === 'HY') return 'HY';
  if (c === 'ANN' || c === 'ANNUAL') return 'AN';
  if (c === 'PRAC' || c === 'PRACTICAL') return 'Prac';
  if (c === 'PB1' || c === 'PREBOARD1') return 'PB-I';
  if (c === 'PB2' || c === 'PREBOARD2') return 'PB-II';
  return typeof exam === 'string' ? raw : exam?.name || c;
}

export function getConsolidatedExamLabel(
  mode: 'HALF_YEARLY_CONSOLIDATED' | 'ANNUAL_CONSOLIDATED',
  cls?: ClassLike | null
): string {
  if (mode === 'HALF_YEARLY_CONSOLIDATED') {
    return 'Half-Yearly Consolidated (UT-I + Half Yearly)';
  }
  if (isBoardClass10Or12(cls)) {
    return 'All Exams (HY Cons. · Preboard I · Preboard II)';
  }
  return 'Annual Consolidated (UT-I + HY + UT-II + Annual)';
}

/**
 * Maps an exam ID when the user switches between a regular class (UT-II / Annual)
 * and a board class 10/12 (Preboard I / Preboard II), keeping selection intuitive.
 */
export function pickEquivalentExamId<T extends ExamLike & { id: number }>(
  currentExamId: number,
  allExams: T[],
  targetClass?: ClassLike | null
): number {
  const applicable = filterExamsForClass(allExams, targetClass);
  if (applicable.length === 0) return currentExamId;
  if (applicable.some((e) => e.id === currentExamId)) return currentExamId;

  const currentExam = allExams.find((e) => e.id === currentExamId);
  const curCode = String(currentExam?.code || '').trim().toUpperCase();
  const swapMap: Record<string, string[]> = {
    UT2: ['PB1', 'PREBOARD1'],
    ANN: ['PB2', 'PREBOARD2'],
    PB1: ['UT2'],
    PREBOARD1: ['UT2'],
    PB2: ['ANN', 'ANNUAL'],
    PREBOARD2: ['ANN', 'ANNUAL'],
  };
  const candidates = swapMap[curCode] || [];
  for (const cand of candidates) {
    const match = applicable.find((e) => String(e.code || '').trim().toUpperCase() === cand);
    if (match) return match.id;
  }
  return applicable[0].id;
}

const ONES = [
  'ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
  'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN',
];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
const ORDINAL_DAYS = [
  '', 'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH', 'NINTH', 'TENTH',
  'ELEVENTH', 'TWELFTH', 'THIRTEENTH', 'FOURTEENTH', 'FIFTEENTH', 'SIXTEENTH', 'SEVENTEENTH', 'EIGHTEENTH', 'NINETEENTH', 'TWENTIETH',
  'TWENTY FIRST', 'TWENTY SECOND', 'TWENTY THIRD', 'TWENTY FOURTH', 'TWENTY FIFTH', 'TWENTY SIXTH', 'TWENTY SEVENTH', 'TWENTY EIGHTH', 'TWENTY NINTH', 'THIRTIETH', 'THIRTY FIRST',
];
const MONTHS_UPPER = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

function intToWordsUpper(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const r = num % 10;
    return r > 0 ? `${TENS[t]} ${ONES[r]}` : TENS[t];
  }
  if (num < 1000) {
    const h = Math.floor(num / 100);
    const r = num % 100;
    return r > 0 ? `${ONES[h]} HUNDRED ${intToWordsUpper(r)}` : `${ONES[h]} HUNDRED`;
  }
  if (num < 100000) {
    const th = Math.floor(num / 1000);
    const r = num % 1000;
    return r > 0 ? `${intToWordsUpper(th)} THOUSAND ${intToWordsUpper(r)}` : `${intToWordsUpper(th)} THOUSAND`;
  }
  return String(num);
}

export function numberToWordsUpper(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
  const n = Number(val);
  const rounded = Math.round(n * 10) / 10;
  const intPart = Math.floor(Math.abs(rounded));
  const fracPart = Math.round((Math.abs(rounded) - intPart) * 10);
  if (fracPart > 0) {
    return `${intToWordsUpper(intPart)} POINT ${ONES[fracPart]}`;
  }
  return intToWordsUpper(intPart);
}

export function formatDobShort(raw?: string | null): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

export function formatDobWordsUpper(raw?: string | null): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).toUpperCase();
  const day = d.getDate();
  const month = MONTHS_UPPER[d.getMonth()] || '';
  const year = d.getFullYear();
  const dayOrd = ORDINAL_DAYS[day] || `${String(day).padStart(2, '0')}`;
  return `${dayOrd} ${month} ${intToWordsUpper(year)}`;
}
