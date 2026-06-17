import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import { api, type Chapter, type Job, type Project, type ChapterVersion } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

export default function ProjectPage() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastJobId, setLastJobId] = useState<string | null>(null)
  
  // Custom states
  const [tokenStats, setTokenStats] = useState<any | null>(null)
  const [collapsedVolumes, setCollapsedVolumes] = useState<Record<number, boolean>>({})
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; chapter: Chapter } | null>(null)

  // Rollback Modal State
  const [rollbackChapter, setRollbackChapter] = useState<Chapter | null>(null)
  const [chapterVersions, setChapterVersions] = useState<ChapterVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [loadingVersions, setLoadingVersions] = useState(false)

  // Export state
  const [showExport, setShowExport] = useState(false)
  const [volFrom, setVolFrom] = useState('')
  const [volTo, setVolTo] = useState('')
  const [chFrom, setChFrom] = useState('')
  const [chTo, setChTo] = useState('')
  const [exporting, setExporting] = useState(false)

  const safeProjectId = useMemo(() => projectId || '', [projectId])

  async function refresh() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)
    const [p, c, j, ts] = await Promise.all([
      api.getProject(safeProjectId),
      api.getChapters(safeProjectId),
      api.getJobs({ projectId: safeProjectId, limit: 20 }),
      api.getProjectTokenStats(safeProjectId),
    ])
    if (p.success === false) { setError(p.error); setLoading(false); return }
    if (c.success === false) { setError(c.error); setLoading(false); return }
    setProject(p.data)
    setChapters(c.data)
    if (j.success !== false) setJobs(j.data)
    if (ts.success !== false) setTokenStats(ts.data)
    setLoading(false)
  }

  async function generateNext() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)
    const res = await api.generateNextChapter(safeProjectId)
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setLastJobId(res.data.jobId)
    await refresh()
  }

  async function planSeries() {
    if (!safeProjectId) return
    setLoading(true)
    const res = await api.planSeries(safeProjectId)
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setLastJobId(res.data.jobId)
    await refresh()
  }

  async function planChapter() {
    if (!safeProjectId) return
    setLoading(true)
    const res = await api.planChapter(safeProjectId)
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setLastJobId(res.data.jobId)
    await refresh()
  }

  async function doExport() {
    if (!safeProjectId || !project) return
    setExporting(true)
    const params = new URLSearchParams()
    if (volFrom) params.set('volumeFrom', volFrom)
    if (volTo) params.set('volumeTo', volTo)
    if (chFrom) params.set('chapterFrom', chFrom)
    if (chTo) params.set('chapterTo', chTo)
    const url = `/api/projects/${safeProjectId}/export?${params.toString()}`
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${project.title}_导出.md`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(a.href)
    } catch (e) {
      setError('导出失败')
    }
    setExporting(false)
  }

  // Lock and Rollback triggers
  async function handleLock(chapterId: string) {
    setLoading(true)
    await api.lockChapter(chapterId)
    setContextMenu(null)
    await refresh()
  }

  async function openRollbackModal(ch: Chapter) {
    setRollbackChapter(ch)
    setContextMenu(null)
    setSelectedVersionId(null)
    setLoadingVersions(true)
    const res = await api.getChapterVersions(ch.id)
    if (res.success) {
      setChapterVersions(res.data)
      setSelectedVersionId(res.data[0]?.id || null)
    } else {
      setError((res as any).error)
    }
    setLoadingVersions(false)
  }

  async function handleRollbackConfirm() {
    if (!rollbackChapter || !selectedVersionId) return
    setLoading(true)
    const res = await api.rollbackChapter(rollbackChapter.id, selectedVersionId)
    if (res.success === false) {
      setError(res.error)
    } else {
      setRollbackChapter(null)
      await refresh()
    }
    setLoading(false)
  }

  // Setup click listener to close context menu
  useEffect(() => {
    const handleGlobalClick = () => setContextMenu(null)
    window.addEventListener('click', handleGlobalClick)
    return () => window.removeEventListener('click', handleGlobalClick)
  }, [])

  useEffect(() => { refresh() }, [safeProjectId])

  const runningJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued')
  const failedJobs = jobs.filter((j) => j.status === 'failed')

  const statusColor = (s: string) =>
    s === 'published' ? 'text-green-400 bg-green-500/10' :
    s === 'locked' ? 'text-amber-400 bg-amber-500/10' :
    s === 'qc' ? 'text-blue-400 bg-blue-500/10' :
    s === 'draft' ? 'text-zinc-400 bg-zinc-500/10' : 'text-zinc-500 bg-zinc-500/5'

  // Volume grouping memo
  const volumes = useMemo(() => {
    const groups: Record<number, Chapter[]> = {}
    for (const ch of chapters) {
      if (!groups[ch.volume_no]) groups[ch.volume_no] = []
      groups[ch.volume_no].push(ch)
    }
    return Object.keys(groups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((volNo) => ({
        volumeNo: volNo,
        chapters: groups[volNo].sort((a, b) => a.chapter_no - b.chapter_no),
        wordCount: groups[volNo].reduce((acc, ch) => acc + (ch.word_count || 0), 0)
      }))
  }, [chapters])

  // Circular progress calculations
  const progressRing = useMemo(() => {
    if (!project) return { percent: 0, offset: 314 }
    const total = project.word_count || 0
    const target = project.target_total_words || 1
    const percent = Math.min(100, Math.round((total / target) * 100))
    const radius = 50
    const circumference = 2 * Math.PI * radius
    const offset = circumference - (percent / 100) * circumference
    return { percent, offset, circumference }
  }, [project])

  return (
    <AppShell
      title={project ? project.title : '项目'}
      right={
        <>
          <Button variant="secondary" onClick={refresh} disabled={loading}>刷新</Button>
          <Button variant="secondary" onClick={() => navigate(`/projects/${safeProjectId}/bible`)}>设定库</Button>
          <Button variant="secondary" onClick={() => setShowExport(!showExport)}>导出</Button>
          <Button onClick={planSeries} disabled={loading}>规划系列</Button>
          <Button onClick={planChapter} disabled={loading}>规划章节</Button>
          <Button onClick={generateNext} disabled={loading}>生成下一章</Button>
        </>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">{error}</div>
      ) : null}

      {lastJobId ? (
        <div className="mb-4 rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-2 text-sm text-zinc-300">
          已提交任务 {lastJobId}，到"任务队列"查看进度。
        </div>
      ) : null}

      {/* 导出面板 */}
      {showExport ? (
        <Card className="mb-6">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>导出 Markdown</CardTitle>
              <Button size="sm" variant="ghost" onClick={() => setShowExport(false)}>收起</Button>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">起始卷</div>
                <Input type="number" value={volFrom} onChange={(e) => setVolFrom(e.target.value)} placeholder="1" />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">截止卷</div>
                <Input type="number" value={volTo} onChange={(e) => setVolTo(e.target.value)} placeholder="全部" />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">起始章</div>
                <Input type="number" value={chFrom} onChange={(e) => setChFrom(e.target.value)} placeholder="1" />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">截止章</div>
                <Input type="number" value={chTo} onChange={(e) => setChTo(e.target.value)} placeholder="全部" />
              </div>
              <div className="flex items-end">
                <Button onClick={doExport} disabled={exporting}>下载 .md</Button>
              </div>
            </div>
            <div className="mt-2 text-xs text-zinc-500">
              导出手动发布（published）版本的章节正文，留空则导出全部。
            </div>
          </CardBody>
        </Card>
      ) : null}

      {/* 统计面板 */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
          <div className="text-xs text-zinc-500">当前字数</div>
          <div className="mt-1 text-xl font-semibold text-zinc-100">{(project?.word_count || 0).toLocaleString()}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
          <div className="text-xs text-zinc-500">总章节数</div>
          <div className="mt-1 text-xl font-semibold text-zinc-100">{chapters.length}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
          <div className="text-xs text-zinc-500">运行/排队任务</div>
          <div className="mt-1 text-xl font-semibold text-blue-400">{runningJobs.length}</div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
          <div className="text-xs text-zinc-500">今日 LLM 费用</div>
          <div className="mt-1 text-xl font-semibold text-emerald-400">
            ${Number(tokenStats?.daily?.daily_cost_usd || 0).toFixed(4)}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
          <div className="text-xs text-zinc-500">累计 LLM 费用</div>
          <div className="mt-1 text-xl font-semibold text-teal-400">
            ${Number(tokenStats?.total?.cost_usd || 0).toFixed(4)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_0.7fr]">
        {/* 左侧可折叠章节列表 */}
        <Card>
          <CardHeader>
            <CardTitle>卷章结构 (右键操作章节)</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3">
              {volumes.map((v) => {
                const isCollapsed = collapsedVolumes[v.volumeNo]
                return (
                  <div key={v.volumeNo} className="rounded-lg border border-zinc-900 bg-zinc-950/20 overflow-hidden">
                    <button
                      className="flex w-full items-center justify-between bg-zinc-950/60 px-4 py-2 text-left hover:bg-zinc-950 transition"
                      onClick={() => setCollapsedVolumes(prev => ({ ...prev, [v.volumeNo]: !prev[v.volumeNo] }))}
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
                        <span className="text-xs text-zinc-500">{isCollapsed ? '▶' : '▼'}</span>
                        <span>第 {v.volumeNo} 卷</span>
                        <span className="text-xs font-normal text-zinc-500">({v.chapters.length} 章 · {v.wordCount.toLocaleString()} 字)</span>
                      </div>
                    </button>
                    
                    {!isCollapsed && (
                      <div className="divide-y divide-zinc-900 p-2 space-y-1">
                        {v.chapters.map((ch) => (
                          <div
                            key={ch.id}
                            className="group flex items-center justify-between rounded-md px-3 py-2 hover:bg-zinc-950/40 transition"
                            onContextMenu={(e) => {
                              e.preventDefault()
                              setContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                chapter: ch
                              })
                            }}
                          >
                            <button
                              className="flex-1 text-left min-w-0"
                              onClick={() => navigate(`/projects/${safeProjectId}/chapters/${ch.id}`)}
                            >
                              <div className="truncate text-sm font-medium text-zinc-100 group-hover:text-zinc-50">
                                第 {ch.chapter_no} 章: {ch.title}
                              </div>
                              <div className="text-[11px] text-zinc-500 mt-0.5">
                                字数: {(ch.word_count || 0).toLocaleString()} 字
                              </div>
                            </button>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${statusColor(ch.status)}`}>
                              {ch.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              
              {!chapters.length ? (
                <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-6 text-sm text-zinc-500 text-center">
                  还没有章节。先"规划系列"或"生成下一章"开始。
                </div>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {/* 右侧项目配置与进度圆环 */}
        <div className="space-y-6">
          {/* 进度圆环卡片 */}
          <Card>
            <CardHeader>
              <CardTitle>写作进度</CardTitle>
            </CardHeader>
            <CardBody className="flex flex-col items-center justify-center py-6">
              <div className="relative flex items-center justify-center">
                <svg className="h-32 w-32 -rotate-90">
                  {/* Background track */}
                  <circle
                    cx="64"
                    cy="64"
                    r="50"
                    stroke="#18181b"
                    strokeWidth="8"
                    fill="transparent"
                  />
                  {/* Indicator */}
                  <circle
                    cx="64"
                    cy="64"
                    r="50"
                    stroke="url(#progressGradient)"
                    strokeWidth="8"
                    fill="transparent"
                    strokeDasharray={progressRing.circumference}
                    strokeDashoffset={progressRing.offset}
                    strokeLinecap="round"
                    className="transition-all duration-500 ease-out"
                  />
                  <defs>
                    <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#14b8a6" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold text-zinc-100">{progressRing.percent}%</span>
                  <span className="text-[10px] text-zinc-500">已达标</span>
                </div>
              </div>
              
              <div className="mt-4 w-full text-center space-y-1">
                <div className="text-xs text-zinc-400">
                  字数统计: <span className="font-semibold text-zinc-200">{(project?.word_count || 0).toLocaleString()}</span> / {project?.target_total_words.toLocaleString()} 字
                </div>
                <p className="text-[11px] text-zinc-500">
                  距离目标还差 {Math.max(0, (project?.target_total_words || 0) - (project?.word_count || 0)).toLocaleString()} 字
                </p>
              </div>
            </CardBody>
          </Card>

          {/* 项目配置 */}
          <Card>
            <CardHeader>
              <CardTitle>项目配置</CardTitle>
            </CardHeader>
            <CardBody>
              {project ? (
                <div className="grid gap-3 text-sm">
                  <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                    <div className="text-xs text-zinc-500">题材</div>
                    <div className="mt-1 text-zinc-100">{project.genre}</div>
                  </div>
                  <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                    <div className="text-xs text-zinc-500">目标总字数</div>
                    <div className="mt-1 text-zinc-100">{project.target_total_words.toLocaleString()}</div>
                  </div>
                  <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                    <div className="text-xs text-zinc-500">文风/禁写规则</div>
                    <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">{project.style_guide}</div>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-zinc-500">加载中…</div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* 右键上下文菜单 */}
      {contextMenu && (
        <div
          className="fixed z-50 min-w-[140px] rounded-lg border border-zinc-800 bg-zinc-950/95 py-1 shadow-2xl backdrop-blur-sm"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="flex w-full items-center px-4 py-2 text-left text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-50 transition"
            onClick={() => handleLock(contextMenu.chapter.id)}
            disabled={contextMenu.chapter.status === 'locked'}
          >
            锁定章节
          </button>
          <button
            className="flex w-full items-center px-4 py-2 text-left text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-50 transition border-t border-zinc-900"
            onClick={() => openRollbackModal(contextMenu.chapter)}
          >
            回滚到此前的版本
          </button>
        </div>
      )}

      {/* 回滚版本选择弹窗 */}
      {rollbackChapter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-zinc-50">回滚章节: {rollbackChapter.title}</h3>
            <p className="mt-1 text-xs text-zinc-500">选择要恢复的历史版本。回滚操作会基于所选版本的内容，自动生成一个新版本并设置为发布态。</p>
            
            <div className="mt-4 max-h-60 overflow-y-auto space-y-2 pr-1">
              {loadingVersions ? (
                <div className="text-center text-xs text-zinc-500 py-4">正在载入历史版本...</div>
              ) : chapterVersions.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setSelectedVersionId(v.id)}
                  className={`flex w-full flex-col gap-1 rounded-md border p-3 text-left transition ${
                    selectedVersionId === v.id
                      ? 'border-emerald-500 bg-emerald-950/10'
                      : 'border-zinc-900 bg-zinc-950/40 hover:bg-zinc-900/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-100">v{v.version_no} · {v.source}</span>
                    <span className="text-zinc-500">{new Date(v.created_at).toLocaleString()}</span>
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">字数: {(v.word_count || 0).toLocaleString()} 字</div>
                </button>
              ))}
              {!loadingVersions && !chapterVersions.length && (
                <div className="text-center text-xs text-zinc-500 py-4">暂无历史版本</div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-zinc-900 pt-4">
              <Button variant="secondary" size="sm" onClick={() => setRollbackChapter(null)}>取消</Button>
              <Button size="sm" onClick={handleRollbackConfirm} disabled={!selectedVersionId || loading}>确定回滚</Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  )
}
