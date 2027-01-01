import { build } from 'esbuild'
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
}
if (import.meta.main) await buildPortal()
