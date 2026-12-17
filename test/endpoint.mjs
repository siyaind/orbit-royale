import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmdirSync,unlinkSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import os from 'node:os'
import {endpoint} from '../engine/endpoint.js'

const keys=['ORBIT_LAN_HOST','ORBIT_LAN_IP','ORBIT_TLS_KEY','ORBIT_TLS_CERT']
function isolate(t){
 const old=keys.map(k=>process.env[k])
 for(const key of keys)delete process.env[key]
 t.after(()=>keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i]}))
 t.mock.method(os,'networkInterfaces',()=>({lan:[{address:'192.168.3.15',internal:false},{address:'10.1.0.7',internal:true}]}))
}
test('HTTP is loopback only when all LAN settings are absent',t=>{
 isolate(t)
 assert.deepEqual(endpoint(3317),{bind:'127.0.0.1',origin:'http://localhost:3317',hosts:new Set(['localhost:3317','127.0.0.1:3317']),tls:null})
 assert.equal(endpoint(80).origin,'http://localhost')
 for(const port of [0,65536,3.2,NaN,'3333'])assert.throws(()=>endpoint(port),/PORT/)
})
test('partial environment settings, malformed names and unassigned interfaces fail closed',t=>{
 isolate(t)
 for(const key of keys){
   process.env[key]=''
   assert.throws(()=>endpoint(3317),/four settings/)
   delete process.env[key]
 }
 Object.assign(process.env,{ORBIT_LAN_HOST:'orbit.test',ORBIT_LAN_IP:'192.168.3.15',ORBIT_TLS_KEY:'unused',ORBIT_TLS_CERT:'unused'})
 for(const name of ['evil.com','host.test:33','https://host.local','host.test/path','x@host.local','test','.test','*.local','foo..local','a-.local','-a.local','a.local.']){
   process.env.ORBIT_LAN_HOST=name
   assert.throws(()=>endpoint(3317),/ORBIT_LAN_HOST/)
 }
 process.env.ORBIT_LAN_HOST='orbit.local'
 for(const ip of ['0.0.0.0','::','127.0.0.1','172.32.0.3','169.254.0.1','10.1.0.7','192.168.3.14','8.8.8.8','192.168.3.015']){
   process.env.ORBIT_LAN_IP=ip
   assert.throws(()=>endpoint(3317),/ORBIT_LAN_IP/)
 }
})
test('LAN returns one HTTPS origin and validated TLS identity without opening sockets',t=>{
 isolate(t)
 const dir=mkdtempSync(join(import.meta.dirname,'.endpoint-'))
 const key=join(dir,'key.pem'),cert=join(dir,'cert.pem'),other=join(dir,'other.pem')
 t.after(()=>{for(const path of [key,cert,other])if(existsSync(path))unlinkSync(path);rmdirSync(dir)})
 const opts={stdio:'ignore'}
 execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-days','1','-subj','/CN=wrong.local','-addext','subjectAltName=DNS:orbit.test,DNS:orbit.local','-keyout',key,'-out',cert],opts)
 Object.assign(process.env,{ORBIT_LAN_HOST:'ORBIT.test',ORBIT_LAN_IP:'192.168.3.15',ORBIT_TLS_KEY:key,ORBIT_TLS_CERT:cert})
 const site=endpoint(3317)
 assert.equal(site.bind,'192.168.3.15')
 assert.equal(site.origin,'https://orbit.test:3317')
 assert.deepEqual([...site.hosts],['orbit.test:3317'])
 assert.ok(site.tls.key.length&&site.tls.cert.length)
 process.env.ORBIT_LAN_HOST='orbit.local'
 assert.equal(endpoint(443).origin,'https://orbit.local')
 process.env.ORBIT_LAN_HOST='wrong.local'
 assert.throws(()=>endpoint(3317),/subject alternative/)
 process.env.ORBIT_LAN_HOST='orbit.local'
 execFileSync('openssl',['ecparam','-name','prime256v1','-genkey','-noout','-out',other],opts)
 process.env.ORBIT_TLS_KEY=other
 assert.throws(()=>endpoint(3317),/key values mismatch|key mismatch/i)
})
