import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Hydro,N} from '../hydro.js'
import {Timber} from '../timber.js'

function terrain(){
  return {ground:()=>0,depth:()=>0,flowX:new Float32Array(N*N),flowZ:new Float32Array(N*N)}
}
function tree(sim,species='alder',x=0,z=0,y=0){
  return sim.add({id:'tree',kind:'tree',species,a:[x,y,z],b:[x,y+6.2,z],radius:.12})
}
test('bucket excavation undermines only the nearby tree, which falls toward the unsupported side',()=>{
  const h=new Hydro(),sim=new Timber(h),x=-4.2,z=-6.8
  const t=tree(sim,'alder',x,z,h.ground(x,z))
  sim.step(.4)
  assert.equal(t.loss,0)
  h.dig(x+4,z,1.59,2)
  sim.step(.4)
  assert.equal(t.state,'rooted')
  h.dig(x+.8,z,1.59,2)
  sim.step(.4)
  assert.equal(t.state,'falling')
  assert.ok(t.b.x>t.a.x)
  sim.step(3)
  assert.equal(t.state,'loose')
  assert.ok(Math.abs(t.a.distanceTo(t.b)-t.length)<1e-6)
})
test('brief floods recede, sustained flooding causes failure and species respond at different times',()=>{
  for(const species of ['pine','willow']){
    const h=terrain(),sim=new Timber(h),t=tree(sim,species)
    sim.step(.3)
    h.depth=()=>.38
    sim.step(2)
    assert.ok(t.waterStress>0)
    h.depth=()=>0
    sim.step(6)
    assert.equal(t.waterStress,0)
    h.depth=()=>.45
    for(let i=0;i<25;i++)sim.step(1)
    if(species==='pine')assert.equal(t.state,'loose')
    else{
      assert.equal(t.state,'rooted')
      for(let i=0;i<78;i++)sim.step(1)
      assert.equal(t.state,'rooted')
      for(let i=0;i<10;i++)sim.step(1)
      assert.equal(t.state,'loose')
    }
  }
})
test('a moving bucket can push a standing tree, lift and rotate it, save, then release into current',()=>{
  const h=terrain(),sim=new Timber(h),t=tree(sim)
  sim.push(new Vector3(-.84,2,0),new Vector3(-.27,2,0))
  assert.equal(t.state,'falling')
  sim.step(3)
  const tip=t.a.clone().lerp(t.b,.5)
  assert.equal(sim.grip(t,tip),true)
  tip.y=3
  for(let i=0;i<48;i++)sim.carry(tip,1,1/36)
  assert.ok(t.b.z-t.a.z>6)
  assert.ok(t.a.y>2.99)
  const loaded=new Timber(h),copy=tree(loaded)
  loaded.restore(JSON.parse(JSON.stringify(sim.state())))
  assert.equal(loaded.held,copy)
  assert.deepEqual(copy.b,t.b)
  h.depth=()=>1.5
  h.flowX.fill(.85)
  loaded.release()
  loaded.step(4)
  assert.equal(copy.state,'loose')
  assert.ok(copy.a.y>1.3 && copy.a.y<1.6)
  assert.ok(copy.a.x>t.a.x+1)
  assert.ok(Math.abs(copy.a.distanceTo(copy.b)-copy.length)<1e-6)
})
test('a sapling registered on an already excavated site cannot stand in midair',()=>{
  const sim=new Timber(terrain()),t=tree(sim,'willow',2,1,.6)
  sim.step(.1)
  assert.equal(t.state,'falling')
})
test('branch supply follows a salvaged trunk through lifting, drifting and reloading',()=>{
  const h=terrain(),sim=new Timber(h),t=tree(sim)
  assert.equal(sim.takeBranch(t),false)
  sim.fell(t,new Vector3(1,0,0),'Beaver cut')
  sim.step(3)
  for(let i=0;i<4;i++)assert.equal(sim.takeBranch(t),true)
  assert.equal(sim.grip(t,t.a),true)
  assert.equal(sim.takeBranch(t),false)
  const rebuilt=new Timber(h),source=tree(rebuilt)
  rebuilt.restore(JSON.parse(JSON.stringify(sim.state())))
  assert.equal(source.harvest,4/t.yield)
  assert.equal(source.cause,'Beaver cut')
  rebuilt.release()
  for(let i=4;i<t.yield;i++)assert.ok(rebuilt.takeBranch(source))
  assert.equal(source.harvest,1)
  assert.equal(rebuilt.takeBranch(source),false)
  assert.equal(source.state,'loose')
  assert.ok(rebuilt.grip(source,source.a))
})
test('shallow shoreline water does not topple trees and submerged stumps stay anchored',()=>{
  const h=terrain(),sim=new Timber(h),t=tree(sim,'pine')
  const s=sim.add({id:'stump',kind:'stump',radius:.22,a:[4,0,0],b:[4,.4,0]})
  h.depth=x=>x>2?.6:.19
  for(let i=0;i<320;i++)sim.step(1)
  assert.equal(t.state,'rooted')
  assert.equal(s.state,'rooted')
  assert.equal(t.waterStress,0)
})
test('stripping a crown shortens the floating body to the bare stem, also after loading',()=>{
  const h=terrain(),sim=new Timber(h)
  const treeData={id:'young',kind:'tree',a:[0,0,0],b:[0,5,0],radius:.1,stemLength:3.67}
  const t=sim.add(treeData)
  sim.fell(t,new Vector3(1,0,0))
  sim.step(3)
  const foot=t.a.clone()
  for(let i=0;i<t.yield;i++)assert.equal(sim.takeBranch(t),true)
  assert.deepEqual(t.a,foot)
  assert.ok(Math.abs(t.a.distanceTo(t.b)-3.67)<1e-6)
  const loaded=new Timber(h),log=loaded.add(treeData)
  loaded.restore(sim.state())
  loaded.step(.3)
  assert.ok(Math.abs(log.a.distanceTo(log.b)-3.67)<1e-6)
})

test('gradual scour leaves a little more support than an equivalent fresh cut',()=>{
  const h=terrain(),sim=new Timber(h),t=tree(sim)
  h.ground=()=>-.28
  h.erosion={change:new Float32Array(N*N).fill(-.28)}
  sim.inspect(t,0)
  assert.equal(t.state,'rooted')
  assert.ok(t.loss>.85)
  h.erosion.change.fill(0)
  sim.inspect(t,0)
  assert.equal(t.state,'falling')
})
test('fully submerged intact roots accumulate stress more slowly and recover on drainage',()=>{
  const h=terrain(),sim=new Timber(h),t=tree(sim,'pine')
  h.depth=()=>.5
  sim.inspect(t,19)
  assert.equal(t.state,'rooted')
  assert.ok(Math.abs(t.waterStress-1/1.12)<1e-6)
  h.depth=()=>0
  sim.inspect(t,40)
  assert.equal(t.waterStress,0)
})
