import crypto from 'crypto'
import { newDb } from 'pg-mem'
import { setPoolForTests } from '../api/db.js'
import { migrate } from '../api/migrate.js'
import {
  claimNextJob,
  enqueueJob,
  markJobFailed,
  markJobSucceeded,
} from '../api/jobQueue.js'

process.env.SKIP_PG_EXTENSIONS = '1'
process.env.SKIP_PG_SKIP_LOCKED = '1'

async function main() {
  const db = newDb({ autoCreateForeignKeyIndices: true })
  const pgMem = db.adapters.createPg()
  const pool = new pgMem.Pool()
  setPoolForTests(pool as any)

  await migrate()

  const projectId = crypto.randomUUID()
  await pool.query(
    `
    insert into project(id, title, genre, style_guide, target_total_words)
    values ($1, $2, $3, $4, $5)
  `,
    [projectId, 'SelfTest', 'Test', 'Test', 1000],
  )

  const jobId = await enqueueJob({
    projectId,
    type: 'draft_chapter',
    payload: { mode: 'selftest' },
  })

  const job = await claimNextJob()
  if (!job || job.id !== jobId) {
    throw new Error('claimNextJob failed')
  }

  await markJobSucceeded({ jobId: job.id, outputRef: 'ok' })

  const job2Id = await enqueueJob({
    projectId,
    type: 'expand_bible_entity',
    payload: { entityId: 'x' },
  })
  const job2 = await claimNextJob()
  if (!job2 || job2.id !== job2Id) {
    throw new Error('claimNextJob (2) failed')
  }
  await markJobFailed({ jobId: job2.id, errorMessage: 'expected' })

  const rows = await pool.query('select status from job order by created_at asc')
  if (rows.rows.length !== 2) throw new Error('job rows mismatch')
}

main()
