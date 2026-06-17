import AppShell from '@/components/AppShell'
import Button from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Textarea from '@/components/ui/Textarea'
import { api, type ModelSettings } from '@/lib/api'
import { useEffect, useMemo, useState } from 'react'

export default function SettingsPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<ModelSettings | null>(null)

  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1')
  const [model, setModel] = useState('gpt-4.1-mini')
  const [budgetDaily, setBudgetDaily] = useState<number | ''>('')
  const [apiKey, setApiKey] = useState('')
  
  // Custom Policy States
  const [overlimitAction, setOverlimitAction] = useState<'pause' | 'degrade'>('pause')
  const [degradedModel, setDegradedModel] = useState('gpt-4o-mini')
  const [enableSensitiveCheck, setEnableSensitiveCheck] = useState(false)
  const [bannedWords, setBannedWords] = useState('')
  const [sensitiveAction, setSensitiveAction] = useState<'fail' | 'mask'>('fail')

  const hasKey = useMemo(() => Boolean(saved?.hasKey), [saved])

  async function refresh() {
    setLoading(true)
    setError(null)
    const res = await api.getModelSettings()
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setSaved(res.data)
    setBaseUrl(res.data.baseUrl)
    setModel(res.data.model)
    setBudgetDaily(typeof res.data.budgetDaily === 'number' ? res.data.budgetDaily : '')
    setOverlimitAction(res.data.overlimitAction || 'pause')
    setDegradedModel(res.data.degradedModel || 'gpt-4o-mini')
    setEnableSensitiveCheck(Boolean(res.data.enableSensitiveCheck))
    setBannedWords(res.data.bannedWords || '')
    setSensitiveAction(res.data.sensitiveAction || 'fail')
    setApiKey('')
    setLoading(false)
  }

  async function save() {
    setLoading(true)
    setError(null)
    const payload: any = {
      baseUrl,
      model,
      overlimitAction,
      degradedModel,
      enableSensitiveCheck,
      bannedWords,
      sensitiveAction,
    }
    if (budgetDaily !== '') {
      payload.budgetDaily = Number(budgetDaily)
    } else {
      payload.budgetDaily = null
    }
    if (apiKey.trim()) payload.apiKey = apiKey.trim()
    
    const res = await api.setModelSettings(payload)
    if (res.success === false) {
      setError(res.error)
      setLoading(false)
      return
    }
    setSaved(res.data)
    setApiKey('')
    setLoading(false)
  }

  useEffect(() => {
    refresh()
  }, [])

  return (
    <AppShell
      title="设置"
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>模型</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">
                API Key 只会以加密形式存储，界面不会回显明文。
              </div>
            </div>
            <div className="text-xs text-zinc-500">{hasKey ? '已配置 Key' : '未配置 Key'}</div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-4">
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">Base URL</div>
                <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">Model</div>
                <Input value={model} onChange={(e) => setModel(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">API Key（不回显）</div>
                <Input
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="粘贴后保存即可"
                />
              </div>
              <div className="grid gap-1">
                <div className="text-xs text-zinc-500">每日预算上限 (USD)</div>
                <Input
                  type="number"
                  value={budgetDaily}
                  onChange={(e) =>
                    setBudgetDaily(e.target.value ? Number(e.target.value) : '')
                  }
                  placeholder="留空代表无限制"
                />
              </div>

              {/* Overlimit Action */}
              <div className="grid gap-1 border-t border-zinc-900 pt-3">
                <div className="text-xs text-zinc-500">超限处置行为</div>
                <select
                  value={overlimitAction}
                  onChange={(e) => setOverlimitAction(e.target.value as any)}
                  className="w-full h-9 rounded-md border border-zinc-850 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-900 focus:outline-none"
                >
                  <option value="pause">暂停 AI 任务运行 (Pause)</option>
                  <option value="degrade">降级至廉价模型 (Degrade)</option>
                </select>
              </div>

              {overlimitAction === 'degrade' && (
                <div className="grid gap-1">
                  <div className="text-xs text-zinc-500">降级模型名称</div>
                  <Input
                    value={degradedModel}
                    onChange={(e) => setDegradedModel(e.target.value)}
                    placeholder="如 gpt-4o-mini"
                  />
                </div>
              )}

              <Button onClick={save} disabled={loading}>
                保存配置
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>内容与策略安全</CardTitle>
              <div className="mt-1 text-xs text-zinc-500">
                配置小说创作的敏感词拦截策略。
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid gap-4 text-sm">
              <div className="flex items-center justify-between rounded-md border border-zinc-900 bg-zinc-950/20 px-3 py-2">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">启用敏感内容策略</div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">拦截提示词与生成文本中的特定敏感词</div>
                </div>
                <input
                  type="checkbox"
                  checked={enableSensitiveCheck}
                  onChange={(e) => setEnableSensitiveCheck(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-800 bg-zinc-950 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-zinc-950"
                />
              </div>

              {enableSensitiveCheck && (
                <>
                  <div className="grid gap-1">
                    <div className="text-xs text-zinc-500">违禁词列表 (用逗号或换行分隔)</div>
                    <Textarea
                      value={bannedWords}
                      onChange={(e) => setBannedWords(e.target.value)}
                      placeholder="例如: 暴力, 血腥, 违规词..."
                      rows={5}
                    />
                  </div>

                  <div className="grid gap-1">
                    <div className="text-xs text-zinc-500">敏感词命中处置行为</div>
                    <select
                      value={sensitiveAction}
                      onChange={(e) => setSensitiveAction(e.target.value as any)}
                      className="w-full h-9 rounded-md border border-zinc-850 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-900 focus:outline-none"
                    >
                      <option value="fail">直接拦截任务并报错 (Fail)</option>
                      <option value="mask">内容脱敏 (用 *** 替换) (Mask)</option>
                    </select>
                  </div>
                </>
              )}

              <div className="rounded-md border border-dashed border-zinc-800 p-3 text-xs text-zinc-500 leading-relaxed space-y-1">
                <p className="font-semibold text-zinc-400">部署与限额建议：</p>
                <p>1）超限暂停和拦截会立刻将执行任务置为 "failed" 状态，并伴有提示信息。</p>
                <p>2）脱敏处理是就地替换，能让生成文本正常落地，但保留打码标记 `***`。</p>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>
    </AppShell>
  )
}
