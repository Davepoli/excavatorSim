import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Hydro, S, N } from '../hydro.js'

function trunk(y,z=0,angle=0,radius=.31) {
  const x=3*Math.cos(angle), dz=3*Math.sin(angle)
  return {a:new Vector3(-x,y,z-dz), b:new Vector3(x,y,z+dz), radius}
}

test('a trunk across the creek impounds water and removing it releases the pool',()=>{
  const sim=new Hydro()
  sim.setWood([trunk(-.26,0,Math.PI/2)])
  sim.step(10)
  const aligned=sim.depth(0,-1.5)
  sim.setWood([trunk(-.26)])
  sim.step(10)
  const backedUp=sim.depth(0,-1.5)
  assert.ok(backedUp>aligned+.08)
  sim.setWood([])
  sim.step(12)
  assert.ok(sim.depth(0,-1.5)<backedUp-.08)
  assert.deepEqual(sim.bed,sim.original)
})

test('drag responds to bed contact, leaks, and water passing under or over wood',()=>{
  const sim=new Hydro(), index=(N*N-1)/2
  // Compare just the first flux update from identical conditions.
  const baseline=['water','flowX','flowZ'].map(key=>[key,sim[key].slice()])
  function flux(y) {
    for(const [key,field] of baseline)sim[key].set(field)
    sim.setWood(y===null?[]:[trunk(y,.25,0,.36)])
    sim.step(1/30)
    return sim.flowZ[index]
  }
  const clear=flux(null), blocked=flux(-.35)
  assert.equal(flux(1),clear)
  assert.equal(flux(-2),clear)
  assert.ok(blocked>0 && blocked<.5*clear)
  for(const bypass of [flux(.14),flux(-.55)])assert.ok(bypass>blocked && bypass<clear)
})

test('moving and crossing tree trunks preserve the water budget',()=>{
  const sim=new Hydro(), dt=1/30
  const volume=()=>sim.water.reduce((sum,h)=>sum+h,0)*S*S
  let expected=volume()
  for(let n=0;n<360;n++){
    if(n%5===0)sim.setWood([trunk(-.19,n*.012-2,n*Math.PI/180,.24),trunk(-.41,-.25,.25,.19)])
    sim.step(dt)
    let outflow=0
    for(let i=N*(N-1);i<N*N;i++)outflow+=sim.flowZ[i]*S
    expected+=(sim.inflow-outflow)*dt
  }
  assert.ok(sim.water.every(h=>Number.isFinite(h)&&h>=0))
  assert.ok(Math.abs(volume()-expected)<.0001)
  assert.deepEqual(sim.bed,sim.original)
})
