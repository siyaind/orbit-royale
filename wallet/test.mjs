import test from 'node:test'
import assert from 'node:assert/strict'
import {predict,createWallet} from './server.js'
import {deriveContractAddress,DEFAULT_DEPLOYER_PUBLIC_KEY} from './node_modules/smart-account-kit/dist/utils.js'
import {Networks} from '@stellar/stellar-sdk/base'
import {testnetWallet} from './stellar.js'
import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {build} from 'esbuild'
test('predict Testnet Kit address without RPC',()=>{
 const address=predict('YQ')
 assert.equal(address,deriveContractAddress(Buffer.from('a'),DEFAULT_DEPLOYER_PUBLIC_KEY,Networks.TESTNET))
 assert.throws(()=>testnetWallet({webauthnVerifierAddress:address,relayerUrl:'http://example.org'}))
})
test('WebAuthn approvals and play session in a Chromium virtual authenticator',async()=>{
 const w=createWallet({file:null})
 const js=(await build({stdin:{resolveDir:process.cwd(),contents:`
   export * from './client.js'
   import {cashier} from '../src/cashier.js'
   export function mount(){return cashier({refresh:()=>{},openGame:()=>{}})}
 `},bundle:true,write:false,format:'iife',globalName:'wallet'})).outputFiles[0].text
 const s=createServer(async(req,res)=>{
   if(await w.handle(req,res))return
   if(req.method==='GET'){res.setHeader('Content-Type','text/html');res.end('<body><script>'+js+'</script>');return}
   try{
     let data=''
     for await(const c of req)data+=c
     const {token,approval,action}=JSON.parse(data)
     if(req.url==='/cashier'&&action.type==='status'){
       return res.end(JSON.stringify({address:w.verify(token),chips:5000,xlm:20,treasury:{},claimed:true,history:[{type:'purchase',amount:5000,balance:5000,at:Date.now()}]}))
     }
     res.end(req.url==='/play'?w.play(token):w.verify(token,approval,action))
   }catch{res.end('rejected')}
 })
 await new Promise(r=>s.listen(0,'127.0.0.1',r))
 try{
   await promisify(execFile)(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),['virtual.py',String(s.address().port)],{timeout:60000})
 }finally{s.close()}
})
