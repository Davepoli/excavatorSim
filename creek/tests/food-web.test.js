import test from 'node:test'
import assert from 'node:assert/strict'
import {seasonAt} from '../calendar.js'
import {Scene} from 'three'
import {Hydro,N,S,channel} from '../hydro.js'
import {makeFoodWeb,cell,east,south} from '../foodWeb.js'
import {makeVisitors} from '../visitors.js'
import {makeRiverLife} from '../riverLife.js'
import {makePondMonitor} from '../pond.js'
import {makeClimate} from '../weather.js'
import {makeMallards} from '../mallards.js'
import {makeEagle} from '../eagle.js'
import {Timber} from '../timber.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const field=()=>new Float32Array(N*N)
const middle=cell(0,0)
function pools(){
  const h={inlet:field(),inflow:0,bed:field(),water:field(),flowX:field(),flowZ:field(),initialWater:field(),
    ice:field(),iceThickness:field(),turbidity:field(),sediment:field(),woodFaces:new Map(),
    climate:{season:'Spring',temperature:16},ground:(x,z)=>h.bed[cell(x,z)],depth:(x,z)=>h.water[cell(x,z)]}
  const fill=(i,d)=>{h.water[i]=d;h.bed[i]=-d}
  for(let i=cell(0,-52);i<N*N;i+=N)fill(i,.36)
  h.initialWater.set(h.water)
  for(let x=6;x<15;x++)for(let y=-4;y<=4;y++)fill(middle+x+y*N,.21)
  return {h,fill,i:middle+10}
}

test('aging pools diverge with shade, heat, sediment, mixing and freeze',()=>{
  const {h,i}=pools()
  h.climate.temperature=31
  const timber={byId:new Map([[1,{kind:'tree',state:'rooted',radius:.22,length:6,
    a:{x:east(i),z:south(i)+.57},species:'pine'}]])}
  const w=makeFoodWeb(h,timber)
  const {temperature,oxygen,algae,larvae,plants}=w.fields
  const open=i-4-4*N,flowing=i+4+4*N
  h.flowZ[flowing]=.19
  w.advance(64)
  assert.equal(plants[i],0)
  assert.ok(larvae[i]<.02)
  w.advance(830)
  assert.ok(temperature[i]<temperature[open]&&algae[i]<algae[open])
  assert.ok(oxygen[flowing]>oxygen[open]+1)
  h.sediment[flowing]=.017
  w.advance(8)
  assert.ok(w.clarity[flowing]<.5)
  h.ice[i]=1;h.iceThickness[i]=.2;h.climate.temperature=-6
  w.advance(500)
  assert.ok(temperature[i]<4)
  assert.equal(w.pass(i,i+1),false)
  h.water[i]=0;w.advance(8)
  for(const a of Object.values(w.fields))assert.equal(a[i],0)
})

test('bypass and timber gates change passage, fish move only one passable face at a time',()=>{
  const {h,fill,i}=pools(),w=makeFoodWeb(h)
  assert.equal(w.passage[middle],3)
  w.advance(400)
  assert.ok(!w.passage[i]&&w.fish.every(f=>east(f.i)===0))
  for(let k=1;k<6;k++)fill(middle+k,.3)
  const gate=middle+3
  h.woodFaces.set(gate,true)
  h.woodCoverage=()=>({blocked:.82,gap:.05})
  w.advance(16)
  assert.equal(w.passage[i],0)
  fill(gate+N,.32);fill(gate+N+1,.32)
  w.advance(8)
  assert.equal(w.passage[i],3)
  fill(gate+N,.04)
  w.advance(8);assert.equal(w.passage[i],0)
  h.woodFaces.clear()
  const f=w.fish[0]
  f.i=f.from=middle;f.heading=0
  let reached=false
  for(let t=0;t<500;t++){
    w.advance(2)
    for(const a of w.fish){
      if(a.from!==a.i)assert.ok(w.pass(a.from,a.i))
      if(east(a.i)>=6*S)reached=true
    }
  }
  assert.ok(reached)
  fill(gate,0);w.advance(8)
  assert.equal(w.passage[i],0)
})

test('frog nursery is valuable without fish, develops slowly, calls at dusk and dries out',()=>{
  const {h,i}=pools(),w=makeFoodWeb(h)
  const gauge=makePondMonitor(h)
  gauge.select(0,0);gauge.flux(2.4)
  const before=gauge.state(),site=makePondMonitor(h,false)
  assert.ok(site.select(east(i),0))
  w.advance(280)
  assert.equal(w.report(site.mask).frogs,0)
  const stages=new Set()
  for(let t=0;t<184;t++){
    w.advance(8)
    const r=w.report(site.mask)
    assert.equal(r.adult+r.young,0)
    if(r.eggs)stages.add('eggs')
    if(r.tadpoles)stages.add('tadpoles')
    if(r.frogs>2)stages.add('adults')
  }
  assert.deepEqual([...stages],['eggs','tadpoles','adults'])
  assert.ok(w.report(site.mask).dragonflies>.15)
  assert.equal(w.callers().length,0)
  h.climate.solar={day:.5,dusk:1,dawn:0}
  assert.ok(w.callers().length)
  const food=w.forage(east(i),0)
  assert.ok(w.graze(east(i),0)&&w.forage(east(i),0)<food)
  for(const j of w.wet)if(site.mask[j])h.water[j]=0
  w.advance(400)
  assert.equal(w.report(site.mask),null)
  site.remap()
  assert.equal(site.reading.area,0)
  assert.equal(h.pond,gauge)
  assert.deepEqual(gauge.state(),before)
})

