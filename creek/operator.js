import * as T from 'three'
import {makeMachine} from './machine.js'

const V=T.Vector3, clamp=T.MathUtils.clamp
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const ease=x=>x*x*(3-2*x)
export const capacity=2
export function operator(scene,sim,world,message,keys){
  const m=makeMachine(),{root,house,boom,stick,bucket,tip}=m
  scene.add(root)
  let yaw=0,travel=0,stamp=0,turn=0,speed=0,load=0,task=null,moved=0,active=false
  const p=root.position
  p.set(-6.8,sim.ground(-6.8,0),0)
  function rest(){
    boom.rotation.z=.633;stick.rotation.z=-1.876;bucket.rotation.z=-.83
    house.rotation.y=-.09
  }
  rest()
  const soil=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x59402a,roughness:.89}),75)
  const tmp=new T.Object3D(),parts=[]
  soil.frustumCulled=false;soil.count=0;soil.castShadow=true;scene.add(soil)
  function emit(x,y,z,fall){
    if(sim.depth(x,z)>.05)world.disturb(x,z)
    const R=()=>Math.random()-.5
    for(let i=0;i<6;i++)parts.push({x:x+R()*.7,y:y+R()*.4,z:z+R()*.72,vx:R()*1.6,vz:R()*1.6,vy:fall?-1:Math.random()*1.9,s:.044+Math.random()*(fall?.15:.06)})
  }
  function debris(dt){
    let n=0
    for(let j=parts.length-1;j>=0;j--){
      const a=parts[j];a.x+=a.vx*dt;a.z+=a.vz*dt;a.vy-=9.81*dt;a.y+=a.vy*dt
      if(a.y<sim.ground(a.x,a.z)-.04||n>=75){parts.splice(j,1);continue}
      tmp.position.set(a.x,a.y,a.z);tmp.rotation.set(a.y,a.x,a.vy);tmp.scale.set(a.s,a.s*.76,a.s);tmp.updateMatrix()
      soil.setMatrixAt(n++,tmp.matrix)
    }
    soil.count=n;soil.instanceMatrix.needsUpdate=true
  }
  function read(){return [house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]}
  function pose(a){[house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]=a}
  function solve(x,y,z,angle){
    const to=root.worldToLocal(new V(x,y,z)),r=Math.sqrt(Math.max(.01,to.x*to.x+to.z*to.z-.35*.35))
    const spin=Math.atan2(-to.z,to.x)-Math.atan2(.35,r)
    const X=r-.9-1.55*Math.cos(angle),Y=to.y-1.85-1.55*Math.sin(angle)
    const b=-Math.acos(clamp((X*X+Y*Y-5.95**2-3.15**2)/(2*5.95*3.15),-.96,.994))
    const a=Math.atan2(Y,X)-Math.atan2(3.15*Math.sin(b),5.95+3.15*Math.cos(b))
    return [spin,clamp(a,-.42,1.36),b,clamp(angle-a-b,-1.96,1.23)]
  }
  function check(x,z,drop=load>.005){
    const d=Math.hypot(x-p.x,z-p.z)
    if(d<(drop?2.75:3.3))return 'Too close to the tracks'
    if(d>(drop?10.03:9.55))return 'Out of reach · drive closer'
    if(Math.max(Math.abs(x),Math.abs(z))>39)return 'Outside the clearing'
    if(!drop&&sim.ground(x,z)<p.y-4.1)return 'Dig limit reached'
    return ''
  }
  function command(x,z,drop=load>.005){
    if(task){message('Finish the current stroke first');return}
    const warning=check(x,z,drop)
    if(warning){message(warning);return}
    if(drop&&!load){message('Bucket is empty');return}
    const h=sim.ground(x,z),d=Math.hypot(p.x-x,p.z-z)
    const a=read()
    const digAngle=Math.max(-2.08,-1.57+(d-8.35)*.38)
    const open=solve(x,h+(drop?1.52:1.04),z,drop?-1.98:digAngle+.26)
    const contact=solve(x,h+(drop?1.22:-.04),z,drop?-.8:digAngle)
    const curled=solve(x,h+(drop?1.4:-.6),z,drop?-.58:digAngle-.44)
    // Keep the teeth in the cut as material is removed.
    const hoist=solve(x,Math.max(h+1.79,p.y+1.55),z,drop?-1.22:-2.42)
    // Stay clear of banks while swinging a full load.
    const lift=[a[0],Math.max(.61,a[1]),Math.min(a[2],-1.08),a[3]]
    const duration=.46+Math.abs(wrap(a[0]-open[0]))*.86+Math.abs(a[1]-open[1])*.32
    task={x,z,h,drop,mt:0,j:0,volume:drop?load:capacity-load,
      poses:[a,lift,open,contact,curled,hoist],dur:[.29,duration,.42,.71,.55]}
    speed=0
  }
  function motion(dt){
    let changed=false
    const a=task
    a.mt+=dt
    const j=a.j,old=a.poses[j],next=a.poses[j+1]
    const fraction=Math.min(1,a.mt/a.dur[j]),r=ease(fraction)
    pose(old.map((v,k)=>v+(k===0?wrap(next[k]-v):next[k]-v)*r))
    if(j===3){
      const amount=(r-(a.done||0))*a.volume
      a.done=r
      if(a.drop){
        const deposited=sim.drop(a.x,a.z,1.32,Math.min(load,amount))
        load=Math.max(0,load-deposited);moved+=deposited
      }else load+=sim.dig(a.x,a.z,1.59,amount)
      changed=true
      const tooth=tip.getWorldPosition(new V())
      emit(a.x,a.drop?Math.max(tooth.y,sim.ground(a.x,a.z)+.44):sim.ground(a.x,a.z)+.18,a.z,a.drop)
    }
    if(fraction===1){
      a.mt=0;a.j++
      if(a.j===a.dur.length){
        if(load<.002)load=0
        if(load>1.998)load=2
        if(!a.drop&&!load)message('Bedrock reached')
        task=null
      }
    }
    return changed
  }
  function align(dt){
    const C=Math.cos(yaw),S=Math.sin(yaw)
    const h=(dx,dz)=>sim.ground(p.x+dx*C+dz*S,p.z-dx*S+dz*C)
    const front=(h(1.7,-1.12)+h(1.7,1.12))*.5,back=(h(-1.7,-1.12)+h(-1.7,1.12))*.5
    const pitch=clamp(Math.atan2(front-back,3.4),-.49,.49)
    const roll=clamp(Math.atan2(h(0,-1.12)-h(0,1.12),2.24),-.38,.38)
    const f=Math.min(1,dt*9)
    root.rotation.order='YXZ';root.rotation.y=yaw
    root.rotation.z+=(pitch-root.rotation.z)*f;root.rotation.x+=(roll-root.rotation.x)*f
    p.y+=(Math.max((front+back)*.5,h(0,0)-.025)-.038*sim.moisture(p.x,p.z)-p.y)*f
  }
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  function drive(dt){
    let changed=false
    const wet=sim.moisture(p.x,p.z),traction=1-.5*wet
    const v=axis('KeyW','KeyS')*1.52*traction,spin=axis('KeyA','KeyD')*.62*dt*traction
    yaw+=spin;turn+=spin
    speed+=(v-speed)*Math.min(1,dt*(v?2.95:6))
    if(Math.abs(speed)<.01&&!v)speed=0
    const dx=Math.cos(yaw),dz=-Math.sin(yaw),dir=Math.sign(speed)
    const nx=p.x+dx*speed*dt,nz=p.z+dz*speed*dt
    if((v&&world.blocked?.(nx+dx*dir*1.72,nz+dz*dir*1.72))||Math.abs(nx)>28||Math.abs(nz)>32||sim.depth(nx+dx*dir*1.65,nz+dz*dir*1.65)>1.12||
       Math.abs(sim.ground(nx+dx*dir*1.7,nz+dz*dir*1.7)-p.y)>1.18){
      if(v)message('Path blocked · reverse or turn')
      speed=0
    }else{
      p.x=nx;p.z=nz;travel+=speed*dt
      stamp+=Math.abs(speed*dt)+Math.abs(spin*1.2)
      if(stamp>.21){
        for(const s of [-1,1])world.imprint(p.x+dx*s*1.78,p.z+dz*s*1.78,yaw)
        const offset=Math.sign(speed)*1.69
        sim.rut(p.x+dx*offset,p.z+dz*offset,yaw)
        changed=true
        stamp=0
      }
    }
    const a=read()
    house.rotation.y+=axis('KeyQ','KeyE')*dt*.94
    boom.rotation.z=clamp(a[1]+axis('KeyR','KeyF')*dt*.38,-.37,1.29)
    stick.rotation.z=clamp(a[2]+axis('KeyT','KeyG')*dt*.61,-2.81,-.12)
    bucket.rotation.z=clamp(a[3]+axis('KeyY','KeyH')*dt*.99,-2,1.08)
    const point=tip.getWorldPosition(new V())
    const ground=sim.ground(point.x,point.z)
    const attack=boom.rotation.z+stick.rotation.z+bucket.rotation.z
    const cutting=keys.has('KeyF')||keys.has('KeyG')||keys.has('KeyH')
    const reach=Math.hypot(point.x-p.x,point.z-p.z)
    // The teeth push through the heightfield only while hydraulics are engaged.
    // Resistance rises as the bucket fills. A closed bucket stops cutting.
    if(cutting&&reach>2.65&&point.y<ground+.045&&attack<-.5&&attack>-3.24&&load<1.999){
      const bite=clamp((ground-point.y+.055)*6,.05,1)
      const amount=dt*bite*(keys.has('KeyH')?1.94:1.28)*(1.12-.25*load)
      const q=sim.dig(point.x,point.z,1.15,Math.min(amount,capacity-load))
      if(q>0){
        load=Math.min(capacity,load+q);changed=true
        emit(point.x,ground+.11,point.z,false)
      }
    }else if(keys.has('KeyY')&&attack>-.97&&load>0&&reach>2.7){
      const q=sim.drop(point.x,point.z,1.26,Math.min(load,dt*2.35))
      moved+=q;load=Math.max(0,load-q)
      if(load<.00001)load=0
      emit(point.x,point.y,point.z,true);changed=true
    }
    const limit=ground-(changed?.16:.025)
    if(point.y<limit)boom.rotation.z+=Math.min(1.42*dt,(limit-point.y)/Math.max(1.5,reach-.9))
    active=Boolean(speed||spin||read().some((v,i)=>Math.abs(a[i]-v)>.00001))
    return changed
  }
  function update(dt){
    let dirty=false
    if(task){dirty=motion(dt);active=true}
    else dirty=drive(dt)
    align(dt);debris(dt)
    m.update(load/capacity,travel,turn)
    return dirty
  }
  function restore(s){
    p.set(s.x,sim.ground(s.x,s.z),s.z);yaw=s.yaw;load=s.load;moved=s.moved
    pose(s.pose);align(1);m.update(load/capacity,0,yaw)
  }
  function state(){return {x:p.x,z:p.z,yaw,load,moved,pose:read()}}
  return {root,house,tip,command,check,update,state,restore,get active(){return active},get speed(){return speed},get task(){return task},get load(){return load},get moved(){return moved},get yaw(){return yaw}}
}
