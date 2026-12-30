import {Vector3} from 'three'
import {N,S,sample} from './hydro.js'

const {abs,min,max,sin,cos,hypot,exp}=Math
const limit=(N-1)*S*.5
const clamp=(v,lo,hi)=>max(lo,min(hi,v))
const radius=s=>clamp(.06*s.sx,.041,.078)
const length=s=>1.15*s.sx

// Small forks share one instanced mesh. Only disturbed pieces need motion,
// and only wood caught against a real trunk obstructs a hydraulic face.
export function makeBrush(hydro,timber,sites,place){
  const left=new Vector3(),right=new Vector3(),moved=new Set(),active=new Set()
  let scan=0
  function wake(i,wet){
    const s=sites[i]
    active.add(i);moved.add(i)
    s.motion={wet,vx:0,vz:0}
    return s.motion
  }
  function pushBrush(blade,advance){
    if(!(advance>0))return
    blade.left.getWorldPosition(left)
    blade.right.getWorldPosition(right)
    const span=hypot(right.x-left.x,right.z-left.z)
    if(span<.01)return
    const dx=(right.z-left.z)/span,dz=(left.x-right.x)/span
    const x=(left.x+right.x)*.5,z=(left.z+right.z)*.5
    const roll=(right.y-left.y)/span
    for(let i=0;i<sites.length;i++){
      const s=sites[i],u=s.x-x,v=s.z-z
      if(s.held)continue
      if(abs(u)>3||abs(v)>3)continue
      const along=u*dx+v*dz,side=v*dx-u*dz
      if(along<-.1||along>1.3)continue
      // Off-centre contacts turn a fork broadside as it slides.
      const forward=cos(s.angle)*dx-sin(s.angle)*dz
      const across=-sin(s.angle)*dx-cos(s.angle)*dz
      const half=.56*s.sx
      if(abs(side)>span*.5+half*abs(across)+.08*s.sz)continue
      const ground=hydro.ground(s.x,s.z),wet=!!s.motion?.wet
      const height=wet?s.y:ground,rise=wet?0:ground-s.y
      const edge=(left.y+right.y)*.5+roll*clamp(side,-span*.5,span*.5)
      if(edge>height+.09*s.sy||edge<height-.64||rise<-.2||rise>.47)continue
      // A fresh windrow reaches loose brush before the steel does.
      const reach=max(.07+.09*s.sz+half*abs(forward),min(.91,6*rise))
      if(along>=reach)continue
      const shift=min(.16,advance*1.35,reach-along),drift=shift*side*.17
      s.x+=dx*shift-dz*drift;s.z+=dz*shift+dx*drift
      s.angle-=shift*forward*(across*2.7+.17*side)
      const m=wake(i,wet)
      m.vx=.44*dx;m.vz=.44*dz
      if(!wet)s.y=hydro.ground(s.x,s.z)
      place(i,hydro)
    }
  }

  // Test the fork against loose timber, not a zone around a known dam.
  // Search a short way along the trunk for a wet gap within the fork.
  function snag(s){
    const r=radius(s),half=length(s)*.5
    for(const t of timber.dynamic){
      if(t.state!=='loose'||t.kind==='stump')continue
      const {a,b,radius:R}=t,dx=b.x-a.x,dz=b.z-a.z
      const span=hypot(dx,dz)
      if(span<.2)continue
      const u=clamp(((s.x-a.x)*dx+(s.z-a.z)*dz)/(span*span),0,1)
      const x=a.x+dx*u,z=a.z+dz*u,y=a.y+(b.y-a.y)*u
      const across=abs(sin(s.angle)*dx+cos(s.angle)*dz)/span
      if(hypot(s.x-x,s.z-z)>R+r+.08+half*across||abs(s.y-y)>R+.12)continue
      const axis=abs(dx)>abs(dz)?'z':'x'
      let gap=0,at=u,target=s.y
      const reach=half+.5*R
      for(const d of [0,.5*reach,-.5*reach,reach,-reach]){
        const f=clamp(u+d/span,0,1)
        const face=hydro.woodCoverage?.(a.x+dx*f,a.z+dz*f,axis)
        if(face&&face.gap>gap){
          const stem=a.y+(b.y-a.y)*f
          gap=face.gap;at=f;target=clamp(face.y,stem-R-r,stem+R+r)
        }
      }
      const m=s.motion
      m.vx=m.vz=0
      // On a sealed face the fork rests against the upstream bark.
      const bank=gap?0:Math.sign((s.z-z)*dx-(s.x-x)*dz)*(R+r)
      m.jam={id:t.id,u:at,x:a.x+dx*at,z:a.z+dz*at,y:a.y+(b.y-a.y)*at,target,bank}
      return
    }
  }
  function caught(s,dt){
    const m=s.motion,j=m.jam,t=timber.byId.get(j.id)
    if(t?.state==='loose'){
      const {a,b}=t
      const dx=b.x-a.x,dz=b.z-a.z
      const x=a.x+dx*j.u,z=a.z+dz*j.u,y=a.y+(b.y-a.y)*j.u
      if(hypot(x-j.x,y-j.y,z-j.z)<.15+t.radius*.5){
        const f=1-exp(-5*dt),offset=j.bank/max(.1,hypot(dx,dz))
        s.x+=(x-dz*offset-s.x)*f;s.z+=(z+dx*offset-s.z)*f
        s.y+=(max(hydro.ground(s.x,s.z)+radius(s),j.target+y-j.y)-s.y)*f
        const turn=Math.atan2(-dz,dx)-s.angle
        s.angle+=Math.atan2(sin(2*turn),cos(2*turn))*.5*f
        return true
      }
    }
    // A lifted or displaced support no longer holds the fork underwater.
    delete m.jam
    m.free=.48
    return false
  }
  function advance(s,dt){
    const m=s.motion
    if(m.jam&&caught(s,dt))return
    const {x,z}=s,ground=hydro.ground(x,z),depth=hydro.depth(x,z)
    const wet=depth>(m.wet?.018:.036)
    if(wet){
      const f=1-exp(-3.2*dt)
      // Water velocities live on staggered faces and are stored as flux.
      const vx=sample(hydro.flowX,x-S*.5,z)/max(.055,depth)
      const vz=sample(hydro.flowZ,x,z-S*.5)/max(.055,depth)
      const speed=hypot(vx,vz),carry=min(.9,1.8/max(.01,speed))
      m.vx+=(vx*carry-m.vx)*f;m.vz+=(vz*carry-m.vz)*f
      s.angle+=.45*min(speed,1)*sin(2*(Math.atan2(-vz,vx)-s.angle))*dt
      s.y+=((ground+depth-.012)-s.y)*(m.wet?1-exp(-9*dt):1)
    }else{
      // Momentum and the downhill component of gravity take a twig over
      // a sloping bank even after the cutting edge loses contact.
      const gx=(hydro.ground(x-.22,z)-hydro.ground(x+.22,z))/.44
      const gz=(hydro.ground(x,z-.22)-hydro.ground(x,z+.22))/.44
      const slope=hypot(gx,gz),drag=exp(-7*dt)
      const downhill=clamp((slope-.25)*1.8,0,1.1)/max(.01,slope)
      m.vx=m.vx*drag+gx*downhill*(1-drag)
      m.vz=m.vz*drag+gz*downhill*(1-drag)
      if(hypot(m.vx,m.vz)<.025&&slope<.26){
        s.y=ground
        delete s.motion
        return
      }
    }
    m.wet=wet
    s.x=clamp(x+m.vx*dt,-limit,limit)
    s.z=clamp(z+m.vz*dt,-limit,limit)
    if(!wet)s.y=hydro.ground(s.x,s.z)
    else if(m.free>0)m.free-=dt
    else snag(s)
  }
  function step(dt){
    if(!(dt>0))return
    scan-=dt
    if(scan<=0){
      scan=.55
      for(let i=0;i<sites.length;i++){
        const s=sites[i]
        if(s.held||s.motion||hydro.depth(s.x,s.z)<.055)continue
        const ground=hydro.ground(s.x,s.z)
        if(abs(s.y-ground)>.13)continue
        wake(i,true)
        s.y=ground+hydro.depth(s.x,s.z)-.012
      }
    }
    const n=Math.ceil(dt/.07)
    for(const i of active){
      const s=sites[i]
      for(let j=0;j<n&&s.motion;j++)advance(s,dt/n)
      if(!s.motion)active.delete(i)
      place(i,hydro)
    }
  }
  function bundles(){
    const out=[]
    for(const i of active){
      const s=sites[i]
      if(s.motion.jam)out.push({x:s.x,y:s.y,z:s.z,angle:s.angle,length:length(s),radius:radius(s)})
    }
    return out
  }
  function brushState(){
    return Array.from(moved,i=>{
      const {x,y,z,angle,motion}=sites[i],row=[i,x,y,z,angle]
      if(motion)row.push(structuredClone(motion))
      return row
    })
  }
  function restoreBrush(data){
    if(!Array.isArray(data))return
    for(const entry of data){
      if(!Array.isArray(entry)||entry.length<5||!entry.slice(0,5).every(Number.isFinite))continue
      const [i,x,y,z,angle,motion]=entry
      if(!sites[i]||max(abs(x),abs(z))>limit)continue
      const s=sites[i]
      Object.assign(s,{x,y,z,angle})
      if(motion&&Number.isFinite(motion.vx)&&Number.isFinite(motion.vz)){
        s.motion=structuredClone(motion)
        active.add(i)
      }
      place(i,hydro)
      moved.add(i)
    }
  }
  function take(i){
    const s=sites[i]
    active.delete(i);moved.add(i)
    s.held=true;s.motion=null
    timber.nextWater=0
  }
  function release(i){
    const s=sites[i]
    s.held=false
    const wet=hydro.depth(s.x,s.z)>.036
    s.y=hydro.ground(s.x,s.z)+(wet?hydro.depth(s.x,s.z):0)
    wake(i,wet)
    place(i,hydro)
    timber.nextWater=0
  }
  return {pushBrush,step,bundles,brushState,restoreBrush,sites,take,release,place}
}
