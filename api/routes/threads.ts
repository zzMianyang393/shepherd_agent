import crypto from 'crypto'
import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'

const router = Router()

router.get('/projects/:projectId/threads', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    'select * from thread where project_id = $1 order by created_at asc',
    [req.params.projectId],
  )
  res.json({ success: true, data: result.rows })
})

router.post('/projects/:projectId/threads', async (req: Request, res: Response) => {
  const { title, status, plannedResolveVolumeFrom, plannedResolveVolumeTo } = req.body || {}
  if (!title) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into thread(id, project_id, title, status, planned_resolve_volume_from, planned_resolve_volume_to, created_at, updated_at)
    values ($1, $2, $3, $4, $5, $6, now(), now())
  `,
    [
      id,
      req.params.projectId,
      title,
      status || 'open',
      plannedResolveVolumeFrom ?? null,
      plannedResolveVolumeTo ?? null,
    ],
  )

  const created = await pool.query('select * from thread where id = $1', [id])
  res.status(201).json({ success: true, data: created.rows[0] })
})

router.patch('/threads/:threadId', async (req: Request, res: Response) => {
  const { title, status, plannedResolveVolumeFrom, plannedResolveVolumeTo } = req.body || {}
  const pool = getPool()
  await pool.query(
    `
    update thread
    set
      title = coalesce($2, title),
      status = coalesce($3, status),
      planned_resolve_volume_from = coalesce($4, planned_resolve_volume_from),
      planned_resolve_volume_to = coalesce($5, planned_resolve_volume_to),
      updated_at = now()
    where id = $1
  `,
    [
      req.params.threadId,
      title || null,
      status || null,
      plannedResolveVolumeFrom ?? null,
      plannedResolveVolumeTo ?? null,
    ],
  )

  const result = await pool.query('select * from thread where id = $1', [req.params.threadId])
  if (!result.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  res.json({ success: true, data: result.rows[0] })
})

router.get('/threads/:threadId/events', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    `select te.*, c.title as chapter_title, c.chapter_no, c.volume_no
     from thread_event te
     left join chapter c on te.chapter_id = c.id
     where te.thread_id = $1
     order by te.created_at asc`,
    [req.params.threadId],
  )
  res.json({ success: true, data: result.rows })
})

router.post('/threads/:threadId/events', async (req: Request, res: Response) => {
  const { chapterId, action, note } = req.body || {}
  if (!action) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into thread_event(id, thread_id, chapter_id, action, note, created_at)
    values ($1, $2, $3, $4, $5, now())
  `,
    [id, req.params.threadId, chapterId || null, action, note || ''],
  )

  const created = await pool.query('select * from thread_event where id = $1', [id])
  res.status(201).json({ success: true, data: created.rows[0] })
})

export default router
