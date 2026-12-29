import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {Timber} from '../timber.js'
import {operator} from '../operator.js'
import {makeWoodTools} from '../woodTools.js'
import {makeBrush} from '../brush.js'
import {makeColony} from '../beavers.js'

test('survey follows a side stream, ignores dry, drifting and unhandled wood, and detects a plugged gap',()=>{
  const h=Object.create(Hydro.prototype),field=n=>new Float32Array(N*N).fill(n)
  Object.assign(h,{bed:field(-.6),water:field(.6),flowX:field(-.21),flowZ:field(0),woodFaces:new Map()})
  const timber=new Timber(h),x=11.25
  const logs=[-.45,-.05].map((y,i)=>timber.add({kind:'log',id:'l'+i,radius:.15,a:[x,y,-2],b:[x,y,2]}))
  const openings=()=>timber.damSites().flatMap(s=>s.gaps).filter(g=>g.z===0)
  timber.refreshWater()
  assert.equal(openings().length,0)
  logs[0].placed=true
  logs[0].vb.z=.55
  assert.equal(openings().length,0)
  logs[0].vb.z=0
  h.flowX.fill(0);h.flowZ.fill(.15)
  assert.equal(openings().length,0)
  h.flowX.fill(-.21);h.flowZ.fill(0)
  const [leak]=openings()
  assert.ok(Math.abs(leak.y+.25)<.001&&Math.abs(leak.need-.10)<.001)
  assert.ok(leak.upX>.99)
  timber.beaverBrush=[{x,z:0,y:leak.y,size:.9,a:Math.PI/2,packed:true}]
  timber.refreshWater()
  assert.equal(openings().length,0)
  timber.beaverBrush[0].removed=true
  timber.refreshWater()
  assert.equal(openings().length,1)
  h.water.fill(0)
  assert.equal(openings().length,0)
})

test('the 308 sweeps forks into an unfinished dam and the colony adds brush and upstream mud',()=>{
  const h=new Hydro('expert'),timber=new Timber(h),sticks=[],colony=makeColony(h,timber,sticks)
  const ground=h.ground(-5,-3)
  const tree=timber.add({kind:'tree',id:'supply',radius:.17,species:'forage',
    a:[-5,ground,-3],b:[-5,ground+5,-3]})
  // Three starter logs with the top course missing. Let each one find
  // its footing before adding the next, then approach from the west bank.
  const logs=[]
  for(const [id,length,radius,z] of [[6,4.1,.24,.25],[8,2.4,.175,-.25],[9,2.13,.14,-.65]]){
    const t=timber.add({kind:'log',id:'log'+id,radius,a:[-length/2,1.5,z],b:[length/2,1.5,z]})
    assert.ok(timber.grip(t,t.a.clone().lerp(t.b,.5)))
    timber.release()
    logs.push(t)
    for(let i=0;i<60;i++){h.step(.2);timber.step(.2)}
  }
  const keys=new Set(),scene=new Scene(),world={compact:true,blocked:()=>false,imprint(){},disturb(){}}
  const op=operator(scene,h,world,()=>{},keys)
  op.restore({...op.state(),x:-6.4,z:-2.3,pose:[Math.PI/2,.83,-1.7,-.82]})
  const wood=makeWoodTools(scene,h,timber,op,world,()=>{},keys)
  const forks=[-3.1,-2.6,-2.1,-1.6].map((z,i)=>({x:-3.3,z,y:h.ground(-3.3,z),sx:1,sy:1,sz:1,angle:i*.65}))
  const brush=timber.brush=makeBrush(h,timber,forks,()=>{})
  function frame(){
    const dt=1/30,prev=op.task
    op.update(dt)
    const tools=wood.move(dt,prev)
    if(op.motion.advance>0)brush.pushBrush(op.blade,op.motion.advance)
    h.step(dt)
    timber.step(dt,tools)
  }
  op.setBlade(2)
  for(let i=0;i<30;i++)frame()
  keys.add('KeyW')
  for(let i=0;i<210&&op.root.position.x< -3.17;i++)frame()
  keys.clear()
  for(let i=0;i<330;i++)frame()
  assert.ok(timber.lodged>=2)
  const level=()=>h.ground(0,-2.5)+h.depth(0,-2.5)
  const soil=()=>h.bed.reduce((a,b)=>a+b,0)*S*S
  const start=level(),mass=soil(),stages=new Set()
  function advance(seconds){
    for(let i=0;i<seconds*5;i++){
      h.step(.2);timber.step(.2);colony.advance(.2)
      for(const w of colony.workers)stages.add(w.phase)
    }
  }
  advance(70)
  assert.ok(logs.some(t=>t.id===colony.dams[0].log))
  assert.ok(tree.harvest>0&&timber.packed>=2)
  for(const phase of ['carry','weave','scoopMud','carryMud','pack'])assert.ok(stages.has(phase),phase)
  assert.ok(sticks.some(s=>s.packed&&s.mud>0&&!s.removed))
  assert.ok(Math.abs(soil()-mass)<.0001,'upstream borrow and deposited mud should balance')
  const pool=level()
  assert.ok(pool>start+.08,'the repaired dam should hold a higher water surface')
  for(const [i,t] of logs.entries()){
    const pt=t.a.clone().lerp(t.b,.5)
    assert.ok(timber.grip(t,pt))
    timber.carry(pt.set(-10,1,i*1.5),0,.5)
    timber.release()
  }
  advance(14)
  assert.equal(timber.lodged,0)
  assert.equal(timber.packed,0)
  assert.ok(level()<pool-.08,'removing the logs should release the pool')
})
