import { DatabaseSync } from 'node:sqlite';

const SEEDED_DEMO_STUDENT_PAIRS: Array<[string, string]> = [
  ['Aarav Sharma', 'Ramesh Sharma'],
  ['Ananya Verma', 'Suresh Verma'],
  ['Gurpreet Singh', 'Harjinder Singh'],
  ['Harmanpreet Kaur', 'Balbir Singh'],
  ['Mohd. Rehan Khan', 'Imran Khan'],
  ['Priya Gangwar', 'Mahendra Gangwar'],
  ['Rohan Maurya', 'Dinesh Maurya'],
  ['Simranjeet Kaur', 'Jaswant Singh'],
  ['Aditya Rathore', 'Prakash Rathore'],
  ['Bhavna Bisht', 'Narendra Bisht'],
  ['Deepanshu Patel', 'Rajpal Patel'],
  ['Jasmeet Kaur', 'Sukhwinder Singh'],
  ['Karanveer Singh', 'Gurmail Singh'],
  ['Neha Gautam', 'Ramcharan Gautam'],
  ['Abhishek Pandey', 'Virendra Pandey'],
  ['Divya Saxena', 'Alok Saxena'],
  ['Gurbaksh Singh', 'Tarsem Singh'],
  ['Komal Devi', 'Harish Kumar'],
  ['Samarth Joshi', 'Deepak Joshi'],
  ['Zoya Siddiqui', 'Tariq Siddiqui'],
  ['Arjun Gangwar', 'Omkar Gangwar'],
  ['Charanjeet Kaur', 'Pritam Singh'],
  ['Ishaan Tiwari', 'Manish Tiwari'],
  ['Muskan Fatima', 'Salim Ansari'],
  ['Navjot Singh', 'Malkiat Singh'],
  ['Tanvi Mishra', 'Rakesh Mishra'],
  ['Amanpreet Singh', 'Kuldeep Singh'],
  ['Khushi Verma', 'Anil Verma'],
  ['Pranav Kumar', 'Vinod Kumar'],
  ['Riya Gupta', 'Sanjay Gupta'],
  ['Yashvardhan Singh', 'Devendra Singh'],
  ['Anshika Patel', 'Satish Patel'],
  ['Devansh Sharma', 'Pankaj Sharma'],
  ['Ekampreet Kaur', 'Harpreet Singh'],
  ['Faisal Khan', 'Nadeem Khan'],
  ['Harshita Rathore', 'Rajeev Rathore'],
  ['Manjot Singh', 'Avtar Singh'],
  ['Aayush Maurya', 'Brijesh Maurya'],
  ['Gurnoor Kaur', 'Sukhdev Singh'],
  ['Kabir Tiwari', 'Alok Tiwari'],
  ['Sana Parveen', 'Aslam Ansari'],
  ['Avneet Kaur', 'Gurcharan Singh'],
  ['Harshit Gangwar', 'Naresh Gangwar'],
  ['Mehak Fatima', 'Irfan Ahmad'],
  ['Shivam Pandey', 'Ashok Pandey'],
  ['Akashdeep Singh', 'Joginder Singh'],
  ['Kritika Sharma', 'Pradeep Sharma'],
  ['Nikhil Verma', 'Mukesh Verma'],
  ['Vanshika Gupta', 'Rakesh Gupta'],
  ['Arshdeep Singh', 'Satnam Singh'],
  ['Nandini Agarwal', 'Vivek Agarwal'],
  ['Tushar Saxena', 'Deepak Saxena'],
  ['Ananya Mishra', 'Gaurav Mishra'],
  ['Dilpreet Singh', 'Karamjit Singh'],
  ['Parthiv Kumar', 'Sunil Kumar'],
  ['Siya Gangwar', 'Vivek Gangwar'],
];

export function purgeSeededDemoStudents(db: DatabaseSync): { removedStudents: number } {
  const demoSigSet = new Set(
    SEEDED_DEMO_STUDENT_PAIRS.map(([n, f]) => `${n.toLowerCase()}||${f.toLowerCase()}`)
  );

  const candidates = db
    .prepare(
      `SELECT id, student_code AS studentCode, admission_no AS admissionNo, name, father_name AS fatherName
       FROM students
       WHERE student_code LIKE 'SGTB-2026-%' AND admission_no LIKE 'ADM-2026%'`
    )
    .all() as Array<{ id: number; studentCode: string; admissionNo: string; name: string; fatherName: string }>;

  const demoIds = candidates
    .filter((s) => demoSigSet.has(`${String(s.name || '').trim().toLowerCase()}||${String(s.fatherName || '').trim().toLowerCase()}`))
    .map((s) => s.id);

  if (demoIds.length === 0) {
    return { removedStudents: 0 };
  }

  const placeholders = demoIds.map(() => '?').join(',');
  const demoReceipts = db
    .prepare(`SELECT receipt_no AS receiptNo FROM fee_transactions WHERE student_id IN (${placeholders})`)
    .all(...demoIds) as Array<{ receiptNo: string }>;

  const demoExpenseNarrations = [
    'Teaching & Non-Teaching Staff Salary — Nov/Dec 2026',
    'UPPCL Electricity Bill & Diesel for Generator',
    'Examination Answer Sheets & Report Card Stationery',
    'Campus Whitewash & Science Lab Glassware',
  ];

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`DELETE FROM student_subject_choices WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM student_documents WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM student_history WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM marks_audit_log WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM marks_entries WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM co_scholastic_grades WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM attendance_records WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM exam_eligibility_overrides WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM exam_seating_seats WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM remedial_plans WHERE student_id IN (${placeholders})`).run(...demoIds);
    db.prepare(`DELETE FROM fee_transactions WHERE student_id IN (${placeholders})`).run(...demoIds);

    const delJournalByNarration = db.prepare(
      `DELETE FROM journal_entries WHERE voucher_no LIKE 'RV-2026-%' AND narration LIKE ?`
    );
    for (const r of demoReceipts) {
      if (r.receiptNo) {
        delJournalByNarration.run(`Fee Receipt ${r.receiptNo} — %`);
      }
    }

    const delSeedExpense = db.prepare(
      `DELETE FROM journal_entries WHERE voucher_no LIKE 'PV-2026-%' AND created_by = 'Accountant' AND narration = ?`
    );
    for (const narr of demoExpenseNarrations) {
      delSeedExpense.run(narr);
    }

    db.prepare(`DELETE FROM students WHERE id IN (${placeholders})`).run(...demoIds);
    db.exec('COMMIT;');
  } catch (e) {
    db.exec('ROLLBACK;');
    throw e;
  }

  return { removedStudents: demoIds.length };
}

