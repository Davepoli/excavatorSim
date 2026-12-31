import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { N } from '../hydro.js'
import { Timber } from '../timber.js'
import { makeEcology } from '../ecology.js'

// The scene meshes use a shared foliage atlas. Painting it is irrelevant to
// tree growth, so use a no-op canvas context in these headless tests.
function shoreline(logged=false,projects=null) {
  const h={
    logged,projects,habitatRecovery:0,recoveryAt:()=>h.habitatRecovery,
    flood:0,moist:1,flowZ:new Float32Array(N*N),
    ground:x=>Math.abs(x)<4?-.24:.12,
    depth:x=>Math.abs(x)<4?.24:h.flood,
    moisture:()=>h.moist,
  }
  const timber=new Timber(h),scene=new Scene()
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  let eco
  try {eco=makeEcology(scene,h,timber)}
  finally {if(old)globalThis.document=old;else delete globalThis.document}
  function advance(seconds,area=125,progress=100){
    for(let i=0;i<seconds*2;i++)eco.update(.5,area,progress)
  }
  return {eco,h,timber,advance,trees:()=>eco.state().plants.slice(2).flat()}
}

test('the regrowth stage requires 32 seconds of retained water but no minimum tree count',()=>{
  const {h,eco,advance,trees}=shoreline()
  h.flood=.12
  advance(31)
  assert.equal(eco.stage,2)
  advance(1)
  assert.equal(eco.stage,3)
  advance(160)
  assert.equal(trees().length,0)
  assert.equal(eco.state().seeds.length,0)
})

test('damp banks cannot seed before 32 seconds at 90 m², even above the 60 m² sprouting threshold',()=>{
  const {eco,advance,trees}=shoreline()
  advance(80,89.99)
  advance(31.5,90)
  assert.equal(eco.stage,2)
  assert.deepEqual(eco.state().seeds,[])
  assert.deepEqual(trees(),[])
  advance(.5,90)
  assert.equal(eco.stage,3)
  assert.deepEqual(trees(),[])
})

test('a restored valley below 60 m² drops pending seeds and needs 12 fresh seconds at exactly 60 m²',()=>{
  const original=shoreline()
  original.advance(43.5,90)
  const save=JSON.parse(JSON.stringify(original.eco.state()))
  assert.equal(save.stage,3)
  assert.ok(save.seeds.some(s=>s.dry===11.5))
  const {eco,advance,trees}=shoreline()
  eco.restore(save)
  advance(.5,59.99)
  assert.deepEqual(eco.state().seeds,[])
  assert.deepEqual(trees(),[])
  advance(24,59.99)
  assert.equal(eco.stage,3)
  assert.deepEqual(eco.state().seeds,[])
  assert.deepEqual(trees(),[])
  advance(.5,60)
  assert.ok(eco.state().seeds.length>0)
  advance(11.5,60)
  assert.deepEqual(trees(),[])
  advance(.5,60)
  assert.ok(trees().length>0)
})

test('a brief dip below minimum wetland area cancels germination but preserves existing trees',()=>{
  const {eco,advance,trees}=shoreline()
  advance(49)
  const existing=trees()
  assert.ok(existing.length>0 && eco.state().seeds.length>0)
  // A single simulation step can be shorter than the vegetation update.
  eco.update(.05,59.99,100)
  assert.deepEqual(eco.state().seeds,[])
  advance(11.5,60)
  assert.deepEqual(trees(),existing)
})

test('half of overall restoration is required to sprout, even with ample water',()=>{
  const {eco,advance,trees}=shoreline()
  advance(90,800,49)
  assert.equal(eco.stage,3)
  assert.deepEqual(trees(),[])
  assert.equal(eco.state().seeds.length,0)
  assert.ok(eco.habitat().flowers>0)
  advance(10,800,50)
  assert.ok(eco.state().seeds.length>0)
  eco.update(.03,800,49)
  assert.equal(eco.state().seeds.length,0)
  advance(25,800,50)
  assert.ok(trees().length>0)
  assert.equal(eco.habitat().trees,0)
})

