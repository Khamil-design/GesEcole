import { useState } from 'react';
import { CreditCard, Smartphone, Plus, Printer, Trash2, CheckCircle2, Info } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, writeBatch } from '../firebase';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNum, clampStr, makeId, maskCardNumber, maskPhoneNumber } from '../lib/validation';
import { formatMoney, getActivePeriods, getPeriodLabel, translations } from '../i18n';
import type {
  Currency,
  Invoice,
  InvoiceTerm,
  Language,
  Payment,
  SchoolConfig,
  Student,
  UserRole,
} from '../types';
import { Modal } from './Modal';
import { SchoolLogo } from './SchoolLogo';

interface TuitionViewProps {
  lang: Language;
  effectiveRole: UserRole;
  currentUid: string;
  currentEmail: string;
  currentDisplayName: string;
  schoolConfig: SchoolConfig;
  currency: Currency;
  students: Student[];
  invoices: Invoice[];
  payments: Payment[];
  onReload: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const MOBILE_OPERATORS = ['Orange Money', 'Wave', 'MTN MoMo', 'Moov Money'];

export function TuitionView({
  lang,
  effectiveRole,
  currentUid,
  currentDisplayName,
  schoolConfig,
  currency,
  students,
  invoices,
  payments,
  onReload,
  onNotify,
}: TuitionViewProps) {
  const t = translations[lang];
  const isAdmin = effectiveRole === 'admin';

  const [subTab, setSubTab] = useState<'invoices' | 'payments'>('invoices');
  const [filterStatus, setFilterStatus] = useState<'all' | 'unpaid' | 'partial' | 'paid' | 'overdue'>('all');

  // Create invoice modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invStudentId, setInvStudentId] = useState('');
  const [invLabel, setInvLabel] = useState('');
  const [invTerm, setInvTerm] = useState<InvoiceTerm>('T1');
  const [invAmount, setInvAmount] = useState('150000');
  const [invDueDate, setInvDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [saving, setSaving] = useState(false);

  // Checkout modal (Mobile Money / Card)
  const [checkoutInv, setCheckoutInv] = useState<Invoice | null>(null);
  const [payMethod, setPayMethod] = useState<'mobile_money' | 'card'>('mobile_money');
  const [payAmount, setPayAmount] = useState('');
  const [operator, setOperator] = useState(MOBILE_OPERATORS[0]);
  const [mobilePhone, setMobilePhone] = useState('+221 77 ');
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('');
  const [processing, setProcessing] = useState(false);

  // Receipt modal
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  // Printable invoice document modal
  const [invoiceDoc, setInvoiceDoc] = useState<Invoice | null>(null);

  const openCreateInvoice = () => {
    setInvStudentId(students[0]?.id ?? '');
    setInvLabel(lang === 'ar' ? 'رسوم الدورة 1' : 'Scolarité Trimestre 1');
    setInvTerm('T1');
    setInvAmount('150000');
    setInvModalOpen(true);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === invStudentId);
    if (!stu || !invLabel.trim()) {
      onNotify('error', t.common.requiredFields);
      return;
    }
    const id = makeId('inv');
    const amount = clampNum(Number(invAmount), 1, 100000000);
    setSaving(true);
    try {
      await setDoc(doc(db, 'invoices', id), {
        studentId: stu.id,
        studentName: clampStr(`${stu.firstName} ${stu.lastName}`, 140),
        classId: stu.classId,
        parentEmail: clampStr(stu.parentEmail, 180),
        label: clampStr(invLabel, 140),
        term: invTerm,
        amount,
        paidAmount: 0,
        dueDate: clampStr(invDueDate, 20),
        status: 'unpaid',
        currency,
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setInvModalOpen(false);
      onNotify('success', t.common.saved);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `invoices/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const openCheckout = (inv: Invoice) => {
    const remaining = Math.max(0, inv.amount - inv.paidAmount);
    setCheckoutInv(inv);
    setPayAmount(String(remaining));
    setPayMethod('mobile_money');
    setCardHolder('');
    setCardNumber('');
    setCardCvv('');
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutInv) return;

    const remaining = Math.max(0, checkoutInv.amount - checkoutInv.paidAmount);
    const amount = clampNum(Number(payAmount), 1, remaining);
    if (amount <= 0) {
      onNotify('error', t.common.requiredFields);
      return;
    }

    let provider = operator;
    let maskedDetail = '';

    if (payMethod === 'mobile_money') {
      if (mobilePhone.replace(/\D/g, '').length < 8) {
        onNotify('error', t.common.requiredFields);
        return;
      }
      maskedDetail = maskPhoneNumber(mobilePhone);
    } else {
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 12 || cardCvv.replace(/\D/g, '').length < 3 || !cardHolder.trim()) {
        onNotify('error', t.common.requiredFields);
        return;
      }
      provider = digits.startsWith('4') ? 'Visa' : digits.startsWith('5') ? 'Mastercard' : 'Carte bancaire';
      maskedDetail = maskCardNumber(cardNumber);
    }

    const paymentId = makeId('pay');
    const reference = `REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
    const newPaid = Math.min(checkoutInv.amount, checkoutInv.paidAmount + amount);
    const newStatus = newPaid >= checkoutInv.amount ? 'paid' : 'partial';
    const paidAt = new Date().toISOString().slice(0, 10);

    setProcessing(true);
    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      // Payment receipt (never stores raw card PAN or CVV!)
      batch.set(doc(db, 'payments', paymentId), {
        reference,
        invoiceId: checkoutInv.id,
        studentId: checkoutInv.studentId,
        studentName: checkoutInv.studentName,
        parentEmail: checkoutInv.parentEmail,
        payerUid: currentUid,
        amount,
        currency: checkoutInv.currency,
        method: payMethod,
        provider: clampStr(provider, 60),
        maskedDetail: clampStr(maskedDetail, 80),
        status: 'completed',
        paidAt,
        createdAt: now,
      });

      // Atomic invoice balance update
      batch.update(doc(db, 'invoices', checkoutInv.id), {
        paidAmount: newPaid,
        status: newStatus,
        updatedAt: now,
      });

      // Automatic SMS + Email receipt notification
      const notifId = makeId('ntf');
      const msg =
        lang === 'ar'
          ? `تم استلام دفعة بمبلغ ${formatMoney(amount, checkoutInv.currency, lang)} عبر ${provider} للتلميذ(ة) ${checkoutInv.studentName}. المرجع: ${reference}.`
          : `Paiement de ${formatMoney(amount, checkoutInv.currency, lang)} reçu via ${provider} pour ${checkoutInv.studentName}. Référence : ${reference}.`;
      batch.set(doc(db, 'notifications', notifId), {
        channel: 'both',
        category: 'payment',
        title: clampStr(`${t.tuition.receiptTitle} — ${checkoutInv.studentName}`, 160),
        message: clampStr(msg, 1200),
        recipientName: clampStr(checkoutInv.studentName, 120),
        recipientEmail: clampStr(checkoutInv.parentEmail, 180),
        targetType: 'parent',
        status: 'sent',
        sentBy: clampStr(currentDisplayName, 120),
        sentByUid: currentUid,
        createdAt: now,
        updatedAt: now,
      });

      await batch.commit();

      const localReceipt: Payment = {
        id: paymentId,
        reference,
        invoiceId: checkoutInv.id,
        studentId: checkoutInv.studentId,
        studentName: checkoutInv.studentName,
        parentEmail: checkoutInv.parentEmail,
        payerUid: currentUid,
        amount,
        currency: checkoutInv.currency,
        method: payMethod,
        provider,
        maskedDetail,
        status: 'completed',
        paidAt,
      };
      setCheckoutInv(null);
      setReceiptPayment(localReceipt);
      onNotify('success', t.tuition.paymentSuccess);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!window.confirm(t.common.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'invoices', id));
      onNotify('success', t.common.deleted);
      await onReload();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `invoices/${id}`);
    }
  };

  const totalBilled = invoices.reduce((s, i) => s + i.amount, 0);
  const totalCollected = invoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalPending = Math.max(0, totalBilled - totalCollected);

  const filteredInvoices = invoices.filter((inv) => filterStatus === 'all' || inv.status === filterStatus);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.tuition.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{t.tuition.subtitle}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateInvoice}
            disabled={students.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.tuition.newInvoice}
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 no-print">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t.tuition.totalBilled}</p>
          <p className="text-xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
            {formatMoney(totalBilled, currency, lang)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t.tuition.totalCollected}</p>
          <p className="text-xl font-bold font-mono text-emerald-700 mt-1.5 tabular-nums">
            {formatMoney(totalCollected, currency, lang)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t.tuition.totalPending}</p>
          <p className="text-xl font-bold font-mono text-amber-700 mt-1.5 tabular-nums">
            {formatMoney(totalPending, currency, lang)}
          </p>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('invoices')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'invoices' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.tuition.invoicesTab} ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'payments' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.tuition.paymentsTab} ({payments.length})
          </button>
        </div>

        {subTab === 'invoices' && (
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">{t.common.all}</option>
            <option value="unpaid">{t.tuition.unpaid}</option>
            <option value="partial">{t.tuition.partial}</option>
            <option value="overdue">{t.tuition.overdue}</option>
            <option value="paid">{t.tuition.paid}</option>
          </select>
        )}
      </div>

      {/* Tables */}
      {subTab === 'invoices' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          {filteredInvoices.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">{t.tuition.emptyInvoices}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-start">{t.common.student}</th>
                    <th className="py-3 px-4 text-start">{t.tuition.label}</th>
                    <th className="py-3 px-4 text-start">{t.tuition.dueDate}</th>
                    <th className="py-3 px-4 text-end">{t.common.amount}</th>
                    <th className="py-3 px-4 text-end">{t.tuition.remaining}</th>
                    <th className="py-3 px-4 text-start">{t.common.status}</th>
                    <th className="py-3 px-4 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => {
                    const remaining = Math.max(0, inv.amount - inv.paidAmount);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{inv.studentName}</div>
                          <div className="text-xs text-slate-500">{inv.parentEmail}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {inv.label}
                          <div className="text-xs text-slate-400">
                            {inv.term === 'T1' || inv.term === 'T2' || inv.term === 'T3'
                              ? getPeriodLabel(inv.term, lang, schoolConfig.periods)
                              : t.tuition.terms[inv.term]}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {inv.dueDate}
                        </td>
                        <td className="py-3 px-4 text-end font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                          {formatMoney(inv.amount, inv.currency, lang)}
                        </td>
                        <td className="py-3 px-4 text-end font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatMoney(remaining, inv.currency, lang)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              inv.status === 'paid'
                                ? 'text-emerald-700'
                                : inv.status === 'partial'
                                ? 'text-amber-700'
                                : 'text-red-700'
                            }`}
                          >
                            {t.tuition[inv.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setInvoiceDoc(inv)}
                              title={t.tuition.invoiceDocument}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => openCheckout(inv)}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                {t.tuition.payOnline}
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteInvoice(inv.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          {payments.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">{t.tuition.emptyPayments}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-start">{t.tuition.reference}</th>
                    <th className="py-3 px-4 text-start">{t.common.student}</th>
                    <th className="py-3 px-4 text-start">{t.tuition.method}</th>
                    <th className="py-3 px-4 text-start">{t.tuition.paidAt}</th>
                    <th className="py-3 px-4 text-end">{t.common.amount}</th>
                    <th className="py-3 px-4 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">{p.reference}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{p.studentName}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {p.provider} · <span className="font-mono">{p.maskedDetail}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {p.paidAt}
                      </td>
                      <td className="py-3 px-4 text-end font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatMoney(p.amount, p.currency, lang)}
                      </td>
                      <td className="py-3 px-4 text-end">
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {t.common.print}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Invoice Modal */}
      <Modal open={invModalOpen} onClose={() => setInvModalOpen(false)} title={t.tuition.newInvoice}>
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.student}</label>
            <select
              required
              value={invStudentId}
              onChange={(e) => setInvStudentId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} — {s.className}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.label}</label>
            <input
              type="text"
              required
              maxLength={140}
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.term}</label>
              <select
                value={invTerm}
                onChange={(e) => setInvTerm(e.target.value as InvoiceTerm)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="INS">{t.tuition.terms.INS}</option>
                {getActivePeriods(schoolConfig.periods).map((p) => (
                  <option key={p.id} value={p.id}>{p.id} — {lang === 'ar' ? p.nameAr : p.nameFr}</option>
                ))}
                <option value="OTHER">{t.tuition.terms.OTHER}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.amount}</label>
              <input
                type="number"
                min={1}
                required
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.dueDate}</label>
              <input
                type="date"
                required
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setInvModalOpen(false)}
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

      {/* Online Checkout Modal (Mobile Money + Bank Card) */}
      <Modal
        open={Boolean(checkoutInv)}
        onClose={() => setCheckoutInv(null)}
        title={t.tuition.checkoutTitle}
        subtitle={checkoutInv ? `${checkoutInv.studentName} · ${checkoutInv.label}` : undefined}
        size="md"
      >
        {checkoutInv && (
          <form onSubmit={handleConfirmPayment} className="space-y-5">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>{t.tuition.demoNotice}</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">{t.tuition.amountToPay}</label>
              <input
                type="number"
                min={1}
                max={Math.max(1, checkoutInv.amount - checkoutInv.paidAmount)}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2.5 text-base font-mono font-semibold border border-slate-200 rounded-lg"
              />
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {t.tuition.remaining}:{' '}
                {formatMoney(Math.max(0, checkoutInv.amount - checkoutInv.paidAmount), checkoutInv.currency, lang)}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">{t.tuition.chooseMethod}</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPayMethod('mobile_money')}
                  className={`flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                    payMethod === 'mobile_money'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{t.tuition.mobileMoney}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod('card')}
                  className={`flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                    payMethod === 'card'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{t.tuition.bankCard}</span>
                </button>
              </div>
            </div>

            {payMethod === 'mobile_money' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.operator}</label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {MOBILE_OPERATORS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.mobilePhone}</label>
                  <input
                    type="tel"
                    required
                    value={mobilePhone}
                    onChange={(e) => setMobilePhone(e.target.value)}
                    placeholder="+221 77 123 45 67"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.cardHolder}</label>
                  <input
                    type="text"
                    required
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.cardNumber}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="4242 4242 4242 4242"
                    maxLength={19}
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.cardExpiry}</label>
                    <input
                      type="text"
                      required
                      placeholder="12/28"
                      maxLength={5}
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">{t.tuition.cardCvv}</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCheckoutInv(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={processing}
                className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {processing ? t.tuition.processing : t.tuition.confirmPay}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Official Receipt Modal */}
      <Modal
        open={Boolean(receiptPayment)}
        onClose={() => setReceiptPayment(null)}
        title={t.tuition.receiptTitle}
        size="md"
      >
        {receiptPayment && (
          <div className="space-y-5 print-container">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <SchoolLogo
                  logoUrl={schoolConfig.logoUrl}
                  alt={lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">
                    {lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  </p>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">{receiptPayment.reference}</p>
                </div>
              </div>
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            </div>

            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.studentLabel}</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{receiptPayment.studentName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.paidAt}</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{receiptPayment.paidAt}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.method}</dt>
                <dd className="text-slate-900 mt-0.5">
                  {receiptPayment.provider} · {receiptPayment.maskedDetail}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.common.amount}</dt>
                <dd className="font-mono font-bold text-emerald-700 mt-0.5">
                  {formatMoney(receiptPayment.amount, receiptPayment.currency, lang)}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {t.common.print}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Official Invoice Modal */}
      <Modal
        open={Boolean(invoiceDoc)}
        onClose={() => setInvoiceDoc(null)}
        title={t.tuition.invoiceDocument}
        size="md"
      >
        {invoiceDoc && (
          <div className="space-y-5 print-container">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <SchoolLogo
                  logoUrl={schoolConfig.logoUrl}
                  alt={lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">
                    {lang === 'ar' ? schoolConfig.schoolNameAr : schoolConfig.schoolNameFr}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{t.tuition.invoiceDocument}</p>
                </div>
              </div>
              <div className="text-end font-mono text-xs text-slate-600 shrink-0">
                <p>{t.tuition.invoiceNumber} {invoiceDoc.id.slice(-8).toUpperCase()}</p>
                <p className="mt-0.5">{t.tuition.invoiceDate} {invoiceDoc.dueDate}</p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.issuedTo}</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{invoiceDoc.studentName}</dd>
                <dd className="text-xs text-slate-500 mt-0.5">{invoiceDoc.parentEmail}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.common.status}</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{t.tuition[invoiceDoc.status]}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">{t.tuition.label}</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{invoiceDoc.label}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.dueDate}</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{invoiceDoc.dueDate}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t.tuition.paidAmount}</dt>
                <dd className="font-mono text-slate-900 mt-0.5">
                  {formatMoney(invoiceDoc.paidAmount, invoiceDoc.currency, lang)}
                </dd>
              </div>
              <div className="col-span-2 pt-3 border-t border-slate-200">
                <dt className="text-xs text-slate-500">{t.tuition.remaining}</dt>
                <dd className="font-mono font-bold text-lg text-slate-900 mt-0.5">
                  {formatMoney(Math.max(0, invoiceDoc.amount - invoiceDoc.paidAmount), invoiceDoc.currency, lang)}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {t.common.print}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
