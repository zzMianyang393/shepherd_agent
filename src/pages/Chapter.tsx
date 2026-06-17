import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { api, type Chapter, type ChapterVersion, type BibleEntity } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'

// Line-by-line LCS Diff Algorithm
function diffLines(oldText: string, newText: string) {
  const oldLines = oldText ? oldText.split('\n') : []
  const newLines = newText ? newText.split('\n') : []

  const dp: number[][] = Array(oldLines.length + 1)
    .fill(0)
    .map(() => Array(newLines.length + 1).fill(0))

  for (let i = 1; i <= oldLines.length; i++) {
    for (let j = 1; j <= newLines.length; j++) {
      if (oldLines[i - 1] === newLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1])
      }
    }
  }

  const result: { type: 'added' | 'removed' | 'unchanged'; line: string }[] = []
  let i = oldLines.length
  let j = newLines.length

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      result.unshift({ type: 'unchanged', line: oldLines[i - 1] })
      i--
      j--
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.unshift({ type: 'added', line: newLines[j - 1] })
      j--
    } else {
      result.unshift({ type: 'removed', line: oldLines[i - 1] })
      i--
    }
  }
  return result
}

export default function ChapterPage() {
  const { projectId, chapterId } = useParams()
  const navigate = useNavigate()
  const safeChapterId = useMemo(() => chapterId || '', [chapterId])
  const safeProjectId = useMemo(() => projectId || '', [projectId])

  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [versions, setVersions] = useState<ChapterVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [content, setContent] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [jobHint, setJobHint] = useState<string | null>(null)

  // Custom tabs and views
  const [activeTab, setActiveTab] = useState<'text' | 'diff' | 'qc'>('text')
  const [viewMode, setViewMode] = useState<'plain' | 'segmented'>('plain')
  const [entities, setEntities] = useState<BibleEntity[]>([])
  
  // Collapsed status for segmented scenes
  const [collapsedScenes, setCollapsedScenes] = useState<Record<number, boolean>>({})

  // Version Diff state
  const [diffBaseId, setDiffBaseId] = useState<string>('')
  const [diffTargetId, setDiffTargetId] = useState<string>('')
  const [diffBaseContent, setDiffBaseContent] = useState('')
  const [diffTargetContent, setDiffTargetContent] = useState('')
  const [loadingDiff, setLoadingDiff] = useState(false)

  // QC state
  const [qcReport, setQcReport] = useState<any | null>(null)
  const [loadingQc, setLoadingQc] = useState(false)

  async function refresh() {
    if (!safeChapterId) return
    setLoading(true)
    setError(null)
    setJobHint(null)

    const [c, v, entRes] = await Promise.all([
      api.getChapter(safeChapterId),
      api.getChapterVersions(safeChapterId),
      api.getBibleEntities(safeProjectId),
    ])

    if (c.success === false) { setError(c.error); setLoading(false); return }
    if (v.success === false) { setError(v.error); setLoading(false); return }

    setChapter(c.data)
    setVersions(v.data)
    if (entRes.success) setEntities(entRes.data)

    const prefer = selectedVersionId || c.data.published_version_id || v.data[0]?.id || null
    setSelectedVersionId(prefer)

    // Setup default diff parameters
    if (v.data.length >= 2) {
      setDiffBaseId(v.data[1].id)
      setDiffTargetId(v.data[0].id)
    } else if (v.data.length === 1) {
      setDiffBaseId(v.data[0].id)
      setDiffTargetId(v.data[0].id)
    }

    if (prefer) {
      const ct = await api.getChapterContent(safeChapterId, prefer)
      if (ct.success) setContent(ct.data.content)
      else setContent('')
    } else {
      setContent('')
    }
    setLoading(false)
  }

  async function lock() {
    if (!safeChapterId) return
    setLoading(true)
    await api.lockChapter(safeChapterId)
    await refresh()
  }

  async function rollback(versionId: string) {
    if (!safeChapterId) return
    setLoading(true)
    const res = await api.rollbackChapter(safeChapterId, versionId)
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setSelectedVersionId(res.data.versionId)
    await refresh()
  }

  async function runJob(fn: () => Promise<any>, label: string) {
    setLoading(true)
    setError(null)
    const res = await fn()
    if (res.success === false) { setError(res.error); setLoading(false); return }
    setJobHint(`${label} 任务 ${res.data.jobId} 已提交`)
    setLoading(false)
  }

  // Fetch QC report
  async function fetchQcReport() {
    setLoadingQc(true)
    setQcReport(null)
    const jobsRes = await api.getJobs({ projectId: safeProjectId, type: 'qc_chapter', status: 'succeeded', limit: 100 })
    if (jobsRes.success) {
      const chapterQcJobs = jobsRes.data.filter(j => j.chapter_id === safeChapterId)
      if (chapterQcJobs.length > 0) {
        const reportRes = await api.getJobOutput(chapterQcJobs[0].id)
        if (reportRes.success) {
          setQcReport({
            report: reportRes.data,
            job: chapterQcJobs[0]
          })
        }
      }
    }
    setLoadingQc(false)
  }

  // Fetch diff contents
  async function fetchDiffContents() {
    if (!diffBaseId || !diffTargetId) return
    setLoadingDiff(true)
    const [base, target] = await Promise.all([
      api.getChapterContent(safeChapterId, diffBaseId),
      api.getChapterContent(safeChapterId, diffTargetId)
    ])
    if (base.success) setDiffBaseContent(base.data.content)
    if (target.success) setDiffTargetContent(target.data.content)
    setLoadingDiff(false)
  }

  // Linkify settings references
  const renderLinkifiedContent = (text: string) => {
    if (!text) return '暂无内容'
    if (!entities.length) return text

    // Sort entities by length descending to match longest first
    const sorted = [...entities].sort((a, b) => b.name.length - a.name.length)
    const names = sorted.map(e => e.name.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')) // escape regex
    const regex = new RegExp(`(${names.join('|')})`, 'g')

    const parts = text.split(regex)
    return parts.map((part, index) => {
      const ent = sorted.find(e => e.name === part)
      if (ent) {
        return (
          <span
            key={index}
            onClick={() => navigate(`/projects/${safeProjectId}/bible?q=${encodeURIComponent(ent.name)}&type=${ent.type}`)}
            className="cursor-pointer border-b border-dashed border-blue-400 font-semibold text-blue-400 hover:text-blue-300"
            title={`设定库: ${ent.name} (${ent.type})`}
          >
            {part}
          </span>
        )
      }
      return part
    })
  }

  // Segment parser for Collapsible scenes
  const scenes = useMemo(() => {
    if (!content) return []
    const lines = content.split('\n')
    const parsed: { title: string; lines: string[] }[] = []
    let current = { title: '正文', lines: [] as string[] }

    for (const line of lines) {
      const isHeading =
        line.startsWith('#') ||
        /^第[一二三四五六七八九十百]+场/.test(line) ||
        /^场景[1-9一二三四五]/.test(line) ||
        line.startsWith('===') ||
        (line.startsWith('**') && line.endsWith('**') && line.length < 50)
        
      if (isHeading) {
        if (current.lines.length > 0 || current.title !== '正文') {
          parsed.push(current)
        }
        current = { title: line.replace(/[#*'=]/g, '').trim(), lines: [] }
      } else {
        current.lines.push(line)
      }
    }
    parsed.push(current)
    return parsed
  }, [content])

  // Version comparisons
  const diffItems = useMemo(() => {
    return diffLines(diffBaseContent, diffTargetContent)
  }, [diffBaseContent, diffTargetContent])

  useEffect(() => { refresh() }, [safeChapterId])

  useEffect(() => {
    if (activeTab === 'qc') fetchQcReport()
    if (activeTab === 'diff') fetchDiffContents()
  }, [activeTab, diffBaseId, diffTargetId])

  return (
    <AppShell
      title={chapter ? chapter.title : '章节'}
      right={
        <>
          <Button variant="secondary" onClick={refresh} disabled={loading}>刷新</Button>
          <Button variant="secondary" onClick={() => navigate(`/projects/${safeProjectId}`)}>返回项目</Button>
          <Button variant="danger" onClick={lock} disabled={loading || chapter?.status === 'locked'}>锁定</Button>
        </>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">{error}</div>
      ) : null}

      {jobHint ? (
        <div className="mb-4 rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-2 text-sm text-zinc-300">{jobHint}</div>
      ) : null}

      {/* 工作流操作栏 */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.qcChapter(safeChapterId), '质检')}>开始质检</Button>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.fixChapter(safeChapterId, qcReport?.job?.output_ref), '一键修复')}>智能修复</Button>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.extractCanon(safeChapterId), '提取')}>提取设定</Button>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.summarizeChapter(safeChapterId), '生成总结')}>智能总结</Button>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.embedChapter(safeChapterId), '向量化')}>向量入库</Button>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => runJob(() => api.publishChapter(safeChapterId), '发布')}>发布新版</Button>
      </div>

      {/* 选项卡 */}
      <div className="mb-4 flex border-b border-zinc-900 gap-4">
        {[
          { k: 'text', label: '正文阅读' },
          { k: 'diff', label: '版本对比' },
          { k: 'qc', label: '质检报告' },
        ].map(t => (
          <button
            key={t.k}
            onClick={() => setActiveTab(t.k as any)}
            className={`pb-2 text-sm font-semibold transition ${
              activeTab === t.k
                ? 'border-b-2 border-emerald-500 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.7fr_1.3fr]">
        {/* 左侧版本卡片列表 */}
        <Card>
          <CardHeader>
            <CardTitle>历史版本列表</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid gap-2 max-h-[500px] overflow-y-auto pr-1">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className={v.id === selectedVersionId ? 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2' : 'rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2'}
                >
                  <button
                    className="w-full text-left"
                    onClick={async () => {
                      setSelectedVersionId(v.id)
                      const ct = await api.getChapterContent(safeChapterId, v.id)
                      if (ct.success) setContent(ct.data.content)
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-zinc-100">v{v.version_no} · {v.source}</div>
                      <div className="text-[10px] text-zinc-500">{new Date(v.created_at).toLocaleString()}</div>
                    </div>
                    <div className="text-xs text-zinc-400 mt-1">字数: {(v.word_count || 0).toLocaleString()} 字</div>
                  </button>
                  <div className="mt-2 flex justify-end gap-2 border-t border-zinc-900/60 pt-2">
                    <Button size="sm" variant="secondary" className="text-[10px]" onClick={() => rollback(v.id)} disabled={loading || chapter?.status === 'locked'}>回滚到此版本</Button>
                  </div>
                </div>
              ))}
              {!versions.length ? (
                <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-6 text-sm text-zinc-500 text-center">暂无版本。</div>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {/* 右侧核心面板 */}
        <div className="min-w-0">
          {/* TAB 1: 正文阅读 */}
          {activeTab === 'text' && (
            <Card>
              <CardHeader className="flex justify-between items-center py-3">
                <CardTitle>正文阅读 ({selectedVersionId ? `v${versions.find(v => v.id === selectedVersionId)?.version_no}` : '无版本'})</CardTitle>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={viewMode === 'plain' ? 'primary' : 'secondary'}
                    onClick={() => setViewMode('plain')}
                  >
                    整篇视图
                  </Button>
                  <Button
                    size="sm"
                    variant={viewMode === 'segmented' ? 'primary' : 'secondary'}
                    onClick={() => setViewMode('segmented')}
                  >
                    分场景视图
                  </Button>
                </div>
              </CardHeader>
              <CardBody>
                {viewMode === 'plain' ? (
                  <div className="rounded-lg border border-zinc-900 bg-zinc-950/50 p-4 min-h-[400px]">
                    <pre className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200 font-sans">
                      {renderLinkifiedContent(content)}
                    </pre>
                  </div>
                ) : (
                  <div className="space-y-3 min-h-[400px]">
                    {scenes.map((scene, idx) => {
                      const isCollapsed = collapsedScenes[idx]
                      return (
                        <div key={idx} className="rounded-lg border border-zinc-900 bg-zinc-950/30 overflow-hidden">
                          <button
                            className="flex w-full items-center justify-between bg-zinc-950/60 px-4 py-2 text-left hover:bg-zinc-950 transition"
                            onClick={() => setCollapsedScenes(prev => ({ ...prev, [idx]: !prev[idx] }))}
                          >
                            <span className="text-sm font-semibold text-zinc-300">
                              {isCollapsed ? '▶' : '▼'} {scene.title}
                            </span>
                          </button>
                          
                          {!isCollapsed && (
                            <div className="p-4 bg-zinc-950/10">
                              <pre className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200 font-sans">
                                {renderLinkifiedContent(scene.lines.join('\n'))}
                              </pre>
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {!scenes.length && (
                      <div className="text-center text-xs text-zinc-500 py-12">暂无正文</div>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          {/* TAB 2: 版本对比 */}
          {activeTab === 'diff' && (
            <Card>
              <CardHeader className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <CardTitle>版本对比 (Diff)</CardTitle>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-zinc-500">基准版本:</span>
                    <select
                      value={diffBaseId}
                      onChange={(e) => setDiffBaseId(e.target.value)}
                      className="h-8 rounded border border-zinc-850 bg-zinc-950 text-zinc-300 px-2"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>v{v.version_no} ({v.source})</option>
                      ))}
                    </select>

                    <span className="text-zinc-500 ml-2">对比版本:</span>
                    <select
                      value={diffTargetId}
                      onChange={(e) => setDiffTargetId(e.target.value)}
                      className="h-8 rounded border border-zinc-850 bg-zinc-950 text-zinc-300 px-2"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>v{v.version_no} ({v.source})</option>
                      ))}
                    </select>
                  </div>
                </div>
              </CardHeader>
              <CardBody>
                {loadingDiff ? (
                  <div className="text-center text-xs text-zinc-500 py-12">计算差异中...</div>
                ) : (
                  <div className="rounded-lg border border-zinc-900 bg-zinc-950/50 p-4 font-mono text-xs space-y-0.5 max-h-[500px] overflow-y-auto">
                    {diffItems.map((item, idx) => (
                      <div
                        key={idx}
                        className={`px-2 py-0.5 rounded ${
                          item.type === 'added'
                            ? 'bg-green-950/30 text-green-300 border-l-2 border-green-500 pl-1.5'
                            : item.type === 'removed'
                              ? 'bg-red-950/30 text-red-300 line-through border-l-2 border-red-500 pl-1.5'
                              : 'text-zinc-400'
                        }`}
                      >
                        {item.type === 'added' ? '+ ' : item.type === 'removed' ? '- ' : '  '}
                        {item.line || ' '}
                      </div>
                    ))}
                    {!diffItems.length && (
                      <div className="text-center text-xs text-zinc-500 py-12">未检测到版本内容差异</div>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          {/* TAB 3: 质检报告 */}
          {activeTab === 'qc' && (
            <Card>
              <CardHeader className="py-3">
                <div className="flex items-center justify-between">
                  <CardTitle>AI 质检分析</CardTitle>
                  <Button size="sm" variant="secondary" onClick={fetchQcReport} disabled={loadingQc}>
                    刷新报告
                  </Button>
                </div>
              </CardHeader>
              <CardBody>
                {loadingQc ? (
                  <div className="text-center text-xs text-zinc-500 py-12">加载中...</div>
                ) : qcReport ? (
                  <div className="space-y-6">
                    {/* Severity statistics */}
                    <div className="grid grid-cols-3 gap-4">
                      {['high', 'medium', 'low'].map(sev => {
                        const count = qcReport.report.issues?.filter((i: any) => i.severity === sev).length || 0
                        const sevColor =
                          sev === 'high' ? 'text-red-400 border-red-900/60 bg-red-950/10' :
                          sev === 'medium' ? 'text-amber-400 border-amber-900/60 bg-amber-950/10' :
                          'text-zinc-400 border-zinc-800 bg-zinc-900/10'
                        return (
                          <div key={sev} className={`border rounded px-4 py-3 text-center ${sevColor}`}>
                            <div className="text-[10px] uppercase tracking-wider font-semibold">
                              {sev === 'high' ? '高风险' : sev === 'medium' ? '中风险' : '低建议'}
                            </div>
                            <div className="mt-1 text-2xl font-bold">{count}</div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Detailed Issues */}
                    <div>
                      <h4 className="text-xs font-semibold text-zinc-300 mb-2">问题排查明细</h4>
                      <div className="space-y-2">
                        {qcReport.report.issues?.map((issue: any, idx: number) => (
                          <div key={idx} className="flex gap-3 rounded-lg border border-zinc-900 bg-zinc-950/20 p-3">
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded h-fit shrink-0 ${
                              issue.severity === 'high' ? 'bg-red-500/10 text-red-400' :
                              issue.severity === 'medium' ? 'bg-amber-500/10 text-amber-400' :
                              'bg-zinc-800 text-zinc-400'
                            }`}>
                              {issue.type} · {issue.severity}
                            </span>
                            
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-xs text-zinc-200">{issue.description}</p>
                              {issue.location && (
                                <div className="text-[10px] text-zinc-500">位置: {issue.location}</div>
                              )}
                            </div>
                          </div>
                        ))}
                        {!qcReport.report.issues?.length && (
                          <div className="text-center text-xs text-zinc-500 py-6">此版本未检测到严重写作问题，表现优异！</div>
                        )}
                      </div>
                    </div>

                    {/* Recommendations */}
                    {qcReport.report.suggestions?.length > 0 && (
                      <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 p-4 space-y-2">
                        <h4 className="text-xs font-semibold text-emerald-400">AI 优化建议</h4>
                        <ul className="list-disc pl-4 text-xs text-zinc-300 space-y-1">
                          {qcReport.report.suggestions.map((sug: string, idx: number) => (
                            <li key={idx}>{sug}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-12 space-y-3">
                    <p className="text-xs text-zinc-500">此章节还没有成功的质检报告。</p>
                    <Button
                      size="sm"
                      onClick={() => runJob(() => api.qcChapter(safeChapterId), '质检')}
                    >
                      立刻运行质检分析
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  )
}
