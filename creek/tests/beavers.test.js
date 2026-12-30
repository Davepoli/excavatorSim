import test from 'node:test'
import assert from 'node:assert/strict'
import { N, S } from '../hydro.js'
import { Timber } from '../timber.js'
import { makeColony } from '../beavers.js'

// Two flowing reaches bracket a stagnant one. Isolate the colony's decisions
// from hydrodynamic integration so repairs can be triggered at a known instant.
function valley({trees=true,upstream=true}={}){
  const half=(N-1)/2,index=(x,z)=>Math.round(x/S)+half+N*(Math.round(z/S)+half)
  const bed=new Float32Array(N*N).fill(.41),flowZ=new Float32Array(N*N)
  const h={
    flowZ,flowX:new Float32Array(N*N),
    ground:(x,z)=>bed[index(x,z)],
    depth:(x,z)=>Math.max(0,-bed[index(x,z)]),
    drop(x,z,r,volume){bed[index(x,z)]+=volume}
  }
  for(const z of [-24,-12,9])for(let x=-1.5;x<=1.5;x+=S){
    bed[index(x,z)]=z===9?-.01:z===-12?-.31:-.24
    if(z===-24 && upstream || z===-12)flowZ[index(x,z)]=.5
  }
  const timber=new Timber(h),sticks=[],colony=makeColony(h,timber,sticks)
  if(trees)for(const z of [-24,-12])for(const side of [-1,1])for(let j=0;j<4;j++){
    const x=side*(3.25+j)
    timber.add({kind:'tree',id:z+':'+x,species:'forage',a:[x,.41,z],b:[x,4.91,z],radius:.1})
  }
  const tick=()=>{timber.step(.125);return colony.advance(.125)}
  function until(stop){
    for(let i=0;i<8000;i++){tick();if(stop())return}
    assert.fail('workers did not finish in 1000 simulated seconds')
  }
  return {h,colony,sticks,timber,tick,until,breach:(x,z)=>{bed[index(x,z)]=-.46}}
}

test('no brush or bed changes without a felled tree',()=>{
  const {colony,sticks,h}=valley({trees:false})
  const original=h.ground(0,-12)
  assert.equal(colony.advance(70),false)
  assert.equal(sticks.length,0)
  assert.equal(h.ground(0,-12),original)
})

test('workers gnaw, wait for a fall and deliver real loads before a second dam',()=>{
  const {colony,sticks,timber,until}=valley()
  until(()=>colony.workers.some(w=>w.phase==='gnaw'))
  assert.equal(sticks.length,0)
  const worker=colony.workers.find(w=>w.phase==='gnaw')
  const tree=timber.byId.get(worker.tree)
  assert.ok(tree.notch>0 && tree.state==='rooted')
  until(()=>sticks.length>0)
  assert.ok([...timber.dynamic].some(t=>t.notch>.99 && t.state==='loose'))
  until(()=>colony.dams.length===2 && colony.dams[1].loads>0)
  assert.deepEqual(colony.dams.map(d=>d.z),[-12,-24])
  assert.ok(colony.dams[0].loads>12)
  assert.equal(colony.dams[0].complete,true)
})

test('a breached dam is detected, resupplied, and sealed again',()=>{
  const {colony,h,until,breach}=valley({upstream:false})
  until(()=>colony.dams[0]?.complete)
  const dam=colony.dams[0],loads=dam.loads
  breach(0,dam.z)
  until(()=>dam.repairs>0 && dam.complete)
  assert.ok(dam.loads>loads)
  assert.ok(h.ground(0,dam.z)>=dam.crest-.065)
  assert.equal(colony.dams.length,1)
})

test('jobs survive a JSON round trip without body references or duplicate sediment',()=>{
  const {colony,h,until,sticks,timber}=valley()
  until(()=>sticks.length>0 && colony.workers.some(w=>w.phase==='carry'))
  const saved=JSON.parse(JSON.stringify(colony.state())),restored=makeColony(h,timber,sticks)
  const old=sticks.length
  restored.restore(saved)
  assert.deepEqual(restored.state(),saved)
  assert.equal(sticks.length,old)
  assert.ok(saved.workers.every(w=>typeof w.tree==='string'))
  assert.equal(restored.advance(0),false)
})

test('idle animals change resting places and interrupt downtime to repair a breach',()=>{
  const {colony,until,tick,breach}=valley({upstream:false})
  until(()=>colony.dams[0]?.complete && colony.workers.every(w=>w.phase==='idle'))
  const dam=colony.dams[0],loads=dam.loads
  const w=colony.workers[0]
  until(()=>w.leisure==='rest' || w.leisure==='browse')
  const {x,z}=w
  until(()=>Math.hypot(w.x-x,w.z-z)>1.1)
  assert.equal(dam.loads,loads)
  breach(0,dam.z)
  for(let i=0;i<60;i++)tick()
  assert.ok(colony.workers.some(b=>!b.leisure && b.task===0) || dam.loads>loads)
  until(()=>dam.complete && dam.loads>loads)
})

