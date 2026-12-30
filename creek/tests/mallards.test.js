import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { makeMallards } from '../mallards.js'

// Two disconnected pools let us distinguish flight from swimming across land.
function pools(){
  const pond={
    near:true,far:true,
    depth(x,z){
      const d=Math.min(this.near?Math.hypot(x-1,z+7):100,this.far?Math.hypot(x-2,z-12):100)
      return d<4.8?.29+.12*Math.sin(d*.71):0
    },
    ground(x,z){return this.depth(x,z)?-this.depth(x,z):.35}
  }
  const scene=new Scene(),birds=makeMallards(scene,pond)
  return {scene,pond,birds}
}
const swimming=b=>!['away','exit','flight'].includes(b.mode)
test('mallards arrive in pairs, keep a lookout and feed with the head submerged',()=>{
  const {scene,pond,birds}=pools()
  birds.update(.5,0)
  assert.equal(birds.watch(),null)
  let tipped=false,nodded=false
  for(let j=0;j<800;j++){
    birds.update(.1,1)
    const {flock}=birds.state()
    scene.updateMatrixWorld()
    for(const b of flock){
      if(swimming(b))assert.ok(pond.depth(b.x,b.z)>0)
      if(b.mode==='nod')nodded=true
      if(b.mode!=='feed')continue
      assert.notEqual(flock[b.id^1].mode,'feed')
      const body=scene.children[0].children[b.id]
      if(body.rotation.z< -1.1 && body.children[0].matrixWorld.elements[13]<0)tipped=true
    }
  }
  assert.ok(tipped && nodded)
})
test('an active threat flushes the flock over the bank to a safe pool',()=>{
  const {birds,pond}=pools()
  for(let j=0;j<10;j++)birds.update(.9,1)
  assert.ok(birds.state().flock.every(b=>swimming(b) && b.z<0))
  assert.equal(birds.settled,6)
  const alert=[{x:1,z:-7,radius:8}]
  birds.update(.1,1,alert)
  assert.equal(birds.settled,0)
  assert.equal(birds.watch().activity,'Taking flight')
  for(let j=0;j<18;j++){
    birds.update(.9,1,alert)
    for(const b of birds.state().flock){
      if(swimming(b))assert.ok(b.z>0 && pond.depth(b.x,b.z)>.1)
      if(!pond.depth(b.x,b.z))assert.ok(b.y>pond.ground(b.x,b.z))
    }
  }
  assert.ok(birds.state().flock.every(swimming))
})
test('drying pools cause departure, then the flock returns after rewetting',()=>{
  const {birds,pond}=pools()
  for(let j=0;j<20;j++)birds.update(.5,1)
  pond.near=pond.far=false
  birds.update(.12,1)
  assert.equal(birds.watch().activity,'Leaving the wetland')
  for(let j=0;j<18;j++)birds.update(.9,1)
  assert.equal(birds.watch(),null)
  pond.near=true
  for(let j=0;j<23;j++)birds.update(.9,1)
  assert.ok(birds.state().flock.every(swimming))
})
test('a saved flight and subsequent feeding decisions resume deterministically',()=>{
  const {birds,pond}=pools(), other=makeMallards(new Scene(),pond)
  birds.update(.9,1)
  other.restore(JSON.parse(JSON.stringify(birds.state())))
  for(let j=0;j<80;j++){
    birds.update(.45,1)
    other.update(.45,1)
  }
  assert.deepEqual(birds.state(),other.state())
  assert.deepEqual(birds.watch(),other.watch())
})

test('mallards relocate when ice closes their pool',()=>{
  const {birds,pond}=pools()
  for(let j=0;j<10;j++)birds.update(.9,1)
  pond.iced=(x,z)=>z<0
  for(let j=0;j<22;j++)birds.update(.9,1)
  assert.ok(birds.state().flock.every(b=>!swimming(b)||b.z>=0))
  pond.iced=()=>true
  for(let j=0;j<16;j++)birds.update(.9,1)
  assert.equal(birds.settled,0)
})
