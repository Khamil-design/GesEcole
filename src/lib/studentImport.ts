import * as XLSX from 'xlsx';
import type { Language } from '../types';
import { isValidEmail, makeId } from './validation';

export type DuplicateMode = 'skip' | 'update' | 'create';

export interface StudentImportRow {
  matricule: string;
  firstName: string;
  lastName: string;
  arabicName?: string;
  className: string;
  dateOfBirth?: string;
  gender: 'M' | 'F';
  parentName: string;
  parentEmail: string;
  parentPhone?: string;
  annualTuition: number;
  enrollmentStatus: 'active' | 'inactive' | 'graduated';
  /** Data URL or external URL; for offline use a compressed data:image/... URL is recommended. */
  photoUrl?: string;
  /** Optional image filename from the photo column, resolved against uploaded image files. */
  photoFileHint?: string;
}

export interface ParsedImportRow {
  rowNumber: number;
  data: StudentImportRow | null;
  errors: string[];
  warnings: string[];
  /** Existing student id to update, when action === 'update'. */
  duplicateId?: string;
  /** New student id to create, when action === 'create'. */
  targetId?: string;
  action: 'create' | 'update' | 'skip' | 'error';
}

export interface ImportPreview {
  rows: ParsedImportRow[];
  detectedHeaders: string[];
  missingHeaders: string[];
  total: number;
  created: number;
  updated: number;
  skipped: number;
  invalid: number;
}

type FieldKey = keyof StudentImportRow;

const ALIASES: Record<FieldKey, string[]> = {
  matricule: ['matricule', 'numero', 'numeroinscription', 'numeroeleve', 'code', 'id', 'رقمتسجيل', 'رقمالتسجيل'],
  firstName: ['prenom', 'firstname', 'first', 'nompropre', 'الاسمالأول', 'الاسمالاول', 'الاسم'],
  lastName: ['nom', 'nomdefamille', 'lastname', 'last', 'النسب', 'اللقب'],
  arabicName: ['nomarabe', 'arabicname', 'nomarab', 'الاسمبالعربية', 'الاسمبالعربية'],
  className: ['classe', 'class', 'classname', 'nomclasse', 'قسم', 'القسم', 'الفصل'],
  dateOfBirth: ['datenaissance', 'datedenaissance', 'naissance', 'dob', 'birthdate', 'birthday', 'تاريخالميلاد', 'تاريخالازدياد'],
  gender: ['genre', 'sexe', 'gender', 'sex', 'الجنس'],
  parentName: ['parentname', 'parent', 'nomduparent', 'nomparent', 'tuteur', 'nomtuteur', 'وليالأمر', 'وليالامر', 'اسموليالأمر'],
  parentEmail: ['parentemail', 'emailparent', 'email', 'mail', 'courriel', 'بريدوليالأمر', 'بريدوليالامر', 'البريدالإلكتروني', 'البريدالالكتروني'],
  parentPhone: ['parentphone', 'telephoneparent', 'telephone', 'tel', 'phone', 'mobile', 'gsm', 'هاتفوليالأمر', 'هاتفوليالامر', 'الهاتف'],
  annualTuition: ['scolarite', 'annualtuition', 'tuition', 'frais', 'fraisannuels', 'montant', 'الرسومالسنوية', 'الرسوم'],
  enrollmentStatus: ['statut', 'status', 'enrollmentstatus', 'etat', 'الحالة'],
  photoUrl: ['photo', 'photourl', 'image', 'picture', 'avatar', 'الصورة', 'صورة'],
  photoFileHint: [],
};

const REQUIRED_FILED_KEYS: FieldKey[] = ['firstName', 'lastName', 'className', 'parentName', 'parentEmail'];

export const TEMPLATE_HEADERS_FR = [
  'Matricule',
  'Prénom',
  'Nom',
  'Nom arabe',
  'Classe',
  'Date de naissance',
  'Genre',
  'Nom du parent',
  'Email du parent',
  'Téléphone du parent',
  'Scolarité annuelle',
  'Statut',
  'Photo',
];

