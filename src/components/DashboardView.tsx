import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  ArrowUpRight,
  Users,
  CalendarX2,
  CreditCard,
  FileText,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import type {
  ActiveTab,
  AttendanceRecord,
  Currency,
  Grade,
  Invoice,
  Language,
  Memo,
  Payroll,
  ScheduleSlot,
  Student,
  UserRole,
  WorkLog,
} from '../types';
import { formatMoney, getSubjectLabel, getWeekdayLabel, translations } from '../i18n';

interface DashboardViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currency: Currency;
  students: Student[];
  grades: Grade[];
  attendance: AttendanceRecord[];
  invoices: Invoice[];
  memos: Memo[];
  workLogs: WorkLog[];
  payrolls: Payroll[];
  schedules: ScheduleSlot[];
  canSeed: boolean;
  seeding: boolean;
  onSeed: () => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

export function DashboardView({
  lang,
  effectiveRole,
  currency,
  students,
  grades,
  attendance,
  invoices,
  memos,
  workLogs,
  payrolls,
  schedules,
  canSeed,
  seeding,
  onSeed,
  onNavigate,
}: DashboardViewProps) {
  const t = translations[lang];

  const totalBilled = invoices.reduce((sum, i) => sum + i.amount, 0);
  const totalCollected = invoices.reduce((sum, i) => sum + i.paidAmount, 0);
  const totalRemaining = Math.max(0, totalBilled - totalCollected);
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  const avgGrade =
    grades.length > 0
      ? grades.reduce((sum, g) => sum + (g.score / g.maxScore) * 20 * g.coefficient, 0) /
        Math.max(1, grades.reduce((sum, g) => sum + g.coefficient, 0))
      : null;

  const pendingHours = workLogs
    .filter((w) => w.status === 'pending')
    .reduce((sum, w) => sum + w.hours, 0);

  const monthStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const monthlyPayroll = payrolls
    .filter((p) => p.month === monthStr)
    .reduce((sum, p) => sum + p.netAmount, 0);

  // Subject averages chart data
  const subjectMap = new Map<string, { sum: number; coef: number }>();
  for (const g of grades) {
    const prev = subjectMap.get(g.subject) ?? { sum: 0, coef: 0 };
    prev.sum += (g.score / g.maxScore) * 20 * g.coefficient;
    prev.coef += g.coefficient;
    subjectMap.set(g.subject, prev);
  }
  const subjectChartData = Array.from(subjectMap.entries())
    .map(([subject, val]) => ({
      name: getSubjectLabel(subject, lang),
      avg: Math.round((val.sum / Math.max(1, val.coef)) * 100) / 100,
    }))
    .slice(0, 6);

  const tuitionChartData = [
    { name: t.dashboard.collected, value: totalCollected, color: '#0F172A' },
    { name: t.dashboard.remaining, value: totalRemaining, color: '#CBD5E1' },
  ];

  const subtitle =
    effectiveRole === 'parent'
      ? t.dashboard.parentSubtitle
      : effectiveRole === 'teacher'
      ? t.dashboard.teacherSubtitle
      : t.dashboard.subtitle;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.dashboard.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
        </div>

        {canSeed && students.length === 0 && (
          <button
            type="button"
            onClick={onSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#E4C989]" />
            <span>{seeding ? t.seeding : t.seedButton}</span>
          </button>
        )}
      </div>

      {/* Onboarding Banner for empty admin workspace */}
      {canSeed && students.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <img
              src="/src/assets/images/classroom_preview_1798230130367.jpg"
              alt="Horizon Scolaire Classroom"
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-lg object-cover hidden sm:block shrink-0 bg-slate-100"
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t.seedTitle}</h2>
              <p className="text-sm text-slate-600 mt-1 max-w-xl">{t.seedDesc}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSeed}
            disabled={seeding}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding ? t.seeding : t.seedButton}
          </button>
        </div>
      )}

      {/* KPI Row — Single horizontal strip with hairline dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {effectiveRole === 'parent' ? (
          <>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.myChildren}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{students.length}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.avgGrade}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
                {avgGrade !== null ? `${avgGrade.toFixed(2)}/20` : '—'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.attendanceIssues}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{attendance.length}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.balanceDue}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
                {formatMoney(totalRemaining, currency, lang)}
              </p>
            </div>
          </>
        ) : effectiveRole === 'teacher' ? (
          <>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.myClassesToday}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{schedules.length}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.avgGrade}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
                {avgGrade !== null ? `${avgGrade.toFixed(2)}/20` : '—'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.pendingMemos}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{memos.length}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.pendingHours}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{pendingHours} h</p>
            </div>
          </>
        ) : (
          <>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.totalStudents}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{students.length}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.avgGrade}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
                {avgGrade !== null ? `${avgGrade.toFixed(2)}/20` : '—'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.collectionRate}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">{collectionRate}%</p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {formatMoney(totalCollected, currency, lang)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">{t.dashboard.payrollMonth}</p>
              <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
                {monthlyPayroll > 0 ? formatMoney(monthlyPayroll, currency, lang) : `${pendingHours} h`}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {monthlyPayroll > 0 ? monthStr : t.dashboard.pendingHours}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.gradesChartTitle}</h2>
            <button
              type="button"
              onClick={() => onNavigate('grades')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              {t.nav.grades}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {subjectChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              {t.dashboard.noDataChart}
            </div>
          ) : (
            <div className="h-56 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 20]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value: unknown) => [`${Number(value).toFixed(2)} / 20`, t.grades.average]}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                  />
                  <Bar dataKey="avg" radius={[4, 4, 0, 0]} maxBarSize={42} fill="#0F172A" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveRole === 'teacher' ? t.nav.schedules : t.dashboard.tuitionChartTitle}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate(effectiveRole === 'teacher' ? 'schedules' : 'tuition')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              {effectiveRole === 'teacher' ? t.nav.schedules : t.nav.tuition}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {effectiveRole === 'teacher' ? (
            <div className="space-y-3">
              {schedules.slice(0, 5).map((slot) => (
                <div
                  key={slot.id}
                  className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-0 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">{getSubjectLabel(slot.subject, lang)}</p>
                    <p className="text-xs text-slate-500">
                      {getWeekdayLabel(slot.dayOfWeek, lang)} · {slot.startTime}–{slot.endTime} · {slot.className}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 tabular-nums">{slot.room || '—'}</span>
                </div>
              ))}
              {schedules.length === 0 && (
                <p className="text-sm text-slate-400 py-8 text-center">{t.schedules.empty}</p>
              )}
            </div>
          ) : totalBilled === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              {t.dashboard.noDataChart}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-44 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={tuitionChartData}
                    layout="vertical"
                    margin={{ top: 8, right: 16, left: 16, bottom: 0 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fontSize: 12, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                      width={96}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatMoney(Number(val), currency, lang), t.common.amount]}
                      contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                    />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={28}>
                      {tuitionChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500">{t.dashboard.collected}</span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatMoney(totalCollected, currency, lang)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{t.dashboard.remaining}</span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatMoney(totalRemaining, currency, lang)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom List Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.recentAbsences}</h2>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              {t.common.all}
            </button>
          </div>
          {attendance.length === 0 ? (
            <p className="text-sm text-slate-400 py-6">{t.attendance.empty}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {attendance.slice(0, 5).map((rec) => (
                <div key={rec.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{rec.studentName}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {rec.date}
                      {rec.subject ? ` · ${getSubjectLabel(rec.subject, lang)}` : ''}
                      {rec.reason ? ` · ${rec.reason}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      rec.status === 'absent'
                        ? 'text-red-700'
                        : rec.status === 'late'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {t.attendance[rec.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveRole === 'parent' ? t.dashboard.quickActions : t.dashboard.recentMemos}
            </h2>
          </div>

          {effectiveRole === 'parent' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="flex items-center gap-3 p-3.5 text-start border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">{t.nav.reports}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tuition')}
                className="flex items-center gap-3 p-3.5 text-start border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <CreditCard className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">{t.dashboard.payNow}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('grades')}
                className="flex items-center gap-3 p-3.5 text-start border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">{t.nav.grades}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="flex items-center gap-3 p-3.5 text-start border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <CalendarX2 className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">{t.nav.attendance}</span>
              </button>
            </div>
          ) : memos.length === 0 ? (
            <p className="text-sm text-slate-400 py-6">{t.memos.empty}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {memos.slice(0, 4).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onNavigate('memos')}
                  className="w-full py-3 text-start flex items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{m.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {m.publishedAt} · {m.publishedBy}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      m.priority === 'urgent' ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    {m.priority === 'urgent' ? t.common.urgent : t.common.normal}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Admin Nav Strip */}
      {effectiveRole === 'admin' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="flex items-center gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.students.addStudent}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="flex items-center gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.grades.addGrade}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tuition')}
            className="flex items-center gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <CreditCard className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.tuition.newInvoice}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payroll')}
            className="flex items-center gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.payroll.generateAll}</span>
          </button>
        </div>
      )}
    </div>
  );
}
