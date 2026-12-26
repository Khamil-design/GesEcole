import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { getActivePeriods, getPeriodLabel, getSubjectLabel, translations } from '../i18n';
import type { AttendanceRecord, Grade, Language, SchoolConfig, Student, SubjectDef, Term } from '../types';
import { SchoolLogo } from './SchoolLogo';

interface ReportCardViewProps {
  lang: Language;
  schoolConfig: SchoolConfig;
  students: Student[];
  grades: Grade[];
  attendance: AttendanceRecord[];
  subjects?: SubjectDef[];
  initialStudentId?: string;
}

export function ReportCardView({
  lang,
  schoolConfig,
  students,
  grades,
  attendance,
  subjects = [],
  initialStudentId,
}: ReportCardViewProps) {
  const t = translations[lang];
  const activePeriods = getActivePeriods(schoolConfig.periods);
  const availableTerms: Term[] = activePeriods.length ? activePeriods.map((p) => p.id) : ['T1', 'T2', 'T3'];
  const subjectOptions = subjects.map((x) => ({ key: x.nameFr, ar: x.nameAr || x.nameFr }));
  const [selectedStudentId, setSelectedStudentId] = useState(initialStudentId || students[0]?.id || '');
  const [term, setTerm] = useState<Term>(availableTerms[0] ?? 'T1');

  useEffect(() => {
    if (initialStudentId && students.some((s) => s.id === initialStudentId)) {
      setSelectedStudentId(initialStudentId);
    } else if (!students.some((s) => s.id === selectedStudentId) && students[0]) {
      setSelectedStudentId(students[0].id);
    }
  }, [initialStudentId, students, selectedStudentId]);

  const student = students.find((s) => s.id === selectedStudentId);

  // Calculate subject rows for the selected student and term
  const studentGrades = grades.filter((g) => g.studentId === selectedStudentId && g.term === term);
  const subjectMap = new Map<
    string,
    { subject: string; sumScore: number; sumCoef: number; maxCoef: number; comments: string[] }
  >();
  for (const g of studentGrades) {
    const entry = subjectMap.get(g.subject) ?? {
      subject: g.subject,
      sumScore: 0,
      sumCoef: 0,
      maxCoef: g.coefficient,
      comments: [],
    };
    const score20 = (g.score / g.maxScore) * 20;
    entry.sumScore += score20 * g.coefficient;
    entry.sumCoef += g.coefficient;
    entry.maxCoef = Math.max(entry.maxCoef, g.coefficient);
    if (g.comment) entry.comments.push(g.comment);
    subjectMap.set(g.subject, entry);
  }

  const subjectRows = Array.from(subjectMap.values()).map((r) => {
    const avg = r.sumCoef > 0 ? r.sumScore / r.sumCoef : 0;
    return {
      subject: r.subject,
      avg,
      coef: r.maxCoef,
      weightedPoints: avg * r.maxCoef,
      comment: r.comments[r.comments.length - 1] ?? '—',
    };
  });

  const totalCoef = subjectRows.reduce((s, r) => s + r.coef, 0);
  const totalWeighted = subjectRows.reduce((s, r) => s + r.weightedPoints, 0);
  const generalAvg = totalCoef > 0 ? totalWeighted / totalCoef : null;

  // Compute class ranking
  const classmates = student ? students.filter((s) => s.classId === student.classId) : [];
  const classmateAvgs = classmates
    .map((cm) => {
      const cGrades = grades.filter((g) => g.studentId === cm.id && g.term === term);
      if (cGrades.length === 0) return { id: cm.id, avg: -1 };
      const sumW = cGrades.reduce((s, g) => s + (g.score / g.maxScore) * 20 * g.coefficient, 0);
      const sumC = cGrades.reduce((s, g) => s + g.coefficient, 0);
      return { id: cm.id, avg: sumC > 0 ? sumW / sumC : -1 };
    })
    .filter((x) => x.avg >= 0)
    .sort((a, b) => b.avg - a.avg);
  const rankIdx = classmateAvgs.findIndex((x) => x.id === selectedStudentId);

  const studentAtt = attendance.filter((a) => a.studentId === selectedStudentId);
  const absCount = studentAtt.filter((a) => a.status === 'absent').length;
  const lateCount = studentAtt.filter((a) => a.status === 'late').length;
  const excCount = studentAtt.filter((a) => a.status === 'excused').length;

  const mention =
    generalAvg === null
      ? '—'
      : generalAvg >= 16
      ? t.reports.mentionExcellent
      : generalAvg >= 14
      ? t.reports.mentionBien
      : generalAvg >= 12
      ? t.reports.mentionAssezBien
      : generalAvg >= 10
      ? t.reports.mentionPassable
      : t.reports.mentionInsuffisant;

  return (
    <div className="space-y-6">
      {/* Toolbar (hidden on print) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.reports.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.reports.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg min-w-52"
          >
            <option value="">{t.reports.selectStudent}</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === 'ar' && s.arabicName ? s.arabicName : `${s.firstName} ${s.lastName}`} — {s.className}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {availableTerms.map((tm) => (
              <button
                key={tm}
                type="button"
                onClick={() => setTerm(tm)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  term === tm ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {getPeriodLabel(tm, lang, schoolConfig.periods)}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!student}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {t.common.print}
          </button>
        </div>
      </div>

      {/* Printable Report Card Document */}
      {!student ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 text-center text-sm text-slate-500">
          {t.reports.selectStudent}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 max-w-4xl mx-auto print-container">
          {/* School Letterhead */}
          <div className="flex items-start justify-between gap-6 pb-6 border-b border-slate-200">
            <div className="flex items-center gap-4">
              <SchoolLogo
                logoUrl={schoolConfig.logoUrl}
                alt={lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'ar' ? schoolConfig.schoolNameFr : schoolConfig.schoolNameAr}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'ar' ? schoolConfig.addressAr : schoolConfig.addressFr}
                </p>
              </div>
            </div>
            <div className="text-end shrink-0">
              <p className="text-sm font-bold text-slate-900">{t.reports.reportCard}</p>
              <p className="text-xs text-slate-600 font-mono mt-1">
                {term} · {schoolConfig.academicYear}
              </p>
            </div>
          </div>

          {/* Student Meta */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-slate-200 text-xs">
            <div className="flex items-start gap-3">
              {student.photoUrl && (
                <img
                  src={student.photoUrl}
                  alt={`${student.firstName} ${student.lastName}`}
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-slate-500">{t.common.student}</p>
                <p className="font-semibold text-slate-900 text-sm mt-1">
                  {lang === 'ar' && student.arabicName
                    ? student.arabicName
                    : `${student.firstName} ${student.lastName}`}
                </p>
              </div>
            </div>
            <div>
              <p className="text-slate-500">{t.students.matricule}</p>
              <p className="font-mono font-medium text-slate-900 text-sm mt-1">{student.matricule}</p>
            </div>
            <div>
              <p className="text-slate-500">{t.common.class}</p>
              <p className="font-semibold text-slate-900 text-sm mt-1">{student.className}</p>
            </div>
            <div>
              <p className="text-slate-500">{t.reports.rank}</p>
              <p className="font-mono font-semibold text-slate-900 text-sm mt-1 tabular-nums">
                {rankIdx >= 0 ? `${rankIdx + 1} / ${classmateAvgs.length}` : '—'}
              </p>
            </div>
          </div>

          {/* Grades Table */}
          <div className="py-6">
            {subjectRows.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">{t.reports.noGradesForTerm}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-slate-200">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4 text-start">{t.common.subject}</th>
                      <th className="py-2.5 px-4 text-end">{t.grades.coefficient}</th>
                      <th className="py-2.5 px-4 text-end">{t.reports.subjectAvg}</th>
                      <th className="py-2.5 px-4 text-end">{t.reports.weightedPoints}</th>
                      <th className="py-2.5 px-4 text-start">{t.reports.appreciation}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {subjectRows.map((row) => (
                      <tr key={row.subject}>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {getSubjectLabel(row.subject, lang, subjectOptions)}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">{row.coef}</td>
                        <td className="py-2.5 px-4 text-end font-mono font-semibold tabular-nums text-slate-900">
                          {row.avg.toFixed(2)}/20
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700">
                          {row.weightedPoints.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">{row.comment}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold">
                      <td className="py-3 px-4 text-slate-900">{t.common.total}</td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900">{totalCoef}</td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900">
                        {generalAvg !== null ? `${generalAvg.toFixed(2)}/20` : '—'}
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900">
                        {totalWeighted.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{mention}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">{t.reports.principalRemark}</p>
              <p className="text-sm font-semibold text-slate-900">{mention}</p>
              <div className="flex items-center gap-4 text-xs text-slate-600 pt-2">
                <span>
                  {t.reports.absencesCount}: <strong className="font-mono text-slate-900">{absCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.reports.latesCount}: <strong className="font-mono text-slate-900">{lateCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.reports.excusedCount}: <strong className="font-mono text-slate-900">{excCount}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs text-slate-500 pt-2">
              <div className="border-t border-slate-300 pt-2 text-center">
                {t.reports.signatureDirector}
              </div>
              <div className="border-t border-slate-300 pt-2 text-center">
                {t.reports.signatureParent}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
