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
  let water=0,turbidity=0,soilMoisture=0
  // Visual parcels are emitted per cubic metre so slow motion and varying
  // frame rates change neither the spray density nor the transferred volume.
  const tmp=new T.Object3D(),parts=[],side=new V(),velocity=new V(),up=new V(0,1,0)
  const tint=new T.Color(),clay=new T.Color(0x483021),silting=new T.Color(0x93724b)
  function instances(geometry,material,count,name){
    const mesh=new T.InstancedMesh(geometry,material,count)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false;mesh.count=0;mesh.name=name;scene.add(mesh)
    return mesh
  }
  const soil=instances(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.82}),230,'Soil clods')
  soil.castShadow=true
  const spray=instances(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({
    roughness:.13,transparent:true,opacity:.76,depthWrite:false
  }),260,'Water spray')
  spray.renderOrder=5
  const R=()=>Math.random()-.5
  let grains=0,drops=0,clock=0
  // The bucket sheds a broad sheet which contracts as gravity accelerates
  // the stream. Each cross-section travels from the lip to the impact site.
  const rows=22,sides=12,verts=new T.BufferAttribute(new Float32Array(rows*sides*3),3)
  const streamGeometry=new T.BufferGeometry(),indices=[]
  for(let i=0;i<rows-1;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides
    indices.push(a,b,a+sides,b,b+sides,a+sides)
  }
  streamGeometry.setIndex(indices);streamGeometry.setAttribute('position',verts)
  verts.setUsage(T.DynamicDrawUsage)
  const stream=new T.Mesh(streamGeometry,new T.MeshStandardMaterial({
    transparent:true,opacity:.66,roughness:.115,metalness:.1,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true
  }))
  stream.name='Bucket pour';stream.frustumCulled=false;stream.visible=false;stream.renderOrder=4;scene.add(stream)
  function pour(point,x,y,z,rate){
    const h=point.y-y
    if(h<.04)return
    stream.visible=true
    const width=Math.sqrt(clamp(rate/3,.01,1)),a=side.x,b=side.z
    for(let i=0;i<rows;i++){
      const t=i/(rows-1),f=t*(.39+.61*t),wave=t*15-clock*19
      const w=width*(.58-.27*t),r=width*(.19-.068*t)
      for(let j=0;j<sides;j++){
        const angle=j*Math.PI*2/sides
        const n=1+.13*Math.sin(wave+angle*3)+.09*Math.cos(2.4*wave+angle)
        const u=Math.cos(angle)*w*n,v=Math.sin(angle)*r*n
        verts.setXYZ(i*sides+j,point.x+(x-point.x)*t+u*a-v*b,
          point.y-(h+.05)*f+u*side.y*(1-t),point.z+(z-point.z)*t+u*b+v*a)
      }
    }
    verts.needsUpdate=true
    streamGeometry.computeVertexNormals()
    stream.material.color.setHex(0x8bcbd9).lerp(silting,Math.sqrt(turbidity))
  }
  function splash(x,y,z,strength){
    const vx=R()*3.7,vz=R()*3.7
    parts.push({x:x+R()*.63,y:y+.025,z:z+R()*.63,vx,vz,vy:(.68+Math.random()*1.9)*strength,
      s:.014+Math.random()*.032,liquid:true,tint:turbidity,age:0})
  }
  function emit(x,z,q,fall,liquid,dt){
    const point=tip.getWorldPosition(toothPosition),depth=sim.depth(x,z)
    const ground=sim.ground(x,z),surface=ground+depth
    side.set(0,0,1).transformDirection(tip.matrixWorld)
    if(liquid || depth>.05){
      world.disturb(x,z)
      drops+=q*(liquid?105:45)
      for(;drops>=1;drops--)splash(x,surface,z,fall?1:.67)
    }
    if(liquid && fall)pour(point,x,surface,z,q/Math.max(.0001,dt))
    grains+=q*(liquid?(fall?85:0):fall?107:53)
    const speed=fall?1.18:0
    const air=Math.max(.12,(Math.sqrt(speed*speed+19.62*Math.max(0,point.y-ground))-speed)/9.81)
    for(;grains>=1;grains--){
      const u=R()*1.16
      const px=fall?point.x+u*side.x:x+R()*.82
      const pz=fall?point.z+u*side.z:z+R()*.82
      parts.push({x:px,y:fall?point.y+R()*.12:ground+.14,z:pz,
        vx:R()*1.8+(fall?(x-point.x)/air:0),vz:R()*1.8+(fall?(z-point.z)/air:0),
        vy:fall?-speed+R():Math.random()*1.92,
        s:liquid?.014+Math.random()*.034:(.048+Math.random()**2*(fall?.145:.065))*(1+.21*soilMoisture),
        liquid,tint:liquid?turbidity:soilMoisture,age:0})
    }
  }
  function debris(dt){
    soil.count=spray.count=0
    for(let j=parts.length-1;j>=0;j--){
      const a=parts[j],mesh=a.liquid?spray:soil
      a.age+=dt;a.x+=a.vx*dt;a.z+=a.vz*dt;a.vy-=9.81*dt;a.y+=a.vy*dt
      const bed=sim.ground(a.x,a.z),depth=sim.depth(a.x,a.z)
      const floor=bed+(a.liquid?depth-.035:a.s*.38)
      if(!a.liquid && a.y<floor && a.vy<-1.2 && !a.bounced && depth<.06){
        a.bounced=true
        a.vy*=-.24*(1-.67*a.tint)
        a.vx+=sim.ground(a.x-.18,a.z)-sim.ground(a.x+.18,a.z)
        a.vz+=sim.ground(a.x,a.z-.18)-sim.ground(a.x,a.z+.18)
        a.y=floor
      }
      if(a.y<floor || a.age>2 || mesh.count>=mesh.instanceMatrix.count){parts.splice(j,1);continue}
      tmp.position.set(a.x,a.y,a.z)
      if(a.liquid){
        velocity.set(a.vx,a.vy,a.vz)
        tmp.scale.set(a.s,a.s*(1+velocity.length()*.54),a.s)
        tmp.quaternion.setFromUnitVectors(up,velocity.normalize())
        tint.setHex(0xbde9ef).lerp(silting,Math.sqrt(a.tint))
      }else{
        tmp.rotation.set(a.y+a.age*3,a.x,a.vy)
        tmp.scale.set(a.s,a.s*.76,a.s)
        tint.setHex(0x956b45).lerp(clay,a.tint).multiplyScalar(.69+a.s*2.7)
      }
      tmp.updateMatrix();mesh.setColorAt(mesh.count,tint);mesh.setMatrixAt(mesh.count++,tmp.matrix)
    }
    for(const mesh of [soil,spray])if(mesh.count){
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    }
  }
  function read(){return [house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]}
  function pose(a){[house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]=a}
  // Physical rates for the mixer. Keep this object stable across frames and
  // measure against machine time, even when the game runs in slow motion.
  const motion={drive:0,turn:0,swing:0,hydraulic:0,dig:0,dump:0,x:0,y:0,z:0,wet:0,water:false}
  const toothPosition=new V()
  function wetness(x,z,depth){
    return clamp(Math.max(.68*sim.moisture(x,z),depth/.1),0,1)
  }
  function locateTip(){
    const {x,y,z}=tip.getWorldPosition(toothPosition)
    motion.x=x;motion.y=y;motion.z=z
    const depth=sim.depth(x,z)
    const contact=clamp((sim.ground(x,z)+depth+.12-y)/.12,0,1)
    motion.wet=Math.max(motion.wet,contact*wetness(x,z,depth))
  }
  function transfer(x,z,radius,amount,drop,liquid,dt){
    // Capture the substrate before altering it. Contents are homogeneous:
    // toggling modes with a loaded bucket never converts soil into water.
    if(!(amount>0))return false
    const wet=liquid?1:wetness(x,z,sim.depth(x,z))
    const q=liquid
      ? drop?sim.pourWater(x,z,amount,turbidity):sim.scoopWater(x,z,amount)
      : drop?sim.drop(x,z,radius,amount):sim.dig(x,z,radius,amount)
    if(!(q>0))return false
    if(drop){
      motion.dump+=q
      if(!liquid)moved+=q
      load=Math.max(0,load-q)
      if(load<.000001)load=0
    }else{
      motion.dig+=q
      if(liquid)turbidity=(turbidity*load+(sim.lastScoopTurbidity||0)*q)/(load+q)
      else soilMoisture=(soilMoisture*load+wet*q)/(load+q)
      load=Math.min(capacity,load+q)
    }
    water=liquid?load:0
    motion.water=liquid;motion.wet=Math.max(motion.wet,wet)
    emit(x,z,q,drop,liquid,dt)
    if(!load)soilMoisture=turbidity=0
    return true
  }
  locateTip()
  function solve(x,y,z,angle){
    const to=root.worldToLocal(new V(x,y,z)),r=Math.sqrt(Math.max(.01,to.x*to.x+to.z*to.z-.35*.35))
    const spin=Math.atan2(-to.z,to.x)-Math.atan2(.35,r)
    const X=r-.9-1.55*Math.cos(angle),Y=to.y-1.85-1.55*Math.sin(angle)
    const b=-Math.acos(clamp((X*X+Y*Y-5.95**2-3.15**2)/(2*5.95*3.15),-.96,.994))
    const a=Math.atan2(Y,X)-Math.atan2(3.15*Math.sin(b),5.95+3.15*Math.cos(b))
    return [spin,clamp(a,-.42,1.36),b,clamp(angle-a-b,-1.96,1.23)]
  }
  function check(x,z,drop=load>0,waterMode=world.waterMode){
    const d=Math.hypot(x-p.x,z-p.z)
    if(d<(drop?2.75:3.3))return 'Too close to the tracks'
    if(d>(drop?10.03:9.55))return 'Out of reach · drive closer'
    if(Math.max(Math.abs(x),Math.abs(z))>39)return 'Outside the clearing'
    if(!drop){
      const liquid=load?water>0:waterMode
      const depth=liquid?sim.depth(x,z):0
      if(liquid && depth<=.004)return 'Choose a spot with standing water'
      if(sim.ground(x,z)+depth<p.y-4.1)return 'Dig limit reached'
    }
    return ''
  }
  function command(x,z,drop=load>0){
    if(task){message('Finish the current stroke first');return}
    const warning=check(x,z,drop)
    if(warning){message(warning);return}
    if(drop&&!load){message('Bucket is empty');return}
    const liquid=load?water>0:!!world.waterMode
    const depth=liquid?sim.depth(x,z):0
    const h=sim.ground(x,z)+depth,d=Math.hypot(p.x-x,p.z-z)
    const a=read()
    const digAngle=Math.max(-2.08,-1.57+(d-8.35)*.38)
    const open=solve(x,h+(drop?1.52:1.04),z,drop?-1.98:digAngle+.26)
    const contact=solve(x,h+(drop?1.22:liquid?-Math.min(.18,depth):-.04),z,drop?-.8:digAngle)
    const curled=solve(x,h+(drop?1.4:liquid?-Math.min(.51,depth):-.6),z,drop?-.58:digAngle-.44)
    const hoist=solve(x,Math.max(h+1.79,p.y+1.55),z,drop?-1.22:-2.42)
    const lift=[a[0],Math.max(.61,a[1]),Math.min(a[2],-1.08),a[3]]
    // Retract while curling to keep the mouth upright during water transport.
    const carry=angle=>[angle,.49,-1.87,-1.62]
    const loaded=liquid && drop
    const duration=.46+Math.abs(wrap(a[0]-open[0]))*.86+Math.abs(a[1]-open[1])*.32
    task={x,z,h,drop,water:liquid,mt:0,j:0,volume:drop?load:capacity-load,
      poses:[a,loaded?carry(a[0]):lift,loaded?carry(open[0]):open,contact,curled,
        liquid&&!drop?carry(hoist[0]):hoist],
      dur:[.29,duration,loaded?.85:.42,liquid?.96:.71,liquid&&!drop?.91:.55]}
    speed=0
  }
  // Reach the selected point with the same linkage used for soil strokes.
  // Contact callbacks run only when the bucket reaches the work face.
  function workWood(type,target,onContact){
    if(task||load>.001)return false
    const {x,y,z}=target
    const warn=check(x,z,true)
    if(warn){message(warn);return false}
    const dir=new V(x-p.x,0,z-p.z).normalize()
    const push=type==='Fell'||type==='Pry'
    const a=read()
    const lift=[a[0],Math.max(.63,a[1]),Math.min(a[2],-1.09),a[3]]
    const height=Math.max(y+1.5,p.y+1.94)
    const approach=solve(x-dir.x*.37,height,z-dir.z*.37,-1.62)
    const work=solve(x,y,z,-1.56)
    const follow=push?solve(x+dir.x*.84,y+.21,z+dir.z*.84,-1.32):work
    const hoist=solve(x,height,z,type==='Lift'?-2.07:-1.64)
    task={x,z,h:y,wood:type,mt:0,j:0,onContact,
      poses:[a,lift,approach,work,follow,hoist],
      dur:[.34,.4+Math.abs(wrap(a[0]-approach[0]))*.86,.64,push?.5:.23,.65]}
    speed=0
    return true
  }
  function advanceTask(dt){
    let changed=false
    const a=task
    a.mt+=dt
    const j=a.j,old=a.poses[j],next=a.poses[j+1]
    const fraction=Math.min(1,a.mt/a.dur[j]),r=ease(fraction)
    pose(old.map((v,k)=>v+(k===0?wrap(next[k]-v):next[k]-v)*r))
    if(a.wood&&j===3&&!a.done){
      a.done=true
      a.onContact(tip.getWorldPosition(new V()))
    }
    if(!a.wood&&j===3){
      const amount=(r-(a.done||0))*a.volume
      a.done=r
      const available=a.drop?load:capacity-load
      const requested=a.drop && fraction===1?load:Math.min(available,amount)
      changed=transfer(a.x,a.z,a.drop?1.32:1.59,requested,a.drop,a.water,dt)
    }
    if(fraction===1){
      a.mt=0;a.j++
      if(a.j===a.dur.length){
        if(!water && load>1.998)load=capacity
        if(!a.wood&&!a.drop&&!load)message(a.water?'No water left at that spot':'Bedrock reached')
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
    const liquid=load?water>0:!!world.waterMode
    const depth=liquid?sim.depth(point.x,point.z):0
    const contact=liquid?depth>.004&&point.y<ground+depth:point.y<ground+.045
    if(!world.woodMode&&cutting&&reach>2.65&&contact&&attack<-.5&&attack>-3.24&&load<1.999){
      const bite=clamp((ground+depth-point.y+(liquid?0:.055))*6,.05,1)
      const rate=liquid?2.54:(keys.has('KeyH')?1.94:1.28)*(1.12-.25*load)
      changed=transfer(point.x,point.z,1.15,Math.min(dt*bite*rate,capacity-load),false,liquid,dt)||changed
    }else if(keys.has('KeyY')&&attack>-.97&&load>0&&reach>2.7){
      changed=transfer(point.x,point.z,1.26,Math.min(load,dt*2.35),true,liquid,dt)||changed
    }
    const limit=ground-(changed&&!liquid?.16:.025)
    if(point.y<limit)boom.rotation.z+=Math.min(1.42*dt,(limit-point.y)/Math.max(1.5,reach-.9))
    active=Boolean(speed||spin||motion.dig||motion.dump||read().some((v,i)=>Math.abs(a[i]-v)>.00001))
    return changed
  }
  function update(dt){
    let dirty=false
    const before=read(),startTravel=travel,startTurn=turn
    motion.dig=motion.dump=motion.wet=0
    motion.water=false;stream.visible=false;clock+=dt
    if(task){dirty=advanceTask(dt);active=true}
    else dirty=drive(dt)
    align(dt);debris(dt)
    m.update(load/capacity,travel,turn,water/capacity,soilMoisture,dt)
    const hz=dt>0?1/dt:0
    const spin=Math.abs(turn-startTurn)*hz
    // Outer tread speed includes differential steering around the pivot.
    motion.drive=Math.min(1,(Math.abs(travel-startTravel)*hz+1.245*spin)/1.52)
    motion.turn=Math.min(1,spin/.62)
    motion.swing=Math.min(1,Math.abs(wrap(house.rotation.y-before[0]))*hz/.94)
    motion.hydraulic=Math.min(1,hz*Math.hypot(
      (boom.rotation.z-before[1])/.38,
      (stick.rotation.z-before[2])/.61,
      (bucket.rotation.z-before[3])/.99
    )/1.35)
    motion.dig=Math.min(1,motion.dig*hz/3)
    motion.dump=Math.min(1,motion.dump*hz/3)
    locateTip()
    return dirty
  }
  function restore(s){
    p.set(s.x,sim.ground(s.x,s.z),s.z);yaw=s.yaw;load=s.load;moved=s.moved
    water=s.water>0?load:0
    soilMoisture=s.soilMoisture??0;turbidity=s.turbidity??0
    pose(s.pose);align(1);m.update(load/capacity,0,yaw,water/capacity,soilMoisture,0)
    motion.water=false;stream.visible=false
    motion.drive=motion.turn=motion.swing=motion.hydraulic=motion.dig=motion.dump=motion.wet=0
    locateTip()
  }
  function state(){return {x:p.x,z:p.z,yaw,load,water,soilMoisture,turbidity,moved,pose:read()}}
  return {root,house,tip,motion,command,workWood,check,update,state,restore,get active(){return active},get speed(){return speed},get task(){return task},get load(){return load},get water(){return water},get moved(){return moved},get yaw(){return yaw}}
}
