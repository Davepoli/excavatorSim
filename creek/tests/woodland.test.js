import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Scene} from 'three'
import {N,S} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeWoodland,cell,year} from '../woodland.js'
import {makeGrove} from '../grove.js'
import {makeEcology} from '../ecology.js'
import {makeGroundwater} from '../groundwater.js'
import {makeSoilWater} from '../soilWater.js'
import {makeGeology} from '../geology.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const field=(v=0)=>new Float32Array(N*N).fill(v)
const sum=a=>a.reduce((x,y)=>x+y,0)
const copy=s=>decodeSave(encodeSave(s))
function valley(){
  const h={bed:field(),original:field(),water:field(),initialWater:field(),wet:field(.7),
    rutDepth:field(),reference:field(),soilHead:field(),tributaries:[],rain:0,climate:{season:'Spring',drought:0,winter:0,snowCover:0},
    ground:(x,z)=>h.bed[cell(x,z)],moisture:(x,z)=>h.wet[cell(x,z)],depth:(x,z)=>h.water[cell(x,z)],
    recoveryAt:(x,z)=>h.wet[cell(x,z)]}
  const timber=new Timber(h)
  const add=(id,species,x)=>timber.add({kind:'tree',id,species,a:[x,0,0],b:[x,8,0],radius:.19})
  const alder=add('tree1','alder',0),pine=add('tree2','pine',-18),willow=add('tree3','willow',15)
  const log=timber.add({kind:'log',id:'log1',a:[-3,.2,8],b:[3,.2,8],radius:.2})
  const w=makeWoodland(h,timber)
  return {h,timber,w,alder,pine,willow,log}
}

test('recruitment needs restoration, exposure, seed sources and time. First winter cannot create an instant stand',()=>{
  const {w,h,timber}=valley()
  w.advance(480,600,49)
  w.advance(480,59,90)
  h.water.fill(.01)
  w.advance(480,600,90)
  assert.equal(w.sites.length,0)
  h.water.fill(0)
  h.climate.season='Winter';h.climate.winter=1
  w.advance(480,600,90)
  assert.equal(w.sites.length,0)
  h.climate.season='Spring';h.climate.winter=0
  w.advance(480,600,90)
  assert.equal(w.sites.length,2)
  const s=w.sites[0]
  assert.ok(w.original.some(p=>p.species===s.species&&Math.hypot(p.x-s.x,p.z-s.z)<14.2))
  assert.equal(w.established,0)
  h.water[cell(s.x,s.z)]=.13
  w.advance(12,600,90)
  assert.ok(!w.sites.includes(s))
  h.water.fill(0)
  w.advance(year,600,90)
  assert.ok(w.established>0)
  const first=w.sites[0],tree=timber.byId.get(first.id)
  assert.ok(tree.length<3.6)
  const start=tree.length
  w.advance(year*2,600,90)
  assert.ok(tree.length>start&&tree.length<first.height)
  assert.ok(w.inspect(first,first.id).years>=3)
  assert.ok(w.shade[cell(first.x,first.z)]>0)
})

test('old valleys never gain historical rot, flood stress or imagined ages. Drowned pines can become nesting snags',()=>{
  const {w,h,log,pine,willow,timber}=valley()
  h.climate.time=year*13
  h.water.fill(.45)
  w.restore()
  assert.equal(w.elapsed,0)
  assert.equal(w.inspect(pine.a,pine.id).years,null)
  assert.equal(w.traits.size,0)
  assert.equal(log.radius,.2)
  timber.inspect(pine,180)
  assert.equal(pine.state,'rooted')
  w.advance(year*.5,0,0)
  assert.ok(!pine.snag&&!willow.snag)
  w.advance(year*1.7,0,0)
  assert.ok(pine.snag&&!willow.snag)
  assert.equal(pine.state,'rooted')
  assert.equal(w.roots[cell(-18,0)],0)
  assert.ok(w.roots[cell(15,0)]>0)
  assert.ok(w.traits.get(pine.id).nest)
  timber.fell(pine,new Vector3(1,0,0))
  assert.equal(pine.state,'falling')
})

test('damp logs enrich only their resting place. Repairs slow loss and deep immersion retards fungal decay',()=>{
  const open=valley(),patched=valley(),pool=valley()
  patched.timber.beaverBrush=[{packed:true,log:patched.log.id}]
  pool.h.water.fill(.35)
  for(const a of [open,patched,pool])a.w.advance(year*2,0,0)
  const {w,log,h}=open,i=cell(0,8)
  assert.ok(log.rot>patched.log.rot&&log.rot>pool.log.rot)
  assert.ok(log.radius<.2&&log.radius>.18)
  assert.equal(w.traits.get(log.id).fungi,true)
  assert.equal(pool.w.traits.get(log.id).fungi,false)
  assert.ok(w.humus[i]>.1)
  assert.equal(w.humus[cell(15,8)],0)
  h.bed[i]=-.21
  makeGeology(h,N,S).take(i,0,-.21)
  assert.equal(w.humus[i],0)
  assert.ok(w.humus[cell(1,8)]>0)
})

