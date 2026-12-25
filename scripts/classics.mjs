// Reflow public-domain text into stable, sentence-aligned reader pages.
import { writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

for (const [id, start] of [
  [11, 'CHAPTER I.\nDown the Rabbit-Hole'],
  [164, 'PART ONE\n'],
  [1342, 'It is a truth universally'],
]) {
  const source = execFileSync(
    'curl',
    ['-fsSL', 'https://www.gutenberg.org/cache/epub/' + id + '/pg' + id + '.txt'],
    { encoding: 'utf8', maxBuffer: 2e6 },
  ).replaceAll('\r', '')
  if (!source.includes(start)) throw Error('Unexpected source edition')
  const body =
    (id === 1342 ? 'CHAPTER I.\n\n' : '') +
    source
      .slice(source.indexOf(start))
      .split('*** END OF THE PROJECT')[0]
      .split('CHISWICK PRESS:')[0]
      .replace(/\[Illustration[^\]]*\]/gs, '')
      .replaceAll('_', '')
      .split(/\n\s*\n/)
      .map((p) => p.trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .join('\n\n')
  const pages = []
  let cursor = 0
  for (let n = 200; n > 1; n--) {
    const target = cursor + Math.floor((body.length - cursor) / n)
    const candidates = Array.from(
      body.slice(cursor, target + 200).matchAll(/[.!?][”’]?\s+|\n\n/g),
      (m) => cursor + m.index + m[0].length,
    )
    const best = candidates.sort((a, b) => Math.abs(target - a) - Math.abs(target - b))[0]
    const end = Math.abs(best - target) < 190 ? best : body.indexOf(' ', target)
    pages.push(body.slice(cursor, end).trim())
    cursor = end
  }
  pages.push(body.slice(cursor).trim())
  if (pages.some((p) => !p)) throw Error('Missing content')
  await writeFile('public/books/' + id + '.json', JSON.stringify(pages))
}
