import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { getSubjectLabel, SUBJECTS, translations, WEEKDAYS } from '../i18n';
import type { Language, ScheduleSlot, SchoolClass, SubjectDef, Teacher, UserRole } from '../types';
import { Modal } from './Modal';

interface SchedulesViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  classes: SchoolClass[];
  teachers: Teacher[];
  schedules: ScheduleSlot[];
  subjects: SubjectDef[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function calcDurationHours(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(eh)) return 1;
  const diff = eh + (em || 0) / 60 - (sh + (sm || 0) / 60);
  return Math.max(0.5, Math.min(10, Math.round(diff * 2) / 2));
}

export function SchedulesView({
  lang,
  effectiveRole,
  currentUid,
  classes,
  teachers,
  schedules,
  subjects,
  onReload,
  onNotify,
}: SchedulesViewProps) {
  const t = translations[lang];
  const isAdmin = effectiveRole === 'admin';

  const [filterClass, setFilterClass] = useState('all');
  const [filterTeacher, setFilterTeacher] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [dayOfWeek, setDayOfWeek] = useState('1');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('10:00');
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const subjectOptions = (subjects && subjects.length > 0) ? subjects.map((s) => ({ key: s.nameFr, ar: s.nameAr || s.nameFr })) : SUBJECTS;
  const [subject, setSubject] = useState('');
  const [room, setRoom] = useState('Salle 101');
  const selectedClass = classes.find((c) => c.id === classId);
  const formSubjectOptions = selectedClass?.subjects?.length
    ? subjectOptions.filter((o) => selectedClass.subjects!.includes(o.key) || o.key === subject)
    : subjectOptions;

  const openAdd = () => {
    setDayOfWeek('1');
    setStartTime('08:00');
    setEndTime('10:00');
    setClassId(classes[0]?.id ?? '');
    setTeacherId(teachers[0]?.id ?? '');
    const firstClassSubjects = classes[0]?.subjects?.length
      ? subjectOptions.filter((o) => classes[0].subjects!.includes(o.key))
      : subjectOptions;
    setSubject(teachers[0]?.subject ?? (firstClassSubjects[0]?.key ?? subjectOptions[0]?.key ?? ''));
    setRoom('Salle 101');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === classId);
    const tch = teachers.find((tc) => tc.id === teacherId);
    if (!cls || !tch) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = makeId('sch');
    const durationHours = calcDurationHours(startTime, endTime);
    const payload: Record<string, unknown> = {
      dayOfWeek: clampNum(Number(dayOfWeek), 1, 6),
      startTime: clampStr(startTime, 10),
      endTime: clampStr(endTime, 10),
      durationHours,
      classId: cls.id,
      className: clampStr(cls.name, 60),
      subject: clampStr(subject, 80),
      teacherId: tch.id,
      teacherName: clampStr(tch.fullName, 120),
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const optRoom = cleanOptionalStr(room, 40);
    if (optRoom) payload.room = optRoom;

    setSaving(true);
    try {
      await setDoc(doc(db, 'schedules', id), payload);
      setModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `schedules/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'schedules', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `schedules/${id}`);
    }
  };

  const filtered = schedules.filter((sl) => {
    if (filterClass !== 'all' && sl.classId !== filterClass) return false;
    if (filterTeacher !== 'all' && sl.teacherId !== filterTeacher) return false;
    return true;
  });

  const weeklyTotal = filtered.reduce((sum, sl) => sum + sl.durationHours, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.schedules.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.schedules.subtitle}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            disabled={classes.length === 0 || teachers.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.schedules.addSlot}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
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

          {effectiveRole === 'admin' && (
            <select
              value={filterTeacher}
              onChange={(e) => setFilterTeacher(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{t.schedules.allTeachers}</option>
              {teachers.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.fullName}
                </option>
              ))}
            </select>
          )}
        </div>

        <p className="text-xs text-slate-600">
          {t.schedules.weeklyTotal}:{' '}
          <strong className="font-mono text-slate-900 tabular-nums">{weeklyTotal} h</strong>
        </p>
      </div>

      {/* Weekly 6-day Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {WEEKDAYS.map((day) => {
          const daySlots = filtered
            .filter((sl) => sl.dayOfWeek === day.id)
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          return (
            <div key={day.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  {lang === 'ar' ? day.ar : day.fr}
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {daySlots.reduce((s, x) => s + x.durationHours, 0)} h
                </span>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                {daySlots.length === 0 ? (
                  <p className="px-4 py-8 text-xs text-slate-400 text-center">{t.schedules.empty}</p>
                ) : (
                  daySlots.map((sl) => (
                    <div key={sl.id} className="px-4 py-3 flex items-start justify-between gap-2 hover:bg-slate-50/60">
                      <div className="min-w-0">
                        <p className="text-xs font-mono text-slate-500 tabular-nums">
                          {sl.startTime} – {sl.endTime} · {sl.durationHours}h
                        </p>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                          {getSubjectLabel(sl.subject, lang, subjectOptions)}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 truncate">
                          {sl.className} · {sl.teacherName}
                          {sl.room ? ` · ${sl.room}` : ''}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDelete(sl.id)}
                          className="p-1 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Slot Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.schedules.addSlot}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.schedules.day}</label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === 'ar' ? d.ar : d.fr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.schedules.startTime}</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.schedules.endTime}</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.class}</label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.teacher}</label>
              <select
                required
                value={teacherId}
                onChange={(e) => {
                  setTeacherId(e.target.value);
                  const found = teachers.find((tc) => tc.id === e.target.value);
                  if (found) setSubject(found.subject);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.subject}</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {formSubjectOptions.map((s) => (
                  <option key={s.key} value={s.key}>
                    {lang === 'ar' ? s.ar : s.key}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.schedules.room}</label>
              <input
                type="text"
                maxLength={40}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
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
    </div>
  );
}
