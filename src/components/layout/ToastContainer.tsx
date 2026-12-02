import React from 'react';
import { AlertCircle, CheckCircle2, Info, Undo2, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';

export const ToastContainer: React.FC = () => {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const undo = useProjectStore((s) => s.undo);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-16 md:bottom-10 right-3 md:right-4 z-50 flex flex-col gap-2 max-w-[calc(100vw-24px)] sm:max-w-sm">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl border border-slate-700/80 text-xs"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : toast.type === 'error' || toast.type === 'warning' ? (
            <AlertCircle
              className={`w-4 h-4 shrink-0 ${
                toast.type === 'error' ? 'text-rose-400' : 'text-amber-400'
              }`}
            />
          ) : (
            <Info className="w-4 h-4 text-indigo-400 shrink-0" />
          )}

          <span className="flex-1 leading-snug">{toast.message}</span>

          {toast.canUndo && (
            <button
              type="button"
              onClick={() => {
                undo();
                dismissToast(toast.id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-500/30 hover:bg-indigo-500/50 text-indigo-200 font-semibold shrink-0 transition cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              元に戻す
            </button>
          )}

          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="p-0.5 text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
