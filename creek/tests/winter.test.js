import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {makeClimate,seasonSeconds} from '../weather.js'
import {winterPreview} from '../winterPreview.js'
import {makeIce} from '../ice.js'
import {floeLimit} from '../floes.js'
import {Hydro,N,S} from '../hydro.js'
import {operator} from '../operator.js'
import {forecast} from '../forecast.js'
import {decodeSave,encodeSave} from '../saveCodec.js'

test('one midwinter blizzard every year, snow only, including after reload at peak wind',()=>{
  const h={inflow:1,woodFaces:new Map(),tributaries:[]}
  const weather=makeClimate(h,61),c=h.climate
  let alerts=0,peak=0,total=0
  for(let year=1;year<=6;year++){
    while(c.time<year*4*seasonSeconds-1){
      const old=c.front,depth=weather.advance(1)
      if(old!==c.front&&old.blizzard)alerts++
      if(!c.blizzard)continue
      assert.equal(c.season,'Winter')
      assert.equal(h.rain,0)
      assert.equal(depth,0)
      assert.equal(c.storm,0)
      assert.equal(c.condition,'Blizzard')
      assert.ok(c.temperature<0)
      peak=Math.max(peak,c.wind)
      total+=c.precipitation
      if(c.blizzard>.98&&c.time<4800){
        const snap=weather.state()
        weather.restore(snap)
        assert.deepEqual(weather.state(),snap)
        assert.match(forecast(h,1),/Blizzard/)
      }
    }
    assert.equal(alerts,year)
    assert.ok(peak>1.1&&total>.010&&total<.015)
    assert.ok(c.snowDepth>.15&&c.snowDepth<.31)
    peak=total=0
  }
})

test('legacy winter forecasts retain in-progress snow and gain the forthcoming blizzard once',()=>{
  const h={inflow:1},weather=makeClimate(h,40)
  const state=weather.state()
  state.time=3735
  state.showers=[{kind:'snow',start:3700,duration:140,intensity:.00006},
    {kind:'snow',start:4100,duration:180,intensity:.00004}]
  weather.restore(state)
  const a=weather.state()
  assert.deepEqual(a.showers[0],state.showers[0])
  assert.ok(a.showers[1].blizzard)
  assert.ok(a.showers[1].intensity>state.showers[1].intensity)
  weather.restore(a)
  assert.deepEqual(weather.state(),a)
})

function pond(depth=.32){
  const n=25,field=()=>new Float32Array(n*n)
  const h={bed:field(),water:field().fill(depth),flowX:field(),flowZ:field(),
    climate:{temperature:-6,frost:1,pack:0}}
  const ice=makeIce(h,n,S)
  return {h,ice,n,center:(n*n-1)/2,freeze(seconds){for(let i=0;i<seconds;i++)ice.advance(1)}}
}

test('snow insulates established ice, track loading spreads cracks, fast water carries fragments and the lane refreezes',()=>{
  const {h,ice,center,n,freeze}=pond(),other=pond()
  other.h.climate.pack=.02
  freeze(810);other.freeze(810)
  assert.ok(h.iceThickness[center]>other.h.iceThickness[center])
  const before=h.water.slice()
  const track=center+2*n
  h.iceSheet.press(0,0,0,.635,.903,0,.03,0,.05)
  assert.ok(h.iceSheet.support(0,1)>.98,'the light machine is carried by a thick sheet')
  h.iceSheet.press(0,0,0,1,1.245,0,.05,0,.05)
  for(let i=0;i<40;i++)h.iceSheet.press(0,0,0,1,1.245,0,0,0,.05)
  assert.equal(h.ice[track],0)
  assert.ok(h.iceDamage[center+n]>.1&&h.ice[center+n]>0)
  assert.equal(h.iceDamage[0],0)
  assert.ok(h.floes.length>0&&h.floes.length<=floeLimit)
  assert.ok(h.flowZ.some(v=>v!==0))
  other.h.flowZ.set(h.flowZ)
  const saved=decodeSave(encodeSave(ice.state()))
  other.h.climate.pack=0
  other.ice.restore(saved)
  assert.deepEqual(other.ice.state(),saved)
  h.flowX.fill(.07);other.h.flowX.fill(.07)
  for(let i=0;i<12;i++){
    ice.advance(1/30)
    other.ice.advance(1/30)
  }
  assert.deepEqual(ice.state(),other.ice.state())
  assert.ok(h.floes.some(p=>p.vx>0))
  assert.ok(h.floes.every(p=>Number.isFinite(p.y)))
  h.flowX.fill(0)
  freeze(10)
  assert.ok(h.ice[track]<.05)
  freeze(450)
  assert.ok(h.ice[track]>.9&&h.iceThickness[track]>.05)
  assert.equal(h.floes.length,0)
  assert.deepEqual(h.water,before)
})

