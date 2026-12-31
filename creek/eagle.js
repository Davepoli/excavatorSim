import {surfaceLayer} from './waterline.js'
import * as T from 'three'
import {east,south} from './foodWeb.js'
import { channel } from './hydro.js'

const {sin,cos,atan2,abs,min,max,hypot,PI}=Math, TAU=2*PI
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const clamp=(v,a=0,b=1)=>max(a,min(v,b))
const smooth=t=>(t=clamp(t),t*t*(3-2*t))
const mix=(a,b,t)=>a+(b-a)*t
const C=(hex,gain=1)=>new T.Color(hex).multiplyScalar(gain)
const plumage=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.82})

// The bird faces local +X. Each animated part is one indexed mesh, including
// the individual blades of the flight feathers and the scales on the feet.
class Shape {
  points=[]; colors=[]; triangles=[]
  point(p,c){
    this.points.push(p.x,p.y,p.z)
    this.colors.push(c.r,c.g,c.b)
    return this.points.length/3-1
  }
  grid(n,m,fn) {
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      const k=fn(i/n,j/m)
      if(i&&j)this.triangles.push(k-m-2,k-m-1,k,k-m-2,k,k-1)
    }
  }
  oval(x,y,z,l,h,w,color,tilt=0,n=12){
    this.grid(n/2,n,(u,v)=>{
      const a=u*PI,b=v*TAU
      const dx=l*cos(a),dy=h*sin(a)*cos(b)
      return this.point(V(x+dx*cos(tilt)-dy*sin(tilt),y+dy*cos(tilt)+dx*sin(tilt),z+w*sin(a)*sin(b)),
        C(color,.94+.15*cos(b)*sin(a)+.045*sin(11*b+19*a)))
    })
  }
  rod(start,end,r,s,color,n=7) {
    const axis=end.clone().sub(start).normalize()
    const right=V(0,0,1).cross(axis).normalize()
    if(right.length()<.1)right.set(1,0,0)
    const up=axis.clone().cross(right)
    this.grid(1,n,(u,v)=>{
      const w=mix(r,s,u)
      return this.point(start.clone().lerp(end,u).addScaledVector(right,w*cos(v*TAU))
        .addScaledVector(up,w*sin(v*TAU)),C(color,.96+.14*sin(v*TAU)))
    })
  }
  quill(a,b,w,color,camber=.007){
    const across=V(b.z-a.z,0,a.x-b.x).normalize()
    this.grid(6,2,(t,u)=>{
      const p=a.clone().lerp(b,t)
      const span=.12+.88*Math.pow(max(0,sin(PI*t)),.36)
      p.addScaledVector(across,(u-.5)*w*span)
      p.y+=sin(PI*t)*camber*(u===.5?1:.4)
      return this.point(p,C(color,(.84+.3*u)*(1-.24*t)))
    })
  }
  build(parent,name) {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setIndex(this.triangles);g.computeVertexNormals()
    const m=new T.Mesh(g,plumage)
    m.name=name;m.castShadow=true;m.receiveShadow=true
    parent.add(m)
    return m
  }
}