test('deep refuge draws fish during winter and a dry trap causes gradual loss',()=>{
  const {h,fill,i}=pools(),w=makeFoodWeb(h)
  fill(i,.8);h.climate.season='Winter'
  const f=w.fish[0]
  f.i=f.from=i-3
  w.advance(40)
  assert.equal(f.i,i)
  fill(i,0);w.advance(2)
  assert.ok(w.fish.includes(f))
  w.advance(40)
  assert.ok(!w.fish.includes(f))
})

test('legacy worlds initialise once without altering water, v14 resumes including fractional timers',()=>{
  const {h}=pools()
  const water=h.water.slice(),bed=h.bed.slice()
  const w=makeFoodWeb(h),v=makeVisitors(h,w)
  w.restore(undefined);v.restore(undefined)
  assert.equal(w.clock,0)
  w.advance(702.38);v.advance(702.38)
  const save=()=>({food:w.state(),visitors:v.state()})
  const snapshot=decodeSave(encodeSave(save()))
  function run(){
    for(let i=0;i<60;i++){w.advance(2.33);v.advance(2.33)}
    return save()
  }
  const next=run()
  w.restore(snapshot.food);v.restore(snapshot.visitors)
  assert.deepEqual(save(),snapshot)
  assert.deepEqual(run(),next)
  assert.deepEqual(h.bed,bed);assert.deepEqual(h.water,water)
})


test('staggered spring migration leaves residents throughout the creek',()=>{
  const h=new Hydro(),weather=makeClimate(h,23),w=makeFoodWeb(h)
  const initial=w.fish.map(f=>south(f.i))
  for(let i=0;i<600;i++){
    weather.advance(2);w.advance(2)
  }
  assert.ok(w.fish.some(f=>initial[f.id-1]-south(f.i)>10))
  assert.ok(w.fish.some(f=>south(f.i)>12))
  assert.ok(w.fish.filter(f=>Math.abs(south(f.i))<26).length>w.fish.length*.2)
  assert.ok(w.fish.some(w.fry))
})

test('mallards consume the plants and larvae at the location of their meal',()=>{
  const h=new Hydro(),web=makeFoodWeb(h),birds=makeMallards(new Scene(),h)
  const forage=web.forage
  let bites=0
  const eat=web.graze
  web.graze=(x,z)=>{
    const before=forage(x,z)
    if(!eat(x,z))return false
    assert.ok(forage(x,z)<before)
    bites++
    return true
  }
  for(let i=0;i<300;i++)birds.update(.2,2,[])
  assert.ok(bites>0)
})

test('spring fry mature, herons and deer leave on disturbance, and eagle catches cost real fish',()=>{
  const h=new Hydro(),timber=new Timber(h),scene=new Scene()
  for(const z of [-14,-9,10,15]){
    const x=channel(z)+Math.sign(z)*3.65,y=h.ground(x,z)
    timber.add({kind:'tree',species:'forage',id:'alder'+z,a:[x,y,z],b:[x,y+5.25,z],radius:.1})
  }
  const w=makeFoodWeb(h,timber),v=makeVisitors(h,w),eagle=makeEagle(scene,h,timber)
  const draw=makeRiverLife(scene,h,w,v)
  let catches=0,heron=0,deer=0,fry
  h.climate.temperature=16
  for(let t=0;t<3200;t++){
    h.climate.time=t
    h.climate.season=seasonAt(t).name
    w.advance(1)
    if(t<400)assert.ok(!w.fish.some(w.fry))
    fry??=w.fish.find(w.fry)
    const n=w.fish.length
    eagle.update(1,2,[])
    if(n>w.fish.length){assert.ok(eagle.watch().caught);catches++}
    const m=w.fish.length
    v.advance(1)
    if(w.fish.length<m){assert.equal(v.current.heron.mode,'eat');heron++}
    if(v.current.deer.mode==='drink')deer++
    for(const [name,mode,exit] of [['Heron','stalk','fly'],['Deer','drink','flee']]){
      if(v.current[name.toLowerCase()].mode!==mode)continue
      const visitor=v[name].watch(),s=v.state()
      v.advance(.25,[{...visitor,radius:5}])
      assert.equal(v.current[name.toLowerCase()].mode,exit)
      v.restore(s)
    }
    if(t%25===0)draw()
  }
  assert.ok(catches>0&&heron>0&&deer>0,JSON.stringify({catches,heron,deer}))
  assert.ok(fry&&!w.fry(fry))
  assert.ok(scene.getObjectByName('Creek wildlife').instanceMatrix.array.every(Number.isFinite))
  h.climate.season='Winter';v.advance(900)
  assert.equal(v.Deer.watch(),null);assert.equal(v.Heron.watch(),null)
})
