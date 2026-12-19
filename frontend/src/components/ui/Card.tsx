import React from 'react';
import { cn } from '../../lib/cn';

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-xl border border-taupe/35 bg-surface p-5 shadow-soft', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  variant = 'neutral',
  className,
  children,
}: {
  variant?: 'neutral' | 'confirmed' | 'inferred' | 'warning' | 'danger' | 'cream' | 'accent';
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium tracking-wide',
        variant === 'neutral' && 'bg-cream-200/80 text-mocha',
        variant === 'cream' && 'bg-cream-100 text-roasted border border-taupe/30',
        variant === 'confirmed' && 'bg-roasted/10 text-roasted',
        variant === 'inferred' && 'bg-caramel-soft text-burnt-dark',
        variant === 'warning' && 'bg-burnt-soft text-burnt-dark',
        variant === 'accent' && 'bg-burnt text-white',
        variant === 'danger' && 'bg-rust-light text-rust',
        className
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-taupe/55 bg-surface px-3.5 py-2 text-sm text-espresso placeholder:text-taupe focus:border-roasted focus:outline-none focus:ring-2 focus:ring-caramel/25',
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-taupe/55 bg-surface px-3.5 py-2.5 text-sm text-espresso placeholder:text-taupe focus:border-roasted focus:outline-none focus:ring-2 focus:ring-caramel/25',
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full rounded-lg border border-taupe/55 bg-surface px-3 py-2 text-sm text-espresso focus:border-roasted focus:outline-none focus:ring-2 focus:ring-caramel/25',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}
