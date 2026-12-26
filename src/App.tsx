import { useCallback, useEffect, useState } from 'react';
import {
  BellRing, BookOpen, Calculator, CalendarClock, CalendarX2, ClipboardList, CreditCard,
  FileText, GraduationCap, LayoutDashboard, LogOut, Menu, Settings, Users, X,
} from 'lucide-react';
import {
  auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType,
  onAuthStateChanged, signInLocal, signOutUser,
  collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where,
  type User,
} from './firebase';
import { translations } from './i18n';
import { seedSampleSchoolData } from './lib/seedData';
import type {
  ActiveTab, AttendanceRecord, Grade, Invoice, Language, Memo, NotificationItem,
  DesktopUpdateStatus, Payment, Payroll, ScheduleSlot, SchoolClass, SchoolConfig,
  Student, SubjectDef, Teacher, UserProfile, UserRole, WorkLog,
} from './types';
import { LoginScreen } from './components/LoginScreen';
import { SchoolLogo } from './components/SchoolLogo';
import { DashboardView } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { GradesView } from './components/GradesView';
import { AttendanceView } from './components/AttendanceView';
import { ReportCardView } from './components/ReportCardView';
import { TuitionView } from './components/TuitionView';
import { TeachersView } from './components/TeachersView';
import { SchedulesView } from './components/SchedulesView';
import { MemosView } from './components/MemosView';
import { PayrollView } from './components/PayrollView';
import { NotificationsView } from './components/NotificationsView';
import { SettingsView } from './components/SettingsView';
import { Toast, type ToastMessage } from './components/Toast';

