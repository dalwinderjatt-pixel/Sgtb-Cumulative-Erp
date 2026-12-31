import type { DatabaseSync } from 'node:sqlite';
import { filterExamsForClass, isExamApplicableToClass, resolveExamApplicableScope } from '../config/exams.ts';
import { type AppModuleConfig, createDefaultModuleConfig, normalizeModuleConfig } from '../config/modules.ts';
import type { SchoolProfile, Student } from '../types/erp.ts';
import { ExamSchemeLookup, syncAllSessionsMarksMaxMarksForSubject, syncMarksEntriesMaxMarks } from './examBounds.ts';

export class CoreService {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  logAudit(module: string, action: string, entityId: string, details: string, performedBy: string): void {
    this.db
      .prepare(
        'INSERT INTO audit_logs (module, action, entity_id, details, performed_by) VALUES (?, ?, ?, ?, ?)'
      )
      .run(module, action, entityId, details, performedBy);
  }

  // ---- SCHOOL PROFILE & MASTERS ----
  getSchoolProfile(): SchoolProfile {
    const row = this.db
      .prepare(
        `SELECT id, school_name AS schoolName, short_name AS shortName, address, village,
                district, state, pin_code AS pinCode, phone, email, affiliation_no AS affiliationNo,
                udise_code AS udiseCode, principal_name AS principalName, logo_data AS logoData,
                building_image_data AS buildingImageData, principal_photo_data AS principalPhotoData,
                print_header_note AS printHeaderNote,
                footer_attribution AS footerAttribution,
                show_building_on_report_card AS showSchoolBuildingOnReportCard
         FROM school_profile WHERE id = 1`
      )
      .get() as unknown as SchoolProfile;
    return row;
  }

  updateSchoolProfile(data: Partial<SchoolProfile>, user: string): SchoolProfile {
    const curr = this.getSchoolProfile();
    const next = { ...curr, ...data };
    this.db
      .prepare(
        `UPDATE school_profile SET
          school_name = ?, short_name = ?, address = ?, village = ?, district = ?, state = ?,
          pin_code = ?, phone = ?, email = ?, affiliation_no = ?, udise_code = ?,
          principal_name = ?, logo_data = ?, building_image_data = ?, principal_photo_data = ?,
          print_header_note = ?, footer_attribution = ?, show_building_on_report_card = ?
         WHERE id = 1`
      )
      .run(
        next.schoolName,
        next.shortName,
        next.address,
        next.village,
        next.district,
        next.state,
        next.pinCode,
        next.phone,
        next.email,
        next.affiliationNo,
        next.udiseCode,
        next.principalName,
        next.logoData ?? '',
        next.buildingImageData ?? '',
        next.principalPhotoData ?? '',
        next.printHeaderNote ?? '',
        next.footerAttribution ?? '',
        next.showSchoolBuildingOnReportCard ? 1 : 0
      );
    this.logAudit('Masters', 'UPDATE_SCHOOL_PROFILE', '1', 'Updated school profile & print settings', user);
    return this.getSchoolProfile();
  }

  getAllMasters(sessionId?: number) {
    const sessions = this.db
      .prepare(
        'SELECT id, name, start_date AS startDate, end_date AS endDate, is_current AS isCurrent, is_active AS isActive FROM academic_sessions ORDER BY id DESC'
      )
      .all();

    const activeSessionId =
      sessionId ||
      ((sessions.find((s: any) => s.isCurrent === 1) as any)?.id ?? (sessions[0] as any)?.id ?? 1);

    const classes = this.db
      .prepare(
        'SELECT id, name, code, stream, sort_order AS sortOrder, is_active AS isActive FROM classes WHERE is_active = 1 ORDER BY sort_order, id'
      )
      .all();

    const allClasses = this.db
      .prepare(
        'SELECT id, name, code, stream, sort_order AS sortOrder, is_active AS isActive FROM classes ORDER BY sort_order, id'
      )
      .all();

    const sections = this.db
      .prepare(
        `SELECT s.id, s.class_id AS classId, c.name AS className, s.name, s.room_id AS roomId,
                s.class_teacher_id AS classTeacherId, s.is_active AS isActive,
                c.is_active AS classIsActive,
                r.room_number AS roomNumber, t.name AS classTeacherName
         FROM sections s
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN rooms r ON r.id = s.room_id
         LEFT JOIN teachers t ON t.id = s.class_teacher_id
         WHERE s.is_active = 1 AND c.is_active = 1
         ORDER BY c.sort_order, s.name`
      )
      .all();

    const allSections = this.db
      .prepare(
        `SELECT s.id, s.class_id AS classId, c.name AS className, s.name, s.room_id AS roomId,
                s.class_teacher_id AS classTeacherId, s.is_active AS isActive,
                c.is_active AS classIsActive,
                r.room_number AS roomNumber, t.name AS classTeacherName
         FROM sections s
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN rooms r ON r.id = s.room_id
         LEFT JOIN teachers t ON t.id = s.class_teacher_id
         ORDER BY c.sort_order, s.name`
      )
      .all();

    const subjects = this.db
      .prepare(
        `SELECT id, code, name, subject_type AS subjectType, default_max_marks AS defaultMaxMarks,
                default_passing_marks AS defaultPassingMarks, is_active AS isActive
         FROM subjects ORDER BY name`
      )
      .all();

    const teachers = this.db
      .prepare(
        `SELECT id, employee_code AS employeeCode, name, qualification, phone, email,
                primary_subject AS primarySubject, max_periods_per_day AS maxPeriodsPerDay, is_active AS isActive
         FROM teachers ORDER BY name`
      )
      .all();

    const rooms = this.db
      .prepare(
        `SELECT id, room_number AS roomNumber, room_name AS roomName, room_type AS roomType,
                rows, cols, seats_per_desk AS seatsPerDesk, capacity, is_active AS isActive
         FROM rooms ORDER BY room_number`
      )
      .all();

    const allocations = this.db
      .prepare(
        `SELECT a.id, a.session_id AS sessionId, a.class_id AS classId, c.name AS className,
                a.section_id AS sectionId, a.subject_id AS subjectId, sub.name AS subjectName,
                sub.code AS subjectCode, sub.subject_type AS subjectType,
                a.teacher_id AS teacherId, t.name AS teacherName,
                a.max_marks AS maxMarks, a.passing_marks AS passingMarks,
                a.periods_per_week AS periodsPerWeek, a.lab_type AS labType,
                a.applicable_exams AS applicableExams,
                COALESCE(a.is_optional, 0) AS isOptional,
                a.is_active AS isActive
         FROM class_subject_allocations a
         JOIN classes c ON c.id = a.class_id
         JOIN subjects sub ON sub.id = a.subject_id
         LEFT JOIN teachers t ON t.id = a.teacher_id
         WHERE a.session_id = ? AND c.is_active = 1
         ORDER BY c.sort_order, sub.name`
      )
      .all(activeSessionId);

    const exams = (
      this.db
        .prepare(
          `SELECT id, session_id AS sessionId, name, code, exam_date AS examDate, max_marks AS maxMarks,
                  passing_marks AS passingMarks, weightage, sort_order AS sortOrder,
                  COALESCE(applicable_classes, 'ALL') AS applicableClasses,
                  is_locked AS isLocked, is_approved AS isApproved, approved_by AS approvedBy, is_active AS isActive
           FROM exam_types WHERE session_id = ? ORDER BY sort_order`
        )
        .all(activeSessionId) as Array<Record<string, any>>
    ).map((ex) => ({
      ...ex,
      applicableClasses: resolveExamApplicableScope(ex),
    }));

    const gradingRules = this.db
      .prepare(
        `SELECT id, grade, min_percentage AS minPercentage, max_percentage AS maxPercentage,
                grade_point AS gradePoint, remarks, is_active AS isActive
         FROM grading_rules ORDER BY min_percentage DESC`
      )
      .all();

    const feeHeads = this.db
      .prepare('SELECT id, name, code, frequency, is_active AS isActive FROM fee_heads ORDER BY id')
      .all();

    const accounts = this.db
      .prepare(
        `SELECT id, code, name, account_type AS accountType, opening_balance AS openingBalance,
                is_cash_or_bank AS isCashOrBank, is_active AS isActive
         FROM accounting_accounts ORDER BY code`
      )
      .all();

    const meta = this.db
      .prepare('SELECT id, master_type AS masterType, name, code, is_active AS isActive FROM masters_meta ORDER BY master_type, name')
      .all();

    const examSubjectConfigs = this.db
      .prepare(
        `SELECT id, session_id AS sessionId, exam_id AS examId, class_id AS classId,
                subject_id AS subjectId, max_marks AS maxMarks, passing_marks AS passingMarks,
                theory_max_marks AS theoryMaxMarks, practical_max_marks AS practicalMaxMarks,
                is_applicable AS isApplicable
         FROM exam_subject_config WHERE session_id = ?`
      )
      .all(activeSessionId);

    const unreadRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE session_id = ? AND is_read = 0')
      .get(activeSessionId) as { cnt: number };

    return {
      profile: this.getSchoolProfile(),
      activeSessionId,
      unreadNotificationsCount: Number(unreadRow?.cnt || 0),
      sessions,
      classes,
      allClasses,
      sections,
      allSections,
      subjects,
      teachers,
      nextTeacherCode: this.getNextTeacherEmployeeCode(),
      rooms,
      allocations,
      exams,
      examSubjectConfigs,
      gradingRules,
      feeHeads,
      accounts,
      meta,
      moduleConfig: this.getAppModuleConfig(),
      uiPreferences: this.getUiPreferences(),
    };
  }

  getAppModuleConfig(): AppModuleConfig {
    try {
      const row = this.db
        .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'module_config'")
        .get() as { setting_value_json?: string } | undefined;
      if (!row?.setting_value_json) {
        return createDefaultModuleConfig();
      }
      return normalizeModuleConfig(JSON.parse(row.setting_value_json));
    } catch {
      return createDefaultModuleConfig();
    }
  }

  saveAppModuleConfig(payload: Partial<AppModuleConfig>, user: string): AppModuleConfig {
    const normalized = normalizeModuleConfig(payload);
    this.db
      .prepare(
        `INSERT INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
         VALUES ('module_config', ?, ?, datetime('now'))
         ON CONFLICT(setting_key) DO UPDATE SET
           setting_value_json = excluded.setting_value_json,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      )
      .run(JSON.stringify(normalized), user);
    this.logAudit(
      'Settings',
      'SAVE_MODULE_CONFIG',
      'module_config',
      `Disabled: [${normalized.disabledModules.join(', ') || 'none'}]`,
      user
    );
    return normalized;
  }

  getUiPreferences(): Record<string, any> {
    try {
      const row = this.db
        .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'ui_preferences'")
        .get() as { setting_value_json?: string } | undefined;
      if (!row?.setting_value_json) {
        return {
          rcShowPhoto: true,
          rcShowCoScholastic: true,
          rcShowAttendance: true,
        };
      }
      const parsed = JSON.parse(row.setting_value_json);
      return {
        rcShowPhoto: parsed.rcShowPhoto !== false,
        rcShowCoScholastic: parsed.rcShowCoScholastic !== false,
        rcShowAttendance: parsed.rcShowAttendance !== false,
        ...parsed,
      };
    } catch {
      return {
        rcShowPhoto: true,
        rcShowCoScholastic: true,
        rcShowAttendance: true,
      };
    }
  }

  saveUiPreferences(payload: Record<string, any>, user: string): Record<string, any> {
    const current = this.getUiPreferences();
    const next = { ...current, ...(payload || {}) };
    this.db
      .prepare(
        `INSERT INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
         VALUES ('ui_preferences', ?, ?, datetime('now'))
         ON CONFLICT(setting_key) DO UPDATE SET
           setting_value_json = excluded.setting_value_json,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      )
      .run(JSON.stringify(next), user);
    this.logAudit('Settings', 'SAVE_UI_PREFERENCES', 'ui_preferences', 'Saved UI & print preferences', user);
    return next;
  }

