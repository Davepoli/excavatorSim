import test from 'node:test'
import assert from 'node:assert/strict'
import {Hydro,N,S} from '../hydro.js'
import {makeErosion} from '../erosion.js'

const mid=(N*N-1)/2
const volume=a=>a.reduce((total,d)=>total+d,0)*S*S
function close(a,b,epsilon=1e-9){
  assert.ok(Math.abs(a-b)<epsilon,`${a} vs ${b}`)
}
function basin(){
  const grid=()=>new Float32Array(N*N)
  return {bed:grid(),water:grid(),initialWater:grid(),original:grid(),rutDepth:grid(),
    flowX:grid(),flowZ:grid(),inlet:new Float32Array(N),inflow:0}
}

test('four outgoing faces share a finite load and reversed flow returns it only one cell per step',()=>{
  const h=basin(),e=makeErosion(h)
  h.water.fill(.5)
  h.sediment[mid]=.01
  h.flowX[mid]=.5;h.flowX[mid-1]=-.5
  h.flowZ[mid]=.5;h.flowZ[mid-N]=-.5
  e.transport(.125)
  close(h.sediment[mid],0)
  for(const offset of [1,-1,N,-N])close(h.sediment[mid+offset],.0025)
  h.flowX[mid]=-.5;h.flowX[mid-1]=.5
  h.flowZ[mid]=-.5;h.flowZ[mid-N]=.5
  e.transport(.125)
  close(h.sediment[mid],.0025)
  close(volume(h.sediment),.01*S*S)
  const out=N*(N-1)+3
  h.sediment[out]=.002
  h.flowZ[out]=1
  e.transport(.125)
  close(e.exported,.001*S*S)
  close(volume(h.sediment)+e.exported,.012*S*S)
})

test('a plunging jet scours a pool even at low mean speed and a fast leak wears both shoulders',()=>{
  const h=basin(),e=makeErosion(h)
  h.water[mid]=.6;h.water[mid-N]=.15
  h.flowZ[mid-N]=.125
  e.exchange(.4)
  assert.equal(h.bed[mid],0)
  h.bed[mid-N]=1
  e.exchange(.4)
  assert.ok(h.bed[mid]<0)
  close(-h.bed[mid],h.sediment[mid])
  const leak=mid+10
  h.water[leak]=.2
  h.bed[leak-1]=h.bed[leak+1]=.3
  h.flowZ[leak]=h.flowZ[leak-N]=.42
  const water=volume(h.water),before=volume(h.bed)+volume(h.sediment)
  e.exchange(.4)
  assert.ok(h.bed[leak]<0 && h.bed[leak-1]<.3 && h.bed[leak+1]<.3)
  assert.equal(h.bed[leak-2],0)
  close(volume(h.water),water)
  close(volume(h.bed)+volume(h.sediment),before)
  close(e.eroded,volume(h.sediment))
})

test('half-rate erosion slows both the spillway and its banks without slowing settling',()=>{
  const h=basin(),jet=mid+5,pond=mid+10
  h.water[mid]=h.water[jet]=h.water[pond]=.5
  h.initialWater[mid+1]=.25 // bare bank
  h.original[mid+1]=h.bed[mid+1]=.25
  const e=makeErosion(h)
  h.flowZ[mid]=h.flowZ[mid-N]=1 // 2 m/s
  h.flowZ[jet]=h.flowZ[jet-N]=2 // reaches the per-second cut limit
  h.sediment[pond]=.005
  e.exchange(.4)
  close(-h.bed[mid],.4*.5*(4-1.05)*.00048)
  close(.25-h.bed[mid+1],-h.bed[mid]*.55,1e-8)
  close(-h.bed[jet],.4*.002)
  close(h.bed[pond],.005*(1-Math.exp(-.4*.022/.5)))
})

test('grass slows bank erosion and no water can cut below the excavation floor',()=>{
  const h=basin()
  h.initialWater[mid+1]=.3
  h.water[mid]=.2
  h.original[mid-1]=h.bed[mid-1]=h.original[mid+1]=h.bed[mid+1]=.22
  const e=makeErosion(h)
  h.flowZ[mid]=h.flowZ[mid-N]=.4
  e.exchange(.4)
  assert.ok(e.change[mid+1]<2*e.change[mid-1] && e.change[mid-1]<0)
  const i=mid+7
  h.bed[i]=-4.4
  const floor=h.bed[i]
  h.water[i]=.4
  h.flowX[i]=h.flowX[i-1]=1
  e.exchange(.4)
  assert.equal(h.bed[i],floor)
})

