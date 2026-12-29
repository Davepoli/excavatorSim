import {capacity} from './soilWater.js'
import {Vector3,MathUtils} from 'three'
import {N,S,sample} from './hydro.js'
import {$} from './hud.js'
import {springStatus} from './headwaters.js'

const edge=(N-1)*S/2,clamp=MathUtils.clamp
export function makeSurvey(sim,camera,op,track){
  const focus=new Vector3(),projected=new Vector3(),pins=[]
  const meter=$('probe')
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
      $('inflow').textContent=(sim.inflow+sim.rainRate+sim.springRate).toFixed(2)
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
    let text=d>.003?'Depth '+d.toFixed(3)+' m  ·  '+speed.toFixed(2)+' m/s':'Elevation '+sim.ground(x,z).toFixed(2)+' m'
    if(d>.003&&sim.ice?.[i]>.01)text+=' · Ice '+Math.round(100*sim.ice[i])+'%'
    if(d<=.003&&sim.moisture(x,z)>.53)text+=' · Damp soil'
    text+=' · Soil moisture '+Math.min(100,wet)+'%'
    const loss=sample(sim.lossRate,x,z)
    if(d>.003&&loss>.05)text+=' · Evap. + seepage '+loss.toFixed(1)+' mm/h'
    const change=sample(sim.erosion.change,x,z)
    if(Math.abs(change)>.002)text+=(change<0?' · Scour −':' · Silt +')+(Math.abs(change)*100).toFixed(1)+' cm'
    if(layer){
      text+='\n'+layer.details
      if(layer.clay>.001){
        text+='\nClay '+(layer.clay*100).toFixed(1)+' cm · Packed '+Math.round(layer.pack*100)+'% · Seal '+Math.round(layer.seal*100)+'%'
      }else if(layer.seal>.01)text+=' · Silt seal '+Math.round(layer.seal*100)+'%'
      else if(layer.depth<0)text+=' · No clay below'
      else if(layer.depth>.005)text+=' · Clay at '+layer.depth.toFixed(2)+' m'
      else text+=' · '+layer.thickness.toFixed(2)+' m thick'
    }
    if(meter.textContent!==text)meter.textContent=text
    const w=meter.offsetWidth,h=meter.offsetHeight
    const left=cursor.x+18+w>innerWidth-5?cursor.x-w-18:cursor.x+18
    const top=cursor.y-h-8<5?cursor.y+12:cursor.y-h-8
    meter.style.left=clamp(left,5,innerWidth-w-5)+'px'
    meter.style.top=clamp(top,5,innerHeight-h-5)+'px'
  }
  return {reset,toSpring,leaveWide,pan,position,hud,inspect,focus,
    get wide(){return wide},
    toggle(){if(wide)reset();else wide=true},
    state:()=>({wide,...offset}),
    restore(saved){if(saved){wide=saved.wide;offset.x=saved.x;offset.z=saved.z}}
  }
}
