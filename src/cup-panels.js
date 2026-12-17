import {tables} from '../engine/guard.js'
import {gameLabels} from './stack.js'
import {audit,legs,sectors} from '../engine/jockey.js'
import {runners} from './derby-ticket.js'
import {poster} from './posters.js'
import cup from '../stellar-client/cup.json' with {type:'json'}

export const btn=(key,text,kind='')=>`<button data-jc="${key}" class="${kind}">${text}</button>`
export const row=(label,val)=>`<div class="jc-line"><span>${label}</span><strong>${val}</strong></div>`
export const short=s=>s.slice(0,5)+'…'+s.slice(-4)
export const money=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:7})
export const xlm=v=>money(Number(v)/1e7)+' test XLM'
const contract=(id,label)=>`<a href="https://stellar.expert/explorer/testnet/contract/${id}" target="_blank" rel="noopener">${label} →</a>`
export const chainLinks='<small>'+contract(cup.contract.value,'Cup contract')+' · '+contract(cup.vault,'BAY vault')+'</small>'
const swatch=['#fa5573','#63baff','#ffb35b','#4edeba']
export function pitch(){
 return `<div class="jc-hero">${poster('derby')}<div><b>Free entry · Stellar Testnet</b><h2>Jockey Cup</h2><span>0.1 test XLM per tournament</span></div></div>`
}
export function settings(r){
 const option=(key,label,options)=>`<label>${label}<select name="${key}">${options.map(v=>`<option value="${v}" ${v===r[key]?'selected':''}>${money(v)}</option>`).join('')}</select></label>`
 return `<div class="jc-grid"><section><h3>Play limits</h3>
 <p>Choose a budget for the next passkey approval. Stellar enforces the approved amount, 20 reservations and a 30-minute expiry. Withdrawals always need a separate signature.</p>
 ${option('limit','Budget · BAY',[100,500,1000,2500,5000,10000])}
 <p>The following extra limits are enforced by the Orbit service. Settle your current stack before changing them.</p>
 ${option('cap','Per round · BAY',[10,50,100,250,500,1000,5000])}
 ${option('daily','Daily reservations · BAY',[500,1000,2500,5000,10000,25000,100000])}
 ${option('minutes','Reservation window · min',[5,10,15,30])}
 <small>${money(r.used)} BAY reserved since midnight UTC</small></section>
 <section><h3>Allowed tables</h3><div class="jc-check">${tables.map(k=>`<label><input type="checkbox" name="game" value="${k}" ${r.games.includes(k)?'checked':''}>${gameLabels[k]}</label>`).join('')}</div>
 ${btn('save','Save play limits','gold')}
 <h3>Take a break</h3><p>Pause new reservations and Cup entries. You can still settle or exchange. A break cannot be shortened.</p>
 ${r.until>Date.now()?'<strong>Paused until '+new Date(r.until).toLocaleString()+'</strong>':'<div class="jc-buttons">'+[15,60,1440].map((n,i)=>btn('rest-'+n,['15 min','1 hour','24 hours'][i])).join('')+'</div>'}
 </section></div>`
}
export function leaderboard({leaders,recent}){
 return '<section><b>Public Cups · this week UTC</b><h3>Championship standings</h3>'+
   (leaders.map((l,i)=>row((i+1)+' · '+short(l.player),l.wins+' wins · '+l.points+' pts')).join('')||'<p>Win a public Cup to open the leaderboard. Unlisted races stay off this board.</p>')+
   '<small>Ranked by wins, then points from public races in available Stellar event history. Tied champions each get one win.</small>'+
   '<div class="jc-buttons">'+recent.map(r=>btn('past-'+r.id,'Replay #'+r.id)).join('')+'</div>'+
   btn('home','Back to Jockey Cup','mint')+'</section>'
}
export function reserves({vault:v,cup:c,now}){
 const covered=BigInt(v.circulating)+BigInt(v.liabilities)+BigInt(v.bonus_left)
 const backing=BigInt(v.reserve_stroops)/10000n
 return `<div class="jc-grid"><section><b>Vault coverage · ${new Date(now).toLocaleTimeString()}</b>
 <h2>${covered?money(Number(backing*1000n/covered)/10)+'%':'No liabilities'}</h2>
 <p>Native reserves divided by circulating BAY, maximum pending returns and unused welcome allocations.</p>
 ${row('XLM reserves',xlm(v.reserve_stroops))}${row('Circulating',money(v.circulating)+' BAY')}${row('Maximum returns',money(v.liabilities)+' BAY')}${row('Welcome reserve',money(v.bonus_left)+' BAY')}${row('Available backing',money(v.free_bay)+' BAY')}</section>
 <section><b>Jockey Cup · separate escrow</b><h2>${xlm(c.pool)}</h2>
 ${row('Locked prizes',xlm(c.locked))}${row('Completed cups',money(c.races))}${row('Prizes sent',xlm(c.awarded))}${row('Prize per cup',xlm(c.prize))}
 <p>Read directly through the Testnet service. Test assets have no monetary value.</p>${btn('reserves','Refresh Stellar balances','mint')}${chainLinks}</section></div>`
}
export function lab(){
 return `<div class="jc-grid"><section><b>Local prototype · no transfers</b><h2>Private notes</h2>
 <p>Split a sample balance into a payment and change. Prove that the amounts add up without including the amounts in the proof.</p>
 <label>Sample BAY<input type="number" name="original" value="10000" min="1" max="100000000"></label>
 <label>Payment<input type="number" name="payment" value="250" min="1"></label>
 ${btn('split','Prove split locally','gold')}</section><section id="jc-notes"><h3>What stays private?</h3>
 <p>The browser generates three blinded commitments and a Groth16 proof. The verifier only sees the commitments.</p>
 <p>This experiment checks conservation. It does not prove ownership or prevent double spending. Your actual BAY and test XLM balances remain public.</p></section></div>`
}
export function setup(plan,boost){
 return `<section><b>Race strategy</b><h3>Spend 100 stamina</h3><p>Beat each rival for 2 points per sector. Draws earn 1 each. Add +8 to one sector by choosing a boost.</p>
 ${sectors.map((name,i)=>`<div class="jc-range"><label for="leg${i}">${name}</label><input id="leg${i}" aria-label="${name} stamina" type="range" data-leg="${i}" min="0" max="100" value="${plan[i]}"><output>${plan[i]}</output>${btn('boost-'+i,'+8',boost===i?'mint':'')}</div>`).join('')}
 <div class="jc-buttons">${btn('front','Fast start')}${btn('even','Steady')}${btn('late','Late kick')}</div>
 <small>The browser seals your plan. Sector powers become public after lock. Keep this tab open for the automatic reveal.</small></section>`
}
export function standing(r,player){
 const final=r.stage===2
 const rows=r.riders.map((v,i)=>({...v,i}))
 if(final)rows.sort((a,b)=>b.points-a.points||b.pace-a.pace)
 return `<section><b>${r.listed?'Public':'Unlisted'} · ${r.id}</b><h3>${['Filling the gates','Checking proofs','Final standings','Cup cancelled'][r.stage]}</h3>
 ${rows.map(v=>`<div class="jc-rider"><div class="jc-line"><span style="color:${swatch[v.i]}">${runners[v.i]}${v.player===player?' · You':''}</span><strong>${final?(v.pace?v.points+' pts':'No reveal'):v.pace?'Verified':'Locked'}</strong></div>
 <small>${short(v.player)} · ${v.pace?legs(v.pace).join(' / '):short(v.lock)}${Number(v.paid)?' · +'+xlm(v.paid):''}</small></div>`).join('')}
 ${r.stage===0?row('Seats filled',r.riders.length+' / '+r.seats):''}
 ${final?'<strong class="jc-match">'+(audit(r)?'✓ Score and payout replay match':'Score mismatch')+'</strong>':r.stage===3?'<p>Unused prize released to escrow.</p>':'<small data-countdown></small>'}
 </section>`
}
