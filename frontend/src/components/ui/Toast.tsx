import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '../../lib/cn';

interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

const ToastContext = createContext<{
  toast: (message: string, variant?: 'success' | 'error' | 'info') => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, variant: 'success' | 'error' | 'info' = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setItems((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const remove = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id));

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex max-w-sm flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-soft backdrop-blur-sm',
              item.variant === 'success' && 'border-roasted/25 bg-surface text-espresso',
              item.variant === 'error' && 'border-rust/30 bg-rust-light text-rust',
              item.variant === 'info' && 'border-taupe/45 bg-cream-50 text-espresso'
            )}
          >
            {item.variant === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-roasted" />}
            {item.variant === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rust" />}
            {item.variant === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-burnt" />}
            <span className="flex-1 leading-relaxed">{item.message}</span>
            <button onClick={() => remove(item.id)} className="text-ink-subtle hover:text-ink">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
