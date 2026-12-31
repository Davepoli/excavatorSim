import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Hydro,N,S} from '../hydro.js'
import {makeGeology} from '../geology.js'
import {makeErosion} from '../erosion.js'
import {makePondMonitor} from '../pond.js'
import {makeDamStability} from '../damStability.js'
import {Timber} from '../timber.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const mid=(N*N-1)/2
const clay=[0,0,0,1,0,0,0],sand=[0,1,0,0,0,0,0],gravel=[0,0,1,0,0,0,0]
const volume=a=>a.reduce((x,y)=>x+y,0)*S*S
const near=(x,y,tol=1e-5)=>assert.ok(Math.abs(x-y)<tol,x+' != '+y)
function basin(){
  const field=()=>new Float32Array(N*N)
  const h=Object.create(Hydro.prototype)
  Object.assign(h,{bed:field(),original:field(),initialWater:field(),reference:new Float64Array(N),
    flowX:field(),flowZ:field(),water:field(),wet:field(),rutDepth:field(),maxDepth:1,woodFaces:new Map()})
  makeGeology(h,N,S)
  makeErosion(h)
  return h
}
function place(h,i,depth,mix){
  const y=h.bed[i]
  h.bed[i]+=depth
  h.geology.place(i,y,h.bed[i],mix)
}
function ridge(material,across=N){
  const h=basin(),along=Math.abs(across)===1?N:1
  for(let k=-3;k<=3;k++){
    const i=mid+k*along
    place(h,i,1,material)
    for(let j=1;j<=6;j++){
      h.water[i-j*across]=.95
      h.water[i+j*across]=.12
    }
  }
  makeDamStability(h)
  return h
}
const at=h=>h.stability.sections.find(p=>p.i===mid)

test('the pond gauge accounts for dam-core leakage on each side without counting surface spill',()=>{
  const h=ridge(gravel)
  const g=makePondMonitor(h)
  assert.ok(g.select(0,-S))
  h.stability.advance(12);g.flux(12);g.sample()
  const sent=h.stability.transferred
  assert.ok(sent>0)
  near(g.reading.rates.seepage,sent/12,1e-10)
  assert.equal(g.reading.rates.outflow,0)
  assert.ok(g.select(0,S))
  h.stability.advance(12);g.flux(12);g.sample()
  near(g.reading.rates.springs,(h.stability.transferred-sent)/12,1e-10)
})

test('an untouched bank and an isolated pile do not leak across the watershed',()=>{
  const h=basin(),s=makeDamStability(h)
  for(let i=mid-4;i<=mid+4;i++){h.water[i-N]=.6;h.bed[i]=h.original[i]=1}
  place(h,mid,.2,sand)
  const water=h.water.slice()
  s.advance(20)
  assert.equal(s.sections.length,0)
  assert.deepEqual(h.water,water)
})

test('old fill, reversed side stream, compacted clay and finite reservoir exchange',()=>{
  const h=ridge(gravel,-1),s=h.stability
  const water=volume(h.water),bed=h.bed.slice()
  s.restore()
  assert.equal(at(h).up,mid+1)
  assert.equal(at(h).damage,0)
  near(volume(h.water),water,1e-9)
  s.advance(10)
  const seep=at(h).leak
  assert.ok(seep>0&&h.water[mid+1]<.95&&h.water[mid-1]>.12)
  near(volume(h.water),water)
  assert.deepEqual(h.bed,bed)
  place(h,mid,.13,clay)
  s.advance(10)
  const loose=at(h).leak
  h.geology.compact(mid,4)
  s.advance(10)
  assert.ok(at(h).leak<loose&&loose<seep*.2)
  near(volume(h.water),water)
  // Legacy saves lack deposited-layer records. Above-grade fill must
  // still be detected without generating historical damage.
  h.geology.restore()
  s.restore(null)
  assert.equal(at(h).damage,0)
  assert.ok(at(h).leak>0)
  h.water.fill(.4)
  s.advance(10)
  assert.equal(s.transferred,0)
  assert.equal(s.sections.length,0)
})

test('a short flood gives time to repair, a compacted clay core holds for several seasons',()=>{
  const h=ridge(clay)
  for(let k=-3;k<=3;k++)h.geology.compact(mid+k,6)
  const before=volume(h.water)
  for(let t=0;t<4800;t+=30)h.erosion.exchange(30)
  near(volume(h.water),before,1e-4)
  assert.equal(at(h).damage,0)
  near(h.bed[mid],1)
  const w=ridge(gravel)
  for(let t=0;t<300;t+=10)w.erosion.exchange(10)
  assert.ok(at(w).damage<.04)
  near(w.bed[mid],1)
  for(let t=0;t<2000;t+=20){
    w.water[mid-N]=.95;w.water[mid+N]=.12
    w.erosion.exchange(20)
  }
  const wear=at(w).damage
  assert.ok(wear>.15&&wear<.5)
  place(w,mid,.18,clay)
  w.geology.compact(mid,4)
  w.erosion.exchange(2)
  assert.ok(at(w).damage<wear*.25)
})

