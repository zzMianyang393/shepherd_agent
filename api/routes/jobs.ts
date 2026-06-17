import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'
import { cancelJob, retryJob } from '../jobQueue.js'

const router = Router()

router.get('/', async (req: Request, res: Response) => {
  const pool = getPool()
  const { projectId, status, type, limit } = req.query as {
    projectId?: string
    status?: string
    type?: string
    limit?: string
  }

  const params: any[] = []
  const where: string[] = []
  if (projectId) {
    params.push(projectId)
    where.push(`project_id = $${params.length}`)
  }
  if (status) {
    params.push(status)
    where.push(`status = $${params.length}`)
  }
  if (type) {
    params.push(type)
    where.push(`type = $${params.length}`)
  }

  const lim = Math.min(Math.max(Number(limit || 100), 1), 500)
  params.push(lim)

  const sql = `
    select *
    from job
    ${where.length ? `where ${where.join(' and ')}` : ''}
    order by created_at desc
    limit $${params.length}
  `

  const result = await pool.query(sql, params)
  res.json({ success: true, data: result.rows })
})

router.post('/:jobId\\:retry', async (req: Request, res: Response) => {
  await retryJob(req.params.jobId)
  res.json({ success: true })
})

router.post('/:jobId\\:cancel', async (req: Request, res: Response) => {
  await cancelJob(req.params.jobId)
  res.json({ success: true })
})

router.get('/:jobId/output', async (req: Request, res: Response) => {
  const pool = getPool()
  const job = await pool.query('select * from job where id = $1', [req.params.jobId])
  if (!job.rowCount) {
    res.status(404).json({ success: false, error: 'Job not found' })
    return
  }
  const outputRef = job.rows[0].output_ref
  if (!outputRef) {
    res.status(404).json({ success: false, error: 'Job has no output' })
    return
  }
  try {
    const { readText } = await import('../storage.js')
    const content = await readText(outputRef)
    res.json({ success: true, data: JSON.parse(content) })
  } catch (e) {
    res.status(500).json({ success: false, error: 'Failed to read job output' })
  }
})

export default router
