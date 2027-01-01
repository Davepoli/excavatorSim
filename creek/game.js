import {surfaceLayer} from './waterline.js'
import {makeFoodWeb} from './foodWeb.js'
import {makeVisitors} from './visitors.js'
import {makeRiverLife} from './riverLife.js'
import {makeColonyPanel} from './colonyPanel.js'
import {makePondSurvey} from './pondSurvey.js'
import {forecast,weatherIcon} from './forecast.js'
import {winterPreview} from './winterPreview.js'
import * as T from 'three'
import {Timber} from './timber.js'
import {makeWoodTools} from './woodTools.js'
import {makeMallards} from './mallards.js'
import {makeEagle} from './eagle.js'
import {Hydro,N,S} from './hydro.js'
import {makeDamStability} from './damStability.js'
import {makeErosion} from './erosion.js'
import {makeDamSurvey} from './damSurvey.js'
import {makeSurvey} from './survey.js'
import {makeHeadwaters} from './headwaters.js'
import {holdTime} from './projects.js'
import {makeRecovery} from './recovery.js'
import {makeForest} from './forest.js'
import {makeWoodland} from './woodland.js'
import {makeGrove} from './grove.js'
import {makeForestPanel} from './forestPanel.js'
import {makeEcology} from './ecology.js'
import {goals,expertGoals,restoration,objective} from './restoration.js'
import {saveMenu,preview,pendingLoad,readGame,startingLevel,valleySettings,startLevel,saveLevel,expandGrid} from './saves.js'
import {buildWorld} from './world.js'
import {makeFleet} from './fleet.js'
import {makeRadar,$} from './hud.js'
import {graphicsMenu,foliageSamples} from './graphics.js'
import {baseRatio,makePerformancePanel} from './performance.js'
import {makeSound} from './sound.js'

const V=T.Vector3, clamp=T.MathUtils.clamp
const canvas=$('view'),scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.065,340)
camera.layers.enable(surfaceLayer)
const ctx=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'})
if(!ctx){
  $('loading').querySelector('span').textContent='WebGL 2 is unavailable. Open in a browser with hardware acceleration.'
  throw Error('WebGL 2 unavailable')
}
const renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:true})
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02
// Timber IDs depend on the layout at generation time. Read the snapshot
// first so old valleys continue to build the exact stand they started with.
async function launch(){
  let id=null,data
  try{
    id=pendingLoad()
    if(id!==null)data=await readGame(id)
  }catch{ id=undefined }
  play(id,data)
}
launch()

