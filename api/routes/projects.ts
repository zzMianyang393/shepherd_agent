import crypto from 'crypto'
import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'
import { enqueueJob } from '../jobQueue.js'

const router = Router()

router.get('/', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(`
    select p.*,
      coalesce((select sum(word_count) from chapter where project_id = p.id and status = 'published'), 0)::int as word_count,
      coalesce((select count(*) from chapter where project_id = p.id), 0)::int as chapter_count
    from project p
    order by p.created_at desc
  `)
  res.json({ success: true, data: result.rows })
})

router.post('/', async (req: Request, res: Response) => {
  const { title, genre, styleGuide, targetTotalWords } = req.body || {}
  if (!title || !genre || !styleGuide || !targetTotalWords) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const id = crypto.randomUUID()
  await pool.query(
    `
    insert into project(id, title, genre, style_guide, target_total_words, created_at, updated_at)
    values ($1, $2, $3, $4, $5, now(), now())
  `,
    [id, title, genre, styleGuide, Number(targetTotalWords)],
  )

  const created = await pool.query(`
    select p.*,
      coalesce((select sum(word_count) from chapter where project_id = p.id and status = 'published'), 0)::int as word_count,
      coalesce((select count(*) from chapter where project_id = p.id), 0)::int as chapter_count
    from project p
    where p.id = $1
  `, [id])
  res.status(201).json({ success: true, data: created.rows[0] })
})

router.get('/:projectId', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(`
    select p.*,
      coalesce((select sum(word_count) from chapter where project_id = p.id and status = 'published'), 0)::int as word_count,
      coalesce((select count(*) from chapter where project_id = p.id), 0)::int as chapter_count
    from project p
    where p.id = $1
  `, [req.params.projectId])
  if (!result.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  res.json({ success: true, data: result.rows[0] })
})

router.patch('/:projectId', async (req: Request, res: Response) => {
  const { title, genre, styleGuide, targetTotalWords } = req.body || {}
  const pool = getPool()
  await pool.query(
    `
    update project
    set
      title = coalesce($2, title),
      genre = coalesce($3, genre),
      style_guide = coalesce($4, style_guide),
      target_total_words = coalesce($5, target_total_words),
      updated_at = now()
    where id = $1
  `,
    [
      req.params.projectId,
      title || null,
      genre || null,
      styleGuide || null,
      typeof targetTotalWords === 'number' ? targetTotalWords : null,
    ],
  )

  const result = await pool.query('select * from project where id = $1', [
    req.params.projectId,
  ])
  if (!result.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  res.json({ success: true, data: result.rows[0] })
})

router.get('/:projectId/chapters', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    'select * from chapter where project_id = $1 order by volume_no asc, chapter_no asc',
    [req.params.projectId],
  )
  res.json({ success: true, data: result.rows })
})

router.post('/:projectId/chapters\\:generate-next', async (req: Request, res: Response) => {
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
    type: 'draft_chapter',
    payload: { mode: 'generate_next' },
  })

  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:projectId/jobs\\:plan-series', async (req: Request, res: Response) => {
  const pool = getPool()
  const project = await pool.query('select id from project where id = $1', [req.params.projectId])
  if (!project.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }

  const jobId = await enqueueJob({
    projectId: req.params.projectId,
    type: 'plan_series',
    payload: {},
  })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:projectId/jobs\\:plan-chapter', async (req: Request, res: Response) => {
  const pool = getPool()
  const project = await pool.query('select id from project where id = $1', [req.params.projectId])
  if (!project.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }

  const jobId = await enqueueJob({
    projectId: req.params.projectId,
    type: 'plan_chapter',
    payload: {},
  })
  res.status(202).json({ success: true, data: { jobId } })
})

router.get('/:projectId/token-stats', async (req: Request, res: Response) => {
  const pool = getPool()
  try {
    const totalStatsRes = await pool.query(
      `select 
        coalesce(sum(prompt_tokens), 0)::int as prompt_tokens,
        coalesce(sum(completion_tokens), 0)::int as completion_tokens,
        coalesce(sum(total_tokens), 0)::int as total_tokens,
        coalesce(sum(cost_usd), 0)::numeric as cost_usd
       from token_usage
       where project_id = $1`,
      [req.params.projectId]
    )
    const dailyStatsRes = await pool.query(
      `select 
        coalesce(sum(cost_usd), 0)::numeric as daily_cost_usd
       from token_usage
       where project_id = $1 and created_at >= current_date`,
      [req.params.projectId]
    )
    res.json({
      success: true,
      data: {
        total: totalStatsRes.rows[0],
        daily: dailyStatsRes.rows[0]
      }
    })
  } catch (e) {
    res.status(500).json({ success: false, error: e instanceof Error ? e.message : String(e) })
  }
})

export default router