test('a water-stressed tree that falls between bites still supplies its worker',()=>{
  const {colony,timber,tick,until}=valley()
  until(()=>colony.workers.some(w=>w.phase==='gnaw'))
  const w=colony.workers.find(b=>b.phase==='gnaw'),tree=timber.byId.get(w.tree)
  tree.notch=.74;tree.waterStress=.41
  timber.inspect(tree,.125)
  assert.equal(tree.state,'falling')
  tick()
  assert.equal(tree.harvest,0)
  assert.equal(w.phase,'wait')
  until(()=>w.phase==='carry')
  assert.equal(w.tree,tree.id)
  assert.ok(tree.harvest>0)
})

test('both workers finish the same crown before another cut, trimming from top to base',()=>{
  const {colony,timber,until}=valley({upstream:false})
  until(()=>colony.workers.some(w=>w.phase==='gnaw'))
  const source=timber.byId.get(colony.workers.find(w=>w.phase==='gnaw').tree)
  const carriers=new Set(),cuts=[]
  let prev=0
  until(()=>{
    assert.ok([...timber.byId.values()].every(t=>t===source||!t.notch))
    for(const w of colony.workers){
      if(w.phase==='trim')cuts.push(w.cutAt)
      if(w.phase==='carry')carriers.add(w.side)
    }
    const used=Math.round(source.harvest*source.yield)
    assert.ok(used===prev||used===prev+1)
    prev=used
    return source.harvest===1
  })
  assert.equal(carriers.size,2)
  assert.ok(cuts.length>source.yield)
  assert.ok(cuts[0]>.68 && cuts.at(-1)<.27)
  assert.ok(cuts.every((t,i)=>!i||t<=cuts[i-1]))
  assert.equal(timber.takeBranch(source),false)
  until(()=>colony.dams[0].loads>=source.yield)
})

test('salvage partially harvested fallen trees first and never harvest bare logs',()=>{
  const {colony,timber,until}=valley({upstream:false})
  const [fresh,partial]=[...timber.byId.values()].filter(t=>t.a.z===-12)
  for(const tree of [fresh,partial]){
    timber.fell(tree,tree.a.clone().set(1,0,0),'Bucket push')
  }
  for(let i=0;i<32;i++)timber.step(.125)
  assert.ok(timber.takeBranch(partial))
  const prior=partial.harvest
  until(()=>colony.workers.some(w=>w.phase==='trim'))
  assert.equal(partial.harvest,prior)
  until(()=>partial.harvest===1)
  assert.equal(fresh.harvest,0)
  until(()=>fresh.harvest>0)
  assert.ok([...timber.byId.values()].every(t=>!t.notch))
  assert.equal(partial.harvest,1)
  assert.equal(timber.takeBranch(partial),false)
})

test('a tree carried out of range is no longer a collection target',()=>{
  const {colony,timber,until,tick}=valley({upstream:false})
  until(()=>colony.workers.some(w=>w.phase==='trim'))
  const source=timber.byId.get(colony.workers.find(w=>w.phase==='trim').tree)
  const used=source.harvest
  source.a.z=source.b.z=39
  tick()
  until(()=>colony.workers.some(w=>w.phase==='gnaw'))
  assert.equal(source.harvest,used)
  assert.ok(colony.workers.every(w=>w.tree!==source.id || w.phase==='idle'))
})

test('a beaver keeps trimming while following a drifting crown within reach',()=>{
  const {colony,timber,until}=valley({upstream:false})
  until(()=>colony.workers.some(w=>w.phase==='trim' && w.timer<1))
  const worker=colony.workers.find(w=>w.phase==='trim')
  const source=timber.byId.get(worker.tree)
  // Move slightly faster than the worker walks, keeping its nose close
  // enough to the branch while it finishes this bite.
  for(let i=0;i<9 && worker.phase==='trim';i++){
    source.a.z+=.14
    source.b.z+=.14
    colony.advance(.125)
  }
  assert.equal(worker.phase,'carry')
  assert.equal(source.harvest,1/source.yield)
})

test('autumn stores survive a reload and feed winter workers',()=>{
  const {h,colony,until}=valley()
  h.climate={season:'Autumn'}
  until(()=>colony.food>0)
  const save=colony.state()
  assert.ok(h.depth(save.cache.x,save.cache.z)>.1)
  colony.restore(save)
  h.climate.season='Winter'
  until(()=>colony.food<save.cache.loads)
  assert.equal(save.cache.loads,1)
})
