import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Hydro,N,S} from '../hydro.js'
import {tributaryZ} from '../tributaries.js'
import {forecast} from '../forecast.js'
import {saveLevel,valleySettings} from '../saves.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const roundTrip=value=>decodeSave(encodeSave(value))
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`)

function setDrought(h){
  const w=h.weatherState()
  w.time=1600
  w.climate.dryFor=800
  w.climate.summerExposure=1
  w.showers=[2350,2680].map(start=>({start,duration:50,intensity:.00001,kind:'rain'}))
  h.restoreWeather(w)
}
function pond(h,s){
  for(let dx=-3;dx<=3;dx+=S)for(let dz=-3;dz<=3;dz+=S){
    const i=at(s.x+dx,s.z+dz),r=Math.max(Math.abs(dx),Math.abs(dz))
    h.bed[i]=s.base+(r<=2.5?-.4:.05)
    h.water[i]=r<=2.5?.34:0
  }
  Object.assign(s,{treeCover:1,woodlandCover:1,bankGrowth:1,soil:1,reserve:0,firstSeep:0,bankStorage:12})
}
const at=(x,z)=>Math.round(x/S)+(N-1)/2+N*(Math.round(z/S)+(N-1)/2)
function cut(h,s){
  for(let x=s.x+3;x<=s.mouthX+1;x+=S){
    const z=tributaryZ(s,x)
    for(let dz=-.5;dz<=.5;dz+=S){
      const i=at(x,z+dz)
      h.bed[i]=Math.min(h.bed[i],s.base-.23-.18*(x-s.x-3))
    }
  }
}

test('fresh starts use the smaller inlet and resaving never changes the original river',()=>{
  for(const [level,base,original] of [['classic',1.65,1.75],['logged',1.05,1.15],['expert',.86,.96]]){
    const fresh=new Hydro(level,valleySettings(level,null))
    const old=new Hydro(level,valleySettings(level,{version:15,level}))
    assert.equal(fresh.inflow,base)
    assert.equal(old.inflow,original)
    assert.ok(fresh.initialWater.reduce((a,b)=>a+b)<old.initialWater.reduce((a,b)=>a+b))
    for(const sim of [fresh,old]){
      const saved=roundTrip({version:16,level,reducedFlow:sim.reducedFlow})
      const resumed=new Hydro(level,valleySettings(level,saved))
      assert.equal(resumed.inflow,sim.inflow)
      assert.deepEqual(resumed.initialWater,sim.initialWater)
    }
  }
  assert.equal(valleySettings(saveLevel({level:'logged',version:4}),null).reducedFlow,false)
})

test('old summers resume at the previous drought loss, ramp once and preserve the ramp across saves',()=>{
  for(const [level,loss] of [['classic',.30],['logged',.35],['expert',.40]]){
    const h=new Hydro(level,{reducedFlow:false})
    const base=h.inflow
    setDrought(h)
    const legacy=h.weatherState()
    delete legacy.climate.summerExposure
    h.restoreWeather(legacy)
    close(h.inflow,base*.71)
    const advance=n=>{for(let i=0;i<n;i++)h.watershed.advance(1)}
    advance(30)
    close(h.inflow,base*(.71-(loss-.29)/3))
    const current=h.inflow,snapshot=roundTrip(h.weatherState())
    advance(60)
    close(h.inflow,base*(1-loss))
    h.restoreWeather(snapshot)
    close(h.inflow,current)
    advance(60)
    close(h.inflow,base*(1-loss))
    assert.ok(forecast(h,1).includes(Math.round(loss*100)+'%'))
  }
})

test('rooted banks store a fraction of drainage, respect a clay lining and cannot refill from a save',()=>{
  const h=new Hydro('expert',{layers:true})
  const [a,b]=h.tributaries
  for(const s of [a,b]){
    pond(h,s)
    s.reserve=10
    s.bankStorage=0
  }
  b.bankGrowth=0
  h.watershed.advance(.05)
  assert.ok(a.bankStorage>0&&a.bankStorage<=10-a.reserve)
  assert.equal(a.bankRelease,0)
  assert.equal(b.bankStorage,0)
  setDrought(h)
  a.reserve=0
  a.bankStorage=6
  h.geology.seal.fill(1)
  h.watershed.advance(.05)
  assert.equal(a.bankRelease,0)
  assert.equal(a.flow,0)
  h.geology.seal.fill(0)
  const before=a.bankStorage
  h.watershed.advance(.05)
  assert.ok(a.bankRelease>0&&a.bankRelease<=a.flow)
  assert.ok(a.bankStorage<=before-a.bankRelease*.05)
  const saved=roundTrip(h.weatherState())
  h.watershed.advance(1)
  h.restoreWeather(saved)
  close(a.bankStorage,saved.sites[0].bankStorage)
  close(a.bankRelease,saved.sites[0].bankRelease)
  for(const s of saved.sites){
    delete s.bankStorage
    delete s.bankRelease
  }
  h.restoreWeather(saved)
  assert.equal(a.bankStorage,0)
  assert.equal(a.bankRelease,0)
})

test('summer storage feeds the actual tributaries and each cut connects independently',()=>{
  const h=new Hydro('expert',{layers:true})
  setDrought(h)
  const [a,b]=h.tributaries
  pond(h,a)
  pond(h,b)
  h.step(20)
  assert.ok(!a.connected&&!b.connected)
  close(h.inflow,.86*.60)
  cut(h,a)
  h.step(120)
  assert.ok(a.connected&&!b.connected)
  assert.ok(a.outflow>.01&&b.outflow<.001)
  assert.ok(forecast(h,1).includes('Connected outlets (1/2)'))
  cut(h,b)
  h.step(180)
  let downstream=0
  for(let i=(N-1)*N;i<N*N;i++)downstream+=h.flowZ[i]*S
  assert.ok(downstream>h.inflow+.055)
  close(h.inflow,.86*.60)
  for(const s of [a,b]){
    assert.ok(s.connected&&s.outflow>.01)
    assert.ok(s.bankRelease>0&&s.bankRelease<=.01801)
    assert.ok(s.bankStorage<12&&s.bankStorage>0)
  }
  assert.ok(forecast(h,1).includes('Connected outlets (2/2)'))
  for(let dz=-6;dz<=6;dz+=S){
    const i=at(a.x+6,tributaryZ(a,a.x+6)+dz)
    h.bed[i]=a.base+1
    h.water[i]=0
  }
  h.step(15)
  assert.ok(!a.connected&&b.connected)
  close(h.inflow,.86*.60)
})
