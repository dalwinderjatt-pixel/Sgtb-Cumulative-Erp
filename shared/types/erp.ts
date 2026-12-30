export type UserRole = 'Principal' | 'Admin' | 'Accountant' | 'Exam Coordinator' | 'Teacher';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  active: number;
}

export interface SchoolProfile {
  id: number;
  schoolName: string;
  shortName: string;
  address: string;
  village: string;
  district: string;
  state: string;
  pinCode: string;
  phone: string;
  email: string;
  affiliationNo: string;
  udiseCode: string;
  principalName: string;
  logoData: string;
  buildingImageData: string;
  principalPhotoData?: string;
  printHeaderNote: string;
  footerAttribution: string;
  showSchoolBuildingOnReportCard: number;
}

export interface AcademicSession {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: number;
  isActive: number;
}

export interface SchoolClass {
  id: number;
  name: string;
  code: string;
  stream: string;
  sortOrder: number;
  isActive: number;
}

export interface Section {
  id: number;
  classId: number;
  className?: string;
  name: string;
  roomId: number | null;
  classTeacherId: number | null;
  isActive: number;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  subjectType: 'Core' | 'Elective' | 'Co-Scholastic' | 'Language';
  defaultMaxMarks: number;
  defaultPassingMarks: number;
  isActive: number;
}

export interface ClassSubjectAllocation {
  id: number;
  sessionId: number;
  classId: number;
  sectionId: number | null;
  subjectId: number;
  subjectName?: string;
  subjectCode?: string;
  subjectType?: string;
  teacherId: number | null;
  teacherName?: string;
  maxMarks: number;
  passingMarks: number;
  periodsPerWeek: number;
  labType: 'none' | 'science_lab' | 'computer_lab' | 'maths_lab' | 'library' | 'games';
  applicableExams: string; // JSON array of exam IDs or 'ALL'
  isOptional?: number;
  isActive: number;
}

export interface Teacher {
  id: number;
  employeeCode: string;
  name: string;
  qualification: string;
  phone: string;
  email: string;
  primarySubject: string;
  maxPeriodsPerDay: number;
  isActive: number;
}

export interface Room {
  id: number;
  roomNumber: string;
  roomName: string;
  roomType: 'Classroom' | 'Exam Hall' | 'Science Lab' | 'Computer Lab' | 'Maths Lab' | 'Library';
  rows: number;
  cols: number;
  seatsPerDesk: number;
  capacity: number;
  isActive: number;
}

export interface Student {
  id: number;
  studentCode: string;
  admissionNo: string;
  rollNo: number;
  name: string;
  fatherName: string;
  motherName: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  classId: number;
  sectionId: number;
  className?: string;
  sectionName?: string;
  sessionId: number;
  category: string;
  religion: string;
  studentMobile: string;
  parentMobile: string;
  email: string;
  address: string;
  village: string;
  district: string;
  state: string;
  pinCode: string;
  admissionDate: string;
  previousSchool: string;
  house: string;
  photoData: string;
  bloodGroup?: string;
  motherMobile?: string;
  aadhaarNo?: string;
  lastClass?: string;
  previousResult?: string;
  streamGroup?: string;
  transport?: string;
  scholarship?: string;
  remarks?: string;
  status: 'Active' | 'Inactive' | 'Withdrawn' | 'Transferred';
  withdrawalDate?: string;
  withdrawalReason?: string;
  tcNumber?: string;
  tcDate?: string;
  excludedSubjectIds?: number[];
}

export interface ExamType {
  id: number;
  sessionId: number;
  name: string;
  code: string;
  examDate: string;
  maxMarks: number;
  passingMarks: number;
  weightage: number;
  sortOrder: number;
  isLocked: number;
  isApproved: number;
  approvedBy: string | null;
  isActive: number;
}

export interface GradingRule {
  id: number;
  grade: string;
  minPercentage: number;
  maxPercentage: number;
  gradePoint: number;
  remarks: string;
  isActive: number;
}

export interface MarkEntry {
  id?: number;
  sessionId: number;
  examId: number;
  classId: number;
  sectionId: number;
  subjectId: number;
  studentId: number;
  maxMarks: number;
  marksObtained: number | null;
  resultCode: string; // 'NUMERIC' | 'AB' | 'EX' | 'NA' | etc.
  remarks: string;
  isLocked: number;
  updatedBy?: string;
  updatedAt?: string;
}

export interface FeeHead {
  id: number;
  name: string;
  code: string;
  frequency: 'Monthly' | 'Annual' | 'One-Time';
  isActive: number;
}

export interface FeeStructureItem {
  id: number;
  sessionId: number;
  classId: number;
  className?: string;
  feeHeadId: number;
  feeHeadName?: string;
  frequency?: string;
  amount: number;
  isActive: number;
}

export interface FeeTransaction {
  id: number;
  receiptNo: string;
  sessionId: number;
  studentId: number;
  studentName?: string;
  studentCode?: string;
  className?: string;
  sectionName?: string;
  paymentDate: string;
  paymentMode: string;
  grossAmount: number;
  discountAmount: number;
  lateFeeAmount: number;
  netPaid: number;
  monthLabel: string;
  referenceNo: string;
  remarks: string;
  status: 'Posted' | 'Cancelled' | 'Refunded';
  cancelledReason?: string;
  createdBy: string;
  createdAt: string;
  items?: Array<{ feeHeadId: number; feeHeadName: string; amount: number }>;
}

export interface AccountingAccount {
  id: number;
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Income' | 'Expense' | 'Equity';
  openingBalance: number;
  isCashOrBank: number;
  isActive: number;
}

export interface JournalEntry {
  id: number;
  voucherNo: string;
  voucherType: 'Receipt' | 'Payment' | 'Journal' | 'Contra';
  entryDate: string;
  narration: string;
  totalDebit: number;
  totalCredit: number;
  createdBy: string;
  createdAt: string;
  lines?: JournalLine[];
}

export interface JournalLine {
  id?: number;
  journalId?: number;
  accountId: number;
  accountName?: string;
  accountCode?: string;
  debit: number;
  credit: number;
  lineNarration?: string;
}

export interface TimetableSlot {
  id?: number;
  sessionId: number;
  classId: number;
  sectionId: number;
  dayOfWeek: number; // 1=Mon .. 6=Sat
  periodNo: number; // 1..7
  subjectId: number | null;
  subjectName?: string;
  teacherId: number | null;
  teacherName?: string;
  roomId: number | null;
  roomNumber?: string;
  slotType: 'regular' | 'games' | 'library' | 'science_lab' | 'computer_lab' | 'maths_lab' | 'free';
}

export interface RemedialPlan {
  id: number;
  sessionId: number;
  studentId: number;
  studentName?: string;
  className?: string;
  sectionName?: string;
  rollNo?: number;
  subjectId: number;
  subjectName?: string;
  assignedTeacherId: number | null;
  teacherName?: string;
  weaknessReason: string;
  planDescription: string;
  startDate: string;
  reviewDate: string;
  baselineMarks: number;
  targetMarks: number;
  currentMarks: number | null;
  status: 'Planned' | 'In Progress' | 'Improved' | 'Completed';
  followupRemarks: string;
}

export interface BackupRecord {
  id: number;
  fileName: string;
  filePath: string;
  backupType: 'Manual' | 'Automatic' | 'Pre-Update' | 'Pre-Migration';
  sizeBytes: number;
  sha256: string;
  verified: number;
  createdBy: string;
  createdAt: string;
}
