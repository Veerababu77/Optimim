import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#EDEBF5] text-[#5D5394]',
        secondary: 'bg-[#F1F1F3] text-[#3A3A3C]',
        pending: 'bg-amber-50 text-amber-800 border border-amber-200',
        approved: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
        rejected: 'bg-red-50 text-red-700 border border-red-200',
        outline: 'border border-[#DCD9E6] text-[#3A3A3C] bg-white',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
