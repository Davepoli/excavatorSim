import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { Hydro, S } from '../hydro.js'
import { operator } from '../operator.js'
import { Timber } from '../timber.js'

function setup(){
  const scene=new Scene(),h=new Hydro(),keys=new Set()
  const world={compact:true,waterMode:false,disturb(){},imprint(){}}
  const op=operator(scene,h,world,()=>{},keys)
  function run(){
    let loaded=0,emptied=0
    for(let i=0;op.task&&i<300;i++){
      op.update(1/30)
      if(op.motion.dig)loaded++
      if(op.motion.dump)emptied++
      assert.ok(op.load<=op.capacity)
    }
    assert.equal(op.task,null)
    return {loaded,emptied}
  }
  return {scene,h,keys,world,op,run}
}

const volume=field=>field.reduce((sum,n)=>sum+n,0)*S*S

test('compact linkage cuts a narrower trench, takes a partial bite near the tracks and deposits the payload',()=>{
  const {h,world,op,run}=setup()
  assert.ok(op.root.getObjectByName('Rubber tracks'))
  assert.ok(op.root.getObjectByName('Four-tooth trench bucket'))
  assert.equal(op.capacity,.35)
  assert.equal(op.scale,.635)
  assert.ok(op.house.localToWorld(op.cabEye.clone()).y-op.root.position.y>2)
  // Another driver may be created in the same world after this one.
  world.compact=false
  assert.equal(op.check(-4.58,0),'')
  assert.match(op.check(0,0),/reach/)
  const initial=volume(h.bed)
  const cut=h.cutSoil.bind(h)
  h.cutSoil=(a,b,q)=>{
    assert.ok(Math.abs(a.left.distanceTo(a.right)-.745)<.001)
    return cut(a,b,q)
  }
  op.command(-4.58,0)
  assert.ok(run().loaded>20)
  assert.ok(op.load>.18&&op.load<op.capacity)
  assert.ok(Math.abs(volume(h.bed)+op.load-initial)<1e-5)
  op.command(-6.8,3.8)
  assert.ok(run().emptied>6)
  assert.equal(op.load,0)
  op.command(-3,2)
  assert.ok(run().loaded>20)
  assert.ok(Math.abs(op.capacity-op.load)<1e-5)
  op.command(-6.8,3.8)
  run()
  assert.equal(op.load,0)
  assert.ok(Math.abs(volume(h.bed)-initial)<1e-5)
})

test('compact water load survives restore and pours onto dry ground with no bed changes',()=>{
  const {h,world,op,run}=setup()
  const initial=volume(h.water),bed=h.bed.slice()
  world.waterMode=true
  op.command(-1.4,0)
  assert.ok(run().loaded>12)
  const saved=op.state()
  assert.ok(saved.water>.18&&saved.water<=op.capacity)
  op.restore(saved)
  world.waterMode=false
  assert.ok(Math.abs(volume(h.water)+op.water-initial)<1e-5)
  op.command(-6.8,3.8)
  assert.ok(run().emptied>12)
  assert.ok(h.depth(-6.8,3.8)>.01)
  assert.ok(Math.abs(volume(h.water)-initial)<1e-5)
  assert.deepEqual(h.bed,bed)
  assert.equal(op.load,0)
})

test('compact tracks pass a narrow tree gap and leave lighter ruts, restore clears drive and arm work',()=>{
  const {h,op,world,keys}=setup()
  const timber=new Timber(h),start=op.state()
  for(const z of [-1.22,1.22]){
    const x=-5.4,y=h.ground(x,z)
    timber.add({id:String(z),kind:'tree',a:[x,y,z],b:[x,y+4,z],radius:.12})
  }
  assert.equal(timber.blocked(-5.4,0),true)
  world.blocked=timber.blocked.bind(timber)
  const imprints=[]
  world.imprint=(x,z,yaw,scale)=>imprints.push(scale)
  keys.add('KeyW')
  for(let i=0;i<36;i++)op.update(1/30)
  assert.ok(op.root.position.x>start.x+.85)
  assert.ok(imprints.length>2&&imprints.every(s=>s===op.scale))
  assert.ok(h.rutDepth.some(d=>d>0))
  assert.ok(op.speed>0)
  keys.clear()
  op.restore(start)
  assert.equal(op.speed,0)
  assert.equal(op.active,false)
  assert.equal(op.motion.drive,0)
  op.command(-3,2)
  op.update(1/30)
  assert.ok(op.task)
  op.restore(start)
  assert.equal(op.task,null)
  assert.ok(Math.abs(op.root.position.x-start.x)<1e-6)
  h.rutDepth.fill(0)
  h.rut(-7,0,0,op.scale)
  const light=volume(h.rutDepth)
  h.rutDepth.fill(0)
  h.rut(-7,0,0)
  assert.ok(light>0&&light<volume(h.rutDepth)*.6)
})

test('compact timber command reaches the selected trunk with the same physical teeth',()=>{
  const {h,op,run}=setup()
  const target=new Vector3(-3,h.ground(-3,0)+.55,0)
  let contacts=0
  assert.ok(op.workWood('Fell',target,point=>{
    contacts++
    assert.ok(point.distanceTo(target)<.1)
  }))
  assert.equal(run().loaded,0)
  assert.equal(contacts,1)
  assert.equal(op.load,0)
})

test('compact manual hydraulics stop collecting at rest and release on opening',()=>{
  const {keys,op}=setup()
  function hold(key,frames){
    keys.add(key)
    for(let i=0;i<frames;i++)op.update(1/60)
    keys.clear()
  }
  hold('KeyF',120)
  const held=op.load
  assert.ok(held>0&&held<op.capacity)
  hold('KeyF',120)
  assert.equal(op.load,held)
  assert.equal(op.motion.dig,0)
  hold('KeyR',180)
  assert.equal(op.load,held)
  hold('KeyY',120)
  assert.equal(op.load,0)
})