function play(id,data){
const level=startingLevel(location.search)
const {loggingLayout,reducedFlow}=valleySettings(level,id===null?null:data)
const sim=new Hydro(level,{layers:true,reducedFlow})
sim.loggingLayout=loggingLayout
sim.openCut=sim.loggingLayout>0
const recovery=makeRecovery(sim),world=buildWorld(scene,renderer,sim)
$('levelName').textContent=sim.terraced?'High Valley':sim.logged?'Logged Valley':'Forest Creek'
$('valleyName').textContent='BLACKPINE CREEK  /  '+(sim.terraced?'EXPERT':sim.logged?'HARD':'CLASSIC')
const timber=new Timber(sim,(t,why)=>{
  if(!watching&&(t.a.distanceTo(op.root.position)<16||why==='Beaver cut'))toast(why+' · '+(t.kind==='stump'?'stump loosened':'tree falling'),1800)
  sound.play('fall','split',t.a,t.kind==='tree'?.53:.23,.83)
},(x,z)=>{
  world.disturb(x,z)
  sound.play('logWater','splash',{x,z},.39,.8,.55)
},(t,speed)=>{
  if(speed)sound.play('timberKnock','crash',t.a,Math.min(.22,.06+speed*.055),1.25,.18,.49)
  else sound.play('impact','crash',t.a,t.kind==='tree'?.6:.26,.9,.42,.49)
})
const forest=makeForest(scene,sim,timber,world.light),eco=makeEcology(scene,sim,timber,forest.wildlifeDepth,world.light)
const woodland=makeWoodland(sim,timber)
woodland.seedlings=eco.seedlings
const drawGrove=makeGrove(scene,sim,timber,forest)
const erosion=makeErosion(sim,timber)
const stability=makeDamStability(sim,timber)
const web=makeFoodWeb(sim,timber),visitors=makeVisitors(sim,web,timber)
const drawLife=makeRiverLife(scene,sim,web,visitors)
const ducks=makeMallards(scene,sim),eagle=makeEagle(scene,sim,timber)
world.blocked=(x,z,r)=>timber.blocked(x,z,r)
let toastTimer
function toast(text,ms=2400){
  $('toast').textContent=text;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').textContent='',ms)
}
const keys=new Set(),fleet=makeFleet(scene,sim,world,toast,keys,new URLSearchParams(location.search).has('compact'))
const {op}=fleet
const wood=makeWoodTools(scene,sim,timber,op,world,toast,keys,forest)
const survey=makeSurvey(sim,camera,op,i=>trackSpring(i,true))
const focusWater=(p,close=false)=>{
  survey.toDam(p)
  zoom=close===true?5.5:Math.min(zoom,17)
  refresh=true
}
const damSurvey=makeDamSurvey(sim,camera,focusWater)
const pondSurvey=makePondSurvey(sim,scene,focusWater,toast)
const forestPanel=makeForestPanel(sim,timber,ring,p=>{
  survey.toDam(p);zoom=16;refresh=true
},toast)
const radar=makeRadar(sim,op),sound=makeSound(sim,op)
sim.onIceBreak=(x,z,thickness)=>{
  world.disturb(x,z)
  sound.play('ice','fracture',{x,z},.24+Math.min(.31,2*thickness),1.31-Math.min(.56,thickness*2.7),.135)
}
let angle=-.51,elev=.345,radius=op.compact?11:15.6,mode=0,zoom=op.compact?15:21,cabYaw=0,cabPitch=-.31
let tick=0,time=0,rate=.5,frame=0,dtAccum=0,last=0,refresh=true,won=false
let guide=false,index=0,paused=false,area=0,stage=0,ready=false
let sawCatch=false,sawRepair=false,warnedFront=null,droughtAlert=false
const measureScore=()=>restoration(area,eco.habitat(),ducks.settled,sim.projects,level==='logged',sim.habitatRecovery??0)
let score=measureScore()
let watching='',watchAngle=-.55,watchHeight=.39,watchDistance=6
const watchFocus=new V()
let beaverOrbit=null
const colonies=makeColonyPanel(eco,op,(target,site,leavingSite)=>{
  if(leavingSite&&beaverOrbit)({watchAngle,watchHeight,watchDistance}=beaverOrbit)
  watchFocus.copy(target)
  if(site){
    beaverOrbit={watchAngle,watchHeight,watchDistance}
    // Look in from the pond so the entrance is in front of the walls.
    watchAngle=Math.atan2(target.ex-target.x,target.ez-target.z)+.42
    watchHeight=.61;watchDistance=4.7
  }
  refresh=true
})
const watchers={Eagle:eagle,Ducks:ducks,Beavers:colonies,Heron:visitors.Heron,Deer:visitors.Deer}
function observe(name,saved){
  forestPanel.show(false)
  pondSurvey.show(false)
  damSurvey.close()
  watching=name===watching?'':name
  for(const label of Object.keys(watchers))$(label).classList.toggle('on',label===watching)
  if(watching){
    watchDistance=name==='Eagle'?4.7:name==='Ducks'?2.65:3.2
    watchHeight=name==='Eagle'?.23:.39
    watchAngle=-.55
    $('toast').textContent=''
    keys.clear()
  }
  colonies.start(watching==='Beavers',saved)
  const subject=watchers[watching]?.watch()
  if(subject)watchFocus.copy(subject)
  $('activity').hidden=!watching
  $('quick').hidden=!!watching
  $('drive').hidden=!!watching
  $('hud').classList.toggle('observing',!!watching)
  if(!guide&&!world.woodMode)$('prompt').textContent=''
  refresh=true
}
for(const label of Object.keys(watchers))$(label).onclick=()=>observe(label)
const channelSites=[-2,-1,0,1,2].map(x=>[x,0])
const sources=[-3.1,-5.7,-8.4,3.2,5.9].map(z=>[-2.8,z])
const staging={x:op.root.position.x,z:op.root.position.z}
const pad=ring(.82,0x7ceeff)
// After a trip to the hillside, guide the driver back to a position from
// which every remaining starter stroke is within the arm's working range.
function returnToDam(){
  if(!guide||op.task)return false
  for(let i=index;i<5;i++){
    if(op.check(...channelSites[i],true)||(!(op.load&&i===index)&&op.check(...sources[i],false,false)))return true
  }
  return false
}
const ray=new T.Raycaster(),ndc=new T.Vector2(),cursor={x:0,y:0,show:false}
const size=()=>innerWidth/innerHeight
const perf=makePerformancePanel($('performance'),canvas,location.search)
let quality
// A session-only comparison. Keep it out of saves and graphics preferences.
const whitewater=$('whitewater')
whitewater.onchange=event=>{
  event.stopPropagation()
  world.setWhitewater(whitewater.checked)
  refresh=true
  if(!paused)toast(whitewater.checked?'Water · Whitewater preview':'Water · Original',1400)
}
const graphics=graphicsMenu(ctx,$('graphicsOptions'),perf,(preset,adaptive,vignette,daylight,sunbeams)=>{
  world.light.daylight=daylight
  world.beams.configure(sunbeams?preset.beamWidth:0)
  $('hud').classList.toggle('lensShade',vignette)
  if(quality!==preset){
    quality=preset
    world.setGraphics(preset)
    forest.setGraphics(preset,foliageSamples(ctx,preset))
  }
  perf.configure(preset,adaptive)
  layout()
})
function layout(){
  perf.reset()
  renderer.setPixelRatio(baseRatio(innerWidth,innerHeight,window.devicePixelRatio,quality)*perf.scale)
  renderer.setSize(innerWidth,innerHeight,false);camera.aspect=size()
  refresh=true
}
graphics.apply();addEventListener('resize',layout)
let contours=true,clayMap=false
function showClay(enabled){
  clayMap=enabled
  $('clayMap').classList.toggle('on',enabled)
  $('clayMap').setAttribute('aria-pressed',String(enabled))
}
function toggleForest(){
  if(forestPanel.active){forestPanel.show(false);return}
  if(world.woodMode||guide||op.task){toast('Finish the stroke or exit Timber and Dam guide first');return}
  const origin=mode===2&&!watching?survey.focus:op.root.position
  if(mode!==2||watching)view(2)
  pondSurvey.show(false);damSurvey.close();showClay(false)
  forestPanel.show(true,origin)
}
$('forestMap').onclick=toggleForest
function togglePonds(bio=false){
  forestPanel.show(false)
  if(pondSurvey.active&&pondSurvey.bio===bio){pondSurvey.show(false);return}
  if(world.woodMode||guide||op.task){toast('Finish the stroke or exit Timber and Dam guide first');return}
  if(mode!==2||watching)view(2)
  damSurvey.close();showClay(false)
  pondSurvey.show(true,bio)
}
$('pondMap').onclick=()=>togglePonds(pondSurvey.bio)
function toggleDams(){
  forestPanel.show(false)
  pondSurvey.show(false)
  if(damSurvey.active){damSurvey.close();return}
  if(world.woodMode||guide||op.task){toast('Finish the stroke or exit Timber and Dam guide first');return}
  const origin=mode===2&&!watching?survey.focus:op.root.position
  if(mode!==2||watching)view(2)
  showClay(false)
  damSurvey.open(origin)
  toast('Tap a marked section to inspect it · 7 to close',3000)
}
$('damMap').onclick=toggleDams
function toggleClay(){
  forestPanel.show(false)
  pondSurvey.show(false)
  damSurvey.close()
  if(mode!==2||watching){view(2);showClay(true)}
  else showClay(!clayMap)
  toast(clayMap?'Clay survey · hover the ground to inspect layers':'Clay survey off',2100)
}
$('clayMap').onclick=toggleClay
function placement(spread){
  if(op.task||guide||world.woodMode||op.water||!op.load)return
  world.spread=spread
  toast(spread?'Spread inside the ring · compact clay with tracks or Grade':'Pile soil at the marker',2800)
}
$('pile').onclick=()=>placement(false)
$('spread').onclick=()=>placement(true)
function setContours(enabled){
  contours=enabled
  $('contours').classList.toggle('on',contours)
  $('contours').setAttribute('aria-pressed',String(contours))
}
$('contours').onclick=()=>{
  setContours(!contours)
  toast(contours?'Survey contours · 25 cm intervals':'Survey contours off',1500)
}
function setCamera(){
  const surveying=mode===2 && !watching
  scene.fog.density=surveying?Math.min(.011,.26/(survey.wide?94:zoom)):.015
  if($('contours').hidden===surveying)$('contours').hidden=!surveying
  world.contours.value=Number(surveying && contours)
  $('forestMap').hidden=!surveying
  $('pondMap').hidden=!surveying
  $('damMap').hidden=!surveying
  $('clayMap').hidden=!surveying
  $('clayKey').hidden=!surveying||!clayMap
  world.clayMap.value=Number(surveying&&clayMap)
  const p=op.root.position
  const factor=clamp(1.33/size(),1,2.25)
  if(watching){
    const subject=watchers[watching].watch()
    if(subject){
      // Bound the lag so fast flight stays in frame even at 10× speed.
      watchFocus.sub(subject).multiplyScalar(.69).clampLength(0,watchDistance*.055).add(subject)
      const d=watchDistance*Math.min(1.45,factor)
      camera.position.set(watchFocus.x+Math.sin(watchAngle)*d*Math.cos(watchHeight),watchFocus.y+Math.sin(watchHeight)*d,watchFocus.z+Math.cos(watchAngle)*d*Math.cos(watchHeight))
      camera.position.y=Math.max(camera.position.y,sim.ground(camera.position.x,camera.position.z)+1.2)
      camera.lookAt(watchFocus)
      camera.fov=49;camera.updateProjectionMatrix();camera.updateMatrixWorld()
      if(watching==='Beavers')colonies.mark(camera,subject)
      return
    }
    observe('')
  }
  if(mode===1){
    camera.position.copy(op.house.localToWorld(op.cabEye.clone()))
    const v=new V(Math.cos(cabYaw)*Math.cos(cabPitch),Math.sin(cabPitch),-Math.sin(cabYaw)*Math.cos(cabPitch))
    v.transformDirection(op.house.matrixWorld)
    camera.lookAt(v.add(camera.position));camera.fov=73
  }else if(mode===2){
    survey.position(zoom,factor)
  }else{
    const focus=new V(p.x+Math.cos(op.yaw)*3.34*op.scale,p.y+1.87*op.scale,p.z-Math.sin(op.yaw)*3.34*op.scale)
    const dist=radius*Math.min(1.09,factor)
    camera.position.set(focus.x+Math.sin(angle)*Math.cos(elev)*dist,focus.y+Math.sin(elev)*dist,focus.z+Math.cos(angle)*Math.cos(elev)*dist)
    camera.position.y=Math.max(camera.position.y,sim.ground(camera.position.x,camera.position.z)+1.08)
    camera.lookAt(focus);camera.fov=2*Math.atan(Math.tan(43*Math.PI/360)*Math.max(1,1.32/size()))*180/Math.PI
  }
  camera.updateProjectionMatrix();camera.updateMatrixWorld()
}
function view(n){
  forestPanel.show(false)
  pondSurvey.show(false)
  damSurvey.close()
  if(watching)observe('')
  mode=(n+3)%3;refresh=true;cursor.show=false
  survey.reset()
  if(mode===1){cabYaw=.238;cabPitch=-.31}
  toast(['Orbit camera','Cab camera',contours?'Survey · 25 cm contours':'Survey camera'][mode],1500)
}
function hit(x,y){
  ndc.set(2*x/innerWidth-1,1-2*y/innerHeight)
  ray.setFromCamera(ndc,camera)
  const {origin,direction}=ray.ray
  let prev=0
  for(let t=.05;t<Math.min(300,camera.position.y+100);t+=.165){
    const a=origin.x+direction.x*t,b=origin.z+direction.z*t
    if(Math.max(Math.abs(a),Math.abs(b))>(N-1)*S/2)continue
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
function ring(r,color,width=.044){
  const g=new T.Mesh(new T.RingGeometry(r-width,r,72),new T.MeshBasicMaterial({color,toneMapped:false,transparent:true,opacity:.91,depthWrite:false,depthTest:false,side:T.DoubleSide}))
  g.rotation.x=-Math.PI*.5;g.visible=false;g.renderOrder=10;g.layers.set(surfaceLayer);scene.add(g);return g
}
const aim=ring(.69,0xffd26b),markers=channelSites.map(()=>ring(.43,0xffc042)),borrow=ring(.87,0x93f1c8)
const springs=makeHeadwaters(sim,op,ring,toast)
function trackSpring(i,inspect=false){
  if(i>=0){
    if(watching)observe('')
    if(guide)startGuide()
    if(world.woodMode){wood.toggle();if(world.woodMode)return}
    if(inspect){
      view(2)
      survey.toSpring(i)
      zoom=25
    }
  }
  springs.select(i)
  toast(i<0?'Spring tracking off':sim.tributaries[i].name+' · '+(inspect?'Press V to return to the machine':'Follow the blue arrow'))
}
let material='auto'
const modes=document.querySelectorAll('[data-material]')
function wantWater(x,z){
  if(op.load>0)return op.water>0
  if(guide||world.woodMode)return false
  return material==='water'||(material==='auto'&&sim.depth(x,z)>.12)
}
function chooseMaterial(value){
  if(op.task){toast('Finish the current stroke first');return}
  if(op.load){toast('Empty the bucket before switching material');return}
  if(world.woodMode){wood.toggle();if(world.woodMode)return}
  if(guide)startGuide()
  material=value
  toast({auto:'Click water to scoop it, or a bank to dig',soil:'Soil · dig through water into the bed',water:'Water · scoop from the creek, then click to pour'}[value])
}
for(const button of modes)button.onclick=()=>chooseMaterial(button.dataset.material)
function marker(mesh,x,z){mesh.visible=true;mesh.position.set(x,sim.ground(x,z)+sim.depth(x,z)+.075,z)}
function refreshAim(){
  springs.draw(watching||guide||world.woodMode||mode===2&&survey.wide)
  if(watching||mode!==2||!cursor.show||paused||world.woodMode||op.task)survey.inspect(null)
  const spreading=op.task?op.task.spread:world.spread&&op.load&&!op.water&&!guide
  aim.scale.setScalar(spreading?op.spreadRadius/.69:op.scale)
  aim.visible=borrow.visible=pad.visible=false;markers.forEach(m=>m.visible=false)
  if(forestPanel.active){survey.inspect(null);forestPanel.update();return}
  if(pondSurvey.active){survey.inspect(null);pondSurvey.update();return}
  if(damSurvey.active){survey.inspect(null);damSurvey.update();return}
  if(watching){wood.highlight(null,null,true);return}
  if(world.woodMode){
    const pt=cursor.show?hit(cursor.x,cursor.y):null
    const height=wood.highlight(cursor.show?ray.ray:null,pt)
    if(height!==undefined){
      aim.visible=true;aim.position.set(pt.x,height,pt.z)
      aim.material.color.setHex(op.check(pt.x,pt.z,true)?0xf28269:0x93f1c8)
    }
    return
  }
  if(guide){
    if(returnToDam())marker(pad,staging.x,staging.z)
    markers.forEach((g,i)=>{
      if(i<index)return
      const [x,z]=channelSites[i];marker(g,x,z)
      g.material.opacity=op.load&&i===index?.96:.32
    })
    if(!op.load&&index<5)marker(borrow,...sources[index])
  }
  if(op.task){marker(aim,op.task.x,op.task.z);aim.material.color.setHex(op.task.water?0x76e3ff:0xffc042);return}
  if(!cursor.show||paused)return
  const point=hit(cursor.x,cursor.y)
  if(mode===2)survey.inspect(point,cursor)
  if(point&&point.distanceTo(op.root.position)<15){
    marker(aim,point.x,point.z)
    aim.material.color.setHex(op.check(point.x,point.z,op.load>0,wantWater(point.x,point.z))?0xf28269:wantWater(point.x,point.z)?0x76e3ff:op.load?0xffbe41:0xfaf8da)
    aim.material.opacity=.85
  }
}
function act(x,z){
  if(op.task)return
  if(guide&&index<5){
    const [tx,tz]=op.load?channelSites[index]:sources[index]
    if(Math.hypot(x-tx,z-tz)<(op.load?1.32:1.55)){x=tx;z=tz}
  }else if(!op.load&&material!=='water'&&!world.woodMode&&springs.selected>=0){
    const spot=sim.tributaries[springs.selected].spots.find(p=>Math.hypot(x-p.x,z-p.z)<.55)
    if(spot){
      const s=sim.tributaries[springs.selected]
      if(!s.connected&&(spot===s.spots[0]?!s.exposed:s.conductance>.5)){x=spot.x;z=spot.z}
    }
  }
  world.waterMode=wantWater(x,z)
  op.command(x,z)
}
function assist(){
  if(watching)return
  if(world.woodMode){
    if(wood.thumb?.enabled)wood.thumb.clamp()
    else if(timber.held&&!op.task)timber.release()
    else if(cursor.show){const pt=hit(cursor.x,cursor.y);wood.activate(ray.ray,pt)}
    return
  }
  if(guide&&index<5)act(...(op.load?channelSites[index]:sources[index]))
  else{
    const q=op.tip.getWorldPosition(new V())
    act(q.x,q.z)
  }
}
function toggleTimber(){
  forestPanel.show(false)
  pondSurvey.show(false)
  damSurvey.close()
  if(watching)observe('')
  if(guide)startGuide()
  wood.toggle()
}
$('timber').onclick=toggleTimber
function toggleThumb(){
  if(!wood.thumb){toast('Thumb unavailable · save your valley before reloading');return}
  if(!world.woodMode)toggleTimber()
  if(!world.woodMode||op.task)return
  if(timber.held||wood.thumb?.held){toast('Release the load first');return}
  wood.thumb.toggle()
  wood.updateHUD()
}
$('thumb').onclick=toggleThumb
function startGuide(){
  if(op.compact){toast('The five-load guide uses the CAT 330F · press N to switch');return}
  if(!guide&&(op.water||op.task?.water)){toast('Pour the water before starting the dam guide');return}
  if(world.woodMode){wood.toggle();if(world.woodMode)return}
  if(watching)observe('')
  guide=!guide
  if(guide)world.spread=false
  if(guide&&index===5)index=0
  $('guide').classList.toggle('on',guide)
  if(guide){zoom=23;view(2);if(returnToDam())survey.toggle();toast('Starter dam · five loads across the creek',2400)}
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
  if(watching)watchDistance=clamp(watchDistance*f,1.35,21)
  else if(mode===2){
    if(survey.wide){if(f>=1)return;survey.leaveWide();zoom=Math.min(80,94/clamp(1.33/size(),1,2.25))}
    zoom=clamp(zoom*f,pondSurvey.bio?4:9,80)
  }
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
  if(watching){watchAngle-=dx*.006;watchHeight=clamp(watchHeight+dy*.005,.035,1.46)}
  else if(mode===1){cabYaw+=dx*.004;cabPitch=clamp(cabPitch+dy*.004,-1.23,.54)}
  else if(mode===2){
    const factor=clamp(1.33/size(),1,2.25)
    if(survey.wide){survey.leaveWide();zoom=Math.min(80,94/factor)}
    survey.pan(dx,dy,zoom,factor)
  }
  else{angle-=dx*.006;elev=clamp(elev+dy*.005,.035,1.46)}
  refresh=true
}
canvas.onpointerleave=()=>cursor.show=false
canvas.onpointerup=e=>{
  if(drag&&!drag.moved&&!paused){
    const pt=hit(e.clientX,e.clientY)
    if(forestPanel.active)forestPanel.pick(pt,ray.ray)
    else if(pondSurvey.active)pondSurvey.pick(pt)
    else if(damSurvey.active)damSurvey.pick(pt)
    else if(!watching){
      if(world.woodMode)wood.activate(ray.ray,pt)
      else if(pt)act(pt.x,pt.z)
    }
  }
  canvas.classList.remove('pan')
  drag=null;touch.delete(e.pointerId)
}
canvas.onpointercancel=()=>{touch.clear();drag=null}
canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.0011))},{passive:false})
const rates=[.25,.5,1,2,4,10]
function changeRate(value){
  rate=rates.includes(value)?value:.5
  $('rate').querySelector('span').textContent=rate+'×'
  $('slower').disabled=rate===rates[0];$('faster').disabled=rate===rates.at(-1)
}
function shiftRate(step){changeRate(rates[clamp(rates.indexOf(rate)+step,0,rates.length-1)])}
$('rate').onclick=()=>changeRate(1)
$('slower').onclick=()=>shiftRate(-1)
$('faster').onclick=()=>shiftRate(1)
$('guide').onclick=startGuide
$('cam').onclick=()=>view(mode+1)
$('map').onclick=()=>view(mode===2?0:2)
function overview(){
  if(mode!==2||watching)view(2)
  survey.toggle()
  refresh=true
  toast(survey.wide?'Whole creek · drag to inspect':'Survey · tracking machine',1600)
}
$('overview').onclick=overview
$('sound').onclick=sound.toggle
$('stop').onclick=()=>panel()
$('help').onclick=()=>panel('help')
$('springs').onclick=()=>panel('springs')
const modal=$('panel')
const controls=[
  ['Click or tap','Scoop / unload'],['9','Monitor a pond'],['0','Inspect ecosystem'],['Shift + V','Forest survey & comparison'],['7','Inspect dams'],['6','Clay survey'],['5','Pile / spread soil'],['2 · 3 · 4','Auto · soil · water'],['Drag · scroll or pinch','Orbit · zoom'],['W S · A D','Drive · steer'],['Q E','Swing left / right'],['R F · T G','Boom · stick'],['Y H','Open / curl bucket'],['Space','Work at bucket tip'],['B · Space','Dam guide · next stroke'],['C · V · O','Camera · survey · overview'],['L · J K','Timber · rotate load'],['8 · Click or Space','Hydraulic thumb · open / close'],['− / + · 1','Slower / faster · normal'],['M','Sound'],['Shift + O','Compare water effects'],['Shift + P','Performance readings'],['Esc · ?','Pause · controls']
]
controls.push(['U','Weather forecast'],['N','Change excavator'],['Z','CAT 308 blade · Up / Grade / Push'])
if(sim.tributaries.length)controls.splice(10,0,['I','Hillside springs'])
function report(){
  const target=sim.terraced?expertGoals:goals
  const ratio=k=>Math.floor(score[k])+' / '+target[k]
  const totals=[['Wetland',score.water,35,'aqua'],['Plants',score.greenery,35,'green'],['Wildlife',score.wildlife,30,'gold']]
  const captions=[
    ratio('area')+' m² of new wetland',
    ratio('flowers')+' flowers · '+ratio('reeds')+' reeds · '+ratio('trees')+' new trees'+
      (score.shoreGoal?'<br>'+Math.floor(score.shore)+' / '+score.shoreGoal+' m² of recovered gentle banks':''),
    ratio('ducks')+' settled ducks · '+ratio('loads')+' beaver loads'
  ]
  const sections=totals.map(([label,points,max,tone],i)=>
    '<div class="goal '+tone+'"><div class="line"><strong>'+label+'</strong><span>'+(points<10?Number(points.toFixed(1)):Math.floor(points))+' / '+max+' pts</span></div>'+
    '<div class="bar"><i style="width:'+100*points/max+'%"></i></div><div>'+captions[i]+'</div></div>')
  const stats=[['New trees',eco.treeStatus(area,score.percent)],['Soil placed',op.moved.toFixed(1)+' m³']]
  if(stage>=2){
    const c=eco.colonyStatus()
    stats.push(['Beavers',c.count+' total · '+c.kits+' kits · '+c.status],['Winter food',c.food+' loads'])
  }
  if(stability.sections.length)stats.push(['Highest dam wear · inspect with 7',Math.round(100*Math.max(...stability.sections.map(p=>p.damage)))+'%'])
  stats.push(['Eroded / deposited',erosion.eroded.toFixed(2)+' / '+erosion.deposited.toFixed(2)+' m³'])
  if(sim.logged)stats.unshift(['Shoreline recovery',Math.floor(sim.habitatRecovery*100)+'%'])
  let beaver=0,flood=0,loads=0
  for(const tree of timber.dynamic){
    if(tree.kind!=='tree')continue
    if(tree.cause==='Beaver cut')beaver++
    if(tree.cause==='Flooded roots')flood++
    loads+=Math.round(tree.harvest*tree.yield)-(tree.lost||0)
  }
  if(beaver||flood||stage>=2){
    stats.push(['Trees felled by beavers',beaver],['Trees lost to flooding',flood],['Branch loads collected',loads])
  }
  if(timber.lodged)stats.push(['Loose branches caught in logs',timber.lodged])
  if(timber.packed)stats.push(['Bundles woven into your dams',timber.packed])
  let works=''
  if(sim.terraced){
    const pending=sim.projects.structures.find(s=>!s.confirmed)
    works='<div class="works"><div class="line"><strong>'+score.works+' / 6 working dams and channels</strong><span>'+score.dams+(score.dams===1?' dam':' dams')+' · '+score.channels+(score.channels===1?' channel':' channels')+'</span></div>'+
      'Build at least two dams with soil or stacked logs and one channel. Flowing tributaries count as channels.'+
      (pending?'<small>Checking '+(pending.logs?'log dam':pending.type)+' · '+Math.floor(pending.time)+' / '+holdTime+' s</small>':'')+'</div>'
    if(stage<2)stats.unshift(['Beavers','2 dams · 1 channel · 270 m² for 85 s'])
  }
  return works+sections.join('')+'<div class="records">'+lines(stats)+'</div>'
}
function lines(items){
  return items.map(([a,b])=>'<div class="line"><strong>'+a+'</strong><span>'+b+'</span></div>').join('')
}
const bladeButtons=document.querySelectorAll('[data-blade]')
function bladeHUD(){
  $('blade').hidden=!op.compact
  for(const button of bladeButtons)button.setAttribute('aria-pressed',String(+button.dataset.blade===op.bladeMode))
}
function setBlade(mode){
  if(watching)return
  if(!op.compact){toast('Front blade available on CAT 308 · press N to switch');return}
  op.setBlade(mode)
  bladeHUD()
  toast(['Blade raised · ready for travel','Grade · drive forward to skim high spots and fill dips',
    'Push · drive forward to move soil, logs and branches or pry out stumps'][mode],3000)
}
for(const button of bladeButtons)button.onclick=()=>setBlade(+button.dataset.blade)
function machineHUD(){
  bladeHUD()
  $('model').textContent=op.compact?'CAT 308':'CAT 330F'
  $('capacity').textContent=op.capacity.toFixed(op.compact?2:1)
  $('guide').hidden=!!op.compact
  aim.scale.setScalar(op.scale)
}
function equipment(){
  panel('fleet')
  for(const button of $('fleet').querySelectorAll('button')){
    const small=button.value==='compact'
    button.setAttribute('aria-pressed',String(!!op.compact===small))
    button.onclick=()=>{
      resume()
      if(small===!!op.compact)return
      if(op.task||op.load||timber.held||wood.thumb?.held||Math.abs(op.speed)>.025){
        toast('Stop and empty the bucket before changing machines',3500)
        return
      }
      if(watching)observe('')
      if(guide)startGuide()
      if(world.woodMode)wood.toggle()
      fleet.select(small)
      wood.syncPosition()
      machineHUD()
      radius=small?11:15.6
      zoom=small?15:21
      if(mode===2)survey.reset()
      toast($('model').textContent+' · '+$('capacity').textContent+' m³ bucket')
    }
  }
}
$('machine').onclick=equipment
machineHUD()
function panel(page='pause'){
  paused=true;keys.clear();sound.pause(true)
  const weather=page==='weather',display=page==='graphics'
  $('graphicsOptions').hidden=!display
  if(display)graphics.show()
  const help=page==='help',reset=page==='reset',success=page==='won',streams=page==='springs',equipment=page==='fleet',subpage=help||reset||streams||equipment||weather||display
  $('heading').textContent=display?'Graphics':weather?sim.climate.season+' · '+sim.climate.condition:equipment?'Choose excavator':streams?'Hillside springs':help?'Operator controls':reset?'Choose difficulty':success?'Valley restored':'Restoration · '+score.percent+'%'
  $('summary').textContent=display?'Applies to all valleys in this browser when you resume.':weather?'':equipment?'Switch at your current position with the machine stopped and the bucket empty. Your earthworks and wildlife stay in place.':streams?'Two dry streams once fed this creek. Follow the west bank to either spring, or build dams with the flow you have. The north spring feeds the whole valley. The south spring feeds the lower creek.':
    help?'Auto scoops water or soil. Choose Soil to dig underwater. Use 6 to find clay. Press 5 with soil loaded to spread it. Overlap passes, then compact the lining with tracks or Grade. In Timber mode click a tree to fell it, click the trunk to lift it, then click the ground to place it. Select Beavers to inspect the family, then Find lodge to see its entrance.':
    reset?'Starting a new game replaces unsaved progress. Your named saves stay available.':
    success?'Your floodplain supports new trees, bank flowers and reeds. Ducks have settled and beavers are building dams. You can keep shaping the creek.':objective(score,sim.logged)
  $('fleet').hidden=!equipment
  $('levels').hidden=!reset
  if(reset)document.querySelector('[name=level][value='+(level==='logged-v1'?'logged':level)+']').checked=true
  $('savePanel').hidden=true
  $('menu').hidden=$('details').hidden=false
  $('details').innerHTML=display?'':weather?forecast(sim,rate):equipment?'':streams?'<div class="sources">'+springs.inspect()+'</div><p>Dig a broad pond with gently sloping banks. Use Soil to deepen a wet cut. When amber rings appear, grade an outlet downhill. Dry gravel absorbs weak flows. Recurring showers and new roots help the banks hold moisture.</p>':help?lines(controls):reset?'':report()
  if(streams)for(const button of $('details').querySelectorAll('[data-source]')){
    const i=Number(button.dataset.source)
    button.onclick=()=>{resume();trackSpring(springs.selected===i?-1:i)}
  }
  $('resume').textContent=reset?'Start new game':success?'Keep playing':'Resume'
  $('resume').onclick=reset?()=>startLevel(document.querySelector('[name=level]:checked').value):resume
  $('controls').textContent=subpage?'Back':'Controls'
  $('controls').onclick=()=>panel(subpage?'pause':'help')
  for(const name of ['graphics','save','restore','reset'])$(name).hidden=subpage
  $('save').disabled=!!op.task
  $('save').title=op.task?'Finish the current stroke before saving':'Save a named valley'
  if(op.task&&!subpage)$('summary').textContent='Finish the current stroke before saving. '+$('summary').textContent
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function resume(){modal.close();graphics.apply();perf.reset();last=performance.now();paused=false;sound.pause(false);refresh=true}
$('graphics').onclick=()=>panel('graphics')
$('report').onclick=()=>panel()
$('forecast').onclick=()=>panel('weather')
$('dismiss').onclick=()=>{if(!saves.busy)resume()}
modal.oncancel=e=>{e.preventDefault();if(!$('savePanel').hidden)saves.leave();else resume()}
$('difficulty').onclick=$('reset').onclick=()=>panel('reset')
const arrays=['bed','water','flowX','flowZ','wet','rutDepth','turbidity']
const saves=saveMenu({
  back:()=>panel(),
  finish:(name,onDisk)=>{resume();toast('Saved “'+name+'”'+(onDisk?' to disk':' in this browser'))},
  snapshot(){
    return {
      meta:{level,compact:op.compact,progress:score.percent,area:Math.floor(area),clock:clockText(),image:preview(renderer,scene,camera)},
      data:{version:17,reducedFlow:sim.reducedFlow,loggingLayout:sim.loggingLayout,openCut:sim.openCut,woodland:woodland.state(),food:web.state(),visitors:visitors.state(),pond:pondSurvey.state(),thumb:wood.thumb?.state()??null,stability:stability.state(),level,compact:op.compact,weather:sim.weatherState(),spring:springs.selected,recovery:recovery?.state(),wood:timber.state(),brush:forest.brushState(),mallards:ducks.state(),eagle:eagle.state(),rate,material,tracks:world.trackState(),
        erosion:erosion.state(),geology:sim.geology.state(),spread:!!world.spread,
        machine:op.state(),eco:eco.state(),tick,won,index,guide,
        view:{forest:forestPanel.state(),colony:watching==='Beavers'?colonies.state():null,pond:pondSurvey.active,bio:pondSurvey.bio,lifeSite:pondSurvey.site,survey:survey.state(),dam:damSurvey.state(),mode,angle,elev,radius,zoom,cabYaw,cabPitch,contours,clayMap,watching,watchAngle,watchHeight,watchDistance},
        arrays:arrays.map(k=>sim[k].slice())}
    }
  }
})
function openSaves(saving){
  $('menu').hidden=$('details').hidden=true
  $('savePanel').hidden=false
  saves.show(saving)
  modal.scrollTop=0
}
$('save').onclick=()=>openSaves(true)
$('restore').onclick=()=>openSaves(false)
function restoreOnStart(){
  try{
    if(id===null){
      if(new URLSearchParams(location.search).has('winter')){
        winterPreview(sim)
        world.sync(true)
        warnedFront=sim.climate.front
        toast('Blizzard in 20 simulated seconds'+(sim.terraced?' · drive forward to test the ice':''),6300)
      }
      return
    }
    if(!data||saveLevel(data)!==level)throw Error('Wrong terrain')
    const grids=arrays.map((k,i)=>expandGrid(data.arrays[i],sim[k]))
    if(recovery&&data.recovery)data.recovery.green=expandGrid(data.recovery.green,sim.recovery)
    arrays.forEach((k,i)=>sim[k].set(grids[i]))
    sim.geology.restore(data.geology,data.erosion?.change)
    world.spread=!!data.spread&&!data.guide
    showClay(!!data.view?.clayMap)
    sim.restoreWeather(data.weather,data.tick)
    springs.select(data.spring??-1,true)
    if(data.recovery)recovery?.restore(data.recovery)
    if(data.tracks)world.restoreTracks(data.tracks)
    sim.maxDepth=Math.max(...sim.water)
    if(!!data.compact!==!!op.compact)fleet.select(!!data.compact)
    op.restore(data.machine);wood.syncPosition();eco.restore(data.eco);stage=eco.stage;tick=data.tick;index=data.index
    machineHUD()
    // The old flood-only win condition is superseded by the living habitat score.
    won=data.version>=3&&data.won
    forest.syncSprings()
    woodland.restore(data.woodland)
    forest.restoreBrush(data.brush);timber.restore(data.wood);forest.syncSprings();eco.syncTimber();ducks.restore(data.mallards);eagle.restore(data.eagle)
    woodland.refresh()
    forestPanel.restore(data.view?.forest)
    wood.thumb?.restore(data.thumb)
    erosion.restore(data.erosion)
    stability.restore(data.stability)
    web.restore(data.food)
    visitors.restore(data.visitors)
    pondSurvey.restore(data.pond,data.view?.lifeSite)
    sawCatch=timber.lodged>0;sawRepair=timber.packed>0
    changeRate(data.rate)
    material=data.material||'auto'
    if(data.view)({mode,angle,elev,radius,zoom,cabYaw,cabPitch}=data.view)
    survey.restore(data.view?.survey)
    setContours(data.view?.contours??true)
    if(data.view?.watching&&watchers[data.view.watching]?.watch()){
      observe(data.view.watching,data.view.colony)
      ;({watchAngle,watchHeight,watchDistance}=data.view)
    }
    if(timber.held||wood.thumb?.enabled){world.woodMode=true;$('timber').classList.add('on')}
    if(data.guide&&!world.woodMode&&!op.compact){guide=true;$('guide').classList.add('on')}
    if(data.view?.forest?.active&&mode===2&&!watching&&!guide&&!world.woodMode)forestPanel.show(true,op.root.position)
    else if(data.view?.dam&&mode===2&&!watching&&!guide&&!world.woodMode)
      damSurvey.open(survey.focus,data.view.dam)
    else if(data.view?.pond&&mode===2&&!watching&&!guide&&!world.woodMode)pondSurvey.show(true,!!data.view.bio)
    area=sim.flooded()
    score=measureScore()
    world.sync(true);saves.loaded(id);toast('Valley loaded')
  }catch{toast('Saved valley unavailable')}
  finally{data=null}
}
restoreOnStart()
addEventListener('keydown',e=>{
  if(paused)return
  if(e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
  if(e.repeat)return
  if(e.code==='KeyO'&&e.shiftKey){e.preventDefault();whitewater.click();return}
  if(e.code==='KeyP'&&e.shiftKey){e.preventDefault();perf.toggle();return}
  if(!watching)keys.add(e.code)
  switch(e.code){
    case 'Escape':case 'KeyP':e.preventDefault();if(watching)observe('');else panel();break
    case 'Slash':panel('help');break
    case 'KeyC':view(mode+1);break
    case 'KeyO':overview();break
    case 'KeyV':if(e.shiftKey)toggleForest();else $('map').click();break
    case 'KeyB':startGuide();break
    case 'KeyN':equipment();break
    case 'KeyZ':setBlade((op.bladeMode+1)%3);break
    case 'KeyU':panel('weather');break
    case 'KeyI':if(sim.tributaries.length)panel('springs');break
    case 'KeyL':toggleTimber();break
    case 'Digit8':case 'Numpad8':toggleThumb();break
    case 'Minus':case 'NumpadSubtract':shiftRate(-1);break
    case 'Equal':case 'NumpadAdd':case 'KeyX':shiftRate(1);break
    case 'Digit1':changeRate(1);break
    case 'Digit0':case 'Numpad0':togglePonds(true);break
    case 'Digit9':case 'Numpad9':togglePonds();break
    case 'Digit7':toggleDams();break
    case 'Digit6':toggleClay();break
    case 'Digit5':if(!watching)placement(!world.spread);break
    case 'Digit2':case 'Digit3':case 'Digit4':
      if(!watching)chooseMaterial(modes[Number(e.code.at(-1))-2].dataset.material)
      break
    case 'KeyM':sound.toggle();break
    case 'Space':if(!damSurvey.active&&!pondSurvey.active&&!forestPanel.active)assist();break
  }
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>keys.clear())
document.addEventListener('visibilitychange',()=>{perf.reset();last=performance.now();keys.clear();sound.pause(document.hidden||paused)})
for(const b of document.querySelectorAll('[data-key]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)}
  b.onlostpointercapture=()=>keys.delete(b.dataset.key)
}
function clockText(){
  const minutes=Math.floor(sim.climate.solar.hour*60+1e-8)
  return String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
}
function hud(){
  $('area').textContent=Math.floor(area)+' m²'
  $('percent').textContent=score.percent+'%'
  $('waterBar').style.width=100*score.water/35+'%'
  $('plantBar').style.width=100*score.greenery/35+'%'
  $('animalBar').style.width=100*score.wildlife/30+'%'
  $('speed').textContent=(Math.abs(op.speed)*3.6).toFixed(1)
  $('blade').classList.toggle('cutting',op.compact&&(op.motion.blade>.04||op.motion.woodLoad>0))
  $('fill').textContent=op.load>0&&op.load<.005?'<0.01':op.load.toFixed(op.compact||op.load>0&&op.load<.05?2:1);$('amount').style.width=op.load/op.capacity*100+'%'
  const water=op.task?.water||op.water>0
  const placing=!!op.load&&!water&&!guide&&!world.woodMode
  $('materials').hidden=placing
  $('placement').hidden=!placing
  $('pile').setAttribute('aria-pressed',String(!world.spread))
  $('spread').setAttribute('aria-pressed',String(!!world.spread))
  const {label,purity,details}=op.material
  $('payload').textContent=water?'Water':!op.load?'Bucket':label+' '+purity+'%'
  $('payload').title=placing?details:''
  $('instrument').classList.toggle('water',!!water)
  for(const button of modes)button.setAttribute('aria-pressed',String(!world.woodMode&&button.dataset.material===(guide?'soil':material)))
  $('action').textContent=op.task?(op.task.drop?(water?'Pouring':'Placing'):(water?'Scooping':'Digging')):op.load?(water?'Pour':world.spread?'Spread':'Place'):guide||material==='soil'?'Dig':'Scoop'
  $('objective').textContent=score.percent===100?'Valley restored':'Restoration'
  survey.hud(mode===2&&!watching,zoom,guide)
  $('quick').hidden=mode===2||!!watching
  $('clock').textContent=clockText()
  const sky=sim.climate
  const lead=sky.front.start-sky.time
  if(sky.front!==warnedFront&&lead>0&&lead<=55&&(sky.front.blizzard||['storm','flood'].includes(sky.front.kind))){
    warnedFront=sky.front
    toast(sky.front.blizzard?'Blizzard approaching · visibility will drop':sky.front.kind==='flood'?'Heavy storm approaching · check spillways':'Thunderstorm approaching · watch rising water',4400)
  }
  const dry=sky.condition==='Drought'||sky.condition==='Dry spell'
  if(sky.condition==='Drought'&&!droughtAlert)toast('Summer drought · reduced creek flow · 9 to monitor a pond',4600)
  droughtAlert=sky.condition==='Drought'
  $('season').classList.toggle('dry',dry)
  $('season').textContent=sky.blizzard>0?'Blizzard':dry?sky.season+' · '+sky.condition:sky.season
  const icon=weatherIcon(sky),night=world.light.night
  $('weatherIcon').setAttribute('href','#'+(night&&icon==='sun'?'moon':icon))
  $('weatherIcon').parentElement.classList.toggle('rain',sky.active||sky.thaw)
  $('forecast').title=sky.condition+' · Weather forecast (U)'
  $('forecast').setAttribute('aria-label',sky.season+' · '+sky.condition+' · Weather forecast')
  if(guide){
    const label=(op.task?op.task.drop:op.load)?'Place at the bright gold ring':'Dig at the green ring'
    const distance=Math.hypot(staging.x-op.root.position.x,staging.z-op.root.position.z)
    $('prompt').textContent=returnToDam()?'Park on the blue ring for the starter dam · '+distance.toFixed(1)+' m':
      op.task?'Moving soil · '+(index+1)+' / 5':label+' · '+(index+1)+' / 5 · or press Space'
  }
  wood.updateHUD()
  $('Eagle').hidden=!eagle.watch()
  $('Ducks').hidden=!ducks.watch()
  $('Beavers').hidden=eco.stage<2
  $('Heron').hidden=!visitors.Heron.watch()
  $('Deer').hidden=!visitors.Deer.watch()
  $('observe').hidden=Object.keys(watchers).every(name=>$(name).hidden)
  if(watching){
    const target=watchers[watching].watch()
    if(watching==='Beavers')colonies.draw()
    $('activity').textContent=watching+' · '+(target?.activity||'Watching')+(watching==='Beavers'?' · Dam sites '+(target?.dams??0):'')+'  ×'
    $('prompt').textContent=''
  }
  const theta=mode===0?angle:mode===2?0:op.yaw+op.house.rotation.y+cabYaw-Math.PI/2
  springs.update(theta,!!watching,!!watching||guide||world.woodMode||mode===2&&survey.wide)
  if(!watching)radar(theta,frame%10===1 && (area>1||!!op.task||frame<14||springs.selected>=0),guide?(returnToDam()?staging:null):sim.tributaries[springs.selected])
}
let alertLevel=0,lastInspection=null
function damWarning(){
  if(lastInspection===stability.sections)return
  lastInspection=stability.sections
  let worst=0
  for(const p of lastInspection)worst=Math.max(worst,p.damage)
  const level=worst>=.60?2:worst>=.28?1:0
  if(level>alertLevel&&!damSurvey.active&&!watching)
    toast((level===2?'Dam weakening':'Dam wear increasing')+' · press 7 to inspect',5000)
  // Hysteresis prevents repeated alerts when a section is drying out.
  if(level>=alertLevel||worst<(alertLevel===2?.55:.23))alertLevel=level
}
function step(now){
  requestAnimationFrame(step)
  if(paused||document.hidden)return
  const updateStart=performance.now(),interval=now-last,profile=perf.visible
  const realDt=Math.min(.09,Math.max(0,(now-last)/1000))
  const dt=realDt*Math.min(1,rate)
  last=now;time+=dt;frame++
  const prev=op.task
  if(!prev)world.waterMode=wantWater(op.motion.x,op.motion.z)
  let dirty=op.update(dt)
  const toolContacts=wood.move(dt,prev)
  if(wood.uprooted)dirty=true
  if(op.bladeMode&&op.motion.advance>0)forest.pushBrush(op.blade,op.motion.advance)
  if(prev&&!op.task&&guide&&prev.drop){
    const [x,z]=channelSites[index]
    if(Math.hypot(x-prev.x,z-prev.z)<.7)index++
    if(index>=5){
      guide=false;$('guide').classList.remove('on');$('prompt').textContent=''
      toast(sim.logged?'Survey for a low bank · dig an inlet from the pond':'Dam in place · watch the upstream floodplain',5200)
    }
  }
  dtAccum+=realDt*rate
  let elapsed=0
  const inc=rate<=1?1/30:1/18
  const previousRevision=erosion.revision
  const waterStart=profile?performance.now():0
  while(dtAccum>=inc){sim.step(inc);dtAccum-=inc;elapsed+=inc}
  const waterTime=profile?performance.now()-waterStart:0
  if(erosion.revision!==previousRevision)dirty=true
  damWarning()
  tick+=elapsed
  recovery?.update(elapsed)
  const lodged=timber.lodged
  timber.step(realDt*rate,toolContacts)
  if(!sawCatch&&op.bladeMode&&timber.lodged>lodged&&!watching){
    sawCatch=true
    toast('Branches caught in the logs · check the pool upstream',3500)
  }
  if(!sawRepair&&timber.packed){
    sawRepair=true
    if(!watching)toast('Beavers are filling gaps in your log dam',4200)
  }
  if(elapsed||dirty){
    area=sim.flooded()
    const growing=eco.growing,priorCount=eco.workers.length
    const threats=[]
    if(op.active){
      const base=op.root.position,tip=op.tip.getWorldPosition(new V())
      threats.push({x:base.x,z:base.z,radius:7.5*op.scale},{x:tip.x,z:tip.z,radius:4.5*op.scale})
    }
    const progress=measureScore().percent
    dirty=eco.update(elapsed,area,progress,threats)||dirty
    woodland.advance(elapsed,area,progress)
    web.advance(elapsed)
    visitors.advance(elapsed,threats)
    eagle.update(elapsed,eco.stage,threats)
    const raptor=eagle.watch()
    if(raptor&&raptor.y-sim.ground(raptor.x,raptor.z)<4)threats.push({x:raptor.x,z:raptor.z,radius:5.4})
    ducks.update(elapsed,eco.stage,threats)
    score=measureScore()
    if(eco.stage>=2&&stage<2)toast('Beavers are surveying the creek',4200)
    else if(priorCount&&eco.workers.length>priorCount)toast('A kit was born · watch the beaver family',4500)
    else if(eco.stage===1&&!stage)toast('Waterfowl are arriving',4200)
    else if(eco.growing&&!growing)toast('Reeds and bank flowers are returning',4200)
    stage=eco.stage
  }
  if(elapsed||dirty||!ready)drawLife()
  drawGrove(time)
  if(elapsed||dirty)world.sync(dirty)
  setCamera();refreshAim()
  if(sound.active)sound.update(camera,mode,watching?watchFocus:null,ducks.watch(),eagle.watch(),eco.workers)
  const forestStart=profile?performance.now():0
  forest.update(time,watching?-camera.position.distanceTo(watchFocus):mode===0?radius*Math.min(1.09,1.33/Math.min(size(),1.33)):0,
    mode===2&&!watching?camera.position.y-survey.focus.y:0)
  const forestTime=profile?performance.now()-forestStart:0
  if(frame%5===1||frame===1)hud()
  if(perf.record(interval,performance.now()-updateStart,waterTime,forestTime))layout()
  const surveying=mode===2&&!watching
  world.reflect(camera,time,op,timber,forest.stones,surveying,refresh,
    surveying?survey.focus:watching?watchFocus:op.root.position,dirty,now)
  refresh=false
  renderer.render(scene,camera)
  world.beams.draw(renderer,camera,surveying)
  if(!ready){$('loading').remove();ready=true}
  if(!won&&score.percent===100&&!op.task){won=true;hud();panel('won')}
}
$('activity').onclick=()=>observe('')
setCamera();hud()
let started=false
function start(){
  if(started)return
  started=true
  setCamera();hud();last=performance.now();requestAnimationFrame(step)
}
T.DefaultLoadingManager.onLoad=start
setTimeout(start,4000)
}
