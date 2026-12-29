import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {N,S,Hydro} from '../hydro.js'
import {makeGeology,blankSoil,fractions} from '../geology.js'
import {makeErosion} from '../erosion.js'
import {makeSoilWater} from '../soilWater.js'
import {operator} from '../operator.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const cell=(x,z)=>(N*N-1)/2+Math.round(x/S)+N*Math.round(z/S)
const clay=[0,0,0,1,0,0,0],sand=[0,1,0,0,0,0,0],gravel=[0,0,1,0,0,0,0]
const volume=a=>a.reduce((x,y)=>x+y,0)*S*S
const near=(x,y,tol=1e-5)=>assert.ok(Math.abs(x-y)<tol,x+' != '+y)
function add(h,i,mix,d){
  const before=h.bed[i]
  h.bed[i]+=d
  h.geology.place(i,before,h.bed[i],mix)
}
function cut(h,i,d){
  const before=h.bed[i],out=blankSoil()
  h.bed[i]-=d
  h.geology.take(i,before,h.bed[i],out)
  return out
}
function rig(h,compact=false){
  const world={waterMode:false,compact,spread:true,disturb(){},imprint(){}}
  const keys=new Set()
  const op=operator(new Scene(),h,world,()=>{},keys)
  function click(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;i<500&&op.task;i++)op.update(1/30)
    assert.equal(op.task,null)
  }
  return {op,keys,click}
}

test('native horizons are repeatable, vary across the valley, and resist deep cutting',()=>{
  const h=new Hydro('expert',{layers:true}),g=h.geology
  const i=cell(-4,-4.5)
  assert.equal(g.inspect(i).label,'Clay')
  const labels=new Set()
  for(let j=0;j<h.bed.length;j+=17)labels.add(g.inspect(j).label)
  assert.ok(labels.has('Topsoil')&&labels.has('Peat')&&labels.has('Clay'))
  const amounts=cut(h,i,4)
  near(amounts.reduce((sum,v)=>sum+v,0),4*S*S)
  assert.ok(amounts[3]>.06&&amounts[2]>.01)
  assert.equal(g.inspect(i).label,'Bedrock')
  assert.ok(g.bite[i]<.08&&g.scour[i]<.05)
  const state=g.inspect(i)
  g.restore()
  assert.deepEqual(g.inspect(i),state)
})

for(const compact of [false,true])test((compact?'308':'330F')+' cuts, saves a loaded bucket and spreads clay across the bed',()=>{
  const h=new Hydro('expert',{layers:true}),{op,click}=rig(h,compact)
  const terrain=volume(h.bed),water=volume(h.water)
  click(-4,-4.5)
  assert.ok(op.material.clay>85&&op.load>op.capacity*.6)
  near(terrain-volume(h.bed),op.load,.0001)
  const snapshot=decodeSave(encodeSave({geology:h.geology.state(),machine:op.state()}))
  const {op:next,click:deliver}=rig(h,compact)
  h.geology.restore(snapshot.geology)
  next.restore(snapshot.machine)
  assert.equal(next.load,op.load)
  assert.equal(next.material.details,op.material.details)
  deliver(-4,4)
  near(next.load,0)
  near(terrain,volume(h.bed),.0002)
  near(volume(h.water),water)
  const center=h.geology.inspect(cell(-4,4))
  assert.ok(center.clay>.1&&center.clay<.2)
  assert.ok(h.geology.inspect(cell(-4,4.5)).seal>.35)
  assert.equal(h.geology.inspect(cell(-4,7)).seal,0)
  const old=next.state()
  next.restore({...old,load:.2,water:0,cargo:undefined})
  assert.equal(next.load,.2)
  assert.equal(next.material.label,'Topsoil')
})

