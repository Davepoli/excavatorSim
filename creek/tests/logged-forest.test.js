import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Hydro } from '../hydro.js'
import { Timber } from '../timber.js'
import { makeForest, forestCover } from '../forest.js'

function valley(level){
  const scene=new Scene(),hydro=new Hydro(level),timber=new Timber(hydro)
  let east=0,time=0
  hydro.recoveryAt=x=>x>0?east:0
  // Only geometry and placement are tested. The canvas normally paints the atlas.
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  let forest
  try {forest=makeForest(scene,hydro,timber)}
  finally {if(old)globalThis.document=old;else delete globalThis.document}
  function meadow(fraction){
    east=fraction
    forest.update(++time)
    const m=scene.getObjectByName('Meadow'),v=m.instanceMatrix.array
    const sides=[[],[]]
    for(let i=0;i<m.count*16;i+=16){
      const x=v[i+12],z=v[i+14]
      if(Math.abs(x)<18&&Math.abs(z)<18)sides[Number(x>0)].push(x,z,v[i+5])
    }
    return sides
  }
  const bodies=[...timber.byId.values()]
  return {scene,meadow,bodies}
}

test('the logged cut keeps timber interactive, spare forage and sheltered islands',()=>{
  const {scene,bodies}=valley('logged')
  assert.equal(forestCover(0,0),0)
  assert.ok(forestCover(19,-13)>.9)
  assert.ok(forestCover(44,0)>.9)
  const trees=bodies.filter(b=>b.kind==='tree')
  const near=trees.filter(t=>Math.abs(t.a.x)<22&&Math.abs(t.a.z)<22)
  assert.ok(near.length<40)
  const forage=trees.filter(t=>t.species==='forage')
  assert.ok(forage.reduce((total,t)=>total+t.yield,0)>=40)
  for(const side of [-1,1])assert.ok(forage.some(t=>t.a.z*side>8&&Math.abs(t.a.z)<17))
  assert.ok(bodies.filter(t=>t.kind==='stump'&&t.state==='rooted').length>90)
  assert.ok(bodies.filter(t=>t.kind==='log'&&t.state==='loose').length>10)
  for(const name of ['Logging slash','Saw chips'])assert.ok(scene.getObjectByName(name).count>0)
})

test('logged ground cover emerges locally in stages and leaves the classic forest unchanged',()=>{
  const logged=valley('logged'),classic=valley('classic')
  const [west,bare]=logged.meadow(0),[dry,partial]=logged.meadow(.45)
  const [unchanged,full]=logged.meadow(1)
  assert.deepEqual(dry,west)
  assert.deepEqual(unchanged,west)
  assert.ok(bare.length<full.length*.25)
  assert.ok(bare.length<partial.length&&partial.length<full.length)
  assert.deepEqual(logged.meadow(0),[west,bare])
  assert.deepEqual(logged.meadow(1),[west,full])
  assert.deepEqual(classic.meadow(0),classic.meadow(1))
  assert.equal(classic.scene.getObjectByName('Logging slash'),undefined)
})