export function syncSchoolCurriculum(db: DatabaseSync): { updatedClasses: number } {
  const ensureSubjects: Array<[string, string, string, number, number]> = [
    ['ENG', 'English', 'Language', 100, 33],
    ['HIN', 'Hindi', 'Language', 100, 33],
    ['MATH', 'Mathematics', 'Core', 100, 33],
    ['SCI', 'Science', 'Core', 100, 33],
    ['SST', 'Social Science', 'Core', 100, 33],
    ['COMP', 'Computer', 'Core', 100, 33],
    ['IT', 'Information Technology', 'Elective', 100, 33],
    ['GK', 'General Knowledge', 'Co-Scholastic', 50, 17],
    ['DRAW', 'Drawing', 'Co-Scholastic', 50, 17],
    ['PUS', 'P/U/S', 'Language', 100, 33],
    ['PE', 'Physical Education', 'Core', 100, 33],
    ['PHY', 'Physics', 'Core', 100, 33],
    ['CHEM', 'Chemistry', 'Core', 100, 33],
    ['BIO', 'Biology', 'Core', 100, 33],
    ['ACC', 'Accountancy', 'Core', 100, 33],
    ['BST', 'Business Studies', 'Core', 100, 33],
    ['ECO', 'Economics', 'Core', 100, 33],
    ['HIST', 'History', 'Core', 100, 33],
    ['POL', 'Political Science', 'Core', 100, 33],
    ['SOC', 'Sociology', 'Core', 100, 33],
  ];

  const getSubByCode = db.prepare('SELECT id, name, is_active FROM subjects WHERE UPPER(code) = UPPER(?)');
  const getSubByName = db.prepare('SELECT id, code, is_active FROM subjects WHERE LOWER(name) = LOWER(?)');
  const insSub = db.prepare(
    'INSERT INTO subjects (code, name, subject_type, default_max_marks, default_passing_marks, is_active) VALUES (?, ?, ?, ?, ?, 1)'
  );
  const activateSub = db.prepare('UPDATE subjects SET is_active = 1 WHERE id = ?');

  const subIdByCode = new Map<string, number>();

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const [code, name, sType, maxM, passM] of ensureSubjects) {
      let row = getSubByCode.get(code) as { id: number; is_active: number } | undefined;
      if (!row) {
        row = getSubByName.get(name) as { id: number; is_active: number } | undefined;
      }
      if (row) {
        if (row.is_active !== 1) activateSub.run(row.id);
        subIdByCode.set(code, row.id);
      } else {
        const res = insSub.run(code, name, sType, maxM, passM);
        subIdByCode.set(code, Number(res.lastInsertRowid));
      }
    }

    // Consolidate XI-MATH -> XI-SCI if XI-SCI doesn't exist yet
    const xiSci = db.prepare("SELECT id FROM classes WHERE code = 'XI-SCI'").get() as { id: number } | undefined;
    const xiMath = db.prepare("SELECT id FROM classes WHERE code = 'XI-MATH'").get() as { id: number } | undefined;
    const xiBio = db.prepare("SELECT id FROM classes WHERE code = 'XI-BIO'").get() as { id: number } | undefined;
    if (!xiSci && xiMath) {
      db.prepare("UPDATE classes SET name = 'XI Science', code = 'XI-SCI', stream = 'Science (Maths / Bio)', sort_order = 14, is_active = 1 WHERE id = ?").run(xiMath.id);
      if (xiBio) {
        const bioStudents = (db.prepare('SELECT COUNT(*) AS c FROM students WHERE class_id = ?').get(xiBio.id) as { c: number }).c;
        if (bioStudents === 0) {
          db.prepare('UPDATE classes SET is_active = 0 WHERE id = ?').run(xiBio.id);
        }
      }
    } else if (xiSci) {
      db.prepare('UPDATE classes SET is_active = 1 WHERE id = ?').run(xiSci.id);
      for (const legacy of [xiMath, xiBio]) {
        if (legacy) {
          const legacyStudents = (db.prepare('SELECT COUNT(*) AS c FROM students WHERE class_id = ?').get(legacy.id) as { c: number }).c;
          if (legacyStudents === 0) {
            db.prepare('UPDATE classes SET is_active = 0 WHERE id = ?').run(legacy.id);
          }
        }
      }
    }

    const clsIdByCode = new Map<string, number>();
    const clsRows = db.prepare('SELECT id, code FROM classes').all() as Array<{ id: number; code: string }>;
    for (const c of clsRows) {
      clsIdByCode.set(c.code.toUpperCase(), c.id);
    }

    const teacherRows = db.prepare('SELECT id, employee_code AS code FROM teachers').all() as Array<{ id: number; code: string }>;
    const teacherIdByCode = new Map<string, number>();
    for (const t of teacherRows) {
      teacherIdByCode.set(t.code, t.id);
    }

    const sessionIds = new Set<number>();
    const curSess = db.prepare('SELECT id FROM academic_sessions WHERE is_current = 1').get() as { id: number } | undefined;
    if (curSess) sessionIds.add(curSess.id);
    const allocSessions = db.prepare('SELECT DISTINCT session_id AS sid FROM class_subject_allocations').all() as Array<{ sid: number }>;
    for (const r of allocSessions) sessionIds.add(r.sid);

    type SubjectSpec = [string, string, number, number, number, number, string];
    const middleSpec: SubjectSpec[] = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
      ['MATH', 'TCH-001', 100, 33, 7, 0, 'maths_lab'],
      ['SCI', 'TCH-004', 100, 33, 6, 0, 'science_lab'],
      ['SST', 'TCH-005', 100, 33, 5, 0, 'none'],
      ['COMP', 'TCH-006', 100, 33, 4, 0, 'computer_lab'],
      ['GK', 'TCH-015', 50, 17, 2, 0, 'library'],
      ['DRAW', 'TCH-013', 50, 17, 2, 0, 'none'],
      ['PUS', 'TCH-007', 100, 33, 3, 1, 'none'],
    ];
    const secondarySpec: SubjectSpec[] = [
      ['ENG', 'TCH-002', 100, 33, 7, 0, 'none'],
      ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
      ['MATH', 'TCH-001', 100, 33, 7, 0, 'maths_lab'],
      ['SCI', 'TCH-004', 100, 33, 7, 0, 'science_lab'],
      ['SST', 'TCH-005', 100, 33, 6, 0, 'none'],
      ['IT', 'TCH-006', 100, 33, 5, 0, 'computer_lab'],
    ];
    const scienceSpec: SubjectSpec[] = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['PHY', 'TCH-004', 100, 33, 7, 0, 'science_lab'],
      ['CHEM', 'TCH-009', 100, 33, 7, 0, 'science_lab'],
      ['MATH', 'TCH-001', 100, 33, 7, 1, 'maths_lab'],
      ['BIO', 'TCH-008', 100, 33, 7, 1, 'science_lab'],
    ];
    const commerceSpec: SubjectSpec[] = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['ACC', 'TCH-010', 100, 33, 7, 0, 'none'],
      ['BST', 'TCH-010', 100, 33, 7, 0, 'none'],
      ['ECO', 'TCH-011', 100, 33, 7, 0, 'none'],
    ];
    const humanitiesSpec: SubjectSpec[] = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['POL', 'TCH-014', 100, 33, 7, 0, 'none'],
      ['SOC', 'TCH-014', 100, 33, 7, 0, 'none'],
      ['HIST', 'TCH-005', 100, 33, 7, 0, 'none'],
    ];

    const curriculumByClass: Record<string, SubjectSpec[]> = {
      VI: middleSpec,
      VII: middleSpec,
      VIII: middleSpec,
      IX: secondarySpec,
      X: secondarySpec,
      'XI-SCI': scienceSpec,
      'XII-SCI': scienceSpec,
      'XI-COM': commerceSpec,
      'XII-COM': commerceSpec,
      'XI-HUM': humanitiesSpec,
      'XII-HUM': humanitiesSpec,
    };

    const getExistingAlloc = db.prepare(
      'SELECT id FROM class_subject_allocations WHERE session_id = ? AND class_id = ? AND subject_id = ? LIMIT 1'
    );
    const reactivateAlloc = db.prepare(
      'UPDATE class_subject_allocations SET is_active = 1, is_optional = ? WHERE id = ?'
    );
    const insertAlloc = db.prepare(
      `INSERT INTO class_subject_allocations (
         session_id, class_id, section_id, subject_id, teacher_id,
         max_marks, passing_marks, periods_per_week, is_optional, lab_type, applicable_exams, is_active
       ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'ALL', 1)`
    );

    const getActiveSecCount = db.prepare('SELECT COUNT(*) AS c FROM sections WHERE class_id = ? AND is_active = 1');
    const getSecA = db.prepare("SELECT id FROM sections WHERE class_id = ? AND UPPER(name) = 'A' LIMIT 1");
    const activateSec = db.prepare('UPDATE sections SET is_active = 1 WHERE id = ?');
    const insertSecA = db.prepare("INSERT INTO sections (class_id, name, is_active) VALUES (?, 'A', 1)");

    let updatedClasses = 0;
    for (const [clsCode] of Object.entries(curriculumByClass)) {
      const clsId = clsIdByCode.get(clsCode);
      if (!clsId) continue;
      const activeCount = (getActiveSecCount.get(clsId) as { c: number }).c;
      if (activeCount === 0) {
        const secA = getSecA.get(clsId) as { id: number } | undefined;
        if (secA) {
          activateSec.run(secA.id);
        } else {
          insertSecA.run(clsId);
        }
      }
    }

    for (const sid of sessionIds) {
      for (const [clsCode, specs] of Object.entries(curriculumByClass)) {
        const clsId = clsIdByCode.get(clsCode);
        if (!clsId) continue;

        const targetSubIds: number[] = [];
        for (const [subCode, tchCode, maxM, passM, periods, isOpt, labType] of specs) {
          const subId = subIdByCode.get(subCode);
          if (!subId) continue;
          targetSubIds.push(subId);
          const existing = getExistingAlloc.get(sid, clsId, subId) as { id: number } | undefined;
          if (existing) {
            reactivateAlloc.run(isOpt, existing.id);
          } else {
            insertAlloc.run(
              sid,
              clsId,
              subId,
              teacherIdByCode.get(tchCode) ?? null,
              maxM,
              passM,
              periods,
              isOpt,
              labType
            );
          }
        }

        if (targetSubIds.length > 0) {
          const ph = targetSubIds.map(() => '?').join(',');
          db.prepare(
            `UPDATE class_subject_allocations SET is_active = 0 WHERE session_id = ? AND class_id = ? AND subject_id NOT IN (${ph})`
          ).run(sid, clsId, ...targetSubIds);
        }
        updatedClasses++;
      }
    }

    // Ensure Drawing in UT-II for VI–VIII matches UT-II max_marks (20/7) instead of erroneous 80/27
    db.prepare(
      `UPDATE exam_subject_config
       SET max_marks = 20, passing_marks = 7
       WHERE max_marks = 80
         AND subject_id IN (SELECT id FROM subjects WHERE UPPER(code) = 'DRAW')
         AND exam_id IN (SELECT id FROM exam_types WHERE UPPER(code) = 'UT2')
         AND class_id IN (SELECT id FROM classes WHERE UPPER(code) IN ('VI', 'VII', 'VIII'))`
    ).run();

    db.exec('COMMIT;');
    return { updatedClasses };
  } catch (e) {
    db.exec('ROLLBACK;');
    throw e;
  }
}

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const existingProfile = db.prepare('SELECT id FROM school_profile WHERE id = 1').get();
  if (existingProfile) {
    return;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. School Profile
    db.prepare(`
      INSERT INTO school_profile (
        id, school_name, short_name, address, village, district, state, pin_code,
        phone, email, affiliation_no, udise_code, principal_name,
        print_header_note, footer_attribution, show_building_on_report_card
      ) VALUES (
        1,
        'SHRI GURU TEG BAHADUR PLATINUM SCHOOL',
        'SGTB Platinum School',
        'Village Dabka, Barapura, District Pilibhit, Uttar Pradesh, India – 262121',
        'Village Dabka, Barapura',
        'Pilibhit',
        'Uttar Pradesh',
        '262121',
        '+91 98370-26212',
        'principal@sgtbplatinum.edu.in',
        'CBSE-2133845',
        '09210408802',
        'Dr. Harinder Singh Gill',
        'Affiliated to Central Board of Secondary Education · Medium: English',
        'Shri Guru Teg Bahadur Platinum School, Barapura, Pilibhit · Official Academic Record',
        1
      )
    `).run();

    // 2. Role Permissions Matrix
    const rolePerms: Array<[string, string[]]> = [
      ['Admin', ['ALL', 'SUPER_ADMIN', 'MANAGE_USERS', 'CREATE_PRINCIPAL', 'MODULE_CONTROL', 'APPROVE_MARKS', 'LOCK_MARKS', 'APPROVE_FEE_OVERRIDE', 'RESTORE_BACKUP', 'STUDENTS', 'MASTERS', 'EXAMS', 'TIMETABLE', 'SEATING', 'ATTENDANCE', 'FEES', 'ACCOUNTING', 'REPORTS', 'BACKUP']],
      ['Principal', ['PRINCIPAL_DASHBOARD', 'APPROVE_MARKS', 'LOCK_MARKS', 'APPROVE_FEE_OVERRIDE', 'REPORTS']],
      ['Accountant', ['FEES', 'ACCOUNTING', 'REPORTS']],
      ['Exam Coordinator', ['EXAMS', 'MARKS_ENTRY', 'REPORT_CARDS', 'CUMULATIVE_MARKSHEET', 'SEATING', 'ADMIT_CARDS', 'MERIT_LIST', 'REMEDIAL']],
      ['Teacher', ['ATTENDANCE', 'MARKS_ENTRY', 'STUDENT_PROGRESS', 'TIMETABLE_VIEW', 'REMEDIAL']]
    ];
    const insertRolePerm = db.prepare('INSERT INTO role_permissions (role, permissions_json) VALUES (?, ?)');
    for (const [role, perms] of rolePerms) {
      insertRolePerm.run(role, JSON.stringify(perms));
    }

    // 3. Academic Sessions
    db.prepare(`
      INSERT INTO academic_sessions (name, start_date, end_date, is_current, is_active) VALUES
      ('2025–2026', '2025-04-01', '2026-03-31', 0, 1),
      ('2026–2027', '2026-04-01', '2027-03-31', 1, 1),
      ('2027–2028', '2027-04-01', '2028-03-31', 0, 1)
    `).run();
    const currentSession = db.prepare("SELECT id FROM academic_sessions WHERE is_current = 1").get() as { id: number };
    const sessionId = currentSession.id;

    // 4. Classes (Nursery to XII + XI Streams)
    const classSeeds: Array<[string, string, string, number, number]> = [
      ['Nursery', 'NUR', 'Pre-Primary', 1, 0],
      ['LKG', 'LKG', 'Pre-Primary', 2, 0],
      ['UKG', 'UKG', 'Pre-Primary', 3, 0],
      ['Class I', 'I', 'Primary', 4, 0],
      ['Class II', 'II', 'Primary', 5, 0],
      ['Class III', 'III', 'Primary', 6, 0],
      ['Class IV', 'IV', 'Primary', 7, 0],
      ['Class V', 'V', 'Primary', 8, 0],
      ['Class VI', 'VI', 'Middle', 9, 1],
      ['Class VII', 'VII', 'Middle', 10, 1],
      ['Class VIII', 'VIII', 'Middle', 11, 1],
      ['Class IX', 'IX', 'Secondary', 12, 1],
      ['Class X', 'X', 'Secondary', 13, 1],
      ['XI Science', 'XI-SCI', 'Science (Maths / Bio)', 14, 1],
      ['XI Commerce', 'XI-COM', 'Commerce', 15, 1],
      ['XI Humanities', 'XI-HUM', 'Humanities', 16, 1],
      ['XII Science', 'XII-SCI', 'Science (Maths / Bio)', 17, 1],
      ['XII Commerce', 'XII-COM', 'Commerce', 18, 1],
      ['XII Humanities', 'XII-HUM', 'Humanities', 19, 1]
    ];
    const insertClass = db.prepare('INSERT INTO classes (name, code, stream, sort_order, is_active) VALUES (?, ?, ?, ?, ?)');
    const classMap = new Map<string, number>();
    for (const [name, code, stream, order, isActive] of classSeeds) {
      const res = insertClass.run(name, code, stream, order, isActive);
      classMap.set(code, Number(res.lastInsertRowid));
    }

    // 5. Teachers
    const teacherSeeds: Array<[string, string, string, string, string, string, number]> = [
      ['TCH-001', 'Rajesh Kumar Sharma', 'M.Sc. Mathematics, B.Ed.', '9837110001', 'r.sharma@sgtbplatinum.edu.in', 'Mathematics', 5],
      ['TCH-002', 'Simranjeet Kaur', 'M.A. English, B.Ed.', '9837110002', 's.kaur@sgtbplatinum.edu.in', 'English', 5],
      ['TCH-003', 'Dr. Arvind Mishra', 'M.A. Hindi, Ph.D.', '9837110003', 'a.mishra@sgtbplatinum.edu.in', 'Hindi', 5],
      ['TCH-004', 'Neelam Gangwar', 'M.Sc. Physics, B.Ed.', '9837110004', 'n.gangwar@sgtbplatinum.edu.in', 'Science', 5],
      ['TCH-005', 'Gurdeep Singh', 'M.A. History, B.Ed.', '9837110005', 'g.singh@sgtbplatinum.edu.in', 'Social Science', 5],
      ['TCH-006', 'Prashant Verma', 'MCA, B.Ed.', '9837110006', 'p.verma@sgtbplatinum.edu.in', 'Computer', 5],
      ['TCH-007', 'Harpreet Kaur', 'M.A. Punjabi, B.Ed.', '9837110007', 'h.kaur@sgtbplatinum.edu.in', 'Punjabi', 5],
      ['TCH-008', 'Farhan Ahmad', 'M.Sc. Biology, B.Ed.', '9837110008', 'f.ahmad@sgtbplatinum.edu.in', 'Biology', 5],
      ['TCH-009', 'Sunita Rathore', 'M.Sc. Chemistry, B.Ed.', '9837110009', 's.rathore@sgtbplatinum.edu.in', 'Chemistry', 5],
      ['TCH-010', 'Manoj Tiwari', 'M.Com, B.Ed.', '9837110010', 'm.tiwari@sgtbplatinum.edu.in', 'Accountancy', 5],
      ['TCH-011', 'Kavita Bisht', 'M.A. Economics, B.Ed.', '9837110011', 'k.bisht@sgtbplatinum.edu.in', 'Economics', 5],
      ['TCH-012', 'Balwinder Singh', 'M.P.Ed.', '9837110012', 'b.singh@sgtbplatinum.edu.in', 'Physical Education', 5],
      ['TCH-013', 'Ritu Saxena', 'M.A. Drawing & Fine Arts', '9837110013', 'r.saxena@sgtbplatinum.edu.in', 'Drawing', 5],
      ['TCH-014', 'Shalini Pandey', 'M.A. Political Science, B.Ed.', '9837110014', 's.pandey@sgtbplatinum.edu.in', 'Political Science', 5],
      ['TCH-015', 'Deepak Maurya', 'B.Sc., D.El.Ed.', '9837110015', 'd.maurya@sgtbplatinum.edu.in', 'General Knowledge', 5],
      ['TCH-016', 'Amrita Joshi', 'M.A. Sanskrit, B.Ed.', '9837110016', 'a.joshi@sgtbplatinum.edu.in', 'Sanskrit', 5]
    ];
    const insertTeacher = db.prepare(`
      INSERT INTO teachers (employee_code, name, qualification, phone, email, primary_subject, max_periods_per_day)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const teacherMap = new Map<string, number>();
    for (const row of teacherSeeds) {
      const res = insertTeacher.run(...row);
      teacherMap.set(row[0], Number(res.lastInsertRowid));
    }

    // 6. Rooms (including 8x3x2 Exam Halls + Labs)
    const roomSeeds: Array<[string, string, string, number, number, number, number]> = [
      ['101', 'Room 101 (VI-A)', 'Classroom', 8, 3, 2, 48],
      ['102', 'Room 102 (VI-B)', 'Classroom', 8, 3, 2, 48],
      ['103', 'Room 103 (VI-C)', 'Classroom', 8, 3, 2, 48],
      ['104', 'Room 104 (VII-A)', 'Classroom', 8, 3, 2, 48],
      ['105', 'Room 105 (VII-B)', 'Classroom', 8, 3, 2, 48],
      ['106', 'Room 106 (VIII-A)', 'Classroom', 8, 3, 2, 48],
      ['107', 'Room 107 (VIII-B)', 'Classroom', 8, 3, 2, 48],
      ['201', 'Room 201 (IX-A)', 'Exam Hall', 8, 3, 2, 48],
      ['202', 'Room 202 (IX-B)', 'Exam Hall', 8, 3, 2, 48],
      ['203', 'Room 203 (X-A)', 'Exam Hall', 8, 3, 2, 48],
      ['204', 'Room 204 (X-B)', 'Exam Hall', 8, 3, 2, 48],
      ['205', 'Room 205 (XI-Sci Bio)', 'Classroom', 8, 3, 2, 48],
      ['206', 'Room 206 (XI-Sci Math)', 'Classroom', 8, 3, 2, 48],
      ['207', 'Room 207 (XI-Com)', 'Classroom', 8, 3, 2, 48],
      ['208', 'Room 208 (XI-Hum)', 'Classroom', 8, 3, 2, 48],
      ['SCI-LAB', 'Composite Science Lab', 'Science Lab', 6, 3, 2, 36],
      ['COMP-LAB', 'Computer & IT Lab', 'Computer Lab', 6, 3, 2, 36],
      ['MATH-LAB', 'Mathematics Activity Lab', 'Maths Lab', 6, 3, 2, 36],
      ['LIB-HALL', 'Central Library Hall', 'Library', 6, 3, 2, 36]
    ];
    const insertRoom = db.prepare(`
      INSERT INTO rooms (room_number, room_name, room_type, rows, cols, seats_per_desk, capacity)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const roomMap = new Map<string, number>();
    for (const row of roomSeeds) {
      const res = insertRoom.run(...row);
      roomMap.set(row[0], Number(res.lastInsertRowid));
    }

    // 7. Sections (Every class + required VI-A/B/C, VII-A/B, VIII-A/B, IX-A/B, X-A/B, XI Streams)
    const sectionSpecs: Array<[string, string, string, string]> = [
      ['NUR', 'A', '101', 'TCH-015'],
      ['LKG', 'A', '101', 'TCH-015'],
      ['UKG', 'A', '101', 'TCH-015'],
      ['I', 'A', '101', 'TCH-015'],
      ['II', 'A', '101', 'TCH-013'],
      ['III', 'A', '101', 'TCH-016'],
      ['IV', 'A', '101', 'TCH-003'],
      ['V', 'A', '101', 'TCH-002'],
      ['VI', 'A', '101', 'TCH-003'],
      ['VI', 'B', '102', 'TCH-002'],
      ['VI', 'C', '103', 'TCH-007'],
      ['VII', 'A', '104', 'TCH-004'],
      ['VII', 'B', '105', 'TCH-005'],
      ['VIII', 'A', '106', 'TCH-001'],
      ['VIII', 'B', '107', 'TCH-006'],
      ['IX', 'A', '201', 'TCH-004'],
      ['IX', 'B', '202', 'TCH-005'],
      ['X', 'A', '203', 'TCH-001'],
      ['X', 'B', '204', 'TCH-002'],
      ['XI-SCI', 'A', '205', 'TCH-008'],
      ['XI-COM', 'A', '207', 'TCH-010'],
      ['XI-HUM', 'A', '208', 'TCH-014'],
      ['XII-SCI', 'A', '205', 'TCH-009'],
      ['XII-COM', 'A', '207', 'TCH-010'],
      ['XII-HUM', 'A', '208', 'TCH-014']
    ];
    const insertSection = db.prepare(`
      INSERT INTO sections (class_id, name, room_id, class_teacher_id) VALUES (?, ?, ?, ?)
    `);
    const sectionMap = new Map<string, number>();
    for (const [clsCode, secName, roomNo, tchCode] of sectionSpecs) {
      const cId = classMap.get(clsCode)!;
      const rId = roomMap.get(roomNo) ?? null;
      const tId = teacherMap.get(tchCode) ?? null;
      const res = insertSection.run(cId, secName, rId, tId);
      sectionMap.set(`${clsCode}-${secName}`, Number(res.lastInsertRowid));
    }

    // 8. Subjects
    const subjectSeeds: Array<[string, string, string, number, number]> = [
      ['ENG', 'English', 'Language', 100, 33],
      ['HIN', 'Hindi', 'Language', 100, 33],
      ['MATH', 'Mathematics', 'Core', 100, 33],
      ['SCI', 'Science', 'Core', 100, 33],
      ['SST', 'Social Science', 'Core', 100, 33],
      ['COMP', 'Computer', 'Core', 100, 33],
      ['IT', 'Information Technology', 'Elective', 100, 33],
      ['GK', 'General Knowledge', 'Co-Scholastic', 50, 17],
      ['DRAW', 'Drawing', 'Co-Scholastic', 50, 17],
      ['PUN', 'Punjabi', 'Language', 100, 33],
      ['URDU', 'Urdu', 'Language', 100, 33],
      ['SAN', 'Sanskrit', 'Language', 100, 33],
      ['PUS', 'P/U/S', 'Language', 100, 33],
      ['PE', 'Physical Education', 'Core', 100, 33],
      ['PHY', 'Physics', 'Core', 100, 33],
      ['CHEM', 'Chemistry', 'Core', 100, 33],
      ['BIO', 'Biology', 'Core', 100, 33],
      ['ACC', 'Accountancy', 'Core', 100, 33],
      ['BST', 'Business Studies', 'Core', 100, 33],
      ['ECO', 'Economics', 'Core', 100, 33],
      ['HIST', 'History', 'Core', 100, 33],
      ['POL', 'Political Science', 'Core', 100, 33],
      ['SOC', 'Sociology', 'Core', 100, 33]
    ];
    const insertSubject = db.prepare(`
      INSERT INTO subjects (code, name, subject_type, default_max_marks, default_passing_marks)
      VALUES (?, ?, ?, ?, ?)
    `);
    const subjectMap = new Map<string, number>();
    for (const row of subjectSeeds) {
      const res = insertSubject.run(...row);
      subjectMap.set(row[0], Number(res.lastInsertRowid));
    }

    // 9. Class-Subject Allocations (Middle/Secondary VI-X, XI Streams, Primary)
    const insertAlloc = db.prepare(`
      INSERT INTO class_subject_allocations (
        session_id, class_id, section_id, subject_id, teacher_id,
        max_marks, passing_marks, periods_per_week, is_optional, lab_type, applicable_exams
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'ALL')
    `);

    const allocateList = (
      clsCode: string,
      items: Array<[string, string, number, number, number, number?, string?]>
    ) => {
      const cId = classMap.get(clsCode)!;
      for (const [subCode, tchCode, maxM, passM, periods, isOpt = 0, labType = 'none'] of items) {
        insertAlloc.run(
          sessionId,
          cId,
          subjectMap.get(subCode)!,
          teacherMap.get(tchCode)!,
          maxM,
          passM,
          periods,
          isOpt,
          labType
        );
      }
    };

    const middleSubjects: Array<[string, string, number, number, number, number, string]> = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
      ['MATH', 'TCH-001', 100, 33, 7, 0, 'maths_lab'],
      ['SCI', 'TCH-004', 100, 33, 6, 0, 'science_lab'],
      ['SST', 'TCH-005', 100, 33, 5, 0, 'none'],
      ['COMP', 'TCH-006', 100, 33, 4, 0, 'computer_lab'],
      ['GK', 'TCH-015', 50, 17, 2, 0, 'library'],
      ['DRAW', 'TCH-013', 50, 17, 2, 0, 'none'],
      ['PUS', 'TCH-007', 100, 33, 3, 1, 'none']
    ];
    for (const c of ['VI', 'VII', 'VIII']) {
      allocateList(c, middleSubjects);
    }

    const secondarySubjects: Array<[string, string, number, number, number, number, string]> = [
      ['ENG', 'TCH-002', 100, 33, 7, 0, 'none'],
      ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
      ['MATH', 'TCH-001', 100, 33, 7, 0, 'maths_lab'],
      ['SCI', 'TCH-004', 100, 33, 7, 0, 'science_lab'],
      ['SST', 'TCH-005', 100, 33, 6, 0, 'none'],
      ['IT', 'TCH-006', 100, 33, 5, 0, 'computer_lab']
    ];
    for (const c of ['IX', 'X']) {
      allocateList(c, secondarySubjects);
    }

    const seniorScienceSubjects: Array<[string, string, number, number, number, number, string]> = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['PHY', 'TCH-004', 100, 33, 7, 0, 'science_lab'],
      ['CHEM', 'TCH-009', 100, 33, 7, 0, 'science_lab'],
      ['MATH', 'TCH-001', 100, 33, 7, 1, 'maths_lab'],
      ['BIO', 'TCH-008', 100, 33, 7, 1, 'science_lab']
    ];
    for (const c of ['XI-SCI', 'XII-SCI']) {
      allocateList(c, seniorScienceSubjects);
    }

    const seniorCommerceSubjects: Array<[string, string, number, number, number, number, string]> = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['ACC', 'TCH-010', 100, 33, 7, 0, 'none'],
      ['BST', 'TCH-010', 100, 33, 7, 0, 'none'],
      ['ECO', 'TCH-011', 100, 33, 7, 0, 'none']
    ];
    for (const c of ['XI-COM', 'XII-COM']) {
      allocateList(c, seniorCommerceSubjects);
    }

    const seniorHumanitiesSubjects: Array<[string, string, number, number, number, number, string]> = [
      ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
      ['PE', 'TCH-012', 100, 33, 5, 0, 'none'],
      ['POL', 'TCH-014', 100, 33, 7, 0, 'none'],
      ['SOC', 'TCH-014', 100, 33, 7, 0, 'none'],
      ['HIST', 'TCH-005', 100, 33, 7, 0, 'none']
    ];
    for (const c of ['XI-HUM', 'XII-HUM']) {
      allocateList(c, seniorHumanitiesSubjects);
    }
    for (const c of ['I', 'II', 'III', 'IV', 'V']) {
      allocateList(c, [
        ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
        ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
        ['MATH', 'TCH-001', 100, 33, 6, 0, 'none'],
        ['GK', 'TCH-015', 50, 17, 3, 0, 'library'],
        ['DRAW', 'TCH-013', 50, 17, 3, 0, 'none']
      ]);
    }
    for (const c of ['NUR', 'LKG', 'UKG']) {
      allocateList(c, [
        ['ENG', 'TCH-002', 100, 33, 6, 0, 'none'],
        ['HIN', 'TCH-003', 100, 33, 6, 0, 'none'],
        ['MATH', 'TCH-001', 100, 33, 6, 0, 'none'],
        ['DRAW', 'TCH-013', 50, 17, 4, 0, 'none']
      ]);
    }

    // 10. Masters Meta (Categories, Houses, Payment Modes, Co-Scholastic Areas, Result Codes)
    const metaEntries: Array<[string, string, string]> = [
      ['category', 'General', 'GEN'],
      ['category', 'OBC', 'OBC'],
      ['category', 'SC', 'SC'],
      ['category', 'ST', 'ST'],
      ['category', 'EWS', 'EWS'],
      ['house', 'Sahibzada Ajit Singh House', 'AJIT'],
      ['house', 'Sahibzada Jujhar Singh House', 'JUJHAR'],
      ['house', 'Sahibzada Zorawar Singh House', 'ZORAWAR'],
      ['house', 'Sahibzada Fateh Singh House', 'FATEH'],
      ['payment_mode', 'Cash', 'CASH'],
      ['payment_mode', 'UPI', 'UPI'],
      ['payment_mode', 'Bank Transfer', 'BANK'],
      ['payment_mode', 'Cheque', 'CHQ'],
      ['payment_mode', 'Online Payment', 'ONLINE'],
      ['co_scholastic', 'Physical Education', 'PE'],
      ['co_scholastic', 'Discipline', 'DISC'],
      ['co_scholastic', 'Work Education', 'WORK'],
      ['co_scholastic', 'Art & Moral Values', 'ART'],
      ['result_code', 'AB', 'Absent'],
      ['result_code', 'EX', 'Exempted'],
      ['result_code', 'NA', 'Not Applicable']
    ];
    const insertMeta = db.prepare('INSERT INTO masters_meta (master_type, name, code) VALUES (?, ?, ?)');
    for (const [mType, mName, mCode] of metaEntries) {
      insertMeta.run(mType, mName, mCode);
    }

    // 11. Exam Types:
    // Regular (Nur–IX & XI): UT-I (20, 10%), Half Yearly (80, 40%), UT-II (20, 10%), Annual (80, 40%) = 100%
    // Board (Class X & XII): UT-I (20, 10%), Half Yearly (80, 40%), Preboard I (80 Th + 20 Pr = 100, 10%), Preboard II (80 Th + 20 Pr = 100, 40%) = 100%
    const examSeeds: Array<[string, string, string, number, number, number, number, string]> = [
      ['UT-I', 'UT1', '2026-07-20', 20, 7, 10, 1, 'ALL'],
      ['Half Yearly', 'HY', '2026-09-21', 80, 27, 40, 2, 'ALL'],
      ['UT-II', 'UT2', '2026-12-07', 20, 7, 10, 3, 'NON_BOARD'],
      ['Annual', 'ANN', '2027-02-22', 80, 27, 40, 4, 'NON_BOARD'],
      ['Preboard I', 'PB1', '2026-12-07', 100, 33, 10, 5, 'BOARD_10_12'],
      ['Preboard II', 'PB2', '2027-01-25', 100, 33, 40, 6, 'BOARD_10_12'],
    ];
    const insertExam = db.prepare(`
      INSERT INTO exam_types (session_id, name, code, exam_date, max_marks, passing_marks, weightage, sort_order, applicable_classes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const examMap = new Map<string, number>();
    for (const [eName, eCode, eDate, maxM, passM, weight, sortOrd, scope] of examSeeds) {
      const res = insertExam.run(sessionId, eName, eCode, eDate, maxM, passM, weight, sortOrd, scope);
      examMap.set(eCode, Number(res.lastInsertRowid));
    }

    // 12. Grading Rules (CBSE style)
    const gradingSeeds: Array<[string, number, number, number, string]> = [
      ['A1', 91, 100, 10, 'Outstanding'],
      ['A2', 81, 90.99, 9, 'Excellent'],
      ['B1', 71, 80.99, 8, 'Very Good'],
      ['B2', 61, 70.99, 7, 'Good'],
      ['C1', 51, 60.99, 6, 'Above Average'],
      ['C2', 41, 50.99, 5, 'Average'],
      ['D', 33, 40.99, 4, 'Pass'],
      ['E', 0, 32.99, 0, 'Needs Improvement']
    ];
    const insertGrade = db.prepare(`
      INSERT INTO grading_rules (grade, min_percentage, max_percentage, grade_point, remarks)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const g of gradingSeeds) {
      insertGrade.run(...g);
    }

    const getAllocationsForClass = db.prepare(`
      SELECT subject_id, max_marks FROM class_subject_allocations WHERE session_id = ? AND class_id = ?
    `);

    // 16. Fee Heads & Class-wise Fee Structure
    const feeHeadsSeed: Array<[string, string, 'Monthly' | 'Annual' | 'One-Time']> = [
      ['Tuition Fee', 'TUI', 'Monthly'],
      ['Computer Lab Fee', 'COMP', 'Monthly'],
      ['Transport Fee', 'TRANS', 'Monthly'],
      ['Annual Development Charges', 'ANN', 'Annual'],
      ['Examination Fee', 'EXAM', 'Annual'],
      ['Admission Fee', 'ADM', 'One-Time'],
      ['Late Fee', 'LATE', 'One-Time']
    ];
    const insertFeeHead = db.prepare('INSERT INTO fee_heads (name, code, frequency) VALUES (?, ?, ?)');
    const feeHeadMap = new Map<string, number>();
    for (const fh of feeHeadsSeed) {
      const res = insertFeeHead.run(...fh);
      feeHeadMap.set(fh[1], Number(res.lastInsertRowid));
    }

    const insertFeeStruct = db.prepare('INSERT INTO fee_structure (session_id, class_id, fee_head_id, amount) VALUES (?, ?, ?, ?)');
    for (const [, code, , order] of classSeeds) {
      const cId = classMap.get(code)!;
      const baseTuition = order <= 3 ? 1100 : order <= 8 ? 1400 : order <= 11 ? 1750 : order <= 13 ? 2100 : 2600;
      insertFeeStruct.run(sessionId, cId, feeHeadMap.get('TUI')!, baseTuition);
      insertFeeStruct.run(sessionId, cId, feeHeadMap.get('COMP')!, order >= 6 ? 300 : 150);
      insertFeeStruct.run(sessionId, cId, feeHeadMap.get('ANN')!, 2500);
      insertFeeStruct.run(sessionId, cId, feeHeadMap.get('EXAM')!, order >= 9 ? 1200 : 800);
    }

    // 17. Accounting Chart of Accounts & Opening Balances
    const accountsSeed: Array<[string, string, string, number, number]> = [
      ['1001', 'Cash in Hand', 'Asset', 45000, 1],
      ['1002', 'HDFC Bank Pilibhit A/c', 'Asset', 385000, 1],
      ['4001', 'Tuition & Academic Fee Income', 'Income', 0, 0],
      ['4002', 'Admission & Annual Fee Income', 'Income', 0, 0],
      ['4003', 'Donation & Grant Income', 'Income', 0, 0],
      ['4004', 'Other Miscellaneous Income', 'Income', 0, 0],
      ['5001', 'Staff Salary Expense', 'Expense', 0, 0],
      ['5002', 'Electricity & Generator Expense', 'Expense', 0, 0],
      ['5003', 'Campus Maintenance Expense', 'Expense', 0, 0],
      ['5004', 'Stationery & Printing Expense', 'Expense', 0, 0],
      ['5005', 'Other Administrative Expenses', 'Expense', 0, 0]
    ];
    const insertAccount = db.prepare(`
      INSERT INTO accounting_accounts (code, name, account_type, opening_balance, is_cash_or_bank)
      VALUES (?, ?, ?, ?, ?)
    `);
    const acctMap = new Map<string, number>();
    for (const row of accountsSeed) {
      const res = insertAccount.run(...row);
      acctMap.set(row[0], Number(res.lastInsertRowid));
    }

    // 18-19. No demo students, demo receipts, or demo remedial records seeded on fresh setup.

    // 20. Seed Notifications
    db.prepare(`
      INSERT INTO notifications (session_id, title, message, category, priority) VALUES
      (?, 'UT-II Examination Schedule Published', 'Unit Test II commences from 07 Dec 2026. Ensure marks entry and seating plans are finalized.', 'Examination', 'High'),
      (?, 'Half Yearly Marks Lock Review', 'Principal approval pending for final Half Yearly Result lock across Classes VI–XI.', 'Principal', 'High'),
      (?, 'Quarterly Fee Dues Reminder', 'Fee defaulter notices ready for students with pending Q3 installments.', 'Finance', 'Normal')
    `).run(sessionId, sessionId, sessionId);

    // 21. Seed Exam Schedule Dates for Admit Cards
    const insertSched = db.prepare(`
      INSERT OR IGNORE INTO exam_schedules (session_id, exam_id, class_id, subject_id, exam_date, reporting_time, exam_time)
      VALUES (?, ?, ?, ?, ?, '08:30 AM', '09:00 AM - 12:00 PM')
    `);
    const ut2Id = examMap.get('UT2')!;
    const examDates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15'];
    for (const clsCode of ['VI', 'VII', 'VIII', 'IX', 'X', 'XI-SCI', 'XI-COM', 'XI-HUM', 'XII-SCI', 'XII-COM', 'XII-HUM']) {
      const cId = classMap.get(clsCode);
      if (!cId) continue;
      const allocs = getAllocationsForClass.all(sessionId, cId) as Array<{ subject_id: number }>;
      allocs.forEach((a, idx) => {
        insertSched.run(sessionId, ut2Id, cId, a.subject_id, examDates[idx % examDates.length]);
      });
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