test('removed spoil is measured through multiple contacts and scouring unseals the lining',()=>{
  const h=new Hydro('classic',{layers:true}),g=h.geology,i=cell(-21,14)
  const original=g.inspect(i)
  add(h,i,clay,.16)
  const loose=g.inspect(i)
  g.compact(i,3)
  const rolled=g.inspect(i)
  assert.ok(rolled.pack>.9&&rolled.seal>.9&&rolled.intake<loose.intake)
  add(h,i,sand,.04)
  assert.ok(g.inspect(i).intake<loose.intake)
  const amounts=cut(h,i,.08)
  near(amounts[3],.01)
  near(amounts[1],.01)
  assert.ok(g.inspect(i).seal<rolled.seal)
  cut(h,i,h.bed[i]-h.original[i])
  near(g.seal[i],0)
  near(g.intake[i],original.intake)
  const before=h.bed[i]
  h.bed[i]+=.036
  g.settle(i,before,h.bed[i])
  assert.ok(g.seal[i]>.25)
  h.bed[i]=before
  g.take(i,before+.036,before)
  near(g.seal[i],0)
})

test('a lined pond leaks mainly through gaps, still evaporates and retains its water budget',()=>{
  const h=new Hydro('classic',{layers:true}),g=h.geology
  const cells=[cell(-24,-8),cell(-23,-8),cell(-22,-8),cell(-21,-8)]
  h.wet.fill(0);h.water.fill(0);h.initialWater.fill(0);h.reference.fill(-10)
  const totals={evaporated:0,seeped:0,percolated:0,soilDrying:0}
  const soil=makeSoilWater(h,N,S,totals)
  for(const [j,i] of cells.entries()){
    add(h,i,gravel,.2)
    if(j===1)add(h,i,fractions([0,1,0,1,0,0,0]),.15)
    if(j>=2)add(h,i,clay,.15)
    if(j===3)g.compact(i,3)
    h.water[i]=.125
  }
  const input=volume(h.water)
  const climate={season:'Spring',drought:0,winter:0,snowCover:0}
  for(let t=0;t<150;t++)soil.advance(4,climate)
  const [leak,blend,loose,packed]=cells.map(i=>.125-h.water[i])
  assert.ok(leak>blend&&blend>loose&&loose>packed&&packed>0)
  assert.ok(totals.evaporated>0&&totals.seeped>0)
  near(input,volume(h.water)+volume(h.soilWater)+totals.evaporated+totals.percolated,1e-6)
})

test('moving tracks and Grade compact the lining and conserve transported clay',()=>{
  const h=new Hydro()
  for(const f of ['bed','original','wet','water','initialWater'])h[f].fill(0)
  const g=makeGeology(h,N,S)
  // Cover native clay so the blade and treads cannot mine additional
  // material at the edge of this test strip.
  for(let x=-10;x<=6;x+=S)for(let z=-4;z<=4;z+=S)add(h,cell(x,z),sand,.4)
  const {op,keys}=rig(h,true)
  const measure=()=>g.state().reduce((s,[,stack])=>s+stack.reduce((a,l)=>a+(l[1]-l[0])*l[6],0),0)*S*S
  for(let x=-5;x<1;x+=S)for(let z=-2;z<=2;z+=S)add(h,cell(x,z),clay,.13)
  const clayBefore=measure(),terrain=volume(h.bed)
  op.setBlade(1)
  for(let j=0;j<30;j++)op.update(1/30)
  keys.add('KeyW')
  for(let j=0;j<175;j++)op.update(1/30)
  assert.ok(g.state().some(([i])=>g.inspect(i).pack>.35))
  near(volume(h.bed),terrain,.0002)
  near(measure(),clayBefore,.0002)
})

test('a v8 valley retains all grids, weather and sediment, then a v9 save preserves clay',()=>{
  const h=new Hydro(),e=makeErosion(h)
  const keys=['bed','water','wet','flowX','flowZ','turbidity','rutDepth']
  h.dig(-8,2,1.3,1);h.drop(-6,2,1,.6);h.step(1)
  const v8=decodeSave(encodeSave({arrays:keys.map(k=>h[k]),weather:h.weatherState(),erosion:e.state()}))
  const restored=new Hydro('classic',{layers:true}),model=makeErosion(restored)
  keys.forEach((k,i)=>restored[k].set(v8.arrays[i]))
  const g=restored.geology
  g.restore(v8.geology,v8.erosion.change)
  restored.restoreWeather(v8.weather)
  model.restore(v8.erosion)
  for(const k of keys)assert.deepEqual(restored[k],h[k])
  assert.deepEqual(restored.weatherState(),v8.weather)
  assert.deepEqual(model.change,e.change)
  const i=cell(-11,3)
  add(restored,i,clay,.16);g.compact(i,2)
  restored.step(1)
  const saved=g.inspect(i),layers=decodeSave(encodeSave(g.state()))
  g.restore(layers)
  assert.deepEqual(g.inspect(i),saved)
  assert.ok(g.intake.every(Number.isFinite))
})

