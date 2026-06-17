import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api, type Job, type Project } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

export default function Home() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState<Project[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [genre, setGenre] = useState('玄幻')
  const [targetTotalWords, setTargetTotalWords] = useState(20000000)
  const [styleGuide, setStyleGuide] = useState(
    '中文；节奏快；多对话少说教；每章结尾留钩子；避免重复口癖；不要出现"作为AI"。',
  )

  const canCreate = useMemo(
    () => Boolean(title.trim() && genre.trim() && styleGuide.trim() && targetTotalWords > 0),
    [title, genre, styleGuide, targetTotalWords],
  )

  async function refresh() {
    setLoading(true)
    setError(null)
    const [pRes, jRes] = await Promise.all([
      api.getProjects(),
      api.getJobs({ limit: 100 }),
    ])
    if (pRes.success === false) { setError(pRes.error) }
    else { setProjects(pRes.data) }
    if (jRes.success === false) { setError(jRes.error) }
    else { setJobs(jRes.data) }
    setLoading(false)
  }

  async function create() {
    if (!canCreate) return
    setLoading(true)
    setError(null)
    const res = await api.createProject({
      title: title.trim(),
      genre: genre.trim(),
      styleGuide: styleGuide.trim(),
      targetTotalWords,
    })
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setTitle('')
    await refresh()
    navigate(`/projects/${res.data.id}`)
  }

  useEffect(() => { refresh() }, [])

  const running = jobs.filter((j) => j.status === 'running').length
  const queued = jobs.filter((j) => j.status === 'queued').length
  const failed = jobs.filter((j) => j.status === 'failed')
  const recentFailed = failed.slice(0, 5)

  return (
    <AppShell
      title="仪表盘"
      right={
        <Button variant="secondary" onClick={refresh} disabled={loading}>刷新</Button>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">{error}</div>
      ) : null}

      {/* 队列概览 */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-4 py-3">
          <div className="text-xs text-zinc-500">运行中</div>
          <div className="mt-1 text-2xl font-semibold text-blue-400">{running}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-4 py-3">
          <div className="text-xs text-zinc-500">等待中</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-400">{queued}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-4 py-3">
          <div className="text-xs text-zinc-500">失败</div>
          <div className={`mt-1 text-2xl font-semibold ${failed.length > 0 ? 'text-red-400' : 'text-zinc-400'}`}>{failed.length}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-4 py-3">
          <div className="text-xs text-zinc-500">总项目</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-100">{projects.length}</div>
        </div>
      </div>

      {/* 近期失败任务 */}
      {recentFailed.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>近期失败</CardTitle>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-900/60 text-xs text-red-200">{failed.length}</span>
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {recentFailed.map((j) => (
                <div key={j.id} className="flex items-start gap-3 rounded-md border border-red-900/30 bg-red-950/20 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-zinc-100">{j.type}</div>
                    {j.error_message ? (
                      <div className="mt-0.5 truncate text-xs text-red-300">{j.error_message}</div>
                    ) : null}
                    <div className="mt-0.5 text-xs text-zinc-600">{new Date(j.created_at).toLocaleString()}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => api.retryJob(j.id).then(refresh)} disabled={loading}>重试</Button>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>项目</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">每个项目包含设定库、章节、任务队列与导出资产。</div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3">
              {projects.map((p) => {
                const wordCount = p.word_count || 0
                const percent = Math.min(100, Math.round((wordCount / p.target_total_words) * 100))
                return (
                  <button
                    key={p.id}
                    className="group flex flex-col w-full gap-2 rounded-lg border border-zinc-900 bg-zinc-950/40 px-4 py-3 text-left transition hover:bg-zinc-950 hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                    onClick={() => navigate(`/projects/${p.id}`)}
                  >
                    <div className="flex w-full items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-zinc-50">{p.title}</div>
                        <div className="mt-1 text-xs text-zinc-500">{p.genre}</div>
                      </div>
                      <div className="text-xs text-zinc-500 group-hover:text-zinc-300">打开</div>
                    </div>
                    <div className="w-full">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>进度: {wordCount.toLocaleString()} / {p.target_total_words.toLocaleString()} 字</span>
                        <span>{percent}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </button>
                )
              })}
              {!projects.length ? (
                <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-6 text-sm text-zinc-500">还没有项目。先在右侧创建一个项目。</div>
              ) : null}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>新建项目</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">先用一个简短的风格说明跑通流程，后续再逐步细化设定。</div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3">
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">标题</div>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">题材</div>
                <Input value={genre} onChange={(e) => setGenre(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">目标总字数</div>
                <Input type="number" value={targetTotalWords} onChange={(e) => setTargetTotalWords(Number(e.target.value))} />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">文风/禁写规则</div>
                <Textarea value={styleGuide} onChange={(e) => setStyleGuide(e.target.value)} />
              </div>
              <Button onClick={create} disabled={!canCreate || loading}>创建并进入</Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </AppShell>
  )
}
