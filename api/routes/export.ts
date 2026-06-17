import { Router, type Request, type Response } from 'express'
import { getPool } from '../db.js'
import { readText } from '../storage.js'

const router = Router()

router.get('/projects/:projectId/export', async (req: Request, res: Response) => {
  const pool = getPool()
  const { volumeFrom, volumeTo, chapterFrom, chapterTo } = req.query as {
    volumeFrom?: string
    volumeTo?: string
    chapterFrom?: string
    chapterTo?: string
  }

  const projectRes = await pool.query('select * from project where id = $1', [req.params.projectId])
  if (!projectRes.rowCount) {
    res.status(404).json({ success: false, error: 'Not found' })
    return
  }
  const project = projectRes.rows[0]

  let sql = `
    select c.*, cv.content_ref, cv.version_no
    from chapter c
    join chapter_version cv on cv.chapter_id = c.id and cv.id = c.published_version_id
    where c.project_id = $1 and c.status = 'published'
  `
  const params: any[] = [req.params.projectId]

  if (volumeFrom) {
    params.push(Number(volumeFrom))
    sql += ` and c.volume_no >= $${params.length}`
  }
  if (volumeTo) {
    params.push(Number(volumeTo))
    sql += ` and c.volume_no <= $${params.length}`
  }
  if (chapterFrom) {
    params.push(Number(chapterFrom))
    sql += ` and c.chapter_no >= $${params.length}`
  }
  if (chapterTo) {
    params.push(Number(chapterTo))
    sql += ` and c.chapter_no <= $${params.length}`
  }

  sql += ' order by c.volume_no asc, c.chapter_no asc'

  const result = await pool.query(sql, params)

  const lines: string[] = [`# ${project.title}`, '', `> 导出时间：${new Date().toLocaleString()}`, '']

  for (const row of result.rows) {
    const content = await readText(row.content_ref).catch(() => '[内容读取失败]')
    lines.push(`\n---\n\n## 第${row.chapter_no}章 · ${row.title}\n\n${content}\n`)
  }

  const markdown = lines.join('\n')

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${project.title}_导出.md"`)
  res.send(markdown)
})

export default router
