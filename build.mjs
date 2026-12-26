import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'

async function bundle() {
  const { outputFiles } = await build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    write: false,
    target: 'es2022',
    loader: { '.glsl': 'text' },
    minify: true,
  })
  const html = await readFile('src/index.html', 'utf8')
  const css = await readFile('src/style.css', 'utf8')
  const font = await readFile(
    'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    'base64',
  )
  const license = await readFile('node_modules/@fontsource-variable/manrope/LICENSE', 'utf8')
  return html
    .replace('/*style*/', () => css.replace('FONT_DATA', font))
    .replace('/*app*/', () => outputFiles[0].text)
    .replace('</html>', () => '<!-- Manrope\n' + license.replace(/ +$/gm, '') + '\n-->\n</html>')
}

if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT || 5173)
  createServer(async (req, res) => {
    if (req.url.split('?')[0] !== '/') return res.writeHead(404).end()
    try {
      const html = await bundle()
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(html)
    } catch (error) {
      res.writeHead(500).end(String(error))
    }
  }).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
} else {
  await mkdir('dist', { recursive: true })
  await writeFile('dist/index.html', await bundle())
}
