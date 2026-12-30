import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {makeEcology} from '../ecology.js'
import {lodgeLoads,helperAge,populationLimit} from '../territories.js'

// Two isolated pools, 42 m apart, both well outside the old search corridor.
// Hold water surfaces fixed to test ecological decisions over multiple years.
import {N,S} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeColony} from '../beavers.js'

function valley(){
  const cell=(x,z)=>Math.round(x/S)+104+N*(Math.round(z/S)+104)
  const bed=new Float64Array(N*N).fill(.09),flowX=new Float32Array(N*N)
  const h={bed,flowX,flowZ:new Float32Array(N*N),climate:{season:'Spring',time:0},
    ground:(x,z)=>bed[cell(x,z)],depth:(x,z)=>Math.max(0,-bed[cell(x,z)]),
    dig(x,z,r,q){bed[cell(x,z)]-=q/.25;return q},
    drop(x,z,r,q){bed[cell(x,z)]+=q/.25;return q}}
  const timber=new Timber(h),sticks=[],colony=makeColony(h,timber,sticks)
  for(const z of [-20,22]){
    for(let i=-5;i<=5;i+=S)for(let k=-5;k<=5;k+=S){
      const r=Math.hypot(i,k)
      if(r<=5)bed[cell(-22+i,z+k)]=Math.max(-.57,(r-5)*.49)
    }
    for(let x=-18;x<=-7;x+=S)for(let k=-.5;k<=.5;k+=S){
      bed[cell(x,z+k)]=-.105
      flowX[cell(x,z+k)]=.021
    }
    for(let i=0;i<19;i++){
      const x=-22+9*Math.cos(i*.9),b=z+9*Math.sin(i*.9)
      const t=timber.add({kind:'tree',species:'willow',a:[x,.14,b],b:[x+3,.14,b],radius:.19,id:'t'+z+'-'+i})
      t.state='loose'
    }
  }
  h.original=bed.slice()
  function run(t,threats=[]){
    for(let i=0;i<t;i++){
      h.climate.time++
      h.climate.season=['Spring','Summer','Autumn','Winter'][Math.floor(h.climate.time/1200)%4]
      colony.advance(1,threats)
    }
  }
  return {h,colony,run,timber,cell,sticks}
}

test('sustained shelter and real wood are required before settling and building',()=>{
  const {h,colony,run,timber,sticks}=valley(),f=colony.families[0]
  run(90)
  assert.ok(f.candidate)
  assert.equal(f.home,null)
  run(210)
  assert.ok(f.home.loads>0&&f.home.loads<lodgeLoads)
  assert.ok(h.depth(f.home.ex,f.home.ez)>.24)
  const delivered=[...timber.byId.values()].reduce((s,t)=>s+Math.round(t.harvest*t.yield),0)
  assert.ok(delivered>=f.home.loads)
  assert.equal(sticks.length,0)
  const original=colony.state(),bed=h.bed.slice()
  colony.restore(JSON.parse(JSON.stringify(original)))
  assert.deepEqual(colony.state(),original)
  assert.deepEqual(h.bed,bed)
  run(520)
  assert.equal(colony.families[0].home.loads,lodgeLoads)
  assert.equal(colony.workers.length,2)
  const bare=valley()
  bare.timber.byId.clear()
  bare.run(850)
  assert.equal(bare.colony.families[0].home,null)
})

test('machine activity interrupts a delivery without losing or duplicating a load',()=>{
  const {colony,run,timber}=valley()
  for(let i=0;i<400&&!colony.workers.some(w=>w.lodge&&w.phase==='carry');i++)run(1)
  const w=colony.workers.find(a=>a.lodge&&a.phase==='carry')
  assert.ok(w)
  const {x,z}=w,tree=timber.byId.get(w.tree),used=tree.harvest
  run(3,[{x,z,radius:5}])
  assert.ok(w.alarm>0&&Math.hypot(w.x-x,w.z-z)>1)
  assert.equal(w.phase,'carry')
  assert.equal(tree.harvest,used)
  run(60)
  assert.ok(colony.families[0].home.loads>0)
})