function wingGeometry(root){
  const b=new Shape()
  // Broad arm-wing with layered secondaries and a slotted, splayed hand.
  b.oval(.018,.04,.205,.157,.075,.216,0x684735)
  b.grid(13,8,(u,v)=>{
    const x=mix(.16+.03*sin(u*8),-.224+.076*u,v)
    const y=.06+.036*sin(PI*u)+.038*sin(PI*v)-.049*v
    return b.point(V(x,y,.067+.713*u),C(0x543a2c,.88+.17*sin(37*u)))
  })
  for(let i=0;i<15;i++){
    const u=i/14,z=.075+u*.635
    b.quill(V(.03,.065+.035*sin(PI*u),z),V(-.295-.036*sin(PI*u),-.03,z+.028),
      .092,i%2?0x49332c:0x52382e)
  }
  const fingers=[[-.34,.777],[-.335,.849],[-.303,.928],[-.264,1.005],
    [-.195,1.077],[-.103,1.119],[-.008,1.138],[.085,1.112],[.165,1.044],[.21,.945]]
  fingers.forEach(([x,z],i)=>{
    b.quill(V(mix(-.196,.13,i/9),.073,.575+i*.012),
      V(x,.012+.051*sin(PI*i/10),z),i<4?.119:.094,i%2?0x362a23:0x3e3029,.014)
  })
  for(let j=0;j<3;j++)for(let i=0;i<18;i++){
    const f=i/17,z=.062+.692*f,base=.07+.034*sin(PI*f)
    b.quill(V(.17-j*.051,base+.009,z),
      V(.016-j*.095,base-.027*j,z+.065+.07*f),
      .078,[0x735640,0x684833,0x5d4031][j],.012)
  }
  const right=b.build(root,'Right wing')
  const g=right.geometry
  // Morph positions are authored from the extended wing. The elbow and
  // wrist bend separately, allowing the tips to lag behind the shoulder.
  function morph(fn){
    const dst=new Float32Array(b.points.length)
    for(let k=0;k<dst.length;k+=3)
      fn(b.points[k],b.points[k+1],b.points[k+2]).toArray(dst,k)
    const pos=new T.BufferAttribute(dst,3)
    const norm=new T.BufferGeometry()
    norm.setIndex(g.index);norm.setAttribute('position',pos);norm.computeVertexNormals()
    ;(g.morphAttributes.position??=[]).push(pos)
    ;(g.morphAttributes.normal??=[]).push(norm.attributes.normal)
  }
  function beat(x,y,z,angle,bend){
    const a=angle*clamp((z-.045)*4.2),u=max(0,z-.1),w=max(0,z-.6)
    return V(x,y+(u-w)*sin(a)+w*sin(a+bend),min(z,.1)+(u-w)*cos(a)+w*cos(a+bend))
  }
  morph((x,y,z)=>beat(x,y,z,.92,.17))
  morph((x,y,z)=>beat(x,y,z,-.75,-.21))
  morph((x,y,z)=>beat(x,y,z,.49,-1.23))
  morph((x,y,z)=>V(.148-z*.526+x*.28,.076+.45*x-.163*z,
    .058+.62*y+.046*sin(z*PI)-.033*z-.065*x))
  right.updateMorphTargets()
  const left=right.clone();left.name='Left wing';left.scale.z=-1
  root.add(left)
  return [left,right]
}

