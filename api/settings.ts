import { getPool } from './db.js'

export type ModelSettings = {
  baseUrl: string
  model: string
  budgetDaily?: number
  overlimitAction?: 'pause' | 'degrade'
  degradedModel?: string
  enableSensitiveCheck?: boolean
  bannedWords?: string
  sensitiveAction?: 'fail' | 'mask'
  hasKey: boolean
}

export type InternalModelSettings = {
  baseUrl: string
  model: string
  budgetDaily?: number
  apiKeyEncrypted?: string
  overlimitAction?: 'pause' | 'degrade'
  degradedModel?: string
  enableSensitiveCheck?: boolean
  bannedWords?: string
  sensitiveAction?: 'fail' | 'mask'
}

const SETTINGS_KEY = 'model'

export async function getInternalModelSettings(): Promise<InternalModelSettings> {
  const pool = getPool()
  const res = await pool.query('select value from app_setting where key = $1', [
    SETTINGS_KEY,
  ])
  if (!res.rowCount) {
    return {
      baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
      model: process.env.LLM_MODEL || 'gpt-4.1-mini',
      budgetDaily: process.env.BUDGET_DAILY
        ? Number(process.env.BUDGET_DAILY)
        : undefined,
      apiKeyEncrypted: undefined,
      overlimitAction: 'pause',
      degradedModel: 'gpt-4o-mini',
      enableSensitiveCheck: false,
      bannedWords: '',
      sensitiveAction: 'fail',
    }
  }
  const value = res.rows[0]?.value || {}
  return {
    baseUrl: value.baseUrl || process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
    model: value.model || process.env.LLM_MODEL || 'gpt-4.1-mini',
    budgetDaily:
      typeof value.budgetDaily === 'number'
        ? value.budgetDaily
        : process.env.BUDGET_DAILY
          ? Number(process.env.BUDGET_DAILY)
          : undefined,
    apiKeyEncrypted: value.apiKeyEncrypted,
    overlimitAction: value.overlimitAction || 'pause',
    degradedModel: value.degradedModel || 'gpt-4o-mini',
    enableSensitiveCheck: Boolean(value.enableSensitiveCheck),
    bannedWords: value.bannedWords || '',
    sensitiveAction: value.sensitiveAction || 'fail',
  }
}

export async function setInternalModelSettings(
  next: Partial<InternalModelSettings>,
): Promise<void> {
  const pool = getPool()
  const prev = await getInternalModelSettings()
  const merged: InternalModelSettings = {
    ...prev,
    ...next,
  }

  await pool.query(
    `
    insert into app_setting(key, value, updated_at)
    values ($1, $2::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `,
    [SETTINGS_KEY, JSON.stringify(merged)],
  )
}

export async function getPublicModelSettings(): Promise<ModelSettings> {
  const internal = await getInternalModelSettings()
  const hasKey = Boolean(internal.apiKeyEncrypted) || Boolean(process.env.LLM_API_KEY)
  return {
    baseUrl: internal.baseUrl,
    model: internal.model,
    budgetDaily: internal.budgetDaily,
    overlimitAction: internal.overlimitAction,
    degradedModel: internal.degradedModel,
    enableSensitiveCheck: internal.enableSensitiveCheck,
    bannedWords: internal.bannedWords,
    sensitiveAction: internal.sensitiveAction,
    hasKey,
  }
}


