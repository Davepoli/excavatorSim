import test from 'node:test'
import assert from 'node:assert/strict'
import {makeGroundwater} from '../groundwater.js'
import {makeSoilWater} from '../soilWater.js'
import {Hydro,N} from '../hydro.js'
import {decodeSave,encodeSave} from '../saveCodec.js'

const fair={drought:0,season:'Spring',snowCover:0,winter:0}
const sum=a=>a.reduce((a,b)=>a+b,0)
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' versus '+b)
function hillside(lining=1){
  const n=9,field=(d=0)=>new Float32Array(n*n).fill(d)
  const source=37,eye=43
  const bed=field()
  for(let i=0;i<bed.length;i++)bed[i]=2-(i%n)*.22
  const h={bed,original:bed.slice(),initialWater:field(),wet:field(),water:field(),
    rutDepth:field(),reference:field(),geology:{drainage:field(1),intake:field(1),capacity:field(.014)},rain:0}
  h.geology.drainage[source]=h.geology.intake[source]=lining
  const totals={evaporated:0,seeped:0,percolated:0,soilDrying:0,springs:0,
    captured:0,returned:0,recharged:0,deepLoss:0}
  const a=makeGroundwater(h,n,.5,totals),soil=makeSoilWater(h,n,.5,totals,a)
  bed[eye]=a.table(eye)-.15
  return {a,h,totals,source,eye,soil}
}

test('recharge travels downhill with delay and a cut exposes finite seepage',()=>{
  const {a,h,totals,source,eye}=hillside()
  a.recharge(source,.017)
  for(let n=0;n<5;n++)a.advance(4,fair)
  assert.equal(h.water[eye],0)
  for(let n=0;n<240;n++)a.advance(4,fair)
  assert.ok(h.water[eye]>0&&h.water[eye]<.01)
  assert.equal(h.water[source],0)
  assert.ok(a.state().mobile.every(v=>Number.isFinite(v)&&v>=0))
  near(a.volume+totals.deepLoss+sum(h.water)*.25,.017*.25)
  near(totals.returned,totals.springs)
  const before=h.water[eye]
  h.water[eye]=1
  a.advance(4,fair)
  assert.equal(h.water[eye],1)
  assert.ok(before>0)
})

test('storms, drought and a packed lining partition water without duplicating it',()=>{
  const open=hillside(3.6),sealed=hillside(.01)
  for(const {a,h,totals,source,soil} of [open,sealed]){
    h.water[source]=.25
    h.soilWater[source]=.014
    const input=(sum(h.water)+sum(h.soilWater))*.25
    for(let i=0;i<310;i++){
      soil.advance(4,{...fair,drought:i>100?1:0})
    }
    const rain=.005
    a.recharge(source,soil.receive(source,rain,1))
    soil.advance(4,fair)
    near(input+rain*.25,(sum(h.water)+sum(h.soilWater))*.25+a.volume+
      totals.evaporated+totals.deepLoss+totals.soilDrying)
  }
  assert.ok(open.totals.recharged>sealed.totals.recharged*3)
  assert.ok(open.h.water[open.source]<sealed.h.water[sealed.source])
})

test('legacy valleys load with no backdated discharge, recharge round-trips exactly',()=>{
  const h=new Hydro('expert',{layers:true}),i=(N*N-1)/2-18
  h.bed[i]=h.aquifer.table(i)-.6
  const old=h.weatherState()
  delete old.aquifer;delete old.winter
  const bed=h.bed.slice(),water=h.water.slice()
  h.restoreWeather(old)
  assert.deepEqual(h.bed,bed);assert.deepEqual(h.water,water)
  assert.equal(h.aquifer.volume,0)
  h.aquifer.recharge(i,.004)
  const saved=decodeSave(encodeSave(h.weatherState()))
  h.restoreWeather(saved)
  assert.deepEqual(h.weatherState(),saved)
  h.step(5)
  assert.ok(h.aquifer.volume>0&&h.aquifer.volume<.1)
  assert.ok(h.water.every(Number.isFinite))
})
