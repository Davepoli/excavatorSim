import * as T from 'three'
import { channel } from './hydro.js'
import { Batch, foliageMaterial } from './forest.js'

const { PI, sin, cos, abs, min, max, sqrt, atan2, exp } = Math
const TAU=PI*2, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), C=hex=>new T.Color(hex)
const saturate=t=>max(0,min(1,t))
function ease(t) { t=saturate(t); return t*t*(3-2*t) }
function polar(a,r,h) { return V(r*cos(a),h,r*sin(a)) }
const feathers = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})

// A single mesh for each animal, including two feathered wing poses. +X is
// the direction of travel. Morphing happens on the GPU, independently per bird.
function creature(kind) {
  const pos=[], colors=[], idx=[], up=[], down=[]
  function point(p, c, u=p, d=p) {
    colors.push(c.r,c.g,c.b)
    pos.push(p.x,p.y,p.z); up.push(u.x,u.y,u.z); down.push(d.x,d.y,d.z)
    return pos.length/3-1
  }
  function oval(x,y,z,l,h,w,color,a=0) {
    const n=l>.08?10:7, m=l>.08?7:5, base=C(color)
    for (let k=0;k<=m;k++) for (let j=0;j<=n;j++) {
      const t=k*PI/m, b=j*TAU/n
      const u=l*sin(t)*cos(b), v=h*cos(t)
      const p=V(x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+w*sin(t)*sin(b))
      const q=point(p,base.clone().multiplyScalar(.88+.17*cos(t)))
      if (j&&k) idx.push(q-n-2,q-n-1,q, q-n-2,q,q-1)
    }
  }
  if (kind==='beaver') {
    oval(-.535,-.05,0,.305,.042,.144,0x382c29,.12)
    oval(-.103,-.012,0,.445,.220,.252,0x59351f,.07)
    oval(.244,.047,0,.21,.176,.192,0x744426)
    oval(.378,.034,0,.134,.097,.129,0x9b6946)
    oval(.479,.086,0,.045,.029,.075,0x211c16)
    for(const s of [-1,1]) {
      oval(.221,.196,s*.105,.042,.046,.032,0x462e19)
      oval(.348,.135,s*.119,.025,.024,.021,0x100d09)
      oval(.357,.145,s*.134,.006,.006,.006,0xfdf4ce)
      oval(.469,-.006,s*.015,.019,.032,.011,0xe89b38)
      oval(.183,-.11,s*.159,.138,.047,.05,0x453123,.25)
      oval(-.321,-.145,s*.171,.156,.064,.071,0x432d24,.23)
    }
  } else if (kind==='hawk') {
    oval(0,0,0,.263,.063,.071,0x45372c)
    oval(.215,.028,0,.072,.062,.059,0x756348)
    oval(.283,.01,0,.044,.018,.02,0xb88f43)
    oval(-.278,.012,0,.168,.026,.13,0x615342,.09)
  } else if(kind!=='butterfly') {
    const male=kind==='drake'
    oval(-.044,-.001,0,.275,.127,.151,male?0xccc6b6:0x9d764d)
    oval(.112,.019,0,.165,.135,.136,male?0x7d4326:0xbf9964)
    oval(.151,.107,0,.092,.063,.089,male?0xfcf7da:0xa38160,.1)
    oval(.173,.186,0,.11,.105,.101,male?0x14553f:0x94653e)
    oval(.301,.16,0,.094,.022,.053,male?0xe8a737:0xd08b4c,-.09)
    oval(-.266,.035,0,.13,.042,.08,0x342e2b,-.35)
    for (const s of [-1,1]) {
      oval(.212,.204,s*.094,.013,.013,.012,0x0b1213)
      oval(-.084,.044,s*.101,.202,.066,.059,male?0x82786a:0x755038,.06)
      oval(-.149,.056,s*.143,.076,.028,.021,0xdedbc3,.04)
      oval(-.159,.062,s*.151,.058,.021,.015,0x243b75,.04)
    }
  }
  if(kind!=='beaver') for (const side of [-1,1]) {
    const moth=kind==='butterfly', hawk=kind==='hawk'
    const wing=(x,r,color)=>{
      const s=moth?.079:hawk?.96:.63
      const stroke=(a,bend)=>V(x*s, (moth?0:.041)+s*(sin(a)*r-bend*r*r), (moth?.005:.056)*side+side*s*cos(a)*r)
      const p=hawk?stroke(.116,.055):moth?stroke(.2,.05):V(-.04+.26*x-.247*r,.065+.031*(1-r),side*(.06+.052*r))
      return point(p,C(color),stroke(.96,.066),stroke(-.58,.27))
    }
    const bands=moth?[0xf5c245,0xfcdb58,0xb55719,0x5c331c]:hawk?[0x615244,0x49382d,0x362d26,0x262421]:[0x998365,0xc0ad85,0x313f75,0x453f39]
    const profile=moth?[[0,.17,-.24],[.42,.51,-.47],[.72,.62,-.51],[.92,.49,-.13],[1,.02,-.06]]:
      [[0,.23,-.27],[.33,.19,-.22],[.58,.16,-.19],[.77,.085,-.153],[1,-.068,-.134]]
    for (let j=0;j<4;j++) {
      const [r,a,b]=profile[j], [r2,c,d]=profile[j+1], col=bands[j]
      const k=wing(a,r,col); wing(b,r,col); wing(c,r2,col); wing(d,r2,col)
      idx.push(k,k+1,k+3,k,k+3,k+2)
    }
    if(hawk)for(let f=0;f<5;f++){
      const k=wing(.065-.038*f,.80,0x3d3128)
      wing(.016-.038*f,.8,0x3d3128)
      wing(.06-.068*f,1-.026*f,0x251e1a)
      idx.push(k,k+1,k+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(idx); geo.computeVertexNormals()
  if(kind!=='beaver') geo.morphAttributes.position=[up,down].map(a=>new T.Float32BufferAttribute(a,3))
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
  const apex=V(.17,2.95,.11)
  b.wood(V(0,-.12,0),apex,.102,.018,C(0xdeebd4),8)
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
      b.card(2+(j%2),origin,polar(angle+PI/2,.52,0),direction,polar(angle,.61,.8),tint,.125)
      if(!j)b.card(3,origin,polar(angle+PI/2,.63,0),polar(angle,.28,.91),polar(angle,.35,.92),tint,.1)
    }
  }
  return b.build()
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

export function makeEcology(scene,hydro) {
  const root=new T.Group()
  root.name='Stream life'; scene.add(root)
  let seed=18237
  function rand(a,b){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
  const clock={value:0}, plantMat=foliageMaterial(clock)
  const pose=new T.Object3D()
  const geometry={}
  function animal(kind,cast=true){
    const m=new T.Mesh(geometry[kind]??=creature(kind),feathers)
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
  const ripples=batch(ringGeo,ringMat,24,'Swimming wakes')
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
  const hawks=Array.from({length:3},()=>animal('hawk',false))
  const butterflies=Array.from({length:8},()=>animal('butterfly',false))
  const ducks=Array.from({length:6},(_,i)=>animal(i%2?'hen':'drake'))
  const pair=[animal('beaver'),animal('beaver')]
  const brush=brushwood(rand)
  const dam=batch(brush,plantMat,28,'Woven branch dam',true)
  const supplies=batch(brush,plantMat,2,'Branches in transit')
  const plants=[0,1,2,3].map((k)=>({
    mesh:batch(sprouts(k,rand),plantMat,k<2?220:12,['Bank flowers','Bulrushes','Willows','Alders'][k],k>=2),
    sites:[],
  }))
  const sticks=[]
  let stage=0, time=0, flyIn=0, building=0, growth=0, beaverTime=0, wetTime=0, lastGrowth=-1
  function regrow(paintOnly=false) {
    // Establish new cohorts near the actual waterline. Clumps can die back
    // under deep water and will disappear if their soil is scooped away.
    for(let trial=0;!paintOnly && trial<260;trial++) {
      const x=rand(-4.3,17), z=rand(-26,2)
      const depth=hydro.depth(x,z), wet=hydro.moisture(x,z)
      const kind=trial<28?(trial%2?2:3):depth>.01?1:0
      const {mesh,sites}=plants[kind]
      if(sites.length>=mesh.instanceMatrix.count || depth>(kind<2?.34:.084))continue
      if(depth<.01 && wet<.4 && hydro.depth(x-1,z)<.06 && hydro.depth(x+1,z)<.06 && hydro.depth(x,z-1)<.06 && hydro.depth(x,z+1)<.06) continue
      if(kind>=2 && plants.slice(2).some(p=>p.sites.some(q=>(q.x-x)**2+(q.z-z)**2<4.2))) continue
      sites.push({x,z,base:hydro.ground(x,z),a:rand(0,TAU),size:rand(.58,1.29),age:time+rand(-2,5),health:1})
    }
    for (let k=0;k<plants.length;k++) {
      const {mesh,sites}=plants[k]
      mesh.count=0
      for(const s of sites) {
        const y=hydro.ground(s.x,s.z)
        if(!paintOnly && abs(y-s.base)>.2) s.health=0
        if(!paintOnly && hydro.depth(s.x,s.z)>(k===1?.59:.31))s.health=max(0,s.health-.04)
        const f=ease((time-s.age)/(k<2?10:28))
        if(!s.health || !f) continue
        pose.position.set(s.x,y-.04,s.z);pose.rotation.set(0,s.a,0)
        pose.scale.setScalar(f*s.health*s.size*(k===0?.73:k===1?1.32:1))
        pose.updateMatrix();mesh.setMatrixAt(mesh.count++,pose.matrix)
      }
      mesh.instanceMatrix.needsUpdate=true
      if(sites.some(s=>!s.health))plants[k].sites=sites.filter(s=>s.health>0)
    }
  }

  // Follow the bends on the approach, then swim a short collection circuit
  // on the upstream side. Both ends of every circuit meet a delivery point.
  function swim(i,age){
    const side=i*2-1, elapsed=age-i*2
    const cycle=elapsed/4.3, index=Math.floor(cycle), f=cycle-index
    const bank=channel(-13)+side*2.06, endpoint=bank-side*.145*13
    if(index<1) {
      const arrival=saturate((age+.001)/(4.3+i*2))
      const z=-13.52-7.7*(1-arrival)
      const x=channel(z)+side*.84
      return [x+(bank-x)*ease(arrival),z]
    }
    if(index>=14) {
      const p=elapsed-14*4.3, blend=ease(p*.31)
      const z=-13.52+(-3.9+2.36*sin(.52*p))*blend
      return [endpoint+(channel(z)+side*1.14*cos(.52*p)-endpoint)*blend,z]
    }
    const z=-13.52-2.7*sin(PI*f)**2
    const x=bank-side*.145*(index-1+f)
    return [x+(channel(z)+side-x)*sin(PI*f)**2+.38*side*sin(TAU*f),z]
  }

  function update(dt,area) {
    const deliveries=sticks.length
    time+=dt;clock.value+=min(dt,.065)
    const t=clock.value
    if(!stage && area>=15){stage=1;flyIn=time}
    if(area>=45)beaverTime+=dt
    if(area>=90)wetTime+=dt
    if(stage===1 && beaverTime>=5){stage=2;building=time}
    if(stage===2 && wetTime>=20){stage=3;growth=time}
    ripples.count=0
    hawks.forEach((m,i)=>{
      const a=i*2.35+t*(.21+.047*i)
      m.position.set(cos(a)*24-3,17+2.25*i+sin(.7*t+i),sin(a)*18-9)
      m.rotation.set(.16+.075*sin(t+i),-atan2(18*cos(a),-24*sin(a)),.03*sin(a))
      flapping(m,t*11+i,.77*ease((sin(.71*t+i)-.59)/.35))
    })
    butterflies.forEach((m,i)=>{
      const z=4*sin(i*2.96)+2.2*sin(t*.79+i)+1.2
      const x=channel(z)+(i%3?-1:1)*(3.1+.94*sin(t*1.06+i*4))
      m.position.set(x,surface(x,z)+.51+.21*sin(2.42*t+i)+.09*cos(4.4*t+i),z)
      m.rotation.set(.41*sin(t*2+i),t+i*2,.1)
      flapping(m,t*51+i*11,1)
    })
    ducks.forEach((m,i)=>{
      const age=time-flyIn-i*.58
      m.visible=stage>0 && age>=0
      if(!m.visible)return
      const progress=saturate(age/7.8), dist=(1-progress)**1.37
      const phase=age*.31+i*TAU/6
      const z=-6.48+3.1*sin(phase)-dist*31
      const x=channel(z)+1.23*cos(phase)+dist*(i-2.5)*2
      const water=hydro.depth(x,z)
      const a=atan2(.96*cos(phase)+5*dist,-.381*sin(phase))
      const y=surface(x,z)+.042+dist*12+.014*sin(4*t+i)
      m.position.set(x,y+max(0,.1-water),z)
      m.rotation.set(.04*sin(i+t*2),-a,.03*sin(i+3*t)+.18*exp(-((progress-.93)**2)/.003))
      flapping(m,t*36+i,1-ease((progress-.93)*14))
      if(progress>=1 && water>.12)wake(x,z,a,age)
    })
    supplies.count=0
    const age=time-building
    // Alternate banks, filling from the margins towards the deepest part.
    while(stage>=2 && sticks.length<28 && age>=4.3*(1+(sticks.length>>1))+2*(sticks.length%2)){
      const n=sticks.length, z=-13+rand(-.12,.12)
      const x=channel(-13)+(n%2?1:-1)*(2.06-.145*(n>>1))
      hydro.drop(x,z,.81,.252)
      sticks.push({x,z,a:rand(-.68,.68),size:rand(.82,1.22),rise:rand(.03,.17)})
    }
    pair.forEach((m,i)=>{
      m.visible=stage>=2
      if(!m.visible)return
      const cycle=(age-i*2)/4.3
      const index=Math.floor(cycle), f=cycle-index
      const [x,z]=swim(i,age), [u,v]=swim(i,age+.125)
      const a=atan2(v-z,u-x)
      const y=surface(x,z)+.018+.016*sin(t*5+i)+max(0,.16-hydro.depth(x,z))
      m.position.set(x,y,z)
      m.rotation.set(.028*sin(t*4+i),-a+.085*cos(t*5),.03*cos(t*2+i))
      if(index>=0 && index<14 && f>.51){
        pose.position.set(x+.47*cos(a),y+.036,z+.47*sin(a))
        pose.rotation.set(.07,PI/2-a,.11);pose.scale.set(.79,.34,.37)
        pose.updateMatrix();supplies.setMatrixAt(supplies.count++,pose.matrix)
      }
      wake(x,z,a,age)
    })
    supplies.instanceMatrix.needsUpdate=ripples.instanceMatrix.needsUpdate=true
    dam.count=0
    if(sticks.length) {
      for (const s of sticks) {
        const y=hydro.ground(s.x,s.z)
        if(s.removed || (s.peak??y)-y>.29){s.removed=true;continue}
        s.peak=max(s.peak??y,y)
        pose.position.set(s.x,y+s.rise,s.z)
        pose.rotation.set(s.a*.2,s.a,s.a*.29);pose.scale.setScalar(s.size)
        pose.updateMatrix();dam.setMatrixAt(dam.count++,pose.matrix)
      }
      dam.instanceMatrix.needsUpdate=true
    }
    if(stage===3 && time-growth>=0 && time-lastGrowth>.25) {regrow();lastGrowth=time}
    return sticks.length!==deliveries
  }
  const copy=items=>items.map(item=>({...item}))
  function state(){
    return {
      seed,stage,time,flyIn,building,growth,beaverTime,wetTime,lastGrowth,
      animation:clock.value,sticks:copy(sticks),plants:plants.map(p=>copy(p.sites))
    }
  }
  // The terrain snapshot already contains past deliveries. Rebuild the meshes
  // from that snapshot without depositing a second time or aging saplings.
  function restore(saved){
    if(!saved)return
    ;({seed,stage,time,flyIn,building,growth,beaverTime,wetTime,lastGrowth}=saved)
    clock.value=saved.animation
    sticks.length=0
    sticks.push(...copy(saved.sticks))
    plants.forEach((p,i)=>{p.sites=copy(saved.plants[i])})
    regrow(true)
    update(0,0)
  }
  update(0,0)
  return {update,state,restore,get stage(){return stage}}
}
