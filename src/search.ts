export type Part = { page: number; content: string }
// Keep a small overlap without crossing the page boundary used in citations.
export function splitPages(pages: string[]) {
  const parts: Part[] = []
  pages.forEach((raw, i) => {
    const text = raw.replaceAll('\0', '').trim()
    let start = 0
    while (start < text.length) {
      let end = Math.min(text.length, start + 1150)
      if (end < text.length) {
        const boundary = text.lastIndexOf(' ', end)
        if (boundary > start + 900) end = boundary
      }
      const content = text.slice(start, end).trim()
      if (content) parts.push({ content, page: i + 1 })
      if (end === text.length) break
      start = end - 110
    }
  })
  return parts
}

export const terms = (q: string) =>
  [...new Set(q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter(
    (t) =>
      t.length > 1 &&
      !'a an and are as at be by can could did do does for from had has have he her him his how in into is it its me of on or she that the their them there they this to was were what when where which who why will with would you about tell'
        .split(' ')
        .includes(t),
  )

export function rank<T extends Part>(parts: T[], question: string) {
  const words = terms(question)
  const hits = parts.map((part) => {
    const text = part.content.toLowerCase()
    return { part, counts: words.map((w) => text.split(w).length - 1) }
  })
  const weights = words.map((_, i) =>
    Math.log(1 + hits.length / (1 + hits.filter((h) => h.counts[i]).length)),
  )
  return hits
    .map(({ part, counts }) => ({
      part,
      score: counts.reduce((s, n, i) => s + (weights[i] * n) / (n + 0.5), 0),
    }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((h) => h.part)
}

export function segments(text: string) {
  const list: string[] = []
  while (text.trim()) {
    text = text.trim()
    let end = 190
    if (text.length > 190) {
      const head = text.slice(0, end)
      const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '))
      end = stop > 60 ? stop + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : end
    }
    list.push(text.slice(0, end))
    text = text.slice(end)
  }
  return list
}
