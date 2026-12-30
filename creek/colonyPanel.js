import {Vector3} from 'three'
import {$} from './hud.js'
import {cacheLimit,entranceMinimum,lodgeLoads,scoutTime,woodForGrowth} from './territories.js'

const risks={
  shallow:'The entrance needs at least '+Math.round(entranceMinimum*100)+' cm of water.',
  flooded:'High water has flooded the lodge shelf.',
  bank:'The ground under the lodge has shifted.',
  current:'The current at the entrance is too strong.'
}

export function habitatStatus({site,stored,winter,shortage,relocating}){
  if(!site)return ['watch',relocating?'Relocating':'Searching',winter?
    'The family will scout again after winter.':'The family needs quiet water near a low bank with trees or fallen branches.']
  if(site.risk)return ['critical','At risk',risks[site.risk]]
  if(!site.confirmed)return ['watch','Assessing','Scouts are checking the bank and the water near the proposed entrance.']
  if(!site.food&&!stored)return ['critical','Food shortage','The family has exhausted local wood and winter stores.']
  if(shortage)return ['watch','Recovering','Conditions have improved. The family needs time to recover.']
  if(site.food<woodForGrowth)return ['watch','Low on wood','The family needs more nearby wood to raise kits.']
  if(site.loads<lodgeLoads)return ['steady','Suitable',winter?
    'Lodge construction pauses during winter.':'Keep the excavator back while the family delivers branches and mud.']
  return ['steady','Healthy','The entrance is sheltered and the family has wood nearby.']
}

function bearing(p,origin){
  const x=p.x-origin.x,z=p.z-origin.z,d=Math.hypot(x,z)
  const dir=['N','NE','E','SE','S','SW','W','NW'][Math.round(Math.atan2(x,-z)*4/Math.PI+8)%8]
  return d<1?'By machine':Math.round(d)+' m '+dir+' of machine'
}

export function makeColonyPanel(eco,op,aim){
  const panel=$('colonyPanel'),pin=$('entrancePin'),point=new Vector3()
  const list=$('colonyMembers'),find=$('findLodge')
  let focused=null
  function show(open){
    panel.hidden=!open
    $('hud').classList.toggle('colonies',open)
    $('openColony').hidden=open||$('nextBeaver').hidden
    if(open)draw()
  }
  function follow(target){
    const leavingSite=!!focused
    focused=null
    pin.hidden=true
    if(target)aim(target,false,leavingSite)
    draw()
  }
  function locate(){
    focused=eco.lodgeView()
    if(focused)aim(focused,true)
    draw()
  }
  $('openColony').onclick=()=>show(true)
  $('closeColony').onclick=()=>show(false)
  $('nextBeaver').onclick=()=>follow(eco.nextBeaver())
  $('nextFamily').onclick=()=>follow(eco.nextFamily())
  find.onclick=()=>focused?follow(eco.watch()):locate()

  // A candidate can be rejected, or a family can move. Never keep the
  // camera on abandoned walls or jump unprompted to a distant new site.
  function watch(){
    if(focused){
      const p=eco.lodgeView()
      if(p&&p.family===focused.family&&p.x===focused.x&&p.z===focused.z&&p.ex===focused.ex&&p.ez===focused.ez)return p
      const target=eco.watch()
      follow(target)
      return target
    }
    return eco.watch()
  }
  function mark(camera,p){
    if(!focused)return
    point.set(p.ex,p.ey,p.ez).project(camera)
    pin.hidden=panel.hidden||Math.abs(point.x)>.84||Math.abs(point.y)>.8||Math.abs(point.z)>1
    if(pin.hidden)return
    pin.style.left=(point.x+1)*50+'%'
    pin.style.top=(1-point.y)*50+'%'
  }
  function members(r){
    const roles={Adult:0,Helper:0,Kit:0}
    while(list.childElementCount>r.members.length)list.lastElementChild.remove()
    r.members.forEach(({index,role,activity},n)=>{
      let b=list.children[n]
      if(!b){
        b=document.createElement('button')
        b.innerHTML='<span></span><span></span><svg><use href="#eye"/></svg>'
        list.append(b)
        b.onclick=()=>follow(eco.followBeaver(Number(b.dataset.index)))
      }
      b.dataset.index=index
      b.children[0].textContent=role+' '+(++roles[role])
      b.children[1].textContent=activity
      b.setAttribute('aria-pressed',String(!focused&&r.followed===index))
    })
  }
  function draw(){
    if(panel.hidden)return
    const r=eco.inspectColony()
    if(!r)return
    const p=r.site,confirmed=p?.confirmed
    $('lodgeStage').textContent=!p?(r.relocating?'Relocating':'Scouting'):
      !confirmed?'Testing a site':p.loads>=lodgeLoads?'Lodge established':'Building lodge'
    $('lodgeProgress').textContent=!p?'':confirmed?p.loads+' / '+lodgeLoads:Math.round(100*p.verified/scoutTime)+'%'
    $('lodgeProgress').title=confirmed?'Timber deliveries':'Site checks completed'
    $('lodgeTrack').hidden=!p
    $('lodgeBar').style.width=!p?'0':100*(confirmed?p.loads/lodgeLoads:p.verified/scoutTime)+'%'
    $('lodgeBearing').textContent=p?bearing(p,op.root.position):'No site yet'
    find.disabled=!p
    find.querySelector('span').textContent=focused?'Follow beaver':p&&!confirmed?'View site':'Find lodge'
    $('colonyDepth').textContent=p?Math.floor(p.depth*100)+' cm':'—'
    $('colonyFood').textContent=r.stored+' / '+cacheLimit+' loads'
    $('colonyWood').textContent=p?'≈ '+p.food+' loads':'—'
    $('colonyDams').textContent=r.dams
    const [tone,status,hint]=habitatStatus(r)
    $('colonyHabitat').dataset.tone=tone
    $('habitatStatus').textContent=status
    $('habitatHint').textContent=hint
    $('familyTitle').textContent='Family '+(r.family+1)+' · '+r.members.length+' beavers'
    $('nextFamily').hidden=r.families<2
    pin.querySelector('span').textContent=confirmed?'Entrance':'Proposed entrance'
    members(r)
  }
  function start(active,saved){
    focused=null
    pin.hidden=true
    $('nextBeaver').hidden=!active
    show(active&&saved?.open!==false)
    if(active&&saved?.focused)locate()
  }
  return {watch,start,draw,mark,state:()=>({open:!panel.hidden,focused:!!focused})}
}
