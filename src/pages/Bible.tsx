import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api, type BibleEntity } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

export default function BiblePage() {
  const { projectId } = useParams()
  const safeProjectId = useMemo(() => projectId || '', [projectId])
  
  const [tab, setTab] = useState<'list' | 'graph'>('list')
  const [items, setItems] = useState<BibleEntity[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Search filter
  const [q, setQ] = useState('')
  const [type, setType] = useState('character')

  // Create/Update
  const [newName, setNewName] = useState('')
  const [newData, setNewData] = useState('{\n  "tags": ["main"]\n}')

  // AI Expansion
  const [focus, setFocus] = useState('补全背景、动机、关系网、口癖/说话风格、禁忌与能力边界')
  const [depth, setDepth] = useState<'light' | 'medium' | 'deep'>('medium')
  const [lastJobId, setLastJobId] = useState<string | null>(null)
  const [expansionOutput, setExpansionOutput] = useState<any | null>(null)
  const [comparingJobId, setComparingJobId] = useState<string | null>(null)

  // History states
  const [showHistory, setShowHistory] = useState(false)
  const [historyItems, setHistoryItems] = useState<any[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  // Graph states
  const [allEntities, setAllEntities] = useState<BibleEntity[]>([])
  const [timelineEvents, setTimelineEvents] = useState<any[]>([])
  const [graphNodes, setGraphNodes] = useState<any[]>([])
  const [graphLinks, setGraphLinks] = useState<any[]>([])
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null)

  const selected = useMemo(
    () => items.find((x) => x.id === selectedId) || null,
    [items, selectedId],
  )

  async function refresh() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)
    const res = await api.getBibleEntities(safeProjectId, { q: q.trim(), type })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setItems(res.data)
    if (res.data.length && !selectedId) {
      setSelectedId(res.data[0].id)
    }
    setLoading(false)
  }

  async function loadGraphData() {
    if (!safeProjectId) return
    setLoading(true)
    const [entRes, evRes] = await Promise.all([
      api.getBibleEntities(safeProjectId), // all
      api.getTimelineEvents(safeProjectId),
    ])
    if (entRes.success) setAllEntities(entRes.data)
    if (evRes.success) setTimelineEvents(evRes.data)
    setLoading(false)
  }

  async function createOrUpdate() {
    if (!safeProjectId || !newName.trim()) return
    setLoading(true)
    setError(null)
    let parsed: any = {}
    try {
      parsed = newData.trim() ? JSON.parse(newData) : {}
    } catch (e) {
      setError('JSON 解析失败')
      setLoading(false)
      return
    }

    const res = await api.upsertBibleEntity(safeProjectId, {
      type,
      name: newName.trim(),
      data: parsed,
    })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setNewName('')
    await refresh()
    setSelectedId(res.data.id)
    if (showHistory) fetchHistory(res.data.id)
  }

  async function expand() {
    if (!selected) return
    setLoading(true)
    setError(null)
    const res = await api.expandBibleEntity(selected.id, { focus, depth, mode: 'merge' })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setLastJobId(res.data.jobId)
    setComparingJobId(res.data.jobId)
    setExpansionOutput(null)
    setLoading(false)
  }

  async function checkExpansionResult() {
    if (!comparingJobId) return
    setLoading(true)
    const res = await api.getJobOutput(comparingJobId)
    if (res.success) {
      setExpansionOutput(res.data)
      setLastJobId(null)
    } else {
      setError('扩写任务还在处理中，或者读取失败。您可以稍后再试。')
    }
    setLoading(false)
  }

  async function adoptExpansion() {
    if (!selected || !comparingJobId) return
    setLoading(true)
    const res = await api.adoptBibleEntity(selected.id, comparingJobId)
    if (res.success === false) {
      setError(res.error)
    } else {
      setExpansionOutput(null)
      setComparingJobId(null)
      await refresh()
      if (showHistory) fetchHistory(selected.id)
    }
    setLoading(false)
  }

  async function fetchHistory(entityId: string) {
    setLoadingHistory(true)
    const res = await api.getBibleEntityHistory(entityId)
    if (res.success) {
      setHistoryItems(res.data)
    }
    setLoadingHistory(false)
  }

  async function restoreHistory(historyId: string) {
    if (!selected) return
    setLoading(true)
    const res = await api.restoreBibleEntityHistory(selected.id, historyId)
    if (res.success) {
      await refresh()
      await fetchHistory(selected.id)
    } else {
      setError((res as any).error)
    }
    setLoading(false)
  }

  // Load history when selected item changes
  useEffect(() => {
    if (selected && showHistory) {
      fetchHistory(selected.id)
    }
  }, [selectedId, showHistory])

  // Sync refresh on safeProjectId or type change
  useEffect(() => {
    refresh()
  }, [safeProjectId, type])

  // Switch tabs
  useEffect(() => {
    if (tab === 'graph') {
      loadGraphData()
    } else {
      refresh()
    }
  }, [tab])

  // spring-relaxation graph logic
  useEffect(() => {
    if (tab !== 'graph' || !allEntities.length) return

    // 1. Build initial nodes
    const nodes = allEntities.map((e, index) => {
      // Circle layout as starting position
      const angle = (index / allEntities.length) * 2 * Math.PI
      return {
        id: e.id,
        name: e.name,
        type: e.type,
        x: 350 + Math.cos(angle) * 160 + (Math.random() - 0.5) * 30,
        y: 250 + Math.sin(angle) * 160 + (Math.random() - 0.5) * 30,
        vx: 0,
        vy: 0,
      }
    })

    // 2. Build links
    const links: { source: string; target: string; label: string }[] = []
    
    for (const e of allEntities) {
      const data = e.data || {}

      if (e.type === 'character') {
        if (data.faction) {
          const target = allEntities.find((t) => t.type === 'faction' && t.name === data.faction)
          if (target) links.push({ source: e.id, target: target.id, label: '所属势力' })
        }
        if (data.location) {
          const target = allEntities.find((t) => t.type === 'location' && t.name === data.location)
          if (target) links.push({ source: e.id, target: target.id, label: '所处地点' })
        }
      } else if (e.type === 'faction') {
        if (data.location) {
          const target = allEntities.find((t) => t.type === 'location' && t.name === data.location)
          if (target) links.push({ source: e.id, target: target.id, label: '总部地点' })
        }
      }

      // Explicit relationships
      if (data.relationships) {
        if (typeof data.relationships === 'object' && !Array.isArray(data.relationships)) {
          for (const key of Object.keys(data.relationships)) {
            const target = allEntities.find((t) => t.name === key)
            if (target) {
              links.push({ source: e.id, target: target.id, label: data.relationships[key] })
            }
          }
        } else if (Array.isArray(data.relationships)) {
          for (const rel of data.relationships) {
            if (rel && typeof rel === 'object') {
              const targetName = rel.to || rel.name
              const relLabel = rel.type || rel.relation
              if (targetName && relLabel) {
                const target = allEntities.find((t) => t.name === targetName)
                if (target) {
                  links.push({ source: e.id, target: target.id, label: relLabel })
                }
              }
            }
          }
        }
      }
    }

    // Add relationship links extracted from canon timeline events
    for (const ev of timelineEvents) {
      if (ev.kind === 'relationship' && ev.diff) {
        const { from, to, type: relType } = ev.diff
        if (from && to && relType) {
          const s = allEntities.find((t) => t.name === from)
          const t = allEntities.find((t) => t.name === to)
          if (s && t) {
            if (!links.some((l) => l.source === s.id && l.target === t.id && l.label === relType)) {
              links.push({ source: s.id, target: t.id, label: relType })
            }
          }
        }
      }
    }

    setGraphLinks(links)

    // Animation Tick loop
    let active = true
    let tick = 0
    
    const animate = () => {
      if (!active || tick > 240) return

      // Repel force
      for (let i = 0; i < nodes.length; i++) {
        const n1 = nodes[i]
        if (n1.id === draggedNodeId) continue
        for (let j = i + 1; j < nodes.length; j++) {
          const n2 = nodes[j]
          const dx = n2.x - n1.x
          const dy = n2.y - n1.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          if (dist < 180) {
            const force = (180 - dist) * 0.04
            const fx = (dx / dist) * force
            const fy = (dy / dist) * force
            n1.vx -= fx
            n1.vy -= fy
            n2.vx += fx
            n2.vy += fy
          }
        }
      }

      // Attract force
      for (const link of links) {
        const s = nodes.find((n) => n.id === link.source)
        const t = nodes.find((n) => n.id === link.target)
        if (s && t) {
          const dx = t.x - s.x
          const dy = t.y - s.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const desired = 130
          const force = (dist - desired) * 0.015
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force
          if (s.id !== draggedNodeId) { s.vx += fx; s.vy += fy }
          if (t.id !== draggedNodeId) { t.vx -= fx; t.vy -= fy }
        }
      }

      // Center gravity
      const cx = 350
      const cy = 250
      for (const n of nodes) {
        if (n.id === draggedNodeId) continue
        n.vx += (cx - n.x) * 0.005
        n.vy += (cy - n.y) * 0.005

        n.x += n.vx
        n.y += n.vy
        n.vx *= 0.8
        n.vy *= 0.8

        // Boundary constraint
        n.x = Math.max(30, Math.min(670, n.x))
        n.y = Math.max(30, Math.min(470, n.y))
      }

      setGraphNodes([...nodes])
      tick++
      requestAnimationFrame(animate)
    }

    requestAnimationFrame(animate)
    return () => { active = false }
  }, [tab, allEntities, timelineEvents, draggedNodeId])

  const nodeColor = (t: string) =>
    t === 'character' ? '#60a5fa' : // blue
    t === 'location' ? '#34d399' :  // emerald
    t === 'faction' ? '#fb7185' :   // rose
    '#a1a1aa'

  return (
    <AppShell
      title="设定库"
      right={
        <div className="flex gap-2">
          <Button
            variant={tab === 'list' ? 'primary' : 'secondary'}
            onClick={() => setTab('list')}
          >
            设定列表
          </Button>
          <Button
            variant={tab === 'graph' ? 'primary' : 'secondary'}
            onClick={() => setTab('graph')}
          >
            关系图谱
          </Button>
          <Button variant="secondary" onClick={refresh} disabled={loading}>
            刷新
          </Button>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      {tab === 'list' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          {/* 左侧设定列表 */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>检索</CardTitle>
                <div className="mt-1 text-xs text-zinc-500">
                  按设定类型和设定名称检索项目。
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <div className="grid gap-3">
                <div className="grid gap-1">
                  <div className="text-xs text-zinc-500">类型</div>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { k: 'character', label: '人物' },
                      { k: 'location', label: '地点' },
                      { k: 'faction', label: '势力' },
                      { k: 'item', label: '物品' },
                    ].map((x) => (
                      <button
                        key={x.k}
                        onClick={() => setType(x.k)}
                        className={
                          x.k === type
                            ? 'h-9 rounded-md border border-zinc-700 bg-zinc-100 text-xs font-medium text-zinc-950'
                            : 'h-9 rounded-md border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:bg-zinc-900'
                        }
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-1">
                  <div className="text-xs text-zinc-500">名称</div>
                  <div className="flex gap-2">
                    <Input value={q} onChange={(e) => setQ(e.target.value)} />
                    <Button variant="secondary" onClick={refresh} disabled={loading}>
                      搜索
                    </Button>
                  </div>
                </div>

                <div className="mt-2 grid gap-2 max-h-[400px] overflow-y-auto pr-1">
                  {items.map((it) => (
                    <button
                      key={it.id}
                      className={
                        it.id === selectedId
                          ? 'flex w-full items-center justify-between rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-left'
                          : 'flex w-full items-center justify-between rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2 text-left hover:bg-zinc-950'
                      }
                      onClick={() => {
                        setSelectedId(it.id)
                        setNewData(JSON.stringify(it.data, null, 2))
                        setNewName(it.name)
                        setExpansionOutput(null)
                        setComparingJobId(null)
                        setLastJobId(null)
                      }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-zinc-50">
                          {it.name}
                        </div>
                        <div className="mt-1 truncate text-xs text-zinc-500">{it.type}</div>
                      </div>
                      <div className="text-xs text-zinc-500">编辑</div>
                    </button>
                  ))}
                  {!items.length ? (
                    <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-6 text-sm text-zinc-500 text-center">
                      暂无记录。可在右侧新建或录入设定。
                    </div>
                  ) : null}
                </div>
              </div>
            </CardBody>
          </Card>

          {/* 右侧设定配置、历史侧栏及扩写对比 */}
          <div className="grid gap-6">
            {/* 对比与采纳面板 (仅在扩写成功后显示) */}
            {comparingJobId && (
              <Card className="border-emerald-800 bg-emerald-950/15">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-emerald-400">AI 扩写对比</CardTitle>
                    <div className="flex gap-2">
                      {expansionOutput ? (
                        <>
                          <Button size="sm" onClick={adoptExpansion}>采纳新设定</Button>
                          <Button size="sm" variant="secondary" onClick={() => { setExpansionOutput(null); setComparingJobId(null) }}>放弃</Button>
                        </>
                      ) : (
                        <Button size="sm" onClick={checkExpansionResult}>获取对比报告</Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardBody>
                  {lastJobId && (
                    <p className="text-xs text-zinc-400">扩写任务已提交，Job ID: {lastJobId}。请等待任务运行结束后，点击右上角【获取对比报告】。</p>
                  )}
                  {expansionOutput && (
                    <div className="grid grid-cols-2 gap-4 text-xs font-mono max-h-80 overflow-y-auto">
                      <div>
                        <div className="text-zinc-400 mb-1 border-b border-zinc-900 pb-1">原有数据 (Original)</div>
                        <pre className="p-2 rounded bg-zinc-950/50 text-zinc-400 whitespace-pre-wrap">{JSON.stringify(expansionOutput.original || {}, null, 2)}</pre>
                      </div>
                      <div>
                        <div className="text-emerald-400 mb-1 border-b border-zinc-900 pb-1">合并扩写 (Merged Output)</div>
                        <pre className="p-2 rounded bg-zinc-950 text-emerald-200 whitespace-pre-wrap">{JSON.stringify(expansionOutput.merged || {}, null, 2)}</pre>
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_auto]">
              {/* 编辑与创建面板 */}
              <Card className="flex-1">
                <CardHeader>
                  <div>
                    <CardTitle>新建/修改设定</CardTitle>
                    <div className="mt-1 text-xs text-zinc-500">
                      填入已有重名设定会自动更新（可用作手工修改）。
                    </div>
                  </div>
                </CardHeader>
                <CardBody>
                  <div className="grid gap-3">
                    <div className="grid gap-1">
                      <div className="text-xs text-zinc-500">名称</div>
                      <Input value={newName} onChange={(e) => setNewName(e.target.value)} />
                    </div>
                    <div className="grid gap-1">
                      <div className="text-xs text-zinc-500">数据 (JSON 格式)</div>
                      <Textarea
                        value={newData}
                        onChange={(e) => setNewData(e.target.value)}
                        rows={7}
                        className="font-mono text-xs"
                      />
                    </div>
                    <Button onClick={createOrUpdate} disabled={loading || !newName.trim()}>
                      保存设定
                    </Button>
                  </div>
                </CardBody>
              </Card>

              {/* 变更历史侧栏 */}
              {selected && (
                <div className="w-full md:w-64 flex flex-col gap-2">
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      setShowHistory(!showHistory)
                      if (!showHistory) fetchHistory(selected.id)
                    }}
                  >
                    {showHistory ? '收起变更历史' : '展开变更历史'}
                  </Button>
                  
                  {showHistory && (
                    <Card className="h-full">
                      <CardHeader className="py-2">
                        <CardTitle className="text-xs">版本记录</CardTitle>
                      </CardHeader>
                      <CardBody className="p-2 max-h-96 overflow-y-auto">
                        {loadingHistory ? (
                          <div className="text-center text-xs text-zinc-500 py-4">载入中...</div>
                        ) : historyItems.map((h, i) => (
                          <div key={h.id} className="border-b border-zinc-950 p-2 text-xs space-y-1">
                            <div className="flex justify-between text-zinc-500 text-[10px]">
                              <span>版本 {historyItems.length - i}</span>
                              <span>{new Date(h.created_at).toLocaleString()}</span>
                            </div>
                            <pre className="p-1 rounded bg-zinc-950 text-[10px] text-zinc-400 truncate max-w-full">
                              {JSON.stringify(h.data)}
                            </pre>
                            <div className="flex justify-end">
                              <Button
                                size="sm"
                                variant="secondary"
                                className="text-[10px] py-0.5 px-2"
                                onClick={() => restoreHistory(h.id)}
                              >
                                恢复此版本
                              </Button>
                            </div>
                          </div>
                        ))}
                        {!loadingHistory && !historyItems.length && (
                          <div className="text-center text-xs text-zinc-500 py-4">暂无历史版本</div>
                        )}
                      </CardBody>
                    </Card>
                  )}
                </div>
              )}
            </div>

            {/* AI 扩写控制卡 */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>AI 深度扩写</CardTitle>
                  <div className="mt-1 text-xs text-zinc-500">
                    深度扩写选中的设定卡，补充设定背景细节，生成后您可以对比效果并决定是否采纳。
                  </div>
                </div>
              </CardHeader>
              <CardBody>
                {selected ? (
                  <div className="grid gap-3">
                    <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                      <div className="text-xs text-zinc-500">当前选定设定内容</div>
                      <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-zinc-400">
                        {JSON.stringify(selected.data || {}, null, 2)}
                      </pre>
                    </div>
                    <div className="grid gap-1">
                      <div className="text-xs text-zinc-500">侧重点说明</div>
                      <Textarea value={focus} onChange={(e) => setFocus(e.target.value)} />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { k: 'light', label: '轻量' },
                        { k: 'medium', label: '标准' },
                        { k: 'deep', label: '深入' },
                      ].map((x) => (
                        <button
                          key={x.k}
                          onClick={() => setDepth(x.k as any)}
                          className={
                            x.k === depth
                              ? 'h-9 rounded-md border border-zinc-700 bg-zinc-100 text-xs font-medium text-zinc-950'
                              : 'h-9 rounded-md border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:bg-zinc-900'
                          }
                        >
                          {x.label}
                        </button>
                      ))}
                    </div>
                    <Button onClick={expand} disabled={loading}>
                      提交扩写任务
                    </Button>
                  </div>
                ) : (
                  <div className="text-sm text-zinc-500 text-center py-6">请在左侧选择一条设定。</div>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      ) : (
        /* 关系图谱视图 */
        <Card className="h-full">
          <CardHeader>
            <div>
              <CardTitle>关系图谱</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">
                根据设定属性（所属势力、地点）及剧情Timeline中发生的人物互动关系生成全局知识图谱网络。
              </div>
            </div>
          </CardHeader>
          <CardBody className="relative flex justify-center py-4 bg-zinc-950/30">
            <div className="w-full max-w-4xl border border-zinc-900 rounded bg-zinc-950 overflow-hidden shadow-inner">
              <svg viewBox="0 0 700 500" className="w-full h-[500px]">
                {/* 连线 */}
                {graphLinks.map((link, idx) => {
                  const s = graphNodes.find((n) => n.id === link.source)
                  const t = graphNodes.find((n) => n.id === link.target)
                  if (!s || !t) return null
                  const midX = (s.x + t.x) / 2
                  const midY = (s.y + t.y) / 2
                  return (
                    <g key={idx}>
                      <line
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke="#27272a"
                        strokeWidth="1.5"
                        strokeDasharray="4 2"
                      />
                      <rect
                        x={midX - 25}
                        y={midY - 8}
                        width="50"
                        height="16"
                        rx="3"
                        fill="#09090b"
                        stroke="#18181b"
                        strokeWidth="0.5"
                      />
                      <text
                        x={midX}
                        y={midY + 3}
                        fill="#71717a"
                        fontSize="8"
                        textAnchor="middle"
                        className="pointer-events-none font-medium select-none"
                      >
                        {link.label}
                      </text>
                    </g>
                  )
                })}

                {/* 节点 */}
                {graphNodes.map((n) => (
                  <g
                    key={n.id}
                    className="cursor-pointer group"
                    transform={`translate(${n.x},${n.y})`}
                    onMouseDown={(e) => {
                      setDraggedNodeId(n.id)
                      const svg = e.currentTarget.ownerSVGElement
                      if (!svg) return
                      const mouseMoveHandler = (evt: MouseEvent) => {
                        const rect = svg.getBoundingClientRect()
                        const x = ((evt.clientX - rect.left) / rect.width) * 700
                        const y = ((evt.clientY - rect.top) / rect.height) * 500
                        n.x = Math.max(30, Math.min(670, x))
                        n.y = Math.max(30, Math.min(470, y))
                        setGraphNodes([...graphNodes])
                      }
                      const mouseUpHandler = () => {
                        setDraggedNodeId(null)
                        window.removeEventListener('mousemove', mouseMoveHandler)
                        window.removeEventListener('mouseup', mouseUpHandler)
                      }
                      window.addEventListener('mousemove', mouseMoveHandler)
                      window.addEventListener('mouseup', mouseUpHandler)
                    }}
                  >
                    <circle
                      r="18"
                      fill={nodeColor(n.type)}
                      stroke="#09090b"
                      strokeWidth="2"
                      className="group-hover:scale-110 transition-transform duration-150"
                    />
                    <text
                      y="2"
                      fill="#09090b"
                      fontSize="9"
                      fontWeight="bold"
                      textAnchor="middle"
                      className="pointer-events-none select-none font-mono"
                    >
                      {n.name.slice(0, 2)}
                    </text>
                    <text
                      y="28"
                      fill="#e4e4e7"
                      fontSize="10"
                      fontWeight="medium"
                      textAnchor="middle"
                      className="pointer-events-none select-none bg-zinc-950 px-1 py-0.5 rounded shadow"
                    >
                      {n.name}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            
            {/* 图例 */}
            <div className="absolute bottom-6 left-10 flex flex-col gap-2 rounded-md border border-zinc-900 bg-zinc-950/90 px-3 py-2 text-xs">
              <span className="font-semibold text-zinc-400">图例：</span>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-[#60a5fa]" />
                <span className="text-zinc-300">人物 (Character)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-[#fb7185]" />
                <span className="text-zinc-300">势力 (Faction)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-[#34d399]" />
                <span className="text-zinc-300">地点 (Location)</span>
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </AppShell>
  )
}
