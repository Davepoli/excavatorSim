import {Vector3 as V,MathUtils} from 'three'
import {nearest} from './timber.js'

const {abs,min,max,hypot,sin,cos}=Math
const unit=x=>MathUtils.clamp(x,0,1)
// Both control modes leave the same clearance for a given load diameter.
const jawStop=radius=>unit(1-(2*radius+.04)/1.52)
// Distances in bucket coordinates, mass in approximate gameplay tonnes.
// Test the pinch region between the cutting edge and the moving tines.
// There is no cursor or reach radius involved in manual pickup.
export function makeThumb(op,h,timber,forest,toast){
  const stones=forest?.stones??[],brush=timber.brush
  const ballast=timber.ballast=new Map(),falling=new Map()
  const p=new V(),mid=new V(),local=new V(),last=new V()
  let enabled=false,closing=false,jaw=0,held=null,strain=0,ready=null
  let assistedJaw=0
  function aim(){
    const bucket=op.tip.parent,scale=op.scale
    bucket.localToWorld(mid.set(1.28,-.16,0))
    let best=null,score=Infinity
    function test(kind,id,r,weight,eccentric=0){
      if(r>.625*scale||p.distanceToSquared(mid)>1.4)return
      bucket.worldToLocal(local.copy(p))
      // Reject objects behind the shell, beyond the thumb, or to the side.
      const radius=r/scale
      if(local.x<.78-radius*.35||local.x>1.55+radius*.4||
        local.y>radius*.6+.055||local.y<-.54-radius||
        abs(local.z)>.39+radius*.45)return
      const d=hypot(local.x-1.28,local.y+radius,local.z)
      const stop=jawStop(radius)
      if(d<score&&jaw<=stop+.11){
        best={kind,id,r,weight,eccentric,stop,at:p.clone()}
        score=d
      }
    }
    for(const t of timber.dynamic){
      if(t.state!=='loose')continue
      nearest(t,mid,p)
      const offset=abs(p.distanceTo(t.a)/t.length-.5)*2
      test('log',t.id,t.radius,2.4*t.length*t.radius**2,offset)
    }
    function check(sites,rock){
      for(let i=0;i<sites.length;i++){
        const s=sites[i]
        if(abs(s.x-mid.x)>1.7||abs(s.z-mid.z)>1.7||s.held)continue
        if(!s.motion&&!s.placed&&abs(s.y-h.ground(s.x,s.z))>.13)continue
        const r=rock?s.sy:max(.035,s.sx*.05)
        if(rock&&s.sz<.075)continue
        p.set(s.x,s.y+s.offset+(rock?0:r),s.z)
        if(!rock){
          const d=MathUtils.clamp((mid.x-p.x)*cos(s.angle)-(mid.z-p.z)*sin(s.angle),-.53*s.sx,.53*s.sx)
          p.x+=d*cos(s.angle);p.z-=d*sin(s.angle)
        }
        test(rock?'rock':'branch',i,r,rock?10.6*s.sx*s.sy*s.sz:.013)
      }
    }
    if(brush?.sites)check(brush.sites,false);check(stones,true)
    return best
  }
  function grip(item){
    const {kind,id,at}=item
    if(kind==='log'){
      if(!timber.grip(timber.byId.get(id),at))return
    }else if(kind==='branch')brush.take(id)
    else{
      falling.delete('rock'+id)
      ballast.set(id,stones[id])
      stones[id].held=true
    }
    held=item
    jaw=item.stop;strain=0
    last.copy(at)
    timber.nextWater=0
  }
  function release(){
    closing=false;strain=0
    if(!held)return
    const {kind,id}=held
    if(kind==='log')timber.release()
    else if(kind==='branch'||kind==='rock'){
      const s=kind==='rock'?stones[id]:brush.sites[id]
      falling.set(kind+id,{kind,id,vy:0,x:s.x,y:s.y,z:s.z,angle:s.angle})
    }
    held=null
  }
  function fall(dt){
    for(const [key,f] of falling){
      const rock=f.kind==='rock',i=f.id,s=rock?stones[i]:brush.sites[i]
      const bed=h.ground(s.x,s.z),water=bed+h.depth(s.x,s.z)
      const floor=rock?bed+.66*s.sy-s.offset:max(bed,water-.012)
      f.vy=max(s.y<water?-1.4:-9,f.vy-9.81*dt)
      f.y=s.y=max(floor,s.y+f.vy*dt)
      if(s.y<=floor){
        falling.delete(key)
        if(rock){s.held=false;s.placed=true}
        else brush.release(i)
        timber.nextWater=0
      }
      if(rock)forest.placeStone(i,h)
      else brush.place(i,h)
    }
    // A placed rock settles again when its support is excavated.
    for(const [i,s] of ballast){
      if(s.held)continue
      const floor=h.ground(s.x,s.z)+.66*s.sy-s.offset
      if(abs(floor-s.y)<.005)continue
      s.y=max(floor,s.y-4*dt)
      forest.placeStone(i,h)
    }
  }
  function carry(dt,rotation){
    const {kind,id,r,weight,eccentric}=held
    op.tip.parent.localToWorld(mid.set(1.29,-r/op.scale,0))
    const speed=mid.distanceTo(last)/max(.001,dt)
    last.copy(mid)
    const torque=weight*(1+eccentric*1.65)*(1+min(.42,speed*.048))/(op.compact?.75:2.55)
    strain=unit(strain+dt*(torque>1?min(3,torque-1+.12):-.32))
    if(kind==='log'){
      mid.y-=r*.44
      timber.carry(mid,rotation,dt)
    }else{
      const rock=kind==='rock',s=rock?stones[id]:brush.sites[id]
      s.x=mid.x;s.z=mid.z;s.angle-=dt*rotation*1.17
      s.y=max(mid.y-s.offset,h.ground(s.x,s.z))
      if(rock)forest.placeStone(id,h)
      else brush.place(id,h)
    }
    if(strain>=1){
      release()
      toast('Grip slipped · lift nearer the centre or use the 330F')
    }
  }
  function update(dt,rotation,assisted=false){
    fall(dt)
    if(!enabled){
      // Assisted timber already handles pickup and release. Follow its load visually.
      const stop=assisted&&timber.held?jawStop(timber.held.radius/op.scale):0
      assistedJaw+=MathUtils.clamp(stop-assistedJaw,-dt*4,dt*4)
      op.setThumb(assistedJaw,assisted)
      return
    }
    ready=held?null:aim()
    if(!held){
      jaw=unit(jaw+dt*(closing?1.57:-1.9))
      if(closing&&ready&&jaw>=ready.stop)grip(ready)
    }
    if(held)carry(dt,rotation)
    op.setThumb(jaw,enabled)
  }
  function toggle(){
    if(held)return
    enabled=!enabled
    jaw=0;closing=false;ready=null
    op.setThumb(0,enabled)
  }
  function clamp(){
    if(closing)release()
    else closing=true
  }
  function state(){
    return {enabled,closing,jaw,strain,held:held&&{...held,at:undefined},
      falling:Array.from(falling.values(),v=>({...v})),
      rocks:Array.from(ballast,([i,s])=>[i,s.x,s.y,s.z,s.angle])}
  }
  function restore(data){
    if(!data)return
    for(const [i,x,y,z,angle] of data.rocks){
      if(!stones[i])continue
      ballast.set(i,Object.assign(stones[i],{x,y,z,angle,placed:true}))
      forest.placeStone(i,h)
    }
    for(const f of data.falling){
      const rock=f.kind==='rock',s=rock?stones[f.id]:brush.sites[f.id]
      if(!s)continue
      if(!rock)brush.take(f.id)
      Object.assign(s,{held:true,x:f.x,y:f.y,z:f.z,angle:f.angle})
      falling.set(f.kind+f.id,{...f})
    }
    enabled=data.enabled;closing=data.closing;jaw=data.jaw;strain=data.strain
    held=data.held&&{...data.held}
    if(held){
      if(held.kind==='branch')brush.take(held.id)
      else if(held.kind==='rock')stones[held.id].held=true
      else if(timber.held?.id!==held.id)held=null
      if(held)op.tip.parent.localToWorld(last.set(1.29,-held.r/op.scale,0))
    }
    timber.refreshWater()
    op.setThumb(jaw,enabled)
  }
  return {state,restore,update,toggle,clamp,release,
    get enabled(){return enabled},get held(){return held},get closing(){return closing},
    get ready(){return ready},get slipping(){return strain>.08}}
}
