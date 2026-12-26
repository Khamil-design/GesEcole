import { useState } from 'react';
import { BookOpen, CalendarClock, CreditCard, BellRing, Globe, ArrowRight, ArrowLeft, Lock, Mail, User } from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../i18n';
import { SchoolLogo } from './SchoolLogo';

interface LoginScreenProps {
  lang: Language;
  logoUrl?: string;
  onToggleLang: (next: Language) => void;
  onSignIn: (email: string, password: string, displayName: string) => Promise<void>;
  error: string | null;
}

export function LoginScreen({ lang, logoUrl, onToggleLang, onSignIn, error }: LoginScreenProps) {
  const t = translations[lang];
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSignIn(email.trim(), password, displayName.trim());
    } finally {
      setSubmitting(false);
    }
  };

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Form / Identity Column */}
      <div className="lg:col-span-5 flex flex-col justify-between px-8 py-8 sm:px-14 sm:py-12 border-e border-slate-200">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <SchoolLogo
              logoUrl={logoUrl}
              alt={t.brand}
              className="w-9 h-9 rounded-lg object-contain bg-slate-900 shrink-0"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              {t.brand}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onToggleLang('fr')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${lang === 'fr' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('ar')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${lang === 'ar' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}
            >
              العربية
            </button>
          </div>
        </div>

        <div className="my-10 max-w-md">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-4">
            <Globe className="w-3.5 h-3.5" />
            <span>Français • العربية</span>
            <span aria-hidden="true">•</span>
            <span>2026-2027</span>
          </div>

          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] mb-4"
            style={{ textWrap: 'balance' }}
          >
            {t.loginTitle}
          </h1>

          <p className="text-sm text-slate-600 leading-relaxed mb-6">{t.loginSubtitle}</p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">{t.emailLabel || (lang === 'ar' ? 'البريد الإلكتروني' : 'Adresse e-mail')}</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  placeholder={lang === 'ar' ? 'admin@ecole.local' : 'admin@ecole.local'}
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">{t.passwordLabel || (lang === 'ar' ? 'كلمة المرور' : 'Mot de passe')}</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">{t.displayNameLabel || (lang === 'ar' ? 'الاسم الكامل (أول اتصال)' : 'Nom complet (première connexion)')}</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  placeholder={lang === 'ar' ? 'المدير' : 'Administrateur'}
                  autoComplete="name"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>{submitting ? t.signingIn : (t.signIn || (lang === 'ar' ? 'تسجيل الدخول' : 'Se connecter'))}</span>
              <ArrowIcon className="w-4 h-4 shrink-0" />
            </button>
          </form>

          {error && (
            <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <p className="mt-4 text-[11px] text-slate-500 leading-relaxed">
            {t.localModeNote || (lang === 'ar'
              ? 'أول اتصال ينشئ الحساب تلقائياً. يعمل بدون إنترنت والبيانات محفوظة على هذا الجهاز.'
              : "Première connexion = création automatique du compte. Mode hors-ligne : aucune connexion internet requise, données stockées sur cet appareil.")}
          </p>

          <div className="mt-8 pt-6 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <BookOpen className="w-4 h-4 text-[#9A742E] shrink-0" />
              <span>{t.featureAcademic}</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <CreditCard className="w-4 h-4 text-[#9A742E] shrink-0" />
              <span>{t.featurePayments}</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <CalendarClock className="w-4 h-4 text-[#9A742E] shrink-0" />
              <span>{t.featureStaff}</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <BellRing className="w-4 h-4 text-[#9A742E] shrink-0" />
              <span>{t.featureAlerts}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {t.roleAdmin} • {t.roleTeacher} • {t.roleParent}
          </span>
          <span>© 2026 {t.brand}</span>
        </div>
      </div>

      {/* Architectural Campus Visual Column */}
      <div className="hidden lg:block lg:col-span-7 relative bg-slate-900 overflow-hidden">
        <img
          src="/src/assets/images/school_campus_hero_1798230131011.jpg"
          alt="Campus Horizon Scolaire"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
        <div className="relative z-10 h-full flex flex-col justify-end p-12 text-white max-w-2xl">
          <p className="text-xs font-medium text-[#E4C989] mb-2">
            {t.brand} — {t.tagline}
          </p>
          <p className="text-xl font-medium leading-relaxed text-white/95">
            {lang === 'ar'
              ? 'منصة موحدة تربط الإدارة والمعلمين والعائلات لمتابعة أكاديمية ومالية واضحة.'
              : "Une plateforme unifiée reliant la direction, les enseignants et les familles pour un suivi académique et financier clair."}
          </p>
        </div>
      </div>
    </div>
  );
}
