import { mkdir, open, rename, unlink } from 'node:fs/promises'
import path from 'node:path'

/**
 * Write via a temp file in the same directory, fsync, then rename. A crash or
 * power cut leaves either the old file or the new one, never a torn file:
 * rename is atomic within one filesystem, which a same-directory temp file
 * guarantees.
 */
export async function writeFileAtomic(file: string, data: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  const handle = await open(temp, 'w')
  try {
    await handle.writeFile(data, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await rename(temp, file)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
}