test('weight weakens marginal sheets before breakthrough, and old ice saves migrate without a water change',()=>{
  const {h,ice,n,center}=pond()
  const i=center+n*2
  ice.restore({pending:.3,cover:Array(n*n).fill(1)})
  assert.ok(h.iceThickness[i]>.05&&h.iceThickness[i]<.08)
  h.iceThickness.fill(.142)
  h.iceSheet.press(0,0,0,.635,1,0,0,0,.05)
  assert.ok(h.ice[i]>.99&&h.iceDamage[i]>.001)
  for(let j=0;j<90;j++)h.iceSheet.press(0,0,0,.635,1,0,0,0,.05)
  assert.equal(h.ice[i],0)
  assert.ok(h.iceArea<h.water.length*S*S)
  assert.ok(h.water.every(d=>Math.abs(.32-d)<1e-6))
})

test('the preview prepares ice along the creek without creating water and a real drive breaks both lanes',()=>{
  const h=new Hydro('expert',{layers:true})
  const water=h.water.slice()
  h.watershed.winterStart()
  assert.equal(h.climate.front.start-h.climate.time,20)
  assert.ok(h.climate.front.blizzard)
  assert.deepEqual(h.water,water)
  assert.ok(h.iceArea>5&&h.iceArea<water.filter(d=>d>.003).length*S*S*.65)
  const keys=new Set(['KeyW'])
  h.bed.fill(0);h.water.fill(.21);h.wet.fill(1);h.ice.fill(1);h.iceThickness.fill(.08)
  const i=(N*N-1)/2
  for(const compact of [false,true]){
    const op=operator(new Scene(),h,{compact,disturb(){},imprint(){}},()=>{},keys)
    h.ice.fill(1);h.iceThickness.fill(.08);h.iceDamage.fill(0)
    op.restore({...op.state(),x:0,z:0,yaw:0})
    for(let k=0;k<110;k++)op.update(1/30)
    assert.ok(op.root.position.x>1)
    assert.equal(h.ice[i+2*N],0)
    assert.equal(h.ice[i-2*N],0)
    assert.ok(h.ice[i-10*N]>.95)
    assert.ok(op.root.position.y<.1)
    assert.ok(h.floes.length&&h.floes.length<=floeLimit)
  }
})

test('High Valley winter practice starts within driving reach of breakable ice and saves the breach',()=>{
  const h=new Hydro('expert',{layers:true})
  const keys=new Set(['KeyW'])
  const op=operator(new Scene(),h,{compact:true,imprint(){},disturb(){}},()=>{},keys)
  winterPreview(h)
  assert.ok(h.iceThickness[(N*N-1)/2-9]>.01)
  let breaks=0
  h.onIceBreak=()=>breaks++
  for(let k=0;k<110;k++){
    op.update(1/30)
    h.step(1/30)
  }
  assert.ok(breaks>0&&h.floes.length>0)
  assert.ok(h.iceThickness.every(Number.isFinite)&&h.water.every(Number.isFinite))
  const state=decodeSave(encodeSave(h.weatherState()))
  h.restoreWeather(state)
  assert.deepEqual(h.weatherState(),state)
})
