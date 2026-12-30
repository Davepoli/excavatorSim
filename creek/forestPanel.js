import {Vector3} from 'three'
import {N,S} from './hydro.js'
import {living} from './woodland.js'
import {$} from './hud.js'

const mid=(N-1)/2,edge=mid*S
const pct=v=>Math.round(100*v)+'%'
const inside=p=>Math.max(Math.abs(p.x),Math.abs(p.z))<=edge

// Orthographic land-cover maps share a datum, extent, slope lighting and
// palette. The original ground, water and stand never sample the loaded bed.
function map(canvas,bed,water,trees,marker){
  const c=canvas.getContext('2d'),image=c.createImageData(2*N,2*N)
  let wet=0
  for(let i=0;i<water.length;i++){
    const d=water[i],slope=(bed[i-1]??bed[i])+(bed[i-N]??bed[i])-2*bed[i]
    const light=Math.max(.65,Math.min(1.28,1+.32*slope+.02*bed[i]))
    if(d>.055)wet+=S*S
    const rgb=d>.055?[78,165,184]:d>.01?[107,159,153]:[167,143,104]
    for(const delta of [0,1,N*2,N*2+1]){
      const j=4*(4*N*Math.floor(i/N)+2*(i%N)+delta)
      for(let k=0;k<3;k++)image.data[j+k]=rgb[k]*light
      image.data[j+3]=255
    }
  }
  c.putImageData(image,0,0)
  c.save()
  c.translate(N,N);c.scale(2/S,2/S)
  for(const p of trees){
    const r=Math.min(3.2,Math.max(.5,p.height*.205))
    c.fillStyle=p.species==='pine'?'#204f43cd':'#47763bd6'
    c.beginPath();c.arc(p.x,p.z,r,0,Math.PI*2);c.fill()
    c.fillStyle=p.species==='pine'?'#356b47ad':'#87aa59ad'
    c.beginPath();c.arc(p.x-.24*r,p.z-.27*r,.68*r,0,Math.PI*2);c.fill()
  }
  if(marker){
    c.strokeStyle='#fff';c.lineWidth=.55
    c.beginPath();c.arc(marker.x,marker.z,2,0,2*Math.PI);c.stroke()
  }
  c.restore()
  return {trees:trees.length,wet:Math.round(wet)}
}

