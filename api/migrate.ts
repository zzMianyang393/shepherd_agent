import { readdir, readFile } from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import { getPool } from './db.js'
import { readText } from './storage.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

async function backfillWordCounts(): Promise<void> {
  const pool = getPool()
  
  // 1. Backfill chapter_version word_count
  const versions = await pool.query('select id, content_ref from chapter_version where word_count = 0')
  for (const row of versions.rows) {
    try {
      const content = await readText(row.content_ref)
      const count = content ? content.replace(/\s/g, '').length : 0
      await pool.query('update chapter_version set word_count = $1 where id = $2', [count, row.id])
    } catch (e) {
      console.error(`Failed to backfill word count for version ${row.id}:`, e)
    }
  }

  // 2. Backfill chapter word_count
  const chapters = await pool.query(`
    select c.id, cv.word_count
    from chapter c
    join chapter_version cv on c.published_version_id = cv.id
    where c.word_count = 0
  `)
  for (const row of chapters.rows) {
    await pool.query('update chapter set word_count = $1 where id = $2', [row.word_count, row.id])
  }
}

export async function migrate(): Promise<void> {
  const pool = getPool()

  await pool.query(`
    create table if not exists schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
  `)

  const migrationsDir = path.join(rootDir, 'migrations')
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort()

  for (const filename of files) {
    const exists = await pool.query(
      'select filename from schema_migrations where filename = $1',
      [filename],
    )
    if (exists.rowCount) continue

    let sql = await readFile(path.join(migrationsDir, filename), 'utf8')
    if (process.env.SKIP_PG_EXTENSIONS) {
      sql = sql.replace(/^\s*create\s+extension\s+if\s+not\s+exists\s+.+?;\s*$/gim, '')
      sql = sql.replace(/\bvector\s*\(\s*\d+\s*\)/gim, 'text')
    }
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query(sql)
      await client.query(
        'insert into schema_migrations(filename) values ($1)',
        [filename],
      )
      await client.query('commit')
    } catch (e) {
      await client.query('rollback')
      throw e
    } finally {
      client.release()
    }
  }

  // Run self-healing backfill
  await backfillWordCounts()
}

