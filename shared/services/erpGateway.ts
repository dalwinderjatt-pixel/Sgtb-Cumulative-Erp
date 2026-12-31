import { initializeDatabase } from '../db/schema.ts';
import { purgeSeededDemoStudents, seedDatabaseIfEmpty, syncSchoolCurriculum } from '../db/seed.ts';
import { type ErpModuleKey, isModuleAllowedForUser } from '../config/modules.ts';
import type { AuthUser } from '../types/erp.ts';
import { AcademicsService } from './academicsService.ts';
import { AuthService } from './authService.ts';
import { CoreService } from './coreService.ts';
import { OperationsService } from './operationsService.ts';

export class ErpGateway {
  public auth: AuthService;
  public core: CoreService;
  public academics: AcademicsService;
  public ops: OperationsService;
  public paths: ReturnType<typeof initializeDatabase>['paths'];
  private db: ReturnType<typeof initializeDatabase>['db'];

  constructor(customDataDir?: string) {
    const ctx = initializeDatabase(customDataDir);
    this.db = ctx.db;
    this.paths = ctx.paths;
    seedDatabaseIfEmpty(this.db);

    const purgedFlag = this.db
      .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'demo_students_purged_v1'")
      .get() as { setting_value_json: string } | undefined;
    if (!purgedFlag) {
      purgeSeededDemoStudents(this.db);
      this.db
        .prepare(
          "INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by) VALUES ('demo_students_purged_v1', '\"done\"', 'system')"
        )
        .run();
    }

    const curriculumSyncFlag = this.db
      .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'curriculum_sync_2026_v3'")
      .get() as { setting_value_json: string } | undefined;
    if (!curriculumSyncFlag) {
      syncSchoolCurriculum(this.db);
      this.db
        .prepare(
          "INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by) VALUES ('curriculum_sync_2026_v3', '\"done\"', 'system')"
        )
        .run();
    }

    this.auth = new AuthService(this.db);
    this.core = new CoreService(this.db);
    this.academics = new AcademicsService(this.db, this.core);
    this.ops = new OperationsService(this.db, this.paths, this.core);
  }

