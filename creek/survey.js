import {capacity} from './soilWater.js'
import {Vector3,MathUtils} from 'three'
import {N,S,sample} from './hydro.js'
import {$} from './hud.js'
import {springStatus} from './headwaters.js'

const edge=(N-1)*S/2,clamp=MathUtils.clamp
// Allocate the readout once. Only the changing values need DOM writes
// as water and the pointer move, including while fast-forwarding.
function readings(meter,style){
  const list=document.createElement('dl')
  list.className=style
  meter.append(list)
  const rows=[]
  let index=0
  function add(label,value,tone=''){
    if(index===rows.length){
      const row=document.createElement('div')
      row.append(document.createElement('dt'),document.createElement('dd'))
      rows.push(row)
      list.append(row)
    }
    const row=rows[index++]
    if(row.hidden)row.hidden=false
    if(row.className!==tone)row.className=tone
    if(row.firstChild.textContent!==label)row.firstChild.textContent=label
    if(row.lastChild.textContent!==value)row.lastChild.textContent=value
  }
  function finish(){
    for(let i=index;i<rows.length;i++)if(!rows[i].hidden)rows[i].hidden=true
    index=0
  }
  return {add,finish}
}

export function makeSurvey(sim,camera,op,track){
  const focus=new Vector3(),projected=new Vector3(),pins=[]
  const meter=$('probe')
  const primary=readings(meter,'readings'),details=readings(meter,'properties')
  const offset={x:0,z:0},lift=new Vector3()
  const target={get x(){return op.root.position.x},get z(){return op.root.position.z}}
  let wide=false
  const springs=sim.tributaries.map((site,i)=>{
    const pin=document.createElement('button')
    pin.className='sourcePin glass'
    pin.innerHTML='<svg><use href="#springIcon"/></svg>'+site.name+'<span></span>'
    pin.hidden=true
    pin.title='Inspect and track the '+site.name.toLowerCase()
    pin.onclick=()=>track(i)
    $('hud').append(pin)
    return {pin,site,status:pin.querySelector('span')}
  })
  function toSpring(i){
    const s=sim.tributaries[i]
    wide=false
    offset.x=s.x+4.5-target.x-3.45
    offset.z=s.z-target.z+1.6
  }
  function toDam(p){
    wide=false
    offset.x=p.x-target.x-3.45
    offset.z=p.z-target.z+1.6
  }
  function reset(){
    wide=false
    offset.x=offset.z=0
  }
  function leaveWide(){
    if(!wide)return
    offset.x=focus.x-target.x-3.45
    offset.z=focus.z-target.z+1.6
    wide=false
  }
  function pan(dx,dy,zoom,factor){
    const scale=zoom*factor/innerHeight
    offset.x=clamp(offset.x-dx*scale,-edge-target.x,edge-target.x)
    offset.z=clamp(offset.z-dy*scale,-edge-target.z,edge-target.z)
    wide=false
  }
  function position(zoom,factor){
    const x=wide?2:clamp(target.x+3.45+offset.x,-edge+2,edge-2)
    const z=wide?0:clamp(target.z-1.6+offset.z,-edge+2,edge-2)
    // Keep both hillside gullies in view on portrait screens.
    const dist=wide?Math.min(184,94*Math.max(1,.85/camera.aspect)):zoom*factor
    const tilt=wide?.075:.28
    focus.set(x,wide?0:sim.ground(x,z)-.35,z)
    camera.position.copy(focus).add(lift.set(0,dist,dist*tilt))
    camera.lookAt(focus)
    camera.fov=53
  }
  function hud(on,zoom,guide){
    $('overview').hidden=!on
    $('overview').classList.toggle('on',wide)
    $('overviewText').textContent=wide?'Machine':'Overview'
    $('overview').title=wide?'Return to the machine (O)':'Survey the whole creek (O)'
    $('flow').hidden=!on
    if(on){
      let stored=0,out=0
      for(let i=0;i<sim.water.length;i++)stored+=sim.water[i]-sim.initialWater[i]
      for(let i=N*(N-1);i<N*N;i++)out+=sim.flowZ[i]*S
      $('storage').textContent=Math.round(stored*S*S)+' m³'
      $('inflow').textContent=(sim.inflow+sim.rainRate+sim.springRate+(sim.seepRate||0)).toFixed(2)
      $('outflow').textContent=out.toFixed(2)+' m³/s'
    }
    const mission=on&&wide?$('mission').getBoundingClientRect():null
    for(const {pin,site,status} of springs){
      pin.hidden=!on||!wide
      if(pin.hidden)continue
      projected.set(site.x,sim.ground(site.x,site.z),site.z).project(camera)
      const u=(projected.x+1)*innerWidth/2,v=(1-projected.y)*innerHeight/2
      const below=v<47||(u<mission.right+40&&v<mission.bottom+48)
      pin.classList.toggle('below',below)
      pin.style.left=Math.max(40,Math.floor(u))+'px'
      pin.style.top=Math.floor(below?Math.max(mission.bottom,v):v)+'px'
      status.textContent=springStatus(site)
    }
    const built=sim.projects?.structures||[]
    while(pins.length<built.length){
      const pin=document.createElement('button')
      pin.className='workPin glass'
      pin.innerHTML='<svg><use/></svg>'
      pin.onclick=()=>{
        wide=false
        offset.x=pin.site.x-target.x-3.45
        offset.z=pin.site.z-target.z+1.6
      }
      $('hud').append(pin)
      pins.push(pin)
    }
    for(const [i,pin] of pins.entries()){
      const site=built[i]
      pin.hidden=!on||!wide||guide||!site
      if(pin.hidden)continue
      const {x,z,type}=pin.site=site
      projected.set(x,sim.ground(x,z)+sim.depth(x,z),z).project(camera)
      pin.style.left=Math.floor((projected.x+1)*innerWidth/2)+'px'
      pin.style.top=Math.floor((1-projected.y)*innerHeight/2)+'px'
      pin.classList.toggle('ready',site.confirmed)
      pin.querySelector('use').setAttribute('href',type==='dam'?'#flag':'#springIcon')
      pin.title=(site.confirmed?'Inspect ':'Checking ')+type
    }
  }
  function inspect(point,cursor){
    meter.hidden=!point
    if(!point)return
    const {x,z}=point,d=sim.depth(x,z)
    const speed=Math.hypot(sample(sim.flowX,x,z),sample(sim.flowZ,x,z))/Math.max(.05,d)
    const mid=(N-1)/2
    const i=clamp(mid+Math.round(x/S),0,N-1)+N*clamp(mid+Math.round(z/S),0,N-1)
    const layer=sim.geology?.inspect(i)
    const wet=Math.round(100*sim.soilWater[i]/(layer?.capacity??capacity))
    const water=d>.003,moisture=Math.min(100,wet)+'%'
    if(water){
      primary.add('Water depth',d.toFixed(3)+' m','water')
      primary.add('Flow speed',speed.toFixed(2)+' m/s','water')
      if(sim.ice?.[i]>.01){
        const state=sim.iceDamage[i]>.1?'Cracked ice':sim.ice[i]<.66?'Forming ice':'Ice thickness'
        primary.add(state,(sim.iceThickness[i]*100).toFixed(1)+' cm','water')
      }else if(sim.iceDamage?.[i]>.1)details.add('Ice','Broken')
      const loss=sample(sim.lossRate,x,z)
      if(loss>.05)details.add('Evap. + seepage',loss.toFixed(1)+' mm/h')
      details.add('Soil moisture',moisture)
    }else{
      primary.add('Elevation',sim.ground(x,z).toFixed(2)+' m')
      primary.add('Soil moisture',moisture)
      if(sim.climate?.pack>.001)details.add('Loose snow',Math.round(Math.max(0,sim.winterGround.local(i)-sim.snowPacked[i])*1000)+' cm')
      if(sim.frozen[i]>.02)details.add('Ground frost',Math.round(sim.frozen[i]*100)+'%')
      else if(sim.slush[i]>.06)details.add('Surface','Thawing mud')
      else if(sim.moisture(x,z)>.53)details.add('Surface','Damp soil')
    }
    const toWater=sim.bed[i]-sim.aquifer.table(i)
    const gain=sim.aquifer.returnRate[i],lateral=sim.aquifer.rechargeRate[i]
    details.add('Water table',toWater>0?toWater.toFixed(2)+' m down':(-toWater).toFixed(2)+' m above bed','water')
    if(gain>.01)details.add('Groundwater inflow',gain.toFixed(2)+' mm/h','water')
    if(Math.abs(lateral)>.05)details.add(lateral>0?'Below ground · in':'Below ground · out',Math.abs(lateral).toFixed(1)+' mm/h')
    const change=sample(sim.erosion.change,x,z)*100
    const rate=sample(sim.erosion.rate,x,z)*60000
    if(water||Math.abs(change)>=.05||Math.abs(rate)>=.05){
      const sign=change<=-.05?'−':change>=.05?'+':''
      const label=sign==='−'?'Net scour':sign==='+'?'Net silt':'Bed change'
      primary.add(label,sign+Math.abs(change).toFixed(1)+' cm')
      primary.add(rate>=.05?'Deposition rate':'Erosion rate',Math.abs(rate).toFixed(1)+' mm/min',
        rate<=-.05?'scour':rate>=.05?'silt':'')
    }
    if(layer){
      details.add('Material',layer.details)
      if(layer.clay>.001){
        details.add('Clay thickness',(layer.clay*100).toFixed(1)+' cm')
        details.add('Compaction',Math.round(layer.pack*100)+'%')
        details.add('Clay seal',Math.round(layer.seal*100)+'%')
      }else if(layer.seal>.01)details.add('Silt seal',Math.round(layer.seal*100)+'%')
      else if(layer.depth<0)details.add('Depth to clay','None below')
      else if(layer.depth>.005)details.add('Depth to clay',layer.depth.toFixed(2)+' m')
      else details.add('Layer thickness',layer.thickness.toFixed(2)+' m')
    }
    primary.finish()
    details.finish()
    const w=meter.offsetWidth,h=meter.offsetHeight
    const gap=24,room=innerWidth-cursor.x
    const left=room>=w+gap+5?cursor.x+gap:cursor.x-w-gap
    const beside=Math.max(room,cursor.x)>=w+gap+5
    const top=beside?cursor.y-h/2:cursor.y<innerHeight/2?cursor.y+gap:cursor.y-h-gap
    meter.style.left=clamp(left,5,innerWidth-w-5)+'px'
    meter.style.top=clamp(top,5,innerHeight-h-5)+'px'
  }
  return {reset,toDam,toSpring,leaveWide,pan,position,hud,inspect,focus,
    get wide(){return wide},
    toggle(){if(wide)reset();else wide=true},
    state:()=>({wide,...offset}),
    restore(saved){if(saved){wide=saved.wide;offset.x=saved.x;offset.z=saved.z}}
  }
}
