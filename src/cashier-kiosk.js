import {Group} from 'three'
import {person} from './people.js'
import {spot} from './kit.js'

const x=-5.65,z=15.25,yaw=.59,c=Math.cos(yaw),s=Math.sin(yaw)
export function nearCashier(px,pz){
 const u=(px-x)*c-(pz-z)*s,v=(px-x)*s+(pz-z)*c
 return Math.hypot(Math.max(0,Math.abs(u)-1.3),Math.max(0,Math.abs(v)-.85))<2.15
}

// A freestanding, two-sided exchange pavilion facing the arrival promenade.
export function cashierKiosk(v){
 const {box,cyl,ball,glow,label}=v
 const teal='#134250',dark='#211d43',gold='#cd844c',lit='!#ffd58b',mint='!#5cffe1'
 const frame=new Group()
 frame.position.set(x,0,z)
 frame.rotation.y=yaw
 const first=v.g.children.length
 v.block(x,z,3.36,1.88,yaw,3.24)
 box(0,.09,0,3.36,.18,1.88,dark)
 for(const end of [-1,1]){
   for(const side of [-1,1]){
     const a=side*1.56,b=end*.76
     cyl(a,1.42,b,.075,.095,2.64,gold,8)
     for(const y of [1.08,2.41])cyl(a,y,b,.108,.108,.085,lit,8)
     ball(a,2.71,b,.15,.15,.15,lit)
     glow(a,2.71,b,.84,'#ffbb69',.39)
   }
   box(end*1.5,.56,0,.23,.8,1.58,teal)
   box(0,.59,end*.72,3.15,.86,.32,teal)
   box(0,1.01,end*.73,3.32,.105,.58,'#f6cfa4')
   for(const y of [.24,.91])box(0,y,end*.89,3.18,.035,.045,mint)
   for(let j=0;j<4;j++){
     for(const side of [-1,1])box(side*(1.04+j*.115),.57,end*.9,.043,.53,.04,gold)
   }
   const opts={yaw:end===1?0:Math.PI}
   label(0,.61,end*.902,1.86,.245,'BAY   /   XLM','#fff4c5',opts)
   label(0,2.77,end*1.073,2.65,.485,'CASHIER','#fff2bf',{...opts,glow:'#ff9941'})
   for(let j=0;j<3;j++){
     for(let n=0;n<3+j*2;n++)cyl(end*(.84+.162*j),1.078+n*.028,end*.73,.075,.075,.027,n%2?lit:[mint,'!#ff476c','#612974'][j],12)
   }
 }
 box(0,2.78,0,3.59,.65,2.12,dark)
 for(const [y,col] of [[2.46,mint],[3.085,lit]])box(0,y,0,3.65,.052,2.18,col)
 box(0,3.17,0,3.33,.13,1.88,teal)
 box(0,3.27,0,3.04,.07,1.61,gold)
 frame.add(...v.g.children.slice(first))
 frame.add(spot(0,.043,0,6,4,'#28163e',.74),spot(0,.05,1,4,2,'#32ffdc',.45,true))
 v.g.add(frame)
 const clerk=person(6)
 clerk.root.name='BAY cashier'
 clerk.root.position.set(x,.18,z)
 v.animate(clerk.root,t=>{
   const {x:px,z:pz}=v.player
   if(Math.hypot(px-x,pz-z)>35)return
   const heading=nearCashier(px,pz)?Math.atan2(px-x,pz-z):yaw
   const diff=heading-clerk.root.rotation.y
   clerk.root.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*.12
   clerk.update(t)
 })
}
