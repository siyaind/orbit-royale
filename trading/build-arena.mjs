import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { readFile, copyFile, mkdir } from 'node:fs/promises'
const read = path => readFile(path, 'utf8')
export async function buildArena(out) {
  await mkdir(out,{recursive:true})
  await build({
    entryPoints:['trading/src/app.js'], outfile:out+'/arena.js', bundle:true,
    target:'es2022', format:'esm', minify:true, loader:{'.woff2':'dataurl','.woff':'dataurl'},
    legalComments:'eof',
    banner:{js:'/*! Adapted from Mirage Bay\n'+(await read('trading/LICENSE'))+'\n*/'},
  })
  await copyFile('trading/arena.html',out+'/arena.html')
  await copyFile('trading/orbit.svg',out+'/orbit.svg')
}

export async function buildPortal(out = 'dist') {
  await buildArena(out)
  await copyFile('trading/portal.html', out+'/index.html')
  await copyFile('trading/palm-plaza.png', out+'/palm-plaza.png')
  // Keep the optional video out of the git checkout and the initial page load.
  const url='https://github.com/siyaind/orbit-royale/releases/download/v1.1.0/Orbit-Royale.mp4'
  let src=url
  if (process.env.VERCEL) {
    try {
      const response=await fetch(url,{signal:AbortSignal.timeout(45000)})
      if (!response.ok) throw Error('Release asset unavailable')
      const bytes=Buffer.from(await response.arrayBuffer())
      if (createHash('sha256').update(bytes).digest('hex') !==
          '9c2c744bdb165d46cb2feea322d74d01a1c404eba150edede3baebdc84b91fec')
        throw Error('Unexpected video checksum')
      await writeFile(out+'/Orbit-Royale.mp4',bytes)
      src='/Orbit-Royale.mp4'
    } catch {
      console.warn('Video could not be bundled. Using the release URL.')
    }
  }
  await writeFile(out+'/demo.html',(await read('trading/demo.html')).replace('/Orbit-Royale.mp4',src))
}
if (import.meta.main) await buildPortal()
