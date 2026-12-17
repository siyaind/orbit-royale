// No listener is opened here. Validate the full binding and TLS identity before
// starting the server, so a partial LAN configuration cannot fall back to HTTP.
import os from 'node:os'
import {isIPv4} from 'node:net'
import {readFileSync} from 'node:fs'
import {X509Certificate} from 'node:crypto'
import {createSecureContext} from 'node:tls'

const keys=['ORBIT_LAN_HOST','ORBIT_LAN_IP','ORBIT_TLS_KEY','ORBIT_TLS_CERT']
function localName(name){
 const labels=name.toLowerCase().split('.')
 const suffix=labels.pop()
 if(!['local','test'].includes(suffix)||!labels.length||name.length>253||
    !labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)&&!label.startsWith('xn--'))){
   throw Error('ORBIT_LAN_HOST must be a local DNS name such as orbit.test or orbit.local')
 }
 return name.toLowerCase()
}
function privateInterface(ip){
 if(!isIPv4(ip))return false
 const [a,b]=ip.split('.').map(Number)
 if(!(a===10||a===172&&b>=16&&b<=31||a===192&&b===168))return false
 return Object.values(os.networkInterfaces()).flat().some(v=>v&&!v.internal&&v.address===ip)
}

export function endpoint(port){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be an integer from 1 to 65535')
 const values=keys.map(key=>process.env[key])
 if(values.every(value=>value===undefined)){
   const site=new URL('http://localhost:'+port)
   return {bind:'127.0.0.1',origin:site.origin,hosts:new Set([site.host,new URL('http://127.0.0.1:'+port).host]),tls:null}
 }
 if(values.some(value=>!value?.trim()))throw Error('LAN mode requires all four settings: '+keys.join(', '))
 const [name,bind,keyPath,certPath]=values
 const host=localName(name)
 if(!privateInterface(bind))throw Error('ORBIT_LAN_IP must be an assigned private RFC1918 IPv4 interface on this computer')
 const site=new URL('https://'+host+':'+port)
 const tls={key:readFileSync(keyPath),cert:readFileSync(certPath),minVersion:'TLSv1.2'}
 const leaf=new X509Certificate(tls.cert)
 if(!leaf.checkHost(host,{subject:'never',wildcards:false}))throw Error('ORBIT_TLS_CERT needs the exact LAN DNS name in its subject alternative names')
 const now=Date.now()
 if(!(Date.parse(leaf.validFrom)<=now&&now<Date.parse(leaf.validTo)))throw Error('ORBIT_TLS_CERT is outside its validity window')
 // Eagerly reject mismatched keys and malformed PEM before any socket opens.
 createSecureContext(tls)
 return {bind,origin:site.origin,hosts:new Set([site.host]),tls}
}
