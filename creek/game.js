import * as T from 'three'
import {Hydro} from './hydro.js'
import {makeForest} from './forest.js'
import {makeEcology} from './ecology.js'
import {buildWorld} from './world.js'
import {operator} from './operator.js'
import {makeRadar,makeSound,$} from './hud.js'

const V=T.Vector3, clamp=T.MathUtils.clamp
const canvas=$('view'),scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.065,340)
const ctx=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'})
if(!ctx){
  $('loading').querySelector('span').textContent='WebGL 2 is unavailable. Open in a browser with hardware acceleration.'
  throw Error('WebGL 2 unavailable')
}
const renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:true})
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02
const sim=new Hydro(),world=buildWorld(scene,renderer,sim)
const forest=makeForest(scene,sim),eco=makeEcology(scene,sim)
world.blocked=forest.blocked
let toastTimer
function toast(text,ms=2400){
  $('toast').textContent=text;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').textContent='',ms)
}
const keys=new Set(),op=operator(scene,sim,world,toast,keys)
const radar=makeRadar(sim,op),sound=makeSound()
let angle=-.51,elev=.345,radius=15.6,mode=0,zoom=21,cabYaw=0,cabPitch=-.31
let tick=0,time=0,rate=1,frame=0,dtAccum=0,last=0,refresh=true,won=false
let guide=false,index=0,paused=false,area=0,stage=0,ready=false
const channelSites=[-2,-1,0,1,2].map(x=>[x,0])
const sources=[-3.1,-5.7,-8.4,3.2,5.9].map(z=>[-2.8,z])
const ray=new T.Raycaster(),ndc=new T.Vector2(),cursor={x:0,y:0,show:false}
const size=()=>innerWidth/innerHeight
function layout(){
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.7,Math.sqrt(2350000/(innerWidth*innerHeight))))
  renderer.setSize(innerWidth,innerHeight,false);camera.aspect=size()
  refresh=true
}
layout();addEventListener('resize',layout)
function setCamera(){
  const p=op.root.position
  const factor=clamp(1.33/size(),1,2.25)
  if(mode===1){
    camera.position.copy(op.house.localToWorld(new V(1.094,2.8,.89)))
    const v=new V(Math.cos(cabYaw)*Math.cos(cabPitch),Math.sin(cabPitch),-Math.sin(cabYaw)*Math.cos(cabPitch))
    v.transformDirection(op.house.matrixWorld)
    camera.lookAt(v.add(camera.position));camera.fov=73
  }else if(mode===2){
    const focus=new V(p.x+3.45,p.y-.35,p.z-1.6)
    camera.position.copy(focus).add(new V(0,zoom*factor,zoom*.28))
    camera.lookAt(focus);camera.fov=53
  }else{
    const focus=new V(p.x+Math.cos(op.yaw)*3.34,p.y+1.87,p.z-Math.sin(op.yaw)*3.34)
    const dist=radius*Math.min(1.09,factor)
    camera.position.set(focus.x+Math.sin(angle)*Math.cos(elev)*dist,focus.y+Math.sin(elev)*dist,focus.z+Math.cos(angle)*Math.cos(elev)*dist)
    camera.position.y=Math.max(camera.position.y,sim.ground(camera.position.x,camera.position.z)+1.08)
    camera.lookAt(focus);camera.fov=2*Math.atan(Math.tan(43*Math.PI/360)*Math.max(1,1.32/size()))*180/Math.PI
  }
  camera.updateProjectionMatrix();camera.updateMatrixWorld()
}
function view(n){
  mode=(n+3)%3;refresh=true;cursor.show=false
  if(mode===1){cabYaw=.238;cabPitch=-.31}
  toast(['Orbit camera','Cab camera','Survey camera'][mode],1300)
}
function hit(x,y){
  ndc.set(2*x/innerWidth-1,1-2*y/innerHeight)
  ray.setFromCamera(ndc,camera)
  const {origin,direction}=ray.ray
  let prev=0
  for(let t=.05;t<90;t+=.165){
    const a=origin.x+direction.x*t,b=origin.z+direction.z*t
    if(Math.max(Math.abs(a),Math.abs(b))>45)continue
    if(origin.y+direction.y*t<sim.ground(a,b)+sim.depth(a,b)){
      let hi=t,lo=prev
      for(let j=0;j<7;j++){
        const k=(hi+lo)/2,x=origin.x+direction.x*k,z=origin.z+direction.z*k
        if(origin.y+direction.y*k<sim.ground(x,z)+sim.depth(x,z))hi=k;else lo=k
      }
      return origin.clone().addScaledVector(direction,hi)
    }
    prev=t
  }
}
function ring(r,color){
  const g=new T.Mesh(new T.RingGeometry(r-.044,r,72),new T.MeshBasicMaterial({color,toneMapped:false,transparent:true,opacity:.91,depthWrite:false,depthTest:false,side:T.DoubleSide}))
  g.rotation.x=-Math.PI*.5;g.visible=false;g.renderOrder=10;scene.add(g);return g
}
const aim=ring(.69,0xffd26b),markers=channelSites.map(()=>ring(.43,0xffc042)),borrow=ring(.87,0x93f1c8)
function marker(mesh,x,z){mesh.visible=true;mesh.position.set(x,sim.ground(x,z)+sim.depth(x,z)+.075,z)}
function refreshAim(){
  aim.visible=borrow.visible=false;markers.forEach(m=>m.visible=false)
  if(guide){
    markers.forEach((g,i)=>{
      if(i<index)return
      const [x,z]=channelSites[i];marker(g,x,z)
      g.material.opacity=op.load&&i===index?.96:.32
    })
    if(!op.load&&index<5)marker(borrow,...sources[index])
  }
  if(op.task){marker(aim,op.task.x,op.task.z);aim.material.color.setHex(0xffc042);return}
  if(!cursor.show||paused)return
  const point=hit(cursor.x,cursor.y)
  if(point&&point.distanceTo(op.root.position)<15){
    marker(aim,point.x,point.z)
    aim.material.color.setHex(op.check(point.x,point.z)?0xf28269:op.load?0xffbe41:0xfaf8da)
    aim.material.opacity=.85
  }
}
function act(x,z){
  if(op.task)return
  if(guide&&index<5){
    const [tx,tz]=op.load?channelSites[index]:sources[index]
    if(Math.hypot(x-tx,z-tz)<(op.load?1.32:1.55)){x=tx;z=tz}
  }
  op.command(x,z)
}
function assist(){
  if(guide&&index<5)act(...(op.load?channelSites[index]:sources[index]))
  else{
    const q=op.tip.getWorldPosition(new V())
    act(q.x,q.z)
  }
}
function startGuide(){
  guide=!guide
  if(guide&&index===5)index=0
  $('guide').classList.toggle('on',guide)
  if(guide){zoom=23;view(2);toast('Starter dam · five loads across the creek',2400)}
  else{view(0);$('prompt').textContent=''}
}
const touch=new Map()
let drag,span
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  touch.set(e.pointerId,[e.clientX,e.clientY])
  drag={x:e.clientX,y:e.clientY,moved:e.button!==0||touch.size>1}
  if(touch.size>1)span=distance()
}
const distance=()=>Math.hypot(...[0,1].map(i=>[...touch.values()][0][i]-[...touch.values()][1][i]))
function magnify(f){
  if(mode===2)zoom=clamp(zoom*f,9,47)
  else if(mode===0)radius=clamp(radius*f,5.9,31)
  else cabPitch=clamp(cabPitch+(1-f)*.5,-1.23,.54)
  refresh=true
}
canvas.onpointermove=e=>{
  const x=e.clientX,y=e.clientY
  Object.assign(cursor,{x,y,show:e.pointerType==='mouse'&&!drag})
  if(!drag||!touch.has(e.pointerId))return
  touch.set(e.pointerId,[x,y])
  if(touch.size>1){let d=distance();magnify(span/d);span=d;return}
  const dx=x-drag.x,dy=y-drag.y
  if(!drag.moved&&Math.hypot(dx,dy)<5)return
  canvas.classList.add('pan')
  drag={x,y,moved:true}
  if(mode===1){cabYaw+=dx*.004;cabPitch=clamp(cabPitch+dy*.004,-1.23,.54)}
  else if(mode===2){magnify(Math.exp(dy*.006))}
  else{angle-=dx*.006;elev=clamp(elev+dy*.005,.035,1.46)}
  refresh=true
}
canvas.onpointerleave=()=>cursor.show=false
canvas.onpointerup=e=>{
  if(drag&&!drag.moved&&!paused){
    const pt=hit(e.clientX,e.clientY)
    if(pt)act(pt.x,pt.z)
  }
  canvas.classList.remove('pan')
  drag=null;touch.delete(e.pointerId)
}
canvas.onpointercancel=()=>{touch.clear();drag=null}
canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.0011))},{passive:false})
function cycle(){rate=rate===1?4:rate===4?10:1;$('rate').querySelector('span').textContent=rate+'×';toast('Water and wildlife · '+rate+'×',1200)}
$('rate').onclick=cycle
$('guide').onclick=startGuide
$('cam').onclick=()=>view(mode+1)
$('map').onclick=()=>view(mode===2?0:2)
$('sound').onclick=sound.toggle
$('stop').onclick=()=>panel()
$('help').onclick=()=>panel('help')
const modal=$('panel')
const controls=[
  ['Click or tap ground','Scoop / place soil'],['Drag · scroll or pinch','Orbit · zoom'],['W S · A D','Drive · steer'],['Q E','Swing left / right'],['R F · T G','Boom · stick'],['Y H','Open / curl bucket'],['Space','Work at bucket tip'],['B · Space','Dam guide · next stroke'],['C · V','Cycle view · survey'],['X · M','Time speed · sound'],['Esc · ?','Pause · controls']
]
function panel(page='pause'){
  paused=true;keys.clear();sound.update(false,true)
  const help=page==='help',reset=page==='reset',success=page==='won'
  $('heading').textContent=help?'Operator controls':reset?'Restart level?':success?'Wetland restored':'Simulation paused'
  $('summary').textContent=help?'Click a bank to scoop, then the creek to dump. Or lower the boom with F and curl H through soil. Hold Y to empty the raised bucket. Build a continuous ridge and keep 90 m² flooded for 20 seconds to start regrowth.':reset?'This clears your current valley. A saved game stays available.':success?'The creek has spread into the forest. Waterfowl and beavers have returned and new trees are taking root. Keep shaping the valley or open a channel to see how it drains.':'Create 120 m² of new wetland and bring back the forest. Widen the creek, dam it with excavated soil and watch the floodplain change.'
  const stats=[['Wetland',Math.floor(area)+' m²'],['Soil placed',op.moved.toFixed(1)+' m³'],['Habitat',['Clearing','Waterfowl','Beavers','Regrowth'][stage]]]
  $('details').innerHTML=(help?controls:stats).map(([a,b])=>'<div class="line"><strong>'+a+'</strong><span>'+b+'</span></div>').join('')
  $('resume').textContent=reset?'Restart':success?'Keep playing':'Resume'
  $('resume').onclick=reset?()=>location.reload():resume
  $('controls').textContent=help||reset?'Back':'Controls'
  $('controls').onclick=()=>panel(help||reset?'pause':'help')
  for(const name of ['save','restore','reset'])$(name).style.display=help||reset?'none':''
  $('save').disabled=!!op.task
  $('restore').disabled=!hasSave()
  if(!modal.open)modal.showModal()
}
function resume(){modal.close();last=performance.now();paused=false;refresh=true}
$('dismiss').onclick=resume
modal.oncancel=e=>{e.preventDefault();resume()}
$('reset').onclick=()=>panel('reset')
const slot='blackpine-save-v1'
function hasSave(){try{return !!localStorage.getItem(slot)}catch{return false}}
function encode(a){
  const bytes=new Uint8Array(a.buffer);let result=''
  for(let i=0;i<bytes.length;i+=8192)result+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(result)
}
const arrays=['bed','water','flowX','flowZ','wet','rutDepth','turbidity']
$('save').onclick=()=>{
  try{
    const data={tracks:world.trackState(),machine:op.state(),eco:eco.state(),tick,won,index,arrays:arrays.map(k=>encode(sim[k]))}
    localStorage.setItem(slot,JSON.stringify(data));resume();toast('Valley saved on this device')
  }catch{ $('summary').textContent='Save failed. Allow local storage and check available space.' }
}
$('restore').onclick=()=>{
  try{sessionStorage.setItem(slot,'load');location.reload()}catch{$('summary').textContent='Load unavailable. Allow local storage in this browser.'}
}
try{
  if(sessionStorage.getItem(slot)==='load'){
    sessionStorage.removeItem(slot)
    const data=JSON.parse(localStorage.getItem(slot))
    arrays.forEach((k,i)=>sim[k].set(new Float32Array(Uint8Array.from(atob(data.arrays[i]),c=>c.charCodeAt(0)).buffer)))
    if(data.tracks)world.restoreTracks(data.tracks)
    sim.maxDepth=Math.max(...sim.water);op.restore(data.machine);eco.restore(data.eco);stage=eco.stage;tick=data.tick;won=data.won;index=data.index
    world.sync(true);toast('Valley loaded')
  }
}catch{toast('Saved valley unavailable')}
addEventListener('keydown',e=>{
  if(paused)return
  if(e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
  if(e.repeat)return
  keys.add(e.code)
  switch(e.code){
    case 'Escape':case 'KeyP':e.preventDefault();panel();break
    case 'Slash':panel('help');break
    case 'KeyC':view(mode+1);break
    case 'KeyV':$('map').click();break
    case 'KeyB':startGuide();break
    case 'KeyX':cycle();break
    case 'KeyM':sound.toggle();break
    case 'Space':assist();break
  }
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>keys.clear())
document.addEventListener('visibilitychange',()=>{last=performance.now();keys.clear();if(document.hidden)sound.update(false,true)})
for(const b of document.querySelectorAll('[data-key]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)}
  b.onlostpointercapture=()=>keys.delete(b.dataset.key)
}
function hud(){
  $('area').textContent=Math.floor(area);$('progress').style.width=Math.min(100,area/1.2)+'%'
  $('speed').textContent=(Math.abs(op.speed)*3.6).toFixed(1)
  $('fill').textContent=op.load.toFixed(1);$('amount').style.width=op.load*50+'%'
  $('action').textContent=op.task?(op.task.drop?'Placing':'Digging'):op.load?'Place':'Dig'
  $('objective').textContent=won?'Wetland restored':area>=120?'Allow regrowth':'Restore wetland'
  const minutes=540+Math.floor(tick/30)
  $('clock').textContent=String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
  if(guide){
    const label=(op.task?op.task.drop:op.load)?'Place at the bright gold ring':'Dig at the green ring'
    $('prompt').textContent=op.task?'Moving soil · '+(index+1)+' / 5':label+' · '+(index+1)+' / 5 · or press Space'
  }
  const theta=mode===0?angle:mode===2?0:op.yaw+op.house.rotation.y+cabYaw-Math.PI/2
  radar(theta,frame%10===1 && (area>1||!!op.task||frame<14))
  sound.update(op.active)
}
function step(now){
  requestAnimationFrame(step)
  if(paused||document.hidden)return
  const dt=Math.min(.09,Math.max(0,(now-last)/1000))
  last=now;time+=dt;frame++
  const prev=op.task
  let dirty=op.update(dt)
  if(prev&&!op.task&&guide&&prev.drop){
    const [x,z]=channelSites[index]
    if(Math.hypot(x-prev.x,z-prev.z)<.7)index++
    if(index>=5){
      guide=false;$('guide').classList.remove('on');$('prompt').textContent=''
      toast('Dam in place · watch the upstream floodplain',4200)
    }
  }
  dtAccum+=dt*rate
  let elapsed=0
  const inc=rate===1?1/30:1/18
  while(dtAccum>=inc){sim.step(inc);dtAccum-=inc;elapsed+=inc}
  tick+=elapsed
  if(elapsed||dirty){
    area=sim.flooded()
    dirty=eco.update(elapsed,area)||dirty
    if(eco.stage!==stage){
      stage=eco.stage
      toast(['','Waterfowl are arriving','Beavers are building upstream','Willows are taking root'][stage],4200)
    }
  }
  if(elapsed||dirty)world.sync(dirty)
  setCamera();refreshAim()
  forest.update(time,mode===0?radius*Math.min(1.09,1.33/Math.min(size(),1.33)):0)
  if(frame%5===1||frame===1)hud()
  world.reflect(camera,time,op.root,op.yaw,refresh||frame%4===0)
  refresh=false
  renderer.render(scene,camera)
  if(!ready){$('loading').remove();ready=true}
  if(!won&&stage===3&&area>=120&&!op.task){won=true;panel('won')}
}
setCamera();hud()
T.DefaultLoadingManager.onLoad=()=>{if(!last){last=performance.now();requestAnimationFrame(step)}}
setTimeout(()=>{if(!last){last=performance.now();requestAnimationFrame(step)}},4000)
