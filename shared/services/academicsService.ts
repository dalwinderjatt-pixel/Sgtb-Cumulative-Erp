import type { DatabaseSync } from 'node:sqlite';
import {
  filterExamsForClass,
  isClass10,
  isExamApplicableToClass,
  isPreboardExam,
  normalizeExamScope,
  pickEquivalentExamId,
  resolveExamApplicableScope,
} from '../config/exams.ts';
import type { CoreService } from './coreService.ts';
import { ExamSchemeLookup, resolveBoundsFromConfig, syncMarksEntriesMaxMarks } from './examBounds.ts';

function isPusSubjectLike(subjectCode?: string, subjectName?: string): boolean {
  const code = String(subjectCode || '').trim().toUpperCase();
  const normName = String(subjectName || '').trim().toLowerCase().replace(/\s+/g, '');
  return (
    code === 'PUS' ||
    normName === 'p/u/s' ||
    normName === 'pus' ||
    /punjabi.*urdu.*sanskrit/i.test(String(subjectName || ''))
  );
}

function extractThirdLangDisplayName(streamGroup?: string): 'Punjabi' | 'Urdu' | 'Sanskrit' | null {
  const raw = String(streamGroup || '').trim();
  if (!raw) return null;
  if (/\bpunjabi\b/i.test(raw)) return 'Punjabi';
  if (/\burdu\b/i.test(raw)) return 'Urdu';
  if (/\bsanskrit\b/i.test(raw)) return 'Sanskrit';
  return null;
}

export class AcademicsService {
  private db: DatabaseSync;
  private core: CoreService;

  constructor(db: DatabaseSync, core: CoreService) {
    this.db = db;
    this.core = core;
  }

  // ---- EXAM CONFIGURATION & GRADING ----
  saveExamType(
    payload: {
      id?: number;
      sessionId: number;
      name: string;
      code: string;
      examDate: string;
      maxMarks: number;
      passingMarks: number;
      weightage: number;
      sortOrder: number;
      applicableClasses?: string;
      isActive?: number;
    },
    user: string
  ) {
    if (payload.weightage < 0 || payload.weightage > 100) {
      throw new Error('Weightage must be between 0 and 100.');
    }
    if (payload.passingMarks > payload.maxMarks) {
      throw new Error('Passing marks cannot exceed maximum marks.');
    }
    const scope =
      normalizeExamScope(payload.applicableClasses) ||
      resolveExamApplicableScope({ code: payload.code, name: payload.name });

    if (payload.id) {
      this.db
        .prepare(
          `UPDATE exam_types SET name=?, code=?, exam_date=?, max_marks=?, passing_marks=?, weightage=?, sort_order=?, applicable_classes=?, is_active=? WHERE id=?`
        )
        .run(
          payload.name,
          payload.code,
          payload.examDate,
          payload.maxMarks,
          payload.passingMarks,
          payload.weightage,
          payload.sortOrder,
          scope,
          payload.isActive ?? 1,
          payload.id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          payload.sessionId,
          payload.name,
          payload.code,
          payload.examDate,
          payload.maxMarks,
          payload.passingMarks,
          payload.weightage,
          payload.sortOrder,
          scope
        );
    }

    let targetSessionId = payload.sessionId;
    if (!targetSessionId && payload.id) {
      const exRow = this.db.prepare('SELECT session_id AS sessionId FROM exam_types WHERE id = ?').get(payload.id) as { sessionId: number } | undefined;
      if (exRow) targetSessionId = exRow.sessionId;
    }

    const synced = targetSessionId
      ? syncMarksEntriesMaxMarks(this.db, targetSessionId, payload.id ? { examId: payload.id } : undefined)
      : { updated: 0 };

    const activeExams = targetSessionId
      ? (this.db
          .prepare(
            "SELECT code, name, weightage, COALESCE(applicable_classes, 'ALL') AS applicableClasses FROM exam_types WHERE session_id = ? AND is_active = 1"
          )
          .all(targetSessionId) as Array<{ code: string; name: string; weightage: number; applicableClasses: string }>)
      : [];
    const regularWeight = activeExams
      .filter((e) => resolveExamApplicableScope(e) !== 'BOARD_10_12')
      .reduce((s, e) => s + Number(e.weightage || 0), 0);
    const boardWeight = activeExams
      .filter((e) => resolveExamApplicableScope(e) !== 'NON_BOARD')
      .reduce((s, e) => s + Number(e.weightage || 0), 0);

    this.core.logAudit(
      'Exams',
      'SAVE_EXAM',
      payload.code,
      `Saved exam ${payload.name} (${scope}, max ${payload.maxMarks}, pass ${payload.passingMarks}, weightage ${payload.weightage}%; synced ${synced.updated} marks rows)`,
      user
    );
    return {
      totalActiveWeightage: regularWeight,
      regularWeightage: regularWeight,
      boardWeightage: boardWeight,
      isWeightageBalanced: Math.abs(regularWeight - 100) < 0.01 && Math.abs(boardWeight - 100) < 0.01,
      syncedMarksRows: synced.updated,
    };
  }

  validateWeightages(sessionId: number, weightages: Array<{ id: number; weightage: number }>, user: string) {
    const sum = weightages.reduce((acc, w) => acc + Number(w.weightage || 0), 0);
    if (Math.abs(sum - 100) > 0.01) {
      throw new Error(`Sum of active exam weightages must equal 100% (currently ${sum}%).`);
    }
    const upd = this.db.prepare('UPDATE exam_types SET weightage = ? WHERE id = ? AND session_id = ?');
    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const w of weightages) {
        upd.run(w.weightage, w.id, sessionId);
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.core.logAudit('Exams', 'UPDATE_WEIGHTAGES', String(sessionId), 'Updated exam weightages totaling 100%', user);
  }

  toggleExamLockOrApproval(
    payload: { examId: number; action: 'lock' | 'unlock' | 'approve' | 'revoke_approval' },
    user: string
  ) {
    if (payload.action === 'lock') {
      this.db.prepare('UPDATE exam_types SET is_locked = 1 WHERE id = ?').run(payload.examId);
      this.db.prepare('UPDATE marks_entries SET is_locked = 1 WHERE exam_id = ?').run(payload.examId);
    } else if (payload.action === 'unlock') {
      this.db.prepare('UPDATE exam_types SET is_locked = 0 WHERE id = ?').run(payload.examId);
      this.db.prepare('UPDATE marks_entries SET is_locked = 0 WHERE exam_id = ?').run(payload.examId);
    } else if (payload.action === 'approve') {
      this.db.prepare('UPDATE exam_types SET is_approved = 1, approved_by = ?, is_locked = 1 WHERE id = ?').run(user, payload.examId);
      this.db.prepare('UPDATE marks_entries SET is_locked = 1 WHERE exam_id = ?').run(payload.examId);
    } else {
      this.db.prepare('UPDATE exam_types SET is_approved = 0, approved_by = NULL WHERE id = ?').run(payload.examId);
    }
    this.core.logAudit('Exams', payload.action.toUpperCase(), String(payload.examId), `Exam ${payload.action}`, user);
  }

  saveGradingRule(
    payload: { id?: number; grade: string; minPercentage: number; maxPercentage: number; gradePoint: number; remarks: string; isActive?: number },
    user: string
  ) {
    if (payload.minPercentage > payload.maxPercentage) {
      throw new Error('Minimum percentage cannot exceed maximum percentage.');
    }
    if (payload.id) {
      this.db
        .prepare('UPDATE grading_rules SET grade=?, min_percentage=?, max_percentage=?, grade_point=?, remarks=?, is_active=? WHERE id=?')
        .run(payload.grade, payload.minPercentage, payload.maxPercentage, payload.gradePoint, payload.remarks, payload.isActive ?? 1, payload.id);
    } else {
      this.db
        .prepare('INSERT INTO grading_rules (grade, min_percentage, max_percentage, grade_point, remarks, is_active) VALUES (?, ?, ?, ?, ?, 1)')
        .run(payload.grade, payload.minPercentage, payload.maxPercentage, payload.gradePoint, payload.remarks);
    }
    this.core.logAudit('Exams', 'SAVE_GRADING_RULE', payload.grade, `Saved grading boundary ${payload.grade}`, user);
  }

  applyStandardExamDefaults(sessionId: number, user: string) {
    const defaults: Array<[string, number, number]> = [
      ['UT1', 20, 7],
      ['HY', 80, 27],
      ['UT2', 20, 7],
      ['ANN', 80, 27],
      ['PB1', 100, 33],
      ['PB2', 100, 33],
    ];
    const upd = this.db.prepare(
      'UPDATE exam_types SET max_marks = ?, passing_marks = ? WHERE session_id = ? AND UPPER(code) = ?'
    );
    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const [code, maxM, passM] of defaults) {
        upd.run(maxM, passM, sessionId, code);
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    const synced = syncMarksEntriesMaxMarks(this.db, sessionId);
    this.core.logAudit(
      'Exams',
      'APPLY_STANDARD_MARKS',
      String(sessionId),
      `Set default exam max marks: UT-I (20), Half Yearly (80), UT-II (20), Annual (80), Preboard I (80 Th + 20 Pr = 100), Preboard II (80 Th + 20 Pr = 100); synced ${synced.updated} marks rows`,
      user
    );
    return { ok: true, syncedMarksRows: synced.updated };
  }

  saveExamSubjectConfigBatch(
    payload: {
      sessionId: number;
      classId: number;
      entries: Array<{
        subjectId: number;
        examId: number;
        maxMarks: number;
        passingMarks: number;
        theoryMaxMarks?: number | null;
        practicalMaxMarks?: number | null;
        isApplicable?: boolean;
      }>;
    },
    user: string
  ) {
    for (const entry of payload.entries) {
      const maxM = Number(entry.maxMarks);
      const passM = Number(entry.passingMarks);
      if (Number.isNaN(maxM) || maxM <= 0) {
        throw new Error('Maximum marks must be greater than 0.');
      }
      if (Number.isNaN(passM) || passM < 0 || passM > maxM) {
        throw new Error(`Passing marks (${passM}) must be between 0 and maximum marks (${maxM}).`);
      }
      const hasTh = entry.theoryMaxMarks !== undefined && entry.theoryMaxMarks !== null;
      const hasPr = entry.practicalMaxMarks !== undefined && entry.practicalMaxMarks !== null;
      if (hasTh || hasPr) {
        const thM = hasTh ? Number(entry.theoryMaxMarks) : 0;
        const prM = hasPr ? Number(entry.practicalMaxMarks) : 0;
        if (Number.isNaN(thM) || thM < 0 || Number.isNaN(prM) || prM < 0) {
          throw new Error('Theory and Practical maximum marks must be non-negative numbers.');
        }
        if (Math.abs(thM + prM - maxM) > 0.01) {
          throw new Error(`Theory (${thM}) + Practical (${prM}) must equal Maximum marks (${maxM}).`);
        }
      }
    }

    const upsert = this.db.prepare(`
      INSERT INTO exam_subject_config (session_id, exam_id, class_id, subject_id, max_marks, passing_marks, theory_max_marks, practical_max_marks, is_applicable)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id, exam_id, class_id, subject_id) DO UPDATE SET
        max_marks = excluded.max_marks,
        passing_marks = excluded.passing_marks,
        theory_max_marks = excluded.theory_max_marks,
        practical_max_marks = excluded.practical_max_marks,
        is_applicable = excluded.is_applicable
    `);

    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const entry of payload.entries) {
        const hasSplit =
          (entry.theoryMaxMarks !== undefined && entry.theoryMaxMarks !== null) ||
          (entry.practicalMaxMarks !== undefined && entry.practicalMaxMarks !== null);
        upsert.run(
          payload.sessionId,
          entry.examId,
          payload.classId,
          entry.subjectId,
          Number(entry.maxMarks),
          Number(entry.passingMarks),
          hasSplit ? Number(entry.theoryMaxMarks ?? 0) : null,
          hasSplit ? Number(entry.practicalMaxMarks ?? 0) : null,
          entry.isApplicable === false ? 0 : 1
        );
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }

    const synced = syncMarksEntriesMaxMarks(this.db, payload.sessionId, { classId: payload.classId });

