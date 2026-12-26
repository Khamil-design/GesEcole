import { doc, getDoc, serverTimestamp, writeBatch } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEFAULT_LEVELS, DEFAULT_PERIODS, DEFAULT_SUBJECTS } from '../i18n';
import type { Currency } from '../types';

export async function seedSampleSchoolData(adminUid: string, adminName: string, currency: Currency = 'XOF'): Promise<boolean> {
  try {
    const sentinelRef = doc(db, 'meta', 'seedState');
    const snap = await getDoc(sentinelRef);
    if (snap.exists() && snap.data()?.seeded === true) {
      return false;
    }

    const batch = writeBatch(db);
    const now = serverTimestamp();
    const today = new Date();
    const yearMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const isoToday = today.toISOString().slice(0, 10);

    // School config
    batch.set(doc(db, 'schoolConfig', 'main'), {
      schoolNameFr: 'Horizon Scolaire',
      schoolNameAr: 'الأفق المدرسي',
      academicYear: '2026-2027',
      currency,
      addressFr: 'Avenue de la Liberté, Quartier des Écoles',
      addressAr: 'شارع الحرية، حي المدارس',
      phone: '+221 33 824 19 00',
      email: 'direction@horizon-scolaire.edu',
      levels: DEFAULT_LEVELS,
      periods: DEFAULT_PERIODS,
      updatedBy: adminUid,
      updatedAt: now,
    });

    // Configurable subjects
    DEFAULT_SUBJECTS.forEach((sub, idx) => {
      batch.set(doc(db, 'subjects', `sub_demo_${idx + 1}`), {
        nameFr: sub.key,
        nameAr: sub.ar,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    });

    // Classes (3)
    const classes = [
      { id: 'cls_3a', name: '3ème A', level: 'Collège', section: 'Sciences', capacity: 32, subjects: ['Mathématiques', 'Français', 'Sciences', 'Histoire-Géographie', 'Anglais', 'EPS'] },
      { id: 'cls_1b', name: '1ère Bac B', level: 'Lycée', section: 'Mathématiques', capacity: 30, subjects: ['Mathématiques', 'Physique-Chimie', 'SVT', 'Français', 'Anglais', 'Informatique'] },
      { id: 'cls_cm2', name: 'CM2 A', level: 'Primaire', section: 'Bilingue', capacity: 28, subjects: ['Français', 'Arabe', 'Mathématiques', 'Sciences', 'Éducation Islamique', 'EPS'] },
    ];
    for (const c of classes) {
      batch.set(doc(db, 'classes', c.id), {
        name: c.name,
        level: c.level,
        section: c.section,
        academicYear: '2026-2027',
        capacity: c.capacity,
        subjects: c.subjects,
        homeroomTeacherId: c.id === 'cls_3a' ? 'tch_benali' : c.id === 'cls_1b' ? 'tch_diop' : 'tch_mansour',
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Teachers (3)
    const teachers = [
      {
        id: 'tch_benali',
        fullName: 'Karim Benali',
        arabicName: 'كريم بن علي',
        email: 'k.benali@horizon-scolaire.edu',
        phone: '+221 77 412 88 10',
        subject: 'Mathématiques',
        contractType: 'permanent',
        hourlyRate: 7500,
        monthlyBaseHours: 72,
        status: 'active',
      },
      {
        id: 'tch_diop',
        fullName: 'Aminata Diop',
        arabicName: 'أميناتة ديوب',
        email: 'a.diop@horizon-scolaire.edu',
        phone: '+221 77 509 22 41',
        subject: 'Français',
        contractType: 'permanent',
        hourlyRate: 7000,
        monthlyBaseHours: 64,
        status: 'active',
      },
      {
        id: 'tch_mansour',
        fullName: 'Youssef El Mansour',
        arabicName: 'يوسف المنصور',
        email: 'y.mansour@horizon-scolaire.edu',
        phone: '+221 78 601 34 90',
        subject: 'Arabe',
        contractType: 'vacataire',
        hourlyRate: 6500,
        monthlyBaseHours: 48,
        status: 'active',
      },
    ];
    for (const t of teachers) {
      batch.set(doc(db, 'teachers', t.id), {
        fullName: t.fullName,
        arabicName: t.arabicName,
        email: t.email,
        phone: t.phone,
        subject: t.subject,
        contractType: t.contractType,
        hourlyRate: t.hourlyRate,
        monthlyBaseHours: t.monthlyBaseHours,
        status: t.status,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Students (4)
    const students = [
      {
        id: 'stu_01',
        matricule: 'HS-2026-001',
        firstName: 'Salma',
        lastName: 'Ndiaye',
        arabicName: 'سلمى ندياي',
        classId: 'cls_3a',
        className: '3ème A',
        dateOfBirth: '2012-04-14',
        gender: 'F',
        parentName: 'Moussa Ndiaye',
        parentEmail: 'm.ndiaye@exemple.org',
        parentPhone: '+221 77 102 33 44',
        annualTuition: 450000,
        enrollmentStatus: 'active',
      },
      {
        id: 'stu_02',
        matricule: 'HS-2026-002',
        firstName: 'Adam',
        lastName: 'Berrada',
        arabicName: 'آدم برادة',
        classId: 'cls_3a',
        className: '3ème A',
        dateOfBirth: '2012-09-21',
        gender: 'M',
        parentName: 'Laila Berrada',
        parentEmail: 'l.berrada@exemple.org',
        parentPhone: '+221 77 204 55 66',
        annualTuition: 450000,
        enrollmentStatus: 'active',
      },
      {
        id: 'stu_03',
        matricule: 'HS-2026-003',
        firstName: 'Ines',
        lastName: 'Traoré',
        arabicName: 'إيناس تراوري',
        classId: 'cls_1b',
        className: '1ère Bac B',
        dateOfBirth: '2010-02-08',
        gender: 'F',
        parentName: 'Ibrahima Traoré',
        parentEmail: 'i.traore@exemple.org',
        parentPhone: '+221 76 883 12 09',
        annualTuition: 540000,
        enrollmentStatus: 'active',
      },
      {
        id: 'stu_04',
        matricule: 'HS-2026-004',
        firstName: 'Rayan',
        lastName: 'Haddad',
        arabicName: 'ريان حداد',
        classId: 'cls_cm2',
        className: 'CM2 A',
        dateOfBirth: '2015-11-30',
        gender: 'M',
        parentName: 'Samir Haddad',
        parentEmail: 's.haddad@exemple.org',
        parentPhone: '+221 77 998 41 20',
        annualTuition: 360000,
        enrollmentStatus: 'active',
      },
    ];
    for (const s of students) {
      batch.set(doc(db, 'students', s.id), {
        matricule: s.matricule,
        firstName: s.firstName,
        lastName: s.lastName,
        arabicName: s.arabicName,
        classId: s.classId,
        className: s.className,
        dateOfBirth: s.dateOfBirth,
        gender: s.gender,
        parentName: s.parentName,
        parentEmail: s.parentEmail,
        parentPhone: s.parentPhone,
        annualTuition: s.annualTuition,
        enrollmentStatus: s.enrollmentStatus,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Grades (8)
    const grades = [
      { id: 'grd_01', studentId: 'stu_01', studentName: 'Salma Ndiaye', classId: 'cls_3a', subject: 'Mathématiques', term: 'T1', evalType: 'examen', score: 17.5, maxScore: 20, coefficient: 4, teacherId: 'tch_benali', teacherName: 'Karim Benali', parentEmail: 'm.ndiaye@exemple.org', comment: 'Excellent raisonnement géométrique' },
      { id: 'grd_02', studentId: 'stu_01', studentName: 'Salma Ndiaye', classId: 'cls_3a', subject: 'Français', term: 'T1', evalType: 'devoir', score: 16, maxScore: 20, coefficient: 3, teacherId: 'tch_diop', teacherName: 'Aminata Diop', parentEmail: 'm.ndiaye@exemple.org', comment: 'Rédaction structurée et fluide' },
      { id: 'grd_03', studentId: 'stu_01', studentName: 'Salma Ndiaye', classId: 'cls_3a', subject: 'Arabe', term: 'T1', evalType: 'examen', score: 18, maxScore: 20, coefficient: 3, teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', parentEmail: 'm.ndiaye@exemple.org', comment: 'مشاركة ممتازة' },
      { id: 'grd_04', studentId: 'stu_02', studentName: 'Adam Berrada', classId: 'cls_3a', subject: 'Mathématiques', term: 'T1', evalType: 'examen', score: 13.5, maxScore: 20, coefficient: 4, teacherId: 'tch_benali', teacherName: 'Karim Benali', parentEmail: 'l.berrada@exemple.org', comment: 'Bon potentiel, approfondir les exercices' },
      { id: 'grd_05', studentId: 'stu_02', studentName: 'Adam Berrada', classId: 'cls_3a', subject: 'Français', term: 'T1', evalType: 'devoir', score: 12, maxScore: 20, coefficient: 3, teacherId: 'tch_diop', teacherName: 'Aminata Diop', parentEmail: 'l.berrada@exemple.org', comment: 'Peut mieux faire en grammaire' },
      { id: 'grd_06', studentId: 'stu_02', studentName: 'Adam Berrada', classId: 'cls_3a', subject: 'Arabe', term: 'T1', evalType: 'examen', score: 15, maxScore: 20, coefficient: 3, teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', parentEmail: 'l.berrada@exemple.org', comment: 'عمل جيد ومنتظم' },
      { id: 'grd_07', studentId: 'stu_03', studentName: 'Ines Traoré', classId: 'cls_1b', subject: 'Mathématiques', term: 'T1', evalType: 'examen', score: 16.5, maxScore: 20, coefficient: 5, teacherId: 'tch_benali', teacherName: 'Karim Benali', parentEmail: 'i.traore@exemple.org', comment: 'Très solide sur les fonctions' },
      { id: 'grd_08', studentId: 'stu_04', studentName: 'Rayan Haddad', classId: 'cls_cm2', subject: 'Arabe', term: 'T1', evalType: 'oral', score: 17, maxScore: 20, coefficient: 2, teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', parentEmail: 's.haddad@exemple.org', comment: 'نطق واضح وتعبير سليم' },
    ];
    for (const g of grades) {
      batch.set(doc(db, 'grades', g.id), {
        ...g,
        date: isoToday,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Attendance (3)
    const attendance = [
      { id: 'att_01', studentId: 'stu_02', studentName: 'Adam Berrada', classId: 'cls_3a', className: '3ème A', date: isoToday, period: '08:00 - 10:00', subject: 'Mathématiques', status: 'absent', reason: 'Non justifié', parentEmail: 'l.berrada@exemple.org', parentPhone: '+221 77 204 55 66', alertSent: true },
      { id: 'att_02', studentId: 'stu_03', studentName: 'Ines Traoré', classId: 'cls_1b', className: '1ère Bac B', date: isoToday, period: '08:00 - 09:00', subject: 'Français', status: 'late', reason: 'Transport scolaire (+15 min)', parentEmail: 'i.traore@exemple.org', parentPhone: '+221 76 883 12 09', alertSent: false },
      { id: 'att_03', studentId: 'stu_01', studentName: 'Salma Ndiaye', classId: 'cls_3a', className: '3ème A', date: isoToday, period: '14:00 - 16:00', subject: 'SVT', status: 'excused', reason: 'Certificat médical reçu', parentEmail: 'm.ndiaye@exemple.org', parentPhone: '+221 77 102 33 44', alertSent: true },
    ];
    for (const a of attendance) {
      batch.set(doc(db, 'attendance', a.id), {
        ...a,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Invoices (4)
    const invoices = [
      { id: 'inv_01', studentId: 'stu_01', studentName: 'Salma Ndiaye', classId: 'cls_3a', parentEmail: 'm.ndiaye@exemple.org', label: 'Scolarité Trimestre 1', term: 'T1', amount: 150000, paidAmount: 150000, dueDate: '2026-10-15', status: 'paid', currency },
      { id: 'inv_02', studentId: 'stu_02', studentName: 'Adam Berrada', classId: 'cls_3a', parentEmail: 'l.berrada@exemple.org', label: 'Scolarité Trimestre 1', term: 'T1', amount: 150000, paidAmount: 75000, dueDate: '2026-10-15', status: 'partial', currency },
      { id: 'inv_03', studentId: 'stu_03', studentName: 'Ines Traoré', classId: 'cls_1b', parentEmail: 'i.traore@exemple.org', label: 'Scolarité Trimestre 1', term: 'T1', amount: 180000, paidAmount: 0, dueDate: '2026-10-15', status: 'overdue', currency },
      { id: 'inv_04', studentId: 'stu_04', studentName: 'Rayan Haddad', classId: 'cls_cm2', parentEmail: 's.haddad@exemple.org', label: 'Scolarité Trimestre 2', term: 'T2', amount: 120000, paidAmount: 0, dueDate: '2027-01-15', status: 'unpaid', currency },
    ];
    for (const inv of invoices) {
      batch.set(doc(db, 'invoices', inv.id), {
        ...inv,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Payment receipt (1)
    batch.set(doc(db, 'payments', 'pay_01'), {
      reference: 'REC-2026-1001',
      invoiceId: 'inv_01',
      studentId: 'stu_01',
      studentName: 'Salma Ndiaye',
      parentEmail: 'm.ndiaye@exemple.org',
      payerUid: adminUid,
      amount: 150000,
      currency,
      method: 'mobile_money',
      provider: 'Orange Money',
      maskedDetail: '+221 •••• 3344',
      status: 'completed',
      paidAt: isoToday,
      createdAt: now,
    });

    // Weekly Schedule Slots (6)
    const slots = [
      { id: 'sch_01', dayOfWeek: 1, startTime: '08:00', endTime: '10:00', durationHours: 2, classId: 'cls_3a', className: '3ème A', subject: 'Mathématiques', teacherId: 'tch_benali', teacherName: 'Karim Benali', room: 'Salle 101' },
      { id: 'sch_02', dayOfWeek: 1, startTime: '10:30', endTime: '12:30', durationHours: 2, classId: 'cls_3a', className: '3ème A', subject: 'Français', teacherId: 'tch_diop', teacherName: 'Aminata Diop', room: 'Salle 102' },
      { id: 'sch_03', dayOfWeek: 2, startTime: '08:00', endTime: '10:00', durationHours: 2, classId: 'cls_1b', className: '1ère Bac B', subject: 'Mathématiques', teacherId: 'tch_benali', teacherName: 'Karim Benali', room: 'Salle 201' },
      { id: 'sch_04', dayOfWeek: 3, startTime: '09:00', endTime: '11:00', durationHours: 2, classId: 'cls_cm2', className: 'CM2 A', subject: 'Arabe', teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', room: 'Salle 004' },
      { id: 'sch_05', dayOfWeek: 4, startTime: '14:00', endTime: '16:00', durationHours: 2, classId: 'cls_3a', className: '3ème A', subject: 'Arabe', teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', room: 'Salle 101' },
      { id: 'sch_06', dayOfWeek: 5, startTime: '08:00', endTime: '10:00', durationHours: 2, classId: 'cls_1b', className: '1ère Bac B', subject: 'Français', teacherId: 'tch_diop', teacherName: 'Aminata Diop', room: 'Salle 202' },
    ];
    for (const sl of slots) {
      batch.set(doc(db, 'schedules', sl.id), {
        ...sl,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Work Logs (3)
    const workLogs = [
      { id: 'wkl_01', teacherId: 'tch_benali', teacherName: 'Karim Benali', teacherEmail: 'k.benali@horizon-scolaire.edu', date: isoToday, month: yearMonth, hours: 18, type: 'cours', className: '3ème A', subject: 'Mathématiques', notes: 'Semaine complète', status: 'approved' },
      { id: 'wkl_02', teacherId: 'tch_benali', teacherName: 'Karim Benali', teacherEmail: 'k.benali@horizon-scolaire.edu', date: isoToday, month: yearMonth, hours: 4, type: 'heures_sup', className: '1ère Bac B', subject: 'Mathématiques', notes: 'Séance de révision', status: 'approved' },
      { id: 'wkl_03', teacherId: 'tch_diop', teacherName: 'Aminata Diop', teacherEmail: 'a.diop@horizon-scolaire.edu', date: isoToday, month: yearMonth, hours: 16, type: 'cours', className: '3ème A', subject: 'Français', notes: 'Cours hebdomadaires', status: 'approved' },
      { id: 'wkl_04', teacherId: 'tch_mansour', teacherName: 'Youssef El Mansour', teacherEmail: 'y.mansour@horizon-scolaire.edu', date: isoToday, month: yearMonth, hours: 12, type: 'cours', className: 'CM2 A', subject: 'Arabe', notes: 'Cours et oral', status: 'pending' },
    ];
    for (const wl of workLogs) {
      batch.set(doc(db, 'workLogs', wl.id), {
        ...wl,
        createdBy: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Memos (2)
    batch.set(doc(db, 'memos', 'mem_01'), {
      title: 'Réunion des conseils de classe — Trimestre 1',
      content: 'Tous les enseignants sont conviés au conseil pédagogique vendredi à 16h00 en salle polyvalente. Merci de finaliser la saisie des notes et appréciations avant jeudi soir.',
      priority: 'urgent',
      audience: 'all_teachers',
      publishedBy: adminName,
      publishedAt: isoToday,
      acknowledgedBy: ['tch_benali'],
      createdBy: adminUid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, 'memos', 'mem_02'), {
      title: 'Organisation des devoirs surveillés',
      content: 'Veuillez déposer vos sujets de devoirs au secrétariat 48h avant la date prévue afin d’assurer la reprographie.',
      priority: 'normal',
      audience: 'all_teachers',
      publishedBy: adminName,
      publishedAt: isoToday,
      acknowledgedBy: [],
      createdBy: adminUid,
      createdAt: now,
      updatedAt: now,
    });

    // Notifications (2)
    batch.set(doc(db, 'notifications', 'ntf_01'), {
      channel: 'both',
      category: 'absence',
      title: 'Absence non justifiée — Adam Berrada',
      message: 'Bonjour Mme Berrada, Adam était absent ce matin au cours de Mathématiques (08:00 - 10:00). Merci de nous contacter.',
      recipientName: 'Laila Berrada',
      recipientEmail: 'l.berrada@exemple.org',
      recipientPhone: '+221 77 204 55 66',
      targetType: 'parent',
      status: 'sent',
      sentBy: adminName,
      sentByUid: adminUid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, 'notifications', 'ntf_02'), {
      channel: 'email',
      category: 'payment',
      title: 'Confirmation de paiement — Salma Ndiaye',
      message: 'Votre paiement Mobile Money (Orange Money) de 150 000 FCFA pour le Trimestre 1 a bien été enregistré. Référence : REC-2026-1001.',
      recipientName: 'Moussa Ndiaye',
      recipientEmail: 'm.ndiaye@exemple.org',
      recipientPhone: '+221 77 102 33 44',
      targetType: 'parent',
      status: 'sent',
      sentBy: adminName,
      sentByUid: adminUid,
      createdAt: now,
      updatedAt: now,
    });

    // Sentinel doc
    batch.set(sentinelRef, {
      seeded: true,
      seededBy: adminUid,
      seededAt: now,
    });

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seedState');
  }
}
