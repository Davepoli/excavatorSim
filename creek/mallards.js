import {surfaceLayer} from './waterline.js'
import * as T from 'three'
import { N, S } from './hydro.js'

const {sin,cos,hypot,atan2,abs,min,max,PI,exp}=Math
const TAU=2*PI, edge=(N-1)*S*.5
const clamp=(v,l=0,h=1)=>max(l,min(h,v))
const ease=t=>{ t=clamp(t);return t*t*(3-2*t) }
const mix=(a,b,t)=>a+(b-a)*t
const distance=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const arc=a=>atan2(sin(a),cos(a))

// The head moves independently about the base of the neck. Each bird takes
// two draws including its wings (the folded pose and two flight keyframes).
function plumage(drake,head) {
  const pos=[],rgb=[],idx=[],up=[],down=[]
  function point(p,color,u=p,d=p,light=1) {
    pos.push(...p);up.push(...u);down.push(...d)
    const c=new T.Color(color).multiplyScalar(light)
    rgb.push(c.r,c.g,c.b)
    return pos.length/3-1
  }
  // Loft cross sections from the tail towards the bill. Each section gives
  // its longitudinal position, centre height, lateral and vertical radii.
  function loft(sections,color,n=16,z=0){
    sections.forEach(([x,y,w,h],i)=>{
      for(let j=0;j<=n;j++){
        const a=TAU*j/n, c=cos(a), s=sin(a)
        const tint=typeof color==='function'?color(i,c,s):color
        const k=point([x,y+h*c,z+w*s],tint,undefined,undefined,.88+.19*c)
        if(i&&j)idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
      }
    })
  }
  function oval(x,y,z,l,h,w,c,n=8){
    const rings=[]
    for(let i=0;i<=6;i++){
      const a=i*PI/6
      rings.push([x-l*cos(a),y,w*sin(a),h*sin(a)])
    }
    loft(rings,c,n,z)
  }
  if(head) {
    oval(.018,.049,0,.063,.099,.063,drake?0x522917:0xad804b,14)
    oval(.026,.079,0,.063,.031,.061,drake?0xffffe8:0xbf935e,14)
    oval(.033,.115,0,.063,.057,.061,drake?0x104030:0xa87a45,14)
    loft([[-.052,.157,.003,.008],[-.038,.155,.044,.057],[-.012,.158,.066,.079],
      [.027,.16,.075,.086],[.065,.16,.069,.077],[.091,.151,.054,.056],
      [.106,.138,.038,.029],[.113,.133,.003,.003]],
      (_,c)=>drake?(c>.6?0x0d3935:c>-.26?0x136448:0x0c4331):
        (c>.74?0x583926:c>.33?0xd4a468:c>.02?0x493024:0xba905f),24)
    loft([[.083,.137,.03,.025],[.118,.127,.03,.018],[.155,.117,.037,.014],
      [.188,.11,.035,.012],[.204,.11,.023,.009],[.211,.11,.003,.003]],
      (i,c)=>i>=4?0x362b20:c<-.55?0x98511a:drake?0xf9bd29:0xc57934,14)
    for(const s of [-1,1]){
      oval(.059,.174,s*.068,.012,.012,.008,0x151311)
      oval(.061,.178,s*.075,.003,.003,.002,0xf5ebd7)
      oval(.125,.14,s*.015,.006,.003,.003,0x4e3016)
    }
  } else {
    loft([[-.341,.079,.005,.006],[-.279,.049,.062,.032],[-.241,.031,.088,.054],
      [-.175,.017,.114,.083],[-.091,.003,.135,.108],[0,0,.137,.119],
      [.086,.004,.119,.125],[.143,.019,.095,.102],[.182,.03,.061,.068],[.201,.035,.004,.008]],
      (i,c,s)=>{
        if(i<3)return drake?(i===1?0xf3eddb:0x1e211f):0x755137
        if(drake)return c>.66?0x4a4031:i>=6?0x813c22:0xd9d3c5
        return c<-.16?0xba8752:sin(i*4+s*39)>0?0x734728:0xab8256
      },24)
    if(drake)oval(-.26,.083,0,.05,.024,.021,0x172423)
    for(const s of [-1,1]){
      // Webbed feet and striped flank feathers stay visible when upending.
      oval(-.108,-.095,s*.067,.07,.012,.028,0xdd601a)
      oval(-.061,-.075,s*.067,.021,.039,.014,0xc35716)
      for(let j=0;j<7;j++){
        const x=-.177+.034*j
        oval(x,.017+.024*sin(j*.8),s*(.121-.018*(1-j/7)**2),
          .048,.024,.015,drake?(j%2?0xa9a795:0xbab9a8):(j%2?0xb98853:0x6f462b))
      }
      const wing=(x,r,color)=>{
        const flight=(a,bend)=>[x,.051+.495*(sin(a)*r-bend*r*r),s*(.069+.495*cos(a)*r)]
        return point([.47*x-.204*r,.089-.026*r,s*(.092+.048*sin(r*PI))],
          color,flight(1.02,.079),flight(-.61,.305))
      }
      const shades=[drake?0x827a6c:0x996c44,0xf1eddd,0x32468b,0xf6f5eb,0x5e5747]
      const cuts=[[0,.114,-.115],[.26,.105,-.121],[.34,.096,-.13],
        [.62,.046,-.139],[.68,.041,-.131],[.82,-.002,-.117]]
      for(let i=0;i<5;i++){
        const [r,a,b]=cuts[i],[t,c,d]=cuts[i+1],col=shades[i]
        const k=wing(a,r,col);wing(b,r,col);wing(c,t,col);wing(d,t,col)
        idx.push(k,k+1,k+3,k,k+3,k+2)
      }
      for(let j=0;j<7;j++){
        const k=wing(.018-.02*j,.772,0x4a463d)
        wing(-.009-.02*j,.77,0x4a463d)
        wing(-.044-.023*j,1-.015*j,0x363732)
        idx.push(k,k+1,k+2)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx);geo.computeVertexNormals()
  if(!head)geo.morphAttributes.position=[up,down].map(a=>new T.Float32BufferAttribute(a,3))
  return geo
}

export function makeMallards(scene,hydro) {
  const root=new T.Group()
  root.name='Mallards';scene.add(root)
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const plumages=[true,false].map(male=>[plumage(male,false),plumage(male,true)])
  const models=Array.from({length:6},(_,i)=>{
    const [bodyGeo,headGeo]=plumages[i%2]
    const body=new T.Mesh(bodyGeo,mat),head=new T.Mesh(headGeo,mat)
    body.castShadow=head.castShadow=true
    body.rotation.order=head.rotation.order='YXZ'
    body.name=i%2?'Mallard hen':'Mallard drake'
    body.visible=false;body.add(head);root.add(body)
    body.scale.setScalar(i%2?.94:1.04)
    return {body,head}
  })
  const ripple=new T.InstancedMesh(new T.RingGeometry(.938,1,28).rotateX(-PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.46,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}),30)
  ripple.layers.set(surfaceLayer)
  ripple.name='Mallard ripples';ripple.frustumCulled=false;ripple.count=0;ripple.renderOrder=4
  ripple.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pose=new T.Object3D(), tint=new T.Color()
  root.add(ripple)
  let seed=7947, clock=0, wingClock=0, flock=[], nextPair=0
  function rand(a=0,b=1){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
  const surface=(x,z)=>hydro.ground(x,z)+hydro.depth(x,z)
  const danger=(x,z,alerts,buffer=0)=>alerts.some(t=>hypot(x-t.x,z-t.z)<t.radius+buffer)
  // Test a footprint, not just the centre. Also check the intervening
  // water when choosing a swimming destination across a changing shoreline.
  function water(x,z){
    return !hydro.iced?.(x,z) && abs(x)<edge-1 && abs(z)<edge-1 && hydro.depth(x,z)>.136 &&
      hydro.depth(x+.23,z)>.082 && hydro.depth(x-.23,z)>.082 &&
      hydro.depth(x,z+.23)>.082 && hydro.depth(x,z-.23)>.082
  }
  function reachable(b,x,z){
    const n=Math.ceil(hypot(x-b.x,z-b.z)/.22)
    for(let j=1;j<n;j++)if(!water(mix(b.x,x,j/n),mix(b.z,z,j/n)))return false
    return true
  }
  function habitat(x,z){
    // Shoals beside newly inundated plants or a bank, out of swift current.
    const d=hydro.depth(x,z), k=Math.round(z/S+(N-1)/2)*N+Math.round(x/S+(N-1)/2)
    const current=hypot(hydro.flowX?.[k]||0,hydro.flowZ?.[k]||0)/max(.1,d)
    const shore=min(hydro.depth(x-.81,z),hydro.depth(x+.81,z),hydro.depth(x,z-.81),hydro.depth(x,z+.81))
    const plants=hydro.initialWater?.[k]<.02
    return (hydro.foodWeb?.forage(x,z)??0)*1.25+(plants?.83:0)+(shore<.19?.48:0)-abs(d-.394)*3.1-current*.51
  }
  // Land in pairs. A second, wider search handles dry channels and threats
  // that block an entire pool. Reservations keep flight paths from ending
  // on top of another duck, even when the flock takes off simultaneously.
  function destination(b,alerts,flight){
    const mate=flock[b.id^1]
    const partner=mate?.mode==='flight'?{x:mate.tx,z:mate.tz}:mate
    let best=null,high=-Infinity
    const anchor=(b.id%2 && partner && !danger(partner.x,partner.z,alerts,1))?partner:
      {x:1.5,z:-5.5-(b.id>>1)*1.6}
    const test=(x,z)=>{
      if(!water(x,z) || danger(x,z,alerts,flight?2:.55))return
      const range=hypot(x-b.x,z-b.z)
      if(!flight && !reachable(b,x,z))return
      let score=habitat(x,z)+rand(0,.61)
      for(const q of flock){
        if(q===b || q.mode==='away' || q.mode==='exit')continue
        const r=q.mode==='flight'?hypot(q.tx-x,q.tz-z):hypot(q.x-x,q.z-z)
        if(r<.82)return
        if(q===mate && !danger(q.x,q.z,alerts))score-=abs(r-1.23)*.86
        else score-=max(0,r-6)*.07
      }
      if(flight){
        if(b.alarm && range<5)return
        score-=hypot(anchor.x-x,anchor.z-z)*.32
        if(b.alarm)score-=abs(range-12)*.17
      }else score-=abs(range-1.85)*.36
      if(score>high){best={x,z};high=score}
    }
    if(flight){
      for(let i=0;i<164;i++)test(anchor.x+rand(-6,6),anchor.z+rand(-6,6))
      if(!best)for(let i=0;i<220;i++)test(rand(-9,12),rand(-36,36))
      if(!best)for(let z=-edge+1.5;z<edge-1;z++)for(let x=-edge+1.5;x<edge-1;x++)test(x,z)
    }else{
      for(let i=0;i<32;i++){
        const a=rand(0,TAU),r=rand(.72,3.8)
        test(b.x+r*cos(a),b.z+r*sin(a))
      }
    }
    return best
  }
  function action(b,mode,seconds){
    b.mode=mode;b.age=0;b.duration=seconds
  }
  function launch(b,alerts,alarm){
    b.alarm=alarm
    let p=destination(b,alerts,true)
    const departing=!p
    if(!p){
      if(!alarm){action(b,'away',rand(2,4));return}
      // If the whole wetland dries up or becomes unsafe, leave the site
      // visibly and wait out of view instead of vanishing at the waterline.
      p={x:b.id-2.5,z:b.z>0?-edge+1:edge-1}
    }
    const length=distance(p,b)
    b.x0=b.x;b.y0=b.y;b.z0=b.z;b.tx=p.x;b.tz=p.z
    b.bearing=atan2(p.z-b.z,p.x-b.x)
    b.turn=alarm?arc(b.heading-b.bearing):0
    b.height=alarm?clamp(.304*length,2.4,8):1.2
    b.speed=0
    action(b,departing?'exit':'flight',max(2.1,length/6.7))
  }
  function fly(b,alerts){
    const leaving=b.mode==='exit'
    b.heading=b.bearing+b.turn*(1-ease(b.age/.29))
    const f=clamp(b.age/b.duration)
    const cruise=.39*f+.61*ease(f)
    b.x=mix(b.x0,b.tx,cruise);b.z=mix(b.z0,b.tz,cruise)
    const floor=surface(b.x,b.z)+.037
    const end=leaving?13:surface(b.tx,b.tz)+.037
    const rise=sin(PI*f)
    b.y=max(floor+.58*rise,mix(b.y0,end,cruise)+b.height*rise)
    if(leaving){
      if(f>=1)action(b,'away',rand(2,4))
    }else if(f>.72 && (danger(b.tx,b.tz,alerts,.75) || !water(b.tx,b.tz))){
      launch(b,alerts,true)
    }else if(f>=1){
      action(b,'look',rand(1.4,3.7))
      b.speed=.36;b.alarm=false
    }
  }
  function decide(b,alerts){
    const mate=flock[b.id^1]
    const far=mate && afloatHere(mate) && distance(b,mate)>2.7
    // Change the next choice, never the speed of a stroke or escape.
    const sky=hydro.climate?.solar
    const peak=sky?sky.dawn+sky.dusk:0
    const dark=sky?(1-sky.day)*(1-peak):0
    if(!far&&dark>0&&rand()<.66*dark){
      action(b,'rest',rand(6,14))
      return
    }
    if(b.mode!=='swim' && (far || b.mode==='feed' || rand()<.41+.34*peak)){
      const p=destination(b,alerts,false)
      if(p){
        b.tx=p.x;b.tz=p.z
        action(b,'swim',rand(4,8))
        return
      }
    }
    // A pair never has both heads underwater. When the partner is feeding,
    // the other bird scans the bank, occasionally nodding back at its mate.
    if(mate?.mode==='feed' || b.mode==='feed'){
      action(b,'look',rand(1.5,3.7));return
    }
    const depth=hydro.depth(b.x,b.z)
    if(depth<.62 && rand()<.84+.15*peak && (!hydro.foodWeb||hydro.foodWeb.graze(b.x,b.z))){
      action(b,'feed',rand(2.5,4.1))
      // Face into enough water to submerge the head without burying the bill.
      b.feedAngle=b.heading
      let front=0
      for(const delta of [0,.62,-.62,1.35,-1.35,PI]){
        const a=b.heading+delta
        const d=hydro.depth(b.x+.26*cos(a),b.z+.26*sin(a))
        if(d>front){b.feedAngle=a;front=d}
        if(front>=min(depth,.4)&&!hydro.iced?.(b.x+.26*cos(a),b.z+.26*sin(a)))break
      }
      b.tip=ease((min(depth,front)-.205)/.185)
    }else action(b,rand()<.52?'nod':'rest',rand(1.6,3.7))
  }
  const airborne=b=>b.mode==='flight' || b.mode==='exit'
  const afloatHere=b=>!airborne(b) && b.mode!=='away'
  function afloat(dt,b,alerts){
    if(!water(b.x,b.z)){launch(b,alerts,true);return}
    const swimming=b.mode==='swim'
    const range=hypot(b.tx-b.x,b.tz-b.z)
    if(b.age>=b.duration || (swimming&&range<.23))decide(b,alerts)
    let vx=0,vz=0
    if(b.mode==='swim'){
      const d=max(.3,hypot(b.tx-b.x,b.tz-b.z))
      vx=(b.tx-b.x)*.69/d;vz=(b.tz-b.z)*.69/d
    }
    for(const q of flock){
      if(q===b || !afloatHere(q))continue
      const d=max(.01,distance(b,q)), pressure=max(0,1.08-d)*2.7
      vx+=(b.x-q.x)*pressure/d;vz+=(b.z-q.z)*pressure/d
    }
    const desired=min(.86,hypot(vx,vz))
    const turn=desired>.04?arc(atan2(vz,vx)-b.heading):b.mode==='feed'?arc(b.feedAngle-b.heading):0
    b.heading=arc(b.heading+clamp(turn,-2.36*dt,2.36*dt))
    b.speed=mix(b.speed,desired*max(0,cos(turn)),1-exp(-4.2*dt))
    const x=b.x+dt*b.speed*cos(b.heading),z=b.z+dt*b.speed*sin(b.heading)
    if(water(x,z) && !danger(x,z,alerts)){
      b.x=x;b.z=z
    }else{
      b.speed=0
      if(b.mode==='swim')action(b,'look',rand(.25,.55))
    }
    b.y=surface(b.x,b.z)+.037
  }
  // A recovering reach first attracts a single pair. Even a fully restored
  // pool has staggered arrivals, and a dry or unsafe pool still blocks landing.
  function advance(dt,alerts,limit){
    if(flock.length<limit && clock>=nextPair){
      const end=hydro.logged?flock.length+2:limit
      for(let id=flock.length;id<end;id++)flock.push({
        id,mode:'away',age:0,duration:(hydro.logged?id%2:id)*.33,
        x:-1.8+id*.82,y:9+id*.38,z:-37-id,
        speed:0,heading:PI/2,yaw:0,tip:0,scan:0,flick:-2,nextFlick:0,alarm:false
      })
      if(hydro.logged)nextPair=clock+30
    }
    clock+=dt
    const alert=flock.find(b=>afloatHere(b) && danger(b.x,b.z,alerts))
    for(const b of flock){
      b.age+=dt
      if(b.mode==='away'){
        if(b.id<limit && b.age>=b.duration)launch(b,alerts,false)
      }else if(airborne(b))fly(b,alerts)
      else if(alert && (distance(alert,b)<6.5 || danger(b.x,b.z,alerts)))launch(b,alerts,true)
      else afloat(dt,b,alerts)
      if(clock>b.nextFlick){
        b.flick=clock;b.nextFlick=clock+rand(.73,2.9)
        b.scan=rand(-1.04,1.04)
      }
      b.yaw=mix(b.yaw,b.scan,1-exp(-12*dt))
    }
  }
  function wake(b,feeding){
    const c=cos(b.heading),s=sin(b.heading),swim=b.speed>.06
    for(let i=0;i<5;i++){
      const f=((clock*(feeding?2.45:swim?2:1.04)+b.id*.47+i)%5)/5
      const r=.074+f*(feeding?.42:swim?.63:.36)
      const lag=feeding?-.21:f*b.speed*1.72
      const x=b.x-lag*c,z=b.z-lag*s
      if(hydro.depth(x,z)<.06)continue
      pose.position.set(x,surface(x,z)+.023,z)
      pose.rotation.set(0,-b.heading,0)
      pose.scale.set(r*(swim?.81:1),1,r)
      pose.updateMatrix()
      ripple.setMatrixAt(ripple.count,pose.matrix)
      ripple.setColorAt(ripple.count++,tint.setHex(0xc3ebd8).multiplyScalar((1-f)*(swim||feeding?.85:.37)))
    }
  }
  function draw(){
    ripple.count=0
    for(const b of flock){
      const {body,head}=models[b.id]
      body.visible=b.mode!=='away'
      if(!body.visible)continue
      const flight=airborne(b),feed=b.mode==='feed'
      const f=clamp(b.age/b.duration)
      const flap=sin(wingClock*35+b.id*2.35)
      const spread=flight?(b.mode==='exit'?1:1-ease((f-.91)/.09))*(.91+.09*cos(f*TAU)):0
      const dip=feed?ease(f/.24)*ease((1-f)/.19)*ease(1-abs(arc(b.heading-b.feedAngle))):0
      const tip=dip*min(b.tip,ease((hydro.depth(b.x,b.z)-.205)/.185))
      const nod=b.mode==='nod'?.24*sin(b.age*9):0
      const flick=.19*exp(-((clock-b.flick-.085)**2)/.003)
      const roll=flight?.145*sin(TAU*f):.025*sin(4*clock+b.id)
      const tilt=flight?.19+.19*exp(-((f-.92)**2)/.012):.027*sin(clock*4.4+b.id)-.23*dip-1.11*tip
      body.position.set(b.x,b.y+(flight?.022*flap:.008*sin(clock*4+b.id))-.014*dip,b.z)
      body.rotation.set(roll,-b.heading,tilt)
      body.morphTargetInfluences[0]=spread*(.5+.5*flap)
      body.morphTargetInfluences[1]=spread-body.morphTargetInfluences[0]
      head.position.set(.116,.046+(b.mode==='look'?.025:0)-.02*dip,0)
      head.rotation.set(0,flight?0:(1-dip)*b.yaw*(b.mode==='look'?1:.52),
        flight?-.64:nod+flick-.89*dip+.44*tip+.044*sin(clock*6+b.id))
      if(!flight)wake(b,feed)
    }
    ripple.instanceMatrix.needsUpdate=true
    if(ripple.instanceColor)ripple.instanceColor.needsUpdate=true
  }
  function update(dt,stage,threats=[]){
    if(stage<1)return
    const recovery=hydro.habitatRecovery??0
    const limit=!hydro.logged?6:recovery<.12?0:stage<2||recovery<.45?2:recovery<.75?4:6
    if(!limit&&!flock.length)return
    wingClock+=min(dt,.065)
    const steps=max(1,Math.ceil(dt/.072))
    for(let j=0;j<steps;j++)advance(dt/steps,threats,limit)
    draw()
  }
  function watch(){
    const b=flock.find(q=>q.mode!=='away')
    if(!b)return null
    const labels={swim:'Paddling',look:'Keeping watch',rest:'Resting',nod:'Head bobbing',
      feed:b.tip>.65?'Tipping up':'Dabbling',
      exit:'Leaving the wetland',flight:b.age>.78*b.duration?'Landing':b.alarm?'Taking flight':'Flying in'}
    return {x:b.x,y:b.y,z:b.z,airborne:airborne(b),alarm:b.alarm,activity:labels[b.mode]}
  }
  function state(){return {seed,clock,wingClock,nextPair,flock:flock.map(b=>({...b}))}}
  function restore(saved){
    if(!saved)return
    seed=saved.seed;clock=saved.clock;wingClock=saved.wingClock??clock;nextPair=saved.nextPair??0
    flock=saved.flock.map(b=>({...b}))
    for(const m of models)m.body.visible=false
    draw()
  }
  return {update,watch,state,restore,get settled(){return flock.reduce((n,b)=>n+Number(afloatHere(b)),0)}}
}
