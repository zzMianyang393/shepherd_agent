import crypto from 'crypto'
import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'
import { readText, writeText } from '../storage.js'
import { enqueueJob } from '../jobQueue.js'

const router = Router()

router.get('/:chapterId', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query('select * from chapter where id = $1', [
    req.params.chapterId,
  ])
  if (!result.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  res.json({ success: true, data: result.rows[0] })
})

router.get('/:chapterId/versions', async (req: Request, res: Response) => {
  const pool = getPool()
  const result = await pool.query(
    'select * from chapter_version where chapter_id = $1 order by version_no desc',
    [req.params.chapterId],
  )
  res.json({ success: true, data: result.rows })
})

router.get('/:chapterId/content', async (req: Request, res: Response) => {
  const pool = getPool()
  const { versionId } = req.query as { versionId?: string }
  const chapter = await pool.query('select * from chapter where id = $1', [
    req.params.chapterId,
  ])
  if (!chapter.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }

  let versionRow: any | undefined
  if (versionId) {
    const v = await pool.query(
      'select * from chapter_version where id = $1 and chapter_id = $2',
      [versionId, req.params.chapterId],
    )
    versionRow = v.rows[0]
  } else {
    const publishedVersionId = chapter.rows[0].published_version_id
    if (publishedVersionId) {
      const v = await pool.query('select * from chapter_version where id = $1', [
        publishedVersionId,
      ])
      versionRow = v.rows[0]
    } else {
      const v = await pool.query(
        'select * from chapter_version where chapter_id = $1 order by version_no desc limit 1',
        [req.params.chapterId],
      )
      versionRow = v.rows[0]
    }
  }

  if (!versionRow) {
    res.status(404).json({ success: false, error: 'Version not found' })
    return
  }

  const content = await readText(versionRow.content_ref)
  res.json({ success: true, data: { versionId: versionRow.id, content } })
})

router.post('/:chapterId\\:lock', async (req: Request, res: Response) => {
  const pool = getPool()
  await pool.query(
    `
    update chapter
    set status = 'locked', updated_at = now()
    where id = $1
  `,
    [req.params.chapterId],
  )
  res.json({ success: true })
})

router.post('/:chapterId\\:rollback', async (req: Request, res: Response) => {
  const { versionId } = req.body || {}
  if (!versionId) {
    res.status(400).json({ success: false, error: 'Invalid payload' })
    return
  }

  const pool = getPool()
  const chapter = await pool.query('select * from chapter where id = $1', [
    req.params.chapterId,
  ])
  if (!chapter.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }

  const version = await pool.query(
    'select * from chapter_version where id = $1 and chapter_id = $2',
    [versionId, req.params.chapterId],
  )
  if (!version.rowCount) {
    res.status(404).json({ success: false, error: 'Version not found' })
    return
  }

  const nextVersionNoRes = await pool.query<{ max: number }>(
    'select coalesce(max(version_no), 0) as max from chapter_version where chapter_id = $1',
    [req.params.chapterId],
  )
  const nextVersionNo = Number(nextVersionNoRes.rows[0]?.max || 0) + 1
  const content = await readText(version.rows[0].content_ref)

  const newVersionId = crypto.randomUUID()
  const contentRef = `projects/${chapter.rows[0].project_id}/chapters/${req.params.chapterId}/v${nextVersionNo}.md`
  await writeText(contentRef, content)

  const wordCount = content ? content.replace(/\s/g, '').length : 0

  await pool.query(
    `
    insert into chapter_version(id, chapter_id, version_no, source, content_ref, word_count, created_at)
    values ($1, $2, $3, 'rollback', $4, $5, now())
  `,
    [newVersionId, req.params.chapterId, nextVersionNo, contentRef, wordCount],
  )

  await pool.query(
    `
    update chapter
    set published_version_id = $2, status = 'published', word_count = $3, updated_at = now()
    where id = $1
  `,
    [req.params.chapterId, newVersionId, wordCount],
  )

  res.json({ success: true, data: { versionId: newVersionId } })
})

router.post('/:chapterId/jobs\\:qc', async (req: Request, res: Response) => {
  const pool = getPool()
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'qc_chapter', payload: { chapterId: req.params.chapterId } })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:chapterId/jobs\\:fix', async (req: Request, res: Response) => {
  const pool = getPool()
  const { qcReportRef } = req.body || {}
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'fix_chapter', payload: { chapterId: req.params.chapterId, qcReportRef } })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:chapterId/jobs\\:extract-canon', async (req: Request, res: Response) => {
  const pool = getPool()
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'extract_canon', payload: { chapterId: req.params.chapterId } })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:chapterId/jobs\\:summarize', async (req: Request, res: Response) => {
  const pool = getPool()
  const { scope } = req.body || {}
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'summarize', payload: { chapterId: req.params.chapterId, scope: scope || 'chapter' } })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:chapterId/jobs\\:embed', async (req: Request, res: Response) => {
  const pool = getPool()
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'embed', payload: { chapterId: req.params.chapterId } })
  res.status(202).json({ success: true, data: { jobId } })
})

router.post('/:chapterId/jobs\\:publish', async (req: Request, res: Response) => {
  const pool = getPool()
  const { versionId } = req.body || {}
  const chapter = await pool.query('select * from chapter where id = $1', [req.params.chapterId])
  if (!chapter.rowCount) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const jobId = await enqueueJob({ projectId: chapter.rows[0].project_id, chapterId: req.params.chapterId, type: 'publish', payload: { chapterId: req.params.chapterId, versionId } })
  res.status(202).json({ success: true, data: { jobId } })
})

export default router

