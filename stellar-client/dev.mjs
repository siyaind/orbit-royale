import {handleArena} from '../trading/server.mjs'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
const port=+(process.env.PORT||3325)
process.env.ORBIT_ORIGIN='http://localhost:'+port
if(process.env.ORBIT_KEYS){
 const load=n=>readFileSync(process.env.ORBIT_KEYS+'/'+n,'utf8').trim()
 process.env.ORBIT_SPONSOR=load('sponsor')
 process.env.ORBIT_OPERATOR=load('operator')
}
if(!process.env.ORBIT_SPONSOR||!process.env.ORBIT_OPERATOR)throw Error('Configure your own Testnet deployment first. See STELLAR.md.')
const {default:chain}=await import('../api/stellar.js')
const {liveServer}=await import('../api/live.js')
const play=liveServer(null)
const server=createServer(async(req,res)=>{
 if(await handleArena(req,res))return
 if(req.url==='/api/stellar')return chain.emit('request',req,res)
 if(/^\/proofs\/[a-z0-9.]+$/i.test(req.url)){
   res.setHeader('content-type',req.url.endsWith('.js')?'application/javascript':req.url.endsWith('.wasm')?'application/wasm':'application/octet-stream')
   try{return res.end(readFileSync('dist'+req.url))}catch{res.statusCode=404;return res.end()}
 }
 res.setHeader('content-type','text/html; charset=utf-8')
 res.end(readFileSync('dist/index.html'))
})
server.on('upgrade',(req,socket,head)=>{
 if(req.headers.origin!==process.env.ORBIT_ORIGIN||req.headers.host!=='localhost:'+port)return socket.destroy()
 const target=req.url==='/api/live'?play:req.url==='/api/stellar'?chain:null
 if(!target)return socket.destroy()
 target.emit('upgrade',req,socket,head)
})
server.listen(port,'127.0.0.1',()=>console.log('Testnet enabled at '+process.env.ORBIT_ORIGIN))
