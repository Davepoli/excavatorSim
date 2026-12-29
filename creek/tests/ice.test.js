import test from 'node:test'
import assert from 'node:assert/strict'
import {makeIce} from '../ice.js'
import {Hydro,N,S} from '../hydro.js'
import {forecast} from '../forecast.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

test('shallow, still water ices over first, fast channels stay open and warm water thaws',()=>{
  const water=new Float32Array(9).fill(.08),flowX=new Float32Array(9),flowZ=flowX.slice()
  const climate={frost:1,temperature:-7}
  water[0]=0;water[2]=1;flowX[4]=.07
  const h={water,flowX,flowZ,climate},ice=makeIce(h,3,.5)
  const before=water.slice()
  for(let j=0;j<90;j++)ice.advance(1)
  assert.equal(h.ice[0],0)
  assert.ok(h.ice[1]>.8&&h.ice[2]<.5&&h.ice[2]>0)
  assert.equal(h.ice[4],0)
  assert.ok(h.iceActive)
  climate.temperature=9;climate.frost=0
  for(let j=0;j<60;j++)ice.advance(1)
  assert.equal(h.iceActive,false)
  assert.equal(h.iceArea,0)
  assert.deepEqual(water,before)
})

test('winter cover persists in a save, scooping breaks it and ice drag conserves the water grid',()=>{
  const h=new Hydro('classic',{layers:true})
  const weather=h.weatherState()
  weather.time=4190
  weather.showers=[{start:4390,duration:101,kind:'snow',intensity:.0001},
    {start:4650,duration:96,kind:'snow',intensity:.00012}]
  h.restoreWeather(weather)
  h.water.fill(.2);h.bed.fill(0);h.flowX.fill(0);h.flowZ.fill(0);h.inflow=0
  h.watershed.advance(160.25)
  const index=(N*N-1)/2
  assert.ok(h.ice[index]>.95)
  const saved=decodeSave(encodeSave(h.weatherState()))
  h.ice.fill(0)
  h.restoreWeather(saved)
  assert.deepEqual(h.weatherState(),saved)
  assert.match(forecast(h,1),/Ice cover/)
  const volume=()=>h.water.reduce((s,d)=>s+d,0)*S*S
  const total=volume()
  const taken=h.scoopWater(0,0,.04)
  assert.ok(taken>0)
  assert.equal(h.ice[index],0)
  assert.ok(h.ice[index+6]>.95)
  assert.ok(Math.abs(total-taken-volume())<.00001)
  h.inflow=0;h.water.fill(0)
  for(let i=-5;i<=5;i++)h.water[index+i]=.14
  const isolated=volume()
  h.step(.25)
  assert.ok(Math.abs(isolated-volume())<.00001)
})
