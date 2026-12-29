import test from 'node:test'
import assert from 'node:assert/strict'
import {N,S} from '../hydro.js'
import {makeRecovery} from '../recovery.js'
import {startingLevel} from '../saves.js'

const middle=(N*N-1)/2
function valley(){
  const grid=()=>new Float32Array(N*N)
  const sim={logged:true,bed:grid(),water:grid(),initialWater:grid()}
  return {sim,recovery:makeRecovery(sim)}
}

test('new valleys start logged while old links keep classic settings',()=>{
  assert.equal(startingLevel(''),'logged')
  assert.equal(startingLevel('?logged'),'logged')
  for(const flag of ['classic','trees','habitat'])assert.equal(startingLevel('?'+flag),'classic')
  assert.equal(makeRecovery({logged:false}),null)
})

test('the original creek and a temporary splash cannot restore a clearing',()=>{
  const {sim,recovery}=valley()
  sim.initialWater[middle]=sim.water[middle]=.14
  recovery.update(900)
  assert.equal(sim.habitatRecovery,0)
  assert.equal(sim.recoveryAt(S,0),0)
  sim.water[middle+1]=.15
  recovery.update(3)
  assert.ok(sim.recoveryAt(S,0)<.01)
  sim.water[middle+1]=0
  recovery.update(10)
  assert.equal(sim.recoveryAt(S,0),0)
})

test('recovery spreads slowly onto nearby banks and stops at an intact ridge',()=>{
  const {sim,recovery}=valley()
  sim.water[middle]=.14
  for(let i=1;i<N*N;i+=N)sim.bed[i+(N-1)/2]=.91
  recovery.update(60)
  const early=sim.recoveryAt(-S,0)
  assert.ok(early>0 && early<.16)
  recovery.update(300)
  assert.ok(sim.recoveryAt(-S,0)>.8)
  assert.ok(sim.recoveryAt(-S,0)>sim.recoveryAt(-4*S,0))
  assert.equal(sim.recoveryAt(-7*S,0),0)
  assert.equal(sim.recoveryAt(2*S,0),0)
  sim.bed[middle+1]=0
  recovery.update(60)
  assert.ok(sim.recoveryAt(2*S,0)>0)
  sim.bed[middle-1]-=.1
  recovery.update(1)
  assert.equal(sim.recoveryAt(-S,0),0)
  assert.ok(sim.recoveryAt(-2*S,0)>0)
})

test('local growth persists through saves and recedes after drowning or drainage',()=>{
  const {sim,recovery}=valley()
  sim.water.fill(.12,middle-10,middle+11)
  recovery.update(305.8)
  const saved=structuredClone(recovery.state())
  const copy=valley()
  copy.sim.water.set(sim.water)
  copy.recovery.restore(saved)
  assert.equal(copy.sim.habitatRecovery,sim.habitatRecovery)
  assert.ok(sim.habitatRecovery>0)
  for(const r of [recovery,copy.recovery])r.update(.3)
  assert.deepEqual(copy.sim.recovery,sim.recovery)
  sim.water[middle]=.65
  recovery.update(80)
  assert.equal(sim.recoveryAt(0,0),0)
  assert.ok(sim.recoveryAt(0,S)>.7)
  sim.water.fill(0)
  recovery.update(240)
  assert.equal(sim.habitatRecovery,0)
  assert.ok(sim.recovery.every(v=>v===0))
})

test('thin sustained flow recovers stripped gullies more slowly than a wet floodplain',()=>{
  const {sim}=valley()
  sim.tributaries=[{x:-18,z:-34,mouthX:-4}]
  const growth=makeRecovery(sim),spring=middle-34*N/S-18/S
  sim.water[spring]=.003
  growth.update(60)
  assert.equal(sim.recovery[spring],0)
  sim.water[middle]=.1
  sim.water[spring]=.03
  growth.update(360)
  assert.equal(sim.recovery[middle],1)
  assert.ok(sim.recovery[spring]>.4&&sim.recovery[spring]<.5)
  assert.ok(sim.recovery[spring+1]>0)
  assert.equal(sim.recovery[spring+10],0)
  growth.update(420)
  assert.equal(sim.recovery[spring],1)
})

test('only persistent, exposed and gentle banks earn shore area again after a reload',()=>{
  const {sim,recovery}=valley()
  sim.water[middle]=.16
  recovery.update(90)
  assert.equal(sim.recoveredShore,0)
  recovery.update(510)
  const area=sim.recoveredShore
  assert.ok(area>5)
  const copy=valley()
  copy.sim.water.set(sim.water)
  copy.recovery.restore(recovery.state())
  assert.equal(copy.sim.recoveredShore,area)
  sim.bed[middle]-=.55
  sim.water[middle]+=.55
  recovery.update(1)
  copy.recovery.update(1)
  assert.ok(Math.abs(sim.recoveredShore-(copy.sim.recoveredShore-4*S*S))<1e-6)
  sim.water.fill(.2)
  recovery.update(600)
  assert.equal(sim.recoveredShore,0)
  sim.water.fill(0)
  recovery.update(1)
  assert.equal(sim.recoveredShore,0)
})
