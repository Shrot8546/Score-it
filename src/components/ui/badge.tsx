import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-black bg-black text-white',
        secondary: 'border-zinc-200 bg-zinc-100 text-zinc-800',
        emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        indigo: 'border-indigo-200 bg-indigo-50 text-indigo-700',
        sky: 'border-sky-200 bg-sky-50 text-sky-700',
        violet: 'border-violet-200 bg-violet-50 text-violet-700',
        amber: 'border-amber-200 bg-amber-50 text-amber-800',
        destructive: 'border-red-300 bg-red-50 text-red-600',
        outline: 'border-zinc-300 bg-white text-zinc-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
