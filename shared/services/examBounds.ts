import { DatabaseSync } from 'node:sqlite';

export interface ResolvedExamSubjectBounds {
  maxMarks: number;
  passingMarks: number;
  theoryMaxMarks: number | null;
  practicalMaxMarks: number | null;
  passingPct: number;
  isApplicable: boolean;
  isCustom: boolean;
  examIsActive: boolean;
}

export interface ExamTypeBoundRow {
  id: number;
  maxMarks: number;
  passingMarks: number;
  weightage: number;
  isActive: number;
}

export interface ExamSubjectConfigRow {
  examId: number;
  classId: number;
  subjectId: number;
  maxMarks: number;
  passingMarks: number;
  theoryMaxMarks?: number | null;
  practicalMaxMarks?: number | null;
  isApplicable: number;
}

export function resolveBoundsFromConfig(
  exam: { id?: number; maxMarks: number; passingMarks?: number; isActive?: number } | undefined,
  allocMaxMarks: number | undefined,
  customCfg:
    | {
        maxMarks: number;
        passingMarks: number;
        theoryMaxMarks?: number | null;
        practicalMaxMarks?: number | null;
        isApplicable: number;
      }
    | undefined
): ResolvedExamSubjectBounds {
  const examIsActive = exam ? Boolean(exam.isActive ?? 1) : true;
  if (customCfg) {
    const maxM = Number(customCfg.maxMarks);
    const passM = Number(customCfg.passingMarks);
    const tMax =
      customCfg.theoryMaxMarks !== null && customCfg.theoryMaxMarks !== undefined
        ? Number(customCfg.theoryMaxMarks)
        : null;
    const pMax =
      customCfg.practicalMaxMarks !== null && customCfg.practicalMaxMarks !== undefined
        ? Number(customCfg.practicalMaxMarks)
        : null;
    return {
      maxMarks: maxM,
      passingMarks: passM,
      theoryMaxMarks: tMax,
      practicalMaxMarks: pMax,
      passingPct: maxM > 0 ? (passM / maxM) * 100 : 33,
      isApplicable: Boolean(customCfg.isApplicable),
      isCustom: true,
      examIsActive,
    };
  }

  const baseExamMax = Number(exam?.maxMarks ?? allocMaxMarks ?? 100);
  const defaultMax =
    exam && baseExamMax < 100
      ? allocMaxMarks === 50
        ? Math.round(baseExamMax / 2)
        : baseExamMax
      : allocMaxMarks ?? baseExamMax;
  const defaultPassing =
    exam && allocMaxMarks !== 50 && defaultMax === baseExamMax && exam.passingMarks !== undefined
      ? Number(exam.passingMarks)
      : Math.max(1, Math.round(defaultMax * 0.33));

  return {
    maxMarks: defaultMax,
    passingMarks: defaultPassing,
    theoryMaxMarks: null,
    practicalMaxMarks: null,
    passingPct: defaultMax > 0 ? (defaultPassing / defaultMax) * 100 : 33,
    isApplicable: true,
    isCustom: false,
    examIsActive,
  };
}

export class ExamSchemeLookup {
  private db: DatabaseSync;
  private examMap = new Map<number, ExamTypeBoundRow>();
  private allocMap = new Map<string, { maxMarks: number; passingMarks: number; isActive: number }>();
  private cfgMap = new Map<string, ExamSubjectConfigRow>();
  private excludedSet = new Set<string>();

