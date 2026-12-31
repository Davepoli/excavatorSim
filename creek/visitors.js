import {cell,east,south} from './foodWeb.js'

const {min,max,sin,cos,hypot,PI}=Math
const safe=(x,z,threats)=>threats.every(t=>hypot(x-t.x,z-t.z)>t.radius+4)
const mix=(a,b,u)=>a+(b-a)*u
const clamp=x=>max(0,min(1,x))
const activities={arrive:'Flying in',stalk:'Stalking the shallows',strike:'Striking at fish',
  eat:'Swallowing a fish',fly:'Leaving the pool',walk:'Approaching the bank',
  drink:'Drinking',look:'Checking the bank',leave:'Returning to cover',flee:'Fleeing'}

// Visitors have independent clocks. Repeated surveying, camera cuts and
// saving cannot reroll a hunt or shorten the quiet period after a scare.
export function makeVisitors(h,web,timber){
  const first=()=>({seed:321789,heron:{mode:'away',wait:365},deer:{mode:'away',wait:550}})
  let state=first()
  function random(){state.seed=(Math.imul(state.seed,1664525)+1013904223)>>>0;return state.seed/4294967296}
  const ground=(x,z)=>h.ground(x,z)
  function change(a,mode,duration){
    a.mode=mode;a.duration=duration;a.t=0
  }
  function position(a,x,z,y){
    a.x=x;a.y=y??ground(x,z);a.z=z
  }
  function wade(x,z){
    const i=cell(x,z),d=h.depth(x,z)
    return d>.055&&d<.19&&h.water[i]>.045&&!(h.ice?.[i]>.22)&&web.fields.age[i]>230
  }
  function land(a,threats){
    if(web.fish.length<9)return false
    const spots=[]
    for(const f of web.fish){
      const x=east(f.i),z=south(f.i)
      if(!safe(x,z,threats)||Math.abs(z)>46||web.clarity[f.i]<.44)continue
      for(let d=0;d<8;d++){
        const angle=PI*d/4,u=x-.82*cos(angle),v=z-.82*sin(angle)
        if(wade(u,v)&&!timber?.blocked(u,v,.24)&&web.nearby(u,v,1.05)){
          spots.push({u,v,angle});break
        }
      }
    }
    if(!spots.length)return false
    const {u,v,angle}=spots[Math.floor(random()*spots.length)]
    a.bx=u;a.bz=v;a.heading=angle
    a.ax=u-8*cos(angle);a.az=v-8*sin(angle)
    position(a,a.ax,a.az,ground(u,v)+6)
    a.patience=62+random()*76;a.next=9
    change(a,'arrive',5)
    return true
  }
  function fly(a){
    a.ax=a.x;a.az=a.z;a.ay=a.y
    change(a,'fly',4)
  }
  function heron(a,dt,threats,winter){
    if(a.mode==='away'){
      const sky=h.climate?.solar
      a.wait-=dt*(sky?sky.day+.95*sky.dawn+.65*sky.dusk:1)
      if(a.wait<=0&&!winter&&(!sky||sky.day>.18)&&!land(a,threats))a.wait=52+random()*62
      return
    }
    a.t+=dt
    if(a.mode!=='fly'&&(winter||!safe(a.x,a.z,threats)))fly(a)
    const u=clamp(a.t/a.duration)
    if(a.mode==='fly'){
      const x=a.ax+cos(a.heading)*10*u,z=a.az+sin(a.heading)*10*u
      position(a,x,z,max(ground(x,z),a.ay+8*u))
      if(u>=1){a.mode='away';a.wait=310+random()*320}
    }else if(a.mode==='arrive'){
      const x=mix(a.ax,a.bx,u),z=mix(a.az,a.bz,u)
      position(a,x,z,max(ground(x,z),ground(a.bx,a.bz)+6*(1-u)**1.5))
      if(u>=1)change(a,'stalk',a.patience)
    }else if(a.mode==='eat'){
      if(u>=1)fly(a)
    }else if(a.mode==='strike'){
      if(u>=1){
        const f=web.nearby(a.x,a.z,.94)
        if(f&&web.fish.length>7&&random()<web.clarity[f.i]*.84&&web.take(f))change(a,'eat',4.2)
        else {a.next=12;change(a,'stalk',a.patience)}
      }
    }else{
      a.patience-=dt;a.next-=dt
      if(a.patience<0||!wade(a.x,a.z)){fly(a);return}
      const f=web.nearby(a.x,a.z,1.85)
      a.walking=false
      if(f){
        const dx=east(f.i)-a.x,dz=south(f.i)-a.z
        const angle=Math.atan2(dz,dx)-a.heading
        a.heading+=max(-dt*2,min(dt*2,Math.atan2(sin(angle),cos(angle))))
        if(hypot(dx,dz)>.84){
          const x=a.x+cos(a.heading)*.16*dt,z=a.z+sin(a.heading)*.16*dt
          if(wade(x,z)){position(a,x,z);a.walking=true}
        }else if(a.next<=0&&cos(angle)>.94)change(a,'strike',.42)
      }
      a.y=ground(a.x,a.z)
    }
  }
  // Seek a dry, gently sloping route from the bank. Recheck it while
  // walking, since pond levels and spoil piles can change during a visit.
  function path(a,threats){
    const choices=web.wet
    if(!choices.length)return false
    for(let k=0;k<200;k++){
      const i=choices[Math.floor(random()*choices.length)]
      if(web.fields.age[i]<330||h.ice?.[i]>.22||h.water[i]>.38)continue
      const x=east(i),z=south(i)
      if(max(Math.abs(x),Math.abs(z))>43||!safe(x,z,threats))continue
      const angle=PI*2*random(),dx=cos(angle),dz=sin(angle)
      let y=ground(x,z)+h.water[i],ok=true
      for(let j=1;j<=15;j++){
        const u=x-dx*j*.5,v=z-dz*j*.5,next=ground(u,v)
        if(h.depth(u,v)>.025||Math.abs(y-next)>.23||!safe(u,v,threats)||timber?.blocked(u,v,.23)){ok=false;break}
        y=next
      }
      if(!ok)continue
      a.bx=x-dx*.52;a.bz=z-dz*.52;a.ax=x-dx*7.5;a.az=z-dz*7.5
      a.heading=angle;a.route=angle
      position(a,a.ax,a.az)
      change(a,'walk',10.5)
      return true
    }
    return false
  }
  function depart(a,alarm){
    a.ox=a.x;a.oz=a.z;a.heading=a.route+PI
    change(a,alarm?'flee':'leave',max(.5,hypot(a.x-a.ax,a.z-a.az)/(alarm?2.8:.94)))
  }
  function deer(a,dt,threats,winter){
    if(a.mode==='away'){
      // Favour quiet visits at first and last light. Keep the existing
      // habitat checks, safe approach, drinking and flight timings.
      const sky=h.climate?.solar
      a.wait-=dt*(sky ? .67+1.9*(sky.dawn+sky.dusk) : 1)
      if(a.wait<=0&&!winter&&!path(a,threats))a.wait=77+random()*52
      return
    }
    a.t+=dt
    const gone=a.mode==='flee'||a.mode==='leave'
    if(!gone){
      const x=a.bx+cos(a.route)*.52,z=a.bz+sin(a.route)*.52
      if(winter||!safe(a.x,a.z,threats)||h.depth(a.x,a.z)>.05||h.depth(x,z)<.01||h.iced?.(x,z))depart(a,true)
    }
    const u=clamp(a.t/a.duration)
    if(a.mode==='walk'){
      position(a,mix(a.ax,a.bx,u),mix(a.az,a.bz,u))
      if(u>=1){a.sips=0;change(a,'look',3)}
    }else if(a.mode==='look'){
      if(u>=1)change(a,'drink',7+random()*10)
    }else if(a.mode==='drink'){
      if(u>=1){
        if(++a.sips>=3)depart(a,false)
        else change(a,'look',2+random()*3)
      }
    }else{
      position(a,mix(a.ox,a.ax,u),mix(a.oz,a.az,u))
      if(u>=1){a.mode='away';a.wait=425+random()*490}
    }
  }
  const watch=kind=>()=>{
    const a=state[kind]
    if(a.mode==='away')return null
    return {x:a.x,y:a.y+.57,z:a.z,activity:activities[a.mode]}
  }
  return {
    advance(dt,threats=[]){
      const winter=h.climate?.season==='Winter'
      while(dt>0){
        const t=min(dt,.2)
        heron(state.heron,t,threats,winter);deer(state.deer,t,threats,winter)
        dt-=t
      }
    },
    Heron:{watch:watch('heron')},Deer:{watch:watch('deer')},
    get current(){return state},state:()=>structuredClone(state),
    restore(saved){state=saved?structuredClone(saved):first()}
  }
}
