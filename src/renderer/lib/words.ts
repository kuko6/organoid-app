// Counting and listing in plain English, for summaries and notices.

/** "1 image", "12 images"; field names are pluralised the same simple way. */
export function count(n: number, word: string): string {
  return `${n} ${n === 1 || word.endsWith('s') ? word : `${word}s`}`
}

/** "GFP", "GFP and TRITC", "BF, GFP and TRITC". */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}