test('only damp exposed shore sprouts, after a continuous dry interval',()=>{
  const {h,eco,advance,trees}=shoreline()
  h.moist=0
  advance(60)
  assert.equal(eco.state().seeds.length,0)
  h.moist=1
  advance(10)
  assert.ok(eco.state().seeds.length>0)
  assert.equal(trees().length,0)
  h.flood=.013
  advance(1)
  assert.equal(eco.state().seeds.length,0)
  h.flood=0
  advance(11)
  assert.equal(trees().length,0)
  advance(15)
  assert.ok(trees().length>0)
  for(const s of trees()){
    assert.equal(h.depth(s.x,s.z),0)
    assert.ok(Math.abs(s.x)<5)
  }
})

test('saplings mature gradually, with spacing and a limit shared by both species',()=>{
  const {advance,trees,timber}=shoreline()
  advance(140)
  assert.equal(timber.byId.size,0)
  advance(90)
  const sites=trees()
  assert.equal(sites.length,7)
  assert.equal(sites.length,timber.byId.size)
  for(const [i,s] of sites.entries()){
    assert.ok(s.woodScale>0)
    for(const q of sites.slice(i+1))assert.ok(Math.hypot(s.x-q.x,s.z-q.z)>=5)
  }
})

test('flooding kills unestablished trees but leaves mature ones with timber physics',()=>{
  const {h,advance,trees,timber}=shoreline()
  advance(156)
  const mature=trees().filter(s=>s.woodScale)
  assert.ok(mature.length>0&&mature.length<trees().length)
  h.flood=.04
  advance(6)
  assert.deepEqual(trees(),mature)
  assert.equal(timber.byId.size,mature.length)
})

test('a fallen tree loses its habitat credit and a different site can regrow after loading',()=>{
  const a=shoreline(),b=shoreline()
  a.advance(300)
  const mature=a.eco.habitat().trees
  assert.equal(mature,7)
  const log=a.timber.byId.values().next().value
  a.timber.fell(log,log.a.clone().set(1,0,0),'Beaver cut')
  assert.equal(a.eco.habitat().trees,mature-1)
  b.eco.restore(a.eco.state())
  b.timber.restore(a.timber.state())
  b.eco.syncTimber()
  assert.equal(b.eco.habitat().trees,mature-1)
  b.advance(180)
  assert.equal(b.eco.habitat().trees,mature)
  assert.equal(b.timber.byId.size,mature+1)
  assert.notEqual(b.timber.byId.get(log.id).state,'rooted')
})

test('a saved shoreline resumes germination and growth without a second spawn',()=>{
  const a=shoreline(),b=shoreline()
  a.advance(49)
  assert.ok(a.trees().length&&a.eco.state().seeds.length)
  b.eco.restore(JSON.parse(JSON.stringify(a.eco.state())))
  b.advance(120)
  a.advance(120)
  assert.deepEqual(b.trees(),a.trees())
  assert.deepEqual(b.eco.state().seeds,a.eco.state().seeds)
})

test('legacy mature sites retain scale and body IDs even above the new limit',()=>{
  const {eco,advance}=shoreline()
  advance(100)
  const save=eco.state()
  delete save.seeds
  delete save.nextSeed
  save.plants[2]=Array.from({length:12},(_,i)=>({
    x:4.63,z:i*2,base:.12,a:.23,size:.8,age:40,health:1,...(i%2?{woodScale:.7}:{})
  }))
  save.plants[3]=[]
  const restored=shoreline()
  restored.h.flood=.09
  restored.eco.restore(save)
  restored.advance(20)
  assert.equal(restored.trees().length,12)
  assert.equal(restored.timber.byId.size,12)
  restored.h.flood=0
  restored.advance(100)
  assert.equal(restored.trees().length,12)
  assert.deepEqual(restored.eco.state().seeds,[])
  for(const [i,s] of restored.trees().entries()){
    assert.equal(s.woodScale,i%2?.7:.8)
    assert.ok(restored.timber.byId.has('sapling463_'+i*200))
  }
})

