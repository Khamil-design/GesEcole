import { useState } from 'react';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { getActivePeriods, getPeriodLabel, getSubjectLabel, SUBJECTS, translations } from '../i18n';
import type { EvalType, Grade, Language, SchoolClass, SchoolConfig, Student, SubjectDef, Teacher, Term, UserRole } from '../types';
import { Modal } from './Modal';

interface GradesViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentDisplayName: string;
  schoolConfig: SchoolConfig;
  classes: SchoolClass[];
  students: Student[];
  teachers: Teacher[];
  grades: Grade[];
  subjects: SubjectDef[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function GradesView({
  lang,
  effectiveRole,
  currentUid,
  currentDisplayName,
  schoolConfig,
  classes,
  students,
  teachers,
  grades,
  subjects,
  onReload,
  onNotify,
}: GradesViewProps) {
  const t = translations[lang];
  const canEdit = effectiveRole === 'admin' || effectiveRole === 'teacher';

  const [filterTerm, setFilterTerm] = useState<'all' | Term>('all');
  const [filterClass, setFilterClass] = useState('all');
  const [filterSubject, setFilterSubject] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Grade | null>(null);
  const [saving, setSaving] = useState(false);

  const [studentId, setStudentId] = useState('');
  const subjectOptions = (subjects && subjects.length > 0) ? subjects.map((s) => ({ key: s.nameFr, ar: s.nameAr || s.nameFr })) : SUBJECTS;
  const activePeriods = getActivePeriods(schoolConfig.periods);
  const availableTerms: Term[] = activePeriods.length ? activePeriods.map((p) => p.id) : ['T1', 'T2', 'T3'];
  const selectedClassForFilter = filterClass !== 'all' ? classes.find((c) => c.id === filterClass) : undefined;
  const filterSubjectOptions = selectedClassForFilter?.subjects?.length
    ? subjectOptions.filter((o) => selectedClassForFilter.subjects!.includes(o.key))
    : subjectOptions;
  const selectedStudent = students.find((s) => s.id === studentId);
  const selectedStudentClass = selectedStudent ? classes.find((c) => c.id === selectedStudent.classId) : undefined;
  const formSubjectOptions = selectedStudentClass?.subjects?.length
    ? subjectOptions.filter((o) => selectedStudentClass.subjects!.includes(o.key) || o.key === subject)
    : subjectOptions;
  const [subject, setSubject] = useState('');
  const [term, setTerm] = useState<Term>(availableTerms[0] ?? 'T1');
  const [evalType, setEvalType] = useState<EvalType>('devoir');
  const [score, setScore] = useState('14');
  const [coefficient, setCoefficient] = useState('2');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [comment, setComment] = useState('');

  const openAdd = () => {
    setEditing(null);
    setStudentId(students[0]?.id ?? '');
    const firstStu = students[0];
    const firstCls = firstStu ? classes.find((c) => c.id === firstStu.classId) : undefined;
    const firstSubs = firstCls?.subjects?.length
      ? subjectOptions.filter((o) => firstCls.subjects!.includes(o.key))
      : subjectOptions;
    setSubject(firstSubs[0]?.key ?? '');
    setTerm(availableTerms[0] ?? 'T1');
    setEvalType('devoir');
    setScore('14');
    setCoefficient('2');
    setDate(new Date().toISOString().slice(0, 10));
    setComment('');
    setModalOpen(true);
  };

  const openEdit = (g: Grade) => {
    setEditing(g);
    setStudentId(g.studentId);
    setSubject(g.subject);
    setTerm(g.term);
    setEvalType(g.evalType);
    setScore(String(g.score));
    setCoefficient(String(g.coefficient));
    setDate(g.date);
    setComment(g.comment ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === studentId);
    if (!stu) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = editing?.id ?? makeId('grd');
    const matchedTeacher = teachers.find((tc) => tc.userUid === currentUid);

    const payload: Record<string, unknown> = {
      studentId: stu.id,
      studentName: clampStr(`${stu.firstName} ${stu.lastName}`, 140),
      classId: stu.classId,
      subject: clampStr(subject, 80),
      term,
      evalType,
      score: clampNum(Number(score), 0, 20),
      maxScore: 20,
      coefficient: clampNum(Number(coefficient), 0.5, 12),
      date: clampStr(date, 20),
      teacherName: clampStr(matchedTeacher?.fullName ?? currentDisplayName, 120),
      parentEmail: clampStr(stu.parentEmail, 180),
      createdBy: editing?.createdBy ?? currentUid,
      updatedAt: serverTimestamp(),
    };
    if (matchedTeacher?.id) payload.teacherId = matchedTeacher.id;
    const optComment = cleanOptionalStr(comment, 300);
    if (optComment) payload.comment = optComment;

    setSaving(true);
    try {
      if (editing) {
        await updateDoc(doc(db, 'grades', id), payload);
      } else {
        payload.createdAt = serverTimestamp();
        await setDoc(doc(db, 'grades', id), payload);
      }
      setModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, `grades/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'grades', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `grades/${id}`);
    }
  };

  const filtered = grades.filter((g) => {
    if (filterTerm !== 'all' && g.term !== filterTerm) return false;
    if (filterClass !== 'all' && g.classId !== filterClass) return false;
    if (filterSubject !== 'all' && g.subject !== filterSubject) return false;
    return true;
  });

  const weightedAvg =
    filtered.length > 0
      ? filtered.reduce((sum, g) => sum + (g.score / g.maxScore) * 20 * g.coefficient, 0) /
        Math.max(1, filtered.reduce((sum, g) => sum + g.coefficient, 0))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.grades.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.grades.subtitle}</p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            disabled={students.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.grades.addGrade}
          </button>
        )}
      </div>

      {/* Filters + Live Average */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', ...availableTerms] as const).map((tm) => (
              <button
                key={tm}
                type="button"
                onClick={() => setFilterTerm(tm)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterTerm === tm ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tm === 'all' ? t.common.all : getPeriodLabel(tm, lang, schoolConfig.periods)}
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

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">{t.common.subject}: {t.common.all}</option>
            {filterSubjectOptions.map((s) => (
              <option key={s.key} value={s.key}>
                {lang === 'ar' ? s.ar : s.key}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-600">
          {t.grades.average}:{' '}
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {weightedAvg !== null ? `${weightedAvg.toFixed(2)} / 20` : '—'}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">{t.grades.empty}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-4 text-start">{t.common.student}</th>
                  <th className="py-3 px-4 text-start">{t.common.subject}</th>
                  <th className="py-3 px-4 text-start">{t.common.term}</th>
                  <th className="py-3 px-4 text-start">{t.grades.evalType}</th>
                  <th className="py-3 px-4 text-end">{t.grades.score}</th>
                  <th className="py-3 px-4 text-end">{t.grades.coefficient}</th>
                  <th className="py-3 px-4 text-start">{t.grades.comment}</th>
                  {canEdit && <th className="py-3 px-4 text-end">{t.common.actions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((g) => {
                  const canMutateRow = effectiveRole === 'admin' || g.createdBy === currentUid;
                  return (
                    <tr key={g.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">{g.studentName}</td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {getSubjectLabel(g.subject, lang, subjectOptions)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{g.term}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{t.grades[g.evalType]}</td>
                      <td className="py-3 px-4 text-end font-mono font-semibold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            g.score >= 14
                              ? 'text-emerald-700'
                              : g.score >= 10
                              ? 'text-slate-900'
                              : 'text-red-700'
                          }
                        >
                          {g.score.toFixed(1)}/{g.maxScore}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs text-slate-600 tabular-nums">
                        {g.coefficient}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">{g.comment || '—'}</td>
                      {canEdit && (
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          {canMutateRow ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(g)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(g.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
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

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.common.edit : t.grades.addGrade}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.student}</label>
              <select
                required
                disabled={Boolean(editing)}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} — {s.className}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.term}</label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value as Term)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {availableTerms.map((tm) => (
                  <option key={tm} value={tm}>
                    {getPeriodLabel(tm, lang, schoolConfig.periods)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.grades.evalType}</label>
              <select
                value={evalType}
                onChange={(e) => setEvalType(e.target.value as EvalType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="devoir">{t.grades.devoir}</option>
                <option value="examen">{t.grades.examen}</option>
                <option value="oral">{t.grades.oral}</option>
                <option value="tp">{t.grades.tp}</option>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.grades.score}</label>
              <input
                type="number"
                step="0.25"
                min={0}
                max={20}
                required
                value={score}
                onChange={(e) => setScore(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.grades.coefficient}</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={12}
                required
                value={coefficient}
                onChange={(e) => setCoefficient(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.grades.comment}</label>
              <input
                type="text"
                maxLength={300}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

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