test('a quiet pond gradually gains bed height and a flush carries the deposit away again',()=>{
  const h=basin(),e=makeErosion(h)
  h.water[mid]=.5
  h.sediment[mid]=.005
  e.exchange(.4)
  assert.ok(h.bed[mid]>0 && h.sediment[mid]>.004)
  for(let n=0;n<100;n++)e.exchange(.4)
  const raised=h.bed[mid]
  assert.ok(raised>.003 && raised<.005)
  h.flowZ[mid]=h.flowZ[mid-N]=.4
  e.exchange(.4)
  assert.ok(h.bed[mid]<raised)
  close(h.bed[mid]+h.sediment[mid],.005)
  h.water[mid]=0
  e.exchange(.4)
  close(h.bed[mid],.005)
  assert.ok(h.sediment[mid]>=0)
  close(e.deposited-e.eroded,volume(h.bed))
})

test('version 7 saves preserve deposits, suspended fines and timing, older saves keep earthworks',()=>{
  const h=basin(),e=makeErosion(h)
  h.bed[mid]=1.25;h.water[mid]=.35;h.sediment[mid]=.003
  e.exchange(.4);e.exchange(.25)
  const saved=structuredClone(e.state()),bed=h.bed.slice()
  assert.ok(saved.deposited>0)
  e.exchange(.18)
  const expected=e.state()
  h.bed.set(bed)
  e.restore(saved)
  assert.deepEqual(e.state(),saved)
  e.exchange(.18)
  assert.deepEqual(e.state(),expected)
  h.bed[mid]-=.25
  e.exchange(.4)
  assert.ok(e.change[mid]<saved.change[mid],'recutting resets the local layer')
  const dug=h.bed.slice()
  e.restore(undefined)
  assert.deepEqual(h.bed,dug)
  assert.equal(volume(h.sediment),0)
  assert.equal(e.deposited+e.eroded+volume(e.change),0)
})

test('High Valley stays stable until a real five-load dam forms a pool and a spillway',()=>{
  const h=new Hydro('expert'),e=makeErosion(h)
  h.step(15)
  assert.ok(e.eroded<.001 && h.flooded()<1)
  const pits=[-3.1,-5.7,-8.4,3.2,5.9]
  for(let j=0;j<5;j++)h.drop(j-2,0,1.32,h.dig(-2.8,pits[j],1.59,2))
  const solid=volume(h.bed)+volume(h.sediment)+e.exported-e.imported
  h.step(60)
  assert.ok(h.flooded()>5 && e.eroded>.04 && e.deposited>.005)
  let scour=0,upstream=0
  for(let z=1;z<=6;z++)for(let x=-7;x<=7;x++){
    scour=Math.max(scour,-e.change[mid+z*N+x])
    upstream+=Math.max(0,e.change[mid-z*N+x])*S*S
  }
  assert.ok(scour>.01 && scour<.25)
  assert.ok(upstream>0)
  assert.ok(h.sediment.every(v=>Number.isFinite(v)&&v>=0))
  close(volume(h.bed)+volume(h.sediment)+e.exported-e.imported,solid,1e-7)
})

test('survey rate measures recent net motion in simulated seconds and ignores earthworks and loads',()=>{
  const h=basin(),e=makeErosion(h)
  h.water[mid]=.5
  h.flowZ[mid]=h.flowZ[mid-N]=1
  for(let n=0;n<5;n++)e.exchange(.4)
  assert.ok(e.rate[mid]<0)
  close(e.rate[mid],e.change[mid]/2)
  h.flowZ.fill(0)
  const before=e.change[mid]
  for(let n=0;n<4;n++)e.exchange(.55)
  assert.ok(e.rate[mid]>0)
  close(e.rate[mid],(e.change[mid]-before)/2.2)
  const saved=e.state()
  e.restore(saved)
  assert.equal(e.rate[mid],0)
  h.sediment.fill(0)
  e.exchange(2)
  assert.equal(e.rate[mid],0)
  h.bed[mid]+=.2
  e.exchange(2)
  assert.equal(e.rate[mid],0)
  assert.equal(e.change[mid],0)
})
