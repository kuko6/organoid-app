import type { z } from 'zod'

/** One line per problem ("measurement › metrics: …"); `root` names the value when the problem is the value itself. */
export function issueLines(error: z.ZodError, root: string): string[] {
  return error.issues.map((issue) => `${issue.path.map(String).join(' › ') || root}: ${issue.message}`)
}
