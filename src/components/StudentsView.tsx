import { useState } from 'react';
import { Plus, Search, Pencil, Trash2, FileText, Upload, Download, Image as ImageIcon, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, deleteDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, cleanOptionalStr, isValidEmail, makeId } from '../lib/validation';
import { fileToPhotoDataUrl } from '../lib/image';
import {
  downloadStudentTemplate,
  normalizeHeader,
  parseStudentWorkbook,
  type DuplicateMode,
  type ImportPreview,
  type StudentImportRow,
} from '../lib/studentImport';
import { DEFAULT_LEVELS, formatMoney, translations } from '../i18n';
import type { Currency, Language, SchoolClass, Student, SubjectDef, Teacher, UserRole } from '../types';
import { Modal } from './Modal';

interface StudentsViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currency: Currency;
  academicYear: string;
  classes: SchoolClass[];
  students: Student[];
  teachers: Teacher[];
  subjects: SubjectDef[];
  levels?: string[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onOpenReport: (studentId: string) => void;
}

type PhotoIndex = {
  byName: Map<string, string>;
  byMatricule: Map<string, string>;
};

export function StudentsView({
  lang,
  effectiveRole,
  currentUid,
  currency,
  academicYear,
  classes,
  students,
  teachers,
  subjects,
  levels,
  onReload,
  onNotify,
  onOpenReport,
}: StudentsViewProps) {
  const t = translations[lang];
  const levelOptions = levels?.length ? levels : DEFAULT_LEVELS;
  const subjectNames = subjects.map((x) => x.nameFr);
  const isAdmin = effectiveRole === 'admin';
  const [subTab, setSubTab] = useState<'students' | 'classes'>('students');
  const [search, setSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState('all');

  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [saving, setSaving] = useState(false);

  // Student form state
  const [matricule, setMatricule] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [arabicName, setArabicName] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [classId, setClassId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'M' | 'F'>('F');
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [annualTuition, setAnnualTuition] = useState('450000');
  const [enrollmentStatus, setEnrollmentStatus] = useState<'active' | 'inactive' | 'graduated'>('active');

  // Class form state
  const [cName, setCName] = useState('');
  const [cLevel, setCLevel] = useState(levelOptions[2] ?? levelOptions[0] ?? '');
  const [cSection, setCSection] = useState('');
  const [cCapacity, setCCapacity] = useState('30');
  const [cHomeroom, setCHomeroom] = useState('');
  const [cSubjects, setCSubjects] = useState<string[]>([]);

  // Excel import state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importBuffer, setImportBuffer] = useState<ArrayBuffer | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importParseError, setImportParseError] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>('skip');
  const [createMissingClasses, setCreateMissingClasses] = useState(true);
  const [photoIndex, setPhotoIndex] = useState<PhotoIndex>({ byName: new Map(), byMatricule: new Map() });
  const [photoCount, setPhotoCount] = useState(0);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  const buildPreview = (buffer: ArrayBuffer, mode: DuplicateMode) => {
    try {
      const preview = parseStudentWorkbook(buffer, {
        existingStudents: students.map((s) => ({
          id: s.id,
          matricule: s.matricule,
          firstName: s.firstName,
          lastName: s.lastName,
          classId: s.classId,
        })),
        duplicateMode: mode,
        defaultTuition: clampNum(Number(annualTuition) || 450000, 0, 100000000),
        academicYear,
      });
      setImportPreview(preview);
      setImportParseError('');
    } catch (err) {
      setImportPreview(null);
      setImportParseError(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleImportFileChange = async (file: File | undefined) => {
    if (!file) return;
    setImportFileName(file.name);
    setImportParseError('');
    setImportProgress('');
    try {
      const buffer = await file.arrayBuffer();
      setImportBuffer(buffer);
      buildPreview(buffer, duplicateMode);
    } catch {
      setImportParseError(t.common.error);
    }
  };

  const handleDuplicateModeChange = (mode: DuplicateMode) => {
    setDuplicateMode(mode);
    if (importBuffer) buildPreview(importBuffer, mode);
  };

  const handleImportPhotosChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const byName = new Map<string, string>();
    const byMatricule = new Map<string, string>();
    const errors: string[] = [];
    let ok = 0;
    for (const file of Array.from(files)) {
      try {
        const url = await fileToPhotoDataUrl(file);
        const base = normalizeHeader(file.name.replace(/\.[^.]+$/, ''));
        const stem = normalizeHeader(file.name);
        if (base) byName.set(base, url);
        if (stem) byName.set(stem, url);
        if (base) byMatricule.set(base, url);
        ok++;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    setPhotoIndex({ byName, byMatricule });
    setPhotoCount(ok);
    if (errors.length) onNotify('error', errors[0]);
  };

  const resolvePhoto = (row: StudentImportRow, photoIdx: PhotoIndex): string | undefined => {
    if (row.photoUrl) return row.photoUrl;
    const hint = normalizeHeader(row.photoFileHint ?? row.matricule);
    const direct =
      photoIdx.byName.get(hint) ??
      photoIdx.byMatricule.get(hint) ??
      photoIdx.byName.get(normalizeHeader(`${row.firstName} ${row.lastName}`)) ??
      photoIdx.byName.get(normalizeHeader(`${row.lastName} ${row.firstName}`));
    return direct;
  };

  const openImportModal = () => {
    setImportFileName('');
    setImportBuffer(null);
    setImportPreview(null);
    setImportParseError('');
    setImportProgress('');
    setDuplicateMode('skip');
    setCreateMissingClasses(true);
    setPhotoIndex({ byName: new Map(), byMatricule: new Map() });
    setPhotoCount(0);
    setImportModalOpen(true);
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    const actionable = importPreview.rows.filter((r) => r.data && (r.action === 'create' || r.action === 'update'));
    const classByNorm = new Map<string, SchoolClass>();
    for (const c of classes) classByNorm.set(normalizeHeader(c.name), c);

    setImporting(true);
    let created = 0;
    let updated = 0;
    let failed = 0;
    const newClassMap = new Map<string, SchoolClass>();
    try {
      for (let i = 0; i < actionable.length; i++) {
        const row = actionable[i];
        const data = row.data!;
        setImportProgress(`${i + 1} / ${actionable.length}`);
        const normClass = normalizeHeader(data.className);
        let cls = classByNorm.get(normClass) ?? newClassMap.get(normClass);
        if (!cls) {
          if (!createMissingClasses) {
            failed++;
            continue;
          }
          const matchedLevel = levelOptions.find((l) => normalizeHeader(data.className).includes(normalizeHeader(l)));
          const newClass: SchoolClass = {
            id: makeId('cls'),
            name: clampStr(data.className, 60),
            level: matchedLevel ?? levelOptions[2] ?? levelOptions[0] ?? 'Collège',
            academicYear: clampStr(academicYear, 20),
            capacity: 30,
            subjects: classes[0]?.subjects ?? [],
            createdBy: currentUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(doc(db, 'classes', newClass.id), {
            ...newClass,
            createdAt: newClass.createdAt,
            updatedAt: newClass.updatedAt,
          });
          newClassMap.set(normClass, newClass);
          cls = newClass;
        }

        const payload: Record<string, unknown> = {
          matricule: clampStr(data.matricule, 40).replace(/[^a-zA-Z0-9_-]/g, '-') || makeId('stu').slice(0, 12),
          firstName: clampStr(data.firstName, 80),
          lastName: clampStr(data.lastName, 80),
          classId: cls.id,
          className: clampStr(cls.name, 60),
          gender: data.gender,
          parentName: clampStr(data.parentName, 120),
          parentEmail: clampStr(data.parentEmail.toLowerCase(), 180),
          annualTuition: clampNum(data.annualTuition, 0, 100000000),
          enrollmentStatus: data.enrollmentStatus,
          createdBy: row.duplicateId
            ? students.find((s) => s.id === row.duplicateId)?.createdBy ?? currentUid
            : currentUid,
          updatedAt: serverTimestamp(),
        };
        if (data.arabicName) payload.arabicName = clampStr(data.arabicName, 120);
        if (data.dateOfBirth) payload.dateOfBirth = clampStr(data.dateOfBirth, 20);
        if (data.parentPhone) payload.parentPhone = clampStr(data.parentPhone, 40);
        const photo = resolvePhoto(data, photoIndex);
        if (photo) payload.photoUrl = photo;

        try {
          if (row.action === 'update' && row.duplicateId) {
            await updateDoc(doc(db, 'students', row.duplicateId), payload);
            updated++;
          } else {
            payload.createdAt = serverTimestamp();
            await setDoc(doc(db, 'students', row.targetId ?? makeId('stu')), payload);
            created++;
          }
        } catch {
          failed++;
        }
      }
      onNotify(
        failed > 0 ? 'error' : 'success',
        `${t.students.importDone} : ${created} ${t.students.toCreate}, ${updated} ${t.students.toUpdate}, ${failed} ${t.students.invalidRows}`
      );
      setImportModalOpen(false);
      await onReload();
    } catch (err) {
      const message = err instanceof Error ? err.message : t.common.error;
      onNotify('error', message);
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const openAddStudent = () => {
    setEditingStudent(null);
    setMatricule(`HS-${new Date().getFullYear()}-${String(students.length + 1).padStart(3, '0')}`);
    setFirstName('');
    setLastName('');
    setArabicName('');
    setPhotoDataUrl('');
    setPhotoError('');
    setClassId(classes[0]?.id ?? '');
    setDateOfBirth('2012-01-01');
    setGender('F');
    setParentName('');
    setParentEmail('');
    setParentPhone('');
    setAnnualTuition('450000');
    setEnrollmentStatus('active');
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setMatricule(s.matricule);
    setFirstName(s.firstName);
    setLastName(s.lastName);
    setArabicName(s.arabicName ?? '');
    setPhotoDataUrl(s.photoUrl ?? '');
    setPhotoError('');
    setClassId(s.classId);
    setDateOfBirth(s.dateOfBirth ?? '');
    setGender(s.gender);
    setParentName(s.parentName);
    setParentEmail(s.parentEmail);
    setParentPhone(s.parentPhone ?? '');
    setAnnualTuition(String(s.annualTuition));
    setEnrollmentStatus(s.enrollmentStatus);
    setStudentModalOpen(true);
  };

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    try {
      setPhotoDataUrl(await fileToPhotoDataUrl(file));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : t.common.error);
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !classId || !parentName.trim() || !isValidEmail(parentEmail)) {
      onNotify('error', t.common.requiredFields);
      return;
    }
    const cls = classes.find((c) => c.id === classId);
    const id = editingStudent?.id ?? makeId('stu');
    const cleanMatricule = clampStr(matricule, 40).replace(/[^a-zA-Z0-9_-]/g, '-') || id.slice(0, 12);

    const payload: Record<string, unknown> = {
      matricule: cleanMatricule,
      firstName: clampStr(firstName, 80),
      lastName: clampStr(lastName, 80),
      classId,
      className: clampStr(cls?.name ?? '—', 60),
      gender,
      parentName: clampStr(parentName, 120),
      parentEmail: clampStr(parentEmail.toLowerCase(), 180),
      annualTuition: clampNum(Number(annualTuition), 0, 100000000),
      enrollmentStatus,
      createdBy: editingStudent?.createdBy ?? currentUid,
      updatedAt: serverTimestamp(),
    };
    if (editingStudent || photoDataUrl) payload.photoUrl = photoDataUrl;
    const optArabic = cleanOptionalStr(arabicName, 120);
    if (optArabic) payload.arabicName = optArabic;
    const optDob = cleanOptionalStr(dateOfBirth, 20);
    if (optDob) payload.dateOfBirth = optDob;
    const optPhone = cleanOptionalStr(parentPhone, 40);
    if (optPhone) payload.parentPhone = optPhone;

    setSaving(true);
    try {
      if (editingStudent) {
        await updateDoc(doc(db, 'students', id), payload);
      } else {
        payload.createdAt = serverTimestamp();
        await setDoc(doc(db, 'students', id), payload);
      }
      setStudentModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, editingStudent ? OperationType.UPDATE : OperationType.CREATE, `students/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'students', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `students/${id}`);
    }
  };

  const openAddClass = () => {
    setEditingClass(null);
    setCName('');
    setCLevel(levelOptions[2] ?? levelOptions[0] ?? '');
    setCSection('');
    setCCapacity('30');
    setCHomeroom('');
    setCSubjects([]);
    setClassModalOpen(true);
  };

  const openEditClass = (c: SchoolClass) => {
    setEditingClass(c);
    setCName(c.name);
    setCLevel(c.level);
    setCSection(c.section ?? '');
    setCCapacity(String(c.capacity ?? 30));
    setCHomeroom(c.homeroomTeacherId ?? '');
    setCSubjects(c.subjects ?? []);
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cLevel.trim()) {
      onNotify('error', t.common.requiredFields);
      return;
    }
    const id = editingClass?.id ?? makeId('cls');
    const payload: Record<string, unknown> = {
      name: clampStr(cName, 60),
      level: clampStr(cLevel, 60),
      academicYear: clampStr(academicYear, 20),
      capacity: clampNum(Number(cCapacity), 1, 200),
      createdBy: editingClass?.createdBy ?? currentUid,
      updatedAt: serverTimestamp(),
    };
    const optSection = cleanOptionalStr(cSection, 40);
    if (optSection) payload.section = optSection;
    const optHome = cleanOptionalStr(cHomeroom, 128);
    if (optHome) payload.homeroomTeacherId = optHome;
    payload.subjects = cSubjects;

    setSaving(true);
    try {
      if (editingClass) {
        await updateDoc(doc(db, 'classes', id), payload);
      } else {
        payload.createdAt = serverTimestamp();
        await setDoc(doc(db, 'classes', id), payload);
      }
      setClassModalOpen(false);
      setEditingClass(null);
      setCName('');
      setCSection('');
      setCSubjects([]);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, editingClass ? OperationType.UPDATE : OperationType.CREATE, `classes/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClass = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'classes', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `classes/${id}`);
    }
  };

  const filteredStudents = students.filter((s) => {
    if (filterClassId !== 'all' && s.classId !== filterClassId) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
      (s.arabicName ?? '').toLowerCase().includes(q) ||
      s.matricule.toLowerCase().includes(q) ||
      s.parentEmail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.students.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.students.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={openImportModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {t.students.importExcel}
              </button>
              <button
                type="button"
                onClick={openAddClass}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.students.addClass}
              </button>
              <button
                type="button"
                onClick={openAddStudent}
                disabled={classes.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t.students.addStudent}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-navigation + Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('students')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'students' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.students.studentsTab} ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('classes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'classes' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.students.classesTab} ({classes.length})
          </button>
        </div>

        {subTab === 'students' && (
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.common.search}
                className="w-full ps-9 pe-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            >
              <option value="all">{t.schedules.allClasses}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Students Table */}
      {subTab === 'students' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredStudents.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">{t.students.emptyStudents}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-start">{t.students.matricule}</th>
                    <th className="py-3 px-4 text-start">{t.common.student}</th>
                    <th className="py-3 px-4 text-start">{t.common.class}</th>
                    <th className="py-3 px-4 text-start">{t.students.parentName}</th>
                    <th className="py-3 px-4 text-end">{t.students.annualTuition}</th>
                    <th className="py-3 px-4 text-start">{t.common.status}</th>
                    <th className="py-3 px-4 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {s.matricule}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {s.photoUrl ? (
                            <img
                              src={s.photoUrl}
                              alt={`${s.firstName} ${s.lastName}`}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-500 shrink-0">
                              {s.firstName.charAt(0)}
                              {s.lastName.charAt(0)}
                            </div>
                          )}
                          <div>
                            <div className="font-medium text-slate-900">
                              {lang === 'ar' && s.arabicName ? s.arabicName : `${s.firstName} ${s.lastName}`}
                            </div>
                            <div className="text-xs text-slate-500">
                              {lang === 'ar' ? `${s.firstName} ${s.lastName}` : s.arabicName || (s.dateOfBirth ?? '')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{s.className}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{s.parentName}</div>
                        <div className="text-xs text-slate-500">{s.parentEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-end font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {formatMoney(s.annualTuition, currency, lang)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            s.enrollmentStatus === 'active'
                              ? 'text-emerald-700'
                              : s.enrollmentStatus === 'graduated'
                              ? 'text-slate-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {t.common[s.enrollmentStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenReport(s.id)}
                            title={t.students.viewReport}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditStudent(s)}
                                title={t.common.edit}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(s.id)}
                                title={t.common.delete}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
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
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.length === 0 ? (
            <div className="col-span-full bg-white border border-slate-200 rounded-xl py-12 px-6 text-center text-sm text-slate-500">
              {t.students.emptyClasses}
            </div>
          ) : (
            classes.map((c) => {
              const count = students.filter((s) => s.classId === c.id).length;
              const homeroom = teachers.find((tc) => tc.id === c.homeroomTeacherId);
              return (
                <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">{c.name}</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {c.level}
                        {c.section ? ` · ${c.section}` : ''} · {c.academicYear}
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditClass(c)}
                          title={t.common.edit}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(c.id)}
                          title={t.common.delete}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono tabular-nums">
                        {count} / {c.capacity} {t.students.enrolledCount}
                      </span>
                      <span className="truncate">{homeroom ? homeroom.fullName : '—'}</span>
                    </div>
                    {c.subjects && c.subjects.length > 0 && (
                      <div className="text-[11px] text-slate-400 truncate" title={c.subjects.join(', ')}>
                        {c.subjects.join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add/Edit Student Modal */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title={editingStudent ? t.common.edit : t.students.addStudent}
        size="lg"
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            {photoDataUrl ? (
              <img
                src={photoDataUrl}
                alt={t.students.photo}
                className="w-16 h-16 rounded-full object-cover border border-slate-200 bg-white shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                <ImageIcon className="w-6 h-6" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.photo}</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoChange(e.target.files?.[0])}
                className="block w-full text-xs text-slate-600 file:me-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
              />
              <p className="text-[11px] text-slate-400 mt-1">{t.students.photoHelp}</p>
              {photoError && <p className="text-[11px] text-red-600 mt-1">{photoError}</p>}
              {photoDataUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl('')}
                  className="text-[11px] font-medium text-red-600 hover:underline mt-1 cursor-pointer"
                >
                  {t.students.removePhoto}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.matricule}</label>
              <input
                type="text"
                required
                value={matricule}
                onChange={(e) => setMatricule(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.class}</label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.firstName}</label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.lastName}</label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.arabicName}</label>
              <input
                type="text"
                dir="rtl"
                value={arabicName}
                onChange={(e) => setArabicName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.dob}</label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.gender}</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'M' | 'F')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="F">{t.students.female}</option>
                <option value="M">{t.students.male}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={enrollmentStatus}
                onChange={(e) => setEnrollmentStatus(e.target.value as 'active' | 'inactive' | 'graduated')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="active">{t.common.active}</option>
                <option value="inactive">{t.common.inactive}</option>
                <option value="graduated">{t.common.graduated}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.parentName}</label>
              <input
                type="text"
                required
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.parentEmail}</label>
              <input
                type="email"
                required
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.parentPhone}</label>
              <input
                type="tel"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.annualTuition}</label>
              <input
                type="number"
                min={0}
                required
                value={annualTuition}
                onChange={(e) => setAnnualTuition(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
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

      {/* Excel Import Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => !importing && setImportModalOpen(false)}
        title={t.students.importTitle}
        subtitle={t.students.importSubtitle}
        size="xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadStudentTemplate(lang)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {t.students.downloadTemplate}
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {importFileName || t.students.chooseFile}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => handleImportFileChange(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
              <ImageIcon className="w-3.5 h-3.5" />
              {photoCount > 0 ? `${photoCount} ${t.students.photo}` : t.students.choosePhotos}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => handleImportPhotosChange(e.target.files)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.duplicateMode}</label>
              <select
                value={duplicateMode}
                onChange={(e) => handleDuplicateModeChange(e.target.value as DuplicateMode)}
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="skip">{t.students.duplicateSkip}</option>
                <option value="update">{t.students.duplicateUpdate}</option>
                <option value="create">{t.students.duplicateCreate}</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 self-end pb-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={createMissingClasses}
                onChange={(e) => setCreateMissingClasses(e.target.checked)}
                className="rounded border-slate-300"
              />
              {t.students.createMissingClasses}
            </label>
          </div>

          {importParseError && (
            <div className="flex items-start gap-2 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{importParseError}</span>
            </div>
          )}

          {importPreview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">{t.students.preview} :</span>
                <span className="px-2 py-1 bg-slate-100 rounded-md text-slate-700">
                  {importPreview.total} {t.students.rowsCount}
                </span>
                <span className="px-2 py-1 bg-emerald-50 text-emerald-700 rounded-md">
                  {importPreview.created} {t.students.toCreate}
                </span>
                <span className="px-2 py-1 bg-blue-50 text-blue-700 rounded-md">
                  {importPreview.updated} {t.students.toUpdate}
                </span>
                <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-md">
                  {importPreview.skipped} {t.students.toSkip}
                </span>
                {importPreview.invalid > 0 && (
                  <span className="px-2 py-1 bg-red-50 text-red-700 rounded-md">
                    {importPreview.invalid} {t.students.invalidRows}
                  </span>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3 text-start">#</th>
                      <th className="py-2 px-3 text-start">{t.students.matricule}</th>
                      <th className="py-2 px-3 text-start">{t.common.student}</th>
                      <th className="py-2 px-3 text-start">{t.common.class}</th>
                      <th className="py-2 px-3 text-start">{t.common.status}</th>
                      <th className="py-2 px-3 text-start">{t.students.parentEmail}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importPreview.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.action === 'error' ? 'bg-red-50/60' : row.action === 'skip' ? 'opacity-60' : ''}
                      >
                        <td className="py-2 px-3 font-mono text-slate-400">{row.rowNumber}</td>
                        <td className="py-2 px-3 font-mono text-slate-600">{row.data?.matricule ?? '—'}</td>
                        <td className="py-2 px-3 text-slate-900">
                          {row.data ? `${row.data.firstName} ${row.data.lastName}` : '—'}
                          {row.errors.length > 0 && (
                            <span className="block text-red-600 mt-0.5">{row.errors.join(' · ')}</span>
                          )}
                          {row.warnings.length > 0 && (
                            <span className="block text-amber-600 mt-0.5">{row.warnings.join(' · ')}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{row.data?.className ?? '—'}</td>
                        <td className="py-2 px-3 uppercase text-[10px] font-medium text-slate-500">{row.action}</td>
                        <td className="py-2 px-3 text-slate-600">{row.data?.parentEmail ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importing && importProgress && (
            <p className="text-xs text-slate-600">{t.students.importing} : {importProgress}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              disabled={importing}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={!importPreview || importing || importPreview.created + importPreview.updated === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {importing ? t.students.importing : t.students.confirmImport}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add/Edit Class Modal */}
      <Modal open={classModalOpen} onClose={() => { setClassModalOpen(false); setEditingClass(null); }} title={editingClass ? t.common.edit + ' — ' + editingClass.name : t.students.addClass}>
        <form onSubmit={handleSaveClass} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.classNameLabel}</label>
              <input
                type="text"
                required
                placeholder="ex: 3ème B"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.level}</label>
              <input
                type="text"
                list="class-level-options"
                required
                value={cLevel}
                onChange={(e) => setCLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
              <datalist id="class-level-options">
                {levelOptions.map((l) => <option key={l} value={l} />)}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.section}</label>
              <input
                type="text"
                value={cSection}
                onChange={(e) => setCSection(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.students.capacity}</label>
              <input
                type="number"
                min={1}
                max={200}
                required
                value={cCapacity}
                onChange={(e) => setCCapacity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.teacher}</label>
              <select
                value={cHomeroom}
                onChange={(e) => setCHomeroom(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">—</option>
                {teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.fullName}
                  </option>
                ))}
              </select>
            </div>
            {subjectNames.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-2">{t.settings.classSubjects}</label>
                <div className="flex flex-wrap gap-1.5">
                  {subjectNames.map((name) => (
                    <label key={name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                      cSubjects.includes(name) ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                    }`}>
                      <input
                        type="checkbox"
                        checked={cSubjects.includes(name)}
                        onChange={() => setCSubjects((prev) => prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name])}
                        className="sr-only"
                      />
                      {name}
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">{t.settings.noClassSubjects}</p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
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
