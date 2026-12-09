import * as React from 'react';
import { cn } from '@/lib/utils';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        'flex min-h-[84px] w-full rounded-lg border border-[#DCD9E6] bg-white px-3 py-2 text-sm text-[#3A3A3C] placeholder:text-[#8E8E95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5D5394]/30 focus-visible:border-[#5D5394] disabled:cursor-not-allowed disabled:bg-[#F1F1F3] disabled:opacity-60',
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = 'Textarea';
