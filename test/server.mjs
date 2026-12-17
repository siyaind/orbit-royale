import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {request} from 'node:http'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import WebSocket from 'ws'

const host='127.0.0.1'
async function until(fn){
 const deadline=Date.now()+6000
 while(!fn()){
   if(Date.now()>=deadline)throw Error('Timed out awaiting local server response')
   await sleep(10)
 }
 return fn()
}

test('loopback server enforces origins, isolates invitations and recovers private players on restart',{timeout:30000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'orbit-http-'))
 let proc
 const sockets=[]
 async function stop(){
   for(const socket of sockets.splice(0))socket.terminate()
   if(proc?.exitCode===null&&!proc.signalCode){
     const exited=once(proc,'exit')
     proc.kill('SIGTERM')
     const timer=setTimeout(()=>proc.kill('SIGKILL'),3000)
     try{await exited}finally{clearTimeout(timer)}
   }
 }
 t.after(async()=>{try{await stop()}finally{await rm(dir,{recursive:true,force:true})}})
 const probe=createServer().listen(0,host)
 await once(probe,'listening')
 const {port}=probe.address()
 await new Promise(resolve=>probe.close(resolve))
 const origin='http://localhost:'+port, url='ws://'+host+':'+port+'/api/live'
 async function start(){
   // Deliberately omit all inherited TLS/LAN settings and credentials.
   proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),
     env:{PORT:String(port),BAY_STATE:join(dir,'state.json')},stdio:['ignore','pipe','pipe']})
   let out='',err=''
   proc.stdout.on('data',data=>out+=data)
   proc.stderr.on('data',data=>err+=data)
   await until(()=>{assert.equal(proc.exitCode,null,err);return out.includes(origin)})
 }
 function http(path,headers={},method='GET'){
   return new Promise((resolve,reject)=>{
     const req=request({host,port,path,method,headers,agent:false},res=>{
       let body=''
       res.on('data',data=>body+=data)
       res.on('end',()=>resolve({status:res.statusCode,...JSON.parse(body)}))
     })
     req.on('error',reject)
     req.end(method==='POST'?'{}':undefined)
   })
 }
 async function visitor(id,invite){
   const socket=new WebSocket(url,{origin}),messages=[]
   sockets.push(socket)
   socket.on('message',raw=>messages.push(JSON.parse(raw)))
   await once(socket,'open')
   let seq=0
   async function send(kind,fields={}){
     socket.send(JSON.stringify({kind,...fields,seq:++seq}))
     return until(()=>messages.find(m=>m.seq===seq))
   }
   const hello=await send('hello',{token:id.toString(16).padStart(64,'0'),invite})
   return {hello,send,messages}
 }
 await start()
 assert.equal((await http('/health',{host:'outside.invalid'})).status,403)
 for(const untrusted of [undefined,'https://outside.invalid']){
   const headers={'content-type':'application/json',...(untrusted?{origin:untrusted}:{})}
   for(const path of ['/cashier','/audit','/api/wallet/start'])assert.equal((await http(path,headers,'POST')).status,403)
   const socket=new WebSocket(url,{origin:untrusted})
   sockets.push(socket)
   await assert.rejects(once(socket,'open'),/40[13]/)
 }
 const hostSeat=await visitor(1)
 const old=(await hostSeat.send('lobby',{op:'create'})).me.lobby
 const friend=await visitor(2,old)
 assert.equal(friend.hello.me.lobby,old)
 await friend.send('profile',{name:'Orbit Pilot'})
 const code=(await hostSeat.send('lobby',{op:'rotate'})).me.lobby
 assert.notEqual(old,code)
 const stale=await visitor(3,old)
 assert.equal(stale.hello.inviteError,true)
 const outside=await visitor(4)
 assert.equal(outside.hello.me.lobby,'')
 assert.equal((await outside.send('emote',{emote:1,target:friend.hello.me.id})).kind,'error')
 assert.equal((await http('/health')).online,1)
 assert.equal((await http('/api/live')).online,1)
 await until(()=>outside.messages.some(m=>m.kind==='world'))
 for(const m of outside.messages.filter(m=>m.kind==='world'))assert.deepEqual(m.people.map(p=>p.id),[outside.hello.me.id])
 assert.ok(!JSON.stringify(outside.messages).includes(code))
 assert.ok(!stale.messages.some(m=>m.kind==='world'||m.me))
 assert.ok(!friend.messages.some(m=>m.kind==='reaction'))
 await stop()
 await start()
 assert.equal((await http('/health')).online,0)
 const recovered=await visitor(2)
 assert.equal(recovered.hello.me.name,'Orbit Pilot')
 assert.equal(recovered.hello.me.lobby,code)
 assert.equal(recovered.hello.me.host,true)
 const previous=await visitor(1,code)
 assert.equal(previous.hello.me.host,false)
 assert.equal((await visitor(5,old)).hello.inviteError,true)
 assert.equal((await http('/health')).online,0)
})
