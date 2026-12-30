import {Vector3} from 'three'
import {$} from './hud.js'

// A mark represents one loaded section, never the health of an entire
// structure. Nearby marks can have different materials and water levels.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const priority=p=>p.damage*2+p.load+.25*Math.min(1,p.overflow/.15)
const colour=p=>p.damage>=.6?'critical':p.damage>=.28||p.load>.25?'watch':'steady'
const litres=q=>q>=.001?(q*1000).toFixed(1)+' L/s':(q*1e6).toFixed(1)+' mL/s'
const metres=y=>y.toFixed(2)+' m'

function advice(p){
  if(p.kind==='timber'){
    if(p.damage>.64)return 'Brace the loose end with another log. Keep branches nearby for repairs.'
    if(p.support<.38)return 'Seat both ends on firm banks and pack the openings with brush.'
    return 'Watch for gaps below the trunk after high water.'
  }
  if(p.overflow>.017)return 'Cut a lower spillway beside the dam to take pressure off this crest.'
  if(p.damage>.4||p.load>.2)return 'Widen the downstream shoulder and compact clay on the pond side.'
  if(p.seal<.3&&p.saturation>.55)return 'A compacted clay layer on the pond side will slow seepage.'
  return 'Check the lowest point again after rain or snowmelt.'
}
export function makeDamSurvey(h,camera,focus){
  const panel=$('damPanel'),button=$('damMap'),pos=new Vector3()
  const pinLayer=$('damPins')
  let selected=null,active=false,last=null
  const pins=[]
  function close(){
    active=false
    panel.hidden=pinLayer.hidden=true
    $('hud').classList.remove('inspecting')
    button.classList.remove('on')
    button.setAttribute('aria-pressed','false')
  }
  function select(p,center=false){
    selected=p
    if(center&&p)focus(p)
    read()
  }
  function open(origin,saved){
    active=true
    last=null
    panel.hidden=pinLayer.hidden=false
    $('hud').classList.add('inspecting')
    button.classList.add('on')
    button.setAttribute('aria-pressed','true')
    const sites=h.stability.sections
    const cost=p=>distance(p,origin)-priority(p)*3
    if(saved){
      select(sites.find(p=>p.kind===saved.kind&&(p.kind==='earth'?p.i===saved.i:p.id===saved.id))??null)
    }else select(sites.reduce((v,p)=>!v||cost(p)<cost(v)?p:v,null),true)
  }
  function pick(point){
    if(!point)return
    const near=h.stability.sections.filter(p=>distance(p,point)<2)
    if(near.length)select(near.reduce((v,p)=>distance(p,point)<distance(v,point)?p:v))
  }
  function read(){
    const p=selected
    $('damData').hidden=!p
    $('damWorst').disabled=!p
    $('damCondition').textContent=p?p.damage>=.6?'Weakened':colour(p)==='watch'?'Watch':p.overflow>.001?'Spilling':'Stable':'No loaded dam'
    $('damAdvice').textContent=p?advice(p):'Build a crest across flowing water. Markers appear once water backs up against soil or timber.'
    panel.dataset.tone=p?colour(p):'steady'
    if(!p)return
    const log=p.kind==='timber',margin=p.crest-p.high
    $('damMaterial').textContent=log?'Timber':h.geology.core(p.i)
    $('damHigh').textContent=metres(p.high)
    $('damLow').textContent=(log?p.dry:h.water[p.down]<.003)?'Dry':metres(p.low)
    $('damMarginLabel').textContent=margin<0?'Over crest':'To crest'
    $('damMargin').textContent=(Math.abs(margin)*100).toFixed(1)+' cm'
    $('damSeepLabel').textContent=log?'Gap flow ≈':'Seepage ≈'
    $('damLeak').textContent=litres(p.leak)
    $('damWear').textContent=Math.round(100*p.damage)+'%'
    $('damBar').style.width=(100*p.damage)+'%'
    $('damOverflow').textContent=litres(p.overflow)
    $('damSupportLabel').textContent=log?'Bracing':'Core saturation'
    $('damSupport').textContent=Math.round(100*(log?p.support:p.saturation))+'%'
    $('damScour').textContent=p.rate>0&&p.rate<.01?'<0.01 mm/min':p.rate.toFixed(2)+' mm/min'
  }
  function update(){
    if(!active)return
    const samples=h.stability.sections
    if(last!==samples){
      // Stay on the same spot when a breach drains or the log is lifted.
      // Never silently move the panel to an unrelated dam.
      const was=selected
      selected=was?samples.find(p=>p.kind===was.kind&&(p.kind==='timber'?p.id===was.id:p.i===was.i)):null
      if(!selected&&was)selected=samples.find(p=>p.kind===was.kind&&distance(p,was)<.8)
      last=samples
      read()
      if(!selected&&samples.length){
        $('damCondition').textContent='Select a marker'
        $('damAdvice').textContent='Tap a colored point or jump to the section under most stress.'
        $('damWorst').disabled=false
      }
      while(pins.length<samples.length){
        const pin=document.createElement('button')
        pin.type='button'
        pin.setAttribute('aria-label','Inspect dam section')
        pin.onclick=()=>select(pin.site)
        pins.push(pin)
        pinLayer.append(pin)
      }
    }
    for(let i=0;i<pins.length;i++){
      const p=samples[i],pin=pins[i]
      if(!p){pin.hidden=true;continue}
      pin.site=p
      pos.set(p.x,Math.max(p.crest,h.ground(p.x,p.z)+h.depth(p.x,p.z)),p.z).project(camera)
      pin.hidden=Math.abs(pos.x)>1||Math.abs(pos.y)>1||Math.abs(pos.z)>1
      if(pin.hidden)continue
      pin.style.left=(pos.x+1)*50+'%'
      pin.style.top=(1-pos.y)*50+'%'
      pin.classList.toggle('selected',p===selected)
      pin.dataset.tone=colour(p)
    }
  }
  $('damWorst').onclick=()=>{
    const sites=h.stability.sections
    if(sites.length)select(sites.reduce((v,p)=>priority(p)>priority(v)?p:v),true)
  }
  $('damClose').onclick=close
  function state(){
    if(!active)return null
    if(!selected)return {}
    const {kind,id,i}=selected
    return {kind,id,i}
  }
  return {open,close,pick,update,state,get active(){return active}}
}
