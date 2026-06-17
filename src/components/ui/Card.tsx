import { cn } from '@/lib/utils'
import type { HTMLAttributes } from 'react'

export function Card(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn(
        'rounded-lg border border-zinc-800 bg-zinc-950/60 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] backdrop-blur',
        props.className,
      )}
    />
  )
}

export function CardHeader(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn('flex items-start justify-between gap-4 p-4', props.className)}
    />
  )
}

export function CardTitle(props: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      {...props}
      className={cn('text-sm font-semibold tracking-wide text-zinc-100', props.className)}
    />
  )
}

export function CardBody(props: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn('p-4 pt-0', props.className)} />
}

