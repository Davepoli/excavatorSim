import {combine,describe,fractions} from './geology.js'
import * as T from 'three'
import {N,S} from './hydro.js'
import {makeMachine} from './machine.js'
import {makeDust} from './dust.js'
import {makeGrader} from './blade.js'

const V=T.Vector3, clamp=T.MathUtils.clamp
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const ease=x=>x*x*(3-2*x)
const fullCapacity=2
export {fullCapacity as capacity}
export function operator(scene,sim,world,message,keys){
  const compact=!!world.compact
  const m=makeMachine(compact),{root,house,boom,stick,bucket,tip,scale,cabEye,trackOffset}=m
  const grader=m.blade?makeGrader(sim,m.blade,root):null
  const capacity=compact?.35:fullCapacity
  const width=scale*bucket.scale.z,volumeScale=capacity/fullCapacity
  const forwardRate=compact?1.39:1.52,turnRate=compact?.86:.62,swingRate=compact?1.17:.94
  const armRate=compact?1.22:1,bodyRadius=compact?.99:1.33
  scene.add(root)
  let yaw=0,travel=0,stamp=0,turn=0,speed=0,load=0,task=null,moved=0,active=false
  const p=root.position
  const workLimit=(N-1)*S/2-2,travelX=workLimit-14,travelZ=workLimit-5
  p.set(-6.8,sim.ground(-6.8,0),0)
  function rest(){
    boom.rotation.z=.633;stick.rotation.z=-1.876;bucket.rotation.z=-.83
    house.rotation.y=-.09
  }
  rest()
  let water=0,turbidity=0,silt=0,soilMoisture=0
  let cargo=fractions(),material=describe(cargo),manualRadius=0
  function setCargo(mix){
    cargo=mix
    material=describe(mix)
  }
  // The rim tapers over the outer third of the footprint by area.
  const spreadRadius=()=>Math.max(.63,Math.sqrt(load/(.155*Math.PI*5/6)))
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
  const dust=sim.logged?makeDust(scene,sim,world.light):null
  const soil=instances(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.82}),230,'Soil clods')
  soil.castShadow=true
  const spray=instances(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({
    roughness:.13,transparent:true,opacity:.76,depthWrite:false
  }),260,'Water spray')
  spray.renderOrder=5
  const R=()=>Math.random()-.5
  let clods=0,grains=0,drops=0,clock=0,crumbs=0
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
    const sheet=width*Math.sqrt(clamp(rate/(3*volumeScale),.01,1)),a=side.x,b=side.z
    for(let i=0;i<rows;i++){
      const t=i/(rows-1),f=t*(.39+.61*t),wave=t*15-clock*19
      const w=sheet*(.58-.27*t),r=sheet*(.19-.068*t)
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
    parts.push({x:x+R()*.63*width,y:y+.025,z:z+R()*.63*width,vx,vz,vy:(.68+Math.random()*1.9)*strength*scale,
      s:(.014+Math.random()*.032)*scale,liquid:true,tint:turbidity,age:0})
  }
  function pushSoil(volume){
    const dx=Math.cos(yaw),dz=-Math.sin(yaw)
    crumbs+=volume*66
    for(;crumbs>=1;crumbs--){
      const u=R()*m.blade.width
      const x=motion.bladeX+dx*.32-dz*u,z=motion.bladeZ+dz*.32+dx*u
      const ground=sim.ground(x,z),depth=sim.depth(x,z)
      if(depth>.025){
        world.disturb(x,z)
        splash(x,ground+depth,z,.7)
      }else{
        const tint=wetness(x,z,depth)
        if(dust&&tint<.35&&Math.random()<.14)dust.disturb(x,z)
        parts.push({x,y:ground+.075,z,vx:dx*speed+R()*.7,vy:.6+Math.random(),vz:dz*speed+R()*.7,
          s:.022+Math.random()*.046,liquid:false,tint,age:0})
      }
    }
  }
  // Residual spray is visual only. All water transfer happens in transfer().
  let film=0,beads=0,filmTint=0
  function drip(dt){
    if(film<=0)return
    film=Math.max(0,film-dt)
    if(stream.visible)return
    const p=tip.getWorldPosition(toothPosition)
    if(p.y<=sim.ground(p.x,p.z)+sim.depth(p.x,p.z)+.06)return
    beads+=dt*film*5
    side.set(0,0,1).transformDirection(tip.matrixWorld)
    while(beads>=1){
      beads--
      const u=R()*width
      parts.push({x:p.x+u*side.x,y:p.y,z:p.z+u*side.z,vx:0,vy:-.3,vz:0,
        s:(.018+.009*film)*scale,liquid:true,tint:filmTint,age:0})
    }
  }
  function emit(x,z,q,fall,liquid,dt){
    const point=tip.getWorldPosition(toothPosition),depth=sim.depth(x,z)
    const ground=sim.ground(x,z),surface=ground+depth
    side.set(0,0,1).transformDirection(tip.matrixWorld)
    if(liquid || depth>.05){
      film=2.2
      filmTint=liquid?turbidity:.65
      world.disturb(x,z)
      drops+=q*(liquid?105:45)/(scale*scale)
      const impact=fall?clamp(.65+.4*Math.sqrt(Math.max(0,point.y-surface)),.65,1.55):.67
      for(;drops>=1;drops--)splash(x,surface,z,impact)
    }
    if(liquid && fall)pour(point,x,surface,z,q/Math.max(.0001,dt))
    grains+=q*(liquid?(fall?85:0):fall?107:53)/(scale*scale)
    const speed=fall?1.18:0
    const air=Math.max(.12,(Math.sqrt(speed*speed+19.62*Math.max(0,point.y-ground))-speed)/9.81)
    for(;grains>=1;grains--){
      const u=R()*1.16*width
      const px=fall?point.x+u*side.x:x+R()*.82*width
      const pz=fall?point.z+u*side.z:z+R()*.82*width
      parts.push({x:px,y:fall?point.y+R()*.12:ground+.14,z:pz,
        vx:R()*1.8+(fall?(x-point.x)/air:0),vz:R()*1.8+(fall?(z-point.z)/air:0),
        vy:fall?-speed+R():Math.random()*1.92,
        s:scale*(liquid?.014+Math.random()*.034:(.048+Math.random()**2*(fall?.145:.065))*(1+.21*soilMoisture)*(1+.58*clods)),
        liquid,color:material.color,tint:liquid?turbidity:soilMoisture,age:0})
    }
  }
  // Paint and roof spray use the visible shower only. A roof hit never
  // goes through the bucket transfer or advances its random stream.
  const roofHit=new V()
  let roofRain=0
  function shower(dt){
    m.setRainFilm(sim.climate?.film||0)
    if(!sim.rain)return
    roofRain+=dt*sim.rain*(8+21*sim.climate.storm)
    while(roofRain>=1){
      roofRain--
      const phase=clock*71+roofRain*13
      m.roof.localToWorld(roofHit.set(.99+.61*Math.sin(phase),3.46,.89+.46*Math.cos(phase*1.3)))
      parts.push({x:roofHit.x,y:roofHit.y,z:roofHit.z,vx:.47*Math.cos(phase),vy:.68+.39*Math.sin(phase*2),
        vz:.39*Math.sin(phase),s:.02*scale,liquid:true,tint:0,age:0,roof:roofHit.y})
    }
  }
  function debris(dt){
    soil.count=spray.count=0
    for(let j=parts.length-1;j>=0;j--){
      const a=parts[j],mesh=a.liquid?spray:soil
      a.age+=dt;a.x+=a.vx*dt;a.z+=a.vz*dt;a.vy-=9.81*dt;a.y+=a.vy*dt
      if(a.roof!==undefined&&a.y<a.roof){parts.splice(j,1);continue}
      const bed=sim.ground(a.x,a.z),depth=sim.depth(a.x,a.z)
      const floor=bed+(a.liquid?depth-.035:a.s*.38)
      if(!a.liquid && a.y<floor && a.vy<-1.2 && !a.bounced && depth<.06){
        if(dust && a.tint<.4 && a.s>.15)dust.disturb(a.x,a.z)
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
        // Cohesive wet parcels stay chunky. Loose material breaks into
        // smaller, more angular crumbs. Keep transfer amounts untouched.
        const lump=.5+.5*Math.sin(134*a.s+3*a.vx)
        const size=a.s*(.55+.36*lump+.21*a.tint)
        tmp.rotation.set(a.y+a.age*(5-3*a.tint),a.x,a.vy)
        tmp.scale.set(size*(.8+.46*lump),size*(.58+.29*a.tint),size*(1.17-.37*lump))
        tint.setHex(a.color??0x765033).lerp(clay,a.tint*.68).multiplyScalar(.64+.37*lump+.68*a.s)
      }
      tmp.updateMatrix();mesh.setColorAt(mesh.count,tint);mesh.setMatrixAt(mesh.count++,tmp.matrix)
    }
    // Spend unused slots in the same instanced draw on a trailing
    // scatter of fines. Debris never enters the terrain or sediment grid.
    for(const a of parts){
      if(soil.count>=soil.instanceMatrix.count)break
      if(a.liquid||a.bounced||a.age<.045||a.s<.04*scale)continue
      const spread=Math.sin(a.vx*27+a.vz*13)
      if(Math.abs(spread)<.34+.48*a.tint)continue
      const t=Math.min(a.age,.35),s=a.s*(.11+.12*Math.abs(spread))
      tmp.position.set(a.x+t*spread,a.y+.36*t,a.z-.58*t*spread)
      tmp.rotation.set(t*9,a.x,a.z);tmp.scale.set(s,.7*s,s*1.14)
      tmp.updateMatrix()
      tint.setHex(a.color??0x765033).lerp(clay,a.tint*.65)
      soil.setColorAt(soil.count,tint);soil.setMatrixAt(soil.count++,tmp.matrix)
    }
    for(const mesh of [soil,spray])if(mesh.count){
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    }
  }
  function read(){return [house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]}
  function pose(a){[house.rotation.y,boom.rotation.z,stick.rotation.z,bucket.rotation.z]=a}
  // Physical rates for the mixer. Keep this object stable across frames and
  // measure against machine time, even when the game runs in slow motion.
  const motion={drive:0,advance:0,woodLoad:0,turn:0,swing:0,hydraulic:0,dig:0,dump:0,x:0,y:0,z:0,wet:0,water:false}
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
  // Sample the ends of the cutting edge from the live linkage. This includes
  // chassis pitch and roll, and all joint limits applied by the IK solver.
  const edge=()=>({left:new V(),right:new V()})
  const from=edge(),to=edge()
  function teeth(out){
    tip.updateWorldMatrix(true,false)
    out.left.set(0,0,-.69).applyMatrix4(tip.matrixWorld)
    out.right.set(0,0,.69).applyMatrix4(tip.matrixWorld)
  }
  function cut(liquid,dt){
    teeth(to)
    if(dt<=0 || (from.left.distanceToSquared(to.left)+from.right.distanceToSquared(to.right))<1e-10)return false
    const {x,z}=toothPosition.lerpVectors(to.left,to.right,.5)
    return transfer(x,z,0,capacity-load,false,liquid,dt)
  }
  function transfer(x,z,radius,amount,drop,liquid,dt,spread=false){
    // Capture the substrate before altering it. Contents are homogeneous:
    // toggling modes with a loaded bucket never converts soil into water.
    if(!(amount>0))return false
    const wet=liquid?1:wetness(x,z,sim.depth(x,z))
    if(drop&&!liquid)sim.projects?.observeFill(x,z)
    const q=drop
      ? liquid?sim.pourWater(x,z,amount,turbidity,silt):sim.drop(x,z,radius,amount,cargo,spread)
      : liquid?sim.cutWater(from,to,amount):sim.cutSoil(from,to,amount,compact)
    // Float32 elevation writes lose precision high on the slopes, sometimes
    // leaving a final few mL too small to register in any destination cell.
    const emptying=drop&&amount>=load
    if(!(q>0)){
      if(emptying&&!liquid&&load<.00001)load=soilMoisture=0
      return false
    }
    if(drop){
      motion.dump+=q
      if(!liquid){moved+=q;if(!spread)sim.projects?.place(x,z,radius,q)}
      load=Math.max(0,load-q)
      if(emptying&&load<.00001)load=0
    }else{
      motion.dig+=q
      if(liquid){
        // Silt is m³ of suspended soil per m³ of water, independent of the
        // visual tracer. A partial pour keeps the mixture in the bucket.
        turbidity=(turbidity*load+(sim.lastScoopTurbidity||0)*q)/(load+q)
        silt=(silt*load+(sim.lastScoopSilt||0)*q)/(load+q)
      }else{
        setCargo(combine(cargo,load,fractions(sim.lastSoil),q))
        clods=(clods*load+(sim.lastFrost||0))/(load+q)
        soilMoisture=(soilMoisture*load+wet*q)/(load+q)
      }
      load=Math.min(capacity,load+q)
    }
    water=liquid?load:0
    motion.water=liquid;motion.wet=Math.max(motion.wet,wet)
    emit(x,z,q,drop,liquid,dt)
    if(!load)soilMoisture=turbidity=silt=0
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
    if(d<(drop?2.75:3.3)*scale)return 'Too close to the tracks'
    if(d>(drop?10.03:9.55)*scale)return 'Out of reach · drive closer'
    if(Math.max(Math.abs(x),Math.abs(z))>workLimit)return 'Outside the clearing'
    if(!drop){
      const liquid=load?water>0:waterMode
      const depth=liquid?sim.depth(x,z):0
      if(liquid && depth<=.004)return 'Choose a spot with standing water'
      if(sim.ground(x,z)+depth<p.y-4.1*scale)return 'Dig limit reached'
    }
    return ''
  }
  function planCut(x,h,z,d,liquid){
    // Click at the middle of the intended bite. Shift it inward near the
    // limits of the arm, or outward to keep the teeth clear of the tracks.
    const heading=solve(x,h,z,-1.6)[0]
    const dir=new V(1,0,0).applyAxisAngle(up,heading).applyQuaternion(root.quaternion)
    dir.y=0;dir.normalize()
    const span=(liquid?3.68:2.86)*scale
    const reach=Math.min(d+span*.5,10.12*scale)
    const length=Math.min(span,reach-3.1*scale)
    const open=clamp(-1.23+.055*(reach/scale-6),-1.4,-1)
    // Sample the uncut face once. Reading back the freshly cut bottom as
    // a new target each frame would make the stroke burrow down forever.
    const n=20,profile=[]
    for(let i=0;i<=n;i++){
      const offset=reach-d-length*i/n
      const px=x+dir.x*offset,pz=z+dir.z*offset,ground=sim.ground(px,pz)
      const depth=liquid?sim.depth(px,pz):0
      const bite=compact?(liquid?.37:.36):(liquid?.89:.7)
      profile.push({x:px,z:pz,top:ground+depth,bottom:liquid?Math.max(ground+.006,ground+depth-bite):ground-bite})
    }
    const first=profile[0],last=profile[n]
    function path(t){
      const i=Math.min(n-1,Math.floor(t*n)),a=profile[i],b=profile[i+1],f=t*n-i
      const top=T.MathUtils.lerp(a.top,b.top,f),bottom=T.MathUtils.lerp(a.bottom,b.bottom,f)
      // Enter teeth-first, pull the stick through the working face, then
      // roll back as the heel passes into the trench cut by the teeth.
      const bite=ease(Math.min(1,t/(liquid?.115:.19)))
      const exit=ease(clamp((t-.8)/.2,0,1))
      const y=T.MathUtils.lerp(top+.065*scale,bottom,bite)+(liquid?.12:.35)*scale*exit
      const pitch=T.MathUtils.lerp(open,liquid?-2.41:-2.3,t*(.68+.32*t))
      return solve(T.MathUtils.lerp(a.x,b.x,f),y,T.MathUtils.lerp(a.z,b.z,f),pitch)
    }
    const reachPose=solve(first.x,Math.max(first.top+1.35*scale,p.y+1.04*scale),first.z,open+.08)
    const clear=solve(last.x,Math.max(last.top+1.12*scale,p.y+.83*scale),last.z,liquid?-2.78:-2.42)
    return {path,reachPose,clear}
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
    const plan=drop?null:planCut(x,h,z,d,liquid)
    const open=drop?solve(x,h+1.52*scale,z,-1.98):plan.reachPose
    const hoist=solve(x,Math.max(h+1.79*scale,p.y+1.55*scale),z,drop?-1.22:-2.42)
    const lift=[a[0],Math.max(.61,a[1]),Math.min(a[2],-1.08),a[3]]
    // Retract while curling to keep the mouth upright during water transport.
    const carry=angle=>[angle,.49,-1.87,-1.62]
    const loaded=liquid && drop
    const duration=.46+Math.abs(wrap(a[0]-open[0]))*.86+Math.abs(a[1]-open[1])*.32
    task={x,z,h,drop,water:liquid,mt:0,j:0}
    if(drop){
      task.volume=load
      task.spread=!liquid&&world.spread?spreadRadius():0
      task.poses=[a,loaded?carry(a[0]):lift,loaded?carry(open[0]):open,
        solve(x,h+1.22*scale,z,-.8),solve(x,h+1.4*scale,z,-.58),hoist]
      task.dur=[.29,duration,loaded?.85:.42,liquid?.96:.71,.55]
    }else{
      task.path=plan.path
      task.poses=[a,lift,open,plan.path(0),plan.path(1),plan.clear,liquid?carry(hoist[0]):hoist]
      task.dur=[.29,Math.max(duration,Math.abs(open[3]-a[3])*.77),.6,liquid?2.16:1.92,.59,liquid?.91:.65]
    }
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
    const height=Math.max(y+1.5*scale,p.y+1.94*scale)
    const approach=solve(x-dir.x*.37*scale,height,z-dir.z*.37*scale,-1.62)
    const work=solve(x,y,z,-1.56)
    const follow=push?solve(x+dir.x*.84*scale,y+.21*scale,z+dir.z*.84*scale,-1.32):work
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
    a.mt+=dt*armRate
    const j=a.j,old=a.poses[j],next=a.poses[j+1]
    const fraction=Math.min(1,a.mt/a.dur[j]),r=ease(fraction)
    const drawing=a.path&&j===3
    if(drawing){
      teeth(from)
      pose(a.path(.35*fraction+.65*r))
      changed=cut(a.water,dt)
    }else pose(old.map((v,k)=>v+(k===0?wrap(next[k]-v):next[k]-v)*r))
    if(a.wood&&j===3&&!a.done){
      a.done=true
      a.onContact(tip.getWorldPosition(new V()))
    }
    if(a.drop&&j===3){
      const amount=(r-(a.done||0))*a.volume
      a.done=r
      const requested=fraction===1?load:Math.min(load,amount)
      changed=transfer(a.x,a.z,a.spread||1.32*scale,requested,true,a.water,dt,!!a.spread)
    }
    if(fraction===1 || (drawing && load>=capacity-1e-7)){
      if(drawing)a.poses[j+1]=read()
      a.mt=0;a.j++
      if(a.j===a.dur.length){
        if(!a.wood&&!a.drop&&!load)message(a.water?'No water left at that spot':'Bedrock reached')
        task=null
      }
    }
    return changed
  }
  function align(dt){
    const C=Math.cos(yaw),S=Math.sin(yaw)
    const h=(dx,dz)=>{
      const x=p.x+dx*C+dz*S,z=p.z-dx*S+dz*C
      const ground=sim.ground(x,z)
      // Only a tread can transfer weight. The belly clears a narrow
      // ridge, but must not ride on ice left between the tracks.
      return sim.iceActive&&dz?ground+sim.iceSheet.support(x,z)*sim.depth(x,z):ground
    }
    const axle=1.7*scale,track=compact?trackOffset:1.12
    const front=(h(axle,-track)+h(axle,track))*.5,back=(h(-axle,-track)+h(-axle,track))*.5
    const pitch=clamp(Math.atan2(front-back,2*axle),-.49,.49)
    const roll=clamp(Math.atan2(h(0,-track)-h(0,track),2*track),-.38,.38)
    const f=Math.min(1,dt*9)
    root.rotation.order='YXZ';root.rotation.y=yaw
    root.rotation.z+=(pitch-root.rotation.z)*f;root.rotation.x+=(roll-root.rotation.x)*f
    p.y+=(Math.max((front+back)*.5,h(0,0)-.025*scale)-.038*scale*sim.moisture(p.x,p.z)-p.y)*f
  }
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  function drive(dt){
    let changed=false
    const wet=sim.moisture(p.x,p.z)
    const sx=Math.sin(yaw)*trackOffset,sz=Math.cos(yaw)*trackOffset
    const glaze=sim.iceActive ? .5*(sim.iceSheet.support(p.x+sx,p.z+sz)+sim.iceSheet.support(p.x-sx,p.z-sz)):0
    const traction=(1-.5*wet)*(1-.32*glaze)*(1-.31*(sim.thawMud?.(p.x,p.z)||0))
    const driveAxis=axis('KeyW','KeyS')
    const v=driveAxis*forwardRate*traction*(driveAxis>0&&grader?grader.speedFactor*(1-.64*motion.woodLoad):1)
    const spin=axis('KeyA','KeyD')*turnRate*dt*traction
    yaw+=spin;turn+=spin
    speed+=(v-speed)*Math.min(1,dt*(v?2.95:6)*(1-.72*glaze))
    if(Math.abs(speed)<.01&&!v)speed=0
    const dx=Math.cos(yaw),dz=-Math.sin(yaw),dir=Math.sign(speed)
    const nx=p.x+dx*speed*dt,nz=p.z+dz*speed*dt
    const lead=dir*scale
    if((v&&world.blocked?.(nx+dx*lead*1.72,nz+dz*lead*1.72,bodyRadius))||Math.abs(nx)>travelX||Math.abs(nz)>travelZ||sim.depth(nx+dx*lead*1.65,nz+dz*lead*1.65)>1.12*scale||
       Math.abs(sim.ground(nx+dx*lead*1.7,nz+dz*lead*1.7)-p.y)>1.18*scale){
      if(v)message('Path blocked · reverse or turn')
      speed=0
    }else{
      p.x=nx;p.z=nz;travel+=speed*dt
      stamp+=Math.abs(speed*dt)+Math.abs(spin*1.2*scale)
      if(stamp>.21*scale){
        for(const s of [-1,1])world.imprint(p.x+dx*s*1.78*scale,p.z+dz*s*1.78*scale,yaw,scale)
        const offset=lead*1.69
        const spacing=compact?trackOffset:1.22
        if(dust)for(const tread of [-spacing,spacing]){
          const rear=speed?-offset:Math.sign(spin*tread)*1.69*scale
          dust.disturb(p.x+dx*rear+dz*tread,p.z+dz*rear-dx*tread)
        }
        sim.rut(p.x+dx*offset,p.z+dz*offset,yaw,scale)
        changed=true
        stamp=0
      }
    }
    const a=read()
    const cutting=keys.has('KeyF')||keys.has('KeyG')||keys.has('KeyH')
    if(cutting)teeth(from)
    house.rotation.y+=axis('KeyQ','KeyE')*dt*swingRate
    boom.rotation.z=clamp(a[1]+axis('KeyR','KeyF')*dt*.38*armRate,-.37,1.29)
    stick.rotation.z=clamp(a[2]+axis('KeyT','KeyG')*dt*.61*armRate,-2.81,-.12)
    bucket.rotation.z=clamp(a[3]+axis('KeyY','KeyH')*dt*.99*armRate,-2,1.08)
    const point=tip.getWorldPosition(new V())
    const ground=sim.ground(point.x,point.z)
    const attack=boom.rotation.z+stick.rotation.z+bucket.rotation.z
    const reach=Math.hypot(point.x-p.x,point.z-p.z)
    // The teeth push through the heightfield only while hydraulics are engaged.
    // A closed or fully loaded bucket stops cutting.
    const liquid=load?water>0:!!world.waterMode
    const engage=!world.woodMode&&cutting&&reach>2.65*scale&&attack<-.5&&attack>-3.24&&load<capacity
    const limit=ground-(engage&&!liquid?.26:.025)*scale
    if(point.y<limit)boom.rotation.z+=Math.min(1.42*dt*armRate,(limit-point.y)/Math.max(1.5*scale,reach-.9*scale))
    if(!keys.has('KeyY')||!world.spread||!load)manualRadius=0
    if(engage){
      changed=cut(liquid,dt)||changed
    }else if(keys.has('KeyY')&&attack>-.97&&load>0&&reach>2.7*scale){
      const spread=world.spread&&!liquid
      if(spread&&!manualRadius)manualRadius=spreadRadius()
      changed=transfer(point.x,point.z,spread?manualRadius:1.26*scale,Math.min(load,dt*2.35*volumeScale*armRate),true,liquid,dt,spread)||changed
    }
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
    if(sim.iceActive){
      sim.iceSheet.press(p.x,p.z,yaw,scale,trackOffset,load/capacity,travel-startTravel,turn-startTurn,dt)
      // Hit the surface with the bucket teeth even when they have yet
      // to reach the soil on the bottom of a deep pool.
      const point=tip.getWorldPosition(toothPosition)
      if(point.y<=sim.ground(point.x,point.z)+sim.depth(point.x,point.z))sim.iceSheet.punch(point.x,point.z)
    }
    align(dt)
    m.update(load/capacity,travel,turn,water/capacity,soilMoisture,dt,material.color)
    const hz=dt>0?1/dt:0
    const spin=Math.abs(turn-startTurn)*hz
    motion.advance=travel-startTravel
    // Outer tread speed includes differential steering around the pivot.
    motion.drive=Math.min(1,(Math.abs(travel-startTravel)*hz+trackOffset*spin)/forwardRate)
    motion.turn=Math.min(1,spin/turnRate)
    motion.swing=Math.min(1,Math.abs(wrap(house.rotation.y-before[0]))*hz/swingRate)
    motion.hydraulic=Math.min(1,hz*Math.hypot(
      (boom.rotation.z-before[1])/.38,
      (stick.rotation.z-before[2])/.61,
      (bucket.rotation.z-before[3])/.99
    )/(1.35*armRate))
    motion.dig=Math.min(1,motion.dig*hz/(3*volumeScale))
    motion.dump=Math.min(1,motion.dump*hz/(3*volumeScale))
    if(grader){
      const volume=grader.step(dt,travel-startTravel,motion)
      if(volume){
        pushSoil(volume)
        dirty=true
      }
      if(motion.hydraulic>0)active=true
    }
    shower(dt);drip(dt);debris(dt);dust?.update(dt)
    locateTip()
    return dirty
  }
  function restore(s){
    task=null;manualRadius=0;active=false;travel=stamp=speed=grains=drops=crumbs=0;turn=s.yaw
    grader?.restore(s.blade)
    motion.blade=motion.bladeWet=motion.woodLoad=motion.advance=0
    roofRain=film=beads=0
    parts.length=0;soil.count=spray.count=0
    p.set(s.x,sim.ground(s.x,s.z),s.z);yaw=s.yaw;load=s.load;moved=s.moved
    water=s.water>0?load:0
    setCargo(fractions(s.cargo))
    clods=s.clods||0;soilMoisture=s.soilMoisture??0;turbidity=s.turbidity??0
    silt=water?s.silt??0:0
    pose(s.pose);align(1);m.update(load/capacity,0,yaw,water/capacity,soilMoisture,0,material.color)
    motion.water=false;stream.visible=false
    motion.drive=motion.turn=motion.swing=motion.hydraulic=motion.dig=motion.dump=motion.wet=0
    locateTip()
  }
  function state(){return {x:p.x,z:p.z,yaw,load,water,cargo:load&&!water?[...cargo]:undefined,clods,soilMoisture,turbidity,silt,moved,pose:read(),blade:grader?.state()}}
  return {root,house,tip,setThumb:m.setThumb,motion,command,workWood,check,update,state,restore,scale,compact,capacity,cabEye,blade:m.blade,
    setBlade:value=>grader?.set(value),get bladeMode(){return grader?.mode??0},
    get material(){return material},get spreadRadius(){return task?.spread||manualRadius||spreadRadius()},
    get active(){return active},get speed(){return speed},get task(){return task},get load(){return load},get water(){return water},get silt(){return silt},get moved(){return moved},get yaw(){return yaw}}
}
