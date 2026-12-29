import {Vector3,MathUtils} from 'three'
import {N,S,channel,sample} from './hydro.js'
import {$} from './hud.js'

const edge=(N-1)*S/2,clamp=MathUtils.clamp
export function makeSurvey(sim,camera,op){
  const focus=new Vector3(),projected=new Vector3(),pins=[]
  const offset={x:0,z:0},lift=new Vector3()
  const target=op.root.position
  let wide=false
  for(const z of sim.projects?.zones||[]){
    const pin=document.createElement('button')
    pin.className='reachPin glass'
    pin.innerHTML='<svg><use href="#flag"/></svg>'+z.name+'<span></span>'
    pin.hidden=true
    const station=(z.id-1)*18
    pin.title='Inspect the '+z.name.toLowerCase()+' reach'
    pin.onclick=()=>{
      wide=false
      offset.x=channel(station)-target.x
      offset.z=station-target.z
    }
    $('hud').append(pin)
    pins.push({pin,station,z,area:pin.querySelector('span')})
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
    const dist=wide?94*Math.max(1,.63/camera.aspect):zoom*factor
    const tilt=wide?.075:.28
    focus.set(x,wide?0:sim.ground(x,z)-.35,z)
    camera.position.copy(focus).add(lift.set(0,dist,dist*tilt))
    camera.lookAt(focus)
    camera.fov=53
  }
  function hud(on,zoom){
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
      $('inflow').textContent=sim.inflow.toFixed(2)
      $('outflow').textContent=out.toFixed(2)+' m³/s'
    }
    for(const {pin,z,station,area} of pins){
      pin.hidden=!on||(!wide&&zoom<34)
      if(pin.hidden)continue
      const x=channel(station)
      projected.set(x,sim.ground(x,station)+sim.depth(x,station),station).project(camera)
      const u=(projected.x+1)*innerWidth/2,v=(1-projected.y)*innerHeight/2
      if(u<125||u>innerWidth-5||v<30||v>innerHeight-30){pin.hidden=true;continue}
      pin.style.left=Math.floor(u)+'px';pin.style.top=Math.floor(v)+'px'
      area.textContent=Math.floor(z.area)+' m²'
      pin.classList.toggle('ready',z.dam&&z.channel)
    }
  }
  function inspect(point,cursor){
    const meter=$('probe')
    meter.hidden=!point
    if(!point)return
    const {x,z}=point,d=sim.depth(x,z)
    const speed=Math.hypot(sample(sim.flowX,x,z),sample(sim.flowZ,x,z))/Math.max(.05,d)
    meter.textContent=d>.03?'Depth '+d.toFixed(2)+' m  ·  '+speed.toFixed(2)+' m/s':'Elevation '+sim.ground(x,z).toFixed(2)+' m'
    meter.style.left=clamp(cursor.x+18,5,innerWidth-205)+'px'
    meter.style.top=clamp(cursor.y-39,5,innerHeight-42)+'px'
  }
  return {reset,leaveWide,pan,position,hud,inspect,focus,
    get wide(){return wide},
    toggle(){if(wide)reset();else wide=true},
    state:()=>({wide,...offset}),
    restore(saved){if(saved){wide=saved.wide;offset.x=saved.x;offset.z=saved.z}}
  }
}