  public dispatch(action: string, payload: any, user: AuthUser): any {
    const actor = `${user.fullName} (${user.role})`;

    const READ_ONLY_ACTIONS = new Set([
      'masters:getAll',
      'dashboard:get',
      'students:list',
      'students:history',
      'students:subjectChoices',
      'marks:sheet',
      'marks:blankSlip',
      'results:class',
      'results:cumulative',
      'results:meritAndAnalysis',
      'results:studentProgress',
      'attendance:sheet',
      'remedial:list',
      'fees:structure',
      'fees:summary',
      'fees:transactions',
      'fees:eligibility',
      'accounting:reports',
      'timetable:get',
      'seating:get',
      'admitCards:get',
      'backups:list',
      'backups:verify',
      'users:list',
      'users:getModuleConfig',
      'audit:list',
      'settings:exportBundle',
      'cloud:getSyncState',
    ]);

    if (user.role === 'Principal' && !READ_ONLY_ACTIONS.has(action)) {
      throw new Error('View-Only Access: Principal account cannot add, edit, approve, restore, or delete any data.');
    }

    const requireRole = (allowed: string[]) => {
      if (user.role === 'Admin') return;
      if (!allowed.includes(user.role)) {
        throw new Error(`Access denied for role ${user.role}.`);
      }
    };

    const requireAdmin = () => {
      if (user.role !== 'Admin') {
        throw new Error('This action requires Administrator authorization.');
      }
    };

    const hasActiveAdminAccount = () => {
      const row = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND active = 1")
        .get() as { cnt: number };
      return Number(row?.cnt || 0) > 0;
    };

    const requireSuperAdmin = () => {
      if (user.role !== 'Admin') {
        throw new Error('Only Admin (Super Admin) can create or manage Principal and staff accounts, permissions, and module controls.');
      }
    };

    const moduleConfig = this.core.getAppModuleConfig();

    const getActionModule = (act: string): ErpModuleKey | null => {
      if (act === 'masters:saveProfile' || act === 'settings:exportBundle' || act === 'settings:importBundle') return 'settings';
      if (act.startsWith('masters:save')) return 'masters';
      if (act.startsWith('students:')) return 'students';
      if (act.startsWith('marks:') || act.startsWith('results:') || act.startsWith('exams:') || act.startsWith('remedial:')) return 'exams';
      if (act.startsWith('attendance:')) return 'attendance';
      if (act.startsWith('fees:')) return 'fees';
      if (act.startsWith('accounting:')) return 'accounting';
      if (act.startsWith('timetable:')) return 'timetable';
      if (act.startsWith('seating:')) return 'seating';
      if (act.startsWith('admitCards:')) return 'admit_cards';
      if (act.startsWith('backups:')) return 'backup';
      return null;
    };

    const targetModule = getActionModule(action);
    const isPrincipalPortalReadBypass =
      user.role === 'Principal' &&
      isModuleAllowedForUser('principal', user.role, moduleConfig) &&
      (action === 'results:meritAndAnalysis' ||
        (action === 'fees:eligibility' && moduleConfig.principalPortalOptions.showApprovals));

    if (targetModule && !isPrincipalPortalReadBypass && !isModuleAllowedForUser(targetModule, user.role, moduleConfig)) {
      const isGloballyOff = moduleConfig.disabledModules.includes(targetModule);
      throw new Error(
        isGloballyOff
          ? `The "${targetModule}" module is currently turned off by Administrator.`
          : `Access to "${targetModule}" is hidden for ${user.role} by Administrator.`
      );
    }

    const dispatchActionResult = (() => {
      switch (action) {
      // ---- READ OPERATIONS ----
      case 'masters:getAll':
        return this.core.getAllMasters(payload?.sessionId);
      case 'dashboard:get':
        return this.core.getDashboardData(payload);
      case 'students:list':
        return this.core.listStudents(payload);
      case 'students:history':
        return this.core.getStudentHistoryAndDocs(payload.studentId, payload.sessionId);
      case 'students:subjectChoices':
        return this.core.getStudentSubjectChoices(payload);
      case 'marks:sheet':
        return this.academics.getMarksSheet(payload);
      case 'marks:blankSlip':
        return this.academics.getBlankMarksSlip(payload);
      case 'results:class':
        return this.academics.computeClassResults(payload);
      case 'results:cumulative':
        return this.academics.getCumulativeMarksheet(payload);
      case 'results:meritAndAnalysis':
        return this.academics.getMeritAndAnalysis(payload);
      case 'results:studentProgress':
        return this.academics.getStudentProgressCard(payload.sessionId, payload.studentId);
      case 'attendance:sheet':
        return this.academics.getAttendanceSheet(payload);
      case 'remedial:list':
        return this.academics.listRemedialPlans(payload.sessionId);
      case 'fees:structure':
        return this.ops.getFeeStructure(payload.sessionId);
      case 'fees:summary':
        return this.ops.getStudentFeeSummary(payload.sessionId, payload.classId, payload.sectionId);
      case 'fees:transactions':
        return this.ops.listFeeTransactions(payload.sessionId, payload.studentId);
      case 'fees:eligibility':
        return this.ops.getExamEligibilityList(payload.sessionId, payload.examId, payload.classId);
      case 'accounting:reports':
        return this.ops.getAccountingReports(payload || {});
      case 'timetable:get':
        return this.ops.getTimetable(payload.sessionId, payload);
      case 'seating:get':
        return this.ops.getSeatingPlan(payload.sessionId, payload.examId, payload.roomId);
      case 'admitCards:get':
        return this.ops.getAdmitCardsData(payload.sessionId, payload.examId, payload.classId, payload.sectionId);
      case 'backups:list':
        return this.ops.listBackups();
      case 'users:list':
        if (user.role !== 'Admin' && user.role !== 'Principal') {
          throw new Error('This action requires Principal or Administrator authorization.');
        }
        if (user.role === 'Principal' && !isModuleAllowedForUser('users', user.role, moduleConfig)) {
          throw new Error('Users & Permissions is hidden for Principal by Administrator.');
        }
        return {
          users: this.auth.listUsers(),
          rolePermissions: this.auth.getRolePermissions(),
          moduleConfig,
          hasActiveAdmin: hasActiveAdminAccount(),
        };
      case 'users:getModuleConfig':
        return {
          moduleConfig,
          hasActiveAdmin: hasActiveAdminAccount(),
        };
      case 'audit:list':
        return this.db.prepare('SELECT id, module, action, entity_id AS entityId, details, performed_by AS performedBy, created_at AS createdAt FROM audit_logs ORDER BY id DESC LIMIT 100').all();
      case 'cloud:getSyncState': {
        const syncRow = this.db
          .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'cloud_sync_state'")
          .get() as { setting_value_json?: string } | undefined;
        const mutRow = this.db
          .prepare("SELECT setting_value_json FROM app_settings WHERE setting_key = 'cloud_last_mutation_at'")
          .get() as { setting_value_json?: string } | undefined;
        let parsedSync: { lastBackupId?: string; lastSyncedAt?: number; schoolId?: string } = {};
        try {
          if (syncRow?.setting_value_json) parsedSync = JSON.parse(syncRow.setting_value_json);
        } catch {
          // ignore malformed setting
        }
        let lastLocalMutationAt = 0;
        try {
          if (mutRow?.setting_value_json) lastLocalMutationAt = Number(JSON.parse(mutRow.setting_value_json)) || 0;
        } catch {
          // ignore
        }
        const counts = {
          studentCount: Number((this.db.prepare('SELECT COUNT(*) AS c FROM students').get() as any)?.c || 0),
          marksCount: Number((this.db.prepare('SELECT COUNT(*) AS c FROM marks_entries').get() as any)?.c || 0),
          feeTxCount: Number((this.db.prepare('SELECT COUNT(*) AS c FROM fee_transactions').get() as any)?.c || 0),
        };
        return {
          lastBackupId: parsedSync.lastBackupId || '',
          lastSyncedAt: Number(parsedSync.lastSyncedAt || 0),
          schoolId: parsedSync.schoolId || '',
          lastLocalMutationAt,
          ...counts,
        };
      }

      // ---- WRITE / MUTATION OPERATIONS ----
      case 'masters:saveProfile':
        requireAdmin();
        return this.core.updateSchoolProfile(payload, actor);
      case 'masters:saveSession':
        requireAdmin();
        return this.core.saveSession(payload, actor);
      case 'masters:saveClass':
        requireAdmin();
        return this.core.saveClass(payload, actor);
      case 'masters:deleteClass':
        requireAdmin();
        return this.core.deleteClass(Number(payload?.id ?? payload?.classId), actor);
      case 'masters:saveSection':
        requireAdmin();
        return this.core.saveSection(payload, actor);
      case 'masters:deleteSection':
        requireAdmin();
        return this.core.deleteSection(Number(payload?.id ?? payload?.sectionId), actor);
      case 'masters:saveSubject':
        requireAdmin();
        return this.core.saveSubject(payload, actor);
      case 'masters:saveAllocation':
        requireRole(['Exam Coordinator']);
        return this.core.saveAllocation(payload, actor);
      case 'masters:saveTeacher':
        requireAdmin();
        return this.core.saveTeacher(payload, actor);
      case 'masters:deleteTeacher':
        requireAdmin();
        return this.core.deleteTeacher(Number(payload?.id ?? payload?.teacherId), actor);
      case 'masters:saveRoom':
        requireAdmin();
        return this.core.saveRoom(payload, actor);
      case 'masters:saveMeta':
        requireAdmin();
        return this.core.saveMeta(payload, actor);

      case 'students:save':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.core.saveStudent(payload, actor);
      case 'students:recalculateRoll':
        requireRole(['Exam Coordinator']);
        return { updated: this.core.recalculateAlphabeticalRollNumbers(payload.sessionId, payload.classId, payload.sectionId, actor) };
      case 'students:withdraw':
        requireAdmin();
        return this.core.withdrawOrTransferStudent(payload, actor);
      case 'students:delete':
        requireAdmin();
        return this.core.deleteStudent(payload.studentId, actor);
      case 'students:bulkDelete':
        requireAdmin();
        return this.core.bulkDeleteStudents(payload.studentIds, actor);
      case 'students:promote':
        requireAdmin();
        return { promoted: this.core.promoteStudents(payload, actor) };
      case 'students:addDoc':
        requireRole(['Teacher']);
        return this.core.addStudentDocument(payload, actor);
      case 'students:bulkImport':
        requireAdmin();
        return this.core.bulkImportStudents(payload.rows, payload.sessionId, payload.defaultClassId, payload.defaultSectionId, actor);
      case 'students:saveSubjectChoices':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.core.saveStudentSubjectChoices(payload, actor);
      case 'students:saveSubjectChoicesBatch':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.core.saveClassSubjectChoicesBatch(payload, actor);

      case 'exams:save':
        requireRole(['Exam Coordinator']);
        return this.academics.saveExamType(payload, actor);
      case 'exams:applyStandardDefaults':
        requireRole(['Exam Coordinator']);
        return this.academics.applyStandardExamDefaults(payload.sessionId, actor);
      case 'exams:saveSubjectConfigBatch':
        requireRole(['Exam Coordinator']);
        return this.academics.saveExamSubjectConfigBatch(payload, actor);
      case 'exams:clearClassSubjectConfig':
        requireRole(['Exam Coordinator']);
        return this.academics.clearClassExamSubjectConfigs(payload, actor);
      case 'exams:copyClassSubjectConfig':
        requireRole(['Exam Coordinator']);
        return this.academics.copyClassExamSubjectConfigs(payload, actor);
      case 'exams:validateWeightages':
        requireRole(['Exam Coordinator']);
        return this.academics.validateWeightages(payload.sessionId, payload.weightages, actor);
      case 'exams:lockOrApprove':
        requireAdmin();
        return this.academics.toggleExamLockOrApproval(payload, actor);
      case 'exams:saveGradingRule':
        requireRole(['Exam Coordinator']);
        return this.academics.saveGradingRule(payload, actor);
      case 'exams:saveSchedule':
        requireRole(['Exam Coordinator']);
        return this.ops.saveExamSchedule(payload, actor);
      case 'exams:mergeThirdLangToPus':
        requireRole(['Exam Coordinator']);
        return this.academics.mergeThirdLangToPus(payload, actor);

      case 'marks:saveBatch':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.academics.saveMarksBatch(payload, actor);
      case 'marks:saveCoScholastic':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.academics.saveCoScholasticGrades(payload, actor);

      case 'attendance:saveBatch':
        requireRole(['Teacher']);
        return this.academics.saveAttendanceBatch(payload, actor);

      case 'remedial:save':
        requireRole(['Exam Coordinator', 'Teacher']);
        return this.academics.saveRemedialPlan(payload, actor);

      case 'fees:saveHead':
        requireRole(['Accountant']);
        return this.ops.saveFeeHead(payload, actor);
      case 'fees:saveStructure':
        requireRole(['Accountant']);
        return this.ops.saveFeeStructureItem(payload, actor);
      case 'fees:collect':
        requireRole(['Accountant']);
        return this.ops.collectFee(payload, actor);
      case 'fees:cancelOrRefund':
        requireAdmin();
        return this.ops.cancelOrRefundFee(payload, actor);
      case 'fees:overrideEligibility':
        requireAdmin();
        return this.ops.approveExamEligibilityOverride(payload, actor);

      case 'accounting:saveAccount':
        requireRole(['Accountant']);
        return this.ops.saveAccount(payload, actor);
      case 'accounting:postJournal':
        requireRole(['Accountant']);
        return this.ops.postJournalEntry(payload, actor);

      case 'timetable:saveSlot':
        requireRole(['Exam Coordinator']);
        return this.ops.saveTimetableSlot(payload, actor);
      case 'timetable:autoGenerate':
        requireRole(['Exam Coordinator']);
        return { warnings: this.ops.autoGenerateTimetable(payload.sessionId, actor) };

      case 'seating:generate':
        requireRole(['Exam Coordinator']);
        return this.ops.generateSeatingPlan(payload, actor);
      case 'seating:swap':
        requireRole(['Exam Coordinator']);
        return this.ops.swapSeatingPositions(payload.planId, payload.seatAId, payload.seatBId, actor);

      case 'backups:create':
        requireAdmin();
        return this.ops.createBackup(payload?.backupType || 'Manual', actor);
      case 'backups:verify':
        if (user.role !== 'Admin' && user.role !== 'Principal') {
          throw new Error('This action requires Principal or Administrator authorization.');
        }
        return this.ops.verifyBackup(payload.backupId);
      case 'backups:restore':
        requireAdmin();
        return this.ops.restoreBackup(payload.backupId, actor);
      case 'backups:exportFullData':
        requireAdmin();
        return this.ops.exportFullDatabaseForCloud();
      case 'backups:importFullData':
        requireAdmin();
        return this.ops.importFullDatabaseFromCloud(payload, actor);

      case 'users:create':
        requireSuperAdmin();
        return this.auth.createUser(payload);
      case 'users:resetPassword':
        requireSuperAdmin();
        return this.auth.resetUserPassword(Number(payload.userId), String(payload.password || ''));
      case 'users:toggleActive':
        requireSuperAdmin();
        return this.auth.toggleUserActive(payload.userId, payload.active, user.id);
      case 'users:savePermissions':
        requireSuperAdmin();
        return this.auth.updateRolePermissions(payload.role, payload.permissions);
      case 'users:saveModuleConfig':
        requireSuperAdmin();
        return this.core.saveAppModuleConfig(payload, actor);

      case 'settings:savePreferences':
        return this.core.saveUiPreferences(payload, actor);
      case 'settings:exportBundle':
        if (user.role !== 'Admin' && user.role !== 'Principal') {
          throw new Error('This action requires Principal or Administrator authorization.');
        }
        return this.core.exportSettingsBundle();
      case 'settings:importBundle':
        requireAdmin();
        return this.core.importSettingsBundle(payload, actor);

      case 'cloud:markSynced':
        requireAdmin();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
             VALUES ('cloud_sync_state', ?, ?, datetime('now'))`
          )
          .run(
            JSON.stringify({
              lastBackupId: String(payload?.lastBackupId || ''),
              lastSyncedAt: Number(payload?.lastSyncedAt || Date.now()),
              schoolId: String(payload?.schoolId || ''),
            }),
            actor
          );
        return { ok: true };

      case 'notifications:markRead':
        this.db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(payload.id);
        return { ok: true };

      default:
        throw new Error(`Unknown ERP action: ${action}`);
    }
    })();

    if (
      !READ_ONLY_ACTIONS.has(action) &&
      action !== 'cloud:markSynced' &&
      action !== 'backups:importFullData' &&
      action !== 'notifications:markRead'
    ) {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO app_settings (setting_key, setting_value_json, updated_by, updated_at)
           VALUES ('cloud_last_mutation_at', ?, ?, datetime('now'))`
        )
        .run(JSON.stringify(Date.now()), actor);
    }

    return dispatchActionResult;
  }
}
