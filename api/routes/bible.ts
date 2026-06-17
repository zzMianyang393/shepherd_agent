import crypto from 'crypto'
import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'
import { enqueueJob } from '../jobQueue.js'

import { readText } from '../storage.js'

const router = Router()

router.get('/projects/:projectId/bible/entities', async (req: Request, res: Response) => {
  const pool = getPool()
  const { type, q } = req.query as { type?: string; q?: string }

  const params: any[] = [req.params.projectId]
  let where = 'project_id = $1'
  if (type) {
    params.push(type)
    where += ` and type = $${params.length}`
  }
  if (q) {
    params.push(`%${q}%`)
    where += ` and name ilike $${params.length}`
  }

  const result = await pool.query(
    `select * from bible_entity where ${where} order by type asc, name asc`,
    params,
  )
  res.json({ success: true, data: result.rows })
})

router.post('/projects/:projectId/bible/entities', async (req: Request, res: Response) => {
  const { type, name, data } = req.body || {}
  if (!type || !name) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into bible_entity(id, project_id, type, name, data, created_at, updated_at)
    values ($1, $2, $3, $4, $5::jsonb, now(), now())
    on conflict (project_id, type, name)
    do update set data = excluded.data, updated_at = now()
  `,
    [id, req.params.projectId, type, name, JSON.stringify(data || {})],
  )

  const result = await pool.query(
    'select * from bible_entity where project_id = $1 and type = $2 and name = $3',
    [req.params.projectId, type, name],
  )
  res.status(201).json({ success: true, data: result.rows[0] })
})

router.post('/bible/entities/:entityId\\:expand', async (req: Request, res: Response) => {
  const { focus, depth, mode } = req.body || {}
  const pool = getPool()
  const entity = await pool.query('select * from bible_entity where id = $1', [
    req.params.entityId,
  ])
  if (!entity.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }

  const jobId = await enqueueJob({
    projectId: entity.rows[0].project_id,
    type: 'expand_bible_entity',
    payload: {
      entityId: req.params.entityId,
      focus: typeof focus === 'string' ? focus : '补全背景、动机、口癖、关系、禁忌与能力边界',
      depth: typeof depth === 'string' ? depth : 'medium',
      mode: typeof mode === 'string' ? mode : 'merge',
    },
  })

  res.status(202).json({ success: true, data: { jobId } })
})

router.post(
  '/projects/:projectId/bible\\:npcs-generate',
  async (req: Request, res: Response) => {
    const { count, archetype } = req.body || {}
    const pool = getPool()
    const project = await pool.query('select id from project where id = $1', [
      req.params.projectId,
    ])
    if (!project.rowCount) {
      res.status(404).json({ success: false, error: 'Not found' })
      return
    }

    const jobId = await enqueueJob({
      projectId: req.params.projectId,
      type: 'generate_npc_batch',
      payload: {
        count: typeof count === 'number' ? count : 10,
        archetype: typeof archetype === 'string' ? archetype : '配角与路人角色混合',
      },
    })

    res.status(202).json({ success: true, data: { jobId } })
  },
)

router.post('/bible/entities/:entityId/adopt', async (req: Request, res: Response) => {
  const { jobId } = req.body || {}
  if (!jobId) {
    res.status(400).json({ success: false, error: 'Missing jobId' })
    return
  }

  const pool = getPool()
  const jobRes = await pool.query('select * from job where id = $1', [jobId])
  if (!jobRes.rowCount) {
    res.status(404).json({ success: false, error: 'Job not found' })
    return
  }

  const outputRef = jobRes.rows[0].output_ref
  if (!outputRef) {
    res.status(400).json({ success: false, error: 'Job has no output' })
    return
  }

  try {
    const raw = await readText(outputRef)
    const parsed = JSON.parse(raw)
    const nextData = parsed.merged
    if (!nextData) {
      res.status(400).json({ success: false, error: 'No merged data found in job output' })
      return
    }

    await pool.query(
      'update bible_entity set data = $2::jsonb, updated_at = now() where id = $1',
      [req.params.entityId, JSON.stringify(nextData)]
    )

    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e instanceof Error ? e.message : String(e) })
  }
})

router.get('/bible/entities/:entityId/history', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    'select * from bible_entity_history where entity_id = $1 order by created_at desc',
    [req.params.entityId]
  )
  res.json({ success: true, data: result.rows })
})

router.post('/bible/entities/:entityId/restore', async (req: Request, res: Response) => {
  const { historyId } = req.body || {}
  if (!historyId) {
    res.status(400).json({ success: false, error: 'Missing historyId' })
    return
  }

  const pool = getPool()
  const historyRes = await pool.query(
    'select * from bible_entity_history where id = $1 and entity_id = $2',
    [historyId, req.params.entityId]
  )
  if (!historyRes.rowCount) {
    res.status(404).json({ success: false, error: 'History record not found' })
    return
  }

  const targetData = historyRes.rows[0].data
  await pool.query(
    'update bible_entity set data = $2::jsonb, updated_at = now() where id = $1',
    [req.params.entityId, JSON.stringify(targetData)]
  )

  res.json({ success: true, data: targetData })
})

export default router