  exportSettingsBundle() {
    const classes = this.db
      .prepare('SELECT name, code, stream, sort_order AS sortOrder, is_active AS isActive FROM classes ORDER BY sort_order, id')
      .all();
    const sections = this.db
      .prepare(
        `SELECT c.code AS classCode, s.name, s.is_active AS isActive
         FROM sections s
         JOIN classes c ON c.id = s.class_id
         ORDER BY c.sort_order, s.name`
      )
      .all();
    const gradingRules = this.db
      .prepare(
        'SELECT grade, min_percentage AS minPercentage, max_percentage AS maxPercentage, grade_point AS gradePoint, remarks, is_active AS isActive FROM grading_rules ORDER BY min_percentage DESC'
      )
      .all();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      schoolProfile: this.getSchoolProfile(),
      moduleConfig: this.getAppModuleConfig(),
      uiPreferences: this.getUiPreferences(),
      classes,
      sections,
      gradingRules,
    };
  }

  importSettingsBundle(bundle: any, user: string) {
    if (!bundle || typeof bundle !== 'object') {
      throw new Error('Invalid settings bundle file.');
    }
    this.db.exec('BEGIN TRANSACTION;');
    try {
      if (bundle.schoolProfile && typeof bundle.schoolProfile === 'object') {
        this.updateSchoolProfile(bundle.schoolProfile, user);
      }
      if (bundle.moduleConfig && typeof bundle.moduleConfig === 'object') {
        this.saveAppModuleConfig(bundle.moduleConfig, user);
      }
      if (bundle.uiPreferences && typeof bundle.uiPreferences === 'object') {
        this.saveUiPreferences(bundle.uiPreferences, user);
      }
      if (Array.isArray(bundle.classes)) {
        const findCls = this.db.prepare('SELECT id FROM classes WHERE UPPER(code) = UPPER(?)');
        const updCls = this.db.prepare('UPDATE classes SET name=?, stream=?, sort_order=?, is_active=? WHERE id=?');
        for (const c of bundle.classes) {
          if (!c?.code) continue;
          const row = findCls.get(String(c.code)) as { id: number } | undefined;
          if (row) {
            updCls.run(
              String(c.name || c.code),
              String(c.stream || 'General'),
              Number(c.sortOrder ?? 1),
              c.isActive ? 1 : 0,
              row.id
            );
          }
        }
      }
      if (Array.isArray(bundle.sections)) {
        const findCls = this.db.prepare('SELECT id FROM classes WHERE UPPER(code) = UPPER(?)');
        const findSec = this.db.prepare('SELECT id FROM sections WHERE class_id = ? AND UPPER(name) = UPPER(?)');
        const updSec = this.db.prepare('UPDATE sections SET is_active = ? WHERE id = ?');
        const insSec = this.db.prepare('INSERT INTO sections (class_id, name, is_active) VALUES (?, ?, ?)');
        for (const s of bundle.sections) {
          if (!s?.classCode || !s?.name) continue;
          const cls = findCls.get(String(s.classCode)) as { id: number } | undefined;
          if (!cls) continue;
          const sec = findSec.get(cls.id, String(s.name)) as { id: number } | undefined;
          const activeVal = s.isActive ? 1 : 0;
          if (sec) {
            updSec.run(activeVal, sec.id);
          } else {
            insSec.run(cls.id, String(s.name).trim(), activeVal);
          }
        }
      }
      this.logAudit('Settings', 'IMPORT_SETTINGS_BUNDLE', 'settings', 'Restored school settings bundle', user);
      this.db.exec('COMMIT;');
      return { ok: true };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  saveSession(payload: { id?: number; name: string; startDate: string; endDate: string; isCurrent?: number; isActive?: number }, user: string) {
    if (payload.isCurrent) {
      this.db.prepare('UPDATE academic_sessions SET is_current = 0').run();
    }
    if (payload.id) {
      this.db
        .prepare('UPDATE academic_sessions SET name=?, start_date=?, end_date=?, is_current=?, is_active=? WHERE id=?')
        .run(payload.name, payload.startDate, payload.endDate, payload.isCurrent ? 1 : 0, payload.isActive ?? 1, payload.id);
    } else {
      const res = this.db
        .prepare('INSERT INTO academic_sessions (name, start_date, end_date, is_current, is_active) VALUES (?, ?, ?, ?, 1)')
        .run(payload.name, payload.startDate, payload.endDate, payload.isCurrent ? 1 : 0);
      const newSessId = Number(res.lastInsertRowid);
      // Bootstrap default exams for new session if none exist
      const cnt = this.db.prepare('SELECT COUNT(*) AS c FROM exam_types WHERE session_id = ?').get(newSessId) as { c: number };
      if (cnt.c === 0) {
        this.db.prepare(`
          INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes) VALUES
          (?, 'UT-I', 'UT1', '', 20, 7, 10, 1, 'ALL'),
          (?, 'Half Yearly', 'HY', '', 80, 27, 40, 2, 'ALL'),
          (?, 'UT-II', 'UT2', '', 20, 7, 10, 3, 'NON_BOARD'),
          (?, 'Annual', 'ANN', '', 80, 27, 40, 4, 'NON_BOARD'),
          (?, 'Preboard I', 'PB1', '', 100, 33, 10, 5, 'BOARD_10_12'),
          (?, 'Preboard II', 'PB2', '', 100, 33, 40, 6, 'BOARD_10_12')
        `).run(newSessId, newSessId, newSessId, newSessId, newSessId, newSessId);
      }
    }
    this.logAudit('Masters', 'SAVE_SESSION', payload.name, 'Saved academic session', user);
  }

  saveClass(
    payload: {
      id?: number;
      name: string;
      code: string;
      stream: string;
      sortOrder: number;
      isActive?: number;
      createDefaultSection?: boolean;
    },
    user: string
  ) {
    const name = String(payload.name || '').trim();
    const code = String(payload.code || '').trim();
    const stream = String(payload.stream || 'General').trim() || 'General';
    if (!name || !code) {
      throw new Error('Class Name and Code are required.');
    }
    const sortOrder = Number.isFinite(Number(payload.sortOrder))
      ? Math.max(1, Math.round(Number(payload.sortOrder)))
      : 1;
    const isActiveVal = payload.isActive === undefined ? 1 : payload.isActive ? 1 : 0;
    const excludeId = payload.id ? Number(payload.id) : 0;

    const dupName = this.db
      .prepare('SELECT id, name FROM classes WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ?')
      .get(name, excludeId) as { id: number; name: string } | undefined;
    if (dupName) {
      throw new Error(`Class name "${name}" already exists.`);
    }

    const dupCode = this.db
      .prepare('SELECT id, code FROM classes WHERE LOWER(TRIM(code)) = LOWER(?) AND id != ?')
      .get(code, excludeId) as { id: number; code: string } | undefined;
    if (dupCode) {
      throw new Error(`Class code "${code}" already exists.`);
    }

    let savedId = excludeId;
    if (payload.id) {
      const res = this.db
        .prepare('UPDATE classes SET name=?, code=?, stream=?, sort_order=?, is_active=? WHERE id=?')
        .run(name, code, stream, sortOrder, isActiveVal, payload.id);
      if (res.changes === 0) {
        throw new Error('Class not found or already deleted.');
      }
      savedId = Number(payload.id);
    } else {
      this.db.exec('BEGIN TRANSACTION;');
      try {
        const res = this.db
          .prepare('INSERT INTO classes (name, code, stream, sort_order, is_active) VALUES (?, ?, ?, ?, ?)')
          .run(name, code, stream, sortOrder, isActiveVal);
        savedId = Number(res.lastInsertRowid);
        if (payload.createDefaultSection !== false) {
          this.db
            .prepare('INSERT OR IGNORE INTO sections (class_id, name, is_active) VALUES (?, ?, 1)')
            .run(savedId, 'A');
        }
        this.db.exec('COMMIT;');
      } catch (e) {
        this.db.exec('ROLLBACK;');
        throw e;
      }
    }

    this.logAudit('Masters', 'SAVE_CLASS', code, `Saved class ${name} (${isActiveVal ? 'Active' : 'Inactive'})`, user);
    return {
      id: savedId,
      name,
      code,
      stream,
      sortOrder,
      isActive: isActiveVal,
    };
  }

  deleteClass(classId: number, user: string) {
    const id = Number(classId);
    if (!id || id <= 0) {
      throw new Error('Invalid Class ID.');
    }
    const cls = this.db
      .prepare('SELECT id, name, code FROM classes WHERE id = ?')
      .get(id) as { id: number; name: string; code: string } | undefined;
    if (!cls) {
      throw new Error('Class not found or already deleted.');
    }

    const stuCount = (
      this.db
        .prepare('SELECT COUNT(*) AS c FROM students WHERE class_id = ? OR section_id IN (SELECT id FROM sections WHERE class_id = ?)')
        .get(id, id) as { c: number }
    ).c;
    const marksCount = (
      this.db
        .prepare('SELECT COUNT(*) AS c FROM marks_entries WHERE class_id = ? OR section_id IN (SELECT id FROM sections WHERE class_id = ?)')
        .get(id, id) as { c: number }
    ).c;
    const attCount = (
      this.db
        .prepare('SELECT COUNT(*) AS c FROM attendance_records WHERE class_id = ? OR section_id IN (SELECT id FROM sections WHERE class_id = ?)')
        .get(id, id) as { c: number }
    ).c;

    if (stuCount > 0 || marksCount > 0 || attCount > 0) {
      throw new Error(
        `Cannot delete "${cls.name}" because ${stuCount} student(s), ${marksCount} marks record(s), and ${attCount} attendance record(s) exist. Use Deactivate instead to hide it safely.`
      );
    }

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare('DELETE FROM timetable_slots WHERE class_id = ? OR section_id IN (SELECT id FROM sections WHERE class_id = ?)')
        .run(id, id);
      this.db
        .prepare('DELETE FROM class_subject_allocations WHERE class_id = ? OR section_id IN (SELECT id FROM sections WHERE class_id = ?)')
        .run(id, id);
      this.db.prepare('DELETE FROM exam_subject_config WHERE class_id = ?').run(id);
      this.db.prepare('DELETE FROM exam_schedules WHERE class_id = ?').run(id);
      this.db.prepare('DELETE FROM fee_structure WHERE class_id = ?').run(id);
      this.db.prepare('DELETE FROM sections WHERE class_id = ?').run(id);
      this.db.prepare('DELETE FROM classes WHERE id = ?').run(id);
      this.logAudit('Masters', 'DELETE_CLASS', cls.code, `Deleted unused class ${cls.name}`, user);
      this.db.exec('COMMIT;');
      return { deleted: true, id, name: cls.name };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  saveSection(
    payload: {
      id?: number;
      classId: number;
      name: string;
      roomId?: number | null;
      classTeacherId?: number | null;
      isActive?: number;
    },
    user: string
  ) {
    const classId = Number(payload.classId);
    const name = String(payload.name || '').trim().toUpperCase();
    if (!classId || !name) {
      throw new Error('Class and Section name are required.');
    }
    const parentClass = this.db
      .prepare('SELECT id, name FROM classes WHERE id = ?')
      .get(classId) as { id: number; name: string } | undefined;
    if (!parentClass) {
      throw new Error('Selected Class does not exist.');
    }

    const roomId = payload.roomId ? Number(payload.roomId) : null;
    const classTeacherId = payload.classTeacherId ? Number(payload.classTeacherId) : null;
    const isActiveVal = payload.isActive === undefined ? 1 : payload.isActive ? 1 : 0;
    const excludeId = payload.id ? Number(payload.id) : 0;

    const dupSec = this.db
      .prepare('SELECT id FROM sections WHERE class_id = ? AND UPPER(TRIM(name)) = UPPER(?) AND id != ?')
      .get(classId, name, excludeId) as { id: number } | undefined;
    if (dupSec) {
      throw new Error(`Section "${name}" already exists in ${parentClass.name}.`);
    }

    let savedId = excludeId;
    if (payload.id) {
      const existing = this.db
        .prepare('SELECT id, class_id AS classId FROM sections WHERE id = ?')
        .get(payload.id) as { id: number; classId: number } | undefined;
      if (!existing) {
        throw new Error('Section not found or already deleted.');
      }
      if (existing.classId !== classId) {
        const stuCount = (this.db.prepare('SELECT COUNT(*) AS c FROM students WHERE section_id = ?').get(payload.id) as { c: number }).c;
        const marksCount = (this.db.prepare('SELECT COUNT(*) AS c FROM marks_entries WHERE section_id = ?').get(payload.id) as { c: number }).c;
        const attCount = (this.db.prepare('SELECT COUNT(*) AS c FROM attendance_records WHERE section_id = ?').get(payload.id) as { c: number }).c;
        if (stuCount > 0 || marksCount > 0 || attCount > 0) {
          throw new Error('Cannot change Class for this section because students or academic records already belong to it.');
        }
      }
      this.db
        .prepare('UPDATE sections SET class_id=?, name=?, room_id=?, class_teacher_id=?, is_active=? WHERE id=?')
        .run(classId, name, roomId, classTeacherId, isActiveVal, payload.id);
      savedId = Number(payload.id);
    } else {
      const res = this.db
        .prepare('INSERT INTO sections (class_id, name, room_id, class_teacher_id, is_active) VALUES (?, ?, ?, ?, ?)')
        .run(classId, name, roomId, classTeacherId, isActiveVal);
      savedId = Number(res.lastInsertRowid);
    }

    this.logAudit('Masters', 'SAVE_SECTION', `${parentClass.name}-${name}`, `Saved section ${parentClass.name}-${name} (${isActiveVal ? 'Active' : 'Inactive'})`, user);
    return {
      id: savedId,
      classId,
      className: parentClass.name,
      name,
      roomId,
      classTeacherId,
      isActive: isActiveVal,
    };
  }

  deleteSection(sectionId: number, user: string) {
    const id = Number(sectionId);
    if (!id || id <= 0) {
      throw new Error('Invalid Section ID.');
    }
    const sec = this.db
      .prepare(
        `SELECT s.id, s.name, s.class_id AS classId, COALESCE(c.name, 'Class') AS className
         FROM sections s
         LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.id = ?`
      )
      .get(id) as { id: number; name: string; classId: number; className: string } | undefined;
    if (!sec) {
      throw new Error('Section not found or already deleted.');
    }

    const stuCount = (this.db.prepare('SELECT COUNT(*) AS c FROM students WHERE section_id = ?').get(id) as { c: number }).c;
    const marksCount = (this.db.prepare('SELECT COUNT(*) AS c FROM marks_entries WHERE section_id = ?').get(id) as { c: number }).c;
    const attCount = (this.db.prepare('SELECT COUNT(*) AS c FROM attendance_records WHERE section_id = ?').get(id) as { c: number }).c;

    if (stuCount > 0 || marksCount > 0 || attCount > 0) {
      throw new Error(
        `Cannot delete "${sec.className} - ${sec.name}" because ${stuCount} student(s), ${marksCount} marks record(s), and ${attCount} attendance record(s) exist. Use Deactivate instead.`
      );
    }

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.prepare('DELETE FROM timetable_slots WHERE section_id = ?').run(id);
      this.db.prepare('DELETE FROM class_subject_allocations WHERE section_id = ?').run(id);
      this.db.prepare('DELETE FROM sections WHERE id = ?').run(id);
      this.logAudit('Masters', 'DELETE_SECTION', `${sec.className}-${sec.name}`, `Deleted unused section ${sec.className}-${sec.name}`, user);
      this.db.exec('COMMIT;');
      return { deleted: true, id, name: sec.name };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  saveSubject(payload: { id?: number; code: string; name: string; subjectType: string; defaultMaxMarks: number; defaultPassingMarks: number; isActive?: number }, user: string) {
    if (payload.id) {
      this.db
        .prepare('UPDATE subjects SET code=?, name=?, subject_type=?, default_max_marks=?, default_passing_marks=?, is_active=? WHERE id=?')
        .run(payload.code, payload.name, payload.subjectType, payload.defaultMaxMarks, payload.defaultPassingMarks, payload.isActive ?? 1, payload.id);
      syncAllSessionsMarksMaxMarksForSubject(this.db, payload.id);
    } else {
      this.db
        .prepare('INSERT INTO subjects (code, name, subject_type, default_max_marks, default_passing_marks, is_active) VALUES (?, ?, ?, ?, ?, 1)')
        .run(payload.code, payload.name, payload.subjectType, payload.defaultMaxMarks, payload.defaultPassingMarks);
    }
    this.logAudit('Masters', 'SAVE_SUBJECT', payload.code, `Saved subject ${payload.name}`, user);
  }

  saveAllocation(payload: {
    id?: number;
    sessionId: number;
    classId: number;
    sectionId?: number | null;
    subjectId: number;
    teacherId?: number | null;
    maxMarks: number;
    passingMarks: number;
    periodsPerWeek: number;
    labType: string;
    isOptional?: number;
    isActive?: number;
  }, user: string) {
    if (payload.id) {
      this.db
        .prepare(
          `UPDATE class_subject_allocations
           SET teacher_id=?, max_marks=?, passing_marks=?, periods_per_week=?, lab_type=?, is_optional=?, is_active=?
           WHERE id=?`
        )
        .run(
          payload.teacherId ?? null,
          payload.maxMarks,
          payload.passingMarks,
          payload.periodsPerWeek,
          payload.labType || 'none',
          payload.isOptional ? 1 : 0,
          payload.isActive ?? 1,
          payload.id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO class_subject_allocations
           (session_id, class_id, section_id, subject_id, teacher_id, max_marks, passing_marks, periods_per_week, lab_type, is_optional, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          payload.sessionId,
          payload.classId,
          payload.sectionId ?? null,
          payload.subjectId,
          payload.teacherId ?? null,
          payload.maxMarks,
          payload.passingMarks,
          payload.periodsPerWeek,
          payload.labType || 'none',
          payload.isOptional ? 1 : 0
        );
    }
    const synced = syncMarksEntriesMaxMarks(this.db, payload.sessionId, {
      classId: payload.classId,
      subjectId: payload.subjectId,
    });
    this.logAudit(
      'Masters',
      'SAVE_ALLOCATION',
      `${payload.classId}-${payload.subjectId}`,
      `Updated class subject allocation (synced ${synced.updated} marks rows)`,
      user
    );
  }

  getStudentSubjectChoices(payload: { sessionId: number; classId?: number; sectionId?: number; studentId?: number }) {
    let sql = `
      SELECT ssc.student_id AS studentId, ssc.subject_id AS subjectId, ssc.is_opted AS isOpted
      FROM student_subject_choices ssc
      JOIN students s ON s.id = ssc.student_id
      WHERE ssc.session_id = ?
    `;
    const params: any[] = [payload.sessionId];
    if (payload.studentId) {
      sql += ' AND ssc.student_id = ?';
      params.push(payload.studentId);
    }
    if (payload.classId) {
      sql += ' AND s.class_id = ?';
      params.push(payload.classId);
    }
    if (payload.sectionId) {
      sql += ' AND s.section_id = ?';
      params.push(payload.sectionId);
    }
    const rows = this.db.prepare(sql).all(...params) as Array<{ studentId: number; subjectId: number; isOpted: number }>;
    const excludedByStudent: Record<number, number[]> = {};
    for (const r of rows) {
      if (Number(r.isOpted) === 0) {
        if (!excludedByStudent[r.studentId]) excludedByStudent[r.studentId] = [];
        excludedByStudent[r.studentId].push(r.subjectId);
      }
    }
    return { rows, excludedByStudent };
  }

  saveStudentSubjectChoices(
    payload: { sessionId: number; studentId: number; excludedSubjectIds: number[]; streamGroup?: string },
    user: string
  ) {
    const stu = this.db
      .prepare('SELECT id, class_id AS classId FROM students WHERE id = ?')
      .get(payload.studentId) as { id: number; classId: number } | undefined;
    if (!stu) throw new Error('Student not found.');

    const excludedSet = new Set((payload.excludedSubjectIds || []).map(Number));
    const classSubjects = this.db
      .prepare('SELECT DISTINCT subject_id AS subjectId FROM class_subject_allocations WHERE session_id = ? AND class_id = ? AND is_active = 1')
      .all(payload.sessionId, stu.classId) as Array<{ subjectId: number }>;

    const upsert = this.db.prepare(`
      INSERT INTO student_subject_choices (session_id, student_id, subject_id, is_opted, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(session_id, student_id, subject_id) DO UPDATE SET
        is_opted = excluded.is_opted,
        updated_at = datetime('now')
    `);

    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const cs of classSubjects) {
        upsert.run(payload.sessionId, payload.studentId, cs.subjectId, excludedSet.has(cs.subjectId) ? 0 : 1);
      }
      for (const exId of excludedSet) {
        upsert.run(payload.sessionId, payload.studentId, exId, 0);
      }
      if (payload.streamGroup !== undefined) {
        this.db.prepare('UPDATE students SET stream_group = ? WHERE id = ?').run(payload.streamGroup, payload.studentId);
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.logAudit(
      'Students',
      'SAVE_SUBJECT_CHOICES',
      String(payload.studentId),
      `Updated student subject choices (excluded ${excludedSet.size} subject(s))`,
      user
    );
    return { ok: true };
  }

  saveClassSubjectChoicesBatch(
    payload: {
      sessionId: number;
      classId: number;
      updates: Array<{ studentId: number; excludedSubjectIds: number[]; streamGroup?: string }>;
    },
    user: string
  ) {
    const classSubjects = this.db
      .prepare('SELECT DISTINCT subject_id AS subjectId FROM class_subject_allocations WHERE session_id = ? AND class_id = ? AND is_active = 1')
      .all(payload.sessionId, payload.classId) as Array<{ subjectId: number }>;

    const upsert = this.db.prepare(`
      INSERT INTO student_subject_choices (session_id, student_id, subject_id, is_opted, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(session_id, student_id, subject_id) DO UPDATE SET
        is_opted = excluded.is_opted,
        updated_at = datetime('now')
    `);
    const updStream = this.db.prepare('UPDATE students SET stream_group = ? WHERE id = ?');

    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const u of payload.updates) {
        const excludedSet = new Set((u.excludedSubjectIds || []).map(Number));
        for (const cs of classSubjects) {
          upsert.run(payload.sessionId, u.studentId, cs.subjectId, excludedSet.has(cs.subjectId) ? 0 : 1);
        }
        if (u.streamGroup !== undefined) {
          updStream.run(u.streamGroup, u.studentId);
        }
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.logAudit(
      'Students',
      'SAVE_SUBJECT_CHOICES_BATCH',
      String(payload.classId),
      `Updated subject choices for ${payload.updates.length} students`,
      user
    );
    return { updated: payload.updates.length };
  }

  getNextTeacherEmployeeCode(): string {
    const rows = this.db.prepare('SELECT employee_code AS employeeCode FROM teachers').all() as Array<{ employeeCode?: string }>;
    let maxNum = 0;
    const existingLower = new Set<string>();
    for (const r of rows) {
      const code = String(r.employeeCode || '').trim();
      if (!code) continue;
      existingLower.add(code.toLowerCase());
      const m = code.match(/^TCH[-_ ]?(\d+)$/i) || code.match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    let nextNum = Math.max(1, maxNum + 1);
    while (true) {
      const candidate = `TCH-${String(nextNum).padStart(3, '0')}`;
      if (!existingLower.has(candidate.toLowerCase())) {
        return candidate;
      }
      nextNum += 1;
    }
  }

  saveTeacher(
    payload: {
      id?: number;
      employeeCode?: string;
      name: string;
      qualification?: string;
      phone?: string;
      email?: string;
      primarySubject?: string;
      maxPeriodsPerDay?: number;
      isActive?: number;
    },
    user: string
  ) {
    const rawCode = String(payload.employeeCode || '').trim();
    const employeeCode = payload.id ? rawCode : rawCode || this.getNextTeacherEmployeeCode();
    const name = String(payload.name || '').trim();
    if (!employeeCode || !name) {
      throw new Error(payload.id ? 'Employee Code and Full Name are required.' : 'Full Name is required.');
    }
    const qualification = String(payload.qualification || '').trim();
    const phone = String(payload.phone || '').trim();
    const email = String(payload.email || '').trim();
    const primarySubject = String(payload.primarySubject || '').trim();
    const maxPeriodsPerDay = Number.isFinite(Number(payload.maxPeriodsPerDay))
      ? Math.max(1, Math.min(10, Math.round(Number(payload.maxPeriodsPerDay))))
      : 5;
    const isActiveVal = payload.isActive === undefined ? 1 : payload.isActive ? 1 : 0;
    const excludeId = payload.id ? Number(payload.id) : 0;

    const dupCode = this.db
      .prepare('SELECT id FROM teachers WHERE LOWER(TRIM(employee_code)) = LOWER(?) AND id != ?')
      .get(employeeCode, excludeId) as { id: number } | undefined;
    if (dupCode) {
      throw new Error(`Employee code "${employeeCode}" already exists.`);
    }

    let savedId = excludeId;
    if (payload.id) {
      const res = this.db
        .prepare(
          'UPDATE teachers SET employee_code=?, name=?, qualification=?, phone=?, email=?, primary_subject=?, max_periods_per_day=?, is_active=? WHERE id=?'
        )
        .run(employeeCode, name, qualification, phone, email, primarySubject, maxPeriodsPerDay, isActiveVal, payload.id);
      if (res.changes === 0) {
        throw new Error('Teacher not found or already deleted.');
      }
      savedId = Number(payload.id);
    } else {
      const res = this.db
        .prepare(
          'INSERT INTO teachers (employee_code, name, qualification, phone, email, primary_subject, max_periods_per_day, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(employeeCode, name, qualification, phone, email, primarySubject, maxPeriodsPerDay, isActiveVal);
      savedId = Number(res.lastInsertRowid);
    }

    this.logAudit('Masters', 'SAVE_TEACHER', employeeCode, `Saved teacher ${name} (${isActiveVal ? 'Active' : 'Inactive'})`, user);
    return {
      id: savedId,
      employeeCode,
      name,
      qualification,
      phone,
      email,
      primarySubject,
      maxPeriodsPerDay,
      isActive: isActiveVal,
    };
  }

  deleteTeacher(teacherId: number, user: string) {
    const id = Number(teacherId);
    if (!id || id <= 0) {
      throw new Error('Invalid Teacher ID.');
    }
    const teacher = this.db
      .prepare('SELECT id, employee_code AS employeeCode, name FROM teachers WHERE id = ?')
      .get(id) as { id: number; employeeCode: string; name: string } | undefined;
    if (!teacher) {
      throw new Error('Teacher not found or already deleted.');
    }

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.prepare('UPDATE sections SET class_teacher_id = NULL WHERE class_teacher_id = ?').run(id);
      this.db.prepare('UPDATE class_subject_allocations SET teacher_id = NULL WHERE teacher_id = ?').run(id);
      this.db.prepare('UPDATE timetable_slots SET teacher_id = NULL WHERE teacher_id = ?').run(id);
      this.db.prepare('UPDATE remedial_plans SET assigned_teacher_id = NULL WHERE assigned_teacher_id = ?').run(id);
      this.db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
      this.logAudit('Masters', 'DELETE_TEACHER', teacher.employeeCode, `Deleted teacher ${teacher.name}`, user);
      this.db.exec('COMMIT;');
      return { deleted: true, id, name: teacher.name };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  saveRoom(payload: { id?: number; roomNumber: string; roomName: string; roomType: string; rows: number; cols: number; seatsPerDesk: number; isActive?: number }, user: string) {
    const capacity = payload.rows * payload.cols * payload.seatsPerDesk;
    if (payload.id) {
      this.db
        .prepare('UPDATE rooms SET room_number=?, room_name=?, room_type=?, rows=?, cols=?, seats_per_desk=?, capacity=?, is_active=? WHERE id=?')
        .run(payload.roomNumber, payload.roomName, payload.roomType, payload.rows, payload.cols, payload.seatsPerDesk, capacity, payload.isActive ?? 1, payload.id);
    } else {
      this.db
        .prepare('INSERT INTO rooms (room_number, room_name, room_type, rows, cols, seats_per_desk, capacity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)')
        .run(payload.roomNumber, payload.roomName, payload.roomType, payload.rows, payload.cols, payload.seatsPerDesk, capacity);
    }
    this.logAudit('Masters', 'SAVE_ROOM', payload.roomNumber, `Saved room ${payload.roomName}`, user);
  }

  saveMeta(payload: { id?: number; masterType: string; name: string; code: string; isActive?: number }, user: string) {
    if (payload.id) {
      this.db.prepare('UPDATE masters_meta SET name=?, code=?, is_active=? WHERE id=?').run(payload.name, payload.code, payload.isActive ?? 1, payload.id);
    } else {
      this.db.prepare('INSERT INTO masters_meta (master_type, name, code, is_active) VALUES (?, ?, ?, 1)').run(payload.masterType, payload.name, payload.code);
    }
    this.logAudit('Masters', 'SAVE_META', payload.masterType, `Saved ${payload.name}`, user);
  }

  // ---- STUDENTS & ROLL NUMBER RULES ----
  listStudents(filters: { sessionId: number; classId?: number; sectionId?: number; status?: string; search?: string }) {
    let sql = `
      SELECT s.id, s.student_code AS studentCode, s.admission_no AS admissionNo, s.roll_no AS rollNo,
             s.name, s.father_name AS fatherName, s.mother_name AS motherName, s.dob, s.gender,
             s.class_id AS classId, c.name AS className, s.section_id AS sectionId, sec.name AS sectionName,
             s.session_id AS sessionId, s.category, s.religion, s.student_mobile AS studentMobile,
             s.parent_mobile AS parentMobile, s.email, s.address, s.village, s.district, s.state,
             s.pin_code AS pinCode, s.admission_date AS admissionDate, s.previous_school AS previousSchool,
             s.house, s.photo_data AS photoData,
             s.blood_group AS bloodGroup, s.mother_mobile AS motherMobile, s.aadhaar_no AS aadhaarNo,
             s.last_class AS lastClass, s.previous_result AS previousResult, s.stream_group AS streamGroup,
             s.transport, s.scholarship, s.remarks,
             s.status, s.withdrawal_date AS withdrawalDate,
             s.withdrawal_reason AS withdrawalReason, s.tc_number AS tcNumber, s.tc_date AS tcDate
      FROM students s
      JOIN classes c ON c.id = s.class_id
      JOIN sections sec ON sec.id = s.section_id
      WHERE s.session_id = ?
    `;
    const params: any[] = [filters.sessionId];
    if (filters.classId) {
      sql += ' AND s.class_id = ?';
      params.push(filters.classId);
    }
    if (filters.sectionId) {
      sql += ' AND s.section_id = ?';
      params.push(filters.sectionId);
    }
    if (filters.status && filters.status !== 'ALL') {
      sql += ' AND s.status = ?';
      params.push(filters.status);
    }
    if (filters.search) {
      const q = `%${filters.search.trim()}%`;
      sql += ' AND (s.name LIKE ? OR s.student_code LIKE ? OR s.admission_no LIKE ? OR s.father_name LIKE ? OR s.parent_mobile LIKE ? OR CAST(s.roll_no AS TEXT) LIKE ?)';
      params.push(q, q, q, q, q, q);
    }
    sql += ' ORDER BY c.sort_order, sec.name, s.roll_no, s.name';
    return this.db.prepare(sql).all(...params) as unknown as Student[];
  }

  getNextStudentCode(sessionId: number): string {
    const sess = this.db.prepare('SELECT name FROM academic_sessions WHERE id = ?').get(sessionId) as { name: string } | undefined;
    const yearPrefix = (sess?.name || '2026').slice(0, 4);
    const row = this.db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM students').get() as { maxId: number };
    return `SGTB-${yearPrefix}-${String(Number(row.maxId) + 1).padStart(4, '0')}`;
  }

  getNextRollNumber(sessionId: number, classId: number, sectionId: number): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(roll_no), 0) AS maxRoll FROM students WHERE session_id=? AND class_id=? AND section_id=? AND status='Active'")
      .get(sessionId, classId, sectionId) as { maxRoll: number };
    return Number(row.maxRoll) + 1;
  }

  saveStudent(payload: Partial<Student> & { sessionId: number; classId: number; sectionId: number; name: string; fatherName: string; dob: string; parentMobile: string }, user: string): Student {
    if (!payload.name?.trim() || !payload.fatherName?.trim()) {
      throw new Error('Student Name and Father Name are required.');
    }

    if (payload.id) {
      // Check manual roll number duplicate if overridden
      if (payload.rollNo !== undefined && payload.rollNo > 0) {
        const dup = this.db
          .prepare("SELECT id, name FROM students WHERE session_id=? AND class_id=? AND section_id=? AND roll_no=? AND id != ? AND status='Active'")
          .get(payload.sessionId, payload.classId, payload.sectionId, payload.rollNo, payload.id) as { id: number; name: string } | undefined;
        if (dup) {
          throw new Error(`Roll No ${payload.rollNo} is already assigned to ${dup.name} in this class-section.`);
        }
      }
      this.db
        .prepare(
          `UPDATE students SET
            admission_no=?, roll_no=?, name=?, father_name=?, mother_name=?, dob=?, gender=?,
            class_id=?, section_id=?, category=?, religion=?, student_mobile=?, parent_mobile=?,
            email=?, address=?, village=?, district=?, state=?, pin_code=?, admission_date=?,
            previous_school=?, house=?, photo_data=?,
            blood_group=?, mother_mobile=?, aadhaar_no=?, last_class=?, previous_result=?,
            stream_group=?, transport=?, scholarship=?, remarks=?, status=?
           WHERE id=?`
        )
        .run(
          payload.admissionNo ?? '',
          payload.rollNo ?? 1,
          payload.name.trim(),
          payload.fatherName.trim(),
          payload.motherName ?? '',
          payload.dob ?? '',
          payload.gender ?? 'Male',
          payload.classId,
          payload.sectionId,
          payload.category ?? 'General',
          payload.religion ?? '',
          payload.studentMobile ?? '',
          payload.parentMobile ?? '',
          payload.email ?? '',
          payload.address ?? '',
          payload.village ?? 'Barapura',
          payload.district ?? 'Pilibhit',
          payload.state ?? 'Uttar Pradesh',
          payload.pinCode ?? '262121',
          payload.admissionDate ?? new Date().toISOString().slice(0, 10),
          payload.previousSchool ?? '',
          payload.house ?? '',
          payload.photoData ?? '',
          payload.bloodGroup ?? '',
          payload.motherMobile ?? '',
          payload.aadhaarNo ?? '',
          payload.lastClass ?? '',
          payload.previousResult ?? '',
          payload.streamGroup ?? '',
          payload.transport ?? 'No',
          payload.scholarship ?? '',
          payload.remarks ?? '',
          payload.status ?? 'Active',
          payload.id
        );
      if (Array.isArray(payload.excludedSubjectIds)) {
        this.saveStudentSubjectChoices(
          { sessionId: payload.sessionId, studentId: payload.id, excludedSubjectIds: payload.excludedSubjectIds },
          user
        );
      }
      this.logAudit('Students', 'UPDATE_STUDENT', String(payload.id), `Updated student ${payload.name}`, user);
      return this.getStudentById(payload.id)!;
    } else {
      const studentCode = this.getNextStudentCode(payload.sessionId);
      const rollNo = payload.rollNo && payload.rollNo > 0
        ? payload.rollNo
        : this.getNextRollNumber(payload.sessionId, payload.classId, payload.sectionId);

      const dup = this.db
        .prepare("SELECT id, name FROM students WHERE session_id=? AND class_id=? AND section_id=? AND roll_no=? AND status='Active'")
        .get(payload.sessionId, payload.classId, payload.sectionId, rollNo) as { id: number; name: string } | undefined;
      if (dup) {
        throw new Error(`Roll No ${rollNo} is already assigned to ${dup.name} in this class-section.`);
      }

      const res = this.db
        .prepare(
          `INSERT INTO students (
            student_code, admission_no, roll_no, name, father_name, mother_name, dob, gender,
            class_id, section_id, session_id, category, religion, student_mobile, parent_mobile,
            email, address, village, district, state, pin_code, admission_date, previous_school,
            house, photo_data, blood_group, mother_mobile, aadhaar_no, last_class,
            previous_result, stream_group, transport, scholarship, remarks, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
        )
        .run(
          studentCode,
          payload.admissionNo ?? '',
          rollNo,
          payload.name.trim(),
          payload.fatherName.trim(),
          payload.motherName ?? '',
          payload.dob ?? '',
          payload.gender ?? 'Male',
          payload.classId,
          payload.sectionId,
          payload.sessionId,
          payload.category ?? 'General',
          payload.religion ?? '',
          payload.studentMobile ?? '',
          payload.parentMobile ?? '',
          payload.email ?? '',
          payload.address ?? '',
          payload.village ?? 'Barapura',
          payload.district ?? 'Pilibhit',
          payload.state ?? 'Uttar Pradesh',
          payload.pinCode ?? '262121',
          payload.admissionDate ?? new Date().toISOString().slice(0, 10),
          payload.previousSchool ?? '',
          payload.house ?? '',
          payload.photoData ?? '',
          payload.bloodGroup ?? '',
          payload.motherMobile ?? '',
          payload.aadhaarNo ?? '',
          payload.lastClass ?? '',
          payload.previousResult ?? '',
          payload.streamGroup ?? '',
          payload.transport ?? 'No',
          payload.scholarship ?? '',
          payload.remarks ?? ''
        );
      const id = Number(res.lastInsertRowid);
      if (Array.isArray(payload.excludedSubjectIds)) {
        this.saveStudentSubjectChoices(
          { sessionId: payload.sessionId, studentId: id, excludedSubjectIds: payload.excludedSubjectIds },
          user
        );
      }
      this.db
        .prepare('INSERT INTO student_history (student_id, session_id, event_type, details, performed_by) VALUES (?, ?, ?, ?, ?)')
        .run(id, payload.sessionId, 'Admission', `Admitted to class-section with Student ID ${studentCode}`, user);
      this.logAudit('Students', 'CREATE_STUDENT', studentCode, `Admitted ${payload.name}`, user);
      return this.getStudentById(id)!;
    }
  }

  getStudentById(id: number): Student | undefined {
    return this.db
      .prepare(
        `SELECT s.id, s.student_code AS studentCode, s.admission_no AS admissionNo, s.roll_no AS rollNo,
                s.name, s.father_name AS fatherName, s.mother_name AS motherName, s.dob, s.gender,
                s.class_id AS classId, c.name AS className, s.section_id AS sectionId, sec.name AS sectionName,
                s.session_id AS sessionId, s.category, s.religion, s.student_mobile AS studentMobile,
                s.parent_mobile AS parentMobile, s.email, s.address, s.village, s.district, s.state,
                s.pin_code AS pinCode, s.admission_date AS admissionDate, s.previous_school AS previousSchool,
                s.house, s.photo_data AS photoData,
                s.blood_group AS bloodGroup, s.mother_mobile AS motherMobile, s.aadhaar_no AS aadhaarNo,
                s.last_class AS lastClass, s.previous_result AS previousResult, s.stream_group AS streamGroup,
                s.transport, s.scholarship, s.remarks,
                s.status, s.withdrawal_date AS withdrawalDate,
                s.withdrawal_reason AS withdrawalReason, s.tc_number AS tcNumber, s.tc_date AS tcDate
         FROM students s
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         WHERE s.id = ?`
      )
      .get(id) as Student | undefined;
  }

  recalculateAlphabeticalRollNumbers(sessionId: number, classId: number, sectionId: number, user: string): number {
    const activeStudents = this.db
      .prepare("SELECT id, name FROM students WHERE session_id=? AND class_id=? AND section_id=? AND status='Active' ORDER BY name COLLATE NOCASE ASC")
      .all(sessionId, classId, sectionId) as Array<{ id: number; name: string }>;

    const upd = this.db.prepare('UPDATE students SET roll_no = ? WHERE id = ?');
    this.db.exec('BEGIN TRANSACTION;');
    try {
      activeStudents.forEach((stu, idx) => {
        upd.run(idx + 1, stu.id);
      });
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.logAudit('Students', 'RECALCULATE_ROLL_NO', `${classId}-${sectionId}`, `Recalculated ${activeStudents.length} roll numbers alphabetically`, user);
    return activeStudents.length;
  }

  withdrawOrTransferStudent(payload: { studentId: number; action: 'Withdrawn' | 'Transferred' | 'Inactive'; reason: string; date: string; tcNumber?: string }, user: string) {
    const stu = this.getStudentById(payload.studentId);
    if (!stu) throw new Error('Student not found');
    const tcNo = payload.action === 'Transferred' ? (payload.tcNumber || `TC-${new Date().getFullYear()}-${stu.id}`) : '';
    this.db
      .prepare('UPDATE students SET status=?, withdrawal_date=?, withdrawal_reason=?, tc_number=?, tc_date=? WHERE id=?')
      .run(payload.action, payload.date, payload.reason, tcNo, payload.action === 'Transferred' ? payload.date : '', stu.id);
    this.db
      .prepare('INSERT INTO student_history (student_id, session_id, event_type, details, performed_by) VALUES (?, ?, ?, ?, ?)')
      .run(stu.id, stu.sessionId, payload.action, `${payload.action}: ${payload.reason}${tcNo ? ` (TC: ${tcNo})` : ''}`, user);
    this.logAudit('Students', payload.action.toUpperCase(), stu.studentCode, payload.reason, user);
  }

  deleteStudent(studentId: number, user: string): { mode: 'deleted' | 'archived'; message: string } {
    const stu = this.getStudentById(studentId);
    if (!stu) throw new Error('Student not found');
    const hasTxns = (this.db.prepare('SELECT COUNT(*) AS c FROM fee_transactions WHERE student_id=?').get(studentId) as { c: number }).c > 0;
    const hasMarks = (this.db.prepare('SELECT COUNT(*) AS c FROM marks_entries WHERE student_id=?').get(studentId) as { c: number }).c > 0;
    if (hasTxns || hasMarks) {
      this.withdrawOrTransferStudent(
        {
          studentId,
          action: 'Inactive',
          reason: 'Deactivated via Student Profile Delete',
          date: new Date().toISOString().slice(0, 10),
        },
        user
      );
      return {
        mode: 'archived',
        message: `${stu.name} has fee or exam records and was safely marked Inactive instead of permanent removal.`,
      };
    }
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.prepare('DELETE FROM attendance_records WHERE student_id=?').run(studentId);
      this.db.prepare('DELETE FROM remedial_plans WHERE student_id=?').run(studentId);
      this.db.prepare('DELETE FROM exam_eligibility_overrides WHERE student_id=?').run(studentId);
      this.db.prepare('DELETE FROM exam_seating_seats WHERE student_id=?').run(studentId);
      this.db.prepare('DELETE FROM co_scholastic_grades WHERE student_id=?').run(studentId);
      this.db.prepare('DELETE FROM students WHERE id=?').run(studentId);
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.logAudit('Students', 'DELETE_STUDENT', stu.studentCode, `Deleted student ${stu.name}`, user);
    return { mode: 'deleted', message: `Student ${stu.name} deleted permanently.` };
  }

  bulkDeleteStudents(studentIds: number[], user: string): { deleted: number; archived: number; total: number; message: string } {
    let deleted = 0;
    let archived = 0;
    const errors: string[] = [];

    for (const id of studentIds) {
      try {
        const res = this.deleteStudent(id, user);
        if (res.mode === 'deleted') deleted++;
        else archived++;
      } catch (err: any) {
        errors.push(`ID #${id}: ${err.message}`);
      }
    }

    const total = deleted + archived;
    const message = `Processed ${total} students: ${deleted} deleted permanently${
      archived > 0 ? `, ${archived} archived as inactive (due to fee/exam records)` : ''
    }.${errors.length > 0 ? ` Warnings: ${errors.slice(0, 3).join(', ')}` : ''}`;

    this.logAudit('Students', 'BULK_DELETE', `${total} students`, message, user);
    return { deleted, archived, total, message };
  }

  promoteStudents(payload: { studentIds: number[]; targetSessionId: number; targetClassId: number; targetSectionId: number }, user: string): number {
    const upd = this.db.prepare('UPDATE students SET session_id=?, class_id=?, section_id=? WHERE id=?');
    const hist = this.db.prepare('INSERT INTO student_history (student_id, session_id, event_type, details, performed_by) VALUES (?, ?, ?, ?, ?)');
    this.db.exec('BEGIN TRANSACTION;');
    try {
      for (const id of payload.studentIds) {
        upd.run(payload.targetSessionId, payload.targetClassId, payload.targetSectionId, id);
        hist.run(id, payload.targetSessionId, 'Promotion', `Promoted to Class ID ${payload.targetClassId}, Section ID ${payload.targetSectionId}`, user);
      }
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.logAudit('Students', 'PROMOTE_STUDENTS', String(payload.targetClassId), `Promoted ${payload.studentIds.length} students`, user);
    return payload.studentIds.length;
  }

  getStudentHistoryAndDocs(studentId: number, sessionId?: number) {
    const stu = this.getStudentById(studentId);
    const sid = sessionId || stu?.sessionId || 1;
    const history = this.db
      .prepare('SELECT id, event_type AS eventType, details, performed_by AS performedBy, created_at AS createdAt FROM student_history WHERE student_id=? ORDER BY id DESC')
      .all(studentId);
    const documents = this.db
      .prepare('SELECT id, doc_type AS docType, doc_name AS docName, file_path AS filePath, verified, uploaded_at AS uploadedAt FROM student_documents WHERE student_id=? ORDER BY id DESC')
      .all(studentId);
    const attRow = this.db
      .prepare(
        `SELECT COUNT(*) AS workingDays,
                SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presentDays,
                SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absentDays,
                SUM(CASE WHEN status = 'Leave' THEN 1 ELSE 0 END) AS leaveDays
         FROM attendance_records WHERE session_id = ? AND student_id = ?`
      )
      .get(sid, studentId) as { workingDays: number; presentDays: number; absentDays: number; leaveDays: number };
    const workingDays = Number(attRow?.workingDays || 0);
    const presentDays = Number(attRow?.presentDays || 0);
    const absentDays = Number(attRow?.absentDays || 0);
    const leaveDays = Number(attRow?.leaveDays || 0);
    const percentage = workingDays > 0 ? Number(((presentDays / workingDays) * 100).toFixed(1)) : 0;

    return {
      history,
      documents,
      attendance: {
        workingDays,
        presentDays,
        absentDays,
        leaveDays,
        percentage,
      },
    };
  }

  addStudentDocument(payload: { studentId: number; docType: string; docName: string; verified?: number }, user: string) {
    this.db
      .prepare('INSERT INTO student_documents (student_id, doc_type, doc_name, verified) VALUES (?, ?, ?, ?)')
      .run(payload.studentId, payload.docType, payload.docName, payload.verified ? 1 : 0);
    this.logAudit('Students', 'ADD_DOCUMENT', String(payload.studentId), `Added ${payload.docType}: ${payload.docName}`, user);
  }

  bulkImportStudents(
    rows: Array<Record<string, any>>,
    sessionId: number,
    defaultClassId: number,
    defaultSectionId: number,
    user: string
  ): { imported: number; errors: string[]; classBreakdown: Record<string, number> } {
    let imported = 0;
    const errors: string[] = [];
    const classBreakdown: Record<string, number> = {};
    const classes = this.db.prepare('SELECT id, name, code, is_active FROM classes').all() as Array<{
      id: number;
      name: string;
      code: string;
      is_active: number;
    }>;
    const sections = this.db.prepare('SELECT id, class_id, name, is_active FROM sections').all() as Array<{
      id: number;
      class_id: number;
      name: string;
      is_active: number;
    }>;

    const activeClasses = classes.filter((c) => c.is_active === 1);
    const findClassByCode = (code: string) =>
      activeClasses.find((c) => c.code.toUpperCase() === code.toUpperCase()) ||
      classes.find((c) => c.code.toUpperCase() === code.toUpperCase());
    const findClassByName = (re: RegExp) =>
      activeClasses.find((c) => re.test(c.name)) ||
      classes.find((c) => re.test(c.name));

    const getVal = (r: Record<string, any>, ...keys: string[]): string => {
      for (const k of keys) {
        if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') {
          return String(r[k]).trim();
        }
        const normK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const actualKey of Object.keys(r)) {
          if (actualKey.toLowerCase().replace(/[^a-z0-9]/g, '') === normK) {
            if (r[actualKey] !== undefined && r[actualKey] !== null && String(r[actualKey]).trim() !== '') {
              return String(r[actualKey]).trim();
            }
          }
        }
      }
      return '';
    };

    const resolveClass = (clsRaw: string, streamRaw: string): { id: number; name: string; code: string } | undefined => {
      if (!clsRaw) return undefined;
      const normRaw = clsRaw.trim().toLowerCase().replace(/[_.\/]+/g, ' ').replace(/\s+/g, ' ').trim();
      const clean = normRaw.replace(/^(class|std|standard|grade|cls)\s*/i, '').trim();
      const normStream = streamRaw.trim().toLowerCase().replace(/[_.\/]+/g, ' ').replace(/\s+/g, ' ').trim();

      // 1. Exact match on active class name or code
      const exactRaw = clsRaw.trim().toLowerCase();
      const exact = activeClasses.find(
        (c) => c.name.toLowerCase() === exactRaw || c.code.toLowerCase() === exactRaw
      );
      if (exact) return exact;

      const exactNorm = activeClasses.find(
        (c) =>
          c.name.toLowerCase().replace(/[\s\-_.]+/g, '') === clean.replace(/[\s\-_.]+/g, '') ||
          c.code.toLowerCase().replace(/[\s\-_.]+/g, '') === clean.replace(/[\s\-_.]+/g, '')
      );
      if (exactNorm) return exactNorm;

      // 2. Class 12 FIRST (so XII never collides with XI), then Class 11 with streams
      const combined = `${normRaw} ${normStream}`.trim();
      const isClass12 =
        /^(12|12th|xii)\b/i.test(clean) ||
        /^(12|12th|xii)(sci|science|bio|math|med|non|pcm|pcb|com|comm|commerce|hum|humanities|art)/i.test(clean) ||
        /\b(12|12th|xii)\b/i.test(normRaw);

      if (isClass12) {
        if (/\b(com|comm|commerce)\b/i.test(combined) || /^(12|12th|xii)(com|comm|commerce)/i.test(clean)) {
          return findClassByCode('XII-COM') || findClassByName(/\b(xii|12)\b.*commerce/i);
        }
        if (/\b(hum|humanities|art|arts)\b/i.test(combined) || /^(12|12th|xii)(hum|humanities|art)/i.test(clean)) {
          return findClassByCode('XII-HUM') || findClassByName(/\b(xii|12)\b.*humanities/i);
        }
        return findClassByCode('XII-SCI') || findClassByName(/\b(xii|12)\b.*sci/i);
      }

      const isClass11 =
        /^(11|11th|xi)\b/i.test(clean) ||
        /^(11|11th|xi)(sci|science|bio|math|med|non|pcm|pcb|com|comm|commerce|hum|humanities|art)/i.test(clean) ||
        /\b(11|11th|xi)\b/i.test(normRaw);

      if (isClass11) {
        if (/\b(com|comm|commerce)\b/i.test(combined) || /^(11|11th|xi)(com|comm|commerce)/i.test(clean)) {
          return findClassByCode('XI-COM') || findClassByName(/\b(xi|11)\b.*commerce/i);
        }
        if (/\b(hum|humanities|art|arts)\b/i.test(combined) || /^(11|11th|xi)(hum|humanities|art)/i.test(clean)) {
          return findClassByCode('XI-HUM') || findClassByName(/\b(xi|11)\b.*humanities/i);
        }
        return findClassByCode('XI-SCI') || findClassByName(/\b(xi|11)\b.*sci/i);
      }

      // 3. Number / Roman Numeral mappings (Classes 1 to 10 + Pre-primary)
      const numMap: Record<string, string> = {
        nur: 'NUR', nursery: 'NUR',
        lkg: 'LKG', ukg: 'UKG',
        '1': 'I', '1st': 'I', i: 'I',
        '2': 'II', '2nd': 'II', ii: 'II',
        '3': 'III', '3rd': 'III', iii: 'III',
        '4': 'IV', '4th': 'IV', iv: 'IV',
        '5': 'V', '5th': 'V', v: 'V',
        '6': 'VI', '6th': 'VI', vi: 'VI',
        '7': 'VII', '7th': 'VII', vii: 'VII',
        '8': 'VIII', '8th': 'VIII', viii: 'VIII',
        '9': 'IX', '9th': 'IX', ix: 'IX',
        '10': 'X', '10th': 'X', x: 'X',
      };

      const token = clean.split(/[\s-]+/)[0];
      const mappedCode = numMap[clean] || numMap[token];
      if (mappedCode) {
        const found = findClassByCode(mappedCode);
        if (found) return found;
      }

      // 4. Substring / fuzzy match (preferring active classes)
      return (
        activeClasses.find((c) => c.name.toLowerCase().includes(clean) || clean.includes(c.name.toLowerCase())) ||
        classes.find((c) => c.name.toLowerCase().includes(clean) || clean.includes(c.name.toLowerCase()))
      );
    };

    const normalizeDob = (dobRaw: string): string => {
      if (!dobRaw) return '2012-01-01';
      // DD/MM/YYYY or DD-MM-YYYY
      const dmy = dobRaw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmy) {
        return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
      }
      // Excel serial date number
      if (/^\d{5}$/.test(dobRaw)) {
        const excelEpoch = new Date(1899, 11, 30);
        const days = parseInt(dobRaw, 10);
        const d = new Date(excelEpoch.getTime() + days * 86400000);
        return d.toISOString().slice(0, 10);
      }
      return dobRaw;
    };

    rows.forEach((row, idx) => {
      try {
        const name = getVal(row, 'name', 'studentName', 'Student Name', 'student_name', 'Student', 'Candidate Name');
        const father = getVal(row, 'fatherName', 'Father Name', 'father_name', "Father's Name", 'Fathers Name', 'Father');
        if (!name || !father) {
          errors.push(`Row ${idx + 1}: Missing Student Name or Father Name`);
          return;
        }

        let clsStr = getVal(row, 'class', 'className', 'Class', 'Class Name', 'class_name', 'Standard', 'Std', 'Grade', '_sheetName');
        let secStr = getVal(row, 'section', 'sectionName', 'Section', 'Section Name', 'section_name', 'Sec');
        const streamStr = getVal(row, 'stream', 'Stream', 'Branch', 'Group', 'Stream Group', 'stream_group');

        // Check if class string contains section like "10-A", "VI B", "XI_SCI_A", or "XI Science (A)"
        if (!secStr && clsStr) {
          const parenSec = clsStr.match(/\(([A-E])\)\s*$/i);
          if (parenSec) {
            secStr = parenSec[1];
            clsStr = clsStr.slice(0, parenSec.index).trim();
          } else {
            const splitParts = clsStr.split(/[\s\-_]+/).filter(Boolean);
            if (splitParts.length >= 2 && /^[A-E]$/i.test(splitParts[splitParts.length - 1])) {
              secStr = splitParts[splitParts.length - 1];
              clsStr = splitParts.slice(0, -1).join(' ');
            }
          }
        }

        const matchedClass = resolveClass(clsStr, streamStr);
        const targetClassId = matchedClass?.id || defaultClassId;
        const targetClassObj = matchedClass || classes.find((c) => c.id === targetClassId);
        const targetClassName = targetClassObj?.name || 'Unknown Class';

        // Find valid section strictly belonging to targetClassId (preferring active sections)
        const allClassSecs = sections.filter((s) => s.class_id === targetClassId);
        const activeClassSecs = allClassSecs.filter((s) => s.is_active === 1);
        const classSecs = activeClassSecs.length > 0 ? activeClassSecs : allClassSecs;
        let targetSectionId = classSecs[0]?.id || defaultSectionId;
        if (secStr) {
          const cleanSec = secStr.toLowerCase().replace(/^sec(tion)?\s*/i, '').trim();
          const matchedSec = classSecs.find(
            (s) => s.name.toLowerCase() === cleanSec ||
                   s.name.toLowerCase().replace(/^sec(tion)?\s*/i, '').trim() === cleanSec
          );
          if (matchedSec) targetSectionId = matchedSec.id;
        }

        // Roll number handling
        const rollRaw = getVal(row, 'rollNo', 'roll_no', 'Roll No', 'Roll_No', 'Roll', 'Roll Number', 'RollNo');
        let rollNo: number | undefined = rollRaw ? parseInt(rollRaw, 10) : undefined;
        if (rollNo && rollNo > 0) {
          const dup = this.db
            .prepare("SELECT id FROM students WHERE session_id=? AND class_id=? AND section_id=? AND roll_no=? AND status='Active'")
            .get(sessionId, targetClassId, targetSectionId, rollNo);
          if (dup) {
            rollNo = this.getNextRollNumber(sessionId, targetClassId, targetSectionId);
          }
        }

        this.saveStudent(
          {
            sessionId,
            classId: targetClassId,
            sectionId: targetSectionId,
            rollNo,
            name,
            fatherName: father,
            motherName: getVal(row, 'motherName', 'Mother Name', 'mother_name', "Mother's Name", 'Mothers Name', 'Mother'),
            dob: normalizeDob(getVal(row, 'dob', 'DOB', 'Date of Birth', 'Birth Date')),
            gender: (getVal(row, 'gender', 'Gender', 'Sex') || 'Male') as any,
            category: getVal(row, 'category', 'Category', 'Caste') || 'General',
            parentMobile: getVal(row, 'parentMobile', 'Parent Mobile', 'parent_mobile', 'Mobile', 'Phone', 'Contact') || '9837000000',
            village: getVal(row, 'village', 'Village', 'Address', 'City') || 'Barapura',
            admissionNo: getVal(row, 'admissionNo', 'Admission No', 'admission_no', 'Adm No', 'Adm_No', 'SR No'),
            streamGroup: streamStr || '',
          },
          user
        );

        imported++;
        classBreakdown[targetClassName] = (classBreakdown[targetClassName] || 0) + 1;
      } catch (err: any) {
        errors.push(`Row ${idx + 1}: ${err.message}`);
      }
    });

    return { imported, errors, classBreakdown };
  }

  // ---- DASHBOARD & ANALYTICS ----
  getDashboardData(filters: { sessionId: number; classId?: number; sectionId?: number; examId?: number; month?: string; fromDate?: string; toDate?: string }) {
    const sid = filters.sessionId;
    const whereStu = ['s.session_id = ?', "s.status = 'Active'"];
    const stuParams: any[] = [sid];
    if (filters.classId) {
      whereStu.push('s.class_id = ?');
      stuParams.push(filters.classId);
    }
    if (filters.sectionId) {
      whereStu.push('s.section_id = ?');
      stuParams.push(filters.sectionId);
    }

    const totalStudentsRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM students s WHERE ${whereStu.join(' AND ')}`)
      .get(...stuParams) as { cnt: number };

    const classCounts = this.db
      .prepare(
        `SELECT c.id AS classId, c.name AS className, c.code, COUNT(s.id) AS studentCount
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id AND s.session_id = ? AND s.status = 'Active'
         WHERE c.is_active = 1
         GROUP BY c.id
         HAVING studentCount > 0 OR c.sort_order >= 9
         ORDER BY c.sort_order`
      )
      .all(sid) as Array<{ classId: number; className: string; code: string; studentCount: number }>;

    const sectionCounts = this.db
      .prepare(
        `SELECT sec.id AS sectionId, c.name AS className, sec.name AS sectionName, COUNT(s.id) AS studentCount
         FROM sections sec
         JOIN classes c ON c.id = sec.class_id
         LEFT JOIN students s ON s.section_id = sec.id AND s.session_id = ? AND s.status = 'Active'
         WHERE sec.is_active = 1 AND c.is_active = 1
         GROUP BY sec.id
         HAVING studentCount > 0
         ORDER BY c.sort_order, sec.name`
      )
      .all(sid);

    // Attendance today or latest date
    const latestAttDateRow = this.db
      .prepare('SELECT MAX(attendance_date) AS latestDate FROM attendance_records WHERE session_id = ?')
      .get(sid) as { latestDate: string | null };
    const attDate = latestAttDateRow?.latestDate || new Date().toISOString().slice(0, 10);

    const todayAtt = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
           SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absentCount,
           SUM(CASE WHEN status = 'Leave' THEN 1 ELSE 0 END) AS leaveCount,
           COUNT(*) AS totalMarked
         FROM attendance_records
         WHERE session_id = ? AND attendance_date = ?`
      )
      .get(sid, attDate) as { presentCount: number; absentCount: number; leaveCount: number; totalMarked: number };

    const attendanceTrend = this.db
      .prepare(
        `SELECT attendance_date AS date,
                SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent,
                COUNT(*) AS total
         FROM attendance_records
         WHERE session_id = ?
         GROUP BY attendance_date
         ORDER BY attendance_date ASC
         LIMIT 14`
      )
      .all(sid);

    // Fees & Accounting
    const todayStr = new Date().toISOString().slice(0, 10);
    const feeToday = this.db
      .prepare(
        `SELECT COALESCE(SUM(net_paid), 0) AS total
         FROM fee_transactions
         WHERE session_id = ? AND status = 'Posted' AND payment_date = (
           SELECT COALESCE(MAX(payment_date), ?) FROM fee_transactions WHERE session_id = ? AND status = 'Posted'
         )`
      )
      .get(sid, todayStr, sid) as { total: number };

    const monthPrefix = filters.month || '2026-12';
    const feeMonth = this.db
      .prepare(
        `SELECT COALESCE(SUM(net_paid), 0) AS total
         FROM fee_transactions
         WHERE session_id = ? AND status = 'Posted' AND payment_date LIKE ?`
      )
      .get(sid, `${monthPrefix}%`) as { total: number };

    // Total Expected Annual Fee vs Paid for Dues
    const expectedFeesRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(fs_tot.annual_fee), 0) AS expectedTotal
         FROM students s
         JOIN (
           SELECT fs.class_id,
                  SUM(CASE WHEN fh.frequency = 'Monthly' THEN fs.amount * 9 ELSE fs.amount END) AS annual_fee
           FROM fee_structure fs
           JOIN fee_heads fh ON fh.id = fs.fee_head_id
           WHERE fs.session_id = ? AND fs.is_active = 1
           GROUP BY fs.class_id
         ) fs_tot ON fs_tot.class_id = s.class_id
         WHERE s.session_id = ? AND s.status = 'Active'`
      )
      .get(sid, sid) as { expectedTotal: number };

    const totalFeeCollectedRow = this.db
      .prepare("SELECT COALESCE(SUM(net_paid), 0) AS total FROM fee_transactions WHERE session_id = ? AND status = 'Posted'")
      .get(sid) as { total: number };

    const totalFeeDues = Math.max(0, Number(expectedFeesRow.expectedTotal) - Number(totalFeeCollectedRow.total));

    const feeTrend = this.db
      .prepare(
        `SELECT substr(payment_date, 1, 7) AS month, SUM(net_paid) AS collected
         FROM fee_transactions
         WHERE session_id = ? AND status = 'Posted'
         GROUP BY substr(payment_date, 1, 7)
         ORDER BY month ASC`
      )
      .all(sid);

    // Income, Expenses, Net Cash Balance from Accounting Ledger
    const acctSummary = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN a.account_type = 'Income' THEN jl.credit - jl.debit ELSE 0 END), 0) AS totalIncome,
           COALESCE(SUM(CASE WHEN a.account_type = 'Expense' THEN jl.debit - jl.credit ELSE 0 END), 0) AS totalExpenses
         FROM journal_lines jl
         JOIN accounting_accounts a ON a.id = jl.account_id`
      )
      .get() as { totalIncome: number; totalExpenses: number };

    const cashOpeningRow = this.db
      .prepare('SELECT COALESCE(SUM(opening_balance), 0) AS openBal FROM accounting_accounts WHERE is_cash_or_bank = 1')
      .get() as { openBal: number };

    const cashFlowRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(jl.debit - jl.credit), 0) AS netFlow
         FROM journal_lines jl
         JOIN accounting_accounts a ON a.id = jl.account_id
         WHERE a.is_cash_or_bank = 1`
      )
      .get() as { netFlow: number };

    const netCashBalance = Number(cashOpeningRow.openBal) + Number(cashFlowRow.netFlow);

    // Exam Performance Overview computed from LIVE marks scheme (exam_subject_config -> exam_types -> class_subject_allocations)
    const activeExamId =
      filters.examId ||
      ((this.db.prepare("SELECT id FROM exam_types WHERE session_id = ? AND is_active = 1 AND code = 'HY'").get(sid) as any)?.id ??
        (this.db.prepare('SELECT id FROM exam_types WHERE session_id = ? AND is_active = 1 ORDER BY sort_order LIMIT 1').get(sid) as any)?.id ??
        0);

    const liveScheme = new ExamSchemeLookup(this.db, sid, filters.classId || undefined);
    const examListDash = (
      this.db
        .prepare(
          `SELECT id, name, code, sort_order AS sortOrder, COALESCE(applicable_classes, 'ALL') AS applicableClasses
           FROM exam_types WHERE session_id = ? AND is_active = 1 ORDER BY sort_order`
        )
        .all(sid) as Array<{ id: number; name: string; code: string; sortOrder: number; applicableClasses: string }>
    ).map((e) => ({ ...e, applicableClasses: resolveExamApplicableScope(e) }));
    const activeExamIdSet = new Set(examListDash.map((e) => e.id));
    const examObjMap = new Map(examListDash.map((e) => [e.id, e]));

    const allActiveClassesDash = this.db
      .prepare('SELECT id, name, code FROM classes WHERE is_active = 1')
      .all() as Array<{ id: number; name: string; code: string }>;
    const classObjMap = new Map(allActiveClassesDash.map((c) => [c.id, c]));
    const selectedClassDash = filters.classId ? classObjMap.get(filters.classId) : undefined;

    const allDashMarks = this.db
      .prepare(
        `SELECT m.exam_id AS examId, m.class_id AS classId, m.subject_id AS subjectId,
                m.student_id AS studentId, m.marks_obtained AS marksObtained, m.result_code AS resultCode,
                s.student_code AS studentCode, s.roll_no AS rollNo, s.name AS studentName,
                s.father_name AS fatherName, c.name AS className, sec.name AS sectionName,
                c.sort_order AS classSort, sub.name AS subjectName
         FROM marks_entries m
         JOIN students s ON s.id = m.student_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         JOIN subjects sub ON sub.id = m.subject_id
         WHERE m.session_id = ? AND s.status = 'Active'
           ${filters.classId ? 'AND s.class_id = ?' : ''}
           ${filters.sectionId ? 'AND s.section_id = ?' : ''}`
      )
      .all(...[sid, ...(filters.classId ? [filters.classId] : []), ...(filters.sectionId ? [filters.sectionId] : [])]) as Array<{
      examId: number;
      classId: number;
      subjectId: number;
      studentId: number;
      marksObtained: number | null;
      resultCode: string;
      studentCode: string;
      rollNo: number;
      studentName: string;
      fatherName: string;
      className: string;
      sectionName: string;
      classSort: number;
      subjectName: string;
    }>;

    const stuPerfMap = new Map<number, {
      studentId: number; studentCode: string; rollNo: number; studentName: string;
      fatherName: string; className: string; sectionName: string;
      totalObtained: number; totalMax: number; totalPassMarks: number; failedSubjects: number;
    }>();
    const subFailMap = new Map<number, { subjectId: number; subjectName: string; appeared: number; failedCount: number; pctSum: number; pctCount: number }>();
    const classPerfMap = new Map<number, { className: string; classSort: number; pctSum: number; pctCount: number; studentIds: Set<number> }>();
    const examAvgDashMap = new Map<number, { pctSum: number; pctCount: number; studentIds: Set<number> }>();
    const examStudentPassMap = new Map<number, Map<number, { obtained: number; max: number; passMarks: number; failedSubs: number }>>();

    for (const m of allDashMarks) {
      if (!activeExamIdSet.has(m.examId)) continue;
      if (!isExamApplicableToClass(examObjMap.get(m.examId), classObjMap.get(m.classId))) continue;
      if (!liveScheme.isOpted(m.studentId, m.subjectId)) continue;
      const bound = liveScheme.resolve(m.examId, m.classId, m.subjectId);
      if (!bound.isApplicable || bound.maxMarks <= 0) continue;

      const isNumeric = m.resultCode === 'NUMERIC' && m.marksObtained !== null && m.marksObtained !== undefined;
      const pct = isNumeric ? (Number(m.marksObtained) * 100.0) / bound.maxMarks : null;
      const isFail = (pct !== null && pct + 0.0001 < bound.passingPct) || m.resultCode === 'AB';

      // Examwise trend across all active exams
      if (!examAvgDashMap.has(m.examId)) examAvgDashMap.set(m.examId, { pctSum: 0, pctCount: 0, studentIds: new Set() });
      const ea = examAvgDashMap.get(m.examId)!;
      ea.studentIds.add(m.studentId);
      if (pct !== null) {
        ea.pctSum += pct;
        ea.pctCount += 1;
      }

      if (m.resultCode === 'NUMERIC' || m.resultCode === 'AB') {
        if (!examStudentPassMap.has(m.examId)) examStudentPassMap.set(m.examId, new Map());
        const stMap = examStudentPassMap.get(m.examId)!;
        if (!stMap.has(m.studentId)) {
          stMap.set(m.studentId, { obtained: 0, max: 0, passMarks: 0, failedSubs: 0 });
        }
        const spEx = stMap.get(m.studentId)!;
        if (isNumeric) spEx.obtained += Number(m.marksObtained);
        spEx.max += bound.maxMarks;
        spEx.passMarks += bound.passingMarks;
        if (isFail) spEx.failedSubs += 1;
      }

      if (m.examId !== activeExamId) continue;

      if (m.resultCode === 'NUMERIC' || m.resultCode === 'AB') {
        if (!stuPerfMap.has(m.studentId)) {
          stuPerfMap.set(m.studentId, {
            studentId: m.studentId,
            studentCode: m.studentCode,
            rollNo: m.rollNo,
            studentName: m.studentName,
            fatherName: m.fatherName,
            className: m.className,
            sectionName: m.sectionName,
            totalObtained: 0,
            totalMax: 0,
            totalPassMarks: 0,
            failedSubjects: 0,
          });
        }
        const sp = stuPerfMap.get(m.studentId)!;
        if (isNumeric) sp.totalObtained += Number(m.marksObtained);
        sp.totalMax += bound.maxMarks;
        sp.totalPassMarks += bound.passingMarks;
        if (isFail) sp.failedSubjects += 1;
      }

      if (!subFailMap.has(m.subjectId)) {
        subFailMap.set(m.subjectId, { subjectId: m.subjectId, subjectName: m.subjectName, appeared: 0, failedCount: 0, pctSum: 0, pctCount: 0 });
      }
      const sf = subFailMap.get(m.subjectId)!;
      sf.appeared += 1;
      if (isFail) sf.failedCount += 1;
      if (pct !== null) {
        sf.pctSum += pct;
        sf.pctCount += 1;
      }

      if (!classPerfMap.has(m.classId)) {
        classPerfMap.set(m.classId, { className: m.className, classSort: m.classSort, pctSum: 0, pctCount: 0, studentIds: new Set() });
      }
      const cp = classPerfMap.get(m.classId)!;
      cp.studentIds.add(m.studentId);
      if (pct !== null) {
        cp.pctSum += pct;
        cp.pctCount += 1;
      }
    }

    const gradedList = Array.from(stuPerfMap.values())
      .filter((st) => st.totalMax > 0)
      .map((st) => {
        const pct = Number(((st.totalObtained / st.totalMax) * 100).toFixed(1));
        const passThreshold = st.totalMax > 0 ? (st.totalPassMarks / st.totalMax) * 100 : 33;
        const grade = this.resolveGrade(pct);
        return { ...st, percentage: pct, grade, passed: st.failedSubjects === 0 && pct + 0.0001 >= passThreshold };
      });

    const top10Students = [...gradedList].sort((a, b) => b.percentage - a.percentage).slice(0, 10);
    const weakStudents = gradedList.filter((s) => !s.passed || s.percentage < 40).sort((a, b) => a.percentage - b.percentage);

    const subjectFailureAnalysis = Array.from(subFailMap.values())
      .map((s) => ({
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        appeared: s.appeared,
        failedCount: s.failedCount,
        avgPct: s.pctCount > 0 ? Number((s.pctSum / s.pctCount).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.failedCount - a.failedCount || a.avgPct - b.avgPct);

    const gradeDistributionMap = new Map<string, number>();
    for (const st of gradedList) {
      gradeDistributionMap.set(st.grade, (gradeDistributionMap.get(st.grade) || 0) + 1);
    }
    const gradeDistribution = Array.from(gradeDistributionMap.entries()).map(([grade, count]) => ({ grade, count }));

    const classWisePerformance = Array.from(classPerfMap.values())
      .sort((a, b) => a.classSort - b.classSort)
      .map((c) => ({
        className: c.className,
        avgPct: c.pctCount > 0 ? Number((c.pctSum / c.pctCount).toFixed(1)) : 0,
        studentsAssessed: c.studentIds.size,
      }));

    // School Result Analysis Categories (gap-free on 1-decimal %): 0.0–32.9%, 33.0–60.0%, 60.1–74.9%, 75.0–100.0%
    const classActiveCounts = new Map<string, number>(
      (
        this.db
          .prepare(
            `SELECT c.name AS className, COUNT(s.id) AS activeCount
             FROM students s
             JOIN classes c ON c.id = s.class_id
             WHERE s.session_id = ? AND s.status = 'Active'
               ${filters.classId ? 'AND s.class_id = ?' : ''}
               ${filters.sectionId ? 'AND s.section_id = ?' : ''}
             GROUP BY c.id`
          )
          .all(...[sid, ...(filters.classId ? [filters.classId] : []), ...(filters.sectionId ? [filters.sectionId] : [])]) as Array<{
          className: string;
          activeCount: number;
        }>
      ).map((r) => [r.className, Number(r.activeCount || 0)])
    );

    const resultCategories = { below33: 0, range33to60: 0, range60to75: 0, above75: 0, total: 0, totalStudents: 0, pending: 0 };
    const classCatMap = new Map<string, { className: string; below33: number; range33to60: number; range60to75: number; above75: number; total: number; pctSum: number }>();
    for (const st of gradedList) {
      const pct = Number(Number(st.percentage || 0).toFixed(1));
      const bucket: 'below33' | 'range33to60' | 'range60to75' | 'above75' =
        pct < 33 ? 'below33' : pct <= 60 ? 'range33to60' : pct < 75 ? 'range60to75' : 'above75';
      resultCategories[bucket] += 1;
      resultCategories.total += 1;
      if (!classCatMap.has(st.className)) {
        classCatMap.set(st.className, {
          className: st.className,
          below33: 0,
          range33to60: 0,
          range60to75: 0,
          above75: 0,
          total: 0,
          pctSum: 0,
        });
      }
      const entry = classCatMap.get(st.className)!;
      entry[bucket] += 1;
      entry.total += 1;
      entry.pctSum += pct;
    }
    const classSortMap = new Map<string, number>(
      (this.db.prepare('SELECT name, sort_order AS sortOrder FROM classes').all() as Array<{ name: string; sortOrder: number }>).map((c) => [c.name, c.sortOrder])
    );
    const resultCategoriesByClass = Array.from(classCatMap.values())
      .map((entry) => {
        const classTotalStudents = classActiveCounts.get(entry.className) ?? entry.total;
        const categorySum = entry.below33 + entry.range33to60 + entry.range60to75 + entry.above75;
        const pending = Math.max(0, classTotalStudents - categorySum);
        resultCategories.totalStudents += classTotalStudents;
        resultCategories.pending += pending;
        return {
          className: entry.className,
          below33: entry.below33,
          range33to60: entry.range33to60,
          range60to75: entry.range60to75,
          above75: entry.above75,
          total: categorySum,
          totalStudents: classTotalStudents,
          pending,
          averagePct: entry.total > 0 ? Number((entry.pctSum / entry.total).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => (classSortMap.get(a.className) ?? 999) - (classSortMap.get(b.className) ?? 999));

    // Examwise Average %, Pass %, & Delta Difference
    const computePassPctForExams = (examIds: number[]): { passPct: number | null; assessedStudents: number } => {
      let assessed = 0;
      let passed = 0;
      const seenStu = new Set<string>();
      for (const eid of examIds) {
        const stMap = examStudentPassMap.get(eid);
        if (!stMap) continue;
        for (const [stuId, st] of stMap.entries()) {
          if (st.max <= 0) continue;
          const uniq = `${eid}:${stuId}`;
          if (seenStu.has(uniq)) continue;
          seenStu.add(uniq);
          assessed++;
          const stPct = (st.obtained / st.max) * 100;
          const passThresh = (st.passMarks / st.max) * 100;
          if (st.failedSubs === 0 && stPct + 0.0001 >= passThresh) passed++;
        }
      }
      return {
        passPct: assessed > 0 ? Number(((passed / assessed) * 100).toFixed(1)) : null,
        assessedStudents: assessed,
      };
    };

    const filteredExamListDash = selectedClassDash
      ? filterExamsForClass(examListDash, selectedClassDash)
      : examListDash;

    let prevAllAvg: number | null = null;
    let prevNonBoardAvg: number | null = null;
    let prevBoardAvg: number | null = null;

    const examAverageTrend = filteredExamListDash.map((ex) => {
      const rec = examAvgDashMap.get(ex.id);
      const avg = rec && rec.pctCount > 0 ? Number((rec.pctSum / rec.pctCount).toFixed(1)) : null;
      const { passPct } = computePassPctForExams([ex.id]);

      let comparePrev: number | null = prevAllAvg;
      if (!selectedClassDash) {
        if (ex.applicableClasses === 'NON_BOARD') comparePrev = prevNonBoardAvg ?? prevAllAvg;
        else if (ex.applicableClasses === 'BOARD_10_12') comparePrev = prevBoardAvg ?? prevAllAvg;
      }

      const diffFromPrev = avg !== null && comparePrev !== null ? Number((avg - comparePrev).toFixed(1)) : null;
      if (avg !== null) {
        if (ex.applicableClasses === 'ALL') {
          prevAllAvg = avg;
          prevNonBoardAvg = avg;
          prevBoardAvg = avg;
        } else if (ex.applicableClasses === 'NON_BOARD') {
          prevNonBoardAvg = avg;
        } else if (ex.applicableClasses === 'BOARD_10_12') {
          prevBoardAvg = avg;
        }
      }
      return {
        examId: ex.id,
        examName: ex.name,
        examCode: ex.code,
        applicableClasses: ex.applicableClasses,
        averagePct: avg,
        passPct,
        studentsCount: Number(rec?.studentIds.size || 0),
        diffFromPrev,
      };
    });

    // Whole-School Chronological Performance Trend (combines Term-3 UT2+PB1 & Final ANN+PB2 when All Classes selected)
    let rawStageTrend: Array<{
      stageKey: string;
      examName: string;
      examCode: string;
      averagePct: number | null;
      passPct: number | null;
      studentsCount: number;
    }> = [];

    if (selectedClassDash) {
      rawStageTrend = examAverageTrend.map((e) => ({
        stageKey: `EXAM_${e.examId}`,
        examName: e.examName,
        examCode: e.examCode,
        averagePct: e.averagePct,
        passPct: e.passPct,
        studentsCount: e.studentsCount,
      }));
    } else {
      const buildStage = (stageKey: string, codes: string[], fallbackLabel: string, fallbackCode: string) => {
        const matchedExams = examListDash.filter((e) => codes.includes(String(e.code || '').toUpperCase()));
        if (matchedExams.length === 0) return null;
        let pctSum = 0;
        let pctCount = 0;
        const studentIds = new Set<number>();
        const activeNamesWithData: string[] = [];
        for (const ex of matchedExams) {
          const rec = examAvgDashMap.get(ex.id);
          if (rec && rec.pctCount > 0) {
            pctSum += rec.pctSum;
            pctCount += rec.pctCount;
            rec.studentIds.forEach((id) => studentIds.add(id));
            activeNamesWithData.push(ex.name);
          }
        }
        const { passPct } = computePassPctForExams(matchedExams.map((e) => e.id));
        const examName =
          activeNamesWithData.length === 1
            ? activeNamesWithData[0]
            : activeNamesWithData.length > 1
            ? activeNamesWithData.join(' / ')
            : matchedExams.length === 1
            ? matchedExams[0].name
            : fallbackLabel;
        return {
          stageKey,
          examName,
          examCode: matchedExams.length === 1 ? matchedExams[0].code : fallbackCode,
          averagePct: pctCount > 0 ? Number((pctSum / pctCount).toFixed(1)) : null,
          passPct,
          studentsCount: studentIds.size,
        };
      };

      const stage1 = buildStage('STAGE_1', ['UT1'], 'UT-I', 'UT-I');
      const stage2 = buildStage('STAGE_2', ['HY'], 'Half Yearly', 'HY');
      const stage3 = buildStage('STAGE_3', ['UT2', 'PB1', 'PREBOARD1'], 'UT-II / Preboard I', 'Term 3');
      const stage4 = buildStage('STAGE_4', ['ANN', 'ANNUAL', 'PB2', 'PREBOARD2'], 'Annual / Preboard II', 'Final');
      for (const st of [stage1, stage2, stage3, stage4]) {
        if (st) rawStageTrend.push(st);
      }

      const knownCodes = new Set(['UT1', 'HY', 'UT2', 'ANN', 'ANNUAL', 'PB1', 'PB2', 'PREBOARD1', 'PREBOARD2']);
      for (const ex of examListDash) {
        if (knownCodes.has(String(ex.code || '').toUpperCase())) continue;
        const rec = examAvgDashMap.get(ex.id);
        if (!rec || rec.pctCount === 0) continue;
        const { passPct } = computePassPctForExams([ex.id]);
        rawStageTrend.push({
          stageKey: `EXAM_${ex.id}`,
          examName: ex.name,
          examCode: ex.code,
          averagePct: Number((rec.pctSum / rec.pctCount).toFixed(1)),
          passPct,
          studentsCount: rec.studentIds.size,
        });
      }
    }

    let prevStageAvg: number | null = null;
    let prevStagePass: number | null = null;
    const schoolPerformanceTrend = rawStageTrend.map((st) => {
      const diffFromPrev =
        st.averagePct !== null && prevStageAvg !== null
          ? Number((st.averagePct - prevStageAvg).toFixed(1))
          : null;
      const passDiffFromPrev =
        st.passPct !== null && prevStagePass !== null
          ? Number((st.passPct - prevStagePass).toFixed(1))
          : null;
      if (st.averagePct !== null) prevStageAvg = st.averagePct;
      if (st.passPct !== null) prevStagePass = st.passPct;
      return {
        ...st,
        diffFromPrev,
        passDiffFromPrev,
      };
    });

    const conductedStages = schoolPerformanceTrend.filter((s) => s.averagePct !== null);
    const latestStage = conductedStages.length >= 1 ? conductedStages[conductedStages.length - 1] : null;
    const prevStage = conductedStages.length >= 2 ? conductedStages[conductedStages.length - 2] : null;
    const firstStage = conductedStages.length >= 1 ? conductedStages[0] : null;

    const deltaAvgPct =
      latestStage && prevStage && latestStage.averagePct !== null && prevStage.averagePct !== null
        ? Number((latestStage.averagePct - prevStage.averagePct).toFixed(1))
        : null;
    const deltaPassPct =
      latestStage && prevStage && latestStage.passPct !== null && prevStage.passPct !== null
        ? Number((latestStage.passPct - prevStage.passPct).toFixed(1))
        : null;
    const overallDeltaFromFirst =
      latestStage && firstStage && conductedStages.length >= 2 && latestStage.averagePct !== null && firstStage.averagePct !== null
        ? Number((latestStage.averagePct - firstStage.averagePct).toFixed(1))
        : null;

    const trendStatus: 'increased' | 'decreased' | 'unchanged' | 'insufficient' =
      deltaAvgPct === null
        ? 'insufficient'
        : deltaAvgPct > 0.05
        ? 'increased'
        : deltaAvgPct < -0.05
        ? 'decreased'
        : 'unchanged';

    const schoolPerformanceSummary = {
      conductedExamsCount: conductedStages.length,
      latestExamName: latestStage?.examName ?? null,
      latestExamCode: latestStage?.examCode ?? null,
      latestAvgPct: latestStage?.averagePct ?? null,
      latestPassPct: latestStage?.passPct ?? null,
      latestStudentsCount: latestStage?.studentsCount ?? 0,
      previousExamName: prevStage?.examName ?? null,
      previousExamCode: prevStage?.examCode ?? null,
      previousAvgPct: prevStage?.averagePct ?? null,
      previousPassPct: prevStage?.passPct ?? null,
      deltaAvgPct,
      deltaPassPct,
      overallDeltaFromFirst,
      firstExamName: firstStage?.examName ?? null,
      trendStatus,
    };

    const recentTransactions = this.db
      .prepare(
        `SELECT ft.id, ft.receipt_no AS receiptNo, s.name AS studentName, c.name AS className,
                ft.payment_date AS paymentDate, ft.payment_mode AS paymentMode, ft.net_paid AS netPaid, ft.status
         FROM fee_transactions ft
         JOIN students s ON s.id = ft.student_id
         JOIN classes c ON c.id = s.class_id
         WHERE ft.session_id = ?
         ORDER BY ft.id DESC LIMIT 8`
      )
      .all(sid);

    const upcomingExamsRaw = (
      this.db
        .prepare(
          `SELECT id, name, code, exam_date AS examDate, max_marks AS maxMarks, weightage,
                  COALESCE(applicable_classes, 'ALL') AS applicableClasses,
                  is_locked AS isLocked, is_approved AS isApproved
           FROM exam_types WHERE session_id = ? AND is_active = 1 ORDER BY sort_order`
        )
        .all(sid) as Array<Record<string, any>>
    ).map((ex) => ({
      ...ex,
      applicableClasses: resolveExamApplicableScope(ex),
    }));
    const upcomingExams = selectedClassDash
      ? filterExamsForClass(upcomingExamsRaw, selectedClassDash)
      : upcomingExamsRaw;

    const notifications = this.db
      .prepare(
        'SELECT id, title, message, category, priority, is_read AS isRead, created_at AS createdAt FROM notifications WHERE session_id = ? ORDER BY id DESC LIMIT 10'
      )
      .all(sid);

    return {
      kpis: {
        totalStudents: Number(totalStudentsRow.cnt),
        attendanceDate: attDate,
        presentToday: Number(todayAtt?.presentCount || 0),
        absentToday: Number(todayAtt?.absentCount || 0),
        leaveToday: Number(todayAtt?.leaveCount || 0),
        totalMarkedToday: Number(todayAtt?.totalMarked || 0),
        feeCollectionToday: Number(feeToday.total || 0),
        monthlyFeeCollection: Number(feeMonth.total || 0),
        totalFeeDues,
        totalIncome: Number(acctSummary.totalIncome || 0),
        totalExpenses: Number(acctSummary.totalExpenses || 0),
        netCashBalance,
        overallPassPercentage:
          gradedList.length > 0
            ? Number(((gradedList.filter((s) => s.passed).length / gradedList.length) * 100).toFixed(1))
            : 0,
      },
      classCounts,
      sectionCounts,
      attendanceTrend,
      feeTrend,
      gradeDistribution,
      classWisePerformance,
      resultCategories,
      resultCategoriesByClass,
      examAverageTrend,
      schoolPerformanceTrend,
      schoolPerformanceSummary,
      top10Students,
      weakStudents,
      subjectFailureAnalysis,
      recentTransactions,
      upcomingExams,
      notifications,
      activeExamId,
    };
  }

  resolveGrade(percentage: number): string {
    const pct = Number(Number(percentage || 0).toFixed(1));
    const rules = this.db
      .prepare('SELECT grade, min_percentage, max_percentage FROM grading_rules WHERE is_active = 1 ORDER BY grade_point DESC, max_percentage DESC, min_percentage DESC')
      .all() as Array<{ grade: string; min_percentage: number; max_percentage: number }>;
    for (const r of rules) {
      if (pct >= r.min_percentage && pct <= r.max_percentage + 0.01) {
        return r.grade;
      }
    }
    return pct >= 33 ? 'D' : 'E';
  }
}