test('a new tree keeps its stable ID, roots and thumb grip through a v15 round trip',()=>{
  const a=valley(),b=valley()
  a.w.advance(2*year+5.25,400,80)
  const site=a.w.sites.find(s=>s.bound)
  const t=a.timber.byId.get(site.id)
  a.timber.fell(t,new Vector3(1,0,0))
  t.state='loose'
  assert.ok(a.timber.grip(t,t.a))
  const saved=copy({woodland:a.w.state(),wood:a.timber.state()})
  b.w.restore(saved.woodland)
  b.timber.restore(saved.wood)
  b.w.refresh()
  assert.equal(b.timber.held.id,t.id)
  assert.equal(b.timber.held.length,t.length)
  assert.equal(b.log.radius,a.log.radius)
  assert.deepEqual(b.w.state(),a.w.state())
  a.w.advance(30,400,80);b.w.advance(30,400,80)
  assert.deepEqual(b.w.state(),a.w.state())
  assert.deepEqual(b.w.shade,a.w.shade)
})

test('summer uptake is limited to mobile recharge, shade reduces losses and tree cover increases storm intake',()=>{
  const {h,w}=valley()
  const totals={evaporated:0,seeped:0,percolated:0,soilDrying:0,springs:0,captured:0,returned:0,recharged:0,deepLoss:0}
  const g=makeGroundwater(h,N,S,totals),soil=makeSoilWater(h,N,S,totals,g)
  const i=cell(0,0),j=cell(0,32)
  h.logged=true
  h.soilWater.fill(0)
  for(const k of [i,j])g.recharge(k,soil.receive(k,.004,1))
  assert.ok(h.water[i]<h.water[j])
  h.water[i]=h.water[j]=.12
  const input=(sum(h.soilWater)+sum(h.water))*S*S+g.volume
  const c={...h.climate,season:'Summer',heat:.6}
  for(let n=0;n<12;n++)soil.advance(4,c)
  assert.ok(h.water[i]>h.water[j])
  assert.ok(totals.treeUptake>0&&w.uptake[i]>0)
  assert.equal(w.uptake[j],0)
  assert.ok(Math.abs((sum(h.water)+sum(h.soilWater))*S*S+g.volume+totals.evaporated+totals.deepLoss+totals.soilDrying-input)<1e-7)
  const before=totals.treeUptake
  soil.advance(4,h.climate)
  assert.equal(before,totals.treeUptake)
  assert.ok(!w.uptake.some(Boolean))
})

function withCanvas(make){
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return make()}
  finally{if(old)globalThis.document=old;else delete globalThis.document}
}

test('bank pioneers retain unknown ages and the new cohort keeps its real age after loading',()=>{
  function bank(){
    const a=valley(),{h,timber,w}=a
    h.logged=true;h.projects={dams:0,channels:0};h.habitatRecovery=.8
    h.ground=x=>Math.abs(x)<4?-.24:.12
    h.depth=x=>Math.abs(x)<4?.24:0
    const eco=withCanvas(()=>makeEcology(new Scene(),h,timber))
    w.seedlings=eco.seedlings
    return {...a,eco}
  }
  const a=bank(),before=a.eco.state()
  Object.assign(before,{time:300,lastGrowth:300,growth:120,stage:1,nextSeed:12000})
  const site={x:4.3,z:0,base:.12,size:1,health:1,a:0,age:40,woodScale:1}
  before.plants[2].push(site,{...site,z:8,sprouted:0})
  before.plants[3].push({...site,z:16,sprouted:0,woodScale:0,age:300})
  a.eco.restore(before)
  for(let n=0;n<100;n++){
    a.eco.update(1,120,75)
    a.w.advance(1,120,75)
  }
  const shoot=a.w.seedlings()[0]
  assert.ok(shoot.growth>0&&shoot.growth<.04)
  assert.equal(a.w.inspect(site,'sapling430_0').years,null)
  a.w.advance(year-100,120,0)
  const b=bank(),data=copy({eco:a.eco.state(),wood:a.timber.state(),forest:a.w.state()})
  b.eco.restore(data.eco);b.w.restore(data.forest);b.timber.restore(data.wood);b.w.refresh()
  assert.equal(b.w.inspect(site,'sapling430_0').years,null)
  assert.equal(b.w.inspect(site,'sapling430_800').years,1)
  assert.equal(b.w.inspect(shoot,shoot.id).years,1)
  assert.equal(b.timber.byId.get('sapling430_800').length,a.timber.byId.get('sapling430_800').length)
})

test('gradual crown decay and branch harvest share one supply without inflating the collection count',()=>{
  const a=valley(),t=a.alder
  a.timber.fell(t,new Vector3(1,0,0))
  t.state='loose';t.b.set(t.length,0,0)
  assert.ok(a.timber.takeBranch(t))
  a.w.advance(2*year,0,0)
  assert.ok(t.lost>0&&t.harvest<1)
  assert.equal(Math.round(t.harvest*t.yield)-t.lost,1)
  const b=valley(),data=copy({wood:a.timber.state(),forest:a.w.state()})
  b.w.restore(data.forest);b.timber.restore(data.wood)
  assert.equal(b.alder.lost,t.lost)
  b.w.advance(year*5,0,0)
  assert.equal(b.alder.harvest,1)
  assert.equal(b.alder.lost,t.yield-1)
  assert.equal(b.timber.takeBranch(b.alder),false)
})

test('young trees, deadwood and fungi render in shared meshes',()=>{
  const {h,w,timber}=valley(),scene=new Scene()
  const draw=withCanvas(()=>makeGrove(scene,h,timber,{wildlifeDepth:{value:0}}))
  w.advance(1.5*year,600,100)
  draw(1)
  const count=pattern=>scene.children.filter(m=>pattern.test(m.name)).reduce((n,m)=>n+m.count,0)
  assert.ok(count(/ stems/)>0&&count(/ foliage/)>0&&count(/Moss/)>0)
  assert.ok(count(/fungi/)>0)
  for(const m of scene.children)assert.ok(m.instanceMatrix.array.every(Number.isFinite))
})
