import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import { api, type Job } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

export default function JobsPage() {
  const [sp, setSp] = useSearchParams()
  const projectId = sp.get('projectId') || ''
  const [status, setStatus] = useState(sp.get('status') || '')
  const [type, setType] = useState(sp.get('type') || '')

  const [items, setItems] = useState<Job[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Custom detailed states
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null)
  const [jobOutput, setJobOutput] = useState<any | null>(null)
  const [loadingOutput, setLoadingOutput] = useState(false)

  const qsKey = useMemo(() => `${projectId}|${status}|${type}`, [projectId, status, type])

  async function refresh() {
    setLoading(true)
    setError(null)
    const res = await api.getJobs({
      projectId: projectId || undefined,
      status: status || undefined,
      type: type || undefined,
      limit: 200,
    })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setItems(res.data)
    setLoading(false)
  }

  function applyFilters() {
    const next = new URLSearchParams()
    if (projectId) next.set('projectId', projectId)
    if (status) next.set('status', status)
    if (type) next.set('type', type)
    setSp(next)
  }

  async function retry(jobId: string) {
    setLoading(true)
    await api.retryJob(jobId)
    await refresh()
  }

  async function cancel(jobId: string) {
    setLoading(true)
    await api.cancelJob(jobId)
    await refresh()
  }

  async function loadJobOutput(jobId: string) {
    setLoadingOutput(true)
    setJobOutput(null)
    const res = await api.getJobOutput(jobId)
    if (res.success) {
      setJobOutput(res.data)
    } else {
      setJobOutput({ error: '读取输出文件失败，可能文件不存在。' })
    }
    setLoadingOutput(false)
  }

  useEffect(() => {
    refresh()
  }, [qsKey])

  const statusColorBadge = (s: string) =>
    s === 'succeeded' ? 'bg-green-500/10 text-green-400 border-green-500/20' :
    s === 'running' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
    s === 'queued' ? 'bg-zinc-800 text-zinc-400 border-zinc-700/60' :
    s === 'failed' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
    'bg-zinc-900 text-zinc-500 border-zinc-800'

  return (
    <AppShell
      title="任务队列"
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

      <Card>
        <CardHeader>
          <div>
            <CardTitle>筛选</CardTitle>
            <div className="mt-1 text-xs text-zinc-500">
              可用 projectId 限定单个项目，status/type 便于定位失败原因。
            </div>
          </div>
        </CardHeader>
        <CardBody>
          <div className="grid gap-3 lg:grid-cols-4">
            <div className="grid gap-1">
              <div className="text-xs text-zinc-500">projectId</div>
              <Input
                value={projectId}
                onChange={(e) => {
                  const next = new URLSearchParams(sp)
                  if (e.target.value) next.set('projectId', e.target.value)
                  else next.delete('projectId')
                  setSp(next)
                }}
              />
            </div>
            <div className="grid gap-1">
              <div className="text-xs text-zinc-500">status</div>
              <Input value={status} onChange={(e) => setStatus(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <div className="text-xs text-zinc-500">type</div>
              <Input value={type} onChange={(e) => setType(e.target.value)} />
            </div>
            <div className="flex items-end gap-2">
              <Button variant="secondary" onClick={applyFilters} disabled={loading}>
                应用
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setStatus('')
                  setType('')
                  setSp(new URLSearchParams())
                }}
                disabled={loading}
              >
                清空
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-900">
        <div className="grid grid-cols-[180px_1fr_120px_160px_145px] gap-0 border-b border-zinc-900 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-500 font-semibold">
          <div>提交时间</div>
          <div>任务名称/错误信息</div>
          <div>当前状态</div>
          <div>所属项目ID</div>
          <div className="text-right">操作</div>
        </div>
        <div className="divide-y divide-zinc-900 bg-zinc-950/30">
          {items.map((j) => {
            const isExpanded = expandedJobId === j.id
            return (
              <div key={j.id} className="flex flex-col">
                {/* 基础行 */}
                <div
                  className="grid grid-cols-[180px_1fr_120px_160px_145px] items-center gap-0 px-3 py-3 hover:bg-zinc-950/20 cursor-pointer transition"
                  onClick={() => {
                    if (isExpanded) {
                      setExpandedJobId(null)
                      setJobOutput(null)
                    } else {
                      setExpandedJobId(j.id)
                      if (j.status === 'succeeded') {
                        loadJobOutput(j.id)
                      }
                    }
                  }}
                >
                  <div className="truncate text-xs text-zinc-500">
                    {new Date(j.created_at).toLocaleString()}
                  </div>
                  <div className="min-w-0 pr-4">
                    <div className="truncate text-sm font-semibold text-zinc-150">
                      {j.type}
                    </div>
                    {j.error_message ? (
                      <div className="mt-1 truncate text-xs text-red-400 font-mono">
                        {j.error_message}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${statusColorBadge(j.status)}`}>
                      {j.status}
                    </span>
                  </div>
                  <div className="truncate text-xs text-zinc-500 font-mono">{j.project_id}</div>
                  <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => retry(j.id)}
                      disabled={loading || !(j.status === 'failed' || j.status === 'canceled')}
                    >
                      重试
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => cancel(j.id)}
                      disabled={loading || !(j.status === 'queued' || j.status === 'running')}
                    >
                      取消
                    </Button>
                  </div>
                </div>

                {/* 展开的详情面板 */}
                {isExpanded && (
                  <div className="bg-zinc-950/70 border-t border-zinc-900 p-4 space-y-4 text-xs">
                    {/* 步骤条 */}
                    <div className="flex items-center justify-between w-full max-w-lg mx-auto py-2">
                      {/* Step 1 */}
                      <div className="flex flex-col items-center flex-1">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-xs font-semibold text-zinc-950">
                          1
                        </div>
                        <span className="mt-1 text-[10px] font-medium text-emerald-400">已排队 (Queued)</span>
                      </div>
                      
                      <div className={`h-0.5 flex-1 ${j.status !== 'queued' ? 'bg-emerald-500' : 'bg-zinc-800'}`} />

                      {/* Step 2 */}
                      <div className="flex flex-col items-center flex-1">
                        <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                          j.status === 'queued' ? 'bg-zinc-900 text-zinc-600 border border-zinc-800' : 'bg-emerald-500 text-zinc-950'
                        }`}>
                          2
                        </div>
                        <span className={`mt-1 text-[10px] font-medium ${
                          j.status === 'queued' ? 'text-zinc-650' : 'text-emerald-400'
                        }`}>运行中 (Running)</span>
                      </div>

                      <div className={`h-0.5 flex-1 ${j.status === 'succeeded' ? 'bg-emerald-500' : j.status === 'failed' ? 'bg-red-500' : 'bg-zinc-800'}`} />

                      {/* Step 3 */}
                      <div className="flex flex-col items-center flex-1">
                        <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                          j.status === 'succeeded' ? 'bg-emerald-500 text-zinc-950' :
                          j.status === 'failed' ? 'bg-red-500 text-zinc-950' :
                          j.status === 'canceled' ? 'bg-zinc-500 text-zinc-950' :
                          'bg-zinc-900 text-zinc-600 border border-zinc-800'
                        }`}>
                          3
                        </div>
                        <span className={`mt-1 text-[10px] font-medium ${
                          j.status === 'succeeded' ? 'text-emerald-400' :
                          j.status === 'failed' ? 'text-red-400' :
                          j.status === 'canceled' ? 'text-zinc-400' :
                          'text-zinc-650'
                        }`}>
                          {j.status === 'failed' ? '失败 (Failed)' : j.status === 'canceled' ? '取消 (Canceled)' : '完成 (Finished)'}
                        </span>
                      </div>
                    </div>

                    {/* Detailed Metadata Grid */}
                    <div className="grid grid-cols-2 gap-4 border-t border-zinc-900 pt-3">
                      <div>
                        <div className="text-zinc-500 mb-1">输入配置 (Payload)</div>
                        <pre className="p-2.5 rounded bg-zinc-950 text-[10.5px] font-mono text-zinc-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
                          {JSON.stringify(j.payload, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-zinc-500 mb-1">
                          {j.status === 'succeeded' ? '输出报告 (Output Report)' : '异常堆栈 (Error Log)'}
                        </div>
                        {j.status === 'succeeded' ? (
                          <pre className="p-2.5 rounded bg-zinc-950 text-[10.5px] font-mono text-emerald-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
                            {loadingOutput ? '载入输出数据中...' : JSON.stringify(jobOutput, null, 2)}
                          </pre>
                        ) : j.error_message ? (
                          <div className="p-2.5 rounded border border-red-950 bg-red-950/10 text-[10.5px] font-mono text-red-300 whitespace-pre-wrap">
                            {j.error_message}
                          </div>
                        ) : (
                          <div className="text-zinc-500 py-4 text-center">暂无日志流或结果</div>
                        )}
                      </div>
                    </div>

                    {/* Refs metadata */}
                    <div className="text-[10px] text-zinc-600 font-mono space-y-0.5 border-t border-zinc-900 pt-2 flex justify-between">
                      <div>
                        <div>输入文件引用: {j.input_ref || 'None'}</div>
                        <div>输出文件引用: {j.output_ref || 'None'}</div>
                      </div>
                      <div className="text-right">
                        <div>创建时间: {new Date(j.created_at).toLocaleString()}</div>
                        <div>更新时间: {new Date(j.updated_at).toLocaleString()}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          {!items.length ? (
            <div className="px-4 py-8 text-sm text-zinc-500 text-center">暂无任务。</div>
          ) : null}
        </div>
      </div>
    </AppShell>
  )
}