test('side creeks receive cross-flow sills and short face-connected transport cuts',()=>{
  const {colony,run,h}=valley()
  run(2500)
  const f=colony.families[0]
  assert.ok(f.canal.done)
  assert.ok(f.canal.route.length>=3)
  for(const [i,p] of f.canal.route.entries()){
    if(i){
      const q=f.canal.route[i-1]
      assert.equal(Math.hypot(q.x-p.x,q.z-p.z),S)
    }
    assert.ok(h.depth(p.x,p.z)>.10)
  }
  assert.ok(colony.dams.length>=2)
  for(const d of colony.dams){
    assert.equal(d.ux,-1)
    assert.ok(d.loads>0&&d.span.every(p=>p.x===d.x))
  }
})

test('kits need a successful spring, age into helpers and later found another territory',()=>{
  const {colony,run}=valley()
  run(3500)
  assert.ok(colony.food>0)
  assert.equal(colony.workers.length,2)
  run(1320)
  const kit=colony.workers[2]
  assert.equal(kit.phase,'kit')
  assert.equal(kit.task,-1)
  assert.equal(colony.food,0)
  run(helperAge+60)
  assert.ok(kit.age>=helperAge&&kit.phase!=='kit')
  assert.equal(colony.families.length,1)
  run(8800)
  assert.equal(colony.families.length,2)
  const [a,b]=colony.families
  assert.ok(a.home&&b.home&&Math.abs(a.home.z-b.home.z)>25)
  assert.equal(b.home.loads,lodgeLoads)
  assert.ok(colony.workers.length<=populationLimit)
  assert.ok(colony.dams.some(d=>d.owner===1&&d.loads))
  const saved=colony.state()
  colony.restore(structuredClone(saved))
  assert.deepEqual(colony.state(),saved)
  run(60)
  assert.ok(colony.workers.every(w=>Number.isFinite(w.x+w.z+w.angle)))
})

test('a brief low pool is tolerated, sustained loss forces migration and gradual wear',()=>{
  const {h,colony,run,sticks,cell}=valley(),f=colony.families[0]
  run(2100)
  const p=f.home
  for(let z=-30;z<=-10;z+=S)for(let x=-32;x<=-4;x+=S){
    h.bed[cell(x,z)]=.13;h.flowX[cell(x,z)]=0
  }
  run(300)
  assert.equal(f.home,p)
  assert.ok(f.shortage>0)
  run(510)
  assert.equal(colony.ruins.length,1)
  assert.equal(sticks.some(s=>s.removed),false)
  run(900)
  assert.ok(f.home.z>0)
  assert.ok(sticks.some(s=>s.removed))
})

test('a v12 cache and workers resume with no retroactive construction or extra score',()=>{
  const {h,colony,run}=valley()
  const old=colony.state()
  delete old.territories
  old.cache={x:-22,z:-20,loads:6}
  h.climate.time=9999
  colony.restore(old)
  assert.equal(colony.food,6)
  assert.equal(colony.workers.length,2)
  run(15)
  assert.equal(colony.families[0].home,null)
  assert.equal(colony.families[0].candidate,null)
})

test('render lodge, cache and young from saved records without counting them as dam loads',t=>{
  const {h,timber,colony,run,sticks}=valley()
  h.moisture=()=>.5
  const scene=new Scene()
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  const eco=makeEcology(scene,h,timber)
  run(4900)
  const state=eco.state()
  state.stage=2;state.colony=colony.state();state.sticks=sticks
  state.colony.territories.families[0].cache={x:-22,z:-20,loads:3}
  eco.restore(state)
  assert.equal(eco.colonyStatus().kits,1)
  eco.nextBeaver()
  assert.match(eco.nextBeaver().activity,/Following family/)
  eco.restore(eco.state())
  assert.match(eco.watch().activity,/Following family/)
  assert.equal(scene.getObjectByName('Submerged lodge entrances').count,1)
  assert.equal(scene.getObjectByName('Lodge poles and winter stores').count,lodgeLoads*2+3)
  const animals=scene.getObjectByName('Stream life').children.filter(m=>m.name==='beaver')
  assert.ok(animals[2].scale.x<animals[0].scale.x)
  assert.equal(eco.habitat().loads,colony.dams.reduce((s,d)=>s+d.loads,0))
})
