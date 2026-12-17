// Budget is signed by the passkey and enforced by the vault. The remaining
// controls apply at the hybrid service, including across tabs and re-grants.
export const tables=['slots','blackjack','poker','craps','roulette','derby','baccarat']
export function policy(prev={},patch={},now=Date.now()){
 const day=Math.floor(now/86400000)
 const rule={limit:10000,cap:5000,daily:100000,games:tables,minutes:30,until:0,...prev}
 if(rule.day!==day){rule.day=day;rule.used=0}
 for(const [key,low,high] of [['limit',100,10000],['cap',10,5000],['daily',100,100000],['minutes',1,30]]){
   if(patch[key]===undefined)continue
   const n=patch[key]
   if(!Number.isSafeInteger(n)||n<low||n>high)throw Error('Invalid play limit')
   rule[key]=n
 }
 if(patch.games!==undefined){
   if(!Array.isArray(patch.games)||!patch.games.length||patch.games.length>tables.length||!patch.games.every(v=>tables.includes(v)))throw Error('Choose at least one table.')
   rule.games=[...new Set(patch.games)]
 }
 if(patch.rest){
   if(![15,60,1440].includes(patch.rest))throw Error('Choose a break duration.')
   rule.until=Math.max(rule.until,now+60000*patch.rest)
 }
 return rule
}
export function reservePolicy(previous,amount,expires,now=Date.now()){
 const rule=policy(previous,{},now)
 if(rule.until>now)throw Error('A play break is active. Return after '+new Date(rule.until).toISOString())
 if(rule.used+amount>rule.daily)throw Error('Daily reservation limit reached. Resets at midnight UTC.')
 if(amount>rule.limit)throw Error('Stack exceeds your selected budget.')
 if(expires&&now>=expires*1000-(30-rule.minutes)*60000)throw Error('Your play window ended. Renew gameplay in the cashier.')
 return {...rule,used:rule.used+amount}
}
