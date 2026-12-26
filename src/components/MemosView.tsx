import { useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { arrayUnion, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampStr, cleanOptionalStr, makeId } from '../lib/validation';
import { translations } from '../i18n';
import type { Language, Memo, MemoPriority, Teacher, UserRole } from '../types';
import { Modal } from './Modal';

interface MemosViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentDisplayName: string;
  teachers: Teacher[];
  memos: Memo[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function MemosView({
  lang,
  effectiveRole,
  currentUid,
  currentDisplayName,
  teachers,
  memos,
  onReload,
  onNotify,
}: MemosViewProps) {
  const t = translations[lang];
  const isAdmin = effectiveRole === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<MemoPriority>('normal');
  const [audience, setAudience] = useState<'all_teachers' | 'specific'>('all_teachers');
  const [targetTeacherId, setTargetTeacherId] = useState('');

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    const id = makeId('mem');
    const payload: Record<string, unknown> = {
      title: clampStr(title, 160),
      content: clampStr(content, 3000),
      priority,
      audience,
      publishedBy: clampStr(currentDisplayName, 120),
      publishedAt: new Date().toISOString().slice(0, 10),
      acknowledgedBy: [],
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (audience === 'specific') {
      const optTarget = cleanOptionalStr(targetTeacherId, 128);
      if (optTarget) payload.targetTeacherId = optTarget;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, 'memos', id), payload);
      setModalOpen(false);
      setTitle('');
      setContent('');
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memos/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledge = async (memo: Memo) => {
    if (memo.acknowledgedBy.includes(currentUid)) return;
    try {
      await updateDoc(doc(db, 'memos', memo.id), {
        acknowledgedBy: arrayUnion(currentUid),
        updatedAt: serverTimestamp(),
      });
      onNotify('success', t.memos.acknowledged);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memos/${memo.id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'memos', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `memos/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.memos.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.memos.subtitle}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setPriority('normal');
              setAudience('all_teachers');
              setTargetTeacherId(teachers[0]?.id ?? '');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.memos.newMemo}
          </button>
        )}
      </div>

      <div className="space-y-4">
        {memos.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center text-sm text-slate-500">
            {t.memos.empty}
          </div>
        ) : (
          memos.map((m) => {
            const isAck = m.acknowledgedBy.includes(currentUid);
            const targetTeacher = m.targetTeacherId
              ? teachers.find((tc) => tc.id === m.targetTeacherId)
              : null;
            return (
              <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                      <span
                        className={`font-medium ${
                          m.priority === 'urgent' ? 'text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {m.priority === 'urgent' ? t.common.urgent : t.common.normal}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {m.audience === 'specific' && targetTeacher
                          ? targetTeacher.fullName
                          : t.memos.allTeachers}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{m.publishedAt}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900">{m.title}</h2>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDelete(m.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{m.content}</p>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    {t.memos.publishedBy}: <strong className="text-slate-700">{m.publishedBy}</strong>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{m.acknowledgedBy.length}</span> {t.memos.ackCount}
                  </span>

                  {isAck ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.memos.acknowledged}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(m)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      {t.memos.acknowledge}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.memos.newMemo} size="lg">
        <form onSubmit={handlePublish} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.memos.memoTitle}</label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.priority}</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as MemoPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="normal">{t.common.normal}</option>
                <option value="urgent">{t.common.urgent}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.memos.audience}</label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as 'all_teachers' | 'specific')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="all_teachers">{t.memos.allTeachers}</option>
                <option value="specific">{t.memos.specificTeacher}</option>
              </select>
            </div>
            {audience === 'specific' && (
              <div className="sm:col-span-2">
                <select
                  value={targetTeacherId}
                  onChange={(e) => setTargetTeacherId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {teachers.map((tc) => (
                    <option key={tc.id} value={tc.id}>
                      {tc.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.memos.content}</label>
            <textarea
              rows={5}
              required
              maxLength={3000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
            />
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