test('logged banks need local cover, long wet periods and 50% restoration to grow trees',()=>{
  const {h,eco,trees,advance}=shoreline(true)
  advance(40)
  assert.equal(eco.stage,0)
  h.habitatRecovery=.2
  advance(44)
  assert.equal(eco.stage,1)
  advance(1)
  assert.equal(eco.stage,2)
  advance(20)
  assert.equal(eco.stage,3)
  h.habitatRecovery=1
  h.recoveryAt=x=>x>0?1:0
  advance(60,125,49)
  assert.equal(eco.habitat().flowers,0)
  advance(200,125,49)
  assert.ok(eco.habitat().flowers>0)
  assert.ok(eco.habitat().reeds>0)
  assert.equal(trees().length,0)
  assert.ok(eco.state().plants.flat().every(s=>s.x>0))
  advance(35,125,50)
  assert.equal(trees().length,0)
  advance(180,125,50)
  assert.ok(trees().length>0)
  assert.equal(eco.habitat().trees,0)
  advance(200,125,50)
  assert.ok(eco.habitat().trees>0)
  assert.ok(trees().every(s=>s.x>0&&h.depth(s.x,s.z)===0))
})

const empty={flowers:0,reeds:0,trees:0,loads:0}

test('Logged Valley regrows a distant pond on the northwest hillside at the usual pace',()=>{
  const {h,eco,advance,trees}=shoreline(true)
  h.habitatRecovery=1
  h.ground=x=>x< -31?-.18:.12
  h.depth=x=>x< -31?.18:0
  h.recoveryAt=(x,z)=>Math.abs(x+31)<2.5&&z< -36?1:0
  advance(104.5)
  assert.equal(eco.stage,2)
  assert.equal(eco.growing,false)
  advance(.5)
  assert.equal(eco.stage,3)
  advance(500)
  const habitat=eco.habitat()
  assert.ok(habitat.flowers&&habitat.reeds&&habitat.trees)
  assert.ok(eco.state().plants.flat().every(s=>h.recoveryAt(s.x,s.z)))
  assert.ok(trees().every(s=>!h.depth(s.x,s.z)))
})

test('expert restoration credits one bank anywhere, including the far southwest',()=>{
  const {h,eco,advance,trees}=shoreline(true,{dams:0,channels:0})
  h.habitatRecovery=1
  h.ground=x=>x< -38?-.24:.12
  h.depth=x=>x< -38?.24:0
  h.recoveryAt=(x,z)=>Math.abs(x+38)<2.8&&z>7?1:0
  advance(520,305,49)
  assert.equal(eco.stage,1)
  assert.equal(eco.habitat().trees,0)
  assert.equal(trees().length,0)
  // This narrow inlet earns substantial credit but cannot finish both
  // targets in the first few minutes.
  for(const n of [eco.habitat().flowers,eco.habitat().reeds])assert.ok(n>20&&n<100)
  advance(600,305,50)
  assert.ok(eco.habitat().trees>3)
  assert.ok(eco.state().plants.flat().every(s=>s.z>7&&s.x< -35))
  assert.ok(trees().every(s=>!h.depth(s.x,s.z)))
  assert.deepEqual(Object.keys(eco.habitat()).sort(),Object.keys(empty).sort())
})

test('global habitat follows live plants and timber through establishment and saves',()=>{
  const project={dams:0,channels:0}
  const a=shoreline(true,project),b=shoreline(true,project)
  for(const {h} of [a,b]){
    h.habitatRecovery=1
    h.recoveryAt=x=>Math.abs(x-4)<.45?1:0
  }
  a.advance(180)
  assert.deepEqual(a.eco.habitat(),empty)
  assert.ok(a.trees().length>0)
  b.eco.restore(JSON.parse(JSON.stringify(a.eco.state())))
  a.advance(190)
  b.advance(190)
  assert.deepEqual(a.eco.habitat(),b.eco.habitat())
  const {flowers,reeds,trees}=b.eco.habitat()
  assert.ok(flowers&&reeds&&!trees)
  b.advance(300)
  assert.equal(b.eco.habitat().trees,7)
  const sites=b.trees()
  for(const [i,s] of sites.entries()){
    for(const q of sites.slice(i+1))assert.ok(Math.hypot(s.x-q.x,s.z-q.z)>=7)
  }
  const tree=b.timber.byId.values().next().value
  b.timber.fell(tree,tree.a.clone().set(1,0,0),'Bucket push')
  assert.equal(b.eco.habitat().trees,6)
  b.h.recoveryAt=()=>0
  b.advance(45)
  assert.deepEqual(b.eco.habitat(),{...empty,trees:6})
})

