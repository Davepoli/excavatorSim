import test from 'node:test'
import assert from 'node:assert/strict'
import { Hydro, N, S } from '../hydro.js'
import { sampleCreek } from '../creekAudio.js'

function pool(){
  const field=()=>new Float32Array(N*N)
  return {bed:field(),water:field().fill(.5),flowX:field(),flowZ:field()}
}

test('still water and a dry bed are silent, regardless of location',()=>{
  const h=pool()
  for(const d of [.5,0]){
    h.water.fill(d)
    if(!d)h.flowX.fill(.02)
    for(const x of [-55,0,45])assert.deepEqual(sampleCreek(h,x,2,1,0),{stream:0,rapids:0,pan:0})
  }
})

test('creek sound falls off with distance and pans with the listener',()=>{
  const sim=new Hydro()
  const bank=sampleCreek(sim,-2.5,0,1,0),turned=sampleCreek(sim,-2.5,0,-1,0)
  assert.ok(bank.stream>.45 && bank.rapids<.15)
  assert.ok(bank.pan>.5)
  assert.equal(turned.pan,-bank.pan)
  assert.equal(turned.stream,bank.stream)
  const far=sampleCreek(sim,-10,0,1,0)
  assert.ok(far.stream>0 && far.stream<.2*bank.stream)
  assert.equal(sampleCreek(sim,-22,0,1,0).stream,0)
})

test('a moving spill is audible at moderate speed, a static height difference is not',()=>{
  const h=pool(), center=(N-1)/2
  h.flowZ.fill(.26)
  const level=sampleCreek(h,0,0,1,0)
  h.bed.fill(-.24,(center+1)*N)
  const drop=sampleCreek(h,0,0,1,0)
  assert.ok(drop.rapids>level.rapids+.3)
  h.flowZ.fill(0)
  assert.equal(sampleCreek(h,0,0,1,0).rapids,0)
})

test('fast local flow stays bounded at the edge and cannot wrap to the opposite bank',()=>{
  const h=pool()
  h.flowX.fill(30,0,N)
  const bank=(N-1)*S/2-2
  const near=sampleCreek(h,0,-bank,0,1)
  assert.ok(near.pan<-.2)
  assert.ok(near.stream>0 && near.stream<=1)
  assert.ok(near.rapids>.5 && near.rapids<=1)
  assert.deepEqual(sampleCreek(h,0,bank,0,1),{stream:0,rapids:0,pan:0})
})
