import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-lg border border-[#DCD9E6] bg-white px-3 py-1.5 text-sm text-[#3A3A3C] placeholder:text-[#8E8E95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5D5394]/30 focus-visible:border-[#5D5394] disabled:cursor-not-allowed disabled:bg-[#F1F1F3] disabled:opacity-60',
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';
