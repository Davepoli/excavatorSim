import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro, N, S, elevation} from '../hydro.js'
import {operator} from '../operator.js'

test('default and explicit classic levels keep the original creek and flow',()=>{
  const h=new Hydro(),classic=new Hydro('classic')
  assert.equal(h.logged,false)
  assert.equal(classic.logged,false)
  for(const name of ['original','bed','initialWater','flowX','flowZ']){
    assert.deepEqual(classic[name],h[name])
  }
  const mid=(N-1)/2
  for(let i=0;i<N*N;i++){
    const x=(i%N-mid)*S,z=(Math.floor(i/N)-mid)*S
    assert.equal(h.bed[i],Math.fround(elevation(x,z)))
  }
})

test('logged valley needs connected channels to flood the two eastern basins',()=>{
  const h=new Hydro('logged'),keys=new Set()
  const world={waterMode:false,disturb(){},imprint(){}}
  const op=operator(new Scene(),h,world,()=>{},keys)
  function tick(){op.update(1/30);h.step(1/30)}
  function stroke(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;op.task && i<300;i++)tick()
    assert.equal(op.task,null)
  }
  function driveTo(x){
    keys.add('KeyW')
    for(let i=0;i<360 && op.root.position.x<x-.38;i++)tick()
    keys.clear()
    for(let i=0;i<30;i++)tick()
    assert.ok(Math.abs(op.root.position.x-x)<.4)
  }
  assert.equal(h.logged,true)
  assert.equal(h.flooded(),0)
  assert.ok(h.ground(4,-5)>h.ground(7,-5)+.4)
  assert.ok(h.ground(10,-5)>h.ground(14,-5)+.4)
  for(const [i,z] of [-3.1,-5.7,-8.4,3.2,5.9].entries()){
    stroke(-2.8,z)
    assert.ok(op.load>1.8)
    stroke(i-2,0)
  }
  h.step(100)
  assert.ok(h.flooded()>75 && h.flooded()<430)
  assert.equal(h.depth(7,-5),0)
  assert.equal(h.depth(14,-5),0)

  // Cut the levee, placing the spoil across the gravel spill channel.
  driveTo(-2.2)
  stroke(4,-5)
  stroke(4,0)
  h.step(20)
  assert.ok(h.depth(7,-5)>.08)
  assert.equal(h.depth(14,-5),0)

  // Cross the working dam and open the old logging track from the west.
  driveTo(4)
  stroke(10.3,-5)
  stroke(7,3)
  h.step(180)
  assert.ok(h.flooded()>=700)
  for(const [x,z] of [[14,-5],[20,-12],[14,-24],[22,4]])assert.ok(h.depth(x,z)>.055)
  assert.ok(h.water.every(d=>Number.isFinite(d) && d>=0))
  const lost=h.bed.reduce((sum,b,i)=>sum+h.original[i]-b,0)*S*S
  assert.ok(Math.abs(lost)<.0001)
})
