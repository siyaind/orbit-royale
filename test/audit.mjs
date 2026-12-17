import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trace} from '../engine/audit.js'
test('contract replay normalizes delayed game returns and rejects inflated credits',()=>{
 const history=[{type:'claim',amount:10000,balance:10000},{type:'derby',amount:-10,balance:9990},{type:'slots',amount:-10,balance:9980},{type:'derby',amount:48,balance:10028}].reverse()
 assert.equal(trace({chips:10028,xlm:0,history}),'claim;bet 0 10 48;bet 1 10 0;end 10028 0')
 history[0].amount=51
 history[0].balance=10031
 assert.throws(()=>trace({chips:10031,xlm:0,history}),/limits/)
})
