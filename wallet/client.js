import {startRegistration,startAuthentication} from '@simplewebauthn/browser'
const key='bay-passkey-v1'
let expiryTimer,generation=0
const listeners=new Set()
export function onSessionEnd(fn){
 listeners.add(fn)
 return ()=>listeners.delete(fn)
}
function clearSession(){
 clearTimeout(expiryTimer)
 generation++
 sessionStorage.removeItem(key)
 for(const fn of listeners)fn()
}
function current(){
 let raw,session
 try{raw=sessionStorage.getItem(key)}catch{return {}}
 if(!raw)return {}
 try{session=JSON.parse(raw)}catch{}
 if(session?.expires>Date.now()&&session.token&&session.address)return session
 clearSession()
 return {}
}
function persist(session){
 sessionStorage.setItem(key,JSON.stringify(session))
 clearTimeout(expiryTimer)
 expiryTimer=setTimeout(()=>current(),Math.max(1,session.expires-Date.now()+1))
}
if(typeof window!=='undefined'&&current().token)persist(current())
export const address=()=>current().address||''
export const token=()=>current().token||''
export const canPlay=()=>current().playUntil>Date.now()
async function post(path,body,sessionToken=token()){
 const req=await fetch('/api/wallet/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,token:sessionToken})})
 const data=await req.json()
 if(!req.ok){
   if(req.status===401&&sessionToken&&token()===sessionToken)clearSession()
   throw Error(data.error||'Wallet request failed')
 }
 return data
}
async function authorize(kind,action){
 if(["127.0.0.1","[::1]"].includes(location.hostname))throw Error("Open http://localhost:"+location.port+" to use passkeys.")
 if(!window.isSecureContext||!window.PublicKeyCredential)throw Error('Open localhost in a passkey-compatible browser.')
 const sessionToken=token(),revision=generation
 const {id,optionsJSON}=await post('start',{kind,action},sessionToken)
 const prompt=kind==='register'?startRegistration:startAuthentication
 const credential=await prompt({optionsJSON})
 if(revision!==generation)throw Error('Wallet session changed. Please retry.')
 const result=await post('finish',{id,credential},sessionToken)
 if(revision!==generation)throw Error('Wallet session changed. Please retry.')
 return result
}
async function enter(kind){
 const session=await authorize(kind)
 generation++
 persist(session)
 return session.address
}
export const register=()=>enter('register')
export const login=()=>enter('login')
export const approve=async action=>(await authorize('approve',action)).approval
export async function enablePlay(){
 const {playUntil}=await authorize('play')
 persist({...current(),playUntil})
 return playUntil
}
export async function logout(){
 const t=token()
 clearSession()
 if(t)await post('logout',{},t)
}
export async function refresh(){
 const s=current()
 if(!s.token)return false
 const status=await post('status',{})
 if(token()!==s.token)return false
 persist({...s,playUntil:status.left>0?status.playUntil:0})
 return canPlay()
}
