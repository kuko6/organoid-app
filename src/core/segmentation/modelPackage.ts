import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'

// A model package is a folder: manifest.json plus the ONNX graphs it names.
// if-analysis writes them (model_export.export_sam_onnx); the manifest says
// how the app must prepare the image for the graphs.

const FileSchema = z.object({ file: z.string().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number() })

const ManifestSchema = z.object({
  formatVersion: z.literal(1),
  family: z.literal('sam'),
  name: z.string(),
  architecture: z.string(),
  input: z.object({
    /** Named inputs; the project's settings map a channel to each. */
    slots: z.array(z.string().min(1)).min(1),
    normalization: z.object({ kind: z.literal('percentile'), low: z.number(), high: z.number() }),
    longestSide: z.number().int().positive(),
    resample: z.literal('pil-bilinear'),
    pixelMean: z.tuple([z.number(), z.number(), z.number()]),
    pixelStd: z.tuple([z.number(), z.number(), z.number()]),
  }),
  output: z.object({
    maskThreshold: z.number(),
    multimaskTokens: z.array(z.number().int().nonnegative()).min(1),
    /** SAM's mask for unambiguous (multi-prompt) input; token 0 in SAM's decoder. */
    singleMaskToken: z.number().int().nonnegative().default(0),
  }),
  files: z.object({ encoder: FileSchema, prompt_decoder: FileSchema }),
})

export type ModelManifest = z.infer<typeof ManifestSchema>

export type ModelPackage = { manifest: ModelManifest; encoder: string; decoder: string }

/**
 * Reads and checks a package: the manifest must parse and every graph must
 * match its recorded SHA-256, so a half-copied or mixed export is refused
 * instead of producing wrong outlines.
 */
export async function loadModelPackage(directory: string): Promise<ModelPackage> {
  let raw: string
  try {
    raw = await readFile(path.join(directory, 'manifest.json'), 'utf8')
  } catch {
    throw new Error(`No segmentation model in ${directory}. Export one with if-analysis' model_export.export_sam_onnx.`)
  }
  const manifest = ManifestSchema.parse(JSON.parse(raw))
  const encoder = path.join(directory, manifest.files.encoder.file)
  const decoder = path.join(directory, manifest.files.prompt_decoder.file)
  for (const [file, expected] of [
    [encoder, manifest.files.encoder.sha256],
    [decoder, manifest.files.prompt_decoder.sha256],
  ] as const) {
    if ((await sha256(file)) !== expected) {
      throw new Error(`${path.basename(file)} in ${directory} doesn't match its manifest; export the model again.`)
    }
  }
  return { manifest, encoder, decoder }
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject)
  })
}
