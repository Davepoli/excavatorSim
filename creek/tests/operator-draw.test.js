import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { Hydro, S, N } from '../hydro.js'
import { operator, capacity } from '../operator.js'

function rig(waterMode=false){
  const h=new Hydro(),keys=new Set()
  const world={waterMode,disturb(){},imprint(){}}
  const op=operator(new Scene(),h,world,()=>{},keys)
  function run(live=false){
    const pickups=[]
    for(let i=0;op.task && i<300;i++){
      const before=op.load
      op.update(1/30)
      if(op.load>before){
        const {x,y,z}=op.tip.getWorldPosition(new Vector3())
        const {pose}=op.state()
        pickups.push({reach:Math.hypot(x-op.root.position.x,z-op.root.position.z),
          y,stick:pose[2],curl:pose[3],gain:op.load-before})
        assert.ok(op.motion.dig>0)
      }
      if(live)h.step(1/30)
    }
    assert.equal(op.task,null)
    return pickups
  }
  return {op,h,keys,run}
}

function verifyDraw(op,points,minTravel){
  assert.ok(points.length>20)
  const first=points[0],last=points.at(-1)
  assert.ok(first.reach-last.reach>minTravel)
  assert.ok(first.stick-last.stick>.18)
  assert.ok(first.curl-last.curl>.25)
  for(let i=1;i<points.length;i++){
    assert.ok(points[i].reach<points[i-1].reach)
    assert.ok(points[i].gain<.16)
  }
  assert.ok(op.motion.y>last.y+.8)
  assert.ok(op.load<=capacity)
}

test('all five guide strokes draw inward, lift real loads and empty across the creek',()=>{
  const {op,h,run}=rig()
  let delivered=0
  for(const [i,z] of [-3.1,-5.7,-8.4,3.2,5.9].entries()){
    op.command(-2.8,z)
    verifyDraw(op,run(true),2)
    assert.ok(op.load>1.8)
    delivered+=op.load
    op.command(i-2,0)
    run(true)
    assert.equal(op.load,0)
    assert.ok(Math.abs(delivered-op.moved)<1e-5)
  }
  for(let i=0;i<600;i++)h.step(1/30)
  assert.ok(h.flooded()>45)
})

test('the water stroke follows the bed and picks up a partial load from a moving stream',()=>{
  const {op,run}=rig(true)
  op.command(0,0)
  verifyDraw(op,run(true),2.3)
  assert.ok(op.water>1 && op.water<capacity)
  assert.equal(op.load,op.water)
})

test('a planned pass through a drained creek or an already excavated face stays empty',()=>{
  for(const liquid of [false,true]){
    const {op,h,run}=rig(liquid)
    op.command(0,0)
    assert.ok(op.task)
    h.water.fill(0)
    // Keep the tracks in place while lowering the whole working face.
    for(let i=0;i<h.bed.length;i++)if((i%N-(N-1)/2)*S>-4)h.bed[i]-=2
    const before=h.bed.slice()
    assert.equal(run().length,0)
    assert.equal(op.load,0)
    assert.deepEqual(h.bed,before)
  }
})

test('holding a control against a stopped edge cannot keep filling the bucket',()=>{
  for(const liquid of [false,true]){
    const {op,keys}=rig(liquid)
    keys.add('KeyF')
    for(let i=0;i<120;i++)op.update(1/60)
    const held=op.load
    assert.ok(held>0 && held<.4)
    for(let i=0;i<180;i++)op.update(1/60)
    assert.equal(op.load,held)
    assert.equal(op.motion.dig,0)
    keys.clear()
    for(let i=0;i<60;i++)op.update(1/60)
    assert.equal(op.load,held)
  }
})

test('timber still gets exactly one linkage contact without consuming soil',()=>{
  const {op,h,run}=rig()
  const goal=new Vector3(-1.5,h.ground(-1.5,0)+.7,0)
  let contacts=0
  assert.ok(op.workWood('Fell',goal,point=>{
    contacts++
    assert.ok(point.distanceTo(goal)<.12)
  }))
  assert.equal(run().length,0)
  assert.equal(contacts,1)
  assert.equal(op.load,0)
})
