import { useEffect, useState } from 'react';
import { Plus, Trash2, Pencil, X, Check, Image as ImageIcon } from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, deleteDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { fileToLogoDataUrl } from '../lib/image';
import { clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { DEFAULT_LEVELS, DEFAULT_PERIODS, DEFAULT_SUBJECTS, getConfiguredPeriods, translations } from '../i18n';
import type { Currency, Language, SchoolClass, SchoolConfig, SubjectDef, Teacher, TermDef, UserProfile, UserRole } from '../types';
import { SchoolLogo } from './SchoolLogo';

interface SettingsViewProps {
  lang: Language;
  currentUid: string;
  schoolConfig: SchoolConfig;
  users: UserProfile[];
  teachers: Teacher[];
  subjects: SubjectDef[];
  classes: SchoolClass[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SettingsView({
  lang,
  currentUid,
  schoolConfig,
  users,
  teachers,
  subjects,
  classes,
  onReload,
  onNotify,
}: SettingsViewProps) {
  const t = translations[lang];
  const s = t.settings;

  const [schoolNameFr, setSchoolNameFr] = useState(schoolConfig.schoolNameFr);
  const [schoolNameAr, setSchoolNameAr] = useState(schoolConfig.schoolNameAr);
  const [academicYear, setAcademicYear] = useState(schoolConfig.academicYear);
  const [currency, setCurrency] = useState<Currency>(schoolConfig.currency);
  const [addressFr, setAddressFr] = useState(schoolConfig.addressFr ?? '');
  const [addressAr, setAddressAr] = useState(schoolConfig.addressAr ?? '');
  const [phone, setPhone] = useState(schoolConfig.phone ?? '');
  const [email, setEmail] = useState(schoolConfig.email ?? '');
  const [logoUrl, setLogoUrl] = useState(schoolConfig.logoUrl ?? '');
  const [logoError, setLogoError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLogoUrl(schoolConfig.logoUrl ?? '');
  }, [schoolConfig.logoUrl]);

  // Subject form
  const [subNameFr, setSubNameFr] = useState('');
  const [subNameAr, setSubNameAr] = useState('');
  const [subSaving, setSubSaving] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubFr, setEditSubFr] = useState('');
  const [editSubAr, setEditSubAr] = useState('');

  // Levels
  const levels = schoolConfig.levels?.length ? schoolConfig.levels : DEFAULT_LEVELS;
  const [newLevel, setNewLevel] = useState('');

  // Periods
  const periods = getConfiguredPeriods(schoolConfig.periods);
  const [periodDrafts, setPeriodDrafts] = useState<Record<string, { nameFr: string; nameAr: string }>>(() =>
    Object.fromEntries(periods.map((p) => [p.id, { nameFr: p.nameFr, nameAr: p.nameAr }]))
  );
  useEffect(() => {
    setPeriodDrafts(Object.fromEntries(periods.map((p) => [p.id, { nameFr: p.nameFr, nameAr: p.nameAr }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolConfig.periods]);

  // Class inline edit
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassLevel, setEditClassLevel] = useState('');
  const [editClassSection, setEditClassSection] = useState('');
  const [editClassCapacity, setEditClassCapacity] = useState('30');
  const [editClassSubjects, setEditClassSubjects] = useState<string[]>([]);

  const saveConfig = async (payload: Record<string, unknown>) => {
    await updateDoc(doc(db, 'schoolConfig', 'main'), {
      ...payload,
      updatedBy: currentUid,
      updatedAt: serverTimestamp(),
    });
    await onReload();
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      schoolNameFr: clampStr(schoolNameFr, 120),
      schoolNameAr: clampStr(schoolNameAr, 120),
      academicYear: clampStr(academicYear, 20),
      currency,
      logoUrl,
    };
    const optAddrFr = cleanOptionalStr(addressFr, 240);
    if (optAddrFr) payload.addressFr = optAddrFr;
    const optAddrAr = cleanOptionalStr(addressAr, 240);
    if (optAddrAr) payload.addressAr = optAddrAr;
    const optPhone = cleanOptionalStr(phone, 40);
    if (optPhone) payload.phone = optPhone;
    const optEmail = cleanOptionalStr(email, 180);
    if (optEmail) payload.email = optEmail;

    setSaving(true);
    try {
      await saveConfig(payload);
      onNotify('success', t.common.saved);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schoolConfig/main');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    setLogoError('');
    try {
      const dataUrl = await fileToLogoDataUrl(file);
      await saveConfig({ logoUrl: dataUrl });
      onNotify('success', t.common.saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setLogoError(msg);
      onNotify('error', msg);
    }
  };

  const handleResetLogo = async () => {
    setLogoError('');
    try {
      await saveConfig({ logoUrl: '' });
      onNotify('success', t.common.saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setLogoError(msg);
      onNotify('error', msg);
    }
  };

  const handleUpdateUserRole = async (u: UserProfile, role: UserRole, teacherId: string) => {
    try {
      const updates: Record<string, unknown> = {
        role,
        updatedAt: serverTimestamp(),
      };
      if (teacherId) updates.teacherId = teacherId;
      await updateDoc(doc(db, 'users', u.uid), updates);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameFr = clampStr(subNameFr, 80);
    const nameAr = clampStr(subNameAr, 80);
    if (!nameFr) return;
    const id = makeId('sub');
    setSubSaving(true);
    try {
      await setDoc(doc(db, 'subjects', id), {
        nameFr,
        nameAr,
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubNameFr('');
      setSubNameAr('');
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `subjects/${id}`);
    } finally {
      setSubSaving(false);
    }
  };

  const handleSeedDefaultSubjects = async () => {
    setSubSaving(true);
    try {
      for (const sub of DEFAULT_SUBJECTS) {
        if (subjects.some((x) => x.nameFr.toLowerCase() === sub.key.toLowerCase())) continue;
        const id = makeId('sub');
        await setDoc(doc(db, 'subjects', id), {
          nameFr: sub.key,
          nameAr: sub.ar,
          createdBy: currentUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t.common.error);
    } finally {
      setSubSaving(false);
    }
  };

  const startEditSubject = (sub: SubjectDef) => {
    setEditingSubjectId(sub.id);
    setEditSubFr(sub.nameFr);
    setEditSubAr(sub.nameAr || '');
  };

  const saveEditSubject = async () => {
    if (!editingSubjectId) return;
    const old = subjects.find((x) => x.id === editingSubjectId);
    const nameFr = clampStr(editSubFr, 80);
    if (!old || !nameFr) return;
    try {
      await updateDoc(doc(db, 'subjects', editingSubjectId), {
        nameFr,
        nameAr: clampStr(editSubAr, 80),
        updatedAt: serverTimestamp(),
      });
      // Propagate rename to classes using this subject
      if (old.nameFr !== nameFr) {
        for (const c of classes) {
          if (c.subjects?.includes(old.nameFr)) {
            await updateDoc(doc(db, 'classes', c.id), {
              subjects: (c.subjects ?? []).map((x) => (x === old.nameFr ? nameFr : x)),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      setEditingSubjectId(null);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `subjects/${editingSubjectId}`);
    }
  };

  const deleteSubject = async (sub: SubjectDef) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'subjects', sub.id));
      for (const c of classes) {
        if (c.subjects?.includes(sub.nameFr)) {
          await updateDoc(doc(db, 'classes', c.id), {
            subjects: (c.subjects ?? []).filter((x) => x !== sub.nameFr),
            updatedAt: serverTimestamp(),
          });
        }
      }
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${sub.id}`);
    }
  };

  const handleAddLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = clampStr(newLevel, 60);
    if (!label || levels.some((l) => l.toLowerCase() === label.toLowerCase())) return;
    try {
      await saveConfig({ levels: [...levels, label] });
      setNewLevel('');
      onNotify('success', t.common.saved);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schoolConfig/main');
    }
  };

  const handleDeleteLevel = async (label: string) => {
    try {
      await saveConfig({ levels: levels.filter((l) => l !== label) });
      onNotify('success', t.common.deleted);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schoolConfig/main');
    }
  };

  const handleSavePeriods = async (next: TermDef[]) => {
    try {
      await saveConfig({ periods: next });
      if (next.length) onNotify('success', t.common.saved);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schoolConfig/main');
    }
  };

  const handleBlurPeriod = (period: TermDef) => {
    const draft = periodDrafts[period.id];
    if (!draft) return;
    const nameFr = clampStr(draft.nameFr, 60) || period.nameFr;
    const nameAr = clampStr(draft.nameAr, 60) || period.nameAr;
    if (nameFr === period.nameFr && nameAr === period.nameAr) return;
    const next = periods.map((p) => (p.id === period.id ? { ...p, nameFr, nameAr } : p));
    setPeriodDrafts((prev) => ({ ...prev, [period.id]: { nameFr, nameAr } }));
    void handleSavePeriods(next);
  };

  const handleTogglePeriod = (period: TermDef) => {
    const next = periods.map((p) => {
      const d = periodDrafts[p.id] ?? { nameFr: p.nameFr, nameAr: p.nameAr };
      return p.id === period.id
        ? { ...p, nameFr: clampStr(d.nameFr, 60) || p.nameFr, nameAr: clampStr(d.nameAr, 60) || p.nameAr, enabled: !p.enabled }
        : { ...p, nameFr: clampStr(d.nameFr, 60) || p.nameFr, nameAr: clampStr(d.nameAr, 60) || p.nameAr };
    });
    void handleSavePeriods(next);
  };

  const startEditClass = (c: SchoolClass) => {
    setEditingClassId(c.id);
    setEditClassName(c.name);
    setEditClassLevel(c.level);
    setEditClassSection(c.section || '');
    setEditClassCapacity(String(c.capacity ?? 30));
    setEditClassSubjects(c.subjects ?? []);
  };

  const toggleClassSubject = (name: string) => {
    setEditClassSubjects((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const saveEditClass = async () => {
    if (!editingClassId) return;
    const name = clampStr(editClassName, 60);
    if (!name) return;
    try {
      await updateDoc(doc(db, 'classes', editingClassId), {
        name,
        level: clampStr(editClassLevel, 60),
        section: clampStr(editClassSection, 40),
        capacity: Math.max(1, Math.min(200, Number(editClassCapacity) || 30)),
        subjects: editClassSubjects,
        updatedAt: serverTimestamp(),
      });
      setEditingClassId(null);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `classes/${editingClassId}`);
    }
  };

  const deleteClass = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'classes', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `classes/${id}`);
    }
  };

  const subjectNames = subjects.map((x) => x.nameFr);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{s.title}</h1>
        <p className="text-sm text-slate-500 mt-1">{s.subtitle}</p>
      </div>

      {/* School Info */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl"
      >
        <h2 className="text-base font-semibold text-slate-900">{s.schoolInfo}</h2>
        <div className="flex flex-wrap items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <SchoolLogo
            logoUrl={logoUrl}
            alt={schoolNameFr}
            className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
          />
          <div className="flex-1 min-w-[200px]">
            <p className="text-xs font-medium text-slate-700">{s.schoolLogo}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{s.schoolLogoHelp}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" />
                {s.uploadLogo}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={handleResetLogo}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {s.resetLogo}
                </button>
              )}
            </div>
            {logoError && <p className="text-[11px] text-red-600 mt-1">{logoError}</p>}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.schoolNameFr}</label>
            <input type="text" required value={schoolNameFr} onChange={(e) => setSchoolNameFr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.schoolNameAr}</label>
            <input type="text" dir="rtl" required value={schoolNameAr} onChange={(e) => setSchoolNameAr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.academicYear}</label>
            <input type="text" required value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.currency}</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
              <option value="XOF">XOF (FCFA)</option>
              <option value="MAD">MAD (Dirham)</option>
              <option value="DZD">DZD (Dinar algérien)</option>
              <option value="TND">TND (Dinar tunisien)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.addressFr}</label>
            <input type="text" value={addressFr} onChange={(e) => setAddressFr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{s.addressAr}</label>
            <input type="text" dir="rtl" value={addressAr} onChange={(e) => setAddressAr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.phone}</label>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.email}</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
        </div>
        <div className="pt-2">
          <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer">
            {t.common.save}
          </button>
        </div>
      </form>

      {/* Subjects */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{s.subjects}</h2>
            <p className="text-xs text-slate-500 mt-1">{s.subjectsHint}</p>
          </div>
          {subjects.length === 0 && (
            <button type="button" onClick={handleSeedDefaultSubjects} disabled={subSaving} className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0">
              {s.loadDefaultSubjects}
            </button>
          )}
        </div>

        <form onSubmit={handleAddSubject} className="flex flex-col sm:flex-row gap-2">
          <input type="text" value={subNameFr} onChange={(e) => setSubNameFr(e.target.value)} placeholder={s.subjectNameFr} className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          <input type="text" dir="rtl" value={subNameAr} onChange={(e) => setSubNameAr(e.target.value)} placeholder={s.subjectNameAr} className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          <button type="submit" disabled={subSaving || !subNameFr.trim()} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer">
            <Plus className="w-4 h-4" /> {s.addSubject}
          </button>
        </form>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {subjects.length === 0 ? (
            <div className="px-4 py-6 text-sm text-slate-500 text-center">{s.noSubjects}</div>
          ) : (
            subjects.map((sub) => (
              <div key={sub.id} className="flex items-center gap-3 px-4 py-2.5">
                {editingSubjectId === sub.id ? (
                  <>
                    <input type="text" value={editSubFr} onChange={(e) => setEditSubFr(e.target.value)} className="flex-1 px-2 py-1.5 text-sm border border-slate-200 rounded-md" />
                    <input type="text" dir="rtl" value={editSubAr} onChange={(e) => setEditSubAr(e.target.value)} className="flex-1 px-2 py-1.5 text-sm border border-slate-200 rounded-md" />
                    <button type="button" onClick={saveEditSubject} className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"><Check className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setEditingSubjectId(null)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"><X className="w-4 h-4" /></button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm text-slate-900">{sub.nameFr}</span>
                    <span className="flex-1 text-sm text-slate-600" dir="rtl">{sub.nameAr || '—'}</span>
                    <button type="button" onClick={() => startEditSubject(sub)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"><Pencil className="w-4 h-4" /></button>
                    <button type="button" onClick={() => deleteSubject(sub)} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Levels */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{s.levels}</h2>
          <p className="text-xs text-slate-500 mt-1">{s.levelsHint}</p>
        </div>
        <form onSubmit={handleAddLevel} className="flex gap-2">
          <input type="text" value={newLevel} onChange={(e) => setNewLevel(e.target.value)} placeholder={s.levelName} className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          <button type="submit" disabled={!newLevel.trim()} className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer">
            <Plus className="w-4 h-4" /> {s.addLevel}
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {levels.length === 0 ? (
            <p className="text-sm text-slate-500">{s.noLevels}</p>
          ) : (
            levels.map((label) => (
              <span key={label} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg">
                {label}
                <button type="button" onClick={() => handleDeleteLevel(label)} title={t.common.delete} className="text-slate-400 hover:text-red-700 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Periods */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{s.periods}</h2>
          <p className="text-xs text-slate-500 mt-1">{s.periodsHint}</p>
        </div>
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {periods.map((p) => (
            <div key={p.id} className="grid grid-cols-1 sm:grid-cols-[auto_1fr_1fr_auto] items-center gap-3 px-4 py-2.5">
              <span className="text-xs font-mono font-semibold text-slate-500 w-8">{p.id}</span>
              <input
                type="text"
                value={periodDrafts[p.id]?.nameFr ?? p.nameFr}
                onChange={(e) => setPeriodDrafts((prev) => ({ ...prev, [p.id]: { nameFr: e.target.value, nameAr: prev[p.id]?.nameAr ?? p.nameAr } }))}
                onBlur={() => handleBlurPeriod(p)}
                placeholder={s.periodNameFr}
                className="px-2 py-1.5 text-sm border border-slate-200 rounded-md"
              />
              <input
                type="text"
                dir="rtl"
                value={periodDrafts[p.id]?.nameAr ?? p.nameAr}
                onChange={(e) => setPeriodDrafts((prev) => ({ ...prev, [p.id]: { nameFr: prev[p.id]?.nameFr ?? p.nameFr, nameAr: e.target.value } }))}
                onBlur={() => handleBlurPeriod(p)}
                placeholder={s.periodNameAr}
                className="px-2 py-1.5 text-sm border border-slate-200 rounded-md"
              />
              <button
                type="button"
                onClick={() => handleTogglePeriod(p)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  p.enabled ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}
              >
                {p.enabled ? s.enabled : t.common.inactive}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Classes management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{s.classes}</h2>
          <p className="text-xs text-slate-500 mt-1">{s.classesHint}</p>
        </div>
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {classes.length === 0 ? (
            <div className="px-4 py-6 text-sm text-slate-500 text-center">{t.students.emptyClasses}</div>
          ) : (
            classes.map((c) => (
              <div key={c.id} className="px-4 py-3">
                {editingClassId === c.id ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="text" value={editClassName} onChange={(e) => setEditClassName(e.target.value)} className="flex-1 min-w-[140px] px-2 py-1.5 text-sm border border-slate-200 rounded-md" placeholder={t.students.classNameLabel} />
                      <input type="text" list="settings-level-options" value={editClassLevel} onChange={(e) => setEditClassLevel(e.target.value)} className="w-28 px-2 py-1.5 text-sm border border-slate-200 rounded-md" placeholder={s.level} />
                      <input type="text" value={editClassSection} onChange={(e) => setEditClassSection(e.target.value)} className="w-24 px-2 py-1.5 text-sm border border-slate-200 rounded-md" placeholder={s.section} />
                      <input type="number" min={1} max={200} value={editClassCapacity} onChange={(e) => setEditClassCapacity(e.target.value)} className="w-20 px-2 py-1.5 text-sm border border-slate-200 rounded-md" />
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={saveEditClass} className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"><Check className="w-4 h-4" /></button>
                        <button type="button" onClick={() => setEditingClassId(null)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"><X className="w-4 h-4" /></button>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-600 mb-1.5">{s.classSubjects}</p>
                      {subjectNames.length === 0 ? (
                        <p className="text-xs text-slate-400">{s.noSubjects}</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {subjectNames.map((name) => (
                            <label key={name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                              editClassSubjects.includes(name) ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                            }`}>
                              <input
                                type="checkbox"
                                checked={editClassSubjects.includes(name)}
                                onChange={() => toggleClassSubject(name)}
                                className="sr-only"
                              />
                              {name}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="flex-1 text-sm font-medium text-slate-900">{c.name}</span>
                    <span className="text-xs text-slate-500">{c.level}{c.section ? ` / ${c.section}` : ''}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{c.capacity}</span>
                    <span className="text-xs text-slate-400 truncate max-w-[200px]" title={(c.subjects ?? []).join(', ')}>
                      {c.subjects?.length ? c.subjects.join(', ') : s.noClassSubjects}
                    </span>
                    <div className="flex items-center gap-1 sm:ml-auto">
                      <button type="button" onClick={() => startEditClass(c)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"><Pencil className="w-4 h-4" /></button>
                      <button type="button" onClick={() => deleteClass(c.id)} className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        <datalist id="settings-level-options">
          {levels.map((l) => <option key={l} value={l} />)}
        </datalist>
      </div>

      {/* Users & Roles */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-4xl">
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">{s.usersRoles}</h2>
          <p className="text-xs text-slate-500 mt-1">{s.usersHint}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 px-4 text-start">{t.common.name}</th>
                <th className="py-3 px-4 text-start">{t.common.email}</th>
                <th className="py-3 px-4 text-start">{t.common.status}</th>
                <th className="py-3 px-4 text-start">{s.linkedTeacher}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3 px-4 font-medium text-slate-900">{u.displayName}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.role}
                      disabled={u.uid === currentUid}
                      onChange={(e) => handleUpdateUserRole(u, e.target.value as UserRole, u.teacherId ?? '')}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="admin">{t.roleAdmin}</option>
                      <option value="teacher">{t.roleTeacher}</option>
                      <option value="parent">{t.roleParent}</option>
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={u.teacherId ?? ''}
                      onChange={(e) => handleUpdateUserRole(u, u.role, e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">{s.none}</option>
                      {teachers.map((tc) => (
                        <option key={tc.id} value={tc.id}>
                          {tc.fullName}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
