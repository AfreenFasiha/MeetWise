import React from 'react';
import { cn } from '../../lib/cn';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-burnt/30 disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-burnt text-white hover:bg-burnt-dark',
        variant === 'secondary' && 'bg-roasted text-cream-100 hover:bg-mocha',
        variant === 'outline' && 'border border-taupe/60 bg-surface text-espresso hover:bg-cream-50 hover:border-roasted/40',
        variant === 'ghost' && 'text-mocha hover:bg-cream-200/70 hover:text-espresso',
        variant === 'danger' && 'border border-rust/25 bg-rust-light text-rust hover:bg-rust/15',
        size === 'sm' && 'px-3 py-1.5 text-xs',
        size === 'md' && 'px-4 py-2 text-sm',
        size === 'lg' && 'px-5 py-2.5 text-sm',
        className
      )}
      {...props}
    />
  );
}
