import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  return (
    <div className="fixed bottom-5 end-5 z-50 no-print">
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-sm font-medium bg-white ${
          toast.type === 'success'
            ? 'border-emerald-200 text-emerald-800'
            : 'border-red-200 text-red-800'
        }`}
      >
        {toast.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
        )}
        <span>{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          className="ms-2 p-0.5 rounded text-slate-400 hover:text-slate-700"
          aria-label="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