  constructor(db: DatabaseSync, sessionId: number, classId?: number) {
    this.db = db;
    const exams = this.db
      .prepare(
        'SELECT id, max_marks AS maxMarks, passing_marks AS passingMarks, weightage, is_active AS isActive FROM exam_types WHERE session_id = ?'
      )
      .all(sessionId) as unknown as ExamTypeBoundRow[];
    for (const ex of exams) {
      this.examMap.set(ex.id, ex);
    }

    const allocSql = classId
      ? 'SELECT class_id AS classId, subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, is_active AS isActive FROM class_subject_allocations WHERE session_id = ? AND class_id = ?'
      : 'SELECT class_id AS classId, subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, is_active AS isActive FROM class_subject_allocations WHERE session_id = ?';
    const allocs = (classId
      ? this.db.prepare(allocSql).all(sessionId, classId)
      : this.db.prepare(allocSql).all(sessionId)) as Array<{
      classId: number;
      subjectId: number;
      maxMarks: number;
      passingMarks: number;
      isActive: number;
    }>;
    for (const a of allocs) {
      this.allocMap.set(`${a.classId}:${a.subjectId}`, {
        maxMarks: Number(a.maxMarks),
        passingMarks: Number(a.passingMarks),
        isActive: Number(a.isActive),
      });
    }

    const cfgSql = classId
      ? 'SELECT exam_id AS examId, class_id AS classId, subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, theory_max_marks AS theoryMaxMarks, practical_max_marks AS practicalMaxMarks, is_applicable AS isApplicable FROM exam_subject_config WHERE session_id = ? AND class_id = ?'
      : 'SELECT exam_id AS examId, class_id AS classId, subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, theory_max_marks AS theoryMaxMarks, practical_max_marks AS practicalMaxMarks, is_applicable AS isApplicable FROM exam_subject_config WHERE session_id = ?';
    const cfgs = (classId
      ? this.db.prepare(cfgSql).all(sessionId, classId)
      : this.db.prepare(cfgSql).all(sessionId)) as unknown as ExamSubjectConfigRow[];
    for (const c of cfgs) {
      this.cfgMap.set(`${c.examId}:${c.classId}:${c.subjectId}`, c);
    }

    const choices = this.db
      .prepare('SELECT student_id AS studentId, subject_id AS subjectId FROM student_subject_choices WHERE session_id = ? AND is_opted = 0')
      .all(sessionId) as Array<{ studentId: number; subjectId: number }>;
    for (const ch of choices) {
      this.excludedSet.add(`${ch.studentId}:${ch.subjectId}`);
    }
  }

  getExam(examId: number): ExamTypeBoundRow | undefined {
    return this.examMap.get(examId);
  }

  getAlloc(classId: number, subjectId: number) {
    return this.allocMap.get(`${classId}:${subjectId}`);
  }

  resolve(examId: number, classId: number, subjectId: number): ResolvedExamSubjectBounds {
    const exam = this.examMap.get(examId);
    const alloc = this.allocMap.get(`${classId}:${subjectId}`);
    const custom = this.cfgMap.get(`${examId}:${classId}:${subjectId}`);
    return resolveBoundsFromConfig(exam, alloc?.maxMarks, custom);
  }

  isOpted(studentId: number, subjectId: number): boolean {
    return !this.excludedSet.has(`${studentId}:${subjectId}`);
  }
}

/**
 * Synchronizes stored marks_entries.max_marks with the live exam marking scheme
 * (exam_subject_config -> exam_types -> class_subject_allocations) without altering
 * any entered marks_obtained values.
 */
export function syncMarksEntriesMaxMarks(
  db: DatabaseSync,
  sessionId: number,
  scope?: { examId?: number; classId?: number; subjectId?: number }
): { updated: number } {
  const lookup = new ExamSchemeLookup(db, sessionId, scope?.classId);
  const where: string[] = ['session_id = ?'];
  const params: any[] = [sessionId];

  if (scope?.examId) {
    where.push('exam_id = ?');
    params.push(scope.examId);
  }
  if (scope?.classId) {
    where.push('class_id = ?');
    params.push(scope.classId);
  }
  if (scope?.subjectId) {
    where.push('subject_id = ?');
    params.push(scope.subjectId);
  }

  const rows = db
    .prepare(
      `SELECT id, exam_id AS examId, class_id AS classId, subject_id AS subjectId, max_marks AS maxMarks
       FROM marks_entries
       WHERE ${where.join(' AND ')}`
    )
    .all(...params) as Array<{
    id: number;
    examId: number;
    classId: number;
    subjectId: number;
    maxMarks: number;
  }>;

  const upd = db.prepare('UPDATE marks_entries SET max_marks = ? WHERE id = ?');
  let updated = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const r of rows) {
      const bound = lookup.resolve(r.examId, r.classId, r.subjectId);
      if (bound.maxMarks > 0 && Math.abs(Number(r.maxMarks) - bound.maxMarks) > 0.0001) {
        upd.run(bound.maxMarks, r.id);
        updated++;
      }
    }
    db.exec('COMMIT;');
  } catch (e) {
    db.exec('ROLLBACK;');
    throw e;
  }

  return { updated };
}

export function syncAllSessionsMarksMaxMarksForSubject(db: DatabaseSync, subjectId: number): { updated: number } {
  const sessions = db
    .prepare('SELECT DISTINCT session_id AS sessionId FROM marks_entries WHERE subject_id = ?')
    .all(subjectId) as Array<{ sessionId: number }>;
  let total = 0;
  for (const s of sessions) {
    total += syncMarksEntriesMaxMarks(db, s.sessionId, { subjectId }).updated;
  }
  return { updated: total };
}
