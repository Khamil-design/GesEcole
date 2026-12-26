import { useState } from 'react';
import { Plus, BellRing, Trash2, Check } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { getSubjectLabel, SUBJECTS, translations } from '../i18n';
import type { AttendanceRecord, AttendanceStatus, Language, SchoolClass, Student, SubjectDef, UserRole } from '../types';
import { Modal } from './Modal';

interface AttendanceViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentDisplayName: string;
  classes: SchoolClass[];
  students: Student[];
  attendance: AttendanceRecord[];
  subjects: SubjectDef[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function AttendanceView({
  lang,
  effectiveRole,
  currentUid,
  currentDisplayName,
  classes,
  students,
  attendance,
  subjects,
  onReload,
  onNotify,
}: AttendanceViewProps) {
  const t = translations[lang];
  const canEdit = effectiveRole === 'admin' || effectiveRole === 'teacher';

  const [filterStatus, setFilterStatus] = useState<'all' | AttendanceStatus>('all');
  const [filterClass, setFilterClass] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [studentId, setStudentId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [period, setPeriod] = useState('08:00 - 10:00');
  const subjectOptions = (subjects && subjects.length > 0) ? subjects.map((s) => ({ key: s.nameFr, ar: s.nameAr || s.nameFr })) : SUBJECTS;
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState<AttendanceStatus>('absent');
  const [reason, setReason] = useState('');
  const [sendAlertNow, setSendAlertNow] = useState(true);

  const openAdd = () => {
    setStudentId(students[0]?.id ?? '');
    setDate(new Date().toISOString().slice(0, 10));
    setPeriod('08:00 - 10:00');
    setSubject(subjectOptions[0]?.key ?? '');
    setStatus('absent');
    setReason('');
    setSendAlertNow(true);
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === studentId);
    if (!stu) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = makeId('att');
    const batch = writeBatch(db);
    const now = serverTimestamp();

    const attPayload: Record<string, unknown> = {
      studentId: stu.id,
      studentName: clampStr(`${stu.firstName} ${stu.lastName}`, 140),
      classId: stu.classId,
      className: clampStr(stu.className, 60),
      date: clampStr(date, 20),
      status,
      parentEmail: clampStr(stu.parentEmail, 180),
      alertSent: sendAlertNow,
      createdBy: currentUid,
      createdAt: now,
      updatedAt: now,
    };
    const optPeriod = cleanOptionalStr(period, 40);
    if (optPeriod) attPayload.period = optPeriod;
    const optSubject = cleanOptionalStr(subject, 80);
    if (optSubject) attPayload.subject = optSubject;
    const optReason = cleanOptionalStr(reason, 300);
    if (optReason) attPayload.reason = optReason;
    const optPhone = cleanOptionalStr(stu.parentPhone, 40);
    if (optPhone) attPayload.parentPhone = optPhone;

    batch.set(doc(db, 'attendance', id), attPayload);

    if (sendAlertNow) {
      const notifId = makeId('ntf');
      const statusLabel = t.attendance[status];
      const msg =
        lang === 'ar'
          ? `مرحباً ${stu.parentName}، نُعلمكم بتسجيل حالة «${statusLabel}» للتلميذ(ة) ${stu.firstName} ${stu.lastName} بتاريخ ${date}${optPeriod ? ` (${optPeriod})` : ''}.`
          : `Bonjour ${stu.parentName}, nous vous informons que ${stu.firstName} ${stu.lastName} a été enregistré(e) « ${statusLabel} » le ${date}${optPeriod ? ` (${optPeriod})` : ''}.`;
      const ntfPayload: Record<string, unknown> = {
        channel: 'both',
        category: 'absence',
        title: clampStr(`${statusLabel} — ${stu.firstName} ${stu.lastName}`, 160),
        message: clampStr(msg, 1200),
        recipientName: clampStr(stu.parentName, 120),
        recipientEmail: clampStr(stu.parentEmail, 180),
        targetType: 'parent',
        status: 'sent',
        sentBy: clampStr(currentDisplayName, 120),
        sentByUid: currentUid,
        createdAt: now,
        updatedAt: now,
      };
      if (optPhone) ntfPayload.recipientPhone = optPhone;
      batch.set(doc(db, 'notifications', notifId), ntfPayload);
    }

    setSaving(true);
    try {
      await batch.commit();
      setModalOpen(false);
      onNotify('success', sendAlertNow ? t.notifications.sentOk : t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAlertExisting = async (rec: AttendanceRecord) => {
    const stu = students.find((s) => s.id === rec.studentId);
    const notifId = makeId('ntf');
    const statusLabel = t.attendance[rec.status];
    const recipientName = stu?.parentName ?? rec.parentEmail;
    const msg =
      lang === 'ar'
        ? `تذكير: تسجيل «${statusLabel}» للتلميذ(ة) ${rec.studentName} بتاريخ ${rec.date}.`
        : `Rappel : « ${statusLabel} » enregistré(e) pour ${rec.studentName} le ${rec.date}.`;

    const ntfPayload: Record<string, unknown> = {
      channel: 'both',
      category: 'absence',
      title: clampStr(`${statusLabel} — ${rec.studentName}`, 160),
      message: clampStr(msg, 1200),
      recipientName: clampStr(recipientName, 120),
      recipientEmail: clampStr(rec.parentEmail, 180),
      targetType: 'parent',
      status: 'sent',
      sentBy: clampStr(currentDisplayName, 120),
      sentByUid: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (rec.parentPhone) ntfPayload.recipientPhone = clampStr(rec.parentPhone, 40);

    try {
      await setDoc(doc(db, 'notifications', notifId), ntfPayload);
      if (effectiveRole === 'admin' || rec.createdBy === currentUid) {
        await updateDoc(doc(db, 'attendance', rec.id), {
          alertSent: true,
          updatedAt: serverTimestamp(),
        });
      }
      onNotify('success', t.notifications.sentOk);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `notifications/${notifId}`);
    }
  };

  const handleMarkExcused = async (rec: AttendanceRecord) => {
    try {
      await updateDoc(doc(db, 'attendance', rec.id), {
        status: 'excused',
        updatedAt: serverTimestamp(),
      });
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attendance/${rec.id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'attendance', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendance/${id}`);
    }
  };

  const filtered = attendance.filter((rec) => {
    if (filterStatus !== 'all' && rec.status !== filterStatus) return false;
    if (filterClass !== 'all' && rec.classId !== filterClass) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.attendance.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.attendance.subtitle}</p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            disabled={students.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.attendance.addRecord}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'absent', 'late', 'excused'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterStatus === st ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? t.common.all : t.attendance[st]}
            </button>
          ))}
        </div>

        <select
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
        >
          <option value="all">{t.schedules.allClasses}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">{t.attendance.empty}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-4 text-start">{t.common.date}</th>
                  <th className="py-3 px-4 text-start">{t.common.student}</th>
                  <th className="py-3 px-4 text-start">{t.common.subject}</th>
                  <th className="py-3 px-4 text-start">{t.common.status}</th>
                  <th className="py-3 px-4 text-start">{t.attendance.reason}</th>
                  <th className="py-3 px-4 text-start">SMS / Email</th>
                  {canEdit && <th className="py-3 px-4 text-end">{t.common.actions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rec) => {
                  const canMutateRow = effectiveRole === 'admin' || rec.createdBy === currentUid;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.date}
                        {rec.period ? <div className="text-slate-400">{rec.period}</div> : null}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{rec.studentName}</div>
                        <div className="text-xs text-slate-500">{rec.className || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {rec.subject ? getSubjectLabel(rec.subject, lang, subjectOptions) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            rec.status === 'absent'
                              ? 'text-red-700'
                              : rec.status === 'late'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {t.attendance[rec.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">{rec.reason || '—'}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {rec.alertSent ? (
                          <span className="text-emerald-700 font-medium">{t.attendance.alertSent}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleAlertExisting(rec)}
                              title={t.attendance.alertParent}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              <BellRing className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">{t.attendance.alertParent}</span>
                            </button>
                            {canMutateRow && rec.status !== 'excused' && (
                              <button
                                type="button"
                                onClick={() => handleMarkExcused(rec)}
                                title={t.attendance.excused}
                                className="p-1.5 rounded-md text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            )}
                            {canMutateRow && (
                              <button
                                type="button"
                                onClick={() => handleDelete(rec.id)}
                                title={t.common.delete}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Attendance Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.attendance.addRecord}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.student}</label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} — {s.className}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date}</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.attendance.period}</label>
              <input
                type="text"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.subject}</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {subjectOptions.map((s) => (
                  <option key={s.key} value={s.key}>
                    {lang === 'ar' ? s.ar : s.key}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="absent">{t.attendance.absent}</option>
                <option value="late">{t.attendance.late}</option>
                <option value="excused">{t.attendance.excused}</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.attendance.reason}</label>
              <input
                type="text"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={sendAlertNow}
              onChange={(e) => setSendAlertNow(e.target.checked)}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span>{t.attendance.sendAlertNow}</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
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
    </div>
  );
}