test('sustained overflow cuts and widens a local notch, conserving earth and sediment',()=>{
  const h=ridge(sand)
  const original=volume(h.bed)
  const step=()=>{
    h.flowZ[mid-N]=h.flowZ[mid]=.42
    h.water[mid-N]=1.20;h.water[mid]=.2;h.water[mid+N]=.12
    // Open outfall. Remove the fines as a flowing creek would do.
    h.erosion.exported+=h.sediment[mid]*S*S
    h.sediment[mid]=0
    h.erosion.exchange(12)
  }
  for(let i=0;i<50;i++)step()
  assert.ok(h.bed[mid]>.994&&at(h).damage<.12)
  const early=1-h.bed[mid]
  for(let i=0;i<495;i++)step()
  assert.ok(at(h).damage>.85)
  assert.ok(1-h.bed[mid]>10*early)
  assert.ok(h.bed[mid-1]<.999&&h.bed[mid+1]<.999)
  assert.ok(h.bed[mid+3]>.99)
  near(volume(h.bed)+volume(h.sediment)+h.erosion.exported,original,1e-7)
  const state=decodeSave(encodeSave(h.stability.state()))
  const bed=h.bed.slice(),water=h.water.slice()
  h.stability.restore(state)
  assert.deepEqual(h.stability.state(),state)
  assert.deepEqual(h.water,water)
  assert.deepEqual(h.bed,bed)
})

test('pressure loosens an exposed log first, brush and mud brace it and a bank tie can prevent movement',()=>{
  const h=basin(),t=new Timber(h),s=makeDamStability(h,t)
  const log=t.add({id:'crest',kind:'log',radius:.16,a:[-2,.24,0],b:[2,.24,0]})
  log.placed=true
  h.water.fill(.09,mid+1)
  h.water.fill(.91,0,mid-104)
  h.water.fill(.48,mid-104,mid+105)
  h.flowZ.fill(.18)
  t.refreshWater()
  s.advance(120)
  const open=s.sections[0].load
  assert.ok(open>.7&&log.va.length()===0)
  t.beaverBrush=[{x:0,y:.24,z:0,log:log.id,packed:true,mud:.04}]
  s.advance(5)
  assert.ok(s.sections[0].load<open)
  // Bank support remains independent of the submerged midspan.
  for(const k of [-4,4]){
    h.water[mid+k]=0
    h.bed[mid+k]=.14
  }
  for(let j=0;j<110;j++)s.advance(60)
  assert.ok(s.sections[0].damage<.1&&log.va.length()===0)
  h.bed[mid-4]=0;h.water[mid-4]=.48
  t.beaverBrush=[]
  for(let j=0;j<300&&log.va.length()===0;j++)s.advance(60)
  assert.ok(log.va.z>0&&log.vb.z===0)
  assert.equal(log.a.z,0,'only the normal contact solver should move the trunk')
  const state=decodeSave(encodeSave(s.state()))
  s.restore(state)
  assert.deepEqual(s.state(),state)
})

test('a side spillway reduces measured flow across the five-load High Valley crest',()=>{
  function run(spillway,reducedFlow){
    const h=new Hydro('expert',{layers:true,reducedFlow})
    // The new dry-weather creek stays below this crest. Compare the same
    // spillways during a 10 mm storm, and retain the original dry test too.
    if(reducedFlow){
      const weather=h.weatherState()
      weather.showers=[45,510].map(start=>({start,duration:85,intensity:.01*Math.PI/170,
        kind:'storm',strike:14,gustAt:40,force:.75}))
      h.restoreWeather(weather)
    }
    makeErosion(h)
    const s=makeDamStability(h)
    const pits=[-3.1,-5.7,-8.4,3.2,5.9]
    for(const [j,z] of pits.entries())h.drop(j-2,0,1.32,h.dig(-2.8,z,1.59,2),h.lastSoil)
    if(spillway)for(let j=-5;j<=6;j++)for(const k of [7,8]){
      const i=mid+j*N+k,y=h.bed[i]
      h.bed[i]=Math.min(y,.24-.013*j)
      h.geology.take(i,y,h.bed[i])
    }
    const crest=h.bed[mid]
    h.step(40)
    let crossed=0
    for(let n=0;n<12;n++){
      h.step(5)
      for(const p of s.sections)if(Math.abs(p.x)<2.6&&Math.abs(p.z)<.55)crossed+=p.overflow*5
    }
    assert.ok(h.bed[mid]>crest-.005)
    assert.ok(h.bed[mid-4*N]+h.water[mid-4*N]>.4)
    return crossed
  }
  for(const reducedFlow of [false,true]){
    const whole=run(false,reducedFlow),bypass=run(true,reducedFlow)
    assert.ok(bypass>0&&bypass<whole*.95,`${bypass} vs ${whole}`)
  }
})

test('a weakening jam sheds one woven patch at a time and exposes a gap to the beaver survey',()=>{
  const h=basin(),t=new Timber(h),s=makeDamStability(h,t)
  const log=t.add({id:'sill',kind:'log',radius:.12,a:[-2,.25,0],b:[2,.25,0]})
  log.placed=true
  h.water.fill(.05)
  for(let z=-4;z<=0;z++)for(let k=-6;k<=6;k++)h.water[mid+N*z+k]=z===0?.45:.88
  h.flowZ.fill(.18)
  t.beaverBrush=[0,1.3].map(x=>({x,y:.1,z:0,a:0,size:1,log:'sill',packed:true}))
  t.refreshWater()
  s.restore({wood:[['sill',{x:-2,z:0,damage:.71,cooldown:0}]]})
  assert.equal(t.packed,2)
  s.advance(2)
  t.refreshWater()
  assert.equal(t.packed,1)
  assert.ok(t.damSites().some(site=>site.gaps.length))
  s.advance(2)
  t.refreshWater()
  assert.equal(t.packed,1)
})

test('a dry bank cannot exert water pressure on a log in the shallows',()=>{
  const h=basin(),t=new Timber(h),s=makeDamStability(h,t)
  const log=t.add({id:'shore',kind:'log',radius:.17,a:[-2,.22,0],b:[2,.22,0]})
  log.placed=true
  h.water.fill(.35,mid-104)
  h.bed.fill(1,0,mid-104)
  s.advance(2)
  assert.equal(s.sections.length,0)
})