function makeBird(scene) {
  const root=new T.Group(),body=new T.Group()
  root.name='White-tailed eagle';scene.add(root);root.add(body)
  const torso=new Shape()
  torso.oval(-.031,0,0,.261,.119,.105,0x523628,.092,18)
  torso.oval(.107,.023,0,.136,.114,.115,0x684633,.11,16)
  torso.oval(.177,.059,0,.132,.092,.084,0x8c6441,.45,14)
  for(const s of [-1,1]){
    torso.oval(-.049,-.061,s*.059,.109,.075,.049,0x644632,-.58)
    for(let i=0;i<8;i++){
      const x=.21-i*.016
      torso.quill(V(x,.098,.067*s),V(x-.086,-.013,.09*s),.024,i%2?0x987653:0x7d593a)
    }
  }
  torso.build(body,'Mantle')
  const skull=new Shape()
  skull.oval(.017,.018,0,.093,.076,.073,0xb89c73,.09,18)
  skull.oval(.04,.023,0,.079,.062,.066,0xc1ac88,.1,14)
  for(const s of [-1,1]){
    skull.oval(.051,.031,s*.062,.022,.018,.009,0x372319)
    skull.oval(.054,.031,s*.068,.013,.012,.007,0xf5c963)
    skull.oval(.058,.032,s*.074,.007,.008,.003,0x15120e)
    skull.oval(.061,.036,s*.077,.002,.002,.001,0xffffff)
    skull.oval(.059,.048,s*.059,.039,.011,.014,0xd3be96,-.24)
    skull.oval(.111,.022,s*.022,.006,.003,.003,0x493423)
  }
  // Strong golden hooked bill, dark gape and lighter cere.
  skull.oval(.113,-.012,0,.054,.014,.025,0xd17c0f)
  skull.oval(.125,-.002,0,.053,.005,.028,0x51341a)
  skull.oval(.118,.014,0,.059,.022,.03,0xffbb27,-.11)
  skull.rod(V(.155,.016,0),V(.174,-.005,0),.018,.012,0xffbe28,11)
  skull.rod(V(.174,-.005,0),V(.168,-.034,0),.013,.002,0xe79511,11)
  const head=skull.build(body,'Head');head.position.set(.224,.083,0)
  const tailShape=new Shape()
  for(let i=-6;i<=6;i++){
    const f=i/6
    tailShape.quill(V(-.125,.017,.041*f),V(-.486+.085*abs(f),-.069,.164*f),
      .052,i%2?0xfff9e6:0xeee7d6)
  }
  const tail=tailShape.build(body,'White wedge tail')
  const wings=wingGeometry(body)
  const claws=new Shape()
  for(const s of [-1,1]){
    const z=.059*s
    claws.rod(V(-.042,0,z),V(.008,-.15,z),.018,.012,0xde981e)
    for(const side of [-1,0,1,2]){
      const rear=side===2
      const toe=V(rear?-.046:side?.062:.077,-.16,z+(rear?0:side*.033))
      const tip=toe.clone().add(V(rear?-.013:.013,-.012,0))
      claws.rod(V(.007,-.15,z),toe,.012,.008,0xeaa518)
      claws.rod(toe,tip,.008,.006,0x281e17)
      claws.rod(tip,toe.clone().add(V(0,-.042,0)),.006,.001,0x251e19)
    }
  }
  const feet=claws.build(root,'Talons')
  const prey=new Shape()
  prey.oval(0,0,0,.204,.056,.042,0xb0b79b,0,14)
  prey.oval(.003,.022,0,.19,.037,.039,0x62715b)
  for(const s of [-1,1]){
    prey.oval(.15,.012,s*.029,.008,.008,.005,0x171715)
    prey.oval(-.222,s*.028,0,.082,.021,.007,0x727963,-s*.54)
  }
  const fish=prey.build(scene,'River fish')
  const splash=new T.Mesh(new T.RingGeometry(.9,1,32),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,opacity:0,color:0xdaefef,side:T.DoubleSide
  }))
  splash.layers.set(surfaceLayer)
  splash.rotation.x=-PI/2;splash.renderOrder=5;scene.add(splash)
  return {root,body,head,tail,wings,feet,fish,splash}
}

// A side branch gives the bird a clear launch lane over the channel. The
// perch is attached to a real trunk, never a fixed point in empty space.
function perchFor(tree) {
  const x=tree.a.x,z=tree.a.z,h=tree.length
  const side=Math.sign(x-channel(z))
  const end=V(x-side*min(.32*h+.39,abs(x-channel(z))-.43),tree.a.y+h*.68,z+.21)
  const socket=V(x,tree.a.y+h*.481,z)
  return {id:tree.id,side,socket,end,feet:end.clone().add(V(0,.27,0))}
}

function addBough(p,scene){
  const g=new Shape()
  const joint=p.socket.clone().lerp(p.end,.68).add(V(0,.18,0))
  g.rod(p.socket,joint,.079,.049,0x64513c)
  g.rod(joint,p.end,.051,.035,0x594734)
  g.rod(p.end,p.end.clone().add(V(-p.side*.28,.016,.047)),.036,.013,0x685039)
  g.rod(joint,joint.clone().add(V(-p.side*.41,.24,.1)),.025,.008,0x67523c)
  const m=g.build(scene,'Fishing perch')
  m.frustumCulled=false
  return m
}

