import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server'
import {convertCOSEtoPKCS,isoCBOR} from '@simplewebauthn/server/helpers'
import {compactSignature,deriveContractAddress} from './node_modules/smart-account-kit/dist/utils.js'
export {compactSignature,deriveContractAddress}
export async function identify(ask,origin,register,lookup){
 const rpID=new URL(origin).hostname
 const options=register?await generateRegistrationOptions({rpName:'Orbit Royale Testnet',rpID,userName:'Player '+crypto.randomUUID().slice(0,8),supportedAlgorithmIDs:[-7],attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}}):await generateAuthenticationOptions({rpID,userVerification:'required'})
 const response=await ask({kind:register?'register':'login',options})
 const opts={response,expectedOrigin:origin,expectedChallenge:options.challenge,expectedRPID:rpID,requireUserVerification:true}
 if(register){
   const r=await verifyRegistrationResponse({...opts,supportedAlgorithmIDs:[-7]})
   if(!r.verified||r.registrationInfo.credential.id!==response.id)throw Error('Registration rejected')
   return {id:response.id,key:convertCOSEtoPKCS(r.registrationInfo.credential.publicKey)}
 }
 const bytes=await lookup(response.id)
 const key=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,bytes.slice(1,33)],[-3,bytes.slice(33)]]))
 const r=await verifyAuthenticationResponse({...opts,credential:{id:response.id,publicKey:key,counter:0}})
 if(!r.verified)throw Error('Login rejected')
 return {id:response.id,key:bytes}
}