export function makeForestPanel(h,timber,ring,focus,toast){
  const w=h.woodland,button=$('forestMap'),panel=$('forestPanel')
  const selection=ring(1,0xc0f19c,.046)
  let p=null,id=null,last=-Infinity,compare=false,original
  const mark=new Vector3()
  function rows(target,values){
    const nodes=[]
    for(const [name,value] of values){
      const row=document.createElement('div')
      const a=document.createElement('dt'),b=document.createElement('dd')
      a.textContent=name;b.textContent=value
      row.append(a,b);nodes.push(row)
    }
    $(target).replaceChildren(...nodes)
  }
  function maps(){
    original??=map($('beforeMap'),h.original,h.initialWater,w.original)
    const trees=[]
    for(const t of timber.byId.values())if(living(t)&&inside(t.a))
      trees.push({x:t.a.x,z:t.a.z,height:t.length,species:t.species})
    const now=map($('afterMap'),h.bed,h.water,trees,p)
    rows('mapDelta',[['Live trees',original.trees+' → '+now.trees],
      ['Water > 5.5 cm',original.wet+' → '+now.wet+' m²']])
  }
  function update(force=false){
    if(panel.hidden)return
    const now=performance.now()
    if(!force&&now-last<(compare?2200:750))return
    last=now
    const a=w.inspect(p,id)
    if(!a.species&&!a.loose)id=null
    p={x:a.x,z:a.z}
    selection.scale.setScalar(id?1.08:3)
    selection.position.set(p.x,h.ground(p.x,p.z)+h.depth(p.x,p.z)+.08,p.z)
    if(compare){maps();return}
    const title=a.species&&id?a.species:a.stage
    $('standName').textContent=title
    $('standCondition').textContent=a.loose?pct(a.rot)+' decayed':a.dead?'Dead':id?pct(a.health)+' healthy':a.trees+' nearby'
    const age=a.years==null?'Pre-existing':a.years<.1?'Under 0.1 yr':a.years.toFixed(1)+' yr'
    $('standAge').textContent=id?[a.species?a.stage:'',a.height?a.height.toFixed(1)+' m':'',age].filter(Boolean).join(' · '):
      'Within 6 m · '+a.shoots+' seedlings · '+a.logs+' logs'
    const values=[['Surface',a.soil],['Moisture',pct(a.moisture)],['Sunlight',pct(a.light)],['Organic enrichment',pct(a.fertility)]]
    if(a.loose||a.dead)values.push(['Fungi',a.fungi?'Present':'None visible'],['Nest',a.nest?'Present':'None visible'])
    else if(!id)values.push(['Standing dead',a.snags],['Nests',a.nests])
    rows('standData',values)
    rows('standWater',[['Canopy shade',pct(a.shade)],['Root cover',pct(a.roots)],
      ['Soil water',(a.storage).toFixed(1)+' mm'],['Root uptake',a.draw.toFixed(2)+' mm/h']])
    $('standNote').textContent=a.note
  }
  function tab(on){
    compare=on
    $('forestCompare').setAttribute('aria-pressed',String(on))
    $('forestInspect').setAttribute('aria-pressed',String(!on))
    $('forestHistory').hidden=!on;$('forestDetails').hidden=on
    update(true)
  }
  function show(on,origin){
    if(!on&&panel.hidden)return
    panel.hidden=!on
    $('hud').classList.toggle('woodland',on)
    button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))
    selection.visible=on
    if(on){
      p??={x:origin.x,z:origin.z}
      if(!inside(p))p={x:0,z:0}
      tab(compare)
    }
  }
  function pick(point,ray){
    if(!point||!inside(point))return
    let best=Infinity
    p={x:point.x,z:point.z};id=null
    for(const t of timber.byId.values()){
      if(t.kind==='stump'||!inside(t.a))continue
      const standing=t.state==='rooted'
      const d=ray.distanceSqToSegment(t.a,t.b,undefined,mark)
      const reach=standing?Math.min(2.4,.51+t.length*.13):t.radius+.3
      if(d<reach*reach&&d<best&&mark.y>=point.y-.4){best=d;id=t.id}
    }
    for(const s of [...w.sites,...w.seedlings()])if(!s.bound&&Math.hypot(s.x-p.x,s.z-p.z)<.88)id=s.id
    tab(false)
  }
  $('nextGrove').onclick=()=>{
    const growth=[...w.sites,...w.seedlings()].filter(s=>!s.bound||living(timber.byId.get(s.id)))
    for(const t of timber.byId.values())if(living(t)&&/^(sapling|spring)/.test(t.id))
      growth.push({x:t.a.x,z:t.a.z,id:t.id})
    if(!growth.length){toast('No new trees yet · keep exposed banks damp through the growing season',3600);return}
    const next=growth[(growth.findIndex(s=>s.id===id)+1)%growth.length]
    id=next.id;p={x:next.x,z:next.z};focus(p);update(true)
  }
  $('forestInspect').onclick=()=>tab(false)
  $('forestCompare').onclick=()=>tab(true)
  $('forestClose').onclick=()=>show(false)
  const split=$('mapSplit')
  split.oninput=()=>$('standMaps').style.setProperty('--split',split.value+'%')
  $('standMaps').onclick=e=>{
    const r=$('standMaps').getBoundingClientRect()
    p={x:edge*(2*(e.clientX-r.left)/r.width-1),z:edge*(2*(e.clientY-r.top)/r.height-1)}
    id=null;focus(p);tab(false)
  }
  return {show,pick,update,get active(){return !panel.hidden},
    state:()=>({p,id,compare,active:!panel.hidden,split:split.value}),
    restore(saved){
      if(!saved)return
      ;({p,id,compare}=saved)
      split.value=saved.split;split.oninput()
    }}
}
