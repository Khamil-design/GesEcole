import type { Timestamp } from './firebase';

export type Language = 'fr' | 'ar';
export type UserRole = 'admin' | 'teacher' | 'parent';
export type Currency = 'XOF' | 'MAD' | 'DZD' | 'TND' | 'EUR';
export type Term = 'T1' | 'T2' | 'T3';
export type EvalType = 'devoir' | 'examen' | 'oral' | 'tp';
export type AttendanceStatus = 'absent' | 'late' | 'excused';
export type InvoiceTerm = 'INS' | 'T1' | 'T2' | 'T3' | 'OTHER';
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'overdue';
export type PaymentMethod = 'mobile_money' | 'card' | 'cash' | 'transfer';
export type ContractType = 'permanent' | 'vacataire';
export type WorkLogType = 'cours' | 'td' | 'surveillance' | 'conseil' | 'heures_sup';
export type WorkLogStatus = 'pending' | 'approved' | 'rejected';
export type PayrollStatus = 'draft' | 'approved' | 'paid';
export type MemoPriority = 'normal' | 'urgent';
export type NotifChannel = 'sms' | 'email' | 'both';
export type NotifCategory = 'absence' | 'grade' | 'tuition' | 'payment' | 'memo' | 'general';
export type NotifTarget = 'parent' | 'teacher' | 'class' | 'all_parents' | 'all_teachers';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  teacherId?: string;
  phone?: string;
  language: Language;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SubjectDef {
  id: string;
  nameFr: string;
  nameAr: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TermDef {
  id: Term;
  nameFr: string;
  nameAr: string;
  enabled: boolean;
}

export interface SchoolConfig {
  schoolNameFr: string;
  schoolNameAr: string;
  academicYear: string;
  currency: Currency;
  /** Custom school logo as a compressed data URL (offline-safe). */
  logoUrl?: string;
  addressFr?: string;
  addressAr?: string;
  phone?: string;
  email?: string;
  levels?: string[];
  periods?: TermDef[];
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface SchoolClass {
  id: string;
  name: string;
  level: string;
  section?: string;
  academicYear: string;
  capacity: number;
  homeroomTeacherId?: string;
  subjects?: string[];
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Student {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  arabicName?: string;
  photoUrl?: string;
  classId: string;
  className: string;
  dateOfBirth?: string;
  gender: 'M' | 'F';
  parentName: string;
  parentEmail: string;
  parentPhone?: string;
  annualTuition: number;
  enrollmentStatus: 'active' | 'inactive' | 'graduated';
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Grade {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  subject: string;
  term: Term;
  evalType: EvalType;
  score: number;
  maxScore: number;
  coefficient: number;
  date: string;
  teacherId?: string;
  teacherName?: string;
  parentEmail: string;
  comment?: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  className?: string;
  date: string;
  period?: string;
  subject?: string;
  status: AttendanceStatus;
  reason?: string;
  parentEmail: string;
  parentPhone?: string;
  alertSent: boolean;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Invoice {
  id: string;
  studentId: string;
  studentName: string;
  classId?: string;
  parentEmail: string;
  label: string;
  term: InvoiceTerm;
  amount: number;
  paidAmount: number;
  dueDate: string;
  status: InvoiceStatus;
  currency: Currency;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  id: string;
  reference: string;
  invoiceId: string;
  studentId: string;
  studentName: string;
  parentEmail: string;
  payerUid: string;
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  provider: string;
  maskedDetail: string;
  status: 'completed' | 'pending' | 'failed';
  paidAt: string;
  createdAt?: Timestamp;
}

export interface Teacher {
  id: string;
  fullName: string;
  arabicName?: string;
  email: string;
  phone?: string;
  subject: string;
  contractType: ContractType;
  hourlyRate: number;
  monthlyBaseHours: number;
  status: 'active' | 'leave' | 'inactive';
  userUid?: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ScheduleSlot {
  id: string;
  dayOfWeek: number; // 1 = Mon ... 6 = Sat
  startTime: string;
  endTime: string;
  durationHours: number;
  classId: string;
  className: string;
  subject: string;
  teacherId: string;
  teacherName: string;
  room?: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkLog {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  date: string;
  month: string; // YYYY-MM
  hours: number;
  type: WorkLogType;
  className?: string;
  subject?: string;
  notes?: string;
  status: WorkLogStatus;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payroll {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  month: string;
  regularHours: number;
  extraHours: number;
  hourlyRate: number;
  bonus: number;
  deductions: number;
  grossAmount: number;
  netAmount: number;
  currency: Currency;
  status: PayrollStatus;
  generatedAt: string;
  paidAt?: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Memo {
  id: string;
  title: string;
  content: string;
  priority: MemoPriority;
  audience: 'all_teachers' | 'specific';
  targetTeacherId?: string;
  publishedBy: string;
  publishedAt: string;
  acknowledgedBy: string[];
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  channel: NotifChannel;
  category: NotifCategory;
  title: string;
  message: string;
  recipientName: string;
  recipientEmail?: string;
  recipientPhone?: string;
  targetType: NotifTarget;
  status: 'queued' | 'sent' | 'logged';
  sentBy: string;
  sentByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ActiveTab =
  | 'dashboard'
  | 'students'
  | 'grades'
  | 'attendance'
  | 'reports'
  | 'tuition'
  | 'teachers'
  | 'schedules'
  | 'memos'
  | 'payroll'
  | 'notifications'
  | 'settings';

export interface DesktopUpdateStatus {
  status: 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

declare global {
  interface Window {
    gesecoleDesktop?: {
      isDesktop: boolean;
      getAppVersion: () => Promise<string>;
      checkForUpdates: () => Promise<{ version: string | null } | null>;
      installUpdate: () => Promise<void>;
      onUpdateStatus: (callback: (status: DesktopUpdateStatus) => void) => () => void;
    };
  }
}