const DEFAULT_CONFIG: SchoolConfig = {
  schoolNameFr: 'Horizon Scolaire',
  schoolNameAr: 'الأفق المدرسي',
  academicYear: '2026-2027',
  currency: 'XOF',
  addressFr: "Avenue de la Liberté, Quartier des Écoles",
  addressAr: 'شارع الحرية، حي المدارس',
  phone: '+221 33 824 19 00',
  email: 'direction@horizon-scolaire.edu',
};

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('hs_lang');
    return saved === 'ar' ? 'ar' : 'fr';
  });
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [portalPreview, setPortalPreview] = useState<UserRole>('admin');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [reportStudentId, setReportStudentId] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [updateStatus, setUpdateStatus] = useState<DesktopUpdateStatus | null>(null);

  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig>(DEFAULT_CONFIG);
  const [subjects, setSubjects] = useState<SubjectDef[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [schedules, setSchedules] = useState<ScheduleSlot[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLog[]>([]);
  const [payrolls, setPayrolls] = useState<Payroll[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  const t = translations[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('hs_lang', lang);
  }, [lang]);

  useEffect(() => {
    let icon = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    icon.href = schoolConfig.logoUrl || '/src/assets/images/school_crest_1798230129920.jpg';
  }, [schoolConfig.logoUrl]);

  useEffect(() => {
    const desktop = window.gesecoleDesktop;
    if (!desktop) return;
    const unsubscribe = desktop.onUpdateStatus(setUpdateStatus);
    void desktop.checkForUpdates();
    return unsubscribe;
  }, []);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  const handleToggleLang = useCallback(
    (next: Language) => {
      setLang(next);
      if (authUser && profile) {
        updateDoc(doc(db, 'users', authUser.uid), { language: next, updatedAt: serverTimestamp() }).catch(() => {});
      }
    },
    [authUser, profile]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthError(null);
      if (!user) { setProfile(null); setAuthReady(true); return; }
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const isBootAdmin = (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase());
        if (snap.exists()) {
          const data = snap.data() as unknown as UserProfile;
          setProfile(data);
          setPortalPreview(data.role);
          if (data.language === 'fr' || data.language === 'ar') setLang(data.language);
        } else {
          const usersSnap = await getDocs(query(collection(db, 'users'), limit(1)));
          const isFirstUser = usersSnap.docs.length === 0;
          const role = isBootAdmin || isFirstUser ? 'admin' : 'parent';
          const newProfile: UserProfile = {
            uid: user.uid,
            email: (user.email ?? '').toLowerCase(),
            displayName: (user.displayName ?? user.email?.split('@')[0] ?? 'Utilisateur').slice(0, 120),
            role,
            language: lang,
          };
          await setDoc(userRef, { ...newProfile, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          setProfile(newProfile);
          setPortalPreview(newProfile.role);
        }
      } catch (err) {
        console.error('Profile init failed:', err);
        setAuthError(err instanceof Error ? err.message : 'Auth initialization failed');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAllData = useCallback(async () => {
    if (!authUser || !profile) return;
    const role = profile.role;
    const email = (authUser.email ?? '').toLowerCase();
    setLoadingData(true);
    try {
      const cfgSnap = await getDoc(doc(db, 'schoolConfig', 'main'));
      if (cfgSnap.exists()) setSchoolConfig(cfgSnap.data() as unknown as SchoolConfig);

      const fetchList = async <T,>(colName: string, q: ReturnType<typeof query>): Promise<T[]> => {
        try {
          const res = await getDocs(q);
          return res.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      };

      const [subRes, clsRes, schRes] = await Promise.all([
        fetchList<SubjectDef>('subjects', query(collection(db, 'subjects'), limit(200))),
        fetchList<SchoolClass>('classes', query(collection(db, 'classes'), limit(100))),
        fetchList<ScheduleSlot>('schedules', query(collection(db, 'schedules'), limit(200))),
      ]);
      setSubjects(subRes);
      setClasses(clsRes);
      setSchedules(schRes);

      if (role === 'admin') {
        const [stuRes, grdRes, attRes, invRes, payRes, tchRes, wklRes, payrRes, memRes, ntfRes, usrRes] = await Promise.all([
          fetchList<Student>('students', query(collection(db, 'students'), limit(200))),
          fetchList<Grade>('grades', query(collection(db, 'grades'), limit(300))),
          fetchList<AttendanceRecord>('attendance', query(collection(db, 'attendance'), limit(200))),
          fetchList<Invoice>('invoices', query(collection(db, 'invoices'), limit(200))),
          fetchList<Payment>('payments', query(collection(db, 'payments'), limit(200))),
          fetchList<Teacher>('teachers', query(collection(db, 'teachers'), limit(100))),
          fetchList<WorkLog>('workLogs', query(collection(db, 'workLogs'), limit(200))),
          fetchList<Payroll>('payrolls', query(collection(db, 'payrolls'), limit(200))),
          fetchList<Memo>('memos', query(collection(db, 'memos'), limit(100))),
          fetchList<NotificationItem>('notifications', query(collection(db, 'notifications'), limit(200))),
          fetchList<UserProfile>('users', query(collection(db, 'users'), limit(100))),
        ]);
        setStudents(stuRes); setGrades(grdRes); setAttendance(attRes); setInvoices(invRes); setPayments(payRes);
        setTeachers(tchRes); setWorkLogs(wklRes); setPayrolls(payrRes); setMemos(memRes); setNotifications(ntfRes); setUsersList(usrRes);
      } else if (role === 'teacher') {
        const [stuRes, grdRes, attRes, tchRes, wklRes, payrRes, memRes, ntfRes] = await Promise.all([
          fetchList<Student>('students', query(collection(db, 'students'), limit(200))),
          fetchList<Grade>('grades', query(collection(db, 'grades'), limit(300))),
          fetchList<AttendanceRecord>('attendance', query(collection(db, 'attendance'), limit(200))),
          fetchList<Teacher>('teachers', query(collection(db, 'teachers'), where('email', '==', email), limit(10))),
          fetchList<WorkLog>('workLogs', query(collection(db, 'workLogs'), where('teacherEmail', '==', email), limit(100))),
          fetchList<Payroll>('payrolls', query(collection(db, 'payrolls'), where('teacherEmail', '==', email), limit(50))),
          fetchList<Memo>('memos', query(collection(db, 'memos'), limit(100))),
          fetchList<NotificationItem>('notifications', query(collection(db, 'notifications'), where('sentByUid', '==', authUser.uid), limit(100))),
        ]);
        setStudents(stuRes); setGrades(grdRes); setAttendance(attRes); setTeachers(tchRes);
        setWorkLogs(wklRes); setPayrolls(payrRes); setMemos(memRes); setNotifications(ntfRes);
        setInvoices([]); setPayments([]); setUsersList([]);
      } else {
        const [stuRes, grdRes, attRes, invRes, payRes, ntfRes] = await Promise.all([
          fetchList<Student>('students', query(collection(db, 'students'), where('parentEmail', '==', email), limit(20))),
          fetchList<Grade>('grades', query(collection(db, 'grades'), where('parentEmail', '==', email), limit(200))),
          fetchList<AttendanceRecord>('attendance', query(collection(db, 'attendance'), where('parentEmail', '==', email), limit(100))),
          fetchList<Invoice>('invoices', query(collection(db, 'invoices'), where('parentEmail', '==', email), limit(100))),
          fetchList<Payment>('payments', query(collection(db, 'payments'), where('parentEmail', '==', email), limit(100))),
          fetchList<NotificationItem>('notifications', query(collection(db, 'notifications'), where('recipientEmail', '==', email), limit(100))),
        ]);
        setStudents(stuRes); setGrades(grdRes); setAttendance(attRes); setInvoices(invRes); setPayments(payRes); setNotifications(ntfRes);
        setTeachers([]); setWorkLogs([]); setPayrolls([]); setMemos([]); setUsersList([]);
      }
    } finally { setLoadingData(false); }
  }, [authUser, profile]);

  useEffect(() => { if (authReady && authUser && profile) void loadAllData(); }, [authReady, authUser, profile, loadAllData]);

  const handleSignIn = async (email: string, password: string, displayName: string) => {
    setAuthError(null);
    try { await signInLocal(email, password, displayName); }
    catch (err) { setAuthError(err instanceof Error ? err.message : t.common.error); }
  };

  const handleSeed = async () => {
    if (!authUser || !profile || profile.role !== 'admin') return;
    setSeeding(true);
    try {
      const ok = await seedSampleSchoolData(authUser.uid, profile.displayName, schoolConfig.currency);
      if (ok) notify('success', t.common.saved);
      await loadAllData();
    } catch (err) { notify('error', err instanceof Error ? err.message : t.common.error); }
    finally { setSeeding(false); }
  };

  const effectiveRole: UserRole = profile?.role === 'admin' ? portalPreview : profile?.role ?? 'parent';
  const navItems: { id: ActiveTab; label: string; icon: typeof LayoutDashboard; roles: UserRole[] }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard, roles: ['admin', 'teacher', 'parent'] },
    { id: 'students', label: t.nav.students, icon: Users, roles: ['admin', 'teacher'] },
    { id: 'grades', label: t.nav.grades, icon: BookOpen, roles: ['admin', 'teacher', 'parent'] },
    { id: 'attendance', label: t.nav.attendance, icon: CalendarX2, roles: ['admin', 'teacher', 'parent'] },
    { id: 'reports', label: t.nav.reports, icon: FileText, roles: ['admin', 'teacher', 'parent'] },
    { id: 'tuition', label: t.nav.tuition, icon: CreditCard, roles: ['admin', 'parent'] },
    { id: 'teachers', label: t.nav.teachers, icon: GraduationCap, roles: ['admin'] },
    { id: 'schedules', label: t.nav.schedules, icon: CalendarClock, roles: ['admin', 'teacher', 'parent'] },
    { id: 'memos', label: t.nav.memos, icon: ClipboardList, roles: ['admin', 'teacher'] },
    { id: 'payroll', label: t.nav.payroll, icon: Calculator, roles: ['admin', 'teacher'] },
    { id: 'notifications', label: t.nav.notifications, icon: BellRing, roles: ['admin', 'teacher', 'parent'] },
    { id: 'settings', label: t.nav.settings, icon: Settings, roles: ['admin'] },
  ];
  const visibleNav = navItems.filter((item) => item.roles.includes(effectiveRole));
  useEffect(() => { if (!visibleNav.some((n) => n.id === activeTab)) setActiveTab('dashboard'); }, [effectiveRole, activeTab, visibleNav]);

  if (!authReady) return (<div className="min-h-screen flex items-center justify-center bg-[#F6F7F9]"><p className="text-sm text-slate-500">{t.loading}</p></div>);
  if (!authUser || !profile) return (<LoginScreen lang={lang} logoUrl={schoolConfig.logoUrl} onToggleLang={handleToggleLang} onSignIn={handleSignIn} error={authError} />);

  const schoolDisplayName = lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr;
  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? t.nav.dashboard;

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-slate-900">
      {sidebarOpen && (<div className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden no-print" onClick={() => setSidebarOpen(false)} />)}
      <aside className={`fixed lg:sticky top-0 start-0 z-50 h-screen w-64 bg-[#0F172A] text-slate-200 flex flex-col shrink-0 transition-transform duration-200 no-print ${sidebarOpen ? 'translate-x-0' : lang === 'ar' ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex items-center justify-between gap-3 px-5 h-16 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <SchoolLogo logoUrl={schoolConfig.logoUrl} alt={schoolDisplayName} className="w-8 h-8 rounded-md object-contain bg-slate-900 shrink-0" />
            <span className="text-sm font-bold tracking-tight text-white truncate whitespace-nowrap">{schoolDisplayName}</span>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {visibleNav.map((item) => { const Icon = item.icon; const active = activeTab === item.id; return (
            <button key={item.id} type="button" onClick={() => { setActiveTab(item.id); setSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800/50'}`}>
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E4C989]' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button> ); })}
        </nav>
        <div className="p-4 border-t border-slate-800 space-y-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{profile.displayName}</p>
            <p className="text-xs text-slate-400 truncate mt-0.5">{profile.role === 'admin' ? t.roleAdmin : profile.role === 'teacher' ? t.roleTeacher : t.roleParent}{' • '}{schoolConfig.academicYear}</p>
          </div>
          <button type="button" onClick={() => void signOutUser()} className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"><LogOut className="w-3.5 h-3.5 shrink-0" /><span>{t.logout}</span></button>
        </div>
      </aside>
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 no-print shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 -ms-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Menu"><Menu className="w-5 h-5" /></button>
            <span className="text-sm font-medium text-slate-500 hidden sm:inline whitespace-nowrap">{schoolDisplayName}</span>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">{activeNavLabel}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {profile.role === 'admin' && (<div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['admin', 'teacher', 'parent'] as const).map((r) => (<button key={r} type="button" onClick={() => setPortalPreview(r)} className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${portalPreview === r ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>{r === 'admin' ? t.roleAdmin : r === 'teacher' ? t.roleTeacher : t.roleParent}</button>))}
            </div>)}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button type="button" onClick={() => handleToggleLang('fr')} className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${lang === 'fr' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>FR</button>
              <button type="button" onClick={() => handleToggleLang('ar')} className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${lang === 'ar' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>العربية</button>
            </div>
          </div>
        </header>
        {updateStatus && updateStatus.status !== 'checking' && updateStatus.status !== 'up-to-date' && (
          <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 no-print">
            <span>
              {updateStatus.status === 'available' ? t.update.available
                : updateStatus.status === 'downloading' ? t.update.downloading.replace('{percent}', String(updateStatus.percent ?? 0))
                : updateStatus.status === 'downloaded' ? t.update.ready
                : t.update.error}
            </span>
            {updateStatus.status === 'downloaded' && (
              <button
                type="button"
                onClick={() => void window.gesecoleDesktop?.installUpdate()}
                className="px-3 py-1 font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 cursor-pointer"
              >
                {t.update.install}
              </button>
            )}
          </div>
        )}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {loadingData && students.length === 0 && classes.length === 0 ? (<div className="py-16 text-center text-sm text-slate-500">{t.loading}</div>) : (<>
            {activeTab === 'dashboard' && (<DashboardView lang={lang} effectiveRole={effectiveRole} currency={schoolConfig.currency} students={students} grades={grades} attendance={attendance} invoices={invoices} memos={memos} workLogs={workLogs} payrolls={payrolls} schedules={schedules} canSeed={profile.role === 'admin'} seeding={seeding} onSeed={handleSeed} onNavigate={(tab) => setActiveTab(tab)} />)}
            {activeTab === 'students' && (<StudentsView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currency={schoolConfig.currency} academicYear={schoolConfig.academicYear} classes={classes} students={students} teachers={teachers} subjects={subjects} levels={schoolConfig.levels} onReload={loadAllData} onNotify={notify} onOpenReport={(sid) => { setReportStudentId(sid); setActiveTab('reports'); }} />)}
            {activeTab === 'grades' && (<GradesView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentDisplayName={profile.displayName} schoolConfig={schoolConfig} classes={classes} students={students} teachers={teachers} grades={grades} subjects={subjects} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'attendance' && (<AttendanceView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentDisplayName={profile.displayName} classes={classes} students={students} attendance={attendance} subjects={subjects} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'reports' && (<ReportCardView lang={lang} schoolConfig={schoolConfig} students={students} grades={grades} attendance={attendance} subjects={subjects} initialStudentId={reportStudentId} />)}
            {activeTab === 'tuition' && (<TuitionView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentEmail={authUser.email ?? ''} currentDisplayName={profile.displayName} schoolConfig={schoolConfig} currency={schoolConfig.currency} students={students} invoices={invoices} payments={payments} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'teachers' && (<TeachersView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currency={schoolConfig.currency} teachers={teachers} schedules={schedules} subjects={subjects} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'schedules' && (<SchedulesView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} classes={classes} teachers={teachers} schedules={schedules} subjects={subjects} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'memos' && (<MemosView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentDisplayName={profile.displayName} teachers={teachers} memos={memos} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'payroll' && (<PayrollView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentEmail={authUser.email ?? ''} schoolConfig={schoolConfig} currency={schoolConfig.currency} teachers={teachers} schedules={schedules} workLogs={workLogs} payrolls={payrolls} subjects={subjects} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'notifications' && (<NotificationsView lang={lang} effectiveRole={effectiveRole} currentUid={authUser.uid} currentDisplayName={profile.displayName} students={students} teachers={teachers} classes={classes} notifications={notifications} onReload={loadAllData} onNotify={notify} />)}
            {activeTab === 'settings' && profile.role === 'admin' && (<SettingsView lang={lang} currentUid={authUser.uid} schoolConfig={schoolConfig} users={usersList} teachers={teachers} subjects={subjects} classes={classes} onReload={loadAllData} onNotify={notify} />)}
          </>)}
        </main>
      </div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