export function makeEagle(scene,hydro,timberSim) {
  const bird=makeBird(scene),position=bird.root.position
  const trees=timberSim.byId
  const surface=(x,z)=>hydro.ground(x,z)+hydro.depth(x,z)
  const sites=[]
  const lookup=id=>sites.find(p=>p.id===id)
  let treeCount=-1
  function findPerches(){
    if(treeCount===trees.size)return
    treeCount=trees.size
    for(const tree of trees.values()){
      const x=tree.a.x,z=tree.a.z
      // Mature alder and willow saplings are registered in Timber after the
      // initial forest. They open up new fishing perches along flooded banks.
      if(tree.kind!=='tree'||tree.species==='pine'||tree.length<(hydro.logged?2.9:4)||tree.length>9.2||
          abs(z)>(hydro.logged?24:17)||abs(z)<5||abs(x-channel(z))>(hydro.logged?8:5.2)||
          tree.state!=='rooted'||lookup(tree.id))continue
      const site=perchFor(tree)
      site.tree=tree;site.branch=addBough(site,scene)
      sites.push(site)
    }
  }
  const open=p=>p&&p.tree.state==='rooted'&&!p.tree.notch
  let s={seed:90528,clock:0,t:0,turn:0,roll:0,heading:PI/2,pitch:0,
    mode:'rest',perch:null,duration:7,waypoints:[],strike:null,grip:false,hit:false,
    wing:0,spread:0,fishTime:0,glance:0,look:0,nextLook:0,splashTime:-5,activity:'Watching the creek'}
  const random=(a,b)=>{
    s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0
    return mix(a,b,s.seed/4294967296)
  }
  const diff=(a,b)=>atan2(sin(a-b),cos(a-b))
  const threatsNear=(point,threats,margin=2.3)=>threats.some(q=>
    hypot(q.x-point.x,q.z-point.z)<margin+(q.radius||0)&&point.y<surface(q.x,q.z)+8)
  const tangent=V(),ahead=V()
  let route
  function newRoute(mode,points,seconds,target=null,strike=null){
    s.mode=mode;s.t=0;s.duration=seconds;s.perch=target?.id??null
    s.waypoints=points.map(p=>p.toArray())
    s.strike=strike;s.hit=false
    route=new T.CatmullRomCurve3(points.map(p=>p.clone()))
  }
  function wait(p){
    position.copy(p.feet)
    s.perch=p.id;s.mode='rest';s.t=0;s.waypoints=[];s.strike=null
    s.duration=random(6.8,15.2)+(s.grip?6:0)
    s.fishTime=s.grip?random(4.5,6.7):0
    s.nextLook=s.clock
  }
  function choose(threats,fromZ){
    let best,score=-Infinity
    for(const p of sites){
      if(!open(p)||p.id===s.perch||threatsNear(p.end,threats,3.8))continue
      const dz=abs(fromZ-p.end.z)
      const weight=random(0,6)-abs(dz-22)*.28+(fromZ*p.end.z<0?8:0)
      if(weight>score){best=p;score=weight}
    }
    return best
  }
  function over(z,y,dx=0){
    const x=channel(z)+dx
    return V(x,surface(x,z)+y,z)
  }
  function hunt(dest,threats){
    const from=position.z,to=dest.end.z,span=to-from,sign=Math.sign(span)
    const web=hydro.foodWeb
    if(abs(span)<12||web&&(s.clock<(s.nextCatch||0)||web.fish.length<9))return false
    const shoal=web?.fish.filter(f=>{
      const z=south(f.i),u=(z-from)/span
      return !web.fry(f)&&u>.32&&u<.68&&abs(east(f.i)-channel(z))<1.15&&web.clarity[f.i]>.42
    })
    if(web&&!shoal.length)return false
    // Choose a clear, submerged approach. A new dam can invalidate an
    // otherwise good fishing run even after take-off.
    let target=null
    for(let i=0;i<16&&!target;i++){
      const prey=web&&shoal[Math.floor(random(0,shoal.length))]
      const z=prey?south(prey.i):from+span*random(.39,.61),dx=prey?east(prey.i)-channel(z):random(-.58,.58)
      const mark=over(z,.292,dx)
      if(hydro.iced?.(mark.x,z)||hydro.depth(mark.x,z)<.255||threatsNear(mark,threats,3.8))continue
      let clear=true
      for(const d of [-2.4,-1.2,0,1.2,2.4]){
        const pt=over(z+d,.33,dx)
        if(hydro.iced?.(pt.x,pt.z)||hydro.depth(pt.x,pt.z)<.105||threatsNear(pt,threats))clear=false
        for(const t of timberSim.dynamic||[]){
          if(t.state==='held')continue
          const a=t.a,b=t.b
          const u=clamp(((pt.x-a.x)*(b.x-a.x)+(pt.z-a.z)*(b.z-a.z))/max(.001,(a.x-b.x)**2+(a.z-b.z)**2))
          if(hypot(pt.x-mix(a.x,b.x,u),pt.z-mix(a.z,b.z,u))<1.26&&mix(a.y,b.y,u)>pt.y-.46)clear=false
        }
      }
      if(clear)target=mark
    }
    if(!target)return false
    const points=[position,over(from+span*.074,position.y+.22),
      over(mix(from,target.z,.6),1.37),over(target.z-sign*1.52,.47,target.x-channel(target.z)),target,
      over(target.z+sign*1.67,.51,target.x-channel(target.z)),over(mix(target.z,to,.53),2.08),
      over(to-span*.093,dest.feet.y-.41),dest.feet]
    if(points.some(p=>threatsNear(p,threats,.7)))return false
    newRoute('hunt',points,abs(span)/7.6+1.23,dest,target.toArray())
    return true
  }
  function ascend(scared){
    const z=clamp(position.z,-17,17),sign=z>0?-1:1
    const lift=max(4,position.y+1.8)
    const points=[position,over(z+sign*2.35,lift),over(z*.41,max(lift+3,10)),
      over(sign*6.2,16),V(1,21,sign*10),V(6,24,sign*7)]
    if(position.y>14)points.splice(1,3,V(3,22,sign*4))
    newRoute(scared?'escape':'climb',points,scared?4.7:5.8)
  }
  function circle(){
    const a=atan2(position.z,position.x)
    const points=[position],turns=random(0,1)<.25?2:1,sign=position.z>0?-1:1
    for(let k=1;k<=turns*14;k++){
      const theta=a+sign*TAU*k/14
      points.push(V(cos(theta)*10.4,25+sin(theta)*.87+sin(k*.54),sin(theta)*11.3))
    }
    newRoute('soar',points,turns*random(9.3,12.4))
  }
  function returnTo(p){
    const sign=Math.sign(p.feet.z)
    newRoute('return',[position,V(1.7,21,-sign*8.6),over(-sign*6.5,14),over(0,8),
      over(p.feet.z*.67,p.feet.y+.27),p.feet],5.45,p)
  }
  function next(stage,threats){
    if(s.mode==='rest'){
      const dest=choose(threats,position.z)
      const canFish=!hydro.logged||(stage>=2 && hydro.habitatRecovery>=.55 && s.clock>=30)
      if(canFish&&dest&&random(0,1)<(stage>=1?.88:.54)&&hunt(dest,threats))return
      ascend(false)
    }else if(s.mode==='climb'||s.mode==='escape'||s.mode==='arrive')circle()
    else if(s.mode==='soar'){
      const dest=choose(threats,position.z)
      if(dest)returnTo(dest)
      else circle()
    }else{
      const p=lookup(s.perch)
      if(open(p))wait(p)
      else ascend(true)
    }
  }
  const roosting=()=>hydro.climate?.solar?.day<.38
  function step(dt,stage,threats){
    s.t+=dt;s.clock+=dt
    const site=lookup(s.perch)
    if(s.mode==='rest'){
      if(!open(site)||threatsNear(position,threats,3.55)){
        ascend(true)
        return
      }
      if(s.t>=s.fishTime)s.grip=false
      // Finish the current flight or meal. Rest on a live perch until
      // first light, but still flee a machine or a falling tree.
      if(roosting()&&!s.grip)s.t=min(s.t,s.duration-.65)
      const face=site.side>0?PI:0
      s.heading+=diff(face,s.heading)*min(1,dt*1.65)
      s.roll*=Math.exp(-5*dt);s.pitch*=Math.exp(-5*dt)
      if(s.clock>=s.nextLook){s.glance=random(-.83,.83);s.nextLook=s.clock+random(.65,2.65)}
      s.look+=min(1,dt*13)*(s.glance-s.look)
    }else{
      const u=clamp(s.t/s.duration)
      const landing=s.mode==='hunt'||s.mode==='return'
      if(landing&&(!open(site)||threatsNear(position,threats,1.85))){
        ascend(true)
        return
      }
      // A take-off accelerates from the branch. A landing flares and slows.
      const f=s.mode==='hunt'?mix(u,smooth(u),.64):
        s.mode==='return'?u*(1.55-.55*u):
        s.mode==='soar'?u:u*(.54+.46*u)
      route.getPointAt(f,position)
      route.getTangentAt(f,tangent)
      route.getTangentAt(min(1,f+.046),ahead)
      const heading=atan2(tangent.z,tangent.x)
      s.heading+=diff(heading,s.heading)*min(1,dt*10)
      s.pitch+=dt*6*(clamp(tangent.y*.68,-.46,.55)-s.pitch)
      const bank=clamp(diff(atan2(ahead.z,ahead.x),heading)*1.61,-.58,.58)
      s.roll+=dt*5.7*(bank-s.roll)
      position.y=max(position.y,surface(position.x,position.z)+.284)
      if(s.mode==='hunt'&&!s.hit){
        const [x,,z]=s.strike
        if(abs(position.z-z)<.32||(position.z-z)*Math.sign(site.feet.z-z)>0){
          s.hit=true
          const depth=hydro.depth(x,z)
          if(!hydro.iced?.(x,z)&&depth>.16&&abs(position.y-surface(x,z))<.55){
            const web=hydro.foodWeb
            s.grip=random(0,1)<(stage>=1?.91:.75)&&(!web||web.take(web.nearby(x,z,1.25,true)))
            if(web&&s.grip)s.nextCatch=s.clock+205+random(0,145)
            s.splashTime=s.clock
            bird.splash.position.set(x,surface(x,z)+.045,z)
          }
        }
      }
    }
    const progress=s.t/s.duration
    const spread=s.mode==='rest'?smooth((s.t-s.duration+.48)/.48):
      s.mode==='hunt'||s.mode==='return'?smooth((1-progress)*11):1
    s.spread+=min(1,dt*9)*(spread-s.spread)
    s.wing+=dt*TAU*(s.grip?2.45:2.16)
    if(s.t>=s.duration)next(stage,threats)
  }
  function animate(){
    const {wings,body,head,tail,feet,fish,splash,root}=bird
    const perch=s.mode==='rest',hunt=s.mode==='hunt',u=clamp(s.t/s.duration)
    const land=(hunt||s.mode==='return')?smooth((u-.83)/.17):0
    const altitude=position.y-surface(position.x,position.z)
    const low=hunt?smooth((1.45-altitude)/1.14):0
    const spread=clamp(s.spread)
    const power=s.mode==='soar'?smooth((cos(s.clock*1.1)-.79)*4.76):
      s.mode==='return'?land:hunt?max(land,1-smooth(u*4),smooth((u-.48)*7)):1
    const stroke=sin(s.wing)*power*(1-low)
    const fold=clamp(-cos(s.wing)*power*.39)*(1-low)
    const lift=max(0,stroke)*(1-fold)+(.21+low*.54)*(1-power*(1-low))
    const dip=max(0,-stroke)*(1-fold)
    for(const wing of wings){
      const blend=wing.morphTargetInfluences
      blend[0]=lift*spread;blend[1]=dip*spread
      blend[2]=fold*spread;blend[3]=1-spread
    }
    const lean=perch?.85-.24*spread:land*.81+s.pitch*(1-land)
    const peck=perch&&s.grip?smooth(.66+.65*cos(s.clock*3.2)):0
    root.rotation.y=-s.heading
    body.rotation.order='XYZ';body.rotation.z=lean-peck*.92;body.rotation.x=s.roll*(1-low)
    body.position.y=.006*sin(4*s.clock)-.023*stroke-.104*peck
    head.rotation.z=perch?-.89-.15*sin(s.clock*1.42)-.62*peck:-lean*.7-.21*Number(hunt&&!s.hit)
    head.rotation.y=perch?s.look*.86*(1-peck)+.09*sin(s.clock*4.2):.09*sin(2.4*s.clock)
    tail.scale.z=.53+.43*spread+.47*land+.22*low
    tail.rotation.z=.14*land+.07*sin(2*s.clock)+.09*stroke
    const reach=max(1-spread,low,land,s.grip?.94:0)
    feet.rotation.z=-1.24*(1-reach)
    feet.position.set(.085*low,perch?-.075:-.089-.053*low,0)
    fish.visible=s.grip
    if(s.grip){
      fish.position.copy(position)
      fish.position.x+=cos(s.heading)*(.092*low+.022)
      fish.position.z+=sin(s.heading)*(.092*low+.022)
      fish.position.y-=perch?.201:.244+.06*low
      fish.rotation.set(.28*sin(17*s.clock),-s.heading,.18*cos(15*s.clock))
      fish.scale.setScalar(perch?clamp((s.fishTime-s.t)*.37,.16,1):1)
    }else if(!hydro.foodWeb&&hunt&&!s.hit&&hypot(position.x-s.strike[0],position.z-s.strike[2])<5){
      const [x,,z]=s.strike
      fish.visible=true
      fish.position.set(x,surface(x,z)-.069,z)
      fish.rotation.set(0,PI/2+.18*sin(s.clock*14),0)
      fish.scale.setScalar(1)
    }
    const age=s.clock-s.splashTime
    splash.visible=age>=0&&age<1.6
    splash.scale.setScalar(.12+age*.64)
    splash.material.opacity=.66*(1-age/1.6)
    s.activity=perch?(s.grip?'Feeding on fish':roosting()?'Roosting':'Watching the creek'):
      s.mode==='arrive'?'Flying into the valley':
      s.mode==='escape'?'Flying to safety':s.mode==='soar'?'Soaring above the valley':
      s.mode==='return'?'Returning to perch':s.mode==='climb'?'Climbing':
      s.grip?'Carrying a fish':s.hit?'Lifting away':low>.3?'Fishing':'Gliding over water'
  }
  function update(dt,stage=0,threats=[]){
    if(s.mode==='away'){
      if(roosting() || stage<2 || !(hydro.habitatRecovery>=.35)){
        bird.root.visible=bird.fish.visible=bird.splash.visible=false
        return
      }
      // Glide in over the valley rim. The new bird may still need to wait
      // for a tree to grow before it can have a perch or go fishing.
      position.set(-13,26,-43)
      s.spread=1
      newRoute('arrive',[position,V(-10,25,-30),V(-4,24,-19),V(6,24,-7)],6.4)
    }
    bird.root.visible=true
    if(hydro.logged)findPerches()
    for(const p of sites)p.branch.visible=p.tree.state==='rooted'
    const n=max(1,Math.ceil(dt*40))
    if(dt>0)for(let i=0;i<n;i++)step(dt/n,stage,threats)
    animate()
  }
  function state(){
    return {...s,waypoints:s.waypoints.map(a=>[...a]),strike:s.strike?.slice()||null,
      position:position.toArray(),splash:bird.splash.position.toArray()}
  }
  function restore(saved){
    if(!saved)return
    s={...saved}
    position.fromArray(saved.position)
    bird.splash.position.fromArray(saved.splash)
    route=s.waypoints.length?new T.CatmullRomCurve3(s.waypoints.map(a=>V(...a))):null
    update(0)
  }
  function watch(){
    if(s.mode==='away')return null
    return {x:position.x,y:position.y,z:position.z,caught:s.grip,activity:s.activity,heading:s.heading,perched:s.mode==='rest'}
  }
  if(!hydro.logged)findPerches()
  const first=sites.find(p=>open(p)&&p.side===1&&p.end.z>10)||sites.find(open)
  if(hydro.logged)s.mode='away'
  else if(first){
    wait(first)
    s.heading=first.side>0?PI:0
    s.duration=6.7
  }else{
    position.set(6,24,7);s.spread=1
    circle()
  }
  update(0)
  return {update,state,restore,watch}
}
