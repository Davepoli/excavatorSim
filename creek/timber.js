import {Vector3 as V, MathUtils} from 'three'
import {N,S,channel,sample} from './hydro.js'
import {findPairs,solvePairs} from './logContact.js'
import {brushSupport,logDams} from './logDams.js'
const clamp=MathUtils.clamp,half=(N-1)/2,bound=half*S-1
const {min,max,sin,cos,hypot,abs,round}=Math
const vec=(p)=>new V().fromArray(p)
const up=new V(0,1,0)
const ab=new V(),off=new V(),contact=new V(),direction=new V(),correction=new V()
const rootSamples=[[0,0,.32]]
for(const [r,w] of [[.58,.0525],[1,.0325]]){
  for(let i=0;i<8;i++)rootSamples.push([r*cos(i*Math.PI/4),r*sin(i*Math.PI/4),w])
}
function fraction(body,p){
  ab.subVectors(body.b,body.a)
  return clamp(off.subVectors(p,body.a).dot(ab)/(body.length*body.length),0,1)
}
export function nearest(body,p,target=new V()){
  return target.lerpVectors(body.a,body.b,fraction(body,p))
}

// Each trunk is a rigid segment, hinged at its root during failure, then
// supported by terrain and water at multiple points along its length.
export class Timber {
  constructor(hydro,onFall=()=>{},disturb=()=>{},impact=()=>{}){
    this.h=hydro
    this.onFall=onFall
    this.disturb=disturb
    this.impact=impact
    this.byId=new Map()
    this.dynamic=new Set()
    this.held=null
    this.lodged=0;this.packed=0
    this.age=0;this.nextRoots=0;this.nextWater=0;this.nextKnock=0
  }
  add({id,kind,a,b,radius,species,stemLength}){
    if(this.byId.has(id))return this.byId.get(id)
    const length=vec(a).distanceTo(vec(b))
    const r=clamp(.65+radius*2.7,.7,1.52)
    const body={id,kind,species,a:vec(a),b:vec(b),length,radius,stemLength:stemLength??length,
      placed:false,tools:[],lastA:new V(),lastB:new V(),
      cause:null,harvest:0,yield:kind==='tree'?clamp(round(length*1.52+radius*36),4,24):0,
      version:0,state:kind==='log'?'loose':'rooted',va:new V(),vb:new V(),
      rootRadius:r,waterStress:0,loss:0,strain:0,notch:0,bias:new V(),
      angle:0,spin:0,fall:new V(),age:0}
    if(kind==='log')this.dynamic.add(body)
    else body.support=rootSamples.map(([u,v,w])=>{
      const x=a[0]+u*r,z=a[2]+v*r
      return {x,z,w,y:this.h.ground(x,z)}
    })
    this.byId.set(id,body)
    return body
  }
  unsupported(x,z,cut){
    if(cut<=0||!this.h.erosion?.change)return cut
    // Root fibres bridge a small part of a gradually scoured surface.
    // The sediment grid clears when a bucket recuts this location.
    const scour=max(0,-sample(this.h.erosion.change,x,z))
    return cut-min(.035,.1*min(cut,scour))
  }
  inspect(t,elapsed){
    let lack=0,flood=0,dx=0,dz=0
    const base=t.a
    for(const s of t.support){
      const cut=this.unsupported(s.x,s.z,s.y-this.h.ground(s.x,s.z))
      const broken=clamp((cut-.035)/(.41+t.radius*.46),0,1)
      const saturation=clamp((this.h.depth(s.x,s.z)-.18)/.27,0,1)
      lack+=s.w*broken;flood+=s.w*saturation
      const pressure=s.w*(broken+.32*saturation)
      dx+=pressure*(s.x-base.x);dz+=pressure*(s.z-base.z)
    }
    t.bias.set(dx,0,dz)
    // Young trees can join the simulation after the soil was already cut.
    const gap=this.unsupported(base.x,base.z,base.y-this.h.ground(base.x,base.z))
    t.loss=clamp(max(lack*1.94+hypot(dx,dz)*.55,(gap-.07)/.43),0,1)
    // Sustained inundation matters. Riparian species tolerate it for longer.
    const endurance=1.12*({pine:19,alder:39,willow:95,forage:155}[t.species]||33)
    // A wet shoreline isn't enough to topple a tree. Most of the root plate
    // needs to be deeply inundated. Old stumps can still be dug or pried out.
    // The woodland clock owns prolonged inundation. Retain the
    // mechanical load when roots are undercut, but let intact trees
    // die standing over seasons before their trunks collapse.
    const drowning=t.kind==='stump'?0:clamp((flood-.57)/.40,0,1)*
      (this.h.woodland?clamp((t.loss-.15)*2,0,1):1)
    t.waterStress=clamp(t.waterStress+elapsed*(drowning>0?drowning/endurance:-.028),0,1)
    t.strain=max(0,t.strain-elapsed*.06)
    const damage=t.loss+t.waterStress+.82*t.notch+t.strain
    if(damage>=1){
      const strongest=max(t.loss,t.waterStress,.82*t.notch,t.strain)
      const cause=strongest===t.loss?'Undercut roots':strongest===t.waterStress?'Flooded roots':
        strongest===t.strain?'Bucket push':'Beaver cut'
      this.fell(t,t.bias,cause)
    }
  }
  fell(t,vector,reason='Bucket push'){
    if(t.state!=='rooted')return
    t.cause=reason
    const v=t.fall.copy(vector);v.y=0
    if(v.lengthSq()<.0001){
      const {x,z}=t.a,h=this.h
      v.set(h.ground(x-.9,z)-h.ground(x+.9,z),0,h.ground(x,z-.9)-h.ground(x,z+.9))
      if(v.lengthSq()<.001)v.set(x<channel(z)?1:-1,0,.3)
    }
    v.normalize()
    t.state='falling';t.angle=0;t.spin=reason==='Bucket push'?.57:.27;t.age=0
    this.dynamic.add(t);this.onFall(t,reason)
  }
  beaverTree(side,z=-13,excludeId=null){
    let best,score=Infinity
    for(const t of this.byId.values()){
      if(t.kind!=='tree'||t.state!=='rooted'||t.snag||t.id===excludeId||t.radius>.29)continue
      const bank=t.a.x-channel(t.a.z)
      if(Math.sign(bank)!==side||abs(bank)>11)continue
      const cost=.93*abs(t.a.z-z)+abs(bank)*1.25+t.radius*18+(t.species==='forage'?0:5)+(t.species==='pine'?11:0)
      if(cost<score){score=cost;best=t}
    }
    return best||null
  }
  gnaw(t,amount){
    if(!t||t.snag||t.state!=='rooted')return true
    t.notch=min(1,t.notch+amount)
    if(t.notch>=.9999||t.notch+t.loss+.48*t.waterStress>=1){
      this.fell(t,new V(channel(t.a.z)-t.a.x,0,1.7),'Beaver cut')
      return true
    }
    return false
  }
  // Both workers draw from the same crown. A log keeps its history when
  // carried by the machine or taken downstream by the current.
  takeBranch(t){
    if(!t?.yield||t.state!=='loose'||t.harvest>=1)return false
    const used=round(t.harvest*t.yield)
    t.harvest=min(1,(used+1)/t.yield)
    if(t.harvest===1){
      // The stripped stem ends below the old crown. Drop the invisible
      // overhang from bucket contacts, buoyancy and the flow obstruction.
      t.b.lerp(t.a,1-t.stemLength/t.length)
      t.length=t.stemLength
    }
    t.version++
    return true
  }
  damSites(){return logDams(this.h,this.dynamic)}
  brushSupport(x,y,z){return brushSupport(this.dynamic,x,y,z)}
  refreshWater(){
    const logs=[...this.dynamic].filter(t=>t.state==='loose')
    const brush=this.brush?.bundles()??[]
    this.lodged=brush.length
    // Keep the worker's actual branch load in the same water calculation
    // as loose forks. A stick must still have wood to hold it in place.
    for(const s of this.beaverBrush??[]){
      if(!s.packed||s.removed||!this.brushSupport(s.x,s.y,s.z))continue
      brush.push({x:s.x,y:s.y,z:s.z,angle:s.a,length:1.4*s.size,radius:.095*s.size})
    }
    this.packed=brush.length-this.lodged
    // Placed cobbles obstruct the same face strips as woody debris, but
    // are not counted as beaver work or as independent log dams.
    for(const s of this.ballast?.values()??[]){
      if(s.held)continue
      brush.push({x:s.x,y:s.y+s.offset,z:s.z,angle:s.angle,length:2*s.sx,radius:s.sy})
    }
    this.h.setWood?.(logs,brush)
    this.nextWater=this.age+.16
  }
  blocked(x,z,radius=1.33){
    for(const t of this.byId.values()){
      if(t.state!=='rooted'||t.kind==='stump')continue
      if((x-t.a.x)**2+(z-t.a.z)**2<(t.radius+radius)**2)return true
    }
    return false
  }
  // Manual pressure on rooted timber. The moving steel constrains loose
  // logs separately in drift(), including during automatic digging.
  push(oldTip,tip){
    direction.subVectors(tip,oldTip)
    const dist=direction.length()
    if(dist<.0005||dist>2)return
    for(const t of this.byId.values()){
      if(t.state!=='rooted'||(t.a.x-tip.x)**2+(t.a.z-tip.z)**2>2)continue
      const f=fraction(t,tip)
      contact.lerpVectors(t.a,t.b,f)
      const r=t.radius+.57
      if(contact.distanceToSquared(tip)>r*r)continue
      if(off.subVectors(contact,oldTip).dot(direction)<=0)continue
      t.strain+=dist*(.78+min(2.6,t.length*f)*.54)/(t.radius*3.1+.44)
      if(t.strain+t.loss+t.waterStress+t.notch>=1)this.fell(t,direction)
    }
  }
  pryStump(t,forward,advance,mode){
    const {x,z}=t.a,r=t.radius
    // Breakaway distance grows with root size. A deeper bite gets under
    // the roots sooner, especially on wet or previously undercut banks.
    const wet=clamp(this.h.moisture?.(x,z)??0,0,1)
    const resistance=(.025+.32*r)*(1-.35*wet)
    t.strain+=advance*[.75,1,1.4][mode]/resistance
    if(t.strain+t.loss<1)return false
    this.fell(t,forward,'Blade push')
    // A short root ball breaks free immediately. Waiting for the long
    // tree-fall animation would let the tracks drive over its pivot.
    t.state='loose';t.version++;this.nextWater=0
    t.va.copy(forward).multiplyScalar(.45);t.va.y=.55
    t.vb.copy(forward).multiplyScalar(1.05);t.vb.y=.25
    if(this.h.dig&&this.h.drop){
      const soil=this.h.dig(x,z,.5+r,.42*r*r)
      this.h.drop(x+forward.x*.86,z+forward.z*.86,.64+r,soil,this.h.lastSoil)
    }
    return true
  }
  grip(t,point){
    if(this.held||t.state!=='loose'||nearest(t,point,contact).distanceTo(point)>1.42)return false
    this.held=t;t.state='held'
    this.gripAt=fraction(t,point)
    this.gripYaw=Math.atan2(t.b.z-t.a.z,t.b.x-t.a.x)
    t.va.setScalar(0);t.vb.setScalar(0)
    return true
  }
  // Lowest clearance for a horizontal load. A crosspiece can rest near
  // either end, far away from the point under the hook.
  supportHeight(x,z){
    const {length,radius}=this.held,c=cos(this.gripYaw),s=sin(this.gripYaw)
    const x0=x-this.gripAt*length*c,z0=z-this.gripAt*length*s
    let height=-Infinity
    const n=Math.ceil(length/.25)
    for(let i=0;i<=n;i++){
      const d=length*i/n
      height=max(height,this.h.ground(x0+c*d,z0+s*d)+radius)
    }
    for(const t of this.dynamic){
      if(t.state!=='loose')continue
      const r=radius+t.radius
      if(max(t.a.y,t.b.y)+r<=height)continue
      const ax=t.a.x-x0,az=t.a.z-z0,bx=t.b.x-x0,bz=t.b.z-z0
      const da=c*az-s*ax,db=c*bz-s*bx
      if(min(da,db)>r||max(da,db)<-r)continue
      const steps=Math.ceil(t.length/min(.09,.4*r))
      for(let j=0;j<=steps;j++){
        const f=j/steps,dx=ax+(bx-ax)*f,dz=az+(bz-az)*f
        const d=clamp(c*dx+s*dz,0,length)
        const rise=r*r-(dx-d*c)**2-(dz-d*s)**2
        if(rise>0)height=max(height,t.a.y+(t.b.y-t.a.y)*f+Math.sqrt(rise))
      }
    }
    return height
  }
  carry(tip,rotation,dt){
    const t=this.held
    if(!t)return
    this.gripYaw+=rotation*dt*1.17
    const dir=direction.set(cos(this.gripYaw),0,sin(this.gripYaw))
    const center=contact.copy(tip)
    center.y=max(tip.y+t.radius*.44,this.supportHeight(tip.x,tip.z))
    const w=1-Math.exp(-22*dt)
    t.a.lerp(off.copy(center).addScaledVector(dir,-this.gripAt*t.length),w)
    t.b.lerp(off.copy(center).addScaledVector(dir,(1-this.gripAt)*t.length),w)
    this.project(t);t.version++
  }
  release(){
    const t=this.held
    if(t){this.held=null;t.state='loose';t.placed=true;t.age=0;t.version++;this.nextWater=0}
  }
  fallStep(t,dt){
    t.spin+=dt*14.715/max(1,t.length)*sin(t.angle)
    t.angle+=t.spin*dt
    t.b.copy(t.a).addScaledVector(t.fall,t.length*sin(t.angle)).addScaledVector(up,t.length*cos(t.angle))
    if(t.angle<.88)return
    let hit=false
    for(let f=.24;f<1.01;f+=.094){
      contact.lerpVectors(t.a,t.b,f)
      if(contact.y<=this.h.ground(contact.x,contact.z)+t.radius*.72){hit=true;break}
    }
    if(!hit&&t.angle<Math.PI*.5)return
    t.state='loose'
    this.impact(t)
    t.vb.copy(t.fall).multiplyScalar(min(1.7,t.spin*t.length*cos(t.angle)))
    t.vb.y=-min(4,t.spin*t.length*sin(t.angle))
    t.age=0;this.nextWater=0
  }
  project(t){
    const d=correction.subVectors(t.b,t.a),len=d.length()
    if(len<.00001){t.b.copy(t.a);t.b.x+=t.length;return}
    const k=(len-t.length)*.5/len
    t.a.addScaledVector(d,k);t.b.addScaledVector(d,-k)
  }
  drift(t,dt,alpha,seconds){
    const {a,b,va,vb,radius:r}=t
    const count=Math.ceil(t.length/.63)+1
    let wet=0
    t.grounded=t.touching=t.driven=false
    t.press=null;t.hitSpeed=0
    t.lastA.copy(a);t.lastB.copy(b)
    va.y-=dt*9.81;vb.y-=dt*9.81
    for(let j=0;j<count;j++){
      const f=j/(count-1),g=1-f
      contact.lerpVectors(a,b,f)
      const {x,y,z}=contact,h=this.h.ground(x,z),d=this.h.depth(x,z)
      if(d<.006||y-r>=h+d)continue
      const immersion=clamp((h+d+r-y)/(2*r),0,1)
      wet+=immersion
      const idx=clamp(round(z/S)+half,0,N-1)*N+clamp(round(x/S)+half,0,N-1)
      const boost=dt*immersion*2/count
      const u=clamp(this.h.flowX[idx]/max(.1,d),-2,2),v=clamp(this.h.flowZ[idx]/max(.1,d),-2,2)
      const force=off.lerpVectors(va,vb,f)
      force.set(2.2*(u-force.x),15.6-5*force.y,2.2*(v-force.z))
      va.addScaledVector(force,boost*g);vb.addScaledVector(force,boost*f)
    }
    if(wet&&!t.wet)this.disturb((a.x+b.x)*.5,(a.z+b.z)*.5)
    t.wet=wet>0
    a.addScaledVector(va,dt);b.addScaledVector(vb,dt)
    for(const tool of t.tools)if(tool.resolve(t,this.h,alpha,seconds)){
      t.press=tool
      if(tool.travel>.0001)t.driven=t.placed=true
    }
    this.support(t,3)
  }
  support(t,passes){
    const {a,b,va,vb,radius:r}=t
    const count=Math.ceil(t.length/.63)+1
    // Resolve the segment against terrain along its whole span. The two
    // endpoints receive impulses in proportion to their contact leverage.
    for(let iter=0;iter<passes;iter++){
      this.project(t)
      for(let j=0;j<count;j++){
        // Seat both ends before testing humps between them.
        const f=j===0?0:j===1?1:(j-1)/(count-1),g=1-f
        contact.lerpVectors(a,b,f)
        const {x,y,z}=contact
        const rise=this.h.ground(x,z)+r*.87-y
        if(rise<=0)continue
        const k=1/(g*g+f*f)
        a.y+=rise*g*k;b.y+=rise*f*k;t.grounded=true
        const vn=g*va.y+f*vb.y
        if(vn<0){
          va.y-=vn*g*k;vb.y-=vn*f*k
          const gx=(this.h.ground(x-.25,z)-this.h.ground(x+.25,z))*2
          const gz=(this.h.ground(x,z-.25)-this.h.ground(x,z+.25))*2
          const slope=hypot(gx,gz)
          if(slope>.29){
            const shove=min(.5,slope-.29)*min(.5,-vn)/slope
            va.x+=gx*shove*g;vb.x+=gx*shove*f
            va.z+=gz*shove*g;vb.z+=gz*shove*f
          }
        }
      }
    }
    this.project(t)
    direction.subVectors(b,a).normalize()
    const radial=off.subVectors(vb,va).dot(direction)*.5
    va.addScaledVector(direction,radial);vb.addScaledVector(direction,-radial)
  }
  finish(t,dt){
    const {a,b,va,vb}=t
    const drag=Math.exp(-dt*(t.grounded?6.7:.17))
    va.multiplyScalar(drag);vb.multiplyScalar(drag)
    if(t.touching&&t.grounded&&!t.driven){
      // Static friction under the pile prevents tiny gravity corrections
      // spreading its supports every frame. A shove or rising water frees it.
      if(hypot(a.x-t.lastA.x,a.z-t.lastA.z)<dt*.1&&hypot(va.x,va.z)<.18){
        a.x=t.lastA.x;a.z=t.lastA.z;va.x=va.z=0
      }
      if(hypot(b.x-t.lastB.x,b.z-t.lastB.z)<dt*.1&&hypot(vb.x,vb.z)<.18){
        b.x=t.lastB.x;b.z=t.lastB.z;vb.x=vb.z=0
      }
      this.project(t)
    }
    if(t.hitSpeed>.55&&this.age>=this.nextKnock){
      this.impact(t,t.hitSpeed);this.nextKnock=this.age+.16
    }
    if(max(abs(a.x),abs(b.x),abs(a.z),abs(b.z))>bound){
      const dx=clamp(min(a.x,b.x),-bound,bound)-min(a.x,b.x)+min(0,bound-max(a.x,b.x))
      const dz=clamp(min(a.z,b.z),-bound,bound)-min(a.z,b.z)+min(0,bound-max(a.z,b.z))
      a.x+=dx;b.x+=dx;a.z+=dz;b.z+=dz;va.setScalar(0);vb.setScalar(0)
    }
  }
  stormGust(climate){
    // A single exposed tree can fail at a gust peak. Favour tall slender
    // stems with wet or undermined roots. Stumps and young shoots stay put.
    let candidate,limit=1
    for(const t of this.byId.values()){
      if(t.kind!=='tree'||t.state!=='rooted'||t.length<4)continue
      const {x,z}=t.a
      if(Math.abs(x)>bound||Math.abs(z)>bound)continue
      const exposure=.83+.17*Math.sin(x*5.7+z*2.9+climate.windAngle*3)
      const load=climate.gust*exposure*(.23+Math.min(.62,t.length*.037)+.15*this.h.moisture(x,z))
      const risk=load+.7*t.loss+.55*t.waterStress+.35*t.notch
      if(risk>limit){limit=risk;candidate=t}
    }
    if(candidate)this.fell(candidate,new V(cos(climate.windAngle),0,sin(climate.windAngle)),'Storm damage')
    climate.gust=0
  }
  step(dt,tools=[]){
    if(this.h.climate?.gust)this.stormGust(this.h.climate)
    this.age+=dt
    if(this.age>=this.nextRoots){
      const elapsed=this.nextRoots?this.age-this.nextRoots+.28:0
      this.nextRoots=this.age+.28
      for(const t of this.byId.values())if(t.state==='rooted')this.inspect(t,elapsed)
    }
    // All trunks advance together. Reapply the blade and terrain between
    // contact passes so the back of a pile cannot pass through the steel.
    let n=Math.max(1,Math.ceil(dt*60))
    const loose=[],pairs=[]
    for(const t of this.dynamic){
      if(t.state==='held')continue
      t.tools.length=0
      if(dt>0)for(const tool of tools)if(tool.near(t,dt)){
        t.tools.push(tool)
        n=max(n,tool.steps)
      }
    }
    const step=dt/n
    for(let i=0;i<n;i++){
      const alpha=(i+1)/n
      loose.length=0
      for(const t of this.dynamic){
        if(t.state==='held')continue
        t.age+=step
        if(t.state==='falling'){
          this.fallStep(t,step);t.version++
          if(t.state==='falling')continue
        }
        this.drift(t,step,alpha,dt)
        loose.push(t)
      }
      if(loose.length>1){
        findPairs(loose,pairs)
        for(let pass=0;pairs.length&&pass<8;pass++){
          solvePairs(pairs)
          let active=false
          for(const t of loose)if(t.touching){
            active=true
            t.press?.resolve(t,this.h,alpha,dt)
            this.support(t,1)
          }
          if(!active)break
        }
      }
      for(const t of loose){
        this.finish(t,step)
        if(!t.lastA.equals(t.a)||!t.lastB.equals(t.b))t.version++
      }
    }
    this.brush?.step(dt)
    if(this.age>=this.nextWater)this.refreshWater()
  }
  state(){
    const items=[]
    for(const t of this.byId.values()){
      if(t.state==='rooted'&&!t.waterStress&&!t.notch&&!t.strain)continue
      const {id,state,waterStress,strain,notch,spin,angle,age}=t
      items.push({id,state,waterStress,strain,notch,spin,angle,age,placed:t.placed,harvest:t.harvest,cause:t.cause,a:t.a.toArray(),b:t.b.toArray(),va:t.va.toArray(),vb:t.vb.toArray(),fall:t.fall.toArray()})
    }
    return {items,gripAt:this.gripAt,gripYaw:this.gripYaw}
  }
  restore(data){
    if(!data)return
    this.gripAt=data.gripAt;this.gripYaw=data.gripYaw
    for(const s of data.items){
      const t=this.byId.get(s.id)
      if(!t)continue
      for(const key of ['state','waterStress','strain','notch','spin','angle','age'])t[key]=s[key]
      t.harvest=s.harvest??0
      t.placed=s.placed??false
      if(t.harvest===1)t.length=t.stemLength
      t.cause=s.cause??(t.notch&&t.state!=='rooted'?'Beaver cut':null)
      for(const key of ['a','b','va','vb','fall'])t[key].fromArray(s[key])
      if(t.state!=='rooted')this.dynamic.add(t)
      if(t.state==='held')this.held=t
      t.version++
    }
    this.refreshWater()
  }
}
