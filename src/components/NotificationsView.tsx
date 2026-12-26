import { useState } from 'react';
import { Send, Trash2, Info } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { translations } from '../i18n';
import type {
  Language,
  NotifCategory,
  NotifChannel,
  NotificationItem,
  NotifTarget,
  SchoolClass,
  Student,
  Teacher,
  UserRole,
} from '../types';
import { Modal } from './Modal';

interface NotificationsViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentDisplayName: string;
  students: Student[];
  teachers: Teacher[];
  classes: SchoolClass[];
  notifications: NotificationItem[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function NotificationsView({
  lang,
  effectiveRole,
  currentUid,
  currentDisplayName,
  students,
  teachers,
  classes,
  notifications,
  onReload,
  onNotify,
}: NotificationsViewProps) {
  const t = translations[lang];
  const canSend = effectiveRole === 'admin' || effectiveRole === 'teacher';

  const [filterChannel, setFilterChannel] = useState<'all' | NotifChannel>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const [channel, setChannel] = useState<NotifChannel>('both');
  const [category, setCategory] = useState<NotifCategory>('general');
  const [targetType, setTargetType] = useState<NotifTarget>('parent');
  const [targetId, setTargetId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const openCompose = () => {
    setChannel('both');
    setCategory('general');
    setTargetType('parent');
    setTargetId(students[0]?.id ?? '');
    setTitle('');
    setMessage('');
    setModalOpen(true);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    let recipientName = '';
    let recipientEmail = '';
    let recipientPhone = '';

    if (targetType === 'parent') {
      const stu = students.find((s) => s.id === targetId);
      recipientName = stu ? `${stu.parentName} (${stu.firstName})` : 'Parent';
      recipientEmail = stu?.parentEmail ?? '';
      recipientPhone = stu?.parentPhone ?? '';
    } else if (targetType === 'teacher') {
      const tch = teachers.find((tc) => tc.id === targetId);
      recipientName = tch?.fullName ?? 'Enseignant';
      recipientEmail = tch?.email ?? '';
      recipientPhone = tch?.phone ?? '';
    } else if (targetType === 'class') {
      const cls = classes.find((c) => c.id === targetId);
      recipientName = cls ? `${t.common.class} ${cls.name}` : 'Classe';
    } else if (targetType === 'all_parents') {
      recipientName = t.notifications.targets.all_parents;
    } else {
      recipientName = t.notifications.targets.all_teachers;
    }

    const id = makeId('ntf');
    const payload: Record<string, unknown> = {
      channel,
      category,
      title: clampStr(title, 160),
      message: clampStr(message, 1200),
      recipientName: clampStr(recipientName, 120),
      targetType,
      status: 'sent',
      sentBy: clampStr(currentDisplayName, 120),
      sentByUid: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const optEmail = cleanOptionalStr(recipientEmail, 180);
    if (optEmail) payload.recipientEmail = optEmail;
    const optPhone = cleanOptionalStr(recipientPhone, 40);
    if (optPhone) payload.recipientPhone = optPhone;

    setSending(true);
    try {
      await setDoc(doc(db, 'notifications', id), payload);
      setModalOpen(false);
      onNotify('success', t.notifications.sentOk);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'notifications', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  };

  const filtered = notifications.filter((n) => filterChannel === 'all' || n.channel === filterChannel);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.notifications.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.notifications.subtitle}</p>
        </div>

        {canSend && (
          <button
            type="button"
            onClick={openCompose}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {t.notifications.compose}
          </button>
        )}
      </div>

      <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl p-4">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <span>{t.notifications.gatewayNotice}</span>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['all', 'both', 'sms', 'email'] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setFilterChannel(ch)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              filterChannel === ch ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {ch === 'all' ? t.common.all : t.notifications[ch]}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">{t.notifications.empty}</div>
        ) : (
          filtered.map((n) => (
            <div key={n.id} className="p-5 flex items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-800">{t.notifications[n.channel]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t.notifications.categories[n.category]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{n.recipientName}</span>
                  {n.recipientPhone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{n.recipientPhone}</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                <p className="text-sm text-slate-600 max-w-3xl">{n.message}</p>
                <p className="text-xs text-slate-400">
                  {n.sentBy} · <span className="text-emerald-700 font-medium">{n.status === 'sent' ? t.attendance.alertSent : n.status}</span>
                </p>
              </div>
              {effectiveRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Compose Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.notifications.compose} size="md">
        <form onSubmit={handleSend} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.notifications.channel}</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as NotifChannel)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="both">{t.notifications.both}</option>
                <option value="sms">{t.notifications.sms}</option>
                <option value="email">{t.notifications.email}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.notifications.category}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NotifCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="general">{t.notifications.categories.general}</option>
                <option value="absence">{t.notifications.categories.absence}</option>
                <option value="grade">{t.notifications.categories.grade}</option>
                <option value="tuition">{t.notifications.categories.tuition}</option>
                <option value="memo">{t.notifications.categories.memo}</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.notifications.target}</label>
              <select
                value={targetType}
                onChange={(e) => {
                  const next = e.target.value as NotifTarget;
                  setTargetType(next);
                  if (next === 'parent') setTargetId(students[0]?.id ?? '');
                  if (next === 'teacher') setTargetId(teachers[0]?.id ?? '');
                  if (next === 'class') setTargetId(classes[0]?.id ?? '');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="parent">{t.notifications.targets.parent}</option>
                <option value="teacher">{t.notifications.targets.teacher}</option>
                <option value="class">{t.notifications.targets.class}</option>
                <option value="all_parents">{t.notifications.targets.all_parents}</option>
                <option value="all_teachers">{t.notifications.targets.all_teachers}</option>
              </select>
            </div>
            {targetType === 'parent' && (
              <div className="sm:col-span-2">
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.parentName} ({s.firstName} {s.lastName}) — {s.parentEmail}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {targetType === 'teacher' && (
              <div className="sm:col-span-2">
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {teachers.map((tc) => (
                    <option key={tc.id} value={tc.id}>
                      {tc.fullName} — {tc.email}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {targetType === 'class' && (
              <div className="sm:col-span-2">
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.notifications.subjectLabel}</label>
              <input
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.notifications.messageLabel}</label>
              <textarea
                rows={4}
                required
                maxLength={1200}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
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
              disabled={sending}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {t.common.send}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
