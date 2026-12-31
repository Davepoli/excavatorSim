import {surfaceLayer} from './waterline.js'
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

const percent=x=>Math.round(x*100)+'%'
const rows=pairs=>pairs.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')
function habitat(r){
  $('lifeStatus').textContent=r.condition
  $('lifeRoute').textContent=[r.local?'Local reach':'Isolated','To inlet','To outlet','Both ways'][r.access]
  $('lifeWater').innerHTML=rows([
    ['Temperature',r.temperature.toFixed(1)+' °C'],['Oxygen',r.oxygen.toFixed(1)+' mg/L'],
    ['Clarity',percent(r.clarity)],['Mean depth',r.depth.toFixed(2)+' m']])
  $('lifeFood').innerHTML=[['Plants',r.plants],['Algae',r.algae],['Insect larvae',r.larvae],
    ['Mosquitoes',r.mosquitoes],['Dragonflies',r.dragonflies]].map(([label,f])=>
    '<div><dt>'+label+'</dt><dd><i aria-hidden="true" style="--level:'+percent(f)+'"></i>'+percent(f)+'</dd></div>').join('')
  for(const key of ['adult','young','frogs','eggs','tadpoles']){
    const button=$('lifeCounts').querySelector('[data-kind="'+key+'"]')
    button.disabled=!r[key]
    button.querySelector('strong').textContent=r[key]
  }
  $('pondHint').textContent=r.hint
}

export function makePondSurvey(h,scene,focus,toast){
  // A second footprint is read-only. Browsing the valley never displaces
  // the flux meter or interrupts its running water balance.
  const meter=makePondMonitor(h),site=makePondMonitor(h,false)
  let gauge=meter,lastLife=-1
  const panel=$('pondPanel'),button=$('pondMap')
  const border=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({
    color:0x9bf6ff,depthTest:false,transparent:true,opacity:.88,depthWrite:false}))
  border.layers.set(surfaceLayer)
  border.renderOrder=10;border.frustumCulled=false;border.visible=false
  scene.add(border)
  let active=false,last=-1
  function update(){
    const bio=gauge===site
    const changed=bio&&lastLife!==h.foodWeb.revision
    if(!changed&&last===gauge.revision)return
    if(changed&&site.reading)site.remap()
    if(bio)lastLife=h.foodWeb.revision
    last=gauge.revision
    const d=gauge.reading
    $('pondData').hidden=bio||!d
    $('pondFocus').hidden=!d
    $('pondFocus').textContent=bio?'Find habitat':'Find gauge'
    $('lifeData').hidden=true
    if(bio){
      const r=d&&h.foodWeb.report(site.mask)
      if(r){$('lifeData').hidden=false;habitat(r)}
      else $('pondHint').textContent=d?'No established water here. Readings resume when the pool refills.':
        'Tap a pond or creek to inspect life inside its outline. Your water gauge stays in place.'
    }else{
      waterData(d)
    }
    if(!d)return
    outline()
  }
  function waterData(d){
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
  }
  function outline(){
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
  function show(on,bio=false){
    gauge=bio?site:meter
    if(on&&bio){
      const p=meter.location
      if(!site.reading&&p)site.select(p.x,p.z)
      lastLife=-1
    }
    $('waterTab').setAttribute('aria-pressed',String(!bio))
    $('lifeTab').setAttribute('aria-pressed',String(bio))
    active=on;panel.hidden=!on;button.classList.toggle('on',on)
    button.setAttribute('aria-pressed',String(on))
    $('hud').classList.toggle('monitoring',on)
    border.visible=false
    if(on){last=-1;update()}
  }
  $('waterTab').onclick=()=>show(true)
  $('lifeTab').onclick=()=>show(true,true)
  let previous=null
  $('lifeCounts').onclick=e=>{
    const button=e.target.closest('button[data-kind]')
    if(!button||button.disabled)return
    const {kind}=button.dataset,web=h.foodWeb
    const pool=kind==='adult'||kind==='young'?web.fish.filter(f=>web.fry(f)===(kind==='young')):
      web.colonies.filter(a=>a[kind==='frogs'?'adults':kind])
    const here=pool.filter(a=>site.mask[a.i]&&h.water[a.i]>.012)
    if(!here.length){toast('No recent sighting in this pool');return}
    const a=here[(here.indexOf(previous)+1)%here.length]
    previous=a
    const p={x:(a.i%N-(N-1)/2)*S,z:(Math.floor(a.i/N)-(N-1)/2)*S}
    focus(p,true)
    if(h.iced(p.x,p.z))toast('Under the ice · check again after thaw')
  }
  $('pondClose').onclick=()=>show(false)
  $('pondFocus').onclick=()=>focus(gauge.location)
  return {show,update,get active(){return active},get bio(){return gauge===site},
    get site(){return site.location},state:meter.state,
    restore(saved,p){
      meter.restore(saved)
      if(p&&!site.select(p.x,p.z)){
        const anchor=Math.round(p.x/S)+(N-1)/2+N*(Math.round(p.z/S)+(N-1)/2)
        site.restore({anchor})
      }
    },
    pick(p){
      if(!p||!gauge.select(p.x,p.z))toast(gauge===site?'Select water to inspect habitat':'Select open water to place the gauge')
      else update()
    }}
}
