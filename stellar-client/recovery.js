// Local IDs are only hints. Never offer recovery for a closed wager, a
// different player, or a ticket that has not reached the vault deadline.
export async function recoveries(bridge,player,ids,now=Math.floor(Date.now()/1000)){
 if(!Array.isArray(ids)||ids.length>8||!ids.every(id=>typeof id==='string'&&/^[1-9]\d{0,19}$/.test(id)&&BigInt(id)<2n**64n))throw Error('Invalid wager list')
 const bets=await Promise.all([...new Set(ids)].map(async id=>{
   const b=await bridge.read({type:'pending',id})
   if(!b||b.player!==player)return null
   // Allow time for the next Testnet ledger to close before enabling a refund.
   return {id,stake:Number(b.stake),seconds:Math.max(0,Number(b.deadline)+6-now)}
 }))
 return bets.filter(Boolean)
}