    this.core.logAudit(
      'Exams',
      'SAVE_CLASS_SUBJECT_EXAM_CONFIG',
      String(payload.classId),
      `Saved ${payload.entries.length} class-subject exam marking rules (synced ${synced.updated} marks rows)`,
      user
    );
    return { saved: payload.entries.length, syncedMarksRows: synced.updated };
  }

  clearClassExamSubjectConfigs(payload: { sessionId: number; classId: number }, user: string) {
    const res = this.db
      .prepare('DELETE FROM exam_subject_config WHERE session_id = ? AND class_id = ?')
      .run(payload.sessionId, payload.classId);
    const synced = syncMarksEntriesMaxMarks(this.db, payload.sessionId, { classId: payload.classId });
    this.core.logAudit(
      'Exams',
      'CLEAR_CLASS_SUBJECT_EXAM_CONFIG',
      String(payload.classId),
      `Reset ${res.changes} custom class-subject exam marking rules to default (synced ${synced.updated} marks rows)`,
      user
    );
    return { cleared: Number(res.changes || 0), syncedMarksRows: synced.updated };
  }

  copyClassExamSubjectConfigs(
    payload: { sessionId: number; fromClassId: number; toClassId: number },
    user: string
  ) {
    if (payload.fromClassId === payload.toClassId) {
      throw new Error('Source and target class cannot be the same.');
    }
    const sourceRows = this.db
      .prepare(
        'SELECT exam_id AS examId, subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, theory_max_marks AS theoryMaxMarks, practical_max_marks AS practicalMaxMarks, is_applicable AS isApplicable FROM exam_subject_config WHERE session_id = ? AND class_id = ?'
      )
      .all(payload.sessionId, payload.fromClassId) as Array<{
      examId: number;
      subjectId: number;
      maxMarks: number;
      passingMarks: number;
      theoryMaxMarks: number | null;
      practicalMaxMarks: number | null;
      isApplicable: number;
    }>;

    const targetAllocSubjects = new Set(
      (
        this.db
          .prepare('SELECT subject_id AS subjectId FROM class_subject_allocations WHERE session_id = ? AND class_id = ? AND is_active = 1')
          .all(payload.sessionId, payload.toClassId) as Array<{ subjectId: number }>
      ).map((r) => r.subjectId)
    );

    const upsert = this.db.prepare(`
      INSERT INTO exam_subject_config (session_id, exam_id, class_id, subject_id, max_marks, passing_marks, theory_max_marks, practical_max_marks, is_applicable)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id, exam_id, class_id, subject_id) DO UPDATE SET
        max_marks = excluded.max_marks,
        passing_marks = excluded.passing_marks,
        theory_max_marks = excluded.theory_max_marks,
        practical_max_marks = excluded.practical_max_marks,
        is_applicable = excluded.is_applicable
    `);

    let copied = 0;
    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const r of sourceRows) {
        if (!targetAllocSubjects.has(r.subjectId)) continue;
        upsert.run(
          payload.sessionId,
          r.examId,
          payload.toClassId,
          r.subjectId,
          r.maxMarks,
          r.passingMarks,
          r.theoryMaxMarks ?? null,
          r.practicalMaxMarks ?? null,
          r.isApplicable
        );
        copied++;
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }

    const synced = syncMarksEntriesMaxMarks(this.db, payload.sessionId, { classId: payload.toClassId });

    this.core.logAudit(
      'Exams',
      'COPY_CLASS_SUBJECT_EXAM_CONFIG',
      `${payload.fromClassId}->${payload.toClassId}`,
      `Copied ${copied} marking rules across matching subjects (synced ${synced.updated} marks rows)`,
      user
    );
    return { copied, syncedMarksRows: synced.updated };
  }

  private resolveExamSubjectBounds(
    sessionId: number,
    classId: number,
    subjectId: number,
    exam: { id: number; maxMarks: number; passingMarks?: number } | undefined,
    allocMaxMarks?: number
  ): {
    maxMarks: number;
    passingMarks: number;
    theoryMaxMarks: number | null;
    practicalMaxMarks: number | null;
    isApplicable: boolean;
    isCustom: boolean;
  } {
    const custom = exam
      ? (this.db
          .prepare(
            'SELECT max_marks AS maxMarks, passing_marks AS passingMarks, theory_max_marks AS theoryMaxMarks, practical_max_marks AS practicalMaxMarks, is_applicable AS isApplicable FROM exam_subject_config WHERE session_id = ? AND exam_id = ? AND class_id = ? AND subject_id = ? LIMIT 1'
          )
          .get(sessionId, exam.id, classId, subjectId) as
          | {
              maxMarks: number;
              passingMarks: number;
              theoryMaxMarks: number | null;
              practicalMaxMarks: number | null;
              isApplicable: number;
            }
          | undefined)
      : undefined;

    const resolved = resolveBoundsFromConfig(exam, allocMaxMarks, custom);
    return {
      maxMarks: resolved.maxMarks,
      passingMarks: resolved.passingMarks,
      theoryMaxMarks: resolved.theoryMaxMarks,
      practicalMaxMarks: resolved.practicalMaxMarks,
      isApplicable: resolved.isApplicable,
      isCustom: resolved.isCustom,
    };
  }

  // ---- MARKS ENTRY & AUDIT HISTORY ----
  getMarksSheet(filters: { sessionId: number; examId: number; classId: number; sectionId: number; subjectId: number }) {
    const exam = this.db
      .prepare('SELECT id, name, code, max_marks AS maxMarks, passing_marks AS passingMarks, is_locked AS isLocked FROM exam_types WHERE id = ?')
      .get(filters.examId) as any;
    const alloc = this.db
      .prepare('SELECT max_marks AS maxMarks, passing_marks AS passingMarks FROM class_subject_allocations WHERE session_id=? AND class_id=? AND subject_id=? LIMIT 1')
      .get(filters.sessionId, filters.classId, filters.subjectId) as { maxMarks: number; passingMarks: number } | undefined;

    const bound = this.resolveExamSubjectBounds(
      filters.sessionId,
      filters.classId,
      filters.subjectId,
      exam,
      alloc?.maxMarks
    );
    const defaultMax = bound.maxMarks;
    const defaultPassing = bound.passingMarks;
    const isPreboard = isPreboardExam(exam);
    const defaultTheoryMax = defaultMax === 100 ? 80 : Math.round(defaultMax * 0.8);
    const theoryMaxMarks =
      bound.theoryMaxMarks !== null && bound.theoryMaxMarks !== undefined
        ? bound.theoryMaxMarks
        : defaultTheoryMax;
    const practicalMaxMarks =
      bound.practicalMaxMarks !== null && bound.practicalMaxMarks !== undefined
        ? bound.practicalMaxMarks
        : Math.max(0, defaultMax - theoryMaxMarks);
    const passingPctThreshold = defaultMax > 0 ? (defaultPassing / defaultMax) * 100 : 33;

    const students = this.db
      .prepare(
        `SELECT s.id AS studentId, s.student_code AS studentCode, s.roll_no AS rollNo, s.name AS studentName,
                s.father_name AS fatherName, COALESCE(s.stream_group, '') AS streamGroup, m.id AS markId, m.max_marks AS maxMarks,
                m.marks_obtained AS marksObtained, m.theory_marks AS theoryMarks, m.practical_marks AS practicalMarks,
                COALESCE(m.result_code, 'NUMERIC') AS resultCode,
                COALESCE(m.remarks, '') AS remarks, COALESCE(m.is_locked, 0) AS isLocked,
                m.updated_by AS updatedBy, m.updated_at AS updatedAt
         FROM students s
         LEFT JOIN marks_entries m
           ON m.student_id = s.id AND m.session_id = ? AND m.exam_id = ? AND m.subject_id = ?
         WHERE s.session_id = ? AND s.class_id = ? AND s.section_id = ? AND s.status = 'Active'
         ORDER BY s.roll_no ASC, s.name ASC`
      )
      .all(filters.sessionId, filters.examId, filters.subjectId, filters.sessionId, filters.classId, filters.sectionId) as any[];

    const excludedRows = this.db
      .prepare(
        `SELECT ssc.student_id AS studentId
         FROM student_subject_choices ssc
         JOIN students s ON s.id = ssc.student_id
         WHERE ssc.session_id = ? AND ssc.subject_id = ? AND ssc.is_opted = 0
           AND s.class_id = ? AND s.section_id = ?`
      )
      .all(filters.sessionId, filters.subjectId, filters.classId, filters.sectionId) as Array<{ studentId: number }>;
    const excludedSet = new Set(excludedRows.map((r) => r.studentId));

    const rows = students.map((r) => {
      const isOpted = !excludedSet.has(r.studentId);
      const maxM = defaultMax;
      const exceedsMax = r.resultCode === 'NUMERIC' && r.marksObtained !== null && Number(r.marksObtained) > maxM;
      const pct = r.resultCode === 'NUMERIC' && r.marksObtained !== null && maxM > 0 ? (r.marksObtained / maxM) * 100 : null;
      const grade = !isOpted ? 'N/O' : pct !== null ? this.core.resolveGrade(pct) : (r.resultCode !== 'NUMERIC' ? r.resultCode : '');
      const result = !isOpted
        ? 'Not Opted'
        : r.resultCode === 'AB'
        ? 'Absent'
        : r.resultCode === 'EX'
        ? 'Exempted'
        : r.resultCode === 'NA'
        ? 'N/A'
        : pct !== null
        ? (pct + 0.0001 >= passingPctThreshold ? 'PASS' : 'FAIL')
        : 'Pending';

      return { ...r, maxMarks: maxM, exceedsMax, grade, result, isOpted };
    });

    const auditHistory = this.db
      .prepare(
        `SELECT a.id, s.name AS studentName, s.roll_no AS rollNo, a.old_marks AS oldMarks, a.new_marks AS newMarks,
                a.old_code AS oldCode, a.new_code AS newCode, a.changed_by AS changedBy, a.reason, a.changed_at AS changedAt
         FROM marks_audit_log a
         JOIN students s ON s.id = a.student_id
         WHERE a.session_id = ? AND a.exam_id = ? AND a.subject_id = ? AND s.class_id = ? AND s.section_id = ?
         ORDER BY a.id DESC LIMIT 40`
      )
      .all(filters.sessionId, filters.examId, filters.subjectId, filters.classId, filters.sectionId);

    return {
      exam,
      isPreboard,
      theoryMaxMarks,
      practicalMaxMarks,
      defaultMaxMarks: defaultMax,
      defaultPassingMarks: defaultPassing,
      isCustomRule: bound.isCustom,
      isApplicable: bound.isApplicable,
      optedCount: rows.filter((r) => r.isOpted).length,
      excludedCount: rows.filter((r) => !r.isOpted).length,
      rows,
      auditHistory,
    };
  }

  saveMarksBatch(
    payload: {
      sessionId: number;
      examId: number;
      classId: number;
      sectionId: number;
      subjectId: number;
      maxMarks: number;
      allowNegative?: boolean;
      entries: Array<{
        studentId: number;
        marksObtained: number | null;
        theoryMarks?: number | null;
        practicalMarks?: number | null;
        resultCode: string;
        remarks?: string;
      }>;
    },
    user: string
  ) {
    const exam = this.db
      .prepare('SELECT is_locked, name, code FROM exam_types WHERE id = ?')
      .get(payload.examId) as { is_locked: number; name: string; code: string } | undefined;
    if (exam?.is_locked === 1) {
      throw new Error('Marks entry is locked for this exam. Request Principal/Admin unlock first.');
    }

    const examFull = this.db
      .prepare('SELECT id, is_locked, name, code, max_marks AS maxMarks, passing_marks AS passingMarks FROM exam_types WHERE id = ?')
      .get(payload.examId) as { id: number; is_locked: number; name: string; code: string; maxMarks: number; passingMarks: number } | undefined;
    const allocForSave = this.db
      .prepare('SELECT max_marks AS maxMarks FROM class_subject_allocations WHERE session_id=? AND class_id=? AND subject_id=? LIMIT 1')
      .get(payload.sessionId, payload.classId, payload.subjectId) as { maxMarks: number } | undefined;
    const boundForSave = this.resolveExamSubjectBounds(
      payload.sessionId,
      payload.classId,
      payload.subjectId,
      examFull,
      allocForSave?.maxMarks
    );
    const isPreboard = isPreboardExam(exam);
    const effectiveTotalMax = Number(payload.maxMarks || boundForSave.maxMarks || 100);
    const theoryMax =
      boundForSave.theoryMaxMarks !== null && boundForSave.theoryMaxMarks !== undefined
        ? boundForSave.theoryMaxMarks
        : effectiveTotalMax === 100
        ? 80
        : Math.round(effectiveTotalMax * 0.8);
    const practicalMax =
      boundForSave.practicalMaxMarks !== null && boundForSave.practicalMaxMarks !== undefined
        ? boundForSave.practicalMaxMarks
        : Math.max(0, effectiveTotalMax - theoryMax);

    const validCodes = new Set(
      (this.db.prepare("SELECT name FROM masters_meta WHERE master_type = 'result_code' AND is_active = 1").all() as Array<{ name: string }>).map(
        (r) => r.name
      )
    );
    validCodes.add('NUMERIC');

    for (const entry of payload.entries) {
      const code = (entry.resultCode || 'NUMERIC').toUpperCase();
      if (!validCodes.has(code)) {
        throw new Error(`Invalid result code: ${code}`);
      }
      if (code === 'NUMERIC') {
        if (isPreboard && (entry.theoryMarks !== undefined || entry.practicalMarks !== undefined)) {
          if (entry.theoryMarks !== null && entry.theoryMarks !== undefined) {
            const tv = Number(entry.theoryMarks);
            if (Number.isNaN(tv) || (!payload.allowNegative && tv < 0)) {
              throw new Error('Theory marks must be a valid non-negative number.');
            }
            if (tv > theoryMax) {
              throw new Error(`Theory marks (${tv}) cannot exceed ${theoryMax}.`);
            }
          }
          if (entry.practicalMarks !== null && entry.practicalMarks !== undefined) {
            const pv = Number(entry.practicalMarks);
            if (Number.isNaN(pv) || (!payload.allowNegative && pv < 0)) {
              throw new Error('Practical/IA marks must be a valid non-negative number.');
            }
            if (pv > practicalMax) {
              throw new Error(`Practical/IA marks (${pv}) cannot exceed ${practicalMax}.`);
            }
          }
        }
        if (entry.marksObtained !== null && entry.marksObtained !== undefined) {
          const val = Number(entry.marksObtained);
          if (Number.isNaN(val)) {
            throw new Error('Invalid numeric marks value.');
          }
          if (!payload.allowNegative && val < 0) {
            throw new Error('Negative marks are prohibited.');
          }
          if (val > payload.maxMarks) {
            throw new Error(`Marks (${val}) cannot exceed maximum marks (${payload.maxMarks}).`);
          }
        }
      }
    }

    const getPrev = this.db.prepare(
      'SELECT id, marks_obtained, result_code, is_locked FROM marks_entries WHERE session_id=? AND exam_id=? AND subject_id=? AND student_id=?'
    );
    const upsert = this.db.prepare(`
      INSERT INTO marks_entries (session_id, exam_id, class_id, section_id, subject_id, student_id, max_marks, marks_obtained, theory_marks, practical_marks, result_code, remarks, is_locked, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))
      ON CONFLICT(session_id, exam_id, subject_id, student_id) DO UPDATE SET
        max_marks = excluded.max_marks,
        marks_obtained = excluded.marks_obtained,
        theory_marks = excluded.theory_marks,
        practical_marks = excluded.practical_marks,
        result_code = excluded.result_code,
        remarks = excluded.remarks,
        updated_by = excluded.updated_by,
        updated_at = datetime('now')
    `);
    const insertAudit = this.db.prepare(`
      INSERT INTO marks_audit_log (session_id, exam_id, subject_id, student_id, old_marks, new_marks, old_code, new_code, changed_by, reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const entry of payload.entries) {
        const code = (entry.resultCode || 'NUMERIC').toUpperCase();
        let theoryNum: number | null = null;
        let pracNum: number | null = null;
        let numericMark: number | null = null;

        if (code === 'NUMERIC') {
          if (isPreboard && (entry.theoryMarks !== undefined || entry.practicalMarks !== undefined)) {
            theoryNum = entry.theoryMarks !== null && entry.theoryMarks !== undefined ? Number(entry.theoryMarks) : null;
            pracNum = entry.practicalMarks !== null && entry.practicalMarks !== undefined ? Number(entry.practicalMarks) : null;
            if (theoryNum !== null || pracNum !== null) {
              numericMark = Number(((theoryNum ?? 0) + (pracNum ?? 0)).toFixed(2));
            } else if (entry.marksObtained !== null && entry.marksObtained !== undefined) {
              numericMark = Number(entry.marksObtained);
            }
          } else if (entry.marksObtained !== null && entry.marksObtained !== undefined) {
            numericMark = Number(entry.marksObtained);
          }
        }

        const prev = getPrev.get(payload.sessionId, payload.examId, payload.subjectId, entry.studentId) as any;
        if (prev?.is_locked === 1) {
          throw new Error('Selected subject marks are locked.');
        }

        upsert.run(
          payload.sessionId,
          payload.examId,
          payload.classId,
          payload.sectionId,
          payload.subjectId,
          entry.studentId,
          payload.maxMarks,
          numericMark,
          theoryNum,
          pracNum,
          code,
          entry.remarks ?? '',
          user
        );

        const prevStr = prev?.marks_obtained === null || prev?.marks_obtained === undefined ? 'BLANK' : String(prev.marks_obtained);
        const nextStr = numericMark === null ? 'BLANK' : String(numericMark);
        if (!prev || prevStr !== nextStr || prev.result_code !== code) {
          insertAudit.run(
            payload.sessionId,
            payload.examId,
            payload.subjectId,
            entry.studentId,
            prev ? prevStr : null,
            nextStr,
            prev ? prev.result_code : null,
            code,
            user,
            'Marks sheet update'
          );
        }
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }

    this.core.logAudit('Marks', 'SAVE_MARKS_BATCH', `${payload.examId}-${payload.subjectId}`, `Saved ${payload.entries.length} marks entries`, user);
  }

  // ---- REPORT CARD & RESULT CALCULATION ENGINE ----
  computeClassResults(filters: {
    sessionId: number;
    classId: number;
    sectionId?: number;
    examMode: 'SINGLE' | 'HALF_YEARLY_CONSOLIDATED' | 'ANNUAL_CONSOLIDATED';
    examId?: number;
  }) {
    const clsObj = this.db.prepare('SELECT id, name, code FROM classes WHERE id = ?').get(filters.classId) as
      | { id: number; name: string; code: string }
      | undefined;

    const allActiveExams = (
      this.db
        .prepare(
          `SELECT id, name, code, weightage, max_marks AS maxMarks, passing_marks AS passingMarks, sort_order AS sortOrder,
                  COALESCE(applicable_classes, 'ALL') AS applicableClasses
           FROM exam_types WHERE session_id=? AND is_active=1 ORDER BY sort_order`
        )
        .all(filters.sessionId) as Array<{
        id: number;
        name: string;
        code: string;
        weightage: number;
        maxMarks: number;
        passingMarks: number;
        sortOrder: number;
        applicableClasses: string;
      }>
    ).map((ex) => ({ ...ex, applicableClasses: resolveExamApplicableScope(ex) }));

    const exams = filterExamsForClass(allActiveExams, clsObj);

    let targetExams: typeof exams = [];
    if (filters.examMode === 'HALF_YEARLY_CONSOLIDATED') {
      targetExams = exams.filter((e) => ['UT1', 'HY'].includes(String(e.code || '').toUpperCase()));
      if (targetExams.length === 0) targetExams = exams.slice(0, 2);
    } else if (filters.examMode === 'ANNUAL_CONSOLIDATED') {
      targetExams = exams;
    } else {
      const targetId = filters.examId
        ? pickEquivalentExamId(filters.examId, allActiveExams, clsObj)
        : exams[0]?.id;
      const found = exams.find((e) => e.id === targetId) || exams[0];
      if (found) targetExams = [found];
    }

    const totalWeightage = targetExams.reduce((s, e) => s + e.weightage, 0) || 100;

    const subjects = this.db
      .prepare(
        `SELECT sub.id AS subjectId, sub.name AS subjectName, sub.code AS subjectCode,
                a.max_marks AS maxMarks, a.passing_marks AS passingMarks
         FROM class_subject_allocations a
         JOIN subjects sub ON sub.id = a.subject_id
         WHERE a.session_id = ? AND a.class_id = ? AND a.is_active = 1
         ORDER BY sub.id`
      )
      .all(filters.sessionId, filters.classId) as Array<{
      subjectId: number;
      subjectName: string;
      subjectCode: string;
      maxMarks: number;
      passingMarks: number;
    }>;

    let stuSql = `
      SELECT s.id AS studentId, s.student_code AS studentCode, s.admission_no AS admissionNo,
             s.roll_no AS rollNo, s.name AS studentName, s.father_name AS fatherName,
             s.mother_name AS motherName, s.dob, c.name AS className, sec.name AS sectionName,
             s.photo_data AS photoData, COALESCE(s.stream_group, '') AS streamGroup
      FROM students s
      JOIN classes c ON c.id = s.class_id
      JOIN sections sec ON sec.id = s.section_id
      WHERE s.session_id = ? AND s.class_id = ? AND s.status = 'Active'
    `;
    const stuParams: any[] = [filters.sessionId, filters.classId];
    if (filters.sectionId) {
      stuSql += ' AND s.section_id = ?';
      stuParams.push(filters.sectionId);
    }
    stuSql += ' ORDER BY sec.name, s.roll_no ASC, s.name ASC';
    const students = this.db.prepare(stuSql).all(...stuParams) as any[];

    const marksRows = this.db
      .prepare(
        `SELECT student_id AS studentId, exam_id AS examId, subject_id AS subjectId,
                max_marks AS maxMarks, marks_obtained AS marksObtained,
                theory_marks AS theoryMarks, practical_marks AS practicalMarks,
                result_code AS resultCode
         FROM marks_entries
         WHERE session_id = ? AND class_id = ?`
      )
      .all(filters.sessionId, filters.classId) as Array<{
      studentId: number;
      examId: number;
      subjectId: number;
      maxMarks: number;
      marksObtained: number | null;
      theoryMarks: number | null;
      practicalMarks: number | null;
      resultCode: string;
    }>;

    const examSubjectCfgRows = this.db
      .prepare(
        `SELECT exam_id AS examId, subject_id AS subjectId, max_marks AS maxMarks,
                passing_marks AS passingMarks, is_applicable AS isApplicable
         FROM exam_subject_config
         WHERE session_id = ? AND class_id = ?`
      )
      .all(filters.sessionId, filters.classId) as Array<{
      examId: number;
      subjectId: number;
      maxMarks: number;
      passingMarks: number;
      isApplicable: number;
    }>;
    const cfgLookup = new Map<string, typeof examSubjectCfgRows[0]>();
    for (const c of examSubjectCfgRows) {
      cfgLookup.set(`${c.examId}-${c.subjectId}`, c);
    }

    const markLookup = new Map<string, typeof marksRows[0]>();
    for (const m of marksRows) {
      markLookup.set(`${m.studentId}-${m.examId}-${m.subjectId}`, m);
    }

    const coAreas = (
      this.db
        .prepare("SELECT name FROM masters_meta WHERE master_type = 'co_scholastic' AND is_active = 1 ORDER BY id")
        .all() as Array<{ name: string }>
    ).map((a) => a.name);

    const coGradesRaw = this.db
      .prepare('SELECT student_id AS studentId, area_name AS areaName, grade FROM co_scholastic_grades WHERE session_id = ?')
      .all(filters.sessionId) as Array<{ studentId: number; areaName: string; grade: string | null }>;
    const coMap = new Map<string, string | null>();
    for (const cg of coGradesRaw) {
      coMap.set(`${cg.studentId}-${cg.areaName}`, cg.grade);
    }

    const attRows = this.db
      .prepare(
        `SELECT student_id AS studentId,
                COUNT(*) AS totalDays,
                SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presentDays
         FROM attendance_records
         WHERE session_id = ? AND class_id = ?
         GROUP BY student_id`
      )
      .all(filters.sessionId, filters.classId) as Array<{ studentId: number; totalDays: number; presentDays: number }>;
    const attMap = new Map<number, { totalDays: number; presentDays: number; percentage: number | null }>();
    for (const ar of attRows) {
      const total = Number(ar.totalDays || 0);
      const present = Number(ar.presentDays || 0);
      attMap.set(ar.studentId, {
        totalDays: total,
        presentDays: present,
        percentage: total > 0 ? Number(((present / total) * 100).toFixed(1)) : null,
      });
    }

    const choiceRows = this.db
      .prepare(
        `SELECT ssc.student_id AS studentId, ssc.subject_id AS subjectId
         FROM student_subject_choices ssc
         JOIN students s ON s.id = ssc.student_id
         WHERE ssc.session_id = ? AND s.class_id = ? AND ssc.is_opted = 0`
      )
      .all(filters.sessionId, filters.classId) as Array<{ studentId: number; subjectId: number }>;
    const excludedLookup = new Set<string>();
    for (const cr of choiceRows) {
      excludedLookup.add(`${cr.studentId}-${cr.subjectId}`);
    }

    const results = students.map((stu) => {
      let grandMax = 0;
      let grandObtained = 0;
      let grandWeightedObtained = 0;
      let grandWeightedMax = 0;
      let failedSubjectsCount = 0;
      let anyPending = false;

      const optedSubjects = subjects.filter((sub) => !excludedLookup.has(`${stu.studentId}-${sub.subjectId}`));
      const subjectRows = optedSubjects.map((sub) => {
        const examBreakdown = targetExams.map((ex) => {
          const m = markLookup.get(`${stu.studentId}-${ex.id}-${sub.subjectId}`);
          const customCfg = cfgLookup.get(`${ex.id}-${sub.subjectId}`);
          const bound = resolveBoundsFromConfig(ex, sub.maxMarks, customCfg);
          const configuredMax = bound.maxMarks;
          const configuredPass = bound.passingMarks;
          const isApplicable = bound.isApplicable;
          const examMax = configuredMax;
          const obtained = isApplicable && m ? m.marksObtained : null;
          const code = !isApplicable ? 'EX' : m ? m.resultCode : 'BLANK';
          const weightShare =
            filters.examMode === 'SINGLE'
              ? obtained ?? 0
              : obtained !== null && code === 'NUMERIC' && examMax > 0
              ? (obtained / examMax) * ex.weightage
              : 0;
          return {
            examId: ex.id,
            examCode: ex.code,
            examName: ex.name,
            weightage: ex.weightage,
            maxMarks: examMax,
            configuredMaxMarks: configuredMax,
            configuredPassingMarks: configuredPass,
            marksObtained: obtained,
            theoryMarks: isApplicable && m ? m.theoryMarks : null,
            practicalMarks: isApplicable && m ? m.practicalMarks : null,
            resultCode: code,
            weightedMarks: Number(weightShare.toFixed(2)),
          };
        });

        let subMax = 0;
        let subObtained = 0;
        let subWeighted = 0;
        let subWeightedMax = 0;
        let hasValidNumeric = false;
        let hasAB = false;
        let allEXorNA = true;

        for (const eb of examBreakdown) {
          if (eb.resultCode === 'EX' || eb.resultCode === 'NA') {
            continue;
          }
          allEXorNA = false;
          if (filters.examMode !== 'SINGLE' && eb.resultCode === 'BLANK') {
            // Do not dilute consolidated Weighted Marks / Percentage with un-conducted (blank) exams.
            // Absent (AB) is still included in the denominator as 0 marks.
            anyPending = true;
            continue;
          }
          subMax += eb.maxMarks;
          subWeightedMax += filters.examMode === 'SINGLE' ? eb.maxMarks : eb.weightage;
          if (eb.resultCode === 'AB') {
            hasAB = true;
          } else if (eb.marksObtained !== null && eb.resultCode === 'NUMERIC') {
            hasValidNumeric = true;
            subObtained += eb.marksObtained;
            subWeighted += eb.weightedMarks;
          } else {
            anyPending = true;
          }
        }

        // Sum raw marks obtained across selected exams for absolute total marks in subject row
        const finalSubMax = subMax;
        const normalizedWeighted = subObtained;

        const pct = finalSubMax > 0 ? (normalizedWeighted / finalSubMax) * 100 : 0;
        const grade = allEXorNA
          ? 'EX'
          : !hasValidNumeric && hasAB
          ? 'AB'
          : !hasValidNumeric
          ? ''
          : this.core.resolveGrade(pct);

        const singlePassPct =
          filters.examMode === 'SINGLE' &&
          examBreakdown[0] &&
          examBreakdown[0].configuredMaxMarks > 0
            ? (examBreakdown[0].configuredPassingMarks / examBreakdown[0].configuredMaxMarks) * 100
            : null;
        const subPassPct =
          singlePassPct !== null
            ? singlePassPct
            : finalSubMax > 0 && sub.passingMarks > 0
            ? (sub.passingMarks / finalSubMax) * 100
            : 33;

        const subResult = allEXorNA
          ? 'EX'
          : !hasValidNumeric && hasAB
          ? 'FAIL (AB)'
          : !hasValidNumeric
          ? 'PENDING'
          : pct + 0.0001 >= subPassPct
          ? 'PASS'
          : 'FAIL';

        if (subResult === 'FAIL' || subResult === 'FAIL (AB)') {
          failedSubjectsCount++;
        }

        if (!allEXorNA) {
          grandMax += subMax;
          grandObtained += subObtained;
          grandWeightedMax += finalSubMax;
          grandWeightedObtained += normalizedWeighted;
        }

        const chosenThirdLang = isPusSubjectLike(sub.subjectCode, sub.subjectName)
          ? extractThirdLangDisplayName(stu.streamGroup)
          : null;
        const displaySubjectName = chosenThirdLang || sub.subjectName;

        const singleEb = filters.examMode === 'SINGLE' ? examBreakdown[0] : null;
        return {
          subjectId: sub.subjectId,
          subjectName: sub.subjectName,
          displaySubjectName,
          subjectCode: sub.subjectCode,
          maxMarks: finalSubMax,
          marksObtained: hasValidNumeric ? Number(subObtained.toFixed(1)) : null,
          theoryMarks: singleEb ? singleEb.theoryMarks : null,
          practicalMarks: singleEb ? singleEb.practicalMarks : null,
          weightedMarks: hasValidNumeric ? Number(normalizedWeighted.toFixed(2)) : null,
          percentage: hasValidNumeric ? Number(pct.toFixed(1)) : null,
          grade,
          result: subResult,
          isAdditional: false,
          examBreakdown,
        };
      });

      const isPreboardSingle =
        filters.examMode === 'SINGLE' && targetExams.length === 1 && isPreboardExam(targetExams[0]);
      const applyClass10BestOfFive =
        isPreboardSingle && isClass10(clsObj) && subjectRows.filter((sr) => sr.result !== 'EX').length >= 6;

      let effectiveSubjects = subjectRows.filter((sr) => sr.result !== 'EX');
      if (applyClass10BestOfFive) {
        // Rank by numeric obtained marks descending; absent/blank subjects sort last and become Additional
        const scored = effectiveSubjects.map((sr, originalIdx) => ({
          sr,
          originalIdx,
          score: sr.marksObtained !== null && sr.marksObtained !== undefined ? Number(sr.marksObtained) : -1,
        }));
        scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.originalIdx - b.originalIdx));
        const additionalIds = new Set(scored.slice(5).map((x) => x.sr.subjectId));
        for (const sr of subjectRows) {
          sr.isAdditional = additionalIds.has(sr.subjectId);
        }
        effectiveSubjects = scored.slice(0, 5).map((x) => x.sr);

        // Recompute totals, percentage (2 decimals), pass/fail strictly from Top 5 subjects
        grandMax = effectiveSubjects.reduce((s, sr) => s + Number(sr.maxMarks || 0), 0);
        grandObtained = effectiveSubjects.reduce((s, sr) => s + Number(sr.marksObtained ?? 0), 0);
        grandWeightedMax = grandMax;
        grandWeightedObtained = grandObtained;
        failedSubjectsCount = effectiveSubjects.filter(
          (sr) => sr.result === 'FAIL' || sr.result === 'FAIL (AB)'
        ).length;
      }

      const overallPct =
        grandWeightedMax > 0
          ? Number(((grandWeightedObtained / grandWeightedMax) * 100).toFixed(isPreboardSingle ? 2 : 1))
          : 0;
      const overallGrade = this.core.resolveGrade(overallPct);
      const activePassSubjects = applyClass10BestOfFive
        ? effectiveSubjects
        : subjectRows.filter((sr) => sr.result !== 'EX');
      const overallPassThreshold =
        activePassSubjects.length > 0 && filters.examMode === 'SINGLE' && targetExams[0]
          ? (() => {
              let passSum = 0;
              let maxSum = 0;
              for (const sr of activePassSubjects) {
                const eb = sr.examBreakdown[0];
                if (eb) {
                  passSum += Number(eb.configuredPassingMarks || 0);
                  maxSum += Number(eb.configuredMaxMarks || 0);
                }
              }
              return maxSum > 0 ? (passSum / maxSum) * 100 : 33;
            })()
          : 33;
      const finalResult =
        anyPending && grandWeightedObtained === 0
          ? 'PENDING'
          : isPreboardSingle
          ? failedSubjectsCount === 0 && overallPct + 0.0001 >= overallPassThreshold
            ? 'PASS'
            : 'FAIL'
          : failedSubjectsCount === 0 && overallPct + 0.0001 >= overallPassThreshold
          ? 'PASS'
          : 'NEEDS IMPROVEMENT';

      const coScholastic = coAreas.map((area) => ({
        areaName: area,
        grade: coMap.get(`${stu.studentId}-${area}`) ?? '', // Blank if not explicitly entered, never fabricated!
      }));

      const attendance = attMap.get(stu.studentId) ?? {
        totalDays: 0,
        presentDays: 0,
        percentage: null,
      };

      return {
        ...stu,
        subjects: subjectRows,
        bestOfFiveApplied: applyClass10BestOfFive,
        totalMax: Number(grandWeightedMax.toFixed(1)),
        totalObtained: Number(grandWeightedObtained.toFixed(2)),
        rawTotalMax: grandMax,
        rawTotalObtained: Number(grandObtained.toFixed(1)),
        percentage: overallPct,
        grade: overallGrade,
        finalResult,
        failedSubjectsCount,
        rank: 0,
        coScholastic,
        attendance,
      };
    });

    // Assign Rank with tie handling (only among PASS students, or descending by percentage)
    const ranked = [...results].sort((a, b) => b.percentage - a.percentage);
    let currentRank = 0;
    let lastPct = -1;
    ranked.forEach((st, idx) => {
      if (st.percentage !== lastPct) {
        currentRank = idx + 1;
        lastPct = st.percentage;
      }
      st.rank = currentRank;
    });

    // Subject Averages & Grade Distribution
    const subjectAverages = subjects.map((sub) => {
      const subEntries = results
        .map((r) => r.subjects.find((s: any) => s.subjectId === sub.subjectId))
        .filter((s: any) => s && s.weightedMarks !== null && s.weightedMarks !== undefined);
      const vals = subEntries.map((s: any) => Number(s.weightedMarks));
      const avg = vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : 0;
      const maxM =
        filters.examMode === 'SINGLE'
          ? Number(subEntries[0]?.maxMarks ?? resolveBoundsFromConfig(targetExams[0], sub.maxMarks, cfgLookup.get(`${targetExams[0]?.id}-${sub.subjectId}`)).maxMarks)
          : sub.maxMarks;
      const avgPct = maxM > 0 ? Number(((avg / maxM) * 100).toFixed(1)) : 0;
      return {
        subjectId: sub.subjectId,
        subjectName: sub.subjectName,
        maxMarks: maxM,
        averageMarks: avg,
        averagePercentage: avgPct,
        appearedCount: vals.length,
      };
    });

    const gradeDistMap = new Map<string, number>();
    for (const r of results) {
      gradeDistMap.set(r.grade, (gradeDistMap.get(r.grade) || 0) + 1);
    }
    const gradeDistribution = Array.from(gradeDistMap.entries()).map(([grade, count]) => ({ grade, count }));
    const classAveragePercentage =
      results.length > 0 ? Number((results.reduce((s, r) => s + r.percentage, 0) / results.length).toFixed(1)) : 0;

    return {
      examsUsed: targetExams,
      totalWeightage,
      subjects,
      students: results,
      subjectAverages,
      gradeDistribution,
      classAveragePercentage,
    };
  }

  saveCoScholasticGrades(
    payload: { sessionId: number; examId: number; studentId: number; grades: Array<{ areaName: string; grade: string }> },
    user: string
  ) {
    const stmt = this.db.prepare(`
      INSERT INTO co_scholastic_grades (session_id, exam_id, student_id, area_name, grade)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(session_id, exam_id, student_id, area_name) DO UPDATE SET grade = excluded.grade
    `);
    for (const g of payload.grades) {
      stmt.run(payload.sessionId, payload.examId, payload.studentId, g.areaName, g.grade || null);
    }
    this.core.logAudit('ReportCard', 'SAVE_CO_SCHOLASTIC', String(payload.studentId), 'Updated co-scholastic grades', user);
  }

  // ---- CUMULATIVE MARKSHEET (MULTIPLE EXAMS SELECTION) ----
  getCumulativeMarksheet(filters: {
    sessionId: number;
    classId: number;
    sectionId?: number;
    selectedKeys: string[]; // e.g., ['EXAM_1', 'EXAM_2', 'HALF_YEARLY_CONSOLIDATED', 'ANNUAL_CONSOLIDATED']
  }) {
    const clsObj = this.db.prepare('SELECT id, name, code FROM classes WHERE id = ?').get(filters.classId) as
      | { id: number; name: string; code: string }
      | undefined;
    const allExams = (
      this.db
        .prepare(
          `SELECT id, name, code, weightage, COALESCE(applicable_classes, 'ALL') AS applicableClasses
           FROM exam_types WHERE session_id=? AND is_active=1 ORDER BY sort_order`
        )
        .all(filters.sessionId) as Array<{ id: number; name: string; code: string; weightage: number; applicableClasses: string }>
    ).map((ex) => ({ ...ex, applicableClasses: resolveExamApplicableScope(ex) }));
    const exams = filterExamsForClass(allExams, clsObj);

    const blocks: Array<{ key: string; label: string; data: ReturnType<AcademicsService['computeClassResults']> }> = [];
    for (const key of filters.selectedKeys) {
      if (key === 'HALF_YEARLY_CONSOLIDATED') {
        blocks.push({
          key,
          label: 'Half-Yearly Consolidated',
          data: this.computeClassResults({
            sessionId: filters.sessionId,
            classId: filters.classId,
            sectionId: filters.sectionId,
            examMode: 'HALF_YEARLY_CONSOLIDATED',
          }),
        });
      } else if (key === 'ANNUAL_CONSOLIDATED') {
        blocks.push({
          key,
          label: 'Annual Consolidated',
          data: this.computeClassResults({
            sessionId: filters.sessionId,
            classId: filters.classId,
            sectionId: filters.sectionId,
            examMode: 'ANNUAL_CONSOLIDATED',
          }),
        });
      } else if (key.startsWith('EXAM_')) {
        const exId = Number(key.replace('EXAM_', ''));
        const ex = exams.find((e) => e.id === exId);
        if (ex) {
          blocks.push({
            key,
            label: ex.name,
            data: this.computeClassResults({
              sessionId: filters.sessionId,
              classId: filters.classId,
              sectionId: filters.sectionId,
              examMode: 'SINGLE',
              examId: exId,
            }),
          });
        }
      }
    }

    if (blocks.length === 0 && exams[0]) {
      blocks.push({
        key: `EXAM_${exams[0].id}`,
        label: exams[0].name,
        data: this.computeClassResults({
          sessionId: filters.sessionId,
          classId: filters.classId,
          sectionId: filters.sectionId,
          examMode: 'SINGLE',
          examId: exams[0].id,
        }),
      });
    }

    const primaryBlock = blocks[blocks.length - 1].data;
    const blockRawMaxBySubject = blocks.map((b) => {
      const map: Record<number, number> = {};
      for (const sub of b.data.subjects) {
        const fromStudent = b.data.students
          .map((s) => s.subjects.find((x: any) => x.subjectId === sub.subjectId))
          .find((x: any) => x && Array.isArray(x.examBreakdown) && x.examBreakdown.length > 0);
        if (fromStudent?.examBreakdown?.length) {
          map[sub.subjectId] = fromStudent.examBreakdown.reduce(
            (sum: number, eb: any) => sum + Number(eb.configuredMaxMarks ?? eb.maxMarks ?? 0),
            0
          );
        } else {
          map[sub.subjectId] = b.data.examsUsed.reduce((sum: number, ex: any) => sum + Number(ex.maxMarks ?? 0), 0);
        }
      }
      return map;
    });

    return {
      blocks,
      subjects: primaryBlock.subjects,
      students: primaryBlock.students.map((stu, idx) => ({
        studentId: stu.studentId,
        rollNo: stu.rollNo,
        studentName: stu.studentName,
        fatherName: stu.fatherName,
        sectionName: stu.sectionName,
        examResults: blocks.map((b, bIdx) => {
          const match = b.data.students[idx];
          const rawBySub = blockRawMaxBySubject[bIdx] || {};
          return {
            key: b.key,
            label: b.label,
            subjects: (match?.subjects ?? []).map((s: any) => ({
              ...s,
              rawMaxMarks:
                Array.isArray(s.examBreakdown) && s.examBreakdown.length > 0
                  ? s.examBreakdown
                      .filter((eb: any) => eb.resultCode !== 'EX' && eb.resultCode !== 'NA')
                      .reduce((sum: number, eb: any) => sum + Number(eb.configuredMaxMarks ?? eb.maxMarks ?? 0), 0)
                  : Number(rawBySub[s.subjectId] ?? s.maxMarks ?? 0),
            })),
            totalObtained: match?.totalObtained ?? 0,
            totalMax: match?.totalMax ?? 0,
            rawTotalObtained: match?.rawTotalObtained ?? 0,
            rawTotalMax: match?.rawTotalMax ?? 0,
            percentage: match?.percentage ?? 0,
            grade: match?.grade ?? '',
            finalResult: match?.finalResult ?? '',
            rank: match?.rank ?? 0,
          };
        }),
      })),
      // Last Page Summary strictly limited to Grade-wise Distribution & Subject-wise Class Average
      lastPageSummary: {
        gradeDistribution: primaryBlock.gradeDistribution,
        subjectAverages: primaryBlock.subjectAverages,
      },
    };
  }

  // ---- MERIT LIST, PRINCIPAL REPORT, TEACHER PERFORMANCE & STUDENT PROGRESS ----
  getMeritAndAnalysis(filters: {
    sessionId: number;
    examId?: number;
    examMode?: 'SINGLE' | 'HALF_YEARLY_CONSOLIDATED' | 'ANNUAL_CONSOLIDATED';
    classId?: number;
    sectionId?: number;
    weakThreshold?: number;
  }) {
    const threshold = filters.weakThreshold ?? 33;
    const allExamsRaw = (
      this.db
        .prepare(
          `SELECT id, name, code, max_marks AS maxMarks, sort_order AS sortOrder,
                  COALESCE(applicable_classes, 'ALL') AS applicableClasses
           FROM exam_types WHERE session_id=? AND is_active=1 ORDER BY sort_order`
        )
        .all(filters.sessionId) as Array<{ id: number; name: string; code: string; maxMarks: number; sortOrder: number; applicableClasses: string }>
    ).map((ex) => ({ ...ex, applicableClasses: resolveExamApplicableScope(ex) }));

    const classes = this.db
      .prepare('SELECT id, name, code FROM classes WHERE is_active = 1 ORDER BY sort_order')
      .all() as Array<{ id: number; name: string; code: string }>;
    const classObjMap = new Map(classes.map((c) => [c.id, c]));
    const selectedClassObj = filters.classId ? classObjMap.get(filters.classId) : undefined;
    const exams = selectedClassObj ? filterExamsForClass(allExamsRaw, selectedClassObj) : allExamsRaw;
    const examObjMap = new Map(allExamsRaw.map((e) => [e.id, e]));

    const examMode = filters.examMode || 'SINGLE';
    const examId = filters.examId || exams.find((e) => e.code === 'HY')?.id || exams[0]?.id || 0;
    const selectedExamObj = allExamsRaw.find((e) => e.id === examId);
    const targetExamIds: number[] =
      examMode === 'HALF_YEARLY_CONSOLIDATED'
        ? (() => {
            const hySet = exams
              .filter((e) => ['UT1', 'HY'].includes((e.code || '').toUpperCase()))
              .map((e) => e.id);
            return hySet.length > 0 ? hySet : exams.slice(0, 2).map((e) => e.id);
          })()
        : examMode === 'ANNUAL_CONSOLIDATED'
        ? exams.map((e) => e.id)
        : examId
        ? [examId]
        : [];
    const examLabel =
      examMode === 'HALF_YEARLY_CONSOLIDATED'
        ? 'Half-Yearly Consolidated'
        : examMode === 'ANNUAL_CONSOLIDATED'
        ? 'Annual Consolidated'
        : exams.find((e) => e.id === examId)?.name || 'Examination';

    const allStudentsPerf: any[] = [];
    const classPerformance: any[] = [];
    const subjectToppers: any[] = [];
    const top10ByClass: any[] = [];
    const top10ByClassSection: any[] = [];
    const slowLearnersByClass: any[] = [];
    const categoriesByClass: any[] = [];

    const classifyBucket = (pct: number): 'below33' | 'range33to60' | 'range60to75' | 'above75' => {
      const r = Number(Number(pct || 0).toFixed(1));
      if (r < 33) return 'below33';
      if (r <= 60) return 'range33to60';
      if (r < 75) return 'range60to75';
      return 'above75';
    };

    const categoryTotals = { below33: 0, range33to60: 0, range60to75: 0, above75: 0, total: 0, totalStudents: 0, pending: 0 };

    for (const cls of classes) {
      if (filters.classId && cls.id !== filters.classId) continue;
      if (examMode === 'SINGLE' && selectedExamObj && !isExamApplicableToClass(selectedExamObj, cls)) {
        continue;
      }
      const res = this.computeClassResults({
        sessionId: filters.sessionId,
        classId: cls.id,
        sectionId: filters.sectionId || undefined,
        examMode,
        examId: examMode === 'SINGLE' ? examId : undefined,
      });
      if (res.students.length === 0) continue;

      const sortedByPct = [...res.students].sort((a, b) => b.percentage - a.percentage);
      const passedCount = res.students.filter((s) => s.finalResult === 'PASS').length;
      const buckets = { below33: 0, range33to60: 0, range60to75: 0, above75: 0 };
      const assessedStudents = res.students.filter((s) => (s.totalMax || 0) > 0 && s.finalResult !== 'PENDING');
      const bucketSource = assessedStudents.length > 0 ? assessedStudents : res.students;

      const getAssessedPct = (st: any): number => {
        const enteredSubs = (st.subjects || []).filter(
          (sub: any) => sub.marksObtained !== null && sub.marksObtained !== undefined && sub.maxMarks > 0
        );
        if (enteredSubs.length > 0 && enteredSubs.length < (st.subjects || []).length) {
          const obt = enteredSubs.reduce((sum: number, sub: any) => sum + Number(sub.weightedMarks ?? sub.marksObtained ?? 0), 0);
          const max = enteredSubs.reduce((sum: number, sub: any) => sum + Number(sub.maxMarks || 0), 0);
          return max > 0 ? Number(((obt / max) * 100).toFixed(1)) : Number(st.percentage || 0);
        }
        return Number(st.percentage || 0);
      };

      for (const st of bucketSource) {
        const b = classifyBucket(getAssessedPct(st));
        buckets[b] += 1;
        categoryTotals[b] += 1;
        categoryTotals.total += 1;
      }

      const pcts = bucketSource.map((s) => getAssessedPct(s));
      const highestPct = pcts.length ? Number(Math.max(...pcts).toFixed(1)) : 0;
      const lowestPct = pcts.length ? Number(Math.min(...pcts).toFixed(1)) : 0;

      const categorySum = buckets.below33 + buckets.range33to60 + buckets.range60to75 + buckets.above75;
      const pendingCount = Math.max(0, res.students.length - categorySum);
      categoryTotals.totalStudents += res.students.length;
      categoryTotals.pending += pendingCount;

      classPerformance.push({
        classId: cls.id,
        className: cls.name,
        classCode: cls.code,
        totalStudents: res.students.length,
        appearedCount: categorySum,
        pendingCount,
        passedCount,
        failedCount: res.students.length - passedCount,
        passPercentage: Number(((passedCount / res.students.length) * 100).toFixed(1)),
        averagePercentage: res.classAveragePercentage,
        highestPercentage: highestPct,
        lowestPercentage: lowestPct,
        topStudent: sortedByPct[0]?.studentName || '',
        ...buckets,
      });

      categoriesByClass.push({
        classId: cls.id,
        className: cls.name,
        classCode: cls.code,
        total: categorySum,
        totalStudents: res.students.length,
        pending: pendingCount,
        averagePercentage: res.classAveragePercentage,
        ...buckets,
      });

      // Classwise Top 10 with tie handling
      let clsRank = 0;
      let clsLastPct = -1;
      const rankedInClass = sortedByPct.map((s, idx) => {
        if (s.percentage !== clsLastPct) {
          clsRank = idx + 1;
          clsLastPct = s.percentage;
        }
        return { ...s, classId: cls.id, className: cls.name, classRank: clsRank };
      });
      top10ByClass.push({
        classId: cls.id,
        className: cls.name,
        students: rankedInClass.slice(0, 10),
      });

      // Class & Section wise Top 10 with tie handling
      const secGroups = new Map<string, any[]>();
      for (const s of res.students) {
        const sName = s.sectionName || 'General';
        if (!secGroups.has(sName)) secGroups.set(sName, []);
        secGroups.get(sName)!.push(s);
      }
      const sortedSecNames = Array.from(secGroups.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      for (const sName of sortedSecNames) {
        const secStudents = [...secGroups.get(sName)!].sort((a, b) => b.percentage - a.percentage);
        let secRank = 0;
        let secLastPct = -1;
        const rankedInSection = secStudents.map((s, idx) => {
          if (s.percentage !== secLastPct) {
            secRank = idx + 1;
            secLastPct = s.percentage;
          }
          return { ...s, classId: cls.id, className: cls.name, sectionName: sName, sectionRank: secRank };
        });
        top10ByClassSection.push({
          classId: cls.id,
          className: cls.name,
          sectionName: sName,
          totalInSection: secStudents.length,
          students: rankedInSection.slice(0, 10),
        });
      }

      // Classwise Slow Learners
      const clsSlow = res.students
        .filter((s) => s.percentage < threshold || s.failedSubjectsCount > 0)
        .sort((a, b) => a.percentage - b.percentage)
        .map((w) => ({
          ...w,
          classId: cls.id,
          className: cls.name,
          weakSubjects: (w.subjects || [])
            .filter((sub: any) => (sub.percentage !== null && sub.percentage !== undefined && sub.percentage < threshold) || sub.result === 'FAIL (AB)' || sub.result === 'FAIL')
            .map((sub: any) => sub.subjectName),
        }));
      if (clsSlow.length > 0) {
        slowLearnersByClass.push({
          classId: cls.id,
          className: cls.name,
          count: clsSlow.length,
          students: clsSlow,
        });
      }

      res.students.forEach((st) => {
        allStudentsPerf.push({ ...st, classId: cls.id });
      });

      // Subject Toppers in class
      for (const sub of res.subjects) {
        let best: any = null;
        for (const st of res.students) {
          const sm = st.subjects.find((x: any) => x.subjectId === sub.subjectId);
          const scoreVal = examMode === 'SINGLE' ? sm?.marksObtained : sm?.weightedMarks ?? sm?.marksObtained;
          const bestVal = examMode === 'SINGLE' ? best?.marksObtained : best?.weightedMarks ?? best?.marksObtained;
          if (sm && scoreVal !== null && scoreVal !== undefined && (!best || scoreVal > bestVal)) {
            best = {
              className: cls.name,
              subjectName: sub.subjectName,
              studentName: st.studentName,
              rollNo: st.rollNo,
              fatherName: st.fatherName,
              marksObtained: sm.marksObtained,
              weightedMarks: sm.weightedMarks,
              maxMarks: sm.maxMarks,
              percentage: sm.percentage,
            };
          }
        }
        if (best) subjectToppers.push(best);
      }
    }

    // Overall ranking with tie handling
    allStudentsPerf.sort((a, b) => b.percentage - a.percentage);
    let rank = 0;
    let lastPct = -1;
    allStudentsPerf.forEach((s, i) => {
      if (s.percentage !== lastPct) {
        rank = i + 1;
        lastPct = s.percentage;
      }
      s.overallRank = rank;
    });

    const top10 = allStudentsPerf.slice(0, 10);
    const weakStudents = allStudentsPerf
      .filter((s) => s.percentage < threshold || s.failedSubjectsCount > 0)
      .sort((a, b) => a.percentage - b.percentage);

    // Teacher Performance & Examwise Averages computed from LIVE marks scheme (exam_subject_config -> exam_types -> class_subject_allocations)
    const liveScheme = new ExamSchemeLookup(this.db, filters.sessionId, filters.classId || undefined);
    const safeExamIdSet = new Set(targetExamIds.length > 0 ? targetExamIds : [0]);
    const activeExamIdSet = new Set(exams.map((e) => e.id));

    const teacherAllocRaw = this.db
      .prepare(
        `SELECT t.id AS teacherId, t.employee_code AS employeeCode, t.name AS teacherName, t.primary_subject AS primarySubject,
                a.class_id AS classId, c.name AS className, c.sort_order AS classSort,
                a.subject_id AS subjectId, sub.name AS subjectName
         FROM class_subject_allocations a
         JOIN teachers t ON t.id = a.teacher_id
         JOIN classes c ON c.id = a.class_id
         JOIN subjects sub ON sub.id = a.subject_id
         WHERE a.session_id = ? AND a.is_active = 1 AND t.is_active = 1${filters.classId ? ' AND a.class_id = ?' : ''}`
      )
      .all(...(filters.classId ? [filters.sessionId, filters.classId] : [filters.sessionId])) as Array<{
      teacherId: number;
      employeeCode: string;
      teacherName: string;
      primarySubject: string;
      classId: number;
      className: string;
      classSort: number;
      subjectId: number;
      subjectName: string;
    }>;

    const teacherByClassSub = new Map<string, typeof teacherAllocRaw>();
    for (const ta of teacherAllocRaw) {
      const k = `${ta.classId}:${ta.subjectId}`;
      if (!teacherByClassSub.has(k)) teacherByClassSub.set(k, []);
      teacherByClassSub.get(k)!.push(ta);
    }

    const allSessionMarks = this.db
      .prepare(
        `SELECT m.exam_id AS examId, m.class_id AS classId, m.subject_id AS subjectId,
                m.student_id AS studentId, m.marks_obtained AS marksObtained, m.result_code AS resultCode
         FROM marks_entries m
         JOIN students s ON s.id = m.student_id
         WHERE m.session_id = ? AND s.status = 'Active'${filters.classId ? ' AND m.class_id = ?' : ''}`
      )
      .all(...(filters.classId ? [filters.sessionId, filters.classId] : [filters.sessionId])) as Array<{
      examId: number;
      classId: number;
      subjectId: number;
      studentId: number;
      marksObtained: number | null;
      resultCode: string;
    }>;

    const teacherAgg = new Map<number, {
      teacherId: number; employeeCode: string; teacherName: string; primarySubject: string;
      classIds: Set<number>; studentIds: Set<number>; papersEvaluated: number;
      pctSum: number; pctCount: number; highestPct: number | null; lowestPct: number | null;
      passCount: number; failCount: number;
    }>();
    const tcwAgg = new Map<string, {
      teacherId: number; employeeCode: string; teacherName: string;
      classId: number; className: string; classSort: number;
      subjectId: number; subjectName: string;
      studentIds: Set<number>; pctSum: number; pctCount: number;
      highestPct: number | null; lowestPct: number | null;
      passCount: number; failCount: number;
    }>();
    const examClassAgg = new Map<string, { pctSum: number; pctCount: number; studentIds: Set<number> }>();
    const schoolExamAgg = new Map<number, { pctSum: number; pctCount: number; studentIds: Set<number> }>();

    for (const m of allSessionMarks) {
      if (!activeExamIdSet.has(m.examId)) continue;
      if (!isExamApplicableToClass(examObjMap.get(m.examId), classObjMap.get(m.classId))) continue;
      if (!liveScheme.isOpted(m.studentId, m.subjectId)) continue;
      const bound = liveScheme.resolve(m.examId, m.classId, m.subjectId);
      if (!bound.isApplicable || bound.maxMarks <= 0) continue;

      const isNumeric = m.resultCode === 'NUMERIC' && m.marksObtained !== null && m.marksObtained !== undefined;
      const pct = isNumeric ? (Number(m.marksObtained) * 100.0) / bound.maxMarks : null;
      const isPass = pct !== null && pct + 0.0001 >= bound.passingPct;
      const isFail = (pct !== null && pct + 0.0001 < bound.passingPct) || m.resultCode === 'AB';

      // Examwise average tracking (all active exams)
      const ecKey = `${m.classId}:${m.examId}`;
      if (!examClassAgg.has(ecKey)) examClassAgg.set(ecKey, { pctSum: 0, pctCount: 0, studentIds: new Set() });
      const ec = examClassAgg.get(ecKey)!;
      ec.studentIds.add(m.studentId);
      if (pct !== null) {
        ec.pctSum += pct;
        ec.pctCount += 1;
      }

      if (!schoolExamAgg.has(m.examId)) schoolExamAgg.set(m.examId, { pctSum: 0, pctCount: 0, studentIds: new Set() });
      const se = schoolExamAgg.get(m.examId)!;
      se.studentIds.add(m.studentId);
      if (pct !== null) {
        se.pctSum += pct;
        se.pctCount += 1;
      }

      // Teacher performance tracking (selected exam / consolidated mode exams)
      if (!safeExamIdSet.has(m.examId)) continue;
      const owners = teacherByClassSub.get(`${m.classId}:${m.subjectId}`);
      if (!owners) continue;
      for (const ta of owners) {
        if (!teacherAgg.has(ta.teacherId)) {
          teacherAgg.set(ta.teacherId, {
            teacherId: ta.teacherId,
            employeeCode: ta.employeeCode,
            teacherName: ta.teacherName,
            primarySubject: ta.primarySubject,
            classIds: new Set(),
            studentIds: new Set(),
            papersEvaluated: 0,
            pctSum: 0,
            pctCount: 0,
            highestPct: null,
            lowestPct: null,
            passCount: 0,
            failCount: 0,
          });
        }
        const t = teacherAgg.get(ta.teacherId)!;
        t.classIds.add(ta.classId);
        t.studentIds.add(m.studentId);
        t.papersEvaluated += 1;
        if (pct !== null) {
          t.pctSum += pct;
          t.pctCount += 1;
          t.highestPct = t.highestPct === null ? pct : Math.max(t.highestPct, pct);
          t.lowestPct = t.lowestPct === null ? pct : Math.min(t.lowestPct, pct);
        }
        if (isPass) t.passCount += 1;
        if (isFail) t.failCount += 1;

        const tcwKey = `${ta.teacherId}:${ta.classId}:${ta.subjectId}`;
        if (!tcwAgg.has(tcwKey)) {
          tcwAgg.set(tcwKey, {
            teacherId: ta.teacherId,
            employeeCode: ta.employeeCode,
            teacherName: ta.teacherName,
            classId: ta.classId,
            className: ta.className,
            classSort: ta.classSort,
            subjectId: ta.subjectId,
            subjectName: ta.subjectName,
            studentIds: new Set(),
            pctSum: 0,
            pctCount: 0,
            highestPct: null,
            lowestPct: null,
            passCount: 0,
            failCount: 0,
          });
        }
        const tc = tcwAgg.get(tcwKey)!;
        tc.studentIds.add(m.studentId);
        if (pct !== null) {
          tc.pctSum += pct;
          tc.pctCount += 1;
          tc.highestPct = tc.highestPct === null ? pct : Math.max(tc.highestPct, pct);
          tc.lowestPct = tc.lowestPct === null ? pct : Math.min(tc.lowestPct, pct);
        }
        if (isPass) tc.passCount += 1;
        if (isFail) tc.failCount += 1;
      }
    }

    const teacherPerformance = Array.from(teacherAgg.values())
      .map((t) => ({
        teacherId: t.teacherId,
        employeeCode: t.employeeCode,
        teacherName: t.teacherName,
        primarySubject: t.primarySubject,
        classesTaughtCount: t.classIds.size,
        studentsTaught: t.studentIds.size,
        papersEvaluated: t.papersEvaluated,
        subjectAveragePct: t.pctCount > 0 ? Number((t.pctSum / t.pctCount).toFixed(1)) : 0,
        highestPct: t.highestPct !== null ? Number(t.highestPct.toFixed(1)) : 0,
        lowestPct: t.lowestPct !== null ? Number(t.lowestPct.toFixed(1)) : 0,
        passCount: t.passCount,
        failCount: t.failCount,
      }))
      .sort((a, b) => b.subjectAveragePct - a.subjectAveragePct);

    const teacherClasswisePerformance = Array.from(tcwAgg.values())
      .sort((a, b) => a.classSort - b.classSort || a.subjectName.localeCompare(b.subjectName) || a.teacherName.localeCompare(b.teacherName))
      .map((row) => ({
        teacherId: row.teacherId,
        employeeCode: row.employeeCode,
        teacherName: row.teacherName,
        classId: row.classId,
        className: row.className,
        subjectId: row.subjectId,
        subjectName: row.subjectName,
        studentsAssessed: row.studentIds.size,
        averagePct: row.pctCount > 0 ? Number((row.pctSum / row.pctCount).toFixed(1)) : 0,
        highestPct: row.highestPct !== null ? Number(row.highestPct.toFixed(1)) : 0,
        lowestPct: row.lowestPct !== null ? Number(row.lowestPct.toFixed(1)) : 0,
        passCount: row.passCount,
        failCount: row.failCount,
        passPercentage:
          row.passCount + row.failCount > 0
            ? Number(((row.passCount / (row.passCount + row.failCount)) * 100).toFixed(1))
            : 0,
      }));

    const examAvgRows = Array.from(examClassAgg.entries()).map(([k, v]) => {
      const [cid, eid] = k.split(':').map(Number);
      return {
        classId: cid,
        examId: eid,
        avgPct: v.pctCount > 0 ? Number((v.pctSum / v.pctCount).toFixed(1)) : null,
        studentsCount: v.studentIds.size,
      };
    });

    const schoolExamRows = Array.from(schoolExamAgg.entries()).map(([eid, v]) => ({
      examId: eid,
      avgPct: v.pctCount > 0 ? Number((v.pctSum / v.pctCount).toFixed(1)) : null,
      studentsCount: v.studentIds.size,
    }));

    const schoolExamMap = new Map(schoolExamRows.map((r) => [r.examId, r]));
    let prevSchoolAllAvg: number | null = null;
    let prevSchoolNonBoardAvg: number | null = null;
    let prevSchoolBoardAvg: number | null = null;
    let firstSchoolAllAvg: number | null = null;
    let firstSchoolNonBoardAvg: number | null = null;
    let firstSchoolBoardAvg: number | null = null;

    const schoolAverages = exams.map((ex) => {
      const rec = schoolExamMap.get(ex.id);
      const avg = rec?.avgPct !== undefined && rec?.avgPct !== null ? Number(rec.avgPct) : null;
      const scope = ex.applicableClasses;
      const prevCompare =
        scope === 'NON_BOARD'
          ? prevSchoolNonBoardAvg ?? prevSchoolAllAvg
          : scope === 'BOARD_10_12'
          ? prevSchoolBoardAvg ?? prevSchoolAllAvg
          : prevSchoolAllAvg;
      const firstCompare =
        scope === 'NON_BOARD'
          ? firstSchoolAllAvg ?? firstSchoolNonBoardAvg
          : scope === 'BOARD_10_12'
          ? firstSchoolAllAvg ?? firstSchoolBoardAvg
          : firstSchoolAllAvg;

      const diffFromPrev = avg !== null && prevCompare !== null ? Number((avg - prevCompare).toFixed(1)) : null;
      const diffFromFirst = avg !== null && firstCompare !== null ? Number((avg - firstCompare).toFixed(1)) : null;
      if (avg !== null) {
        if (scope === 'ALL') {
          if (firstSchoolAllAvg === null) firstSchoolAllAvg = avg;
          prevSchoolAllAvg = avg;
          prevSchoolNonBoardAvg = avg;
          prevSchoolBoardAvg = avg;
        } else if (scope === 'NON_BOARD') {
          if (firstSchoolNonBoardAvg === null) firstSchoolNonBoardAvg = avg;
          prevSchoolNonBoardAvg = avg;
        } else if (scope === 'BOARD_10_12') {
          if (firstSchoolBoardAvg === null) firstSchoolBoardAvg = avg;
          prevSchoolBoardAvg = avg;
        }
      }
      return {
        examId: ex.id,
        examName: ex.name,
        examCode: ex.code,
        applicableClasses: ex.applicableClasses,
        averagePct: avg,
        studentsCount: Number(rec?.studentsCount || 0),
        diffFromPrev,
        diffFromFirst,
      };
    });

    const classExamLookup = new Map<string, { avgPct: number | null; studentsCount: number }>();
    for (const r of examAvgRows) {
      classExamLookup.set(`${r.classId}:${r.examId}`, {
        avgPct: r.avgPct !== null ? Number(r.avgPct) : null,
        studentsCount: Number(r.studentsCount || 0),
      });
    }

    const examComparisonClassRows = classes
      .filter((c) => !filters.classId || c.id === filters.classId)
      .map((cls) => {
        let prevVal: number | null = null;
        let firstVal: number | null = null;
        let lastVal: number | null = null;
        let hasAny = false;
        const byExam: Record<number, { avgPct: number | null; diffFromPrev: number | null; studentsCount: number; notApplicable?: boolean }> = {};
        for (const ex of exams) {
          if (!isExamApplicableToClass(ex, cls)) {
            byExam[ex.id] = { avgPct: null, diffFromPrev: null, studentsCount: 0, notApplicable: true };
            continue;
          }
          const entry = classExamLookup.get(`${cls.id}:${ex.id}`);
          const avg = entry?.avgPct ?? null;
          if (avg !== null) {
            hasAny = true;
            if (firstVal === null) firstVal = avg;
            lastVal = avg;
          }
          const diffFromPrev = avg !== null && prevVal !== null ? Number((avg - prevVal).toFixed(1)) : null;
          if (avg !== null) prevVal = avg;
          byExam[ex.id] = { avgPct: avg, diffFromPrev, studentsCount: entry?.studentsCount || 0 };
        }
        if (!hasAny) return null;
        const overallDelta = firstVal !== null && lastVal !== null && firstVal !== lastVal ? Number((lastVal - firstVal).toFixed(1)) : 0;
        return {
          classId: cls.id,
          className: cls.name,
          byExam,
          overallDelta,
        };
      })
      .filter(Boolean);

    const remedialSuggestions = weakStudents.slice(0, 12).map((w) => {
      const weakSubs = w.subjects
        .filter((s: any) => s.result === 'FAIL' || s.result === 'FAIL (AB)' || (s.percentage !== null && s.percentage < threshold))
        .map((s: any) => s.subjectName);
      return {
        studentId: w.studentId,
        studentName: w.studentName,
        className: w.className,
        sectionName: w.sectionName,
        percentage: w.percentage,
        weakSubjects: weakSubs.length > 0 ? weakSubs : ['Overall Score'],
        suggestion:
          weakSubs.length >= 2
            ? 'Assign intensive multi-subject remedial coaching + weekly parent review.'
            : 'Schedule 3 weekly doubt-clearing practice sessions with subject teacher.',
      };
    });

    return {
      examId,
      examMode,
      examLabel,
      exams,
      top10,
      top10ByClass,
      top10ByClassSection,
      allRanked: allStudentsPerf,
      weakStudents,
      slowLearnersByClass,
      classPerformance,
      categoriesByClass,
      categoryTotals,
      subjectToppers,
      teacherPerformance: teacherPerformance.map((tp) => ({
        ...tp,
        passPercentage:
          tp.passCount + tp.failCount > 0
            ? Number(((tp.passCount / (tp.passCount + tp.failCount)) * 100).toFixed(1))
            : 0,
      })),
      teacherClasswisePerformance,
      examwiseComparison: {
        exams,
        schoolAverages,
        classRows: examComparisonClassRows,
      },
      remedialSuggestions,
    };
  }

  getBlankMarksSlip(payload: { sessionId: number; classId: number; sectionId?: number; examId: number; subjectId?: number }) {
    const cls = this.db.prepare('SELECT id, name, code FROM classes WHERE id = ?').get(payload.classId) as any;
    const section = payload.sectionId
      ? (this.db.prepare('SELECT id, name FROM sections WHERE id = ?').get(payload.sectionId) as any)
      : null;
    const exam = this.db
      .prepare('SELECT id, name, code, exam_date AS examDate, max_marks AS maxMarks, passing_marks AS passingMarks FROM exam_types WHERE id = ?')
      .get(payload.examId) as any;

    const allocs = this.db
      .prepare(
        `SELECT a.subject_id AS subjectId, sub.name AS subjectName, sub.code AS subjectCode,
                a.max_marks AS allocMaxMarks, a.passing_marks AS allocPassingMarks,
                COALESCE(a.is_optional, 0) AS isOptional,
                t.name AS teacherName
         FROM class_subject_allocations a
         JOIN subjects sub ON sub.id = a.subject_id
         LEFT JOIN teachers t ON t.id = a.teacher_id
         WHERE a.session_id = ? AND a.class_id = ? AND a.is_active = 1
         ORDER BY sub.name`
      )
      .all(payload.sessionId, payload.classId) as any[];

    const filteredAllocs = payload.subjectId
      ? allocs.filter((a) => a.subjectId === payload.subjectId)
      : allocs;

    const subjectConfigs = this.db
      .prepare(
        `SELECT subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks, is_applicable AS isApplicable
         FROM exam_subject_config
         WHERE session_id = ? AND exam_id = ? AND class_id = ?`
      )
      .all(payload.sessionId, payload.examId, payload.classId) as any[];
    const cfgMap = new Map(subjectConfigs.map((c) => [c.subjectId, c]));

    const subjects = filteredAllocs.map((a) => {
      const cfg = cfgMap.get(a.subjectId);
      const bound = resolveBoundsFromConfig(exam, a.allocMaxMarks, cfg);
      return {
        ...a,
        maxMarks: bound.maxMarks,
        passingMarks: bound.passingMarks,
        isApplicable: bound.isApplicable,
      };
    });

    const stuSql = payload.sectionId
      ? `SELECT s.id AS studentId, s.roll_no AS rollNo, s.admission_no AS admissionNo,
                s.student_code AS studentCode, s.name AS studentName, s.father_name AS fatherName,
                sec.name AS sectionName, COALESCE(s.stream_group, '') AS streamGroup
         FROM students s
         JOIN sections sec ON sec.id = s.section_id
         WHERE s.session_id = ? AND s.class_id = ? AND s.section_id = ? AND s.status = 'Active'
         ORDER BY s.roll_no, s.name`
      : `SELECT s.id AS studentId, s.roll_no AS rollNo, s.admission_no AS admissionNo,
                s.student_code AS studentCode, s.name AS studentName, s.father_name AS fatherName,
                sec.name AS sectionName, COALESCE(s.stream_group, '') AS streamGroup
         FROM students s
         JOIN sections sec ON sec.id = s.section_id
         WHERE s.session_id = ? AND s.class_id = ? AND s.status = 'Active'
         ORDER BY sec.name, s.roll_no, s.name`;

    const stuRows = (payload.sectionId
      ? this.db.prepare(stuSql).all(payload.sessionId, payload.classId, payload.sectionId)
      : this.db.prepare(stuSql).all(payload.sessionId, payload.classId)) as any[];

    const choices = this.db
      .prepare(
        `SELECT ssc.student_id AS studentId, ssc.subject_id AS subjectId
         FROM student_subject_choices ssc
         JOIN students s ON s.id = ssc.student_id
         WHERE ssc.session_id = ? AND s.class_id = ? AND ssc.is_opted = 0`
      )
      .all(payload.sessionId, payload.classId) as Array<{ studentId: number; subjectId: number }>;

    const excludedByStudent: Record<number, number[]> = {};
    for (const ch of choices) {
      if (!excludedByStudent[ch.studentId]) excludedByStudent[ch.studentId] = [];
      excludedByStudent[ch.studentId].push(ch.subjectId);
    }

    const students = stuRows
      .map((s) => ({
        ...s,
        excludedSubjectIds: excludedByStudent[s.studentId] || [],
      }))
      .filter((s) => {
        if (!payload.subjectId) return true;
        return !s.excludedSubjectIds.includes(payload.subjectId);
      });

    return {
      classInfo: cls,
      sectionInfo: section,
      examInfo: exam,
      subjects,
      students,
    };
  }

  getStudentProgressCard(sessionId: number, studentId: number) {
    const student = this.core.getStudentById(studentId);
    if (!student) throw new Error('Student not found');

    const stuClassObj = this.db.prepare('SELECT id, name, code FROM classes WHERE id = ?').get(student.classId) as
      | { id: number; name: string; code: string }
      | undefined;
    const allProgExams = (
      this.db
        .prepare(
          `SELECT id, name, code, weightage, COALESCE(applicable_classes, 'ALL') AS applicableClasses
           FROM exam_types WHERE session_id=? AND is_active=1 ORDER BY sort_order`
        )
        .all(sessionId) as Array<{ id: number; name: string; code: string; weightage: number; applicableClasses: string }>
    ).map((ex) => ({ ...ex, applicableClasses: resolveExamApplicableScope(ex) }));
    const exams = filterExamsForClass(allProgExams, stuClassObj);

    const examSeries = exams.map((ex) => {
      const res = this.computeClassResults({
        sessionId,
        classId: student.classId,
        sectionId: student.sectionId,
        examMode: 'SINGLE',
        examId: ex.id,
      });
      const stuRes = res.students.find((s) => s.studentId === studentId);
      return {
        examId: ex.id,
        examName: ex.name,
        examCode: ex.code,
        totalObtained: stuRes?.totalObtained ?? 0,
        totalMax: stuRes?.totalMax ?? 0,
        percentage: stuRes?.percentage ?? 0,
        grade: stuRes?.grade ?? '',
        rank: stuRes?.rank ?? 0,
        subjects: stuRes?.subjects ?? [],
      };
    });

    const attendanceSummary = this.db
      .prepare(
        `SELECT COUNT(*) AS totalDays,
                SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presentDays,
                SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absentDays,
                SUM(CASE WHEN status = 'Leave' THEN 1 ELSE 0 END) AS leaveDays
         FROM attendance_records WHERE session_id = ? AND student_id = ?`
      )
      .get(sessionId, studentId) as { totalDays: number; presentDays: number; absentDays: number; leaveDays: number };

    const remedialHistory = this.db
      .prepare(
        `SELECT r.id, sub.name AS subjectName, t.name AS teacherName, r.weakness_reason AS weaknessReason,
                r.plan_description AS planDescription, r.baseline_marks AS baselineMarks,
                r.target_marks AS targetMarks, r.current_marks AS currentMarks, r.status, r.followup_remarks AS followupRemarks
         FROM remedial_plans r
         JOIN subjects sub ON sub.id = r.subject_id
         LEFT JOIN teachers t ON t.id = r.assigned_teacher_id
         WHERE r.session_id = ? AND r.student_id = ?`
      )
      .all(sessionId, studentId);

    const latestWithMarks = [...examSeries].reverse().find((e) => e.totalMax > 0);
    const strengths = latestWithMarks
      ? latestWithMarks.subjects.filter((s: any) => (s.percentage ?? 0) >= 75).map((s: any) => s.subjectName)
      : [];
    const weakSubjects = latestWithMarks
      ? latestWithMarks.subjects.filter((s: any) => s.percentage !== null && s.percentage < 40).map((s: any) => s.subjectName)
      : [];

    return {
      student,
      examSeries,
      attendance: {
        ...attendanceSummary,
        percentage:
          attendanceSummary.totalDays > 0
            ? Number(((attendanceSummary.presentDays / attendanceSummary.totalDays) * 100).toFixed(1))
            : 0,
      },
      strengths,
      weakSubjects,
      remedialHistory,
    };
  }

  // ---- ATTENDANCE MANAGEMENT ----
  getAttendanceSheet(filters: { sessionId: number; classId: number; sectionId: number; date: string }) {
    const rows = this.db
      .prepare(
        `SELECT s.id AS studentId, s.student_code AS studentCode, s.roll_no AS rollNo,
                s.name AS studentName, s.father_name AS fatherName, s.parent_mobile AS parentMobile,
                a.status, COALESCE(a.remarks, '') AS remarks
         FROM students s
         LEFT JOIN attendance_records a
           ON a.student_id = s.id AND a.session_id = ? AND a.attendance_date = ?
         WHERE s.session_id = ? AND s.class_id = ? AND s.section_id = ? AND s.status = 'Active'
         ORDER BY s.roll_no ASC, s.name ASC`
      )
      .all(filters.sessionId, filters.date, filters.sessionId, filters.classId, filters.sectionId);

    const monthlyStats = this.db
      .prepare(
        `SELECT s.id AS studentId, s.roll_no AS rollNo, s.name AS studentName, s.parent_mobile AS parentMobile,
                COUNT(a.id) AS markedDays,
                SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS presentDays,
                SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absentDays,
                SUM(CASE WHEN a.status = 'Leave' THEN 1 ELSE 0 END) AS leaveDays
         FROM students s
         LEFT JOIN attendance_records a
           ON a.student_id = s.id AND a.session_id = ? AND substr(a.attendance_date, 1, 7) = ?
         WHERE s.session_id = ? AND s.class_id = ? AND s.section_id = ? AND s.status = 'Active'
         GROUP BY s.id
         ORDER BY s.roll_no ASC`
      )
      .all(
        filters.sessionId,
        filters.date.slice(0, 7),
        filters.sessionId,
        filters.classId,
        filters.sectionId
      ) as any[];

    const monthlyWithPct = monthlyStats.map((m) => ({
      ...m,
      percentage: m.markedDays > 0 ? Number(((m.presentDays / m.markedDays) * 100).toFixed(1)) : 100,
    }));

    return {
      rows,
      monthlySummary: monthlyWithPct,
      lowAttendanceAlerts: monthlyWithPct.filter((m) => m.markedDays > 0 && m.percentage < 75),
    };
  }

  saveAttendanceBatch(
    payload: {
      sessionId: number;
      classId: number;
      sectionId: number;
      date: string;
      entries: Array<{ studentId: number; status: 'Present' | 'Absent' | 'Leave' | 'Holiday'; remarks?: string }>;
    },
    user: string
  ) {
    const stmt = this.db.prepare(`
      INSERT INTO attendance_records (session_id, attendance_date, class_id, section_id, student_id, status, remarks, marked_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(session_id, attendance_date, student_id) DO UPDATE SET
        status = excluded.status,
        remarks = excluded.remarks,
        marked_by = excluded.marked_by,
        updated_at = datetime('now')
    `);
    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const e of payload.entries) {
        stmt.run(payload.sessionId, payload.date, payload.classId, payload.sectionId, e.studentId, e.status, e.remarks ?? '', user);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    this.core.logAudit('Attendance', 'SAVE_ATTENDANCE', `${payload.classId}-${payload.sectionId}-${payload.date}`, `Marked ${payload.entries.length} students`, user);
  }

  // ---- REMEDIAL ACTION TRACKER ----
  listRemedialPlans(sessionId: number) {
    return this.db
      .prepare(
        `SELECT r.id, r.session_id AS sessionId, r.student_id AS studentId, s.name AS studentName,
                s.roll_no AS rollNo, c.name AS className, sec.name AS sectionName,
                r.subject_id AS subjectId, sub.name AS subjectName, r.assigned_teacher_id AS assignedTeacherId,
                t.name AS teacherName, r.weakness_reason AS weaknessReason, r.plan_description AS planDescription,
                r.start_date AS startDate, r.review_date AS reviewDate, r.baseline_marks AS baselineMarks,
                r.target_marks AS targetMarks, r.current_marks AS currentMarks, r.status,
                r.followup_remarks AS followupRemarks
         FROM remedial_plans r
         JOIN students s ON s.id = r.student_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         JOIN subjects sub ON sub.id = r.subject_id
         LEFT JOIN teachers t ON t.id = r.assigned_teacher_id
         WHERE r.session_id = ?
         ORDER BY r.id DESC`
      )
      .all(sessionId);
  }

  saveRemedialPlan(
    payload: {
      id?: number;
      sessionId: number;
      studentId: number;
      subjectId: number;
      assignedTeacherId?: number | null;
      weaknessReason: string;
      planDescription: string;
      startDate: string;
      reviewDate: string;
      baselineMarks: number;
      targetMarks: number;
      currentMarks?: number | null;
      status: string;
      followupRemarks: string;
    },
    user: string
  ) {
    if (payload.id) {
      this.db
        .prepare(
          `UPDATE remedial_plans SET assigned_teacher_id=?, weakness_reason=?, plan_description=?,
           start_date=?, review_date=?, target_marks=?, current_marks=?, status=?, followup_remarks=?
           WHERE id=?`
        )
        .run(
          payload.assignedTeacherId ?? null,
          payload.weaknessReason,
          payload.planDescription,
          payload.startDate,
          payload.reviewDate,
          payload.targetMarks,
          payload.currentMarks ?? null,
          payload.status,
          payload.followupRemarks,
          payload.id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO remedial_plans (
             session_id, student_id, subject_id, assigned_teacher_id, weakness_reason,
             plan_description, start_date, review_date, baseline_marks, target_marks,
             current_marks, status, followup_remarks
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          payload.sessionId,
          payload.studentId,
          payload.subjectId,
          payload.assignedTeacherId ?? null,
          payload.weaknessReason,
          payload.planDescription,
          payload.startDate,
          payload.reviewDate,
          payload.baselineMarks,
          payload.targetMarks,
          payload.currentMarks ?? null,
          payload.status || 'Planned',
          payload.followupRemarks || ''
        );
    }
    this.core.logAudit('Remedial', 'SAVE_REMEDIAL', String(payload.studentId), 'Updated remedial action plan', user);
  }

  mergeThirdLangToPus(payload: { sessionId: number; classId: number }, user: string) {
    const cls = this.db
      .prepare('SELECT id, name FROM classes WHERE id = ?')
      .get(payload.classId) as { id: number; name: string } | undefined;
    if (!cls) throw new Error('Class not found.');

    const allSubjects = this.db
      .prepare(
        `SELECT id, code, name, subject_type AS subjectType,
                default_max_marks AS defaultMaxMarks, default_passing_marks AS defaultPassingMarks,
                is_active AS isActive
         FROM subjects`
      )
      .all() as Array<{
      id: number;
      code: string;
      name: string;
      subjectType: string;
      defaultMaxMarks: number;
      defaultPassingMarks: number;
      isActive: number;
    }>;

    const existingPus = allSubjects.find((s) => isPusSubjectLike(s.code, s.name));
    const thirdLangSubjects = allSubjects
      .map((s) => ({
        ...s,
        langName: extractThirdLangDisplayName(`${s.name} ${s.code}`),
      }))
      .filter((s) => s.langName !== null && s.id !== existingPus?.id) as Array<{
      id: number;
      code: string;
      name: string;
      defaultMaxMarks: number;
      defaultPassingMarks: number;
      langName: 'Punjabi' | 'Urdu' | 'Sanskrit';
    }>;

    const thirdLangById = new Map(thirdLangSubjects.map((s) => [s.id, s.langName]));
    const thirdLangIds = thirdLangSubjects.map((s) => s.id);

    const existingAllocs = this.db
      .prepare(
        `SELECT id, subject_id AS subjectId, teacher_id AS teacherId, max_marks AS maxMarks,
                passing_marks AS passingMarks, periods_per_week AS periodsPerWeek,
                applicable_exams AS applicableExams, is_active AS isActive
         FROM class_subject_allocations
         WHERE session_id = ? AND class_id = ?`
      )
      .all(payload.sessionId, payload.classId) as Array<{
      id: number;
      subjectId: number;
      teacherId: number | null;
      maxMarks: number;
      passingMarks: number;
      periodsPerWeek: number;
      applicableExams: string;
      isActive: number;
    }>;

    const activeThirdAlloc = existingAllocs.find((a) => a.isActive === 1 && thirdLangById.has(a.subjectId));
    const existingPusAlloc = existingPus ? existingAllocs.find((a) => a.subjectId === existingPus.id) : undefined;
    const tplMax = existingPusAlloc?.maxMarks ?? activeThirdAlloc?.maxMarks ?? existingPus?.defaultMaxMarks ?? 100;
    const tplPass = existingPusAlloc?.passingMarks ?? activeThirdAlloc?.passingMarks ?? existingPus?.defaultPassingMarks ?? 33;
    const tplPeriods = existingPusAlloc?.periodsPerWeek ?? activeThirdAlloc?.periodsPerWeek ?? 5;
    const tplApplicable = existingPusAlloc?.applicableExams ?? activeThirdAlloc?.applicableExams ?? 'ALL';
    const tplTeacher = existingPusAlloc?.teacherId ?? activeThirdAlloc?.teacherId ?? null;

    let pusSubjectId = existingPus?.id || 0;
    let pusSubjectName = existingPus?.name || 'P/U/S';
    let migratedMarksCount = 0;
    let taggedStudentsCount = 0;

    this.db.exec('BEGIN TRANSACTION;');
    try {
      if (!pusSubjectId) {
        const res = this.db
          .prepare(
            `INSERT INTO subjects (code, name, subject_type, default_max_marks, default_passing_marks, is_active)
             VALUES (?, ?, 'Language', ?, ?, 1)`
          )
          .run('PUS', 'P/U/S', tplMax, tplPass);
        pusSubjectId = Number(res.lastInsertRowid);
        pusSubjectName = 'P/U/S';
      } else if (existingPus && existingPus.isActive !== 1) {
        this.db.prepare('UPDATE subjects SET is_active = 1 WHERE id = ?').run(pusSubjectId);
      }

      if (existingPusAlloc) {
        this.db
          .prepare('UPDATE class_subject_allocations SET is_active = 1, is_optional = 1 WHERE id = ?')
          .run(existingPusAlloc.id);
      } else {
        this.db
          .prepare(
            `INSERT INTO class_subject_allocations
               (session_id, class_id, section_id, subject_id, teacher_id, max_marks, passing_marks, periods_per_week, lab_type, applicable_exams, is_active, is_optional)
             VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'none', ?, 1, 1)`
          )
          .run(payload.sessionId, payload.classId, pusSubjectId, tplTeacher, tplMax, tplPass, tplPeriods, tplApplicable);
      }

      // Copy per-exam subject config rules into P/U/S if not already configured
      if (thirdLangIds.length > 0) {
        const placeholders = thirdLangIds.map(() => '?').join(',');
        const cfgRows = this.db
          .prepare(
            `SELECT exam_id AS examId, max_marks AS maxMarks, passing_marks AS passingMarks, is_applicable AS isApplicable
             FROM exam_subject_config
             WHERE session_id = ? AND class_id = ? AND subject_id IN (${placeholders})`
          )
          .all(payload.sessionId, payload.classId, ...thirdLangIds) as Array<{
          examId: number;
          maxMarks: number;
          passingMarks: number;
          isApplicable: number;
        }>;
        const insCfg = this.db.prepare(
          `INSERT OR IGNORE INTO exam_subject_config (session_id, exam_id, class_id, subject_id, max_marks, passing_marks, is_applicable)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const c of cfgRows) {
          insCfg.run(payload.sessionId, c.examId, payload.classId, pusSubjectId, c.maxMarks, c.passingMarks, c.isApplicable);
        }
      }

      const activeStudents = this.db
        .prepare(
          `SELECT id, section_id AS sectionId, COALESCE(stream_group, '') AS streamGroup
           FROM students
           WHERE session_id = ? AND class_id = ? AND status = 'Active'`
        )
        .all(payload.sessionId, payload.classId) as Array<{ id: number; sectionId: number; streamGroup: string }>;

      const getStuChoices = this.db.prepare(
        `SELECT subject_id AS subjectId, is_opted AS isOpted
         FROM student_subject_choices
         WHERE session_id = ? AND student_id = ?`
      );
      const getStuMarks =
        thirdLangIds.length > 0
          ? this.db.prepare(
              `SELECT exam_id AS examId, section_id AS sectionId, subject_id AS subjectId,
                      max_marks AS maxMarks, marks_obtained AS marksObtained,
                      result_code AS resultCode, remarks, is_locked AS isLocked, updated_by AS updatedBy
               FROM marks_entries
               WHERE session_id = ? AND student_id = ? AND subject_id IN (${thirdLangIds.map(() => '?').join(',')})`
            )
          : null;

      const getExistingPusMark = this.db.prepare(
        `SELECT id, marks_obtained AS marksObtained, result_code AS resultCode
         FROM marks_entries
         WHERE session_id = ? AND exam_id = ? AND subject_id = ? AND student_id = ?`
      );
      const insertPusMark = this.db.prepare(
        `INSERT INTO marks_entries
           (session_id, exam_id, class_id, section_id, subject_id, student_id, max_marks, marks_obtained, result_code, remarks, is_locked, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      const updatePusMark = this.db.prepare(
        `UPDATE marks_entries
         SET max_marks = ?, marks_obtained = ?, result_code = ?, remarks = ?, updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      );
      const upsertChoice = this.db.prepare(
        `INSERT INTO student_subject_choices (session_id, student_id, subject_id, is_opted, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(session_id, student_id, subject_id) DO UPDATE SET
           is_opted = excluded.is_opted,
           updated_at = datetime('now')`
      );
      const updStream = this.db.prepare('UPDATE students SET stream_group = ? WHERE id = ?');

      const activeThirdIdsOnClass = existingAllocs
        .filter((a) => a.isActive === 1 && thirdLangById.has(a.subjectId))
        .map((a) => a.subjectId);

      for (const stu of activeStudents) {
        const chRows = getStuChoices.all(payload.sessionId, stu.id) as Array<{ subjectId: number; isOpted: number }>;
        const chMap = new Map(chRows.map((c) => [c.subjectId, Number(c.isOpted)]));

        let chosenLang = extractThirdLangDisplayName(stu.streamGroup);
        if (!chosenLang && activeThirdIdsOnClass.length > 0) {
          const optedThirdIds = activeThirdIdsOnClass.filter((sid) => chMap.get(sid) !== 0);
          if (optedThirdIds.length === 1) {
            chosenLang = thirdLangById.get(optedThirdIds[0]) || null;
          }
        }

        const thirdMarks = getStuMarks
          ? (getStuMarks.all(payload.sessionId, stu.id, ...thirdLangIds) as Array<{
              examId: number;
              sectionId: number;
              subjectId: number;
              maxMarks: number;
              marksObtained: number | null;
              resultCode: string;
              remarks: string;
              isLocked: number;
              updatedBy: string;
            }>)
          : [];

        if (!chosenLang && thirdMarks.length > 0) {
          const scored = thirdMarks.find(
            (m) => m.marksObtained !== null || (m.resultCode && m.resultCode !== 'NUMERIC' && m.resultCode !== 'EX')
          );
          if (scored) {
            chosenLang = thirdLangById.get(scored.subjectId) || null;
          }
        }

        if (chosenLang && extractThirdLangDisplayName(stu.streamGroup) !== chosenLang) {
          updStream.run(chosenLang, stu.id);
          taggedStudentsCount++;
        }

        // Migrate existing marks from Punjabi / Urdu / Sanskrit into P/U/S without losing entered marks
        for (const m of thirdMarks) {
          const hasData = m.marksObtained !== null || (m.resultCode && m.resultCode !== 'NUMERIC');
          if (!hasData) continue;
          const existingTarget = getExistingPusMark.get(
            payload.sessionId,
            m.examId,
            pusSubjectId,
            stu.id
          ) as { id: number; marksObtained: number | null; resultCode: string } | undefined;
          if (!existingTarget) {
            insertPusMark.run(
              payload.sessionId,
              m.examId,
              payload.classId,
              m.sectionId || stu.sectionId,
              pusSubjectId,
              stu.id,
              m.maxMarks,
              m.marksObtained,
              m.resultCode || 'NUMERIC',
              m.remarks || '',
              m.isLocked || 0,
              m.updatedBy || user
            );
            migratedMarksCount++;
          } else if (existingTarget.marksObtained === null && existingTarget.resultCode === 'NUMERIC') {
            updatePusMark.run(
              m.maxMarks,
              m.marksObtained,
              m.resultCode || 'NUMERIC',
              m.remarks || '',
              m.updatedBy || user,
              existingTarget.id
            );
            migratedMarksCount++;
          }
        }

        // Opt student into P/U/S unless they had explicitly opted out of ALL active 3rd-lang subjects
        const allThirdExcluded =
          activeThirdIdsOnClass.length > 0 &&
          activeThirdIdsOnClass.every((sid) => chMap.get(sid) === 0);
        upsertChoice.run(payload.sessionId, stu.id, pusSubjectId, allThirdExcluded ? 0 : 1);
      }

      if (thirdLangIds.length > 0) {
        const placeholders = thirdLangIds.map(() => '?').join(',');
        this.db
          .prepare(
            `UPDATE class_subject_allocations
             SET is_active = 0
             WHERE session_id = ? AND class_id = ? AND subject_id IN (${placeholders})`
          )
          .run(payload.sessionId, payload.classId, ...thirdLangIds);
      }

      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }

    this.core.logAudit(
      'Exams',
      'MERGE_3RD_LANG_PUS',
      String(payload.classId),
      `Combined Punjabi/Urdu/Sanskrit into ${pusSubjectName} for Class ${cls.name} (tagged ${taggedStudentsCount} students, migrated ${migratedMarksCount} marks rows)`,
      user
    );

    return {
      pusSubjectId,
      pusSubjectName,
      migratedMarksCount,
      taggedStudentsCount,
    };
  }
}