test('far apart inlets share plant growth without a per-pond requirement',()=>{
  const {h,eco,advance,trees}=shoreline(true,{dams:0,channels:0})
  h.habitatRecovery=1
  h.recoveryAt=(x,z)=>Math.abs(x-4)<1.6&&(z>38||z< -23)?1:0
  advance(720,300)
  const seeded=eco.state().plants
  for(const sites of [seeded[0],seeded[1],trees()]){
    assert.ok(sites.some(s=>s.z>38)&&sites.some(s=>s.z< -23))
    assert.ok(sites.every(s=>h.recoveryAt(s.x,s.z)))
  }
})

test('classic and old logged saves retain valley-wide habitat counts',()=>{
  for(const {eco} of [shoreline(false,{dams:0,channels:0}),shoreline(true)]){
    assert.deepEqual(eco.habitat(),empty)
  }
})

test('expert bank recovery starts on the first pond independently of beaver arrival',()=>{
  const project={dams:1,channels:1}
  const a=shoreline(true,project),b=shoreline(true,project)
  for(const {h} of [a,b]){
    h.habitatRecovery=.3
    h.recoveryAt=(x,z)=>Math.abs(x-4)<2&&Math.abs(z)<10?1:0
  }
  a.advance(104.5,300)
  assert.equal(a.eco.growing,false)
  a.advance(.5,300)
  assert.equal(a.eco.growing,true)
  a.advance(190,300)
  assert.equal(a.eco.stage,1)
  assert.equal(a.eco.watch(),null)
  assert.equal(a.eco.workers.length,0)
  assert.ok(a.eco.habitat().flowers>0&&a.eco.habitat().reeds>0)
  const saved=a.eco.state()
  b.eco.restore(JSON.parse(JSON.stringify(saved)))
  assert.equal(b.eco.growing,true)
  assert.deepEqual(b.eco.habitat(),a.eco.habitat())
  project.channels=0
  project.dams=2
  b.advance(100,300)
  assert.equal(b.eco.watch(),null)
  project.channels=1
  b.advance(100,269.99)
  assert.equal(b.eco.watch(),null)
  b.advance(84.5,270)
  assert.equal(b.eco.watch(),null)
  b.advance(.5,270)
  assert.ok(b.eco.watch())
  assert.equal(b.eco.workers.length,2)
  assert.equal(b.eco.stage,3)
  assert.equal(b.eco.state().growth,saved.growth)
  project.dams=0
  b.advance(100,40)
  assert.equal(b.eco.workers.length,2)
})

test('sparse growth limits a tiny patch but a broad, healthy shore can reach both goals',()=>{
  const small=shoreline(true,{dams:0,channels:0}),large=shoreline(true,{dams:0,channels:0})
  small.h.recoveryAt=(x,z)=>Math.abs(x-4)<1.2&&Math.abs(z)<6?1:0
  large.h.recoveryAt=x=>Math.abs(Math.abs(x)-4)<2.8?1:0
  for(const a of [small,large]){
    a.h.habitatRecovery=1
    a.advance(300,305,49)
    for(const k of ['flowers','reeds'])assert.ok(a.eco.habitat()[k]<100)
    a.advance(900,305,49)
    for(const group of a.eco.state().plants.slice(0,2)){
      assert.ok(group.length<=150)
      for(const [i,p] of group.entries())for(const q of group.slice(0,i))
        assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.82)
    }
  }
  for(const k of ['flowers','reeds']){
    assert.ok(small.eco.habitat()[k]>0&&small.eco.habitat()[k]<30)
    assert.ok(large.eco.habitat()[k]>=120)
  }
})
