import {surfaceLayer} from './waterline.js'
import * as T from 'three'
import { channel, N, S } from './hydro.js'
import { Batch, foliageMaterial, roots } from './forest.js'
import {lodgeLoads,helperAge,adultAge,populationLimit} from './territories.js'
import { makeColony } from './beavers.js'
import { treeThreshold } from './restoration.js'

const { PI, sin, cos, abs, min, max } = Math
const TAU=PI*2, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), C=hex=>new T.Color(hex)
const saplingHeight=2.95, saplingRadius=.102
const regrowthArea=90, sproutingArea=60
// Both banks share this allowance. Older, denser stands keep their trees
// and pending seeds. Only the next recruitment waits for a vacant site.
const treeLimit=7
const shoreOffsets=[[1,0],[-1,0],[0,1],[0,-1],[.74,.74],[.74,-.74],[-.74,.74],[-.74,-.74]]
const saturate=t=>max(0,min(1,t))
function ease(t) { t=saturate(t); return t*t*(3-2*t) }
function polar(a,r,h) { return V(r*cos(a),h,r*sin(a)) }
const animalMat = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})

// Two blend shapes per animal control bites and strides, or wing motion.
function creature(kind) {
  const pos=[], colors=[], idx=[], up=[], down=[]
  function point(p, c, u=p, d=p) {
    colors.push(c.r,c.g,c.b)
    pos.push(p.x,p.y,p.z); up.push(u.x,u.y,u.z); down.push(d.x,d.y,d.z)
    return pos.length/3-1
  }
  function oval(x,y,z,l,h,w,color,a=0,bite=0,stride=0) {
    const n=l>.08?10:7, m=l>.08?7:5, base=C(color)
    for (let k=0;k<=m;k++) for (let j=0;j<=n;j++) {
      const t=k*PI/m, b=j*TAU/n
      const u=l*sin(t)*cos(b), v=h*cos(t)
      const p=V(x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+w*sin(t)*sin(b))
      const q=point(p,base.clone().multiplyScalar(.88+.17*cos(t)),
        bite?V(p.x+.029,p.y+bite,p.z):p,stride?V(p.x+.1*stride,p.y+.037*stride,p.z):p)
      if (j&&k) idx.push(q-n-2,q-n-1,q, q-n-2,q,q-1)
    }
  }
  if (kind==='beaver') {
    oval(-.535,-.05,0,.305,.042,.144,0x382c29,.12)
    oval(-.103,-.012,0,.445,.220,.252,0x59351f,.07)
    oval(.244,.047,0,.21,.176,.192,0x744426,0,-.013)
    oval(.378,.052,0,.134,.075,.129,0x9b6946,0,-.017)
    oval(.416,-.067,0,.082,.038,.086,0x58321c,0,.032)
    oval(.479,.086,0,.045,.029,.075,0x211c16,0,-.017)
    for(const s of [-1,1]) {
      oval(.221,.196,s*.105,.042,.046,.032,0x462e19,0,-.013)
      oval(.348,.135,s*.119,.025,.024,.021,0x100d09,0,-.013)
      oval(.357,.145,s*.134,.006,.006,.006,0xfdf4ce,0,-.013)
      oval(.505,.012,s*.025,.026,.057,.022,0xf6a338,.23,-.017)
      oval(.493,-.061,s*.025,.029,.021,.022,0xffcb70,.54,.032)
      oval(.183,-.11,s*.159,.138,.047,.05,0x453123,.25,0,s)
      oval(-.321,-.145,s*.171,.156,.064,.071,0x432d24,.23,0,-s)
    }
  } else for (const side of [-1,1]) {
    const wing=(x,r,color)=>{
      const stroke=(a,bend)=>V(x*.079,.079*(sin(a)*r-bend*r*r),side*(.005+.079*cos(a)*r))
      return point(stroke(.2,.05),C(color),stroke(.96,.066),stroke(-.58,.27))
    }
    const bands=[0xf5c245,0xfcdb58,0xb55719,0x5c331c]
    const profile=[[0,.17,-.24],[.42,.51,-.47],[.72,.62,-.51],[.92,.49,-.13],[1,.02,-.06]]
    for (let j=0;j<4;j++) {
      const [r,a,b]=profile[j], [r2,c,d]=profile[j+1], col=bands[j]
      const k=wing(a,r,col); wing(b,r,col); wing(c,r2,col); wing(d,r2,col)
      idx.push(k,k+1,k+3,k,k+3,k+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(idx); geo.computeVertexNormals()
  geo.morphAttributes.position=[up,down].map(a=>new T.Float32BufferAttribute(a,3))
  return geo
}

function flapping(mesh,phase,spread) {
  mesh.morphTargetInfluences[0]=spread*(.5+.5*sin(phase))
  mesh.morphTargetInfluences[1]=spread-mesh.morphTargetInfluences[0]
}

function sprouts(kind,rand) {
  const b=new Batch()
  if(kind<2) {
    for(let i=0;i<3;i++) {
      const angle=i*PI/3
      b.card(kind?11:i%2?12:9,V(),polar(angle,.5,0),polar(angle+PI/2,.12,1),polar(angle,.28,1),C(0xe4f6b3),.07)
    }
    return b.build()
  }
  const willow=kind===2
  const crown=willow?0xb4dc95:0xe9f092
  const apex=V(0,saplingHeight,0)
  b.wood(V(0,-.12,0),apex,saplingRadius,.018,C(0xdeebd4),8,true)
  let seed=kind
  roots(b,V(),saplingRadius,(lo,hi)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return lo+(hi-lo)*seed/4294967296
  })
  const limbs=[b.indices.length]
  for(let i=0;i<12;i++) {
    const a=2.40*i, f=i/12, r=(1-.57*f)*rand(.8,1.34)
    const p=apex.clone().multiplyScalar(.23+.66*f)
    const q=p.clone().add(polar(a,r,rand(.43,.75)))
    b.wood(p,q,.034,.01,C(0xb7b9af),5)
    for(let j=0;j<3;j++){
      const angle=a+.92*j
      const origin=q.clone().lerp(p,.21*j)
      const direction=polar(angle,.62,willow?-.95:.84)
      const tint=C(crown).multiplyScalar(rand(.76,1.35))
      b.card(2+(j%2),origin,polar(angle+PI/2,.52,0),direction,polar(angle,.61,.8),tint,willow?.157:.104)
      if(!j)b.card(3,origin,polar(angle+PI/2,.63,0),polar(angle,.28,.91),polar(angle,.35,.92),tint,willow?.13:.084)
    }
    limbs.push(b.indices.length)
  }
  const geo=b.build()
  geo.userData.limbs=limbs
  return geo
}

function brushwood(rand) {
  const b=new Batch()
  for(let i=0;i<6;i++) {
    const a=rand(-1,1), r=rand(.41,.85), w=rand(.021,.055)
    const p=V(rand(-.12,.12),rand(-.06,.1),rand(-.2,.2))
    const q=p.clone().add(polar(a,r,rand(-.15,.19)))
    const v=p.clone().add(polar(a+PI,r,rand(-.12,.17)))
    const color=C(i%2?0xf9eed2:0xb8aa98)
    b.wood(p,q,w,.63*w,color,6,true)
    b.wood(p,v,w,.81*w,color,6,true)
    b.wood(p.clone().lerp(q,.5),q.clone().add(polar(a+1.6,.19,.15)),w*.52,.012,color,5,true)
  }
  return b.build()
}

export function makeEcology(scene,hydro,timberSim,wildlifeDepth=null,light=null) {
  const logged=hydro.logged
  const projects=logged&&hydro.projects
  const treeSpacing=logged?7:5
  const coverLimit=logged?150:180,fringe=(N-1)*S*.5-1.6
  const regrowthTime=logged?105:32, grassTime=logged?78:14
  const germinationTime=logged?36:12, treeTime=logged?260:98
  const root=new T.Group()
  root.name='Stream life'; scene.add(root)
  let seed=18237
  function rand(a,b){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
  const clock={value:0}, plantMat=foliageMaterial(clock,wildlifeDepth,hydro.climate,null,light)
  const pose=new T.Object3D()
  const geometry={}
  function animal(kind,cast=true){
    const m=new T.Mesh(geometry[kind]??=creature(kind),animalMat)
    m.name=kind; m.castShadow=cast; m.rotation.order='YXZ'
    root.add(m)
    return m
  }
  function batch(geo,material,size,name,shadow=false) {
    const mesh=new T.InstancedMesh(geo,material,size)
    mesh.count=0;mesh.name=name;mesh.castShadow=shadow;mesh.receiveShadow=true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Growing clusters are spread across the valley and change their bounds.
    mesh.frustumCulled=false;root.add(mesh)
    return mesh
  }
  const ringMat=new T.MeshBasicMaterial({color:0xb1decc,opacity:.35,transparent:true,side:T.DoubleSide,depthWrite:false})
  const ringGeo=new T.RingGeometry(.938,1,24).rotateX(-PI/2)
  const ripples=batch(ringGeo,ringMat,populationLimit*3,'Swimming wakes')
  ripples.layers.set(surfaceLayer)
  ripples.renderOrder=4
  const surface=(x,z)=>hydro.ground(x,z)+hydro.depth(x,z)
  function wake(x,z,a,t) {
    for(let i=0;i<3;i++){
      const age=(i+t*1.52)%3, r=.14+.148*age
      const u=x-cos(a)*age*.31, v=z-sin(a)*age*.31
      if(hydro.depth(u,v)<.065) continue
      pose.position.set(u,surface(u,v)+.021,v)
      pose.rotation.set(0,-a,0);pose.scale.set(.74*r,1,r)
      pose.updateMatrix();ripples.setMatrixAt(ripples.count++,pose.matrix)
    }
  }
  const butterflies=Array.from({length:8},()=>animal('butterfly',false))
  const pair=[animal('beaver'),animal('beaver')]
  const brush=brushwood(rand)
  const dam=batch(brush,plantMat,1024,'Woven branch dam',true)
  const chips=batch(new T.BoxGeometry(.044,.014,.026),new T.MeshLambertMaterial({color:0xe7be82}),8*populationLimit,'Bark chips')
  const supplies=batch(brush,foliageMaterial(clock),populationLimit,'Branches in transit')
  const mud=batch(new T.DodecahedronGeometry(1,0),
    new T.MeshStandardMaterial({color:0x493424,roughness:.56}),populationLimit,'Mud for the log dam')
  const plants=[0,1,2,3].map((k)=>({
    mesh:batch(sprouts(k,rand),plantMat,k<2?220:12,['Bank flowers','Bulrushes','Willows','Alders'][k],k>=2),
    sites:[],
  }))
  plants.forEach(({mesh},k)=>light?.vegetation?.bind(mesh,k===1))
  const sticks=[]
  const colony=makeColony(hydro,timberSim,sticks)
  let stage=0, time=0, growth=0, beaverTime=0, wetTime=0, lastGrowth=-1
  let seeds=[], nextSeed=0
  const growing=()=>projects?growth>0:stage===3

  // Keep runtime objects outside the saveable site records. Fallen timber
  // keeps its original ID, but no longer occupies a live tree slot.
  const saplings=new Map()
  const living=s=>{
    const t=saplings.get(s)?.body
    return !s.woodScale||t?.state==='rooted'&&!t.snag
  }
  function treeCount(){
    let count=0
    for(let k=2;k<4;k++)for(const site of plants[k].sites)if(living(site))count++
    return count
  }
  const vertical=V(0,1,0), direction=V()
  const bankId=s=>'sapling'+Math.round(s.x*100)+'_'+Math.round(s.z*100)
  function seedlings(){
    const items=[]
    for(let k=2;k<4;k++)for(const s of plants[k].sites){
      if(s.woodScale)continue
      items.push({id:bankId(s),x:s.x,z:s.z,species:k===2?'willow':'alder',vigor:s.health,
        growth:(time-s.age)/treeTime,age:s.sprouted==null?null:hydro.woodland.elapsed-s.sprouted})
    }
    return items
  }
  function bindTree(s,k,scale,slot) {
    let binding=saplings.get(s)
    if(!binding){
      s.woodScale=scale
      const {x,z,base}=s
      // Sites have an exclusion radius; centimetres distinguish them even
      // if an earlier cohort was removed or a legacy save has no tree IDs.
      const body=timberSim.add({
        id:bankId(s),
        kind:'tree',species:k===2?'willow':'alder',
        a:[x,base,z], b:[x,base+saplingHeight*scale,z], radius:saplingRadius*scale
      })
      body.sprouted=s.sprouted
      s.foundation??=body.support.map(p=>p.y)
      body.support.forEach((p,i)=>{p.y=s.foundation[i]})
      binding={body,mesh:plants[k].mesh,scale,yaw:new T.Quaternion().setFromAxisAngle(vertical,s.a)}
      saplings.set(s,binding)
    }
    if(binding.slot!==slot){
      binding.slot=slot
      binding.version=null
    }
  }
  function syncTimber(){
    for (const binding of saplings.values()){
      const {body,mesh,scale,yaw,slot}=binding
      if(binding.version===body.version)continue
      direction.subVectors(body.b,body.a).normalize()
      pose.position.copy(body.a)
      pose.quaternion.setFromUnitVectors(vertical,direction).multiply(yaw)
      const size=scale*(body.growthScale||1),width=size*(body.woodScale||1)
      pose.scale.set(width,size,width)
      if(slot<0||body.harvest>0||body.snag){
        // A partly stripped sapling needs its own draw range. The other
        // saplings of this species can continue to share the original mesh.
        if(!binding.stripped){
          const log=new T.Mesh(mesh.geometry.clone(),mesh.material)
          log.name='Trimmed '+body.species
          light?.vegetation?.bind(log)
          log.castShadow=log.receiveShadow=true
          root.add(log)
          binding.stripped=log
        }
        const log=binding.stripped
        log.position.copy(pose.position)
        log.quaternion.copy(pose.quaternion)
        log.scale.copy(pose.scale)
        const limbs=mesh.geometry.userData.limbs
        log.geometry.setDrawRange(0,limbs[Math.round((limbs.length-1)*(body.snag?0:1-body.harvest))])
        if(slot<0){binding.version=body.version;continue}
        pose.scale.setScalar(0)
      }
      pose.updateMatrix()
      mesh.setMatrixAt(slot,pose.matrix)
      mesh.instanceMatrix.needsUpdate=true
      binding.version=body.version
    }
  }
  function dampShore(x,z,rooted=false) {
    // The trunk must stand above the waterline. A narrow, low fringe beside
    // saturated soil is damp by capillary action even on previously dry land.
    if(hydro.depth(x,z)>.001 || (logged && hydro.recoveryAt(x,z)<.18))return false
    const height=hydro.ground(x,z), wet=hydro.moisture(x,z)
    const reach=rooted?1.38:1
    for(const [dx,dz] of shoreOffsets){
      const u=x+dx*reach,v=z+dz*reach,d=hydro.depth(u,v)
      if(d<.024)continue
      const rise=height-hydro.ground(u,v)-d
      if(rise>.025 && rise<.26*reach && (wet>.23 || (rise<.18*reach && hydro.moisture(u,v)>.65)))return true
    }
    return false
  }
  function seedShore(dt){
    // Germination is invisible. Waves and rising water restart the entire
    // waiting period rather than leaving a sapling in the middle of a pool.
    seeds=seeds.filter(s=>{
      if(!dampShore(s.x,s.z)||abs(hydro.ground(s.x,s.z)-s.base)>.09)return false
      s.dry+=hydro.woodland?dt*.25*(1-(hydro.climate?.winter||0)):dt
      if(s.dry<germinationTime)return true
      const {x,z,kind}=s
      plants[kind].sites.push({x,z,base:hydro.ground(x,z),a:rand(0,TAU),sprouted:hydro.woodland?.elapsed??null,
        size:rand(.68,1.22),age:time,health:1})
      return false
    })
    if(time<nextSeed || seeds.length+treeCount()>=treeLimit)return
    nextSeed=time+(hydro.woodland?rand(245,425):logged?rand(24,40):rand(2,4.5))
    // Let seed reach the least crowded suitable shore. A single pond may
    // support the whole stand, or several pools can share it naturally.
    let best=null,spread=-1
    for(let i=0;i<(logged?228:76);i++){
      // Follow both banks as the pool widens. Also sample the floodplain
      // independently so an inlet or a disconnected pond can gain trees.
      let z=logged?rand(-fringe,fringe):rand(-30,20)
      let x=logged?rand(-fringe,fringe):rand(-15,22)
      // Reeds and flowers trace narrow shorelines that a random search
      // across the entire valley could miss for many planting intervals.
      const bank=logged&&i%3!==2&&plants[i%3].sites
      if(bank?.length){
        const s=bank[Math.floor(rand(0,bank.length))]
        x=s.x+rand(-1.28,1.28)
        z=s.z+rand(-1.28,1.28)
      }else if(i%2===0){
        const side=rand(0,1)<.5?-1:1
        x=channel(z)
        const edge=x+side*22
        while(side*(edge-x)>0&&hydro.depth(x,z)>.001)x+=side*.35
        x+=side*rand(0,.45)
      }
      if(logged&&max(abs(x),abs(z))>fringe)continue
      if((x>-10 && x<-3 && abs(z)<4)||!dampShore(x,z))continue
      let spacing=Infinity
      const crowded=q=>{
        const distance=(q.x-x)**2+(q.z-z)**2,standing=living(q)
        if(standing)spacing=min(spacing,distance)
        return distance<(standing?treeSpacing:1)**2
      }
      if(seeds.some(crowded)||plants[2].sites.some(crowded)||plants[3].sites.some(crowded))continue
      if(spacing<=spread)continue
      let blocked=false
      for(const tree of timberSim?.byId.values()||[]){
        const clearance=logged&&tree.kind==='stump'?1.1:2.4
        if(tree.state==='rooted' && (tree.a.x-x)**2+(tree.a.z-z)**2<clearance**2){blocked=true;break}
      }
      if(blocked)continue
      best={x,z,base:hydro.ground(x,z)}
      if(!logged||spacing===Infinity)break
      spread=spacing
    }
    if(best)seeds.push({...best,kind:rand(0,1)<.53?2:3,dry:0})
  }
  function regrow(paintOnly=false,canSeed=false) {
    const dt=max(0,time-max(growth,lastGrowth))
    if(!paintOnly && canSeed)seedShore(dt)
    // Ground cover grows faster than trees. Bulrushes can tolerate shallow
    // water, but wildflowers need exposed ground.
    // Disperse seed every three seconds on logged terrain, independently
    // of how frequently we update existing plants or redraw a loaded save.
    const planting=!logged||Math.floor((time-growth)/3)>Math.floor((lastGrowth-growth)/3)
    for(let trial=0;!paintOnly && planting && trial<(logged?10:86);trial++) {
      let x=logged?rand(-fringe,fringe):rand(-4.3,17)
      let z=logged?rand(-fringe,fringe):rand(-26,2)
      if(logged){
        if(plants[0].sites.length>=coverLimit&&plants[1].sites.length>=coverLimit)break
        // Sweep alternating directions to catch thin or distant inlets.
        // Keep the starting point random so the near edge is not favoured.
        if(trial%3===0){
          for(let i=0;i<63&&hydro.recoveryAt(x,z)<.1;i++){
            if(trial%2){z+=2*fringe/63;if(z>fringe)z-=2*fringe}
            else {x+=2*fringe/63;if(x>fringe)x-=2*fringe}
          }
          // Let some seed reach the inside of a recovering strip as well.
          if(trial<6){
            const offset=rand(0,3.8)
            if(trial%2)z+=offset
            else x+=offset
            if(max(abs(x),abs(z))>fringe)continue
          }
        }
      }
      if(logged && hydro.recoveryAt(x,z)<rand(.16,.42))continue
      const depth=hydro.depth(x,z), wet=hydro.moisture(x,z)
      const kind=depth>.01?1:0
      const {sites}=plants[kind]
      if(sites.length>=coverLimit || depth>.34)continue
      if(logged&&sites.some(s=>(s.x-x)**2+(s.z-z)**2<.82**2))continue
      if(!logged && depth<.01 && wet<.4 && hydro.depth(x-1,z)<.06 && hydro.depth(x+1,z)<.06 && hydro.depth(x,z-1)<.06 && hydro.depth(x,z+1)<.06) continue
      sites.push({x,z,base:hydro.ground(x,z),a:rand(0,TAU),size:rand(.58,1.29),age:time+rand(0,7),health:1})
    }
    for (let k=0;k<plants.length;k++) {
      const {mesh,sites}=plants[k]
      mesh.count=0
      for(const s of sites) {
        if(k>=2 && timberSim && s.woodScale){
          bindTree(s,k,s.woodScale,(!saplings.has(s)||living(s))?mesh.count++:-1)
          continue
        }
        const y=hydro.ground(s.x,s.z)
        const disturbed=abs(y-s.base)>.2, depth=hydro.depth(s.x,s.z)
        if(!paintOnly&&k>=2&&!s.woodScale){
          if(disturbed||depth>(hydro.woodland?.028:.001))s.health=0
          else if(!dampShore(s.x,s.z)&&!dampShore(s.x,s.z,true)){
            // A retreating shoreline halts growth, then dries out seedlings.
            s.age+=dt
            s.health=max(0,s.health-dt/(hydro.woodland?450:18))
          }else{
            s.health=min(1,s.health+dt/12)
            if(hydro.woodland){
              // Slow only the coming interval. Keep the fractional
              // growth of an existing sapling on an upgraded bank.
              const rate=hydro.woodland.pioneerStep(s,k,dt)
              s.age+=dt-rate*treeTime/2800
            }
          }
        }else if(!paintOnly&&k<2){
          if(disturbed)s.health=0
          else if(depth>(logged?(k===1?.42:.055):(k===1?.59:.31)))s.health=max(0,s.health-dt/8)
          else if(logged){
            const dry=hydro.recoveryAt(s.x,s.z)<.06 || (k===1 && depth<.006)
            s.health=dry?max(0,s.health-dt/38):min(1,s.health+dt/24)
          }
        }
        const f=ease((time-s.age)/(k<2?grassTime:treeTime))
        if(!s.health || !f) continue
        if(k>=2&&f===1&&s.health===1){
          s.woodScale=s.size
          if(timberSim){bindTree(s,k,s.woodScale,mesh.count++);continue}
        }
        pose.position.set(s.x,y-.04,s.z);pose.rotation.set(0,s.a,0)
        pose.scale.setScalar(f*s.health*s.size*(k===0?.73:k===1?1.32:1))
        pose.updateMatrix();mesh.setMatrixAt(mesh.count++,pose.matrix)
      }
      mesh.instanceMatrix.needsUpdate=true
      if(sites.some(s=>!s.health))plants[k].sites=sites.filter(s=>s.health>0)
    }
  }

  // The wildlife camera fades vegetation between the lens and its target.
  // The near half of a lodge is part of the subject, so keep its wood solid.
  const roofs=batch(brush,supplies.material,360,'Lodge poles and winter stores',true)
  const mounds=batch(new T.SphereGeometry(1,12,7),mud.material,32,'Packed lodge walls',true)
  const doors=batch(new T.SphereGeometry(1,10,6),new T.MeshStandardMaterial({color:0x1b140c}),12,'Submerged lodge entrances')
  function renderHomes(){
    roofs.count=mounds.count=doors.count=0
    function add(mesh,x,y,z,yaw,roll,width,height,length){
      if(mesh.count>=mesh.instanceMatrix.count)return
      pose.position.set(x,y,z);pose.rotation.set(0,yaw,roll,'YXZ')
      pose.scale.set(width,height,length)
      pose.updateMatrix();mesh.setMatrixAt(mesh.count++,pose.matrix)
    }
    function lodge(p,wear){
      if(!p?.loads)return
      const y=hydro.ground(p.x,p.z),u=p.ex-p.x,v=p.ez-p.z
      const n=p.loads/lodgeLoads*wear,r=.49+.57*n
      const height=.14+.72*n
      // Broad interwoven foot, converging radial rafters and a low mud core.
      if(p.loads>=3)add(mounds,p.x,y+.035,p.z,0,0,r*.82,height*.76,r*.85)
      for(let k=0;k<Math.ceil(p.loads*wear)*2;k++){
        const a=k*2.4,f=k/(lodgeLoads*2),dist=r*(.80-.56*f)
        add(roofs,p.x+cos(a)*dist,y+.07+height*(.19+.66*f),p.z+sin(a)*dist,
          -a+(k%2?1.37:-.08),k%2?.1:-.56,1.08-.33*f,.76,.91)
      }
      if(p.loads>=8)add(doors,p.x+.86*u*r,y-.015,p.z+.86*v*r,-Math.atan2(v,u),0,.19,.155,.235)
    }
    for(const f of colony.families){
      lodge(f.home,1)
      const c=f.cache
      if(!c)continue
      const bed=hydro.ground(c.x,c.z),d=hydro.depth(c.x,c.z)
      for(let j=0;j<c.loads;j++){
        add(roofs,c.x+.25*cos(j*2.4),bed+max(.04,min(d-.068,.06+j*.032)),c.z+.25*sin(j*2.4),
          j*.76,.15*sin(j),.83,.5,.5)
      }
    }
    for(const p of colony.ruins)lodge(p,1-p.age/3600)
    pose.rotation.order='XYZ'
    for(const mesh of [roofs,mounds,doors])mesh.instanceMatrix.needsUpdate=true
  }
  function colonyStatus(){
    const homes=colony.families.filter(f=>f.home?.loads>=lodgeLoads).length
    const kits=colony.workers.filter(w=>w.age<helperAge).length
    const building=colony.families.find(f=>f.home&&f.home.loads<lodgeLoads)
    return {homes,kits,count:colony.workers.length,food:colony.food,
      status:building?'Lodge '+building.home.loads+' / '+lodgeLoads:
        colony.families.some(f=>f.relocating)?'Relocating':
        colony.families.some(f=>f.shortage)?'Habitat under stress':
        homes?homes+(homes===1?' lodge':' lodges'):'Scouting'}
  }
  let followed=0
  function followBeaver(index){
    if(stage>=2&&colony.workers[index])followed=index
    return watch()
  }
  function nextBeaver(){
    return followBeaver((followed+1)%colony.workers.length)
  }
  function beaverActivity(w,details=false){
    const {x,z}=w
    const source=timberSim?.byId.get(w.tree)
    const labels={den:'Resting at the lodge',scout:'Testing a potential lodge site',migrate:'Finding a new home',
      canal:'Excavating a transport canal',build:'Weaving lodge walls',kit:'Following family',feed:'Feeding from the winter cache',idle:'Resting',rest:'Resting',browse:'Browsing the bank',roam:hydro.depth(x,z)>.11?'Swimming':'Exploring the bank',
      forage:'Seeking a tree',gnaw:'Gnawing bark',wait:source?.state==='rooted'?'Waiting for the cut':'Tree falling',
      gather:'Gathering wood',trim:'Trimming a limb',
      carry:w.lodge?'Carrying lodge timber':w.storing?'Storing winter food':w.log?'Carrying brush to a log dam':colony.dams[w.task]?.repairs?'Repairing breach':'Carrying branches',
      weave:'Weaving branches into a gap',fetchMud:'Swimming upstream for mud',scoopMud:'Gathering wet sediment',
      carryMud:'Carrying mud to the log dam',pack:'Packing mud into the leak'}
    const progress=details&&source?.state==='loose'&&['gather','trim','carry'].includes(w.phase)?
      ' · '+(Math.round(source.harvest*source.yield)-(source.lost||0))+'/'+(source.yield-(source.lost||0))+' loads':''
    return w.alarm?'Taking cover':(labels[w.leisure||w.phase]||'Exploring')+progress
  }
  const damCount=id=>colony.dams.filter(d=>d.loads>0&&!d.abandoned&&(d.owner??0)===id).length
  function inspectColony(){
    if(stage<2)return null
    const report=colony.inspect(colony.workers[followed])
    const members=[]
    colony.workers.forEach((w,index)=>{
      if((w.family??0)!==report.family)return
      const role=w.age==null||w.age>=adultAge?'Adult':w.age>=helperAge?'Helper':'Kit'
      members.push({index,role,activity:beaverActivity(w)})
    })
    return {...report,followed,members,dams:damCount(report.family)}
  }
  function nextFamily(){
    const id=((colony.workers[followed].family??0)+1)%colony.families.length
    return followBeaver(colony.workers.findIndex(w=>(w.family??0)===id))
  }
  function lodgeView(){
    if(stage<2)return null
    const f=colony.families[colony.workers[followed].family??0],p=f.home||f.candidate
    if(!p)return null
    const {x,z,ex,ez}=p
    const y=hydro.ground(x,z)+max(.19+.15*p.loads/lodgeLoads,hydro.depth(x,z))
    const activity=!f.home?'Potential lodge site':p.loads<lodgeLoads?
      'Lodge site · '+p.loads+' / '+lodgeLoads+' loads':'Lodge'
    return {x,y,z,ex,ez,ey:hydro.ground(ex,ez)+hydro.depth(ex,ez),family:f.id,
      activity:'Family '+(f.id+1)+' · '+activity,dams:damCount(f.id)}
  }
  function watch(){
    if(stage<2)return null
    const w=colony.workers[followed],{x,y,z}=pair[followed].position
    const f=colony.families[w.family??0],activity=beaverActivity(w,true)
    const status=f.relocating?'Relocating':f.shortage?'Habitat under stress':!f.home?'Scouting':
      f.home.loads<lodgeLoads?'Lodge '+f.home.loads+' / '+lodgeLoads:'Lodge established'
    const label=colony.families.length>1?'Family '+(f.id+1)+' · ':''
    const food=f.cache?.loads?' · '+f.cache.loads+' stored':''
    return {x,y,z,activity:label+activity+' · '+status+food,
      dams:damCount(f.id)}
  }

  function beaverHabitat(area){
    if(!projects)return area>=(logged?75:45)
    return area>=270&&projects.dams>=2&&projects.channels>=1
  }

  function update(dt,area,progress=0,threats=[]) {
    time+=dt;clock.value+=min(dt,.065)
    const t=clock.value
    if(!stage && (logged?area>=35&&hydro.habitatRecovery>=.12:area>=15))stage=1
    if(beaverHabitat(area))beaverTime+=dt
    else if(logged)beaverTime=max(0,beaverTime-dt)
    if(area>=regrowthArea)wetTime+=dt
    else if(logged)wetTime=max(0,wetTime-dt)
    if(stage===1 && beaverTime>=(logged?85:5))stage=2
    // On the terraced valley, the first pond can grow plants before there
    // is enough connected habitat for a colony. Keep the saved start time
    // when the second dam brings beavers in, even after a temporary breach.
    if(!growing()&&(projects||stage===2)&&wetTime>=regrowthTime)growth=time
    if(stage===2&&growth>0)stage=3
    // Check between planting passes as well. A breach cancels germination,
    // while existing saplings still respond to conditions at their roots.
    const canSeed=area>=sproutingArea&&progress>=treeThreshold
    if(dt>0 && !canSeed)seeds.length=0
    ripples.count=0
    butterflies.forEach((m,i)=>{
      const z=4*sin(i*2.96)+2.2*sin(t*.79+i)+1.2
      const x=channel(z)+(i%3?-1:1)*(3.1+.94*sin(t*1.06+i*4))
      if(logged){
        m.visible=growing() && hydro.recoveryAt(x,z)>.18+i*.06
        if(!m.visible)return
      }
      m.position.set(x,surface(x,z)+.51+.21*sin(2.42*t+i)+.09*cos(4.4*t+i),z)
      m.rotation.set(.41*sin(t*2+i),t+i*2,.1)
      flapping(m,t*51+i*11,1)
    })
    supplies.count=chips.count=mud.count=0
    const dirty=stage>=2 && colony.advance(dt,threats)
    while(pair.length<colony.workers.length)pair.push(animal('beaver'))
    if(stage>=2)renderHomes()
    pair.forEach((m,i)=>{
      m.visible=stage>=2&&i<colony.workers.length
      if(!m.visible)return
      const w=colony.workers[i],{x,z,angle:a}=w
      const tree=timberSim?.byId.get(w.tree)
      const size=w.age==null?1:.43+.57*min(1,w.age/(helperAge*1.6))
      m.scale.setScalar(size)
      const trimming=w.phase==='trim'&&tree&&!w.alarm
      const chewing=!w.alarm&&(w.phase==='gnaw'||trimming)&&tree
      const f=trimming?(w.cutAt??.5):0
      const biteY=chewing?tree.a.y+(tree.b.y-tree.a.y)*f+(trimming?.07:.30):0
      const browse=w.leisure==='browse'?ease(.6+.65*sin(2*t+i)):0
      const working=!w.alarm&&['weave','scoopMud','pack','canal','build'].includes(w.phase)
      const press=working?.5+.5*cos(t*10+i):0
      const bite=chewing?.5+.5*sin(t*24):working?press:browse*(.5+.5*sin(t*13))
      const depth=hydro.depth(x,z)
      const diving=(w.phase==='den'&&!w.walking||w.phase==='feed')&&!w.alarm
      const submerged=diving?min(.24,depth*.72):hydro.iced?.(x,z)&&depth>.28?.22:0
      const y=hydro.ground(x,z)+max(.196*size,depth+.025)-submerged
      const tilt=chewing?Math.asin(T.MathUtils.clamp((biteY-y)/.505,-.61,.64)):
        working?-.12-.31*press:.03*cos(t*5)-.28*browse
      const step=w.walking?.5+.5*sin(t*15+i):0
      m.position.set(x,y+.012*sin(t*5+i)+.023*step,z)
      m.rotation.set(.028*sin(t*4+i),-a,tilt)
      m.morphTargetInfluences[0]=bite
      m.morphTargetInfluences[1]=step
      if(chewing){
        // Chips leave the cut at the height of the paired incisors.
        const cx=tree.a.x+(tree.b.x-tree.a.x)*f,cz=tree.a.z+(tree.b.z-tree.a.z)*f
        for(let j=0;j<(trimming?4:8);j++){
          const u=(t*2.7+j*.125)%1,dir=a+PI+sin(j*3.94)*1.17
          pose.position.set(cx-tree.radius*cos(a)+cos(dir)*u*.44,
            biteY+.01+u*(.36-u*.66),cz-tree.radius*sin(a)+sin(dir)*u*.44)
          pose.rotation.set(j+7*u,2*j,4*u)
          pose.scale.setScalar(1-u*.5)
          pose.updateMatrix();chips.setMatrixAt(chips.count++,pose.matrix)
        }
      }
      if(w.phase==='carry'||w.phase==='weave'||w.phase==='build'){
        const weave=!w.alarm&&w.phase==='weave'?ease(1-w.timer/1.65):0
        pose.position.set(x+.51*cos(a),m.position.y+.02-.13*press,z+.51*sin(a))
        if(weave)pose.position.lerp(V(w.slot,w.slotY,w.slotZ),weave)
        const yaw=PI/2-a
        const angle=weave?yaw+weave*Math.atan(Math.tan(w.axis-yaw)):yaw
        pose.rotation.set(.07,angle,.11);pose.scale.set(.79,.34,.37)
        pose.updateMatrix();supplies.setMatrixAt(supplies.count++,pose.matrix)
      }
      if(w.phase==='carryMud'||w.phase==='pack'||w.phase==='scoopMud'){
        const f=w.phase==='scoopMud'?ease(1-w.timer/1.25):w.phase==='pack'?ease(w.timer/1.64):1
        pose.position.set(x+.39*cos(a),m.position.y-.06-.12*press,z+.39*sin(a))
        pose.rotation.set(.24,-a,.14);pose.scale.set(.132*f,.096*f,.155*f)
        pose.updateMatrix();mud.setMatrixAt(mud.count++,pose.matrix)
      }
      if(w.walking)wake(x,z,a,clock.value+i)
    })
    chips.instanceMatrix.needsUpdate=supplies.instanceMatrix.needsUpdate=mud.instanceMatrix.needsUpdate=ripples.instanceMatrix.needsUpdate=true
    dam.count=0
    if(sticks.length) {
      if(sticks.length>dam.instanceMatrix.count)
        dam.instanceMatrix=new T.InstancedBufferAttribute(new Float32Array(sticks.length*32),16).setUsage(T.DynamicDrawUsage)
      for (const s of sticks) {
        const y=hydro.ground(s.x,s.z)
        if(s.removed || (s.peak??y)-y>.29){s.removed=true;continue}
        s.peak=max(s.peak??y,y)
        if(s.packed){
          pose.position.set(s.x,s.y,s.z)
          pose.rotation.set(0,s.a,0);pose.scale.set(s.size,.61*s.size,.77*s.size)
        }else{
          pose.position.set(s.x,y+s.rise,s.z)
          pose.rotation.set(sin(s.a)*.12,s.a,sin(s.a)*.17);pose.scale.setScalar(s.size)
        }
        pose.updateMatrix();dam.setMatrixAt(dam.count++,pose.matrix)
      }
      dam.instanceMatrix.needsUpdate=true
    }
    if(dt>0 && growing() && time-growth>=0 && time-lastGrowth>.25) {regrow(false,canSeed);lastGrowth=time}
    syncTimber()
    return dirty
  }
  const copy=items=>items.map(item=>({...item}))
  function state(){
    return {
      seed,stage,time,growth,beaverTime,wetTime,lastGrowth,nextSeed,seeds:copy(seeds),
      animation:clock.value,followed,colony:colony.state(),sticks:copy(sticks),plants:plants.map(p=>copy(p.sites))
    }
  }
  // The terrain snapshot already contains past deliveries. Rebuild the meshes
  // from that snapshot without depositing a second time or aging saplings.
  function restore(saved){
    if(!saved)return
    ;({seed,stage,time,growth,beaverTime,wetTime,lastGrowth}=saved)
    clock.value=saved.animation
    sticks.length=0
    sticks.push(...copy(saved.sticks))
    colony.restore(saved.colony)
    followed=colony.workers[saved.followed]?saved.followed:0
    saplings.clear()
    seeds=copy(saved.seeds??[])
    nextSeed=saved.nextSeed??time
    plants.forEach((p,i)=>{
      p.sites=copy(saved.plants[i])
      // On the first draw after loading, Timber has yet to detach fallen
      // logs from the living batches. Leave room for both generations.
      if(i>=2 && p.mesh.instanceMatrix.count<p.sites.length){
        p.mesh.instanceMatrix=new T.InstancedBufferAttribute(new Float32Array(16*p.sites.length),16)
          .setUsage(T.DynamicDrawUsage)
      }
      // Legacy ages use 10 s for grass and 28 s for trees. Preserve their
      // fractional growth and every mature body, even above the new limit.
      if(!saved.seeds)for(const s of p.sites){
        if(s.woodScale||s.age>=time)continue
        const age=time-s.age
        s.age=time-age*(i<2?grassTime/10:treeTime/28)
        if(i>=2&&age>=28&&s.health>0)s.woodScale=s.size*s.health
      }
    })
    regrow(true)
    update(0,0)
  }
  update(0,0)
  function treeStatus(area,progress){
    if(!growing() && wetTime>=regrowthTime)return 'Waiting for bank cover'
    if(!growing())return 'Wet banks · '+Math.floor(wetTime)+' / '+regrowthTime+' s at ≥ '+regrowthArea+' m²'
    if(progress<treeThreshold)return 'Unlock at '+treeThreshold+'% restoration'
    if(area<sproutingArea)return 'Paused below '+sproutingArea+' m²'
    if(seeds.length)return 'Germinating on the bank'
    if(seedlings().length||hydro.woodland?.sites.some(s=>!s.bound))return 'Saplings growing'
    if(treeCount()>=treeLimit)return 'All sites occupied'
    return 'Waiting for damp banks'
  }
  function habitat(){
    // Only established, living clusters and standing new trees earn points.
    const counts={flowers:0,reeds:0,trees:0,loads:0}
    if(hydro.recoveredShore!==undefined)counts.shore=hydro.recoveredShore
    for(let k=0;k<2;k++)for(const s of plants[k].sites){
      if(time-s.age>=grassTime&&s.health>=.7)counts[k?'reeds':'flowers']++
    }
    for(const {body} of saplings.values())if(body.state==='rooted'&&!body.snag)counts.trees++
    counts.trees+=hydro.woodland?.established||0
    for(const [i,d] of colony.dams.entries()){
      if(sticks.some(s=>s.site===i&&!s.removed))counts.loads+=d.loads
    }
    return counts
  }
  return {update,state,restore,watch,seedlings,nextBeaver,followBeaver,nextFamily,inspectColony,lodgeView,colonyStatus,treeStatus,habitat,get workers(){return stage>=2?colony.workers:[]},syncTimber,
    get stage(){return stage},get growing(){return growing()}}
}
