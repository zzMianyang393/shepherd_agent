import { cn } from '@/lib/utils'
import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}

export default function Button({
  className,
  variant = 'primary',
  size = 'md',
  ...props
}: Props) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-60',
        size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10',
        variant === 'primary' &&
          'border-zinc-800 bg-zinc-100 text-zinc-950 hover:bg-white focus:ring-zinc-200',
        variant === 'secondary' &&
          'border-zinc-800 bg-zinc-900 text-zinc-100 hover:bg-zinc-800 focus:ring-zinc-500',
        variant === 'ghost' &&
          'border-transparent bg-transparent text-zinc-100 hover:bg-zinc-900 focus:ring-zinc-500',
        variant === 'danger' &&
          'border-red-900/60 bg-red-600/15 text-red-200 hover:bg-red-600/25 focus:ring-red-500',
        className,
      )}
    />
  )
}

