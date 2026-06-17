import crypto from 'crypto'
import { getPool } from './db.js'

export type JobType =
  | 'plan_series'
  | 'plan_chapter'
  | 'draft_scene'
  | 'draft_chapter'
  | 'qc_chapter'
  | 'fix_chapter'
  | 'expand_bible_entity'
  | 'generate_npc_batch'
  | 'extract_canon'
  | 'summarize'
  | 'embed'
  | 'publish'

export type JobStatus = 'queued' | 'running' | 'failed' | 'succeeded' | 'canceled'

export type JobRow = {
  id: string
  project_id: string
  chapter_id: string | null
  type: JobType
  status: JobStatus
  payload: any
  input_ref: string | null
  output_ref: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export async function enqueueJob(args: {
  projectId: string
  chapterId?: string
  type: JobType
  payload?: any
  inputRef?: string
}): Promise<string> {
  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into job(id, project_id, chapter_id, type, status, payload, input_ref, created_at, updated_at)
    values ($1, $2, $3, $4, 'queued', $5::jsonb, $6, now(), now())
  `,
    [
      id,
      args.projectId,
      args.chapterId || null,
      args.type,
      JSON.stringify(args.payload || {}),
      args.inputRef || null,
    ],
  )
  return id
}

export async function claimNextJob(): Promise<JobRow | null> {
  const pool = getPool()
  const client = await pool.connect()
  try {
    await client.query('begin')
    const lockSql = process.env.SKIP_PG_SKIP_LOCKED ? 'for update' : 'for update skip locked'
    const picked = await client.query<{ id: string }>(
      `
      select id
      from job
      where status = 'queued'
      order by created_at asc
      limit 1
      ${lockSql}
    `,
    )

    const id = picked.rows[0]?.id
    if (!id) {
      await client.query('commit')
      return null
    }

    const updated = await client.query<JobRow>(
      `
      update job
      set status = 'running', updated_at = now()
      where id = $1
      returning *
    `,
      [id],
    )
    await client.query('commit')
    return updated.rows[0] || null
  } catch (e) {
    await client.query('rollback')
    throw e
  } finally {
    client.release()
  }
}

export async function markJobSucceeded(args: {
  jobId: string
  outputRef?: string
}): Promise<void> {
  const pool = getPool()
  await pool.query(
    `
    update job
    set status = 'succeeded', output_ref = $2, error_message = null, updated_at = now()
    where id = $1
  `,
    [args.jobId, args.outputRef || null],
  )
}

export async function markJobFailed(args: {
  jobId: string
  errorMessage: string
}): Promise<void> {
  const pool = getPool()
  await pool.query(
    `
    update job
    set status = 'failed', error_message = $2, updated_at = now()
    where id = $1
  `,
    [args.jobId, args.errorMessage.slice(0, 2000)],
  )
}

export async function cancelJob(jobId: string): Promise<void> {
  const pool = getPool()
  await pool.query(
    `
    update job
    set status = 'canceled', updated_at = now()
    where id = $1 and status in ('queued', 'running')
  `,
    [jobId],
  )
}

export async function retryJob(jobId: string): Promise<void> {
  const pool = getPool()
  await pool.query(
    `
    update job
    set status = 'queued', error_message = null, updated_at = now()
    where id = $1 and status in ('failed', 'canceled')
  `,
    [jobId],
  )
}
