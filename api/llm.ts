import { decryptString } from './secure.js'
import { getInternalModelSettings } from './settings.js'
import { getPool } from './db.js'

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

function estimateCost(modelName: string, promptTokens: number, completionTokens: number): number {
  const model = modelName.toLowerCase()
  let inputRate = 0.00000015 // default cheap model rate ($0.15/1M tokens)
  let outputRate = 0.00000060 // default cheap model rate ($0.60/1M tokens)

  if (model.includes('gpt-4o') && !model.includes('mini')) {
    inputRate = 0.000005 // $5.00/1M tokens
    outputRate = 0.000015 // $15.00/1M tokens
  } else if (model.includes('gpt-4') || model.includes('claude-3-opus')) {
    inputRate = 0.000010 // $10.00/1M tokens
    outputRate = 0.000030 // $30.00/1M tokens
  } else if (model.includes('claude-3-sonnet') || model.includes('gemini-1.5-pro')) {
    inputRate = 0.000003
    outputRate = 0.000009
  } else if (model.includes('mini') || model.includes('flash') || model.includes('gpt-3.5')) {
    inputRate = 0.00000015 // $0.15/1M tokens
    outputRate = 0.00000060 // $0.60/1M tokens
  }
  
  return (promptTokens * inputRate) + (completionTokens * outputRate)
}

export async function chatText(
  messages: ChatMessage[],
  projectId?: string,
  jobId?: string
): Promise<string> {
  const pool = getPool()
  const settings = await getInternalModelSettings()
  
  // 1. Check daily budget limit
  if (settings.budgetDaily && settings.budgetDaily > 0) {
    const todayCostRes = await pool.query(
      `select coalesce(sum(cost_usd), 0)::numeric as total_cost from token_usage where created_at >= current_date`
    )
    const todayCost = Number(todayCostRes.rows[0]?.total_cost || 0)
    
    if (todayCost >= settings.budgetDaily) {
      if (settings.overlimitAction === 'degrade') {
        console.warn(`[Budget Limit] Daily budget of $${settings.budgetDaily} exceeded (spent $${todayCost.toFixed(4)}). Degrading model from "${settings.model}" to "${settings.degradedModel || 'gpt-4o-mini'}".`)
        settings.model = settings.degradedModel || 'gpt-4o-mini'
      } else {
        throw new Error(`[Budget Limit] Daily budget of $${settings.budgetDaily} exceeded (spent $${todayCost.toFixed(4)}). LLM calls paused.`)
      }
    }
  }

  // 2. Sensitive content check on input
  if (settings.enableSensitiveCheck && settings.bannedWords) {
    const banned = settings.bannedWords.split(/[,\n]/).map(w => w.trim()).filter(Boolean)
    for (const msg of messages) {
      for (const word of banned) {
        if (msg.content.includes(word)) {
          if (settings.sensitiveAction === 'mask') {
            msg.content = msg.content.split(word).join('***')
          } else {
            throw new Error(`[Sensitive Policy] Input prompt contains banned word: "${word}". Job blocked.`)
          }
        }
      }
    }
  }

  const { baseUrl, model } = settings
  const apiKeyEncrypted = settings.apiKeyEncrypted
  const apiKey = process.env.LLM_API_KEY || (apiKeyEncrypted ? decryptString(apiKeyEncrypted) : '')
  if (!apiKey) {
    throw new Error('LLM_API_KEY is not set')
  }

  const url = new URL('/chat/completions', baseUrl).toString()
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.8,
    }),
  })

  if (!res.ok) {
    const t = await res.text()
    throw new Error(`LLM error: ${res.status} ${t}`)
  }

  const data = await res.json()
  let text = data?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('LLM returned empty content')
  }

  // 3. Sensitive content check on output
  if (settings.enableSensitiveCheck && settings.bannedWords) {
    const banned = settings.bannedWords.split(/[,\n]/).map(w => w.trim()).filter(Boolean)
    for (const word of banned) {
      if (text.includes(word)) {
        if (settings.sensitiveAction === 'mask') {
          text = text.split(word).join('***')
        } else {
          throw new Error(`[Sensitive Policy] Generated content contains banned word: "${word}". Output blocked.`)
        }
      }
    }
  }

  // 4. Record usage stats
  const usage = data?.usage
  if (usage) {
    const promptTokens = usage.prompt_tokens || 0
    const completionTokens = usage.completion_tokens || 0
    const totalTokens = usage.total_tokens || (promptTokens + completionTokens)
    const cost = estimateCost(model, promptTokens, completionTokens)

    try {
      await pool.query(
        `insert into token_usage(project_id, job_id, model, prompt_tokens, completion_tokens, total_tokens, cost_usd)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [projectId || null, jobId || null, model, promptTokens, completionTokens, totalTokens, cost]
      )
    } catch (e) {
      console.error('Failed to log token usage:', e)
    }
  }

  return text
}

export async function chatJson<T>(
  messages: ChatMessage[],
  projectId?: string,
  jobId?: string
): Promise<T> {
  const text = await chatText(messages, projectId, jobId)
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    const jsonText = text.slice(start, end + 1)
    return JSON.parse(jsonText) as T
  }
  return JSON.parse(text) as T
}
