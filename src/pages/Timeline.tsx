import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api, type Chapter } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

type CanonEvent = {
  id: string
  chapter_id: string
  kind: string
  diff: any
  created_at: string
  chapter_title?: string
  chapter_no?: number
  volume_no?: number
}

export default function TimelinePage() {
  const { projectId } = useParams()
  const safeProjectId = useMemo(() => projectId || '', [projectId])

  const [events, setEvents] = useState<CanonEvent[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [chapterId, setChapterId] = useState('')
  const [kind, setKind] = useState('fact')
  const [diff, setDiff] = useState('{}')

  async function refresh() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)

    const [evRes, chRes] = await Promise.all([
      api.get<any>(`/api/projects/${safeProjectId}/timeline/events`),
      api.getChapters(safeProjectId),
    ])

    if (evRes.success === false) {
      setError(evRes.error)
    } else {
      setEvents(evRes.data)
    }

    if (chRes.success === false) {
      setError(chRes.error)
    } else {
      setChapters(chRes.data)
    }

    setLoading(false)
  }

  async function addEvent() {
    if (!chapterId || !kind) return
    setLoading(true)
    setError(null)

    let parsedDiff = {}
    try {
      parsedDiff = diff.trim() ? JSON.parse(diff) : {}
    } catch {
      setError('diff JSON 解析失败')
      setLoading(false)
      return
    }

    const res = await api.post<any>(`/api/projects/${safeProjectId}/timeline/events`, {
      chapterId,
      kind,
      diff: parsedDiff,
    })

    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }

    setChapterId('')
    setDiff('{}')
    await refresh()
  }

  useEffect(() => {
    refresh()
  }, [safeProjectId])

  const kindColors: Record<string, string> = {
    fact: 'text-blue-400',
    relationship: 'text-purple-400',
    location: 'text-green-400',
    item: 'text-amber-400',
    status: 'text-red-400',
  }

  return (
    <AppShell
      title="时间线"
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>事件序列</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="space-y-0">
              {events.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-8 text-sm text-zinc-500">
                  暂无事件记录。
                </div>
              ) : (
                <div className="relative">
                  <div className="absolute left-4 top-0 bottom-0 w-px bg-zinc-800" />
                  {events.map((ev, i) => (
                    <div key={ev.id} className="relative mb-4 pl-10">
                      <div className="absolute left-2.5 top-3 h-3 w-3 rounded-full border-2 border-zinc-700 bg-zinc-950" />
                      <div className="rounded-lg border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-medium ${kindColors[ev.kind] || 'text-zinc-400'}`}>
                            {ev.kind}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {ev.chapter_title
                              ? `卷${ev.volume_no} 第${ev.chapter_no}章 · ${ev.chapter_title}`
                              : '未知章节'}
                          </span>
                          <span className="ml-auto text-xs text-zinc-600">
                            {new Date(ev.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <pre className="mt-1 whitespace-pre-wrap text-xs text-zinc-300">
                          {JSON.stringify(ev.diff, null, 2)}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>新增事件</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3">
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">章节</div>
                <select
                  className="h-9 rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-200"
                  value={chapterId}
                  onChange={(e) => setChapterId(e.target.value)}
                >
                  <option value="">选择章节</option>
                  {chapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      卷{c.volume_no} 第{c.chapter_no}章 · {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">类型</div>
                <div className="grid grid-cols-5 gap-2">
                  {['fact', 'relationship', 'location', 'item', 'status'].map((k) => (
                    <button
                      key={k}
                      onClick={() => setKind(k)}
                      className={
                        k === kind
                          ? 'h-9 rounded-md border border-zinc-700 bg-zinc-100 text-xs font-medium text-zinc-950'
                          : 'h-9 rounded-md border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:bg-zinc-900'
                      }
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">事件数据（JSON）</div>
                <Textarea value={diff} onChange={(e) => setDiff(e.target.value)} />
              </div>
              <Button onClick={addEvent} disabled={loading || !chapterId}>
                记录事件
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </AppShell>
  )
}
