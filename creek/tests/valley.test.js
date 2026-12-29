import test from 'node:test'
import assert from 'node:assert/strict'
import { Hydro, S, N } from '../hydro.js'

const middle=(N*N-1)/2
function volume(field){return field.reduce((a,b)=>a+b,0)*S*S}
function simulate(sim,seconds){
  for(let i=0;i<seconds*18;i++)sim.step(1/18)
}
test('moving creek stays in its banks at rest',()=>{
  const sim=new Hydro()
  simulate(sim,18)
  assert.ok(sim.depth(0,0)>.45)
  assert.ok(sim.flooded()<2)
  assert.ok(sim.flowZ[Math.floor(N*N/2)]>0)
})
test('five actual scoops, an earthen dam, and a breach',()=>{
  const sim=new Hydro(),original=volume(sim.bed)
  const sites=[-3.1,-5.7,-8.4,3.2,5.9]
  for(let j=0;j<5;j++){
    const amount=sim.dig(-2.8,sites[j],1.59,2)
    assert.ok(Math.abs(amount-2)<.0001)
    simulate(sim,3)
    const put=sim.drop(j-2,0,1.32,amount)
    assert.ok(Math.abs(amount-put)<.0001)
    simulate(sim,3)
  }
  assert.ok(Math.abs(volume(sim.bed)-original)<.0001)
  simulate(sim,65)
  const area=sim.flooded()
  assert.ok(area>120)
  assert.ok(sim.depth(8,-6)>.02)
  const head=sim.depth(0,-6)
  sim.dig(0,0,1.75,6)
  simulate(sim,100)
  assert.ok(sim.depth(0,-6)<head-.12)
  assert.ok(sim.flooded()<area)
  assert.ok(sim.water.every(d=>Number.isFinite(d)&&d>=0))
})
test('a dig changes the riverbed without deleting any water',()=>{
  const sim=new Hydro(),v=volume(sim.water)
  sim.dig(0,1,1.35,2);sim.drop(0,-1,1.5,2)
  assert.equal(volume(sim.water),v)
})
test('crawler ruts move soil sideways and leave a deeper imprint on saturated ground',()=>{
  const sim=new Hydro(),soil=volume(sim.bed)
  for(let i=0;i<50;i++)sim.rut(-2,0,Math.PI/2)
  assert.ok(Math.abs(volume(sim.bed)-soil)<.0001)
  assert.ok(sim.rutDepth[middle-2]>sim.rutDepth[middle-6])
  assert.ok(Math.max(...sim.rutDepth)<.18)
})
test('silt travels downstream then clears',()=>{
  const sim=new Hydro()
  sim.dig(0,0,1.35,.2)
  simulate(sim,3)
  assert.ok(sim.turbidity[middle+4*N]>.025)
  simulate(sim,42)
  assert.ok(Math.max(...sim.turbidity)<.01)
})
