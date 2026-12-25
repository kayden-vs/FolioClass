import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { splitPages, rank, segments } from '../src/search.ts'
import { answer } from '../supabase/functions/study/groq.ts'
const books = [11, 164, 1342].map((id) => JSON.parse(readFileSync('public/books/' + id + '.json')))
test('600 nonempty pages retain page identity after splitting', () => {
  for (const pages of books) {
    assert.equal(pages.length, 200)
    const parts = splitPages(pages)
    assert.equal(new Set(parts.map((p) => p.page)).size, 200)
    for (const p of parts)
      assert.ok(p.content.length <= 1150 && pages[p.page - 1].includes(p.content))
  }
})
test('search across three titles', () => {
  const parts = books.flatMap((pages, i) => splitPages(pages).map((p) => ({ ...p, i })))
  for (const [i, q] of ['White Rabbit', 'Captain Nemo', 'Mr Darcy'].entries())
    assert.equal(rank(parts, q)[0].i, i)
  assert.equal(rank(parts, 'zzzzzunrelated').length, 0)
})
test('speech preserves words under the segment cap', () => {
  for (const pages of books)
    for (const p of pages) {
      const chunks = segments(p)
      assert.ok(chunks.every((s) => s.length <= 190 && s.length > 0))
      assert.equal(chunks.join('').replace(/\s/g, ''), p.replace(/\s/g, ''))
    }
})
test('answers only reference retrieved pages and abstain on invalid evidence', async (t) => {
  const p = { book_id: 'sea', page: 43, title: 'Sea', content: 'passage' }
  let sources = [9, 1, 1, 0]
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ answer: 'test', sources }) } }],
    }),
  )
  assert.deepEqual((await answer('test', 'why?', [p])).sources, [p])
  sources = [987]
  assert.match((await answer('test', 'why?', [p])).answer, /couldn’t find/)
})
