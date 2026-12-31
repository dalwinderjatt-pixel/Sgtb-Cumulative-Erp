import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type { ErpStoragePaths } from '../db/paths.ts';
import { computeFileSha256 } from '../db/schema.ts';
import type { CoreService } from './coreService.ts';

export class OperationsService {
  private db: DatabaseSync;
  private paths: ErpStoragePaths;
  private core: CoreService;

  constructor(db: DatabaseSync, paths: ErpStoragePaths, core: CoreService) {
    this.db = db;
    this.paths = paths;
    this.core = core;
  }

  // ---- FEES MANAGEMENT ----
  saveFeeHead(payload: { id?: number; name: string; code: string; frequency: string; isActive?: number }, user: string) {
    if (payload.id) {
      this.db
        .prepare('UPDATE fee_heads SET name=?, code=?, frequency=?, is_active=? WHERE id=?')
        .run(payload.name, payload.code, payload.frequency, payload.isActive ?? 1, payload.id);
    } else {
      this.db
        .prepare('INSERT INTO fee_heads (name, code, frequency, is_active) VALUES (?, ?, ?, 1)')
        .run(payload.name, payload.code, payload.frequency);
    }
    this.core.logAudit('Fees', 'SAVE_FEE_HEAD', payload.code, `Saved fee head ${payload.name}`, user);
  }

  getFeeStructure(sessionId: number) {
    return this.db
      .prepare(
        `SELECT fs.id, fs.session_id AS sessionId, fs.class_id AS classId, c.name AS className,
                fs.fee_head_id AS feeHeadId, fh.name AS feeHeadName, fh.frequency, fs.amount, fs.is_active AS isActive
         FROM fee_structure fs
         JOIN classes c ON c.id = fs.class_id
         JOIN fee_heads fh ON fh.id = fs.fee_head_id
         WHERE fs.session_id = ? AND c.is_active = 1
         ORDER BY c.sort_order, fh.id`
      )
      .all(sessionId);
  }

  saveFeeStructureItem(payload: { sessionId: number; classId: number; feeHeadId: number; amount: number; isActive?: number }, user: string) {
    if (payload.amount < 0) throw new Error('Fee amount cannot be negative.');
    this.db
      .prepare(
        `INSERT INTO fee_structure (session_id, class_id, fee_head_id, amount, is_active)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(session_id, class_id, fee_head_id) DO UPDATE SET
           amount = excluded.amount, is_active = excluded.is_active`
      )
      .run(payload.sessionId, payload.classId, payload.feeHeadId, payload.amount, payload.isActive ?? 1);
    this.core.logAudit('Fees', 'SAVE_FEE_STRUCTURE', `${payload.classId}-${payload.feeHeadId}`, `Set amount ₹${payload.amount}`, user);
  }

  getStudentFeeSummary(sessionId: number, classId?: number, sectionId?: number) {
    let sql = `
      SELECT s.id AS studentId, s.student_code AS studentCode, s.roll_no AS rollNo, s.name AS studentName,
             s.father_name AS fatherName, s.parent_mobile AS parentMobile,
             s.class_id AS classId, s.section_id AS sectionId, c.name AS className, sec.name AS sectionName,
             COALESCE((
               SELECT SUM(CASE WHEN fh.frequency = 'Monthly' THEN fs.amount * 9 ELSE fs.amount END)
               FROM fee_structure fs
               JOIN fee_heads fh ON fh.id = fs.fee_head_id
               WHERE fs.session_id = s.session_id AND fs.class_id = s.class_id AND fs.is_active = 1
             ), 0) AS expectedTotal,
             COALESCE((
               SELECT SUM(ft.net_paid)
               FROM fee_transactions ft
               WHERE ft.session_id = s.session_id AND ft.student_id = s.id AND ft.status = 'Posted'
             ), 0) AS totalPaid,
             COALESCE((
               SELECT SUM(ft.discount_amount)
               FROM fee_transactions ft
               WHERE ft.session_id = s.session_id AND ft.student_id = s.id AND ft.status = 'Posted'
             ), 0) AS totalDiscount,
             (
               SELECT MAX(ft.payment_date)
               FROM fee_transactions ft
               WHERE ft.session_id = s.session_id AND ft.student_id = s.id AND ft.status = 'Posted'
             ) AS lastPaymentDate,
             (
               SELECT ft.receipt_no
               FROM fee_transactions ft
               WHERE ft.session_id = s.session_id AND ft.student_id = s.id AND ft.status = 'Posted'
               ORDER BY ft.id DESC LIMIT 1
             ) AS latestReceiptNo,
             (
               SELECT ft.id
               FROM fee_transactions ft
               WHERE ft.session_id = s.session_id AND ft.student_id = s.id AND ft.status = 'Posted'
               ORDER BY ft.id DESC LIMIT 1
             ) AS latestTransactionId
      FROM students s
      JOIN classes c ON c.id = s.class_id
      JOIN sections sec ON sec.id = s.section_id
      WHERE s.session_id = ? AND s.status = 'Active'
    `;
    const params: any[] = [sessionId];
    if (classId) {
      sql += ' AND s.class_id = ?';
      params.push(classId);
    }
    if (sectionId) {
      sql += ' AND s.section_id = ?';
      params.push(sectionId);
    }
    sql += ' ORDER BY c.sort_order, sec.name, s.roll_no';
    const rows = this.db.prepare(sql).all(...params) as any[];
    return rows.map((r) => ({
      ...r,
      balanceDue: Math.max(0, Number(r.expectedTotal) - Number(r.totalPaid) - Number(r.totalDiscount)),
    }));
  }

  listFeeTransactions(sessionId: number, studentId?: number) {
    let sql = `
      SELECT ft.id, ft.receipt_no AS receiptNo, ft.session_id AS sessionId, ft.student_id AS studentId,
             s.name AS studentName, s.student_code AS studentCode, s.father_name AS fatherName,
             s.roll_no AS rollNo, s.class_id AS classId, s.section_id AS sectionId, c.name AS className, sec.name AS sectionName,
             ft.payment_date AS paymentDate, ft.payment_mode AS paymentMode,
             ft.gross_amount AS grossAmount, ft.discount_amount AS discountAmount,
             ft.late_fee_amount AS lateFeeAmount, ft.net_paid AS netPaid,
             ft.month_label AS monthLabel, ft.reference_no AS referenceNo, ft.remarks,
             ft.status, ft.cancelled_reason AS cancelledReason, ft.created_by AS createdBy, ft.created_at AS createdAt
      FROM fee_transactions ft
      JOIN students s ON s.id = ft.student_id
      JOIN classes c ON c.id = s.class_id
      JOIN sections sec ON sec.id = s.section_id
      WHERE ft.session_id = ?
    `;
    const params: any[] = [sessionId];
    if (studentId) {
      sql += ' AND ft.student_id = ?';
      params.push(studentId);
    }
    sql += ' ORDER BY ft.id DESC';
    const txns = this.db.prepare(sql).all(...params) as any[];

    const itemsRows = this.db
      .prepare(
        `SELECT fti.transaction_id AS transactionId, fti.fee_head_id AS feeHeadId,
                fh.name AS feeHeadName, fti.amount
         FROM fee_transaction_items fti
         JOIN fee_heads fh ON fh.id = fti.fee_head_id
         JOIN fee_transactions ft ON ft.id = fti.transaction_id
         WHERE ft.session_id = ?
         ORDER BY fti.id ASC`
      )
      .all(sessionId) as Array<{ transactionId: number; feeHeadId: number; feeHeadName: string; amount: number }>;

    const itemsByTxn = new Map<number, Array<{ feeHeadId: number; feeHeadName: string; amount: number }>>();
    for (const it of itemsRows) {
      const arr = itemsByTxn.get(it.transactionId) || [];
      arr.push({ feeHeadId: it.feeHeadId, feeHeadName: it.feeHeadName, amount: Number(it.amount) });
      itemsByTxn.set(it.transactionId, arr);
    }

    return txns.map((t) => ({
      ...t,
      items: itemsByTxn.get(t.id) || [],
    }));
  }

