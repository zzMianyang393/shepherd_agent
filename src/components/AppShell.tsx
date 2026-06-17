import { cn } from '@/lib/utils'
import {
  BookOpen,
  FolderKanban,
  GanttChart,
  Settings as SettingsIcon,
  Sparkles,
  Clock,
  GitBranch,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink, useParams } from 'react-router-dom'

type Props = {
  title?: string
  right?: ReactNode
  children: ReactNode
}

function NavItem({
  to,
  icon,
  label,
}: {
  to: string
  icon: ReactNode
  label: string
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-2 rounded-md px-3 py-2 text-sm transition',
          isActive
            ? 'bg-zinc-900 text-zinc-50 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
            : 'text-zinc-300 hover:bg-zinc-900/70 hover:text-zinc-50',
        )
      }
    >
      <span className="text-zinc-400 group-hover:text-zinc-200">{icon}</span>
      <span>{label}</span>
    </NavLink>
  )
}

export default function AppShell({ title, right, children }: Props) {
  const { projectId } = useParams()

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(56,189,248,0.10),transparent_35%),radial-gradient(circle_at_80%_0%,rgba(251,191,36,0.08),transparent_35%),radial-gradient(circle_at_40%_80%,rgba(244,63,94,0.06),transparent_40%)]" />
      <div className="relative mx-auto grid min-h-screen max-w-[1440px] grid-cols-[280px_1fr] gap-0">
        <aside className="border-r border-zinc-900 bg-zinc-950/60 p-4">
          <div className="flex items-center justify-between rounded-lg border border-zinc-900 bg-zinc-950 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-100 text-zinc-950">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="leading-tight">
                <div className="text-sm font-semibold tracking-wide">Novel Agent</div>
                <div className="text-[11px] text-zinc-500">长篇连载工作台</div>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-1">
            <NavItem to="/" icon={<FolderKanban className="h-4 w-4" />} label="仪表盘" />
            <NavItem to="/jobs" icon={<GanttChart className="h-4 w-4" />} label="任务队列" />
            <NavItem to="/settings" icon={<SettingsIcon className="h-4 w-4" />} label="设置" />
          </div>

          {projectId ? (
            <div className="mt-6">
              <div className="px-3 text-[11px] font-medium tracking-widest text-zinc-500">
                项目
              </div>
              <div className="mt-2 space-y-1">
                <NavItem
                  to={`/projects/${projectId}`}
                  icon={<BookOpen className="h-4 w-4" />}
                  label="工作台"
                />
                <NavItem
                  to={`/projects/${projectId}/bible`}
                  icon={<BookOpen className="h-4 w-4" />}
                  label="设定库"
                />
                <NavItem
                  to={`/projects/${projectId}/studio`}
                  icon={<Sparkles className="h-4 w-4" />}
                  label="设定工坊"
                />
                <NavItem
                  to={`/projects/${projectId}/timeline`}
                  icon={<Clock className="h-4 w-4" />}
                  label="时间线"
                />
                <NavItem
                  to={`/projects/${projectId}/threads`}
                  icon={<GitBranch className="h-4 w-4" />}
                  label="线索板"
                />
              </div>
            </div>
          ) : null}

          <div className="mt-6 rounded-lg border border-zinc-900 bg-zinc-950/40 p-3 text-xs text-zinc-400">
            建议先在设置里配置模型，再开始自动连载。
          </div>
        </aside>

        <main className="p-6">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <div className="text-xs uppercase tracking-[0.22em] text-zinc-500">
                Workspace
              </div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
                {title || '控制台'}
              </div>
            </div>
            <div className="flex items-center gap-2">{right}</div>
          </div>
          {children}
        </main>
      </div>
    </div>
  )
}

