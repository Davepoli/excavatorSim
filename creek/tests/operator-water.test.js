import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Hydro, S } from '../hydro.js'
import { operator, capacity } from '../operator.js'

function setup(){
  const scene=new Scene(),h=new Hydro(),keys=new Set()
  const world={waterMode:true,disturb(){},imprint(){}}
  const op=operator(scene,h,world,()=>{},keys)
  const volume=()=>h.water.reduce((total,d)=>total+d,0)*S*S+op.water
  function stroke(){
    let stream=false
    for(let i=0;i<600&&op.task;i++){
      op.update(1/60)
      if(op.motion.water)assert.equal(op.motion.wet,1)
      stream ||= scene.getObjectByName('Bucket pour').visible
    }
    assert.equal(op.task,null)
    return stream
  }
  return {scene,h,keys,world,op,volume,stroke}
}

test('bucket transfers water and silt to a dry site, including across saves and mode changes',()=>{
  const {h,world,op,volume,stroke}=setup()
  const original=volume(),bed=h.bed.slice()
  h.turbidity.fill(.64)
  op.command(0,0)
  world.waterMode=false
  stroke()
  assert.ok(op.water>1.95 && op.water<=capacity)
  assert.equal(op.load,op.water)
  assert.ok(Math.abs(volume()-original)<1e-5)
  const saved=JSON.parse(JSON.stringify(op.state()))
  op.restore(saved)
  assert.equal(op.water,saved.water)
  assert.ok(Math.abs(saved.turbidity-.64)<1e-5)
  assert.equal(h.depth(-3.3,0),0)
  op.command(-3.3,0)
  assert.equal(stroke(),true)
  assert.equal(op.moved,0)
  assert.equal(op.load,0)
  assert.equal(op.water,0)
  assert.ok(h.depth(-3.3,0)>.05)
  assert.ok(Math.abs(volume()-original)<1e-5)
  assert.deepEqual(h.bed,bed)
})

test('manual strokes scoop only after submersion and release water on opening',()=>{
  const {h,keys,op,volume}=setup()
  const initial=volume(),bed=h.bed.slice()
  const hold=(key,n)=>{
    keys.add(key)
    for(let i=0;i<n;i++)op.update(1/60)
    keys.clear()
  }
  hold('KeyF',10)
  assert.equal(op.load,0)
  hold('KeyF',110)
  assert.ok(op.water>.02)
  const held=op.water
  hold('KeyR',180)
  assert.equal(op.water,held)
  hold('KeyY',150)
  assert.equal(op.water,0)
  assert.ok(Math.abs(volume()-initial)<1e-5)
  assert.deepEqual(h.bed,bed)
})

test('dry water-mode clicks do nothing; soil mode still cuts submerged terrain',()=>{
  const {h,world,op,volume,stroke}=setup()
  const original=volume()
  assert.equal(op.check(-2.8,-3.1,false,false),'')
  assert.ok(op.check(-2.8,-3.1,false,true))
  op.command(-2.8,-3.1)
  assert.equal(op.task,null)
  world.waterMode=false
  const bed=h.ground(0,0)
  op.command(0,0)
  stroke()
  assert.ok(h.ground(0,0)<bed)
  assert.ok(op.load>1.9)
  assert.equal(op.water,0)
  world.waterMode=true
  op.command(-2.8,-3.1)
  assert.equal(stroke(),false)
  assert.equal(op.load,0)
  assert.ok(op.moved>1.9)
  assert.equal(volume(),original)
})

test('roof spray clears without changing the bucket or the water grid',()=>{
  const {op,h,scene,volume}=setup()
  const start=volume()
  h.rain=h.climate.storm=h.climate.film=1
  for(let i=0;i<30;i++)op.update(1/30)
  const spray=scene.getObjectByName('Water spray')
  assert.ok(spray.count>0)
  h.rain=h.climate.storm=h.climate.film=0
  for(let i=0;i<20;i++)op.update(1/30)
  assert.equal(spray.count,0)
  assert.equal(volume(),start)
  assert.equal(op.load,0)
})
