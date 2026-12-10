import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
        secondary: 'border-[#2B3341] bg-[#181D26] text-zinc-300',
        amber: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        destructive: 'border-red-500/35 bg-red-500/15 text-red-300',
        outline: 'border-[#2D3544] text-zinc-400',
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