  collectFee(
    payload: {
      sessionId: number;
      studentId: number;
      paymentDate: string;
      paymentMode: string;
      discountAmount: number;
      lateFeeAmount: number;
      monthLabel: string;
      referenceNo?: string;
      remarks?: string;
      items: Array<{ feeHeadId: number; amount: number }>;
    },
    user: string
  ) {
    const stu = this.core.getStudentById(payload.studentId);
    if (!stu) throw new Error('Student not found.');
    const gross = payload.items.reduce((s, i) => s + Number(i.amount || 0), 0);
    if (gross <= 0) throw new Error('Fee amount must be greater than zero.');
    const netPaid = Math.max(0, gross + Number(payload.lateFeeAmount || 0) - Number(payload.discountAmount || 0));

    const maxIdRow = this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM fee_transactions').get() as { m: number };
    const receiptNo = `RCP-2026-${1001 + Number(maxIdRow.m)}`;

    this.db.exec('BEGIN TRANSACTION;');
    try {
      const txnRes = this.db
        .prepare(
          `INSERT INTO fee_transactions (
             receipt_no, session_id, student_id, payment_date, payment_mode,
             gross_amount, discount_amount, late_fee_amount, net_paid,
             month_label, reference_no, remarks, status, created_by
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Posted', ?)`
        )
        .run(
          receiptNo,
          payload.sessionId,
          payload.studentId,
          payload.paymentDate,
          payload.paymentMode,
          gross,
          payload.discountAmount || 0,
          payload.lateFeeAmount || 0,
          netPaid,
          payload.monthLabel || 'Monthly Fee',
          payload.referenceNo || '',
          payload.remarks || '',
          user
        );
      const txnId = Number(txnRes.lastInsertRowid);
      const itemStmt = this.db.prepare('INSERT INTO fee_transaction_items (transaction_id, fee_head_id, amount) VALUES (?, ?, ?)');
      for (const it of payload.items) {
        if (it.amount > 0) itemStmt.run(txnId, it.feeHeadId, it.amount);
      }

      // Post balanced double-entry receipt voucher automatically
      const cashAcct = this.db
        .prepare(
          payload.paymentMode === 'Cash'
            ? "SELECT id FROM accounting_accounts WHERE code = '1001' LIMIT 1"
            : "SELECT id FROM accounting_accounts WHERE code = '1002' LIMIT 1"
        )
        .get() as { id: number } | undefined;
      const incomeAcct = this.db
        .prepare("SELECT id FROM accounting_accounts WHERE code = '4001' LIMIT 1")
        .get() as { id: number } | undefined;

      if (cashAcct && incomeAcct && netPaid > 0) {
        const jCnt = (this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM journal_entries').get() as { m: number }).m;
        const vNo = `RV-2026-${String(Number(jCnt) + 1).padStart(4, '0')}`;
        const jRes = this.db
          .prepare(
            `INSERT INTO journal_entries (voucher_no, voucher_type, entry_date, narration, total_debit, total_credit, created_by)
             VALUES (?, 'Receipt', ?, ?, ?, ?, ?)`
          )
          .run(vNo, payload.paymentDate, `Fee Receipt ${receiptNo} — ${stu.name} (${stu.className})`, netPaid, netPaid, user);
        const jId = Number(jRes.lastInsertRowid);
        this.db.prepare('INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_narration) VALUES (?, ?, ?, 0, ?)').run(
          jId, cashAcct.id, netPaid, `${payload.paymentMode} receipt`
        );
        this.db.prepare('INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_narration) VALUES (?, ?, 0, ?, ?)').run(
          jId, incomeAcct.id, netPaid, `Student Fee (${receiptNo})`
        );
      }

      this.db.exec('COMMIT;');
      this.core.logAudit('Fees', 'COLLECT_FEE', receiptNo, `Collected ₹${netPaid} from ${stu.name}`, user);
      return { id: txnId, receiptNo, netPaid };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  cancelOrRefundFee(payload: { transactionId: number; action: 'Cancelled' | 'Refunded'; reason: string }, user: string) {
    if (!payload.reason?.trim()) throw new Error('Authorization reason is required for fee cancellation or refund.');
    const txn = this.db.prepare('SELECT * FROM fee_transactions WHERE id = ?').get(payload.transactionId) as any;
    if (!txn) throw new Error('Transaction not found.');
    if (txn.status !== 'Posted') throw new Error('Only posted receipts can be cancelled or refunded.');

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare('UPDATE fee_transactions SET status = ?, cancelled_reason = ? WHERE id = ?')
        .run(payload.action, `${payload.reason} (by ${user})`, payload.transactionId);

      // Post reversing journal entry
      const cashAcct = this.db
        .prepare(
          txn.payment_mode === 'Cash'
            ? "SELECT id FROM accounting_accounts WHERE code = '1001' LIMIT 1"
            : "SELECT id FROM accounting_accounts WHERE code = '1002' LIMIT 1"
        )
        .get() as { id: number } | undefined;
      const incomeAcct = this.db.prepare("SELECT id FROM accounting_accounts WHERE code = '4001' LIMIT 1").get() as { id: number } | undefined;
      if (cashAcct && incomeAcct && txn.net_paid > 0) {
        const jCnt = (this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM journal_entries').get() as { m: number }).m;
        const vNo = `JV-REV-${String(Number(jCnt) + 1).padStart(4, '0')}`;
        const jRes = this.db
          .prepare(
            `INSERT INTO journal_entries (voucher_no, voucher_type, entry_date, narration, total_debit, total_credit, created_by)
             VALUES (?, 'Journal', ?, ?, ?, ?, ?)`
          )
          .run(vNo, new Date().toISOString().slice(0, 10), `Reversal (${payload.action}) of ${txn.receipt_no}: ${payload.reason}`, txn.net_paid, txn.net_paid, user);
        const jId = Number(jRes.lastInsertRowid);
        this.db.prepare('INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_narration) VALUES (?, ?, ?, 0, ?)').run(
          jId, incomeAcct.id, txn.net_paid, 'Fee reversal'
        );
        this.db.prepare('INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_narration) VALUES (?, ?, 0, ?, ?)').run(
          jId, cashAcct.id, txn.net_paid, 'Fee refund/cancellation'
        );
      }

      this.db.exec('COMMIT;');
      this.core.logAudit('Fees', payload.action.toUpperCase(), txn.receipt_no, payload.reason, user);
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  getExamEligibilityList(sessionId: number, examId: number, classId?: number) {
    const feeSummaries = this.getStudentFeeSummary(sessionId, classId);
    const overrides = this.db
      .prepare('SELECT student_id AS studentId, is_approved AS isApproved, reason, approved_by AS approvedBy FROM exam_eligibility_overrides WHERE session_id = ? AND exam_id = ?')
      .all(sessionId, examId) as Array<{ studentId: number; isApproved: number; reason: string; approvedBy: string }>;

    const ovMap = new Map<number, typeof overrides[0]>();
    for (const o of overrides) ovMap.set(o.studentId, o);

    return feeSummaries.map((s) => {
      const ov = ovMap.get(s.studentId);
      const isDefaulter = s.balanceDue > 0;
      const eligible = !isDefaulter || Boolean(ov?.isApproved);
      const blockReason = isDefaulter && !ov?.isApproved
        ? `Pending fee balance of ₹${s.balanceDue.toLocaleString('en-IN')}`
        : ov?.isApproved
        ? `Approved override by ${ov.approvedBy}: ${ov.reason}`
        : 'Cleared';

      return {
        ...s,
        isDefaulter,
        overrideApproved: Boolean(ov?.isApproved),
        eligible,
        statusReason: blockReason,
      };
    });
  }

  approveExamEligibilityOverride(
    payload: { sessionId: number; examId: number; studentId: number; dueAmount: number; isApproved: boolean; reason: string },
    user: string
  ) {
    this.db
      .prepare(
        `INSERT INTO exam_eligibility_overrides (session_id, exam_id, student_id, due_amount, is_approved, reason, approved_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, exam_id, student_id) DO UPDATE SET
           is_approved = excluded.is_approved, reason = excluded.reason, approved_by = excluded.approved_by, approved_at = datetime('now')`
      )
      .run(payload.sessionId, payload.examId, payload.studentId, payload.dueAmount, payload.isApproved ? 1 : 0, payload.reason || 'Principal Approval', user);
    this.core.logAudit('Fees', 'EXAM_ELIGIBILITY_OVERRIDE', String(payload.studentId), `${payload.isApproved ? 'Approved' : 'Revoked'}: ${payload.reason}`, user);
  }

  // ---- DOUBLE-ENTRY ACCOUNTING ----
  saveAccount(payload: { id?: number; code: string; name: string; accountType: string; openingBalance: number; isCashOrBank: number; isActive?: number }, user: string) {
    if (payload.id) {
      this.db
        .prepare('UPDATE accounting_accounts SET code=?, name=?, account_type=?, opening_balance=?, is_cash_or_bank=?, is_active=? WHERE id=?')
        .run(payload.code, payload.name, payload.accountType, payload.openingBalance, payload.isCashOrBank ? 1 : 0, payload.isActive ?? 1, payload.id);
    } else {
      this.db
        .prepare('INSERT INTO accounting_accounts (code, name, account_type, opening_balance, is_cash_or_bank, is_active) VALUES (?, ?, ?, ?, ?, 1)')
        .run(payload.code, payload.name, payload.accountType, payload.openingBalance, payload.isCashOrBank ? 1 : 0);
    }
    this.core.logAudit('Accounting', 'SAVE_ACCOUNT', payload.code, `Saved account ${payload.name}`, user);
  }

  postJournalEntry(
    payload: {
      voucherType: 'Receipt' | 'Payment' | 'Journal' | 'Contra';
      entryDate: string;
      narration: string;
      lines: Array<{ accountId: number; debit: number; credit: number; lineNarration?: string }>;
    },
    user: string
  ) {
    if (!payload.narration?.trim()) throw new Error('Narration is required for every voucher.');
    if (!payload.lines || payload.lines.length < 2) throw new Error('A journal entry requires at least 2 balanced lines.');

    const totalDebit = Number(payload.lines.reduce((s, l) => s + Number(l.debit || 0), 0).toFixed(2));
    const totalCredit = Number(payload.lines.reduce((s, l) => s + Number(l.credit || 0), 0).toFixed(2));
    if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new Error(`Unbalanced voucher rejected: Total Debit (₹${totalDebit}) must equal Total Credit (₹${totalCredit}).`);
    }

    const prefix = payload.voucherType === 'Receipt' ? 'RV' : payload.voucherType === 'Payment' ? 'PV' : payload.voucherType === 'Contra' ? 'CV' : 'JV';
    const mRow = this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM journal_entries').get() as { m: number };
    const voucherNo = `${prefix}-2026-${String(Number(mRow.m) + 1).padStart(4, '0')}`;

    this.db.exec('BEGIN TRANSACTION;');
    try {
      const res = this.db
        .prepare(
          `INSERT INTO journal_entries (voucher_no, voucher_type, entry_date, narration, total_debit, total_credit, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(voucherNo, payload.voucherType, payload.entryDate, payload.narration.trim(), totalDebit, totalCredit, user);
      const jId = Number(res.lastInsertRowid);
      const lStmt = this.db.prepare('INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_narration) VALUES (?, ?, ?, ?, ?)');
      for (const line of payload.lines) {
        if (line.debit > 0 || line.credit > 0) {
          lStmt.run(jId, line.accountId, Number(line.debit || 0), Number(line.credit || 0), line.lineNarration || '');
        }
      }
      this.db.exec('COMMIT;');
      this.core.logAudit('Accounting', 'POST_VOUCHER', voucherNo, `${payload.voucherType}: ${payload.narration}`, user);
      return { id: jId, voucherNo };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  getAccountingReports(filters: { fromDate?: string; toDate?: string; accountId?: number }) {
    const fromD = filters.fromDate || '2026-04-01';
    const toD = filters.toDate || '2027-03-31';

    const daybook = this.db
      .prepare(
        `SELECT je.id AS journalId, je.voucher_no AS voucherNo, je.voucher_type AS voucherType,
                je.entry_date AS entryDate, je.narration, je.created_by AS createdBy,
                jl.account_id AS accountId, a.code AS accountCode, a.name AS accountName,
                jl.debit, jl.credit
         FROM journal_entries je
         JOIN journal_lines jl ON jl.journal_id = je.id
         JOIN accounting_accounts a ON a.id = jl.account_id
         WHERE je.entry_date BETWEEN ? AND ?
         ORDER BY je.entry_date DESC, je.id DESC, jl.id ASC`
      )
      .all(fromD, toD);

    // Cashbook (all Cash & Bank accounts)
    const cashAccounts = this.db
      .prepare('SELECT id, code, name, opening_balance AS openingBalance FROM accounting_accounts WHERE is_cash_or_bank = 1 AND is_active = 1')
      .all() as Array<{ id: number; code: string; name: string; openingBalance: number }>;

    const cashOpening = cashAccounts.reduce((s, c) => s + Number(c.openingBalance), 0);
    const cashTxns = this.db
      .prepare(
        `SELECT je.entry_date AS entryDate, je.voucher_no AS voucherNo, je.voucher_type AS voucherType,
                je.narration, a.name AS accountName, jl.debit AS receiptAmount, jl.credit AS paymentAmount
         FROM journal_lines jl
         JOIN journal_entries je ON je.id = jl.journal_id
         JOIN accounting_accounts a ON a.id = jl.account_id
         WHERE a.is_cash_or_bank = 1 AND je.entry_date BETWEEN ? AND ?
         ORDER BY je.entry_date ASC, je.id ASC`
      )
      .all(fromD, toD) as any[];

    let runningCash = cashOpening;
    const cashbookRows = cashTxns.map((t) => {
      runningCash += Number(t.receiptAmount) - Number(t.paymentAmount);
      return { ...t, balance: Number(runningCash.toFixed(2)) };
    });

    // Trial Balance & Income/Expense Statement
    const trialBalance = this.db
      .prepare(
        `SELECT a.id AS accountId, a.code, a.name, a.account_type AS accountType, a.opening_balance AS openingBalance,
                COALESCE(SUM(jl.debit), 0) AS totalDebit,
                COALESCE(SUM(jl.credit), 0) AS totalCredit
         FROM accounting_accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id
         LEFT JOIN journal_entries je ON je.id = jl.journal_id AND je.entry_date BETWEEN ? AND ?
         WHERE a.is_active = 1
         GROUP BY a.id
         ORDER BY a.code`
      )
      .all(fromD, toD) as any[];

    const trialFormatted = trialBalance.map((tb) => {
      const net =
        tb.accountType === 'Asset' || tb.accountType === 'Expense'
          ? Number(tb.openingBalance) + Number(tb.totalDebit) - Number(tb.totalCredit)
          : Number(tb.openingBalance) + Number(tb.totalCredit) - Number(tb.totalDebit);
      return { ...tb, closingBalance: Number(net.toFixed(2)) };
    });

    let ledgerRows: any[] = [];
    let ledgerAccount: any = null;
    if (filters.accountId) {
      ledgerAccount = trialFormatted.find((t) => t.accountId === filters.accountId) || null;
      ledgerRows = this.db
        .prepare(
          `SELECT je.entry_date AS entryDate, je.voucher_no AS voucherNo, je.voucher_type AS voucherType,
                  je.narration, jl.debit, jl.credit, jl.line_narration AS lineNarration
           FROM journal_lines jl
           JOIN journal_entries je ON je.id = jl.journal_id
           WHERE jl.account_id = ? AND je.entry_date BETWEEN ? AND ?
           ORDER BY je.entry_date ASC, je.id ASC`
        )
        .all(filters.accountId, fromD, toD);
    }

    const totalIncome = trialFormatted
      .filter((t) => t.accountType === 'Income')
      .reduce((s, t) => s + t.closingBalance, 0);
    const totalExpense = trialFormatted
      .filter((t) => t.accountType === 'Expense')
      .reduce((s, t) => s + t.closingBalance, 0);

    return {
      daybook,
      cashbook: {
        openingBalance: cashOpening,
        closingBalance: runningCash,
        rows: cashbookRows,
      },
      trialBalance: trialFormatted,
      incomeExpense: {
        incomes: trialFormatted.filter((t) => t.accountType === 'Income'),
        expenses: trialFormatted.filter((t) => t.accountType === 'Expense'),
        totalIncome,
        totalExpense,
        netSurplus: Number((totalIncome - totalExpense).toFixed(2)),
      },
      ledger: {
        account: ledgerAccount,
        rows: ledgerRows,
      },
    };
  }

  // ---- TIMETABLE MANAGEMENT & CONSTRAINT ENGINE ----
  getTimetable(sessionId: number, filters: { classId?: number; sectionId?: number; teacherId?: number; roomId?: number }) {
    let sql = `
      SELECT tt.id, tt.session_id AS sessionId, tt.class_id AS classId, c.name AS className,
             tt.section_id AS sectionId, sec.name AS sectionName, tt.day_of_week AS dayOfWeek,
             tt.period_no AS periodNo, tt.subject_id AS subjectId, sub.name AS subjectName,
             tt.teacher_id AS teacherId, t.name AS teacherName,
             tt.room_id AS roomId, r.room_number AS roomNumber, tt.slot_type AS slotType
      FROM timetable_slots tt
      JOIN classes c ON c.id = tt.class_id
      JOIN sections sec ON sec.id = tt.section_id
      LEFT JOIN subjects sub ON sub.id = tt.subject_id
      LEFT JOIN teachers t ON t.id = tt.teacher_id
      LEFT JOIN rooms r ON r.id = tt.room_id
      WHERE tt.session_id = ?
    `;
    const params: any[] = [sessionId];
    if (filters.classId) {
      sql += ' AND tt.class_id = ?';
      params.push(filters.classId);
    }
    if (filters.sectionId) {
      sql += ' AND tt.section_id = ?';
      params.push(filters.sectionId);
    }
    if (filters.teacherId) {
      sql += ' AND tt.teacher_id = ?';
      params.push(filters.teacherId);
    }
    if (filters.roomId) {
      sql += ' AND tt.room_id = ?';
      params.push(filters.roomId);
    }
    sql += ' ORDER BY tt.day_of_week, tt.period_no';
    const slots = this.db.prepare(sql).all(...params) as any[];
    const warnings = this.checkTimetableConflicts(sessionId);
    return { slots, warnings };
  }

  saveTimetableSlot(
    payload: {
      sessionId: number;
      classId: number;
      sectionId: number;
      dayOfWeek: number;
      periodNo: number;
      subjectId: number | null;
      teacherId: number | null;
      roomId: number | null;
      slotType: string;
    },
    user: string
  ) {
    // Hard check: no teacher double-booked in same day & period across another class-section
    if (payload.teacherId) {
      const conflict = this.db
        .prepare(
          `SELECT c.name AS className, sec.name AS sectionName
           FROM timetable_slots tt
           JOIN classes c ON c.id = tt.class_id
           JOIN sections sec ON sec.id = tt.section_id
           WHERE tt.session_id = ? AND tt.day_of_week = ? AND tt.period_no = ? AND tt.teacher_id = ?
             AND NOT (tt.class_id = ? AND tt.section_id = ?)`
        )
        .get(payload.sessionId, payload.dayOfWeek, payload.periodNo, payload.teacherId, payload.classId, payload.sectionId) as any;
      if (conflict) {
        throw new Error(`Teacher conflict: Already assigned to ${conflict.className}-${conflict.sectionName} on Day ${payload.dayOfWeek}, Period ${payload.periodNo}.`);
      }
    }

    this.db
      .prepare(
        `INSERT INTO timetable_slots (session_id, class_id, section_id, day_of_week, period_no, subject_id, teacher_id, room_id, slot_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, class_id, section_id, day_of_week, period_no) DO UPDATE SET
           subject_id = excluded.subject_id,
           teacher_id = excluded.teacher_id,
           room_id = excluded.room_id,
           slot_type = excluded.slot_type`
      )
      .run(
        payload.sessionId,
        payload.classId,
        payload.sectionId,
        payload.dayOfWeek,
        payload.periodNo,
        payload.subjectId ?? null,
        payload.teacherId ?? null,
        payload.roomId ?? null,
        payload.slotType || 'regular'
      );

    this.core.logAudit('Timetable', 'SAVE_SLOT', `${payload.classId}-${payload.sectionId}`, `Updated Day ${payload.dayOfWeek} P${payload.periodNo}`, user);
    return this.checkTimetableConflicts(payload.sessionId);
  }

  autoGenerateTimetable(sessionId: number, user: string) {
    // Generate conflict-free timetable for Classes VI-X & XI Streams (6 days x 7 periods)
    const targetSections = this.db
      .prepare(
        `SELECT sec.id AS sectionId, sec.class_id AS classId, sec.room_id AS roomId, c.code AS classCode, c.name AS className, sec.name AS sectionName
         FROM sections sec
         JOIN classes c ON c.id = sec.class_id
         WHERE sec.is_active = 1 AND c.is_active = 1 AND c.sort_order BETWEEN 9 AND 17
         ORDER BY c.sort_order, sec.name`
      )
      .all() as Array<{ sectionId: number; classId: number; roomId: number | null; classCode: string; className: string; sectionName: string }>;

    const teachers = this.db.prepare('SELECT id, name, max_periods_per_day AS maxPerDay FROM teachers WHERE is_active = 1').all() as any[];
    const peTeacher = this.db.prepare("SELECT id FROM teachers WHERE primary_subject = 'Physical Education' LIMIT 1").get() as { id: number } | undefined;
    const libRoom = this.db.prepare("SELECT id FROM rooms WHERE room_type = 'Library' LIMIT 1").get() as { id: number } | undefined;
    const sciLab = this.db.prepare("SELECT id FROM rooms WHERE room_type = 'Science Lab' LIMIT 1").get() as { id: number } | undefined;
    const compLab = this.db.prepare("SELECT id FROM rooms WHERE room_type = 'Computer Lab' LIMIT 1").get() as { id: number } | undefined;
    const mathLab = this.db.prepare("SELECT id FROM rooms WHERE room_type = 'Maths Lab' LIMIT 1").get() as { id: number } | undefined;

    const teacherBusy = new Set<string>(); // `${day}-${period}-${teacherId}`
    const teacherDayCount = new Map<string, number>(); // `${day}-${teacherId}`
    const getTeacherDayLoad = (d: number, tId: number) => teacherDayCount.get(`${d}-${tId}`) || 0;

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.prepare('DELETE FROM timetable_slots WHERE session_id = ?').run(sessionId);
      const insertSlot = this.db.prepare(`
        INSERT INTO timetable_slots (session_id, class_id, section_id, day_of_week, period_no, subject_id, teacher_id, room_id, slot_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const sec of targetSections) {
        const allocs = this.db
          .prepare(
            `SELECT a.subject_id AS subjectId, a.teacher_id AS teacherId, a.periods_per_week AS periodsPerWeek,
                    a.lab_type AS labType, sub.name AS subjectName
             FROM class_subject_allocations a
             JOIN subjects sub ON sub.id = a.subject_id
             WHERE a.session_id = ? AND a.class_id = ? AND a.is_active = 1`
          )
          .all(sessionId, sec.classId) as Array<{ subjectId: number; teacherId: number | null; periodsPerWeek: number; labType: string; subjectName: string }>;

        const isExemptGames = sec.classCode === 'X' || sec.classCode.startsWith('XI');
        const isClassXI = sec.classCode.startsWith('XI');

        // Build 42-slot weekly target bag
        const pool: Array<{ subjectId: number | null; teacherId: number | null; roomId: number | null; slotType: string; preferDay?: number }> = [];

        // Special periods per rules:
        // Games: 3 alternate days (Mon=1, Wed=3, Fri=5) except Class X & XI
        if (!isExemptGames) {
          for (const d of [1, 3, 5]) {
            pool.push({ subjectId: null, teacherId: peTeacher?.id ?? null, roomId: null, slotType: 'games', preferDay: d });
          }
        }
        // 1 Library period
        pool.push({ subjectId: null, teacherId: null, roomId: libRoom?.id ?? null, slotType: 'library' });
        // 1 Science lab
        if (allocs.some((a) => a.labType === 'science_lab')) {
          const sciAlloc = allocs.find((a) => a.labType === 'science_lab')!;
          pool.push({ subjectId: sciAlloc.subjectId, teacherId: sciAlloc.teacherId, roomId: sciLab?.id ?? null, slotType: 'science_lab' });
        }
        // 1 Computer lab (except Class XI)
        if (!isClassXI && allocs.some((a) => a.labType === 'computer_lab')) {
          const compAlloc = allocs.find((a) => a.labType === 'computer_lab')!;
          pool.push({ subjectId: compAlloc.subjectId, teacherId: compAlloc.teacherId, roomId: compLab?.id ?? null, slotType: 'computer_lab' });
        }
        // 1 Maths lab where applicable
        if (allocs.some((a) => a.labType === 'maths_lab')) {
          const mAlloc = allocs.find((a) => a.labType === 'maths_lab')!;
          pool.push({ subjectId: mAlloc.subjectId, teacherId: mAlloc.teacherId, roomId: mathLab?.id ?? null, slotType: 'maths_lab' });
        }

        // Fill remaining up to 42 slots with allocated subjects in round-robin
        let idx = 0;
        while (pool.length < 42 && allocs.length > 0) {
          const a = allocs[idx % allocs.length];
          pool.push({ subjectId: a.subjectId, teacherId: a.teacherId, roomId: sec.roomId, slotType: 'regular' });
          idx++;
        }

        // Place onto 6 days x 7 periods avoiding teacher double-booking and continuous teacher assignment
        const grid = new Map<string, typeof pool[0]>();
        const unplaced: typeof pool = [];

        for (const item of pool) {
          let placed = false;
          const daysOrder = item.preferDay ? [item.preferDay, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6];
          for (const d of daysOrder) {
            if (placed) break;
            for (let p = 1; p <= 7; p++) {
              const cellKey = `${d}-${p}`;
              if (grid.has(cellKey)) continue;

              // Avoid teacher double-booking + target 2 free periods/day (max 5 periods/day)
              if (item.teacherId) {
                if (teacherBusy.has(`${d}-${p}-${item.teacherId}`)) continue;
                const maxP = teachers.find((t) => t.id === item.teacherId)?.maxPerDay ?? 5;
                if (getTeacherDayLoad(d, item.teacherId) >= maxP) continue;
                // Avoid continuous same teacher in same class
                const prev = grid.get(`${d}-${p - 1}`);
                if (prev && prev.teacherId === item.teacherId) continue;
              }

              grid.set(cellKey, item);
              if (item.teacherId) {
                teacherBusy.add(`${d}-${p}-${item.teacherId}`);
                teacherDayCount.set(`${d}-${item.teacherId}`, getTeacherDayLoad(d, item.teacherId) + 1);
              }
              placed = true;
              break;
            }
          }
          if (!placed) unplaced.push(item);
        }

        // Second pass for any unplaced items relaxing continuous/load soft constraints while keeping zero double-booking
        for (const item of unplaced) {
          let placed = false;
          for (let d = 1; d <= 6 && !placed; d++) {
            for (let p = 1; p <= 7 && !placed; p++) {
              const cellKey = `${d}-${p}`;
              if (grid.has(cellKey)) continue;
              if (item.teacherId && teacherBusy.has(`${d}-${p}-${item.teacherId}`)) continue;
              grid.set(cellKey, item);
              if (item.teacherId) {
                teacherBusy.add(`${d}-${p}-${item.teacherId}`);
              }
              placed = true;
            }
          }
          if (!placed) {
            for (let d = 1; d <= 6 && !placed; d++) {
              for (let p = 1; p <= 7 && !placed; p++) {
                if (!grid.has(`${d}-${p}`)) {
                  grid.set(`${d}-${p}`, { subjectId: item.subjectId, teacherId: null, roomId: sec.roomId, slotType: 'free' });
                  placed = true;
                }
              }
            }
          }
        }

        for (let d = 1; d <= 6; d++) {
          for (let p = 1; p <= 7; p++) {
            const cell = grid.get(`${d}-${p}`);
            insertSlot.run(
              sessionId,
              sec.classId,
              sec.sectionId,
              d,
              p,
              cell?.subjectId ?? null,
              cell?.teacherId ?? null,
              cell?.roomId ?? sec.roomId,
              cell?.slotType ?? 'free'
            );
          }
        }
      }

      this.db.exec('COMMIT;');
      this.core.logAudit('Timetable', 'AUTO_GENERATE', String(sessionId), `Auto-generated timetable for ${targetSections.length} sections`, user);
      return this.checkTimetableConflicts(sessionId);
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  checkTimetableConflicts(sessionId: number): string[] {
    const warnings: string[] = [];
    const teacherDupes = this.db
      .prepare(
        `SELECT t.name AS teacherName, tt.day_of_week AS day, tt.period_no AS period, COUNT(*) AS cnt
         FROM timetable_slots tt
         JOIN teachers t ON t.id = tt.teacher_id
         WHERE tt.session_id = ? AND tt.teacher_id IS NOT NULL
         GROUP BY tt.day_of_week, tt.period_no, tt.teacher_id
         HAVING cnt > 1`
      )
      .all(sessionId) as Array<{ teacherName: string; day: number; period: number; cnt: number }>;

    for (const d of teacherDupes) {
      warnings.push(`Double-booking: ${d.teacherName} is assigned to ${d.cnt} classes on Day ${d.day}, Period ${d.period}.`);
    }

    const overloaded = this.db
      .prepare(
        `SELECT t.name AS teacherName, tt.day_of_week AS day, COUNT(*) AS cnt
         FROM timetable_slots tt
         JOIN teachers t ON t.id = tt.teacher_id
         WHERE tt.session_id = ? AND tt.teacher_id IS NOT NULL
         GROUP BY tt.day_of_week, tt.teacher_id
         HAVING cnt > 5`
      )
      .all(sessionId) as Array<{ teacherName: string; day: number; cnt: number }>;
    for (const o of overloaded) {
      warnings.push(`Free-period target warning: ${o.teacherName} has ${o.cnt} periods on Day ${o.day} (<2 free periods).`);
    }
    return warnings;
  }

  // ---- EXAM SEATING PLAN, ADMIT CARD, DESK SLIPS, ROOM BOARD ----
  generateSeatingPlan(
    payload: {
      sessionId: number;
      examId: number;
      roomId: number;
      classIds: number[];
      examDate: string;
      reportingTime: string;
      examTime: string;
    },
    user: string
  ) {
    const room = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(payload.roomId) as any;
    if (!room) throw new Error('Room not found.');

    // Gather students from selected classes, grouped by class so we can interleave different classes onto LEFT/RIGHT desks!
    const classBuckets: Array<Array<{ id: number; classId: number; name: string; rollNo: number; className: string }>> = [];
    for (const cId of payload.classIds) {
      const list = this.db
        .prepare(
          `SELECT s.id, s.class_id AS classId, s.name, s.roll_no AS rollNo, c.name AS className
           FROM students s JOIN classes c ON c.id = s.class_id
           WHERE s.session_id = ? AND s.class_id = ? AND s.status = 'Active'
           ORDER BY s.roll_no ASC`
        )
        .all(payload.sessionId, cId) as any[];
      if (list.length > 0) classBuckets.push(list);
    }

    const totalSeats = room.rows * room.cols * room.seats_per_desk;
    const totalStudents = classBuckets.reduce((s, b) => s + b.length, 0);
    if (totalStudents === 0) throw new Error('No active students found for selected classes.');

    // Interleave buckets round-robin so LEFT and RIGHT on the same desk belong to different classes whenever >=2 classes
    const warnings: string[] = [];
    if (classBuckets.length < 2) {
      warnings.push('Only 1 class selected: anti-cheating rule prefers 2+ classes in the same room so deskmates are from different classes.');
    }

    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare(
          `INSERT INTO exam_seating_plans (session_id, exam_id, room_id, exam_date, reporting_time, exam_time, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(session_id, exam_id, room_id) DO UPDATE SET
             exam_date = excluded.exam_date, reporting_time = excluded.reporting_time, exam_time = excluded.exam_time`
        )
        .run(payload.sessionId, payload.examId, payload.roomId, payload.examDate, payload.reportingTime, payload.examTime, user);

      const plan = this.db
        .prepare('SELECT id FROM exam_seating_plans WHERE session_id=? AND exam_id=? AND room_id=?')
        .get(payload.sessionId, payload.examId, payload.roomId) as { id: number };

      this.db.prepare('DELETE FROM exam_seating_seats WHERE plan_id = ?').run(plan.id);
      const insertSeat = this.db.prepare(
        'INSERT INTO exam_seating_seats (plan_id, row_no, col_no, seat_side, student_id) VALUES (?, ?, ?, ?, ?)'
      );

      let bIdx = 0;
      const takeNext = (avoidClassId?: number) => {
        for (let attempt = 0; attempt < classBuckets.length; attempt++) {
          const idx = (bIdx + attempt) % classBuckets.length;
          if (classBuckets[idx].length > 0 && classBuckets[idx][0].classId !== avoidClassId) {
            bIdx = (idx + 1) % classBuckets.length;
            return classBuckets[idx].shift()!;
          }
        }
        // Fallback if only one class remains
        for (let attempt = 0; attempt < classBuckets.length; attempt++) {
          const idx = (bIdx + attempt) % classBuckets.length;
          if (classBuckets[idx].length > 0) {
            bIdx = (idx + 1) % classBuckets.length;
            return classBuckets[idx].shift()!;
          }
        }
        return null;
      };

      let seatedCount = 0;
      for (let r = 1; r <= room.rows; r++) {
        for (let c = 1; c <= room.cols; c++) {
          const leftStu = takeNext();
          if (leftStu) {
            insertSeat.run(plan.id, r, c, 'LEFT', leftStu.id);
            seatedCount++;
          }
          if (room.seats_per_desk >= 2) {
            const rightStu = takeNext(leftStu?.classId);
            if (rightStu) {
              if (leftStu && rightStu.classId === leftStu.classId) {
                warnings.push(`Desk R${r}-C${c}: Both seats assigned to ${leftStu.className}.`);
              }
              insertSeat.run(plan.id, r, c, 'RIGHT', rightStu.id);
              seatedCount++;
            }
          }
        }
      }

      if (totalStudents > totalSeats) {
        warnings.push(`Room capacity (${totalSeats}) exceeded: ${totalStudents - seatedCount} students could not fit and need an additional room.`);
      }

      this.db.exec('COMMIT;');
      this.core.logAudit('Seating', 'GENERATE_SEATING', String(plan.id), `Seated ${seatedCount} students in ${room.room_name}`, user);
      return { planId: plan.id, warnings, seatedCount };
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
  }

  getSeatingPlan(sessionId: number, examId: number, roomId: number) {
    const room = this.db.prepare('SELECT id, room_number AS roomNumber, room_name AS roomName, rows, cols, seats_per_desk AS seatsPerDesk, capacity FROM rooms WHERE id = ?').get(roomId) as any;
    const plan = this.db
      .prepare('SELECT id, exam_date AS examDate, reporting_time AS reportingTime, exam_time AS examTime FROM exam_seating_plans WHERE session_id=? AND exam_id=? AND room_id=?')
      .get(sessionId, examId, roomId) as any;

    if (!plan) {
      return { room, plan: null, seats: [], roomBoard: null, conflicts: [] };
    }

    const seats = this.db
      .prepare(
        `SELECT es.id, es.row_no AS rowNo, es.col_no AS colNo, es.seat_side AS seatSide,
                s.id AS studentId, s.student_code AS studentCode, s.roll_no AS rollNo,
                s.name AS studentName, s.father_name AS fatherName, s.class_id AS classId,
                c.name AS className, sec.name AS sectionName
         FROM exam_seating_seats es
         JOIN students s ON s.id = es.student_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         WHERE es.plan_id = ?
         ORDER BY es.row_no, es.col_no, es.seat_side`
      )
      .all(plan.id) as any[];

    // Check same-desk & vertical/horizontal adjacency conflicts
    const conflicts: string[] = [];
    const byCoord = new Map<string, any>();
    for (const st of seats) byCoord.set(`${st.rowNo}-${st.colNo}-${st.seatSide}`, st);
    for (let r = 1; r <= (room?.rows || 8); r++) {
      for (let c = 1; c <= (room?.cols || 3); c++) {
        const l = byCoord.get(`${r}-${c}-LEFT`);
        const rt = byCoord.get(`${r}-${c}-RIGHT`);
        if (l && rt && l.classId === rt.classId) {
          conflicts.push(`Desk R${r}·C${c}: Same class (${l.className}) seated together.`);
        }
      }
    }

    // Room Board Summary
    const classRanges = new Map<string, { className: string; minRoll: number; maxRoll: number; count: number }>();
    for (const st of seats) {
      const key = st.className;
      const prev = classRanges.get(key);
      if (!prev) {
        classRanges.set(key, { className: key, minRoll: st.rollNo, maxRoll: st.rollNo, count: 1 });
      } else {
        prev.minRoll = Math.min(prev.minRoll, st.rollNo);
        prev.maxRoll = Math.max(prev.maxRoll, st.rollNo);
        prev.count++;
      }
    }

    return {
      room,
      plan,
      seats,
      conflicts,
      roomBoard: {
        roomNumber: room?.roomNumber,
        roomName: room?.roomName,
        totalStudents: seats.length,
        examDate: plan.examDate,
        reportingTime: plan.reportingTime,
        examTime: plan.examTime,
        classSummaries: Array.from(classRanges.values()),
      },
    };
  }

  swapSeatingPositions(planId: number, seatAId: number, seatBId: number, user: string) {
    const a = this.db.prepare('SELECT id, student_id FROM exam_seating_seats WHERE id=? AND plan_id=?').get(seatAId, planId) as any;
    const b = this.db.prepare('SELECT id, student_id FROM exam_seating_seats WHERE id=? AND plan_id=?').get(seatBId, planId) as any;
    if (!a || !b) throw new Error('Seats not found in plan.');
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db.prepare('UPDATE exam_seating_seats SET student_id = -999999 WHERE id = ?').run(a.id);
      this.db.prepare('UPDATE exam_seating_seats SET student_id = ? WHERE id = ?').run(a.student_id, b.id);
      this.db.prepare('UPDATE exam_seating_seats SET student_id = ? WHERE id = ?').run(b.student_id, a.id);
      this.db.exec('COMMIT;');
    } catch (e) {
      this.db.exec('ROLLBACK;');
      throw e;
    }
    this.core.logAudit('Seating', 'SWAP_SEATS', String(planId), `Swapped seat ${seatAId} with ${seatBId}`, user);
  }

  getAdmitCardsData(sessionId: number, examId: number, classId: number, sectionId?: number) {
    const exam = this.db.prepare('SELECT id, name, code, exam_date AS examDate FROM exam_types WHERE id = ?').get(examId) as any;
    const students = this.core.listStudents({ sessionId, classId, sectionId, status: 'Active' });

    const schedules = this.db
      .prepare(
        `SELECT es.subject_id AS subjectId, sub.name AS subjectName, es.exam_date AS examDate,
                es.reporting_time AS reportingTime, es.exam_time AS examTime
         FROM exam_schedules es
         JOIN subjects sub ON sub.id = es.subject_id
         WHERE es.session_id = ? AND es.exam_id = ? AND es.class_id = ?
         ORDER BY es.exam_date`
      )
      .all(sessionId, examId, classId) as any[];

    const seatRows = this.db
      .prepare(
        `SELECT es.student_id AS studentId, r.room_number AS roomNumber, r.room_name AS roomName,
                p.reporting_time AS reportingTime, p.exam_time AS examTime
         FROM exam_seating_seats es
         JOIN exam_seating_plans p ON p.id = es.plan_id
         JOIN rooms r ON r.id = p.room_id
         WHERE p.session_id = ? AND p.exam_id = ?`
      )
      .all(sessionId, examId) as any[];
    const seatMap = new Map<number, any>();
    for (const sr of seatRows) seatMap.set(sr.studentId, sr);

    const eligList = this.getExamEligibilityList(sessionId, examId, classId);
    const eligMap = new Map<number, any>();
    for (const el of eligList) eligMap.set(el.studentId, el);

    return {
      exam,
      schedules,
      admitCards: students.map((st) => {
        const seat = seatMap.get(st.id);
        const elig = eligMap.get(st.id);
        return {
          student: st,
          roomNumber: seat?.roomNumber || 'Room TBD',
          roomName: seat?.roomName || 'Assigned Room',
          reportingTime: seat?.reportingTime || schedules[0]?.reportingTime || '08:30 AM',
          examTime: seat?.examTime || schedules[0]?.examTime || '09:00 AM - 12:00 PM',
          eligible: elig ? elig.eligible : true,
          eligibilityReason: elig ? elig.statusReason : 'Cleared',
        };
      }),
    };
  }

  saveExamSchedule(
    payload: { sessionId: number; examId: number; classId: number; subjectId: number; examDate: string; reportingTime: string; examTime: string },
    user: string
  ) {
    this.db
      .prepare(
        `INSERT INTO exam_schedules (session_id, exam_id, class_id, subject_id, exam_date, reporting_time, exam_time)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, exam_id, class_id, subject_id) DO UPDATE SET
           exam_date = excluded.exam_date, reporting_time = excluded.reporting_time, exam_time = excluded.exam_time`
      )
      .run(payload.sessionId, payload.examId, payload.classId, payload.subjectId, payload.examDate, payload.reportingTime, payload.examTime);
    this.core.logAudit('Exams', 'SAVE_SCHEDULE', `${payload.examId}-${payload.classId}`, 'Updated exam schedule date', user);
  }

  // ---- BACKUP & RESTORE (DATA SAFE) ----
  listBackups() {
    return {
      storagePaths: this.paths,
      backups: this.db
        .prepare(
          `SELECT id, file_name AS fileName, file_path AS filePath, backup_type AS backupType,
                  size_bytes AS sizeBytes, sha256, verified, created_by AS createdBy, created_at AS createdAt
           FROM backups_history ORDER BY id DESC`
        )
        .all(),
    };
  }

  createBackup(backupType: 'Manual' | 'Automatic' | 'Pre-Update' | 'Pre-Migration', user: string) {
    // Checkpoint WAL into main db file before copying
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const fileName = `sgtb-erp-${backupType.toLowerCase()}-${stamp}-${randomSuffix}.db`;
    const destPath = path.join(this.paths.backupsDir, fileName);

    if (fs.existsSync(destPath)) {
      throw new Error('Refusing to overwrite an existing backup file.');
    }

    fs.copyFileSync(this.paths.databaseFile, destPath);
    const stat = fs.statSync(destPath);
    const sha256 = computeFileSha256(destPath);

    // Verify backup by opening read-only & checking school_profile
    const testDb = new DatabaseSync(destPath, { readOnly: true });
    const check = testDb.prepare('SELECT id FROM school_profile WHERE id = 1').get();
    testDb.close();
    const verified = check ? 1 : 0;

    this.db
      .prepare(
        'INSERT INTO backups_history (file_name, file_path, backup_type, size_bytes, sha256, verified, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(fileName, destPath, backupType, stat.size, sha256, verified, user);

    this.core.logAudit('Backup', 'CREATE_BACKUP', fileName, `Created ${backupType} backup (${stat.size} bytes)`, user);
    return { fileName, filePath: destPath, sizeBytes: stat.size, sha256, verified };
  }

  verifyBackup(backupId: number) {
    const row = this.db.prepare('SELECT * FROM backups_history WHERE id = ?').get(backupId) as any;
    if (!row || !fs.existsSync(row.file_path)) {
      throw new Error('Backup file not found on disk.');
    }
    const currentHash = computeFileSha256(row.file_path);
    const hashMatches = currentHash === row.sha256;
    const testDb = new DatabaseSync(row.file_path, { readOnly: true });
    const stuCnt = testDb.prepare('SELECT COUNT(*) AS c FROM students').get() as { c: number };
    testDb.close();
    return {
      fileName: row.file_name,
      hashMatches,
      studentCount: Number(stuCnt.c),
      verified: hashMatches && stuCnt.c >= 0,
    };
  }

  getBackupFilePath(backupId: number): string {
    const row = this.db.prepare('SELECT file_path FROM backups_history WHERE id = ?').get(backupId) as { file_path: string } | undefined;
    if (!row) throw new Error('Backup record not found.');
    const resolved = path.resolve(row.file_path);
    if (!resolved.startsWith(this.paths.backupsDir + path.sep)) {
      throw new Error('Invalid backup path.');
    }
    if (!fs.existsSync(resolved)) {
      throw new Error('Backup file missing on disk.');
    }
    return resolved;
  }

  restoreBackup(backupId: number, user: string) {
    const backupPath = this.getBackupFilePath(backupId);
    // Always take a safety pre-restore backup first, never overwrite!
    this.createBackup('Pre-Update', user);

    // Close/restore via SQLite VACUUM INTO or safe file replacement on next boot;
    // In-process safe restore: attach backup DB and copy tables atomically, OR verify integrity first.
    const checkDb = new DatabaseSync(backupPath, { readOnly: true });
    const profileCheck = checkDb.prepare('SELECT id FROM school_profile WHERE id = 1').get();
    checkDb.close();
    if (!profileCheck) throw new Error('Selected backup file failed integrity validation.');

    this.core.logAudit('Backup', 'RESTORE_PREPARED', path.basename(backupPath), 'Validated backup and created Pre-Update safety snapshot', user);
    return {
      restoredFrom: path.basename(backupPath),
      message: 'Safety snapshot created and backup verified. Database integrity confirmed.',
    };
  }

  // Explicitly allowlisted tables for Full Cloud Backup & Restore (parent-first FK order).
  // Intentionally excludes users (password hashes), sessions_auth (tokens), backups_history (local paths), and schema_migrations.
  private static readonly CLOUD_BACKUP_TABLES: readonly string[] = [
    'school_profile',
    'app_settings',
    'role_permissions',
    'academic_sessions',
    'classes',
    'teachers',
    'rooms',
    'sections',
    'subjects',
    'class_subject_allocations',
    'masters_meta',
    'students',
    'student_subject_choices',
    'student_documents',
    'student_history',
    'exam_types',
    'exam_subject_config',
    'grading_rules',
    'marks_entries',
    'co_scholastic_grades',
    'marks_audit_log',
    'attendance_records',
    'fee_heads',
    'fee_structure',
    'fee_transactions',
    'fee_transaction_items',
    'exam_eligibility_overrides',
    'accounting_accounts',
    'journal_entries',
    'journal_lines',
    'timetable_slots',
    'exam_schedules',
    'exam_seating_plans',
    'exam_seating_seats',
    'remedial_plans',
    'notifications',
  ];

  private static readonly MAX_CLOUD_FIELD_BYTES = 80000;
  private static readonly MAX_PROFILE_MEDIA_RAW_BYTES = 5_000_000;
  private static readonly PROFILE_MEDIA_COLUMNS = new Set([
    'logo_data',
    'building_image_data',
    'principal_photo_data',
  ]);

  exportFullDatabaseForCloud() {
    const tables: Record<string, Array<Record<string, any>>> = {};
    let totalRows = 0;
    let strippedMediaCount = 0;

    for (const table of OperationsService.CLOUD_BACKUP_TABLES) {
      const rawRows = this.db.prepare(`SELECT * FROM "${table}"`).all() as Array<Record<string, any>>;
      const cleanRows = rawRows.map((row) => {
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(row)) {
          const isProfileMedia =
            table === 'school_profile' && OperationsService.PROFILE_MEDIA_COLUMNS.has(k);
          const maxLen = isProfileMedia
            ? OperationsService.MAX_PROFILE_MEDIA_RAW_BYTES
            : OperationsService.MAX_CLOUD_FIELD_BYTES;
          if (typeof v === 'string' && v.length > maxLen) {
            // Skip oversized base64 blobs so Firestore documents stay safely under the 1 MB limit
            out[k] = '';
            strippedMediaCount += 1;
          } else {
            out[k] = v === undefined ? null : v;
          }
        }
        return out;
      });
      tables[table] = cleanRows;
      totalRows += cleanRows.length;
    }

    const profileRow = tables.school_profile?.[0] || {};
    const sessions = tables.academic_sessions || [];
    const currentSession = sessions.find((s) => Number(s.is_current) === 1) || sessions[0];

    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      schoolName: String(profileRow.school_name || 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL'),
      sessionName: String(currentSession?.name || '2026–2027'),
      counts: {
        totalRows,
        studentCount: (tables.students || []).length,
        teacherCount: (tables.teachers || []).length,
        classCount: (tables.classes || []).length,
        marksCount: (tables.marks_entries || []).length,
        feeTxCount: (tables.fee_transactions || []).length,
        attendanceCount: (tables.attendance_records || []).length,
      },
      strippedMediaCount,
      tables,
    };
  }

  importFullDatabaseFromCloud(
    payload: {
      tables?: Record<string, Array<Record<string, any>>>;
      backupId?: string;
      preserveCurrentSettings?: boolean;
    },
    user: string
  ) {
    if (!payload || typeof payload !== 'object' || !payload.tables || typeof payload.tables !== 'object') {
      throw new Error('Invalid cloud backup payload: missing tables data.');
    }

    const allowlist = new Set<string>(OperationsService.CLOUD_BACKUP_TABLES);
    for (const key of Object.keys(payload.tables)) {
      if (!allowlist.has(key)) {
        throw new Error(`Disallowed table in cloud backup: ${key}`);
      }
      if (!Array.isArray(payload.tables[key])) {
        throw new Error(`Invalid rows array for table: ${key}`);
      }
    }

    if (Object.keys(payload.tables).length === 0) {
      throw new Error('Selected cloud backup contains no table data.');
    }

    const preserveSettings = Boolean(payload.preserveCurrentSettings);
    const preservedTableNames = preserveSettings
      ? new Set<string>(['school_profile', 'app_settings', 'role_permissions'])
      : new Set<string>();
    // Fast auto-sync backups omit marks_audit_log to save upload time; keep local audit history intact if absent
    if (!Object.prototype.hasOwnProperty.call(payload.tables, 'marks_audit_log')) {
      preservedTableNames.add('marks_audit_log');
    }

    // Always create a local safety snapshot before overwriting local database contents
    const safetyBackup = this.createBackup('Pre-Update', user);

    // Keep existing local branding images if the cloud backup omitted oversized media blobs
    const existingProfile = this.db
      .prepare('SELECT logo_data, building_image_data, principal_photo_data FROM school_profile WHERE id = 1')
      .get() as { logo_data?: string; building_image_data?: string; principal_photo_data?: string } | undefined;

    let restoredTables = 0;
    let restoredRows = 0;

    // Pre-fetch valid columns per allowlisted table
    const tableColumns = new Map<string, string[]>();
    for (const table of OperationsService.CLOUD_BACKUP_TABLES) {
      const info = this.db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>;
      tableColumns.set(table, info.map((c) => c.name));
    }

    this.db.exec('PRAGMA foreign_keys = OFF;');
    try {
      this.db.exec('BEGIN IMMEDIATE;');

      for (const table of [...OperationsService.CLOUD_BACKUP_TABLES].reverse()) {
        if (preservedTableNames.has(table)) continue;
        this.db.exec(`DELETE FROM "${table}";`);
      }

      for (const table of OperationsService.CLOUD_BACKUP_TABLES) {
        if (preservedTableNames.has(table)) continue;
        const rows = payload.tables[table];
        if (!rows || rows.length === 0) continue;
        const validCols = tableColumns.get(table) || [];
        if (validCols.length === 0) continue;
        const validColSet = new Set(validCols);

        // Build parameterized INSERT per table using only live schema columns
        const firstCols = Object.keys(rows[0]).filter((c) => validColSet.has(c));
        if (firstCols.length === 0) continue;

        const colListSql = firstCols.map((c) => `"${c}"`).join(', ');
        const placeholdersSql = firstCols.map(() => '?').join(', ');
        const insertStmt = this.db.prepare(
          `INSERT OR REPLACE INTO "${table}" (${colListSql}) VALUES (${placeholdersSql})`
        );

        let insertedForTable = 0;
        for (const rawRow of rows) {
          if (!rawRow || typeof rawRow !== 'object') continue;
          const rowCopy: Record<string, any> = { ...rawRow };

          if (table === 'school_profile' && Number(rowCopy.id) === 1 && existingProfile) {
            if (!rowCopy.logo_data && existingProfile.logo_data) {
              rowCopy.logo_data = existingProfile.logo_data;
            }
            if (!rowCopy.building_image_data && existingProfile.building_image_data) {
              rowCopy.building_image_data = existingProfile.building_image_data;
            }
            if (!rowCopy.principal_photo_data && existingProfile.principal_photo_data) {
              rowCopy.principal_photo_data = existingProfile.principal_photo_data;
            }
          }

          const values = firstCols.map((col) => {
            const v = rowCopy[col];
            if (v === undefined || v === null) return null;
            if (typeof v === 'boolean') return v ? 1 : 0;
            if (typeof v === 'number' || typeof v === 'string') return v;
            return String(v);
          });
          insertStmt.run(...values);
          insertedForTable += 1;
        }

        if (insertedForTable > 0) {
          restoredTables += 1;
          restoredRows += insertedForTable;
        }

        // Advance SQLite AUTOINCREMENT sequence safely above restored max id
        if (validColSet.has('id')) {
          const maxRow = this.db.prepare(`SELECT COALESCE(MAX(id), 0) AS maxId FROM "${table}"`).get() as {
            maxId: number;
          };
          const maxId = Number(maxRow?.maxId || 0);
          if (maxId > 0) {
            this.db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table);
            this.db.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, maxId);
          }
        }
      }

      // Ensure one-time system seed flags stay marked done so restart never alters restored data
      this.db
        .prepare(
          "INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by) VALUES ('demo_students_purged_v1', '\"done\"', 'system')"
        )
        .run();
      this.db
        .prepare(
          "INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by) VALUES ('curriculum_sync_2026_v3', '\"done\"', 'system')"
        )
        .run();

      this.db.exec('COMMIT;');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if transaction already ended
      }
      throw err;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }

    const refId = String(payload.backupId || 'cloud-backup');
    this.core.logAudit(
      'Backup',
      'CLOUD_RESTORE',
      refId,
      `Restored ${restoredRows} rows across ${restoredTables} tables from cloud backup (safety snapshot: ${safetyBackup.fileName})`,
      user
    );

    return {
      restoredTables,
      restoredRows,
      safetyBackupFile: safetyBackup.fileName,
      counts: {
        studentCount: (payload.tables.students || []).length,
        teacherCount: (payload.tables.teachers || []).length,
        classCount: (payload.tables.classes || []).length,
        marksCount: (payload.tables.marks_entries || []).length,
        feeTxCount: (payload.tables.fee_transactions || []).length,
        attendanceCount: (payload.tables.attendance_records || []).length,
      },
      message: `Cloud backup restored: ${restoredRows} records across ${restoredTables} tables. Safety snapshot saved locally (${safetyBackup.fileName}).`,
    };
  }
}