test('saturated beds still transmit water slowly through sand and gravel, much less through a packed liner',()=>{
  const h=new Hydro('expert',{layers:true}),g=h.geology
  const cells=Array.from({length:7},(_,k)=>cell(24+k,15))
  const [gaps,beach,loose,packed,shallow,submerged,creek]=cells
  h.wet.fill(0);h.water.fill(0);h.initialWater.fill(0);h.soilHead.fill(-10)
  const totals={evaporated:0,seeped:0,percolated:0,soilDrying:0}
  const soil=makeSoilWater(h,N,S,totals)
  for(const i of cells){
    add(h,i,i===beach?sand:gravel,.65)
    if(i===loose||i===packed)add(h,i,clay,.15)
    if(i===packed)g.compact(i,3)
    h.water[i]=i===shallow?.005:.2
    h.soilWater[i]=g.capacity[i]
  }
  h.soilHead[submerged]=h.bed[submerged]+.1
  h.initialWater[creek]=.1
  const before=volume(h.water)+volume(h.soilWater)
  const climate={season:'Spring',drought:0,winter:0,snowCover:0}
  soil.advance(4,climate)
  const loss=h.lossRate
  assert.ok(loss[gaps]>loss[beach]&&loss[beach]>loss[loose]&&loss[loose]>loss[packed])
  assert.ok(loss[gaps]>loss[shallow]&&loss[shallow]>loss[creek])
  near(loss[submerged],loss[creek])
  for(let n=1;n<300;n++)soil.advance(4,climate)
  const extra=h.water[creek]-h.water[gaps]
  assert.ok(extra>.0005&&extra<.001,'modest extra loss in one season')
  assert.ok(.2-h.water[packed]<.001,'evaporation still applies on clay')
  near(before,volume(h.water)+volume(h.soilWater)+totals.evaporated+totals.percolated,1e-6)
  assert.ok(g.drainage.every(v=>Number.isFinite(v)&&v>0&&v<=3.601))
})

test('the buried layer matters under identical gravel and survives loads, packing and recutting',()=>{
  const h=new Hydro('expert',{layers:true}),g=h.geology
  const i=h.bed.findIndex((y,i)=>g.inspect(i).depth===0&&g.inspect(i).thickness>.6)
  assert.ok(i>=0)
  add(h,i,gravel,.2)
  near(g.intake[i],3.6)
  assert.ok(g.drainage[i]<.2,'native clay under loose gravel')
  cut(h,i,.2)
  add(h,i,gravel,.7)
  const open=g.drainage[i]
  near(open,3.6)
  add(h,i,clay,.15)
  const loose=g.drainage[i]
  g.compact(i,3)
  add(h,i,gravel,.2)
  const lined=g.drainage[i],layer=encodeSave(g.state())
  assert.ok(lined<loose&&loose<.05)
  g.restore(decodeSave(layer))
  near(g.drainage[i],lined)
  cut(h,i,.35)
  near(g.drainage[i],open,.0001)
})

test('discontinuous legacy deposits cannot leave a zero-capacity surface or create clay',()=>{
  const h=new Hydro('classic',{layers:true}),g=h.geology,i=cell(-11,7)
  const base=h.bed[i]
  add(h,i,clay,.02)
  const saved=g.state()
  h.bed[i]+=.26
  g.restore(saved)
  near(g.capacity[i],.014)
  assert.ok(g.intake[i]>0&&g.intake[i]<=1)
  near(g.inspect(i).clay,.02)
  assert.equal(g.inspect(i).label,'Topsoil')
  g.restore(g.state())
  const removed=cut(h,i,.27)
  near(removed[0],.26*S*S)
  near(removed[3],.01*S*S)
  // Older interfaces can also overlap, or project above the cut.
  g.restore([[i,[[base,base+.02,0,...sand],[base+.005,base+.2,0,...clay]]]])
  near(g.inspect(i).clay,.005)
  near(g.state()[0][1].at(-1)[1],h.bed[i])
  assert.ok(g.capacity[i]>0&&Number.isFinite(g.intake[i]))
})
