import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { type ErpStoragePaths, resolveErpStoragePaths } from './paths.ts';

export const CURRENT_SCHEMA_VERSION = 1;

export interface DatabaseContext {
  db: DatabaseSync;
  paths: ErpStoragePaths;
}

let cachedContext: DatabaseContext | null = null;

function createPreMigrationBackup(paths: ErpStoragePaths, fromVersion: number): void {
  if (!fs.existsSync(paths.databaseFile)) return;
  const stat = fs.statSync(paths.databaseFile);
  if (stat.size === 0) return;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `pre-migration-v${fromVersion}-${stamp}.db`;
  const targetPath = path.join(paths.backupsDir, fileName);
  fs.copyFileSync(paths.databaseFile, targetPath);
}

export function initializeDatabase(customBaseDir?: string): DatabaseContext {
  if (cachedContext && !customBaseDir) {
    return cachedContext;
  }

  const paths = resolveErpStoragePaths(customBaseDir);
  const existingDbFile = fs.existsSync(paths.databaseFile);

  const db = new DatabaseSync(paths.databaseFile);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Check schema version for data-safe migration
  let existingVersion = 0;
  if (existingDbFile) {
    const tableCheck = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'")
      .get() as { name: string } | undefined;
    if (tableCheck) {
      const row = db
        .prepare('SELECT COALESCE(MAX(version), 0) AS ver FROM schema_migrations')
        .get() as { ver: number };
      existingVersion = Number(row?.ver || 0);
    }
    if (existingVersion > 0 && existingVersion < CURRENT_SCHEMA_VERSION) {
      createPreMigrationBackup(paths, existingVersion);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Principal', 'Admin', 'Accountant', 'Exam Coordinator', 'Teacher')),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions_auth (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT PRIMARY KEY,
      permissions_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value_json TEXT NOT NULL,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_profile (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      school_name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      address TEXT NOT NULL,
      village TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      pin_code TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      affiliation_no TEXT NOT NULL,
      udise_code TEXT NOT NULL,
      principal_name TEXT NOT NULL,
      logo_data TEXT NOT NULL DEFAULT '',
      building_image_data TEXT NOT NULL DEFAULT '',
      principal_photo_data TEXT NOT NULL DEFAULT '',
      print_header_note TEXT NOT NULL DEFAULT '',
      footer_attribution TEXT NOT NULL DEFAULT '',
      show_building_on_report_card INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS academic_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      stream TEXT NOT NULL DEFAULT 'General',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      qualification TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      primary_subject TEXT NOT NULL DEFAULT '',
      max_periods_per_day INTEGER NOT NULL DEFAULT 5,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_number TEXT NOT NULL UNIQUE,
      room_name TEXT NOT NULL,
      room_type TEXT NOT NULL DEFAULT 'Classroom',
      rows INTEGER NOT NULL DEFAULT 8,
      cols INTEGER NOT NULL DEFAULT 3,
      seats_per_desk INTEGER NOT NULL DEFAULT 2,
      capacity INTEGER NOT NULL DEFAULT 48,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      room_id INTEGER,
      class_teacher_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(class_id, name),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(room_id) REFERENCES rooms(id),
      FOREIGN KEY(class_teacher_id) REFERENCES teachers(id)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      subject_type TEXT NOT NULL DEFAULT 'Core',
      default_max_marks REAL NOT NULL DEFAULT 100,
      default_passing_marks REAL NOT NULL DEFAULT 33,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS class_subject_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      section_id INTEGER,
      subject_id INTEGER NOT NULL,
      teacher_id INTEGER,
      max_marks REAL NOT NULL DEFAULT 100,
      passing_marks REAL NOT NULL DEFAULT 33,
      periods_per_week INTEGER NOT NULL DEFAULT 5,
      lab_type TEXT NOT NULL DEFAULT 'none',
      applicable_exams TEXT NOT NULL DEFAULT 'ALL',
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(section_id) REFERENCES sections(id),
      FOREIGN KEY(subject_id) REFERENCES subjects(id),
      FOREIGN KEY(teacher_id) REFERENCES teachers(id)
    );

    CREATE TABLE IF NOT EXISTS masters_meta (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      master_type TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(master_type, name)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_code TEXT NOT NULL UNIQUE,
      admission_no TEXT NOT NULL DEFAULT '',
      roll_no INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      father_name TEXT NOT NULL,
      mother_name TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'Male',
      class_id INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      session_id INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      religion TEXT NOT NULL DEFAULT '',
      student_mobile TEXT NOT NULL DEFAULT '',
      parent_mobile TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      village TEXT NOT NULL DEFAULT 'Barapura',
      district TEXT NOT NULL DEFAULT 'Pilibhit',
      state TEXT NOT NULL DEFAULT 'Uttar Pradesh',
      pin_code TEXT NOT NULL DEFAULT '262121',
      admission_date TEXT NOT NULL,
      previous_school TEXT NOT NULL DEFAULT '',
      house TEXT NOT NULL DEFAULT '',
      photo_data TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Withdrawn', 'Transferred')),
      withdrawal_date TEXT DEFAULT '',
      withdrawal_reason TEXT DEFAULT '',
      tc_number TEXT DEFAULT '',
      tc_date TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(section_id) REFERENCES sections(id),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id)
    );
  `);

  // Idempotent additive column on school_profile for Principal Photo
  const existingProfileCols = new Set(
    (db.prepare('PRAGMA table_info(school_profile)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!existingProfileCols.has('principal_photo_data')) {
    db.exec("ALTER TABLE school_profile ADD COLUMN principal_photo_data TEXT NOT NULL DEFAULT '';");
  }

  // Idempotent additive columns on students for rich Student Profile fields
  const existingStuCols = new Set(
    (db.prepare('PRAGMA table_info(students)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const additiveStudentCols: Array<[string, string]> = [
    ['blood_group', "TEXT NOT NULL DEFAULT ''"],
    ['mother_mobile', "TEXT NOT NULL DEFAULT ''"],
    ['aadhaar_no', "TEXT NOT NULL DEFAULT ''"],
    ['last_class', "TEXT NOT NULL DEFAULT ''"],
    ['previous_result', "TEXT NOT NULL DEFAULT ''"],
    ['stream_group', "TEXT NOT NULL DEFAULT ''"],
    ['transport', "TEXT NOT NULL DEFAULT 'No'"],
    ['scholarship', "TEXT NOT NULL DEFAULT ''"],
    ['remarks', "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [colName, colDef] of additiveStudentCols) {
    if (!existingStuCols.has(colName)) {
      db.exec(`ALTER TABLE students ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // Idempotent optional/elective flag on class_subject_allocations (e.g., Maths vs Biology in XI/XII Science)
  const existingAllocCols = new Set(
    (db.prepare('PRAGMA table_info(class_subject_allocations)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!existingAllocCols.has('is_optional')) {
    db.exec('ALTER TABLE class_subject_allocations ADD COLUMN is_optional INTEGER NOT NULL DEFAULT 0;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS student_subject_choices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      is_opted INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, student_id, subject_id),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY(subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS student_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      doc_type TEXT NOT NULL,
      doc_name TEXT NOT NULL,
      file_path TEXT NOT NULL DEFAULT '',
      verified INTEGER NOT NULL DEFAULT 0,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS student_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      session_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      details TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exam_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      exam_date TEXT NOT NULL DEFAULT '',
      max_marks REAL NOT NULL DEFAULT 100,
      passing_marks REAL NOT NULL DEFAULT 33,
      weightage REAL NOT NULL DEFAULT 10,
      sort_order INTEGER NOT NULL DEFAULT 1,
      applicable_classes TEXT NOT NULL DEFAULT 'ALL',
      is_locked INTEGER NOT NULL DEFAULT 0,
      is_approved INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT DEFAULT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(session_id, code),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id)
    );

    CREATE TABLE IF NOT EXISTS exam_subject_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      passing_marks REAL NOT NULL DEFAULT 33,
      theory_max_marks REAL DEFAULT NULL,
      practical_max_marks REAL DEFAULT NULL,
      is_applicable INTEGER NOT NULL DEFAULT 1,
      UNIQUE(session_id, exam_id, class_id, subject_id),
      FOREIGN KEY(exam_id) REFERENCES exam_types(id),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(subject_id) REFERENCES subjects(id)
    );

    CREATE TABLE IF NOT EXISTS grading_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade TEXT NOT NULL UNIQUE,
      min_percentage REAL NOT NULL,
      max_percentage REAL NOT NULL,
      grade_point REAL NOT NULL DEFAULT 0,
      remarks TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS marks_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      max_marks REAL NOT NULL,
      marks_obtained REAL DEFAULT NULL,
      theory_marks REAL DEFAULT NULL,
      practical_marks REAL DEFAULT NULL,
      result_code TEXT NOT NULL DEFAULT 'NUMERIC',
      remarks TEXT NOT NULL DEFAULT '',
      is_locked INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, exam_id, subject_id, student_id),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id),
      FOREIGN KEY(exam_id) REFERENCES exam_types(id),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(section_id) REFERENCES sections(id),
      FOREIGN KEY(subject_id) REFERENCES subjects(id),
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS co_scholastic_grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      area_name TEXT NOT NULL,
      grade TEXT DEFAULT NULL,
      UNIQUE(session_id, exam_id, student_id, area_name),
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS marks_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      old_marks TEXT,
      new_marks TEXT,
      old_code TEXT,
      new_code TEXT,
      changed_by TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      attendance_date TEXT NOT NULL,
      class_id INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Leave', 'Holiday')),
      remarks TEXT NOT NULL DEFAULT '',
      marked_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, attendance_date, student_id),
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS fee_heads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      frequency TEXT NOT NULL CHECK(frequency IN ('Monthly', 'Annual', 'One-Time')),
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS fee_structure (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      fee_head_id INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(session_id, class_id, fee_head_id),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(fee_head_id) REFERENCES fee_heads(id)
    );

    CREATE TABLE IF NOT EXISTS fee_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT NOT NULL UNIQUE,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      gross_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      late_fee_amount REAL NOT NULL DEFAULT 0,
      net_paid REAL NOT NULL DEFAULT 0,
      month_label TEXT NOT NULL DEFAULT '',
      reference_no TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Posted' CHECK(status IN ('Posted', 'Cancelled', 'Refunded')),
      cancelled_reason TEXT DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id),
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS fee_transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      fee_head_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY(transaction_id) REFERENCES fee_transactions(id) ON DELETE CASCADE,
      FOREIGN KEY(fee_head_id) REFERENCES fee_heads(id)
    );

    CREATE TABLE IF NOT EXISTS exam_eligibility_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      due_amount REAL NOT NULL DEFAULT 0,
      is_approved INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      approved_by TEXT NOT NULL DEFAULT '',
      approved_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, exam_id, student_id),
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS accounting_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      account_type TEXT NOT NULL CHECK(account_type IN ('Asset', 'Liability', 'Income', 'Expense', 'Equity')),
      opening_balance REAL NOT NULL DEFAULT 0,
      is_cash_or_bank INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_no TEXT NOT NULL UNIQUE,
      voucher_type TEXT NOT NULL CHECK(voucher_type IN ('Receipt', 'Payment', 'Journal', 'Contra')),
      entry_date TEXT NOT NULL,
      narration TEXT NOT NULL,
      total_debit REAL NOT NULL,
      total_credit REAL NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS journal_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL,
      account_id INTEGER NOT NULL,
      debit REAL NOT NULL DEFAULT 0,
      credit REAL NOT NULL DEFAULT 0,
      line_narration TEXT NOT NULL DEFAULT '',
      FOREIGN KEY(journal_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
      FOREIGN KEY(account_id) REFERENCES accounting_accounts(id)
    );

    CREATE TABLE IF NOT EXISTS timetable_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 6),
      period_no INTEGER NOT NULL CHECK(period_no BETWEEN 1 AND 7),
      subject_id INTEGER,
      teacher_id INTEGER,
      room_id INTEGER,
      slot_type TEXT NOT NULL DEFAULT 'regular',
      UNIQUE(session_id, class_id, section_id, day_of_week, period_no),
      FOREIGN KEY(session_id) REFERENCES academic_sessions(id),
      FOREIGN KEY(class_id) REFERENCES classes(id),
      FOREIGN KEY(section_id) REFERENCES sections(id),
      FOREIGN KEY(subject_id) REFERENCES subjects(id),
      FOREIGN KEY(teacher_id) REFERENCES teachers(id),
      FOREIGN KEY(room_id) REFERENCES rooms(id)
    );

    CREATE TABLE IF NOT EXISTS exam_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      exam_date TEXT NOT NULL,
      reporting_time TEXT NOT NULL DEFAULT '08:30 AM',
      exam_time TEXT NOT NULL DEFAULT '09:00 AM - 12:00 PM',
      UNIQUE(session_id, exam_id, class_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS exam_seating_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exam_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      exam_date TEXT NOT NULL DEFAULT '',
      reporting_time TEXT NOT NULL DEFAULT '08:30 AM',
      exam_time TEXT NOT NULL DEFAULT '09:00 AM - 12:00 PM',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, exam_id, room_id),
      FOREIGN KEY(room_id) REFERENCES rooms(id)
    );

    CREATE TABLE IF NOT EXISTS exam_seating_seats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      row_no INTEGER NOT NULL,
      col_no INTEGER NOT NULL,
      seat_side TEXT NOT NULL CHECK(seat_side IN ('LEFT', 'RIGHT')),
      student_id INTEGER NOT NULL,
      UNIQUE(plan_id, row_no, col_no, seat_side),
      UNIQUE(plan_id, student_id),
      FOREIGN KEY(plan_id) REFERENCES exam_seating_plans(id) ON DELETE CASCADE,
      FOREIGN KEY(student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS remedial_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      assigned_teacher_id INTEGER,
      weakness_reason TEXT NOT NULL,
      plan_description TEXT NOT NULL,
      start_date TEXT NOT NULL,
      review_date TEXT NOT NULL,
      baseline_marks REAL NOT NULL DEFAULT 0,
      target_marks REAL NOT NULL DEFAULT 50,
      current_marks REAL DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'Planned' CHECK(status IN ('Planned', 'In Progress', 'Improved', 'Completed')),
      followup_remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(student_id) REFERENCES students(id),
      FOREIGN KEY(subject_id) REFERENCES subjects(id),
      FOREIGN KEY(assigned_teacher_id) REFERENCES teachers(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Academic',
      priority TEXT NOT NULL DEFAULT 'Normal',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backups_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT NOT NULL UNIQUE,
      file_path TEXT NOT NULL,
      backup_type TEXT NOT NULL CHECK(backup_type IN ('Manual', 'Automatic', 'Pre-Update', 'Pre-Migration')),
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (existingVersion < CURRENT_SCHEMA_VERSION) {
    db.prepare(
      'INSERT OR REPLACE INTO schema_migrations (version, notes) VALUES (?, ?)'
    ).run(CURRENT_SCHEMA_VERSION, 'Initial SGTB Platinum School ERP complete schema');
  }

  // Idempotent column migration for exam_types.applicable_classes + Board Class (10 & 12) Preboard I & II
  try {
    const examCols = db.prepare('PRAGMA table_info(exam_types)').all() as Array<{ name: string }>;
    if (!examCols.some((c) => c.name === 'applicable_classes')) {
      db.exec("ALTER TABLE exam_types ADD COLUMN applicable_classes TEXT NOT NULL DEFAULT 'ALL';");
    }

    const escCols = db.prepare('PRAGMA table_info(exam_subject_config)').all() as Array<{ name: string }>;
    if (!escCols.some((c) => c.name === 'theory_max_marks')) {
      db.exec('ALTER TABLE exam_subject_config ADD COLUMN theory_max_marks REAL DEFAULT NULL;');
    }
    if (!escCols.some((c) => c.name === 'practical_max_marks')) {
      db.exec('ALTER TABLE exam_subject_config ADD COLUMN practical_max_marks REAL DEFAULT NULL;');
    }

    const migratedRow = db
      .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'board_exams_migrated_v1'")
      .get() as { setting_value_json?: string } | undefined;

    if (!migratedRow) {
      const sessions = db.prepare('SELECT id, name FROM academic_sessions').all() as Array<{ id: number; name: string }>;
      if (sessions.length > 0) {
        for (const sess of sessions) {
          const existingExams = db
            .prepare('SELECT id, code, applicable_classes AS applicableClasses FROM exam_types WHERE session_id = ?')
            .all(sess.id) as Array<{ id: number; code: string; applicableClasses: string }>;
          if (existingExams.length === 0) continue;

          db.prepare(
            "UPDATE exam_types SET applicable_classes = 'NON_BOARD' WHERE session_id = ? AND UPPER(code) IN ('UT2', 'ANN') AND applicable_classes = 'ALL'"
          ).run(sess.id);

          const hasPb1 = existingExams.some((e) => ['PB1', 'PREBOARD1'].includes(String(e.code || '').toUpperCase()));
          const hasPb2 = existingExams.some((e) => ['PB2', 'PREBOARD2'].includes(String(e.code || '').toUpperCase()));
          if (!hasPb1) {
            db.prepare(
              `INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes)
               VALUES (?, 'Preboard I', 'PB1', '', 100, 33, 10, 6, 'BOARD_10_12')`
            ).run(sess.id);
          }
          if (!hasPb2) {
            db.prepare(
              `INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes)
               VALUES (?, 'Preboard II', 'PB2', '', 100, 33, 40, 7, 'BOARD_10_12')`
            ).run(sess.id);
          }
        }
        db.prepare(
          `INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
           VALUES ('board_exams_migrated_v1', '{"done":true}', 'system', datetime('now'))`
        ).run();
      }
    }

    // v2 migration: Class 10 & 12 -> Practical replaces UT-I, Preboard I & II are 100 marks (33 pass)
    const migratedV2Row = db
      .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'board_exams_migrated_v2'")
      .get() as { setting_value_json?: string } | undefined;

    if (!migratedV2Row) {
      const sessions = db.prepare('SELECT id, name FROM academic_sessions').all() as Array<{ id: number; name: string }>;
      if (sessions.length > 0) {
        for (const sess of sessions) {
          const existingExams = db
            .prepare('SELECT id, code, max_marks AS maxMarks, passing_marks AS passingMarks, applicable_classes AS applicableClasses FROM exam_types WHERE session_id = ?')
            .all(sess.id) as Array<{ id: number; code: string; maxMarks: number; passingMarks: number; applicableClasses: string }>;
          if (existingExams.length === 0) continue;

          // Restrict UT-I, UT-II, Annual to non-board classes (Nur–IX & XI)
          db.prepare(
            "UPDATE exam_types SET applicable_classes = 'NON_BOARD' WHERE session_id = ? AND UPPER(code) IN ('UT1', 'UT2', 'ANN', 'ANNUAL') AND applicable_classes = 'ALL'"
          ).run(sess.id);

          // Ensure chronological sort order so Practical precedes Half Yearly for Class 10 & 12
          db.prepare("UPDATE exam_types SET sort_order = 1 WHERE session_id = ? AND UPPER(code) = 'UT1'").run(sess.id);
          db.prepare("UPDATE exam_types SET sort_order = 3 WHERE session_id = ? AND UPPER(code) = 'HY'").run(sess.id);
          db.prepare("UPDATE exam_types SET sort_order = 4 WHERE session_id = ? AND UPPER(code) = 'UT2'").run(sess.id);
          db.prepare("UPDATE exam_types SET sort_order = 5 WHERE session_id = ? AND UPPER(code) IN ('ANN', 'ANNUAL')").run(sess.id);
          db.prepare("UPDATE exam_types SET sort_order = 6 WHERE session_id = ? AND UPPER(code) IN ('PB1', 'PREBOARD1')").run(sess.id);
          db.prepare("UPDATE exam_types SET sort_order = 7 WHERE session_id = ? AND UPPER(code) IN ('PB2', 'PREBOARD2')").run(sess.id);

          // Add Practical (20/7, 10%, sort 2, BOARD_10_12) if missing
          const hasPrac = existingExams.some((e) => ['PRAC', 'PRACTICAL'].includes(String(e.code || '').toUpperCase()));
          if (!hasPrac) {
            db.prepare(
              `INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes)
               VALUES (?, 'Practical', 'PRAC', '', 20, 7, 10, 2, 'BOARD_10_12')`
            ).run(sess.id);
          }

          // Upgrade Preboard I & II from default 80/27 to 100/33
          const pbRows = db
            .prepare("SELECT id, max_marks AS maxMarks, passing_marks AS passingMarks FROM exam_types WHERE session_id = ? AND UPPER(code) IN ('PB1', 'PB2', 'PREBOARD1', 'PREBOARD2')")
            .all(sess.id) as Array<{ id: number; maxMarks: number; passingMarks: number }>;
          for (const pb of pbRows) {
            if (Number(pb.maxMarks) === 80 && Number(pb.passingMarks) === 27) {
              db.prepare('UPDATE exam_types SET max_marks = 100, passing_marks = 33 WHERE id = ?').run(pb.id);
              db.prepare(
                'UPDATE marks_entries SET max_marks = 100, passing_marks = 33 WHERE session_id = ? AND exam_id = ? AND max_marks = 80'
              ).run(sess.id, pb.id);
            }
          }
        }
        db.prepare(
          `INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
           VALUES ('board_exams_migrated_v2', '{"done":true}', 'system', datetime('now'))`
        ).run();
      }
    }

    // Add theory_marks & practical_marks columns to marks_entries (used strictly for Preboard I & II)
    const markCols = db.prepare('PRAGMA table_info(marks_entries)').all() as Array<{ name: string }>;
    if (!markCols.some((c) => c.name === 'theory_marks')) {
      db.exec('ALTER TABLE marks_entries ADD COLUMN theory_marks REAL DEFAULT NULL;');
    }
    if (!markCols.some((c) => c.name === 'practical_marks')) {
      db.exec('ALTER TABLE marks_entries ADD COLUMN practical_marks REAL DEFAULT NULL;');
    }

    // v3 migration: UT-I (20) & Half Yearly (80) for ALL classes; Preboard I & II (80 Theory + 20 Practical = 100) for Class 10 & 12 only
    const migratedV3Row = db
      .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'board_exams_migrated_v3'")
      .get() as { setting_value_json?: string } | undefined;

    if (!migratedV3Row) {
      const sessions = db.prepare('SELECT id, name FROM academic_sessions').all() as Array<{ id: number; name: string }>;
      if (sessions.length > 0) {
        for (const sess of sessions) {
          // Restore UT-I to ALL classes & ensure UT-II/Annual are NON_BOARD
          db.prepare("UPDATE exam_types SET applicable_classes = 'ALL', sort_order = 1 WHERE session_id = ? AND UPPER(code) = 'UT1'").run(sess.id);
          db.prepare("UPDATE exam_types SET applicable_classes = 'ALL', sort_order = 2 WHERE session_id = ? AND UPPER(code) = 'HY'").run(sess.id);
          db.prepare("UPDATE exam_types SET applicable_classes = 'NON_BOARD', sort_order = 3 WHERE session_id = ? AND UPPER(code) = 'UT2'").run(sess.id);
          db.prepare("UPDATE exam_types SET applicable_classes = 'NON_BOARD', sort_order = 4 WHERE session_id = ? AND UPPER(code) IN ('ANN', 'ANNUAL')").run(sess.id);
          db.prepare("UPDATE exam_types SET applicable_classes = 'BOARD_10_12', sort_order = 5 WHERE session_id = ? AND UPPER(code) IN ('PB1', 'PREBOARD1')").run(sess.id);
          db.prepare("UPDATE exam_types SET applicable_classes = 'BOARD_10_12', sort_order = 6 WHERE session_id = ? AND UPPER(code) IN ('PB2', 'PREBOARD2')").run(sess.id);

          // Remove separate PRAC exam added in v2 if unused, else deactivate it so no marks are lost
          const pracRows = db
            .prepare("SELECT id FROM exam_types WHERE session_id = ? AND UPPER(code) IN ('PRAC', 'PRACTICAL')")
            .all(sess.id) as Array<{ id: number }>;
          for (const pr of pracRows) {
            const mCnt = db.prepare('SELECT COUNT(*) AS c FROM marks_entries WHERE exam_id = ?').get(pr.id) as { c: number };
            if (mCnt.c === 0) {
              db.prepare('DELETE FROM exam_subject_config WHERE exam_id = ?').run(pr.id);
              db.prepare('DELETE FROM exam_types WHERE id = ?').run(pr.id);
            } else {
              db.prepare('UPDATE exam_types SET is_active = 0 WHERE id = ?').run(pr.id);
            }
          }
        }
        db.prepare(
          `INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
           VALUES ('board_exams_migrated_v3', '{"done":true}', 'system', datetime('now'))`
        ).run();
      }
    }
  } catch (err) {
    console.warn('[Schema] Board exams migration warning:', err);
  }

  const ctx = { db, paths };
  if (!customBaseDir) {
    cachedContext = ctx;
  }
  return ctx;
}

export function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex');
}
