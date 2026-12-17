export const runners=['Ruby Rush','Blue Comet','Gold Dust','Jade Moon']
const money=n=>n.toLocaleString('en-US')
export function netReturn({stake,paid},unit='BAY'){
 const net=paid-stake
 const sign=net<0?'−':net>0?'+':''
 return money(paid)+' '+unit+' returned · '+sign+money(Math.abs(net))+' net'
}

// Only the table can publish final positions. A timer expiring does not
// supply an order, and a missing return must never be shown as a loss.
export function finish(view,unit){
 const t=view.ticket
 if(!view.result||(t&&!Number.isSafeInteger(t.paid)))return null
 const winner=view.result[0]
 return {order:view.result,winner:runners[winner],won:t?.horse===winner,
   summary:t?netReturn(t,unit):'Spectator'}
}
