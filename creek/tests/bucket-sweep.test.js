import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hydro, N, S } from '../hydro.js'

const center=(N*N-1)/2
const volume=field=>field.reduce((sum,h)=>sum+h,0)*S*S
const sediment=h=>h.water.reduce((sum,d,i)=>sum+d*h.turbidity[i],0)*S*S
function near(a,b,tolerance=1e-6){
  assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
}
function level(depth=0){
  const h=new Hydro()
  for(const field of [h.bed,h.original,h.wet,h.flowX,h.flowZ,h.turbidity])field.fill(0)
  h.water.fill(depth)
  return h
}
function edge(t,y,theta=0,z=0){
  const c=Math.cos(theta),s=Math.sin(theta)
  const point=w=>({x:t*c-w*s,y,z:z+t*s+w*c})
  return {left:point(-.69),right:point(.69)}
}

test('a stationary, sideways, rising or airborne lip collects nothing',()=>{
  const h=level(.5),before=h.water.slice()
  for(const cut of ['cutSoil','cutWater']){
    const start=edge(0,-.2)
    assert.equal(h[cut](start,start,2),0)
    assert.equal(h[cut](start,edge(0,-.2,0,.7),2),0)
    assert.equal(h[cut](start,edge(0,.1),2),0)
    assert.equal(h[cut](edge(-1,.51),edge(1,.58),2),0)
    assert.equal(h[cut](edge(-1,-.3),edge(1,-.3),0),0)
  }
  assert.deepEqual(h.bed,h.original)
  assert.deepEqual(h.water,before)
})

test('a shallow trench follows the teeth and stays above the cutting plane',()=>{
  const h=level(.15),water=h.water.slice()
  const q=h.cutSoil(edge(-1.3,-.24),edge(1.3,-.24),2)
  near(q,2.6*1.38*.24,.01)
  near(-volume(h.bed),q)
  assert.ok(h.bed[center]<-.23)
  assert.ok(h.bed.every((b,i)=>b>=-.240001 && (!b ||
    (Math.abs(i%N-(N-1)/2)*S<=1.55 && Math.abs(Math.floor(i/N)-(N-1)/2)*S<=.94))))
  assert.deepEqual(h.water,water)
  assert.equal(h.cutSoil(edge(-1.3,0),edge(1.3,0),2),0)
})

test('swept volume is consistent across headings and frame rates, including slumping',()=>{
  const h=level()
  for(const [angle,frames] of [[0,1],[0,120],[.37,30],[Math.PI/4,144]]){
    h.bed.fill(0)
    const at=i=>edge(-1.3+i*2.6/frames,-.55,angle)
    let q=0
    for(let i=0;i<frames;i++)q+=h.cutSoil(at(i),at(i+1),2-q)
    near(q,2.6*1.38*.55,.04)
    near(-volume(h.bed),q,.00001)
    near(h.drop(6,0,1.3,q),q)
    near(volume(h.bed),0,.00001)
  }
})

test('the cut honors capacity, bedrock and tilt across the edge',()=>{
  const h=level()
  const a=edge(-1,-.3),b=edge(1,-.3)
  a.right.y=b.right.y=.3
  const q=h.cutSoil(a,b,.12)
  near(q,.12)
  near(-volume(h.bed),q)
  assert.ok(h.bed[center-N-2]<0)
  assert.equal(h.bed[center+N-2],0)
  assert.equal(h.ground(1,0),0)
  h.bed.fill(-4.4)
  assert.equal(h.cutSoil(edge(-1,-5),edge(1,-5),2),0)
})

test('water and suspended silt transfer only from the submerged sweep',()=>{
  const h=level(.5),original=volume(h.water)
  h.turbidity[center]=.8
  h.flowX[center]=.4
  h.flowZ[center-N]=-.2
  const silt=sediment(h)
  const q=h.cutWater(edge(-1.25,.25),edge(1.25,.25),2)
  near(q,2.5*1.38*.25,.01)
  near(volume(h.water)+q,original)
  near(h.water[center],.25,.005)
  near(h.flowX[center],.4*h.water[center]/.5)
  near(h.flowZ[center-N],-.2*h.water[center]/.5)
  assert.equal(h.depth(0,1),.5)
  assert.ok(h.water.every(d=>d>=.25))
  assert.deepEqual(h.bed,h.original)
  near(sediment(h)+q*h.lastScoopTurbidity,silt)
  near(h.pourWater(7,3,q),q)
  near(volume(h.water),original)
  near(sediment(h),silt)
  assert.equal(h.maxDepth,Math.max(...h.water))
})
