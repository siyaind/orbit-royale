// Explicit opt-in Testnet adapter. The local server never initializes this kit.
import {SmartAccountKit, IndexedDBStorage} from 'smart-account-kit'
import {Networks,StrKey,xdr} from '@stellar/stellar-sdk/base'
export function testnetWallet({webauthnVerifierAddress,relayerUrl}){
 if(!StrKey.isValidContract(webauthnVerifierAddress))throw Error('Provide a Stellar Testnet WebAuthn verifier contract ID')
 if(!relayerUrl||new URL(relayerUrl).protocol!=='https:')throw Error('Provide an HTTPS Testnet sponsor')
 const kit=new SmartAccountKit({
   networkPassphrase:Networks.TESTNET,rpcUrl:'https://soroban-testnet.stellar.org',
   accountWasmHash:'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
   storage:new IndexedDBStorage(),webauthnVerifierAddress,relayerUrl
 })
 return {
   kit,
   register:label=>kit.createWallet('Orbit Royale',label,{autoSubmit:true}),
   login:()=>kit.connectWallet({prompt:true}),
   signAuth:async(entry,expiration)=>{
     const signed=await kit.signAuthEntry(entry.toXDR('base64'),{contextRuleIds:[0],expiration})
     return xdr.SorobanAuthorizationEntry.fromXDR(signed,'base64')
   }
 }
}
