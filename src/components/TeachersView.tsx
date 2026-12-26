import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, cleanOptionalStr, isValidEmail, makeId } from '../lib/validation';
import { formatMoney, getSubjectLabel, SUBJECTS, translations } from '../i18n';
import type { ContractType, Currency, Language, ScheduleSlot, SubjectDef, Teacher, UserRole } from '../types';
import { Modal } from './Modal';

interface TeachersViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currency: Currency;
  teachers: Teacher[];
  schedules: ScheduleSlot[];
  subjects: SubjectDef[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function TeachersView({
  lang,
  effectiveRole,
  currentUid,
  currency,
  teachers,
  schedules,
  subjects,
  onReload,
  onNotify,
}: TeachersViewProps) {
  const t = translations[lang];
  const isAdmin = effectiveRole === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [arabicName, setArabicName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const subjectOptions = (subjects && subjects.length > 0)
    ? subjects.map((s) => ({ key: s.nameFr, ar: s.nameAr || s.nameFr }))
    : SUBJECTS;
  const [subject, setSubject] = useState('');
  const [contractType, setContractType] = useState<ContractType>('permanent');
  const [hourlyRate, setHourlyRate] = useState('7000');
  const [monthlyBaseHours, setMonthlyBaseHours] = useState('64');
  const [status, setStatus] = useState<'active' | 'leave' | 'inactive'>('active');

  const openAdd = () => {
    setEditing(null);
    setFullName('');
    setArabicName('');
    setEmail('');
    setPhone('');
    setSubject(subjectOptions[0]?.key ?? '');
    setContractType('permanent');
    setHourlyRate('7000');
    setMonthlyBaseHours('64');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (tc: Teacher) => {
    setEditing(tc);
    setFullName(tc.fullName);
    setArabicName(tc.arabicName ?? '');
    setEmail(tc.email);
    setPhone(tc.phone ?? '');
    setSubject(tc.subject);
    setContractType(tc.contractType);
    setHourlyRate(String(tc.hourlyRate));
    setMonthlyBaseHours(String(tc.monthlyBaseHours));
    setStatus(tc.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !isValidEmail(email)) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = editing?.id ?? makeId('tch');
    const payload: Record<string, unknown> = {
      fullName: clampStr(fullName, 120),
      email: clampStr(email.toLowerCase(), 180),
      subject: clampStr(subject, 80),
      contractType,
      hourlyRate: clampNum(Number(hourlyRate), 0, 1000000),
      monthlyBaseHours: clampNum(Number(monthlyBaseHours), 0, 300),
      status,
      createdBy: editing?.createdBy ?? currentUid,
      updatedAt: serverTimestamp(),
    };
    const optArabic = cleanOptionalStr(arabicName, 120);
    if (optArabic) payload.arabicName = optArabic;
    const optPhone = cleanOptionalStr(phone, 40);
    if (optPhone) payload.phone = optPhone;
    if (editing?.userUid) payload.userUid = editing.userUid;

    setSaving(true);
    try {
      if (editing) {
        await updateDoc(doc(db, 'teachers', id), payload);
      } else {
        payload.createdAt = serverTimestamp();
        await setDoc(doc(db, 'teachers', id), payload);
      }
      setModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, `teachers/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'teachers', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `teachers/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.teachers.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.teachers.subtitle}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.teachers.addTeacher}
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {teachers.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">{t.teachers.empty}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-4 text-start">{t.common.teacher}</th>
                  <th className="py-3 px-4 text-start">{t.common.subject}</th>
                  <th className="py-3 px-4 text-start">{t.teachers.contractType}</th>
                  <th className="py-3 px-4 text-end">{t.teachers.hourlyRate}</th>
                  <th className="py-3 px-4 text-end">{t.teachers.scheduledHours}</th>
                  <th className="py-3 px-4 text-start">{t.common.status}</th>
                  {isAdmin && <th className="py-3 px-4 text-end">{t.common.actions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map((tc) => {
                  const weeklyHours = schedules
                    .filter((sl) => sl.teacherId === tc.id)
                    .reduce((s, sl) => s + sl.durationHours, 0);
                  return (
                    <tr key={tc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {lang === 'ar' && tc.arabicName ? tc.arabicName : tc.fullName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {tc.email}
                          {tc.phone ? ` · ${tc.phone}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {getSubjectLabel(tc.subject, lang, subjectOptions)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {t.teachers[tc.contractType]}
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {formatMoney(tc.hourlyRate, currency, lang)}/h
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {weeklyHours} h
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            tc.status === 'active'
                              ? 'text-emerald-700'
                              : tc.status === 'leave'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {t.common[tc.status]}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(tc)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(tc.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.common.edit : t.teachers.addTeacher}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.name}</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.teachers.arabicName}</label>
              <input
                type="text"
                dir="rtl"
                value={arabicName}
                onChange={(e) => setArabicName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.email}</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.phone}</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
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
                    {lang === 'ar' ? (s.ar || s.key) : s.key}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.teachers.contractType}</label>
              <select
                value={contractType}
                onChange={(e) => setContractType(e.target.value as ContractType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="permanent">{t.teachers.permanent}</option>
                <option value="vacataire">{t.teachers.vacataire}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.teachers.hourlyRate}</label>
              <input
                type="number"
                min={0}
                required
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.teachers.baseHours}</label>
              <input
                type="number"
                min={0}
                max={300}
                required
                value={monthlyBaseHours}
                onChange={(e) => setMonthlyBaseHours(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'leave' | 'inactive')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="active">{t.common.active}</option>
                <option value="leave">{t.common.leave}</option>
                <option value="inactive">{t.common.inactive}</option>
              </select>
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
