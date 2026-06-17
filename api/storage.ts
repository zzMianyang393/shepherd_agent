import { mkdir, readFile, writeFile } from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

export function getDataDir(): string {
  return process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(rootDir, 'data')
}

export async function ensureDir(p: string): Promise<void> {
  await mkdir(p, { recursive: true })
}

export async function writeText(ref: string, content: string): Promise<void> {
  const dataDir = getDataDir()
  const abs = path.join(dataDir, ref)
  await ensureDir(path.dirname(abs))
  await writeFile(abs, content, 'utf8')
}

export async function readText(ref: string): Promise<string> {
  const dataDir = getDataDir()
  const abs = path.join(dataDir, ref)
  return await readFile(abs, 'utf8')
}

