import pg from 'pg'

let pool: pg.Pool | undefined

export function getPool(): pg.Pool {
  if (pool) return pool

  const connectionString = process.env.DATABASE_URL
  pool = new pg.Pool(
    connectionString
      ? { connectionString }
      : {
          host: process.env.PGHOST || 'localhost',
          port: Number(process.env.PGPORT || 5432),
          user: process.env.PGUSER || 'postgres',
          password: process.env.PGPASSWORD || 'postgres',
          database: process.env.PGDATABASE || 'novel_agent',
        },
  )

  return pool
}

export function setPoolForTests(next: pg.Pool | undefined): void {
  pool = next
}
