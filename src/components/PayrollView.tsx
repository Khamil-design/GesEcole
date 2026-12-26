import { useState } from 'react';
import { Calculator, Check, Plus, Printer, Trash2, X, Info } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { formatMoney, SUBJECTS, translations } from '../i18n';
import type {
  Currency,
  Language,
  Payroll,
  ScheduleSlot,
  SchoolConfig,
  SubjectDef,
  Teacher,
  UserRole,
  WorkLog,
  WorkLogType,
} from '../types';
import { Modal } from './Modal';
import { SchoolLogo } from './SchoolLogo';

interface PayrollViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentEmail: string;
  schoolConfig: SchoolConfig;
  currency: Currency;
  teachers: Teacher[];
  schedules: ScheduleSlot[];
  workLogs: WorkLog[];
  payrolls: Payroll[];
  subjects: SubjectDef[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function PayrollView({
  lang,
  effectiveRole,
  currentUid,
  currentEmail,
  schoolConfig,
  currency,
  teachers,
  schedules,
  workLogs,
  payrolls,
  subjects,
  onReload,
  onNotify,
}: PayrollViewProps) {
  const t = translations[lang];
  const isAdmin = effectiveRole === 'admin';

  const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [subTab, setSubTab] = useState<'slips' | 'logs'>('slips');

  // Work log modal
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logTeacherId, setLogTeacherId] = useState('');
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [logHours, setLogHours] = useState('2');
  const [logType, setLogType] = useState<WorkLogType>('cours');
  const subjectOptions = (subjects && subjects.length > 0) ? subjects.map((s) => ({ key: s.nameFr, ar: s.nameAr || s.nameFr })) : SUBJECTS;
  const [logSubject, setLogSubject] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Payslip print modal
  const [selectedSlip, setSelectedSlip] = useState<Payroll | null>(null);

  const openLogHours = () => {
    const selfTeacher = teachers.find((tc) => tc.email.toLowerCase() === currentEmail.toLowerCase());
    setLogTeacherId(selfTeacher?.id ?? teachers[0]?.id ?? '');
    setLogDate(new Date().toISOString().slice(0, 10));
    setLogHours('2');
    setLogType('cours');
    setLogNotes('');
    setLogModalOpen(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const tch = teachers.find((tc) => tc.id === logTeacherId);
    if (!tch) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = makeId('wkl');
    const month = logDate.slice(0, 7);
    const payload: Record<string, unknown> = {
      teacherId: tch.id,
      teacherName: clampStr(tch.fullName, 120),
      teacherEmail: clampStr(tch.email, 180),
      date: clampStr(logDate, 20),
      month,
      hours: clampNum(Number(logHours), 0.25, 24),
      type: logType,
      subject: clampStr(logSubject, 80),
      status: isAdmin ? 'approved' : 'pending',
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const optNotes = cleanOptionalStr(logNotes, 240);
    if (optNotes) payload.notes = optNotes;

    setSaving(true);
    try {
      await setDoc(doc(db, 'workLogs', id), payload);
      setLogModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workLogs/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleLogStatus = async (log: WorkLog, next: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'workLogs', log.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `workLogs/${log.id}`);
    }
  };

  const handleDeleteLog = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'workLogs', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `workLogs/${id}`);
    }
  };

  const handleGenerateMonthlyPayroll = async () => {
    if (teachers.length === 0) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();
      const todayIso = new Date().toISOString().slice(0, 10);

      for (const tc of teachers.filter((x) => x.status === 'active')) {
        const monthLogs = workLogs.filter(
          (w) => w.teacherId === tc.id && w.month === selectedMonth && w.status === 'approved'
        );

        let regularHours = 0;
        let extraHours = 0;

        if (monthLogs.length > 0) {
          for (const w of monthLogs) {
            if (w.type === 'heures_sup') {
              extraHours += w.hours;
            } else {
              regularHours += w.hours;
            }
          }
        } else {
          // Automatic fallback: project weekly timetable × 4 weeks
          const weeklyHours = schedules
            .filter((sl) => sl.teacherId === tc.id)
            .reduce((s, sl) => s + sl.durationHours, 0);
          regularHours = weeklyHours > 0 ? weeklyHours * 4 : tc.monthlyBaseHours;
        }

        const grossAmount = Math.round(
          regularHours * tc.hourlyRate + extraHours * tc.hourlyRate * 1.25
        );
        const bonus = 0;
        const deductions = 0;
        const netAmount = Math.max(0, grossAmount + bonus - deductions);

        const existingSlip = payrolls.find(
          (p) => p.teacherId === tc.id && p.month === selectedMonth
        );
        const id = existingSlip?.id ?? `payr_${tc.id}_${selectedMonth.replace('-', '')}`;

        batch.set(doc(db, 'payrolls', id), {
          teacherId: tc.id,
          teacherName: clampStr(tc.fullName, 120),
          teacherEmail: clampStr(tc.email, 180),
          month: selectedMonth,
          regularHours,
          extraHours,
          hourlyRate: tc.hourlyRate,
          bonus,
          deductions,
          grossAmount,
          netAmount,
          currency,
          status: existingSlip?.status ?? 'draft',
          generatedAt: todayIso,
          createdBy: existingSlip?.createdBy ?? currentUid,
          createdAt: existingSlip?.createdAt ?? now,
          updatedAt: now,
        });
      }

      await batch.commit();
      setSubTab('slips');
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'payrolls');
    } finally {
      setSaving(false);
    }
  };

  const handleSlipStatus = async (slip: Payroll, status: 'approved' | 'paid') => {
    try {
      await updateDoc(doc(db, 'payrolls', slip.id), {
        status,
        ...(status === 'paid' ? { paidAt: new Date().toISOString().slice(0, 10) } : {}),
        updatedAt: serverTimestamp(),
      });
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payrolls/${slip.id}`);
    }
  };

  const monthLogs = workLogs.filter((w) => w.month === selectedMonth);
  const monthSlips = payrolls.filter((p) => p.month === selectedMonth);
  const totalNet = monthSlips.reduce((s, p) => s + p.netAmount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.payroll.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.payroll.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            onClick={openLogHours}
            disabled={teachers.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.payroll.logHours}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={handleGenerateMonthlyPayroll}
              disabled={saving || teachers.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calculator className="w-4 h-4" />
              {t.payroll.generateAll}
            </button>
          )}
        </div>
      </div>

      {/* Formula Info Banner */}
      <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl p-4 no-print">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium text-slate-800">{t.payroll.formulaNote}</p>
          <p className="text-slate-500 mt-0.5">{t.payroll.sourceHint}</p>
        </div>
      </div>

      {/* Tabs + Total */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('slips')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'slips' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.payroll.slipsTab} ({monthSlips.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'logs' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.payroll.logsTab} ({monthLogs.length})
          </button>
        </div>

        <p className="text-xs text-slate-600">
          {t.common.total}:{' '}
          <strong className="font-mono text-slate-900 tabular-nums">
            {formatMoney(totalNet, currency, lang)}
          </strong>
        </p>
      </div>

      {subTab === 'slips' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          {monthSlips.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">{t.payroll.emptySlips}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-start">{t.common.teacher}</th>
                    <th className="py-3 px-4 text-end">{t.payroll.regularHours}</th>
                    <th className="py-3 px-4 text-end">{t.payroll.extraHours}</th>
                    <th className="py-3 px-4 text-end">{t.teachers.hourlyRate}</th>
                    <th className="py-3 px-4 text-end">{t.payroll.net}</th>
                    <th className="py-3 px-4 text-start">{t.common.status}</th>
                    <th className="py-3 px-4 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthSlips.map((slip) => (
                    <tr key={slip.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{slip.teacherName}</div>
                        <div className="text-xs text-slate-500">{slip.month}</div>
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs tabular-nums text-slate-700">
                        {slip.regularHours} h
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs tabular-nums text-slate-700">
                        {slip.extraHours} h
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs tabular-nums text-slate-600">
                        {formatMoney(slip.hourlyRate, slip.currency, lang)}
                      </td>
                      <td className="py-3 px-4 text-end font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(slip.netAmount, slip.currency, lang)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            slip.status === 'paid'
                              ? 'text-emerald-700'
                              : slip.status === 'approved'
                              ? 'text-slate-800'
                              : 'text-amber-700'
                          }`}
                        >
                          {t.payroll[slip.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isAdmin && slip.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleSlipStatus(slip, 'approved')}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              {t.payroll.approve}
                            </button>
                          )}
                          {isAdmin && slip.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleSlipStatus(slip, 'paid')}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                            >
                              {t.payroll.markPaid}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedSlip(slip)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          {monthLogs.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">{t.payroll.emptyLogs}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-start">{t.common.date}</th>
                    <th className="py-3 px-4 text-start">{t.common.teacher}</th>
                    <th className="py-3 px-4 text-start">{t.payroll.type}</th>
                    <th className="py-3 px-4 text-end">{t.common.hours}</th>
                    <th className="py-3 px-4 text-start">{t.common.notes}</th>
                    <th className="py-3 px-4 text-start">{t.common.status}</th>
                    <th className="py-3 px-4 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthLogs.map((wl) => (
                    <tr key={wl.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {wl.date}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{wl.teacherName}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{t.payroll.types[wl.type]}</td>
                      <td className="py-3 px-4 text-end font-mono font-semibold tabular-nums text-slate-900">
                        {wl.hours} h
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 truncate max-w-xs">{wl.notes || '—'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            wl.status === 'approved'
                              ? 'text-emerald-700'
                              : wl.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {t.payroll[wl.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isAdmin && wl.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleLogStatus(wl, 'approved')}
                                title={t.payroll.approve}
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLogStatus(wl, 'rejected')}
                                title={t.payroll.reject}
                                className="p-1.5 rounded-md text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {(isAdmin || (wl.createdBy === currentUid && wl.status === 'pending')) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLog(wl.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Log Hours Modal */}
      <Modal open={logModalOpen} onClose={() => setLogModalOpen(false)} title={t.payroll.logHours}>
        <form onSubmit={handleSaveLog} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.teacher}</label>
              <select
                required
                value={logTeacherId}
                onChange={(e) => setLogTeacherId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.fullName} — {formatMoney(tc.hourlyRate, currency, lang)}/h
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date}</label>
              <input
                type="date"
                required
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.hours}</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={24}
                required
                value={logHours}
                onChange={(e) => setLogHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.payroll.type}</label>
              <select
                value={logType}
                onChange={(e) => setLogType(e.target.value as WorkLogType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="cours">{t.payroll.types.cours}</option>
                <option value="td">{t.payroll.types.td}</option>
                <option value="surveillance">{t.payroll.types.surveillance}</option>
                <option value="conseil">{t.payroll.types.conseil}</option>
                <option value="heures_sup">{t.payroll.types.heures_sup}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.subject}</label>
              <select
                value={logSubject}
                onChange={(e) => setLogSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {subjectOptions.map((s) => (
                  <option key={s.key} value={s.key}>
                    {lang === 'ar' ? s.ar : s.key}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                maxLength={240}
                value={logNotes}
                onChange={(e) => setLogNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Payslip Modal */}
      <Modal
        open={Boolean(selectedSlip)}
        onClose={() => setSelectedSlip(null)}
        title={t.payroll.payslipTitle}
        size="md"
      >
        {selectedSlip && (
          <div className="space-y-5 print-container">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <SchoolLogo
                  logoUrl={schoolConfig.logoUrl}
                  alt={lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">
                    {lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{t.payroll.payslipTitle}</p>
                </div>
              </div>
              <div className="text-end font-mono text-xs text-slate-600 shrink-0">
                <p>{selectedSlip.month}</p>
                <p className="mt-0.5">{t.payroll[selectedSlip.status]}</p>
              </div>
            </div>

            <div className="text-sm">
              <p className="font-semibold text-slate-900">{selectedSlip.teacherName}</p>
              <p className="text-xs text-slate-500">{selectedSlip.teacherEmail}</p>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-600">
                  {t.payroll.regularHours} ({selectedSlip.regularHours} h ×{' '}
                  {formatMoney(selectedSlip.hourlyRate, selectedSlip.currency, lang)})
                </span>
                <span className="font-mono tabular-nums">
                  {formatMoney(selectedSlip.regularHours * selectedSlip.hourlyRate, selectedSlip.currency, lang)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-600">
                  {t.payroll.extraHours} ({selectedSlip.extraHours} h)
                </span>
                <span className="font-mono tabular-nums">
                  {formatMoney(
                    selectedSlip.extraHours * selectedSlip.hourlyRate * 1.25,
                    selectedSlip.currency,
                    lang
                  )}
                </span>
              </div>
              <div className="flex justify-between px-4 py-3 bg-slate-50 font-semibold">
                <span className="text-slate-900">{t.payroll.net}</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatMoney(selectedSlip.netAmount, selectedSlip.currency, lang)}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {t.common.print}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
