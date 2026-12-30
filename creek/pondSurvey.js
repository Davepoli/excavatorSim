import * as T from 'three'
import {N,S} from './hydro.js'
import {$} from './hud.js'
import {makePondMonitor} from './pond.js'

const flow=q=>q==null?'—':Math.abs(q)>=1?q.toFixed(2)+' m³/s':
  Math.abs(q)>=.001?(1000*q).toFixed(2)+' L/s':(q*1e6).toFixed(1)+' mL/s'
const names=['Inflow','Outflow','Seepage','Evaporation','Rain + melt','Groundwater']
const keys=['inflow','outflow','seepage','evaporation','rain','springs']

function chart(d){
  const history=d.history,levels=history.map(p=>p[1]).filter(y=>y!=null)
  const low=levels.length?Math.min(...levels):0,span=Math.max(.005,Math.max(...levels)-low)
  const minutes=(d.age-history[0][0])/60
  let path='',pen=false
  history.forEach(([,y],i)=>{
    if(y===null){pen=false;return}
    const x=i*242/Math.max(1,history.length-1)
    path+=(pen?'L':'M')+x.toFixed(1)+' '+(38-34*(y-low)/span).toFixed(1)
    pen=true
  })
  $('pondLine').setAttribute('d',path)
  $('pondWindow').textContent=minutes>0?minutes.toFixed(1)+' min at 1×':'First reading'
  const start=history[0][1]
  const cm=d.level!=null&&start!=null?100*(d.level-start):null
  const sign=cm>0?'+':''
  $('pondDelta').textContent=cm==null?'—':Math.abs(cm)<.005?'Steady':
    Math.abs(cm)<1?sign+(cm*10).toFixed(1)+' mm':sign+cm.toFixed(1)+' cm'
}

export function makePondSurvey(h,scene,focus,toast){
  const gauge=makePondMonitor(h),panel=$('pondPanel'),button=$('pondMap')
  const border=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({
    color:0x9bf6ff,depthTest:false,transparent:true,opacity:.88,depthWrite:false}))
  border.renderOrder=10;border.frustumCulled=false;border.visible=false
  scene.add(border)
  let active=false,last=-1
  function update(){
    if(last===gauge.revision)return
    last=gauge.revision
    const d=gauge.reading
    $('pondData').hidden=!d
    $('pondFocus').hidden=!d
    $('pondHint').textContent=!d?'Tap water to start measuring. Drag to pan and scroll to zoom.':
      !d.area?'The gauge is dry. Monitoring continues here if water returns.':
      !d.rates?'Measuring flow for 12 seconds at 1×. Keep working while the gauge records.':
      'Surface flow includes spills. The outline follows the water. Tap another pool to start a new record.'
    if(!d)return
    $('pondVolume').textContent=d.volume.toFixed(d.volume<10?2:1)+' m³'
    $('pondArea').textContent=d.area.toFixed(1)+' m²'
    $('pondLevel').textContent=d.level==null?'Dry':d.level.toFixed(3)+' m'
    $('pondChange').textContent=(d.rates?.change>0?'+':'')+flow(d.rates?.change)
    $('pondRates').innerHTML=keys.map((k,i)=>'<div><dt>'+names[i]+'</dt><dd>'+flow(d.rates?.[k])+'</dd></div>').join('')
    chart(d)
    const points=[]
    for(const {i,dir} of gauge.faces){
      const x=(i%N-(N-1)/2)*S,z=(Math.floor(i/N)-(N-1)/2)*S
      const u=Math.abs(dir)===1?dir*S/2:0,v=u?0:Math.sign(dir)*S/2
      const y=h.bed[i]+h.water[i]+.03
      points.push(x+u-v,y,z+v+u,x+u+v,y,z+v-u)
    }
    border.geometry.dispose()
    border.geometry=new T.BufferGeometry()
    border.geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    border.visible=active&&points.length>0
  }
  function show(on){
    active=on;panel.hidden=!on;button.classList.toggle('on',on)
    button.setAttribute('aria-pressed',String(on))
    $('hud').classList.toggle('monitoring',on)
    border.visible=false
    if(on){last=-1;update()}
  }
  $('pondClose').onclick=()=>show(false)
  $('pondFocus').onclick=()=>focus(gauge.location)
  return {show,update,get active(){return active},state:gauge.state,restore:gauge.restore,
    pick(p){
      if(!p||!gauge.select(p.x,p.z))toast('Select open water to place the gauge')
      else update()
    }}
}
