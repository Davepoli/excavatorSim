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
