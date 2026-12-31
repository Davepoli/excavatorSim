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

test('drag combines touching wood and leaves openings under, over and between logs',()=>{
  const sim=new Hydro(), index=(N*N-1)/2
  // Compare just the first flux update from identical conditions.
  const baseline=['water','flowX','flowZ'].map(key=>[key,sim[key].slice()])
  function flux(...logs) {
    for(const [key,field] of baseline)sim[key].set(field)
    sim.setWood(logs)
    sim.step(1/30)
    return sim.flowZ[index]
  }
  const log=(y,r=.36,z=.25)=>trunk(y,z,0,r)
  const clear=flux(), blocked=flux(log(-.34))
  assert.equal(flux(log(1)),clear)
  assert.equal(flux(log(-2)),clear)
  assert.ok(blocked>0 && blocked<.5*clear)
  for(const bypass of [flux(log(.14)),flux(log(-.55))])assert.ok(bypass>blocked && bypass<clear)

  const base=log(-.52,.18), cap=log(-.16,.18)
  assert.equal(flux(base,cap),blocked)
  assert.equal(flux(cap,base,cap),blocked)
  assert.ok(flux(base,log(0,.18))>blocked*3) // 16 cm open between logs
  const staggered=flux(base,log(-.16,.18,.5))
  assert.ok(staggered>blocked && staggered<flux(base))

  // Two ends closing the width of one face vs two covering the same half.
  const left=log(-.34,.7), right=log(-.34,.7)
  left.b.x=-.69
  right.a.x=.69
  assert.equal(flux(left,left),flux(left))
  assert.ok(flux(left,right)<flux(left)*.5)
})

test('a leaky stack builds head, a low crest spills and removing the top rows drains it',()=>{
  const sim=new Hydro(), level=()=>sim.ground(0,-1.5)+sim.depth(0,-1.5)
  const pile=[-.52,-.16,.20].map(y=>trunk(y,.25,0,.18))
  const baseline=['water','flowX','flowZ'].map(key=>[key,sim[key].slice()])
  function pool(rows){
    for(const [key,field] of baseline)sim[key].set(field)
    sim.setWood(pile.slice(0,rows))
    // Allow time for the smaller Forest Creek inlet to fill each pool.
    sim.step(20)
    const face=(N*N-1)/2
    return {head:level(),flux:sim.flowZ[face]}
  }
  const one=pool(1), two=pool(2), three=pool(3)
  assert.ok(two.head>one.head+.08 && two.head>pile[1].a.y+pile[1].radius)
  assert.ok(three.head>two.head+.06)
  assert.ok(three.flux>0 && three.flux<two.flux*.5)
  sim.setWood([pile[0]])
  sim.step(10)
  assert.ok(level()<three.head-.12)
  assert.deepEqual(sim.bed,sim.original)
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
  assert.ok(Math.abs(volume()+sim.surfaceLoss-expected)<.0001)
  assert.deepEqual(sim.bed,sim.original)
})
