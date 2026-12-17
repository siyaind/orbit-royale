import { build } from 'esbuild'
import {copyFile,mkdir,writeFile,readFile,readdir} from 'node:fs/promises'
const read=path=>readFile(path,'utf8')
const testnet=process.env.ORBIT_TESTNET==='1'||!!process.env.VERCEL
const define={ORBIT_TESTNET:JSON.stringify(testnet)}
const data=await build({entryPoints:['src/game.js'],define,bundle:true,write:false,minify:true,target:'es2021',legalComments:'none',format:'iife'})
const font=await readFile('node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2')
let css=await read('src/game.css')
for(const file of (await readdir('src/games')).sort())if(file.endsWith('.css'))css+='\n'+await read('src/games/'+file)
for(const name of ['resort','progression','cashier','lobby','reactions'])css+='\n'+await read('src/'+name+'.css')
css="@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,"+font.toString('base64')+") format('woff2')}"+css
const notices=await Promise.all(['three','lucide','@fontsource-variable/outfit'].map(async name=> name+'\n'+await read('node_modules/'+name+'/LICENSE')))
const output=(await read('src/shell.html')).replace('/*css*/',()=>css).replace('/*code*/',()=>data.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')).replace('<!--credits-->',()=>notices.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;'))
await mkdir('dist',{recursive:true});await writeFile('dist/index.html',testnet?output.replaceAll('Local Stellar sandbox','Stellar Testnet').replaceAll('Stellar Sandbox','Stellar Testnet').replaceAll('Orbit Royale · Local','Orbit Royale · Testnet').replaceAll('claim local BAY','claim Testnet BAY').replaceAll('Local Stellar simulation','Stellar Testnet').replaceAll('local BAY','Testnet BAY'):output);console.log('Built Orbit Royale · '+output.length+' characters')



if(testnet){
 await mkdir('dist/proofs',{recursive:true})
 for(const file of ['worker.js','ride.wasm','ride.json','ride.zkey','notes.wasm','notes.json','notes.zkey']){
   await copyFile('proofs/'+file,'dist/proofs/'+file)
 }
 for(const path of ['build/snarkjs.min.js','COPYING'])await copyFile('node_modules/snarkjs/'+path,'dist/proofs/'+path.split('/').at(-1))
}
