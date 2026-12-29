import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hydro, N, S } from '../hydro.js'

const center=(N*N-1)/2
const volume=h=>h.water.reduce((s,d)=>s+d,0)*S*S
const sediment=h=>h.water.reduce((s,d,i)=>s+d*h.turbidity[i],0)*S*S
function near(a,b,tolerance=1e-6){
  assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
}
function dryBasin(){
  const h=new Hydro()
  h.inflow=0
  for(const field of [h.bed,h.water,h.turbidity,h.flowX,h.flowZ,h.wet])field.fill(0)
  return h
}

test('bucket removes only reachable water and leaves the ground unchanged',()=>{
  const h=new Hydro(), initial=volume(h)
  assert.equal(h.scoopWater(-8,0,2),0)
  assert.equal(h.scoopWater(0,0,-1),0)
  const amount=h.scoopWater(0,0,2)
  near(amount,2)
  near(volume(h),initial-amount)
  const remaining=h.scoopWater(0,0,2)
  assert.ok(remaining>0 && remaining<2)
  near(volume(h),initial-amount-remaining)
  assert.equal(h.scoopWater(0,0,2),0)
  assert.ok(h.water.every(d=>d>=0 && Number.isFinite(d)))
  assert.deepEqual(h.bed,h.original)
  assert.equal(h.maxDepth,Math.max(...h.water))
})

test('muddy and clear water are mixed by volume through a partial scoop and pour',()=>{
  const h=dryBasin()
  h.water[center]=.8
  h.turbidity[center]=.75
  h.water[center+1]=.4
  h.turbidity[center+1]=.15
  h.pourWater(7,-3,.5,.12)
  const water=volume(h), silt=sediment(h)
  const amount=h.scoopWater(0,0,.2)
  near(amount,.2)
  const mud=h.lastScoopTurbidity
  assert.ok(mud>.15 && mud<.75)
  near(sediment(h),silt-mud*amount)
  near(h.pourWater(7,-3,amount),amount)
  near(volume(h),water)
  near(sediment(h),silt)
  assert.ok(h.turbidity.every(t=>t>=0 && t<=1))
  assert.ok(h.turbidity[center+14-6*N]>.12 && h.turbidity[center+14-6*N]<mud)
})

test('pouring splashes outward, wets the landing site and spreads without creating water',()=>{
  const h=dryBasin()
  near(h.pourWater(0,0,2,.34),2)
  assert.equal(h.moisture(0,0),1)
  assert.ok(h.flowX[center]>0 && h.flowX[center-1]<0)
  assert.ok(h.flowZ[center]>0 && h.flowZ[center-N]<0)
  assert.equal(h.maxDepth,Math.max(...h.water))
  assert.equal(h.depth(2,0),0)
  for(let n=0;n<6;n++)h.pourWater(0,0,2,.34)
  assert.equal(h.maxDepth,Math.max(...h.water))
  assert.ok(h.maxDepth>3)
  for(const [field,stride] of [[h.flowX,1],[h.flowZ,N]]){
    assert.ok(field.every((q,i)=>!q || Math.abs(q)<=2.401*h.water[q>0?i:i+stride]))
  }
  h.step(1.7)
  assert.ok(h.depth(2,0)>.001)
  assert.ok(h.water.every(d=>d>=0 && Number.isFinite(d)))
  near(volume(h),14,.0001)
})

test('fractional loads and edge pours conserve volume across transfer sequences',()=>{
  const h=dryBasin(), limit=(N-1)*S/2
  h.pourWater(0,0,2,.53)
  for(let i=0;i<80;i++){
    const amount=h.scoopWater(0,0,.227)
    near(h.pourWater(limit,-limit,amount),amount)
    near(h.pourWater(0,0,h.scoopWater(limit,-limit,.4)),amount)
  }
  near(volume(h),2,.00001)
  near(sediment(h),2*.53,.00001)
  assert.equal(h.pourWater(limit+1,0,1),0)
  assert.equal(h.flowX[N-1],0)
  assert.equal(h.flowX[2*N-1],0)
})
