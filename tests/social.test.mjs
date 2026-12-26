import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'

test('share cards use absolute URLs, accessible descriptions and matching image sizes', () => {
  const html = readFileSync('dist/index.html', 'utf8')
  const tags = new Map(
    Array.from(html.matchAll(/<meta\s+(?:property|name)="([^"]+)"\s+content="([^"]+)"/g), (m) => [
      m[1],
      m[2],
    ]),
  )
  const site = 'https://deduckproject.github.io/lava-lamp/'
  assert.equal(tags.get('og:url'), site)
  assert.equal(tags.get('twitter:card'), 'summary_large_image')
  for (const [key, file, height] of [
    ['og', 'share.png', 630],
    ['twitter', 'share-x.png', 600],
  ]) {
    assert.equal(tags.get(key + ':image'), site + file)
    assert.ok(tags.get(key + ':image:alt'))
    const image = PNG.sync.read(readFileSync('dist/' + file))
    assert.equal(image.width, 1200)
    assert.equal(image.height, height)
  }
})