export const TEMPLATE_HEADERS_AR = [
  'رقم التسجيل',
  'الاسم الأول',
  'النسب',
  'الاسم بالعربية',
  'القسم',
  'تاريخ الميلاد',
  'الجنس',
  'اسم ولي الأمر',
  'بريد ولي الأمر',
  'هاتف ولي الأمر',
  'الرسوم السنوية',
  'الحالة',
  'الصورة',
];

/** Normalize a header for fuzzy matching (accents, case, punctuation, whitespace). */
export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_\-./:()]+/g, '')
    .toLowerCase()
    .trim();
}

function cleanText(value: unknown, maxLen: number): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return '';
  return String(value).trim().slice(0, maxLen);
}

function optionalText(value: unknown, maxLen: number): string | undefined {
  const s = cleanText(value, maxLen);
  return s || undefined;
}

function normCompare(value: unknown): string {
  return normalizeHeader(value).replace(/[^a-z0-9\u0600-\u06ff]/g, '');
}

function parseDateValue(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'number' && value > 1000 && value < 100000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const raw = String(value).trim();
  let m = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    const day = Number(m[1]);
    const month = Number(m[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return undefined;
}

function parseGender(value: unknown): 'M' | 'F' {
  const s = normCompare(value);
  if (!s) return 'F';
  if (s.startsWith('m') || s.includes('masculin') || s.includes('male') || s.includes('ذكر')) return 'M';
  if (s.startsWith('f') || s.includes('feminin') || s.includes('female') || s.includes('انثى')) return 'F';
  return 'F';
}

function parseStatus(value: unknown): 'active' | 'inactive' | 'graduated' {
  const s = normCompare(value);
  if (!s) return 'active';
  if (s.includes('graduat') || s.includes('diplom') || s.includes('متخرج') || s.includes('خريج')) return 'graduated';
  if (s.includes('inactif') || s.includes('inactive') || s.includes('غيرنشط')) return 'inactive';
  return 'active';
}

function parseNumber(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const cleaned = String(value)
    .replace(/[\s\u00a0'’]/g, '')
    .replace(/[^\d.,-]/g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function buildHeaderMap(headers: string[]): Partial<Record<FieldKey, number>> {
  const normalized = headers.map((h) => normCompare(h));
  const map: Partial<Record<FieldKey, number>> = {};
  for (const [field, aliases] of Object.entries(ALIASES) as Array<[FieldKey, string[]]>) {
    for (const alias of aliases) {
      const target = normCompare(alias);
      const idx = normalized.findIndex((h) => h === target);
      if (idx >= 0) {
        map[field] = idx;
        break;
      }
    }
  }
  // Fallback: partial matching for headers like "Prénom de l'élève"
  for (const [field, aliases] of Object.entries(ALIASES) as Array<[FieldKey, string[]]>) {
    if (map[field] !== undefined || field === 'photoFileHint') continue;
    for (const alias of aliases) {
      const target = normCompare(alias);
      if (target.length < 4) continue;
      const idx = normalized.findIndex((h) => h.includes(target) || target.includes(h));
      if (idx >= 0) {
        map[field] = idx;
        break;
      }
    }
  }
  return map;
}

export interface ParseOptions {
  existingStudents: Array<{ id: string; matricule: string; firstName: string; lastName: string; classId: string }>;
  duplicateMode: DuplicateMode;
  defaultTuition: number;
  academicYear: string;
  accentColor?: string;
}

/** Parse an .xlsx / .xls / .csv ArrayBuffer into a validated preview. */
export function parseStudentWorkbook(buffer: ArrayBuffer, options: ParseOptions): ImportPreview {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('Le fichier Excel ne contient aucune feuille.');
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false });
  if (matrix.length === 0) throw new Error('La feuille est vide.');

  const headers = matrix[0].map((h) => String(h ?? '').trim());
  const headerMap = buildHeaderMap(headers);
  const missingHeaders = REQUIRED_FILED_KEYS.filter((k) => headerMap[k] === undefined)
    .map((k) => TEMPLATE_HEADERS_FR[Object.keys(ALIASES).indexOf(k)] ?? k);

  if (headerMap.firstName === undefined || headerMap.lastName === undefined) {
    throw new Error(
      'Colonnes « Prénom » et « Nom » introuvables. Téléchargez le modèle pour connaître les colonnes attendues.'
    );
  }

  const byMatricule = new Map<string, string>();
  const byNameClass = new Map<string, string>();
  for (const s of options.existingStudents) {
    byMatricule.set(normCompare(s.matricule), s.id);
    byNameClass.set(
      `${normCompare(s.firstName)}|${normCompare(s.lastName)}|${s.classId}`,
      s.id
    );
  }

  const usedMatricules = new Set(
    options.existingStudents.map((s) => normCompare(s.matricule)).filter(Boolean)
  );
  const yearPrefix = options.academicYear.replace(/[^0-9]/g, '').slice(0, 4) || String(new Date().getFullYear());

  const rows: ParsedImportRow[] = [];
  const fileSeen = new Map<string, number>();
  let generatedSeq = options.existingStudents.length + 1;

  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    if (!cells || cells.every((c) => c === '' || c === null || c === undefined)) continue;
    const get = (field: FieldKey): unknown => {
      const idx = headerMap[field];
      return idx === undefined ? '' : cells[idx];
    };
    const errors: string[] = [];
    const warnings: string[] = [];

    const firstName = cleanText(get('firstName'), 80);
    const lastName = cleanText(get('lastName'), 80);
    const className = cleanText(get('className'), 60);
    const parentName = cleanText(get('parentName'), 120);
    const parentEmail = cleanText(get('parentEmail'), 180).toLowerCase();
    const rawMatricule = cleanText(get('matricule'), 40).replace(/[^a-zA-Z0-9_-]/g, '-');

    if (!firstName) errors.push('Prénom manquant');
    if (!lastName) errors.push('Nom manquant');
    if (!className) errors.push('Classe manquante');
    if (!parentName) errors.push('Nom du parent manquant');
    if (!isValidEmail(parentEmail)) errors.push('Email du parent invalide ou manquant');

    const dobRaw = get('dateOfBirth');
    let dateOfBirth: string | undefined;
    if (dobRaw !== '' && dobRaw !== null && dobRaw !== undefined) {
      dateOfBirth = parseDateValue(dobRaw);
      if (!dateOfBirth) warnings.push('Date de naissance non reconnue (format JJ/MM/AAAA attendu)');
    }

    const gender = parseGender(get('gender'));
    const status = parseStatus(get('enrollmentStatus'));
    const tuitionRaw = get('annualTuition');
    const annualTuition = Math.min(100000000, Math.max(0, parseNumber(tuitionRaw, options.defaultTuition)));

    let photoUrl = optionalText(get('photoUrl'), 150000);
    if (photoUrl && !/^data:image\//i.test(photoUrl) && !/^https?:\/\//i.test(photoUrl)) {
      // Treat as filename to be matched with separately selected images
      photoUrl = undefined;
    }
    const photoFileHint = optionalText(get('photoUrl'), 200);

    if (errors.length > 0) {
      rows.push({ rowNumber: i + 1, data: null, errors, warnings, action: 'error' });
      continue;
    }

    let matricule = rawMatricule;
    if (!matricule) {
      do {
        matricule = `HS-${yearPrefix}-${String(generatedSeq++).padStart(3, '0')}`;
      } while (usedMatricules.has(normCompare(matricule)));
      usedMatricules.add(normCompare(matricule));
    } else {
      usedMatricules.add(normCompare(matricule));
    }

    const data: StudentImportRow = {
      matricule,
      firstName,
      lastName,
      className,
      gender,
      parentName,
      parentEmail,
      annualTuition,
      enrollmentStatus: status,
    };
    const optArabic = optionalText(get('arabicName'), 120);
    if (optArabic) data.arabicName = optArabic;
    if (dateOfBirth) data.dateOfBirth = dateOfBirth;
    const optPhone = optionalText(get('parentPhone'), 40);
    if (optPhone) data.parentPhone = optPhone;
    if (photoUrl) data.photoUrl = photoUrl;
    if (photoFileHint && !photoUrl) data.photoFileHint = photoFileHint;

    let duplicateId =
      byMatricule.get(normCompare(matricule)) ??
      byNameClass.get(`${normCompare(firstName)}|${normCompare(lastName)}|${normCompare(className)}`);

    let action: ParsedImportRow['action'] = 'create';
    if (duplicateId) {
      if (options.duplicateMode === 'skip') action = 'skip';
      else if (options.duplicateMode === 'update') action = 'update';
      else action = 'create';
      warnings.push('Doublon détecté');
    }

    const normMat = normCompare(matricule);
    const firstFileIdx = fileSeen.get(normMat);
    if (firstFileIdx !== undefined) {
      warnings.push('Matricule en double dans le fichier');
      if (options.duplicateMode === 'skip') action = 'skip';
      else if (options.duplicateMode === 'update') {
        action = 'update';
        duplicateId = `__file_row_${firstFileIdx}`;
      }
    } else {
      fileSeen.set(normMat, rows.length);
    }

    rows.push({ rowNumber: i + 1, data, errors, warnings, duplicateId, action });
  }

  // Resolve intra-file duplicate references to the real target student id
  for (const row of rows) {
    if (row.duplicateId?.startsWith('__file_row_')) {
      const refIdx = Number(row.duplicateId.slice('__file_row_'.length));
      row.duplicateId = rows[refIdx]?.duplicateId ?? rows[refIdx]?.targetId;
      if (!row.duplicateId) row.action = 'skip';
    }
    if (row.action === 'create') row.targetId = makeId('stu');
  }

  return {
    rows,
    detectedHeaders: headers,
    missingHeaders,
    total: rows.length,
    created: rows.filter((r) => r.action === 'create').length,
    updated: rows.filter((r) => r.action === 'update').length,
    skipped: rows.filter((r) => r.action === 'skip').length,
    invalid: rows.filter((r) => r.action === 'error').length,
  };
}

/** Generate and download a ready-to-fill Excel template. */
export function downloadStudentTemplate(lang: Language): void {
  const headers = lang === 'ar' ? TEMPLATE_HEADERS_AR : TEMPLATE_HEADERS_FR;
  const example =
    lang === 'ar'
      ? {
          [headers[0]]: 'HS-2026-001',
          [headers[1]]: 'أمين',
          [headers[2]]: 'بنعلي',
          [headers[3]]: 'أمين بنعلي',
          [headers[4]]: '3ème B',
          [headers[5]]: '15/04/2012',
          [headers[6]]: 'ذكر',
          [headers[7]]: 'محمد بنعلي',
          [headers[8]]: 'parent.exemple@ecole.local',
          [headers[9]]: '+212600000000',
          [headers[10]]: 450000,
          [headers[11]]: 'نشط',
          [headers[12]]: '',
        }
      : {
          [headers[0]]: 'HS-2026-001',
          [headers[1]]: 'Amine',
          [headers[2]]: 'Benali',
          [headers[3]]: 'أمين بنعلي',
          [headers[4]]: '3ème B',
          [headers[5]]: '15/04/2012',
          [headers[6]]: 'M',
          [headers[7]]: 'Mohamed Benali',
          [headers[8]]: 'parent.exemple@ecole.local',
          [headers[9]]: '+212600000000',
          [headers[10]]: 450000,
          [headers[11]]: 'Actif',
          [headers[12]]: '',
        };
  const ws = XLSX.utils.json_to_sheet([example], { header: headers });
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, lang === 'ar' ? 'التلاميذ' : 'Élèves');
  XLSX.writeFile(wb, lang === 'ar' ? 'modele-eleves.xlsx' : 'modele-eleves.xlsx');
}
