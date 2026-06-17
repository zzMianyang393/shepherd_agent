import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api, type Chapter } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

type Thread = {
  id: string
  project_id: string
  title: string
  status: string
  planned_resolve_volume_from: number | null
  planned_resolve_volume_to: number | null
  created_at: string
  updated_at: string
}

type ThreadEvent = {
  id: string
  thread_id: string
  chapter_id: string | null
  action: string
  note: string
  created_at: string
  chapter_title?: string
}

const COLUMNS = [
  { key: 'open', label: 'Open', color: 'border-zinc-600' },
  { key: 'advanced', label: 'Advanced', color: 'border-blue-600' },
  { key: 'closed', label: 'Closed', color: 'border-green-700' },
]

export default function ThreadsPage() {
  const { projectId } = useParams()
  const safeProjectId = useMemo(() => projectId || '', [projectId])

  const [threads, setThreads] = useState<Thread[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [showCreate, setShowCreate] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newVolFrom, setNewVolFrom] = useState('')
  const [newVolTo, setNewVolTo] = useState('')

  const [selectedThread, setSelectedThread] = useState<Thread | null>(null)
  const [events, setEvents] = useState<ThreadEvent[]>([])
  const [showEventForm, setShowEventForm] = useState(false)
  const [eventChapterId, setEventChapterId] = useState('')
  const [eventAction, setEventAction] = useState('referenced_in')
  const [eventNote, setEventNote] = useState('')

  async function refresh() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)

    const [tRes, cRes] = await Promise.all([
      api.getThreads(safeProjectId),
      api.getChapters(safeProjectId),
    ])

    if (tRes.success === false) setError(tRes.error)
    else setThreads(tRes.data)

    if (cRes.success === false) setError(cRes.error)
    else setChapters(cRes.data)

    setLoading(false)
  }

  async function loadThreadEvents(threadId: string) {
    const res = await api.getThreadEvents(threadId)
    if (res.success !== false) setEvents(res.data)
  }

  async function createThread() {
    if (!newTitle.trim()) return
    setLoading(true)
    setError(null)
    const res = await api.createThread(safeProjectId, {
      title: newTitle.trim(),
      status: 'open',
      plannedResolveVolumeFrom: newVolFrom ? Number(newVolFrom) : undefined,
      plannedResolveVolumeTo: newVolTo ? Number(newVolTo) : undefined,
    })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setNewTitle('')
    setNewVolFrom('')
    setNewVolTo('')
    setShowCreate(false)
    await refresh()
  }

  async function updateThreadStatus(threadId: string, status: string) {
    setLoading(true)
    const res = await api.patchThread(threadId, { status })
    if (res.success === false) setError(res.error)
    await refresh()
    if (selectedThread?.id === threadId) loadThreadEvents(threadId)
    setLoading(false)
  }

  async function addEvent() {
    if (!selectedThread || !eventAction) return
    setLoading(true)
    const res = await api.addThreadEvent(selectedThread.id, {
      chapterId: eventChapterId || undefined,
      action: eventAction,
      note: eventNote,
    })
    if (res.success === false) setError(res.error)
    setEventChapterId('')
    setEventAction('referenced_in')
    setEventNote('')
    setShowEventForm(false)
    await loadThreadEvents(selectedThread.id)
    setLoading(false)
  }

  useEffect(() => {
    refresh()
  }, [safeProjectId])

  useEffect(() => {
    if (selectedThread) loadThreadEvents(selectedThread.id)
  }, [selectedThread?.id])

  const byColumn = (col: string) => threads.filter((t) => t.status === col)

  return (
    <AppShell
      title="线索板"
      right={
        <Button variant="secondary" onClick={refresh} disabled={loading}>
          刷新
        </Button>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      {/* 新建线索 */}
      <Card className="mb-6">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>线索管理</CardTitle>
            <Button size="sm" onClick={() => setShowCreate(!showCreate)}>
              {showCreate ? '取消' : '+ 新建线索'}
            </Button>
          </div>
        </CardHeader>
        {showCreate ? (
          <CardBody>
            <div className="grid gap-3 lg:grid-cols-[1fr_120px_120px_auto]">
              <Input
                placeholder="线索标题（伏笔/悬念标题）"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <Input
                placeholder="起始卷"
                type="number"
                value={newVolFrom}
                onChange={(e) => setNewVolFrom(e.target.value)}
              />
              <Input
                placeholder="预计解决卷"
                type="number"
                value={newVolTo}
                onChange={(e) => setNewVolTo(e.target.value)}
              />
              <Button onClick={createThread} disabled={loading || !newTitle.trim()}>
                创建
              </Button>
            </div>
          </CardBody>
        ) : null}
      </Card>

      {/* 看板 */}
      <div className="grid grid-cols-3 gap-4">
        {COLUMNS.map((col) => (
          <div key={col.key}>
            <div className={`mb-3 border-b-2 pb-2 text-sm font-medium text-zinc-300 ${col.color}`}>
              {col.label} ({byColumn(col.key).length})
            </div>
            <div className="space-y-3">
              {byColumn(col.key).map((thread) => (
                <div
                  key={thread.id}
                  className={`rounded-lg border bg-zinc-950/40 p-3 cursor-pointer transition ${
                    selectedThread?.id === thread.id
                      ? 'border-zinc-600'
                      : 'border-zinc-900 hover:border-zinc-700'
                  }`}
                  onClick={() => setSelectedThread(thread)}
                >
                  <div className="text-sm font-medium text-zinc-100">{thread.title}</div>
                  {thread.planned_resolve_volume_from || thread.planned_resolve_volume_to ? (
                    <div className="mt-1 text-xs text-zinc-500">
                      预计卷{thread.planned_resolve_volume_from ?? '?'}
                      {thread.planned_resolve_volume_to ? `~${thread.planned_resolve_volume_to}` : ''}
                    </div>
                  ) : null}
                  <div className="mt-2 flex gap-1">
                    {col.key !== 'open' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          updateThreadStatus(thread.id, col.key === 'advanced' ? 'open' : 'advanced')
                        }}
                        className="text-xs text-zinc-500 hover:text-zinc-300"
                      >
                        ← 移回
                      </button>
                    )}
                    {col.key !== 'closed' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          updateThreadStatus(thread.id, col.key === 'open' ? 'advanced' : 'closed')
                        }}
                        className="text-xs text-zinc-500 hover:text-zinc-300"
                      >
                        推进 →
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {byColumn(col.key).length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 py-6 text-center text-xs text-zinc-600">
                  无
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* 选中线索详情 */}
      {selectedThread ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>线索详情</CardTitle>
                <div className="flex gap-2">
                  <select
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                    value={selectedThread.status}
                    onChange={(e) => updateThreadStatus(selectedThread.id, e.target.value)}
                  >
                    <option value="open">Open</option>
                    <option value="advanced">Advanced</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <div className="space-y-2 text-sm">
                <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                  <div className="text-xs text-zinc-500">标题</div>
                  <div className="mt-1 text-zinc-100">{selectedThread.title}</div>
                </div>
                <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                  <div className="text-xs text-zinc-500">状态</div>
                  <div className="mt-1 text-zinc-100 capitalize">{selectedThread.status}</div>
                </div>
                <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                  <div className="text-xs text-zinc-500">预计回收范围</div>
                  <div className="mt-1 text-zinc-100">
                    {selectedThread.planned_resolve_volume_from ?? '?'} ~{' '}
                    {selectedThread.planned_resolve_volume_to ?? '?'} 卷
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>事件记录</CardTitle>
                <Button size="sm" onClick={() => setShowEventForm(!showEventForm)}>
                  {showEventForm ? '取消' : '+ 记录'}
                </Button>
              </div>
            </CardHeader>
            <CardBody>
              {showEventForm ? (
                <div className="mb-4 grid gap-2">
                  <select
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200"
                    value={eventChapterId}
                    onChange={(e) => setEventChapterId(e.target.value)}
                  >
                    <option value="">选择章节（可选）</option>
                    {chapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        卷{c.volume_no} 第{c.chapter_no}章 · {c.title}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    {['referenced_in', 'hinted_in', 'resolved_in', 'paid_off'].map((a) => (
                      <button
                        key={a}
                        onClick={() => setEventAction(a)}
                        className={
                          a === eventAction
                            ? 'rounded-md border border-zinc-700 bg-zinc-100 px-2 py-1 text-xs text-zinc-950'
                            : 'rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-900'
                        }
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  <Textarea
                    placeholder="备注"
                    value={eventNote}
                    onChange={(e) => setEventNote(e.target.value)}
                  />
                  <Button size="sm" onClick={addEvent} disabled={loading}>
                    记录
                  </Button>
                </div>
              ) : null}

              <div className="space-y-2">
                {events.length === 0 ? (
                  <div className="py-4 text-center text-xs text-zinc-600">暂无事件记录</div>
                ) : (
                  events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-300">
                          {ev.action}
                        </span>
                        {ev.chapter_title ? (
                          <span className="text-xs text-zinc-500">{ev.chapter_title}</span>
                        ) : null}
                        <span className="ml-auto text-xs text-zinc-600">
                          {new Date(ev.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      {ev.note ? (
                        <div className="mt-1 text-xs text-zinc-400">{ev.note}</div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}
    </AppShell>
  )
}
