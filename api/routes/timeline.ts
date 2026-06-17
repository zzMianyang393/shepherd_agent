import crypto from 'crypto'
import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'

const router = Router()

router.get('/projects/:projectId/timeline/events', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    `select ce.*, c.title as chapter_title, c.chapter_no, c.volume_no
     from canon_event ce
     left join chapter c on ce.chapter_id = c.id
     where c.project_id = $1
     order by ce.created_at asc`,
    [req.params.projectId],
  )
  res.json({ success: true, data: result.rows })
})

router.post('/projects/:projectId/timeline/events', async (req: Request, res: Response) => {
  const { chapterId, kind, diff } = req.body || {}
  if (!chapterId || !kind) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into canon_event(id, chapter_id, kind, diff, created_at)
    values ($1, $2, $3, $4::jsonb, now())
  `,
    [id, chapterId, kind, JSON.stringify(diff || {})],
  )

  const created = await pool.query('select * from canon_event where id = $1', [id])
  res.status(201).json({ success: true, data: created.rows[0] })
})

export default router
