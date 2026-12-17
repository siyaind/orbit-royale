import {test} from 'node:test'
import assert from 'node:assert/strict'
import {audit,scores,context,plan,legs,submission} from '../engine/jockey.js'
import {policy,reservePolicy} from '../engine/guard.js'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import manifest from '../stellar-client/cup.json' with {type:'json'}
const p=manifest.vault
test('the four-rider Cup splits a tie evenly and rejects changes',()=>{
 const riders=[[68,20,20],[12,52,44],[22,55,31],[34,18,56]].map(([a,b,c],i)=>({
  pace:a+b*128+c*16384,points:i<2?8:10,paid:i<2?0:500000
 }))
 const race={riders,seats:4,stage:2}
 assert.deepEqual(scores(riders),[8,8,10,10])
 assert.ok(audit(race))
 assert.deepEqual(legs(riders[3].pace),[34,18,56])
 riders[2].paid=1000000
 assert.equal(audit(race),false)
 riders[2].paid=500000
 riders[3].points++
 assert.equal(audit(race),false)
})
test('a missing reveal is excluded and a cancelled race cannot claim a result',()=>{
 const riders=[{pace:0,points:0,paid:0},{pace:108,points:0,paid:1000000}]
 assert.deepEqual(scores(riders),[-1,0])
 assert.ok(audit({riders,seats:2,stage:2}))
 assert.ok(!audit({riders,seats:2,stage:3}))
})
test('proof context includes the rider and exact race, private plans use fresh salt',()=>{
 const a=plan(p,1,[3,25,72],2)
 assert.notEqual(plan(p,1,[3,25,72],2).salt,a.salt)
 assert.notEqual(context(p,1),context(p,2))
 assert.notEqual(context(p,1),context(manifest.contract.value,1))
 assert.throws(()=>plan(p,1,[10,30,61],1))
 assert.throws(()=>plan(p,1,[10,-1,91],1))
 assert.throws(()=>plan(p,1,[10,30,60],3))
})
test('G2 limbs serialize imaginary component first for the Stellar host',()=>{
 const {proof,pace,lock}=submission({publicSignals:['1','111','0'],proof:{pi_a:[1,2],pi_b:[[3,4],[5,6]],pi_c:[7,8]}})
 assert.equal(proof.length,512)
 assert.deepEqual(proof.match(/.{64}/g).map(x=>Number.parseInt(x,16)),[1,2,4,3,6,5,7,8])
 assert.equal(pace,111);assert.equal(lock.length,64)
})
test('release WASM matches the deployment manifest',()=>{
 assert.equal(createHash('sha256').update(readFileSync('stellar/artifacts/orbit_cup.wasm')).digest('hex'),manifest.wasm)
})
test('daily totals, shorter grants and non-shortenable breaks survive new sessions',()=>{
 const t=86400000*17700
 const r=policy({},{limit:500,daily:600,minutes:5,games:['poker']},t)
 assert.throws(()=>reservePolicy(r,501,null,t),/budget/)
 const s=reservePolicy(r,500,t/1000+1800,t)
 assert.throws(()=>reservePolicy(s,101,null,t),/Daily/)
 assert.throws(()=>reservePolicy(s,100,t/1000+1800,t+300000),/window/)
 const rest=policy(s,{rest:60},t)
 assert.throws(()=>reservePolicy(policy(rest,{rest:15},t),10,null,t+1800000),/break/)
 assert.equal(reservePolicy(rest,10,null,t+86400000).used,10)
 assert.throws(()=>policy(r,{cap:-1}))
 assert.throws(()=>policy(r,{games:['invalid']}))
})
