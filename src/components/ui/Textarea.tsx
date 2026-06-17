import { cn } from '@/lib/utils'
import type { TextareaHTMLAttributes } from 'react'

type Props = TextareaHTMLAttributes<HTMLTextAreaElement>

export default function Textarea({ className, ...props }: Props) {
  return (
    <textarea
      {...props}
      className={cn(
        'min-h-28 w-full resize-y rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-500 focus:border-zinc-600 focus:ring-2 focus:ring-zinc-700',
        className,
      )}
    />
  )
}

