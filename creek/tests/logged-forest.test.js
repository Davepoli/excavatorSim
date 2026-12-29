import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Hydro, N, S } from '../hydro.js'
import { Timber } from '../timber.js'
import { makeForest, forestCover } from '../forest.js'
import { tributaryZ } from '../tributaries.js'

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
  return {scene,meadow,bodies,hydro,forest,timber}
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

test('logged hillside cuts leave accessible shoulders and dormant headwater banks',()=>{
  const {hydro,timber,bodies}=valley('expert')
  for(const s of hydro.tributaries){
    const side=Math.sign(s.z)
    for(let z=0;z<Math.abs(s.z);z+=.25)assert.equal(timber.blocked(-9,side*z),false)
    for(let x=-9;x>s.x-2;x-=.25){
      for(const z of [s.z-3.5,s.z+3.5,tributaryZ(s,x)]){
        assert.equal(timber.blocked(x,z),false)
        assert.equal(forestCover(x,z,hydro),0)
      }
    }
    const hillside=bodies.filter(t=>Math.hypot(s.x-t.a.x,s.z-t.a.z)<15)
    assert.ok(hillside.some(t=>t.kind==='stump'))
    assert.ok(hillside.some(t=>t.kind==='log'))
    assert.ok(hillside.some(t=>t.kind==='tree'))
    assert.ok(hillside.every(t=>t.kind!=='tree'||Math.hypot(s.x-t.a.x,s.z-t.a.z)>7.5))
  }
})

function headwater(h,filled,radius=2.85,rise=.91){
  const pond=h.tributaries[0],mid=(N-1)/2
  for(let dx=-5;dx<=5;dx+=S)for(let dz=-5;dz<=5;dz+=S){
    const i=mid+(pond.x+dx)/S+N*(mid+(pond.z+dz)/S)
    const bank=Math.hypot(dx,dz)>radius
    h.bed[i]=pond.base+(bank?rise:-.24)
    h.water[i]=!bank&&filled?.24:0
  }
  pond.exposed=true
  h.recoveryAt=(x,z)=>Math.hypot(x-pond.x,z-pond.z)<radius+1?.76:0
  return pond
}

test('pioneer trees establish only on the moist exposed rim, in two successive cohorts',()=>{
  const {hydro,forest,timber,scene}=valley('expert')
  const s=headwater(hydro,false)
  s.bankGrowth=.65
  forest.syncSprings()
  assert.equal(s.treeCount,0)
  assert.equal(s.treeCover,0)
  headwater(hydro,true)
  timber.step(1)
  s.bankGrowth=.349
  forest.update(.05)
  assert.equal(s.treeCount,0)
  s.bankGrowth=.35
  forest.update(.06)
  assert.equal(s.treeCount,1)
  assert.ok(s.treeCover>0&&s.treeCover<.1)
  const willow=timber.byId.get('spring0_0'),initial=willow.length
  s.bankGrowth=.62
  forest.update(.07)
  assert.equal(s.treeCount,2)
  assert.ok(willow.length>initial)
  assert.equal(hydro.tributaries[1].treeCount,0)
  s.bankGrowth=.96
  forest.update(1)
  assert.equal(s.treeCover,1)
  assert.ok(scene.getObjectByName('Flowers').count>0)
  for(const name of ['Spring alder','Spring willow']){
    const {x,y,z}=scene.getObjectByName(name).position
    assert.equal(hydro.depth(x,z),0)
    assert.equal(hydro.ground(x,z),y)
    assert.ok(Math.hypot(x-s.x,z-s.z)<4.5)
  }
  // After showers the pond surface can rise within 3 cm of dry roots.
  // Keep the benefit through these small waterline fluctuations.
  const mid=(N-1)/2
  for(let dx=-3;dx<=3;dx+=S)for(let dz=-3;dz<=3;dz+=S){
    if(Math.hypot(dx,dz)<=2.85)hydro.water[mid+(s.x+dx)/S+N*(mid+(s.z+dz)/S)]=.24+.91-.027
  }
  forest.syncSprings()
  assert.equal(s.treeCover,1)
  // Soil remains damp but open water at the root has disappeared.
  headwater(hydro,false)
  forest.syncSprings()
  assert.equal(s.treeCover,0)
})

test('removing a pioneer costs local retention and survives a save until the bank recovers',()=>{
  const a=valley('logged'),s=headwater(a.hydro,true,1.45,.17)
  s.bankGrowth=.97
  a.forest.syncSprings()
  assert.equal(s.treeCover,1)
  const tree=a.timber.byId.get('spring0_0')
  a.hydro.dig(tree.a.x,tree.a.z,.8,1)
  a.forest.syncSprings()
  assert.equal(tree.state,'falling')
  assert.equal(s.treeCount,1)
  assert.equal(s.treeCover,.5)
  const weather=a.hydro.weatherState(),wood=a.timber.state()
  const b=valley('logged')
  b.hydro.bed.set(a.hydro.bed)
  b.hydro.water.set(a.hydro.water)
  b.hydro.restoreWeather(JSON.parse(JSON.stringify(weather)))
  b.forest.syncSprings()
  b.timber.restore(wood)
  b.forest.syncSprings()
  const restored=b.hydro.tributaries[0]
  assert.equal(restored.treeCover,.5)
  assert.equal(restored.pioneers.length,2)
  assert.equal(b.timber.byId.get(tree.id).state,'falling')
  restored.bankGrowth=1
  b.forest.syncSprings()
  assert.equal(restored.treeCount,1)
  restored.bankGrowth=.12
  b.forest.syncSprings()
  restored.bankGrowth=.44
  b.forest.syncSprings()
  assert.equal(restored.treeCount,2)
  assert.equal(restored.pioneers.length,3)
  assert.equal(b.timber.byId.get('spring0_2').state,'rooted')
  assert.equal(weather.sites[0].pioneers.length,2)
})
