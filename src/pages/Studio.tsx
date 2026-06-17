import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api } from '@/lib/api'
import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

export default function StudioPage() {
  const { projectId } = useParams()
  const safeProjectId = useMemo(() => projectId || '', [projectId])

  const [count, setCount] = useState(10)
  const [archetype, setArchetype] = useState('配角与路人角色混合')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)

  async function generate() {
    if (!safeProjectId) return
    setLoading(true)
    setError(null)
    const res = await api.generateNpcs(safeProjectId, { count, archetype })
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setJobId(res.data.jobId)
    setLoading(false)
  }

  return (
    <AppShell
      title="设定工坊"
      right={
        <Button onClick={generate} disabled={loading || !safeProjectId}>
          生成 NPC
        </Button>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-900/40 bg-red-600/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      {jobId ? (
        <div className="mb-4 rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-2 text-sm text-zinc-300">
          已提交任务 {jobId}，完成后会写入设定库（人物/character，tags 包含 npc）。
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>批量 NPC</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">
                用于补齐路人、店员、护卫、同门等角色资源池。
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3">
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">数量</div>
                <Input
                  type="number"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">风格/偏好</div>
                <Textarea
                  value={archetype}
                  onChange={(e) => setArchetype(e.target.value)}
                />
              </div>
              <Button onClick={generate} disabled={loading}>
                生成并写入设定库
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>建议用法</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">
                让角色池成为“可检索素材”，而不是每次写作都临时编造。
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-3 text-sm text-zinc-300">
              <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                1）先生成一批 NPC，然后在设定库里手工筛选、补充关系与禁忌。
              </div>
              <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                2）当章节写作出现“路人/店员/看守”等角色时，从设定库检索并引用。
              </div>
              <div className="rounded-md border border-zinc-900 bg-zinc-950/40 px-3 py-2">
                3）后续可在工作流中加入“章节前置：自动挑选合适 NPC”。
              </div>
            </div>
          </CardBody>
        </Card>
      </div>
    </AppShell>
  )
}
