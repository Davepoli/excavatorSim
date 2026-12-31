import test from 'node:test'
import assert from 'node:assert/strict'
import {daySeconds,dialSeconds,legacyOffset,solarAt} from '../daylight.js'
import {makeClimate} from '../weather.js'
import {forecast} from '../forecast.js'
import {makeVisitors} from '../visitors.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

const offset=dialSeconds(9)
const sky=t=>solarAt(t,offset)
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y)

test('each 40-minute revolution keeps a continuous dial and two 3-minute transitions',()=>{
  assert.equal(daySeconds,2400)
  assert.equal(sky(0).hour,9)
  assert.equal(sky(2400).hour,9)
  assert.equal(sky(4800).hour,9)
  const phases=[]
  for(let t=0;t<4800;t++){
    const s=sky(t)
    near(dialSeconds(s.hour),(offset+t)%daySeconds)
    const next=sky(t+1)
    assert.ok(Math.abs(next.day-s.day)<.009)
    assert.ok(Math.abs(next.elevation-s.elevation)<.007)
    if(t&&s.name!==sky(t-1).name)phases.push(s)
    if(s.name===next.name)near(s.until-next.until,1)
  }
  assert.deepEqual(phases.map(s=>s.name),['Dusk','Night','Dawn','Daylight','Dusk','Night','Dawn','Daylight'])
  for(const s of phases.filter(s=>s.name==='Dawn'||s.name==='Dusk'))assert.ok(s.until>179&&s.until<=180)
  const [summer, winter]=phases.filter(s=>s.name==='Night')
  assert.ok(summer.until<7*60&&winter.until>11*60)
  assert.ok(phases[0].hour>phases[4].hour&&phases[2].hour<phases[6].hour)
})

test('old saves keep every minute on the dial, even with independent calendar and machine clocks',()=>{
  const time=72634.919
  for(let m=0;m<1440;m++){
    const tick=43200*3+m*30
    const saved=solarAt(time,legacyOffset(tick,time))
    near(saved.hour,((540+m)%1440)/60)
  }
  const h={inflow:1,tributaries:[]}
  const weather=makeClimate(h,23),state=weather.state()
  delete state.dayOffset
  state.time=1400
  state.showers=[2000,2700].map(start=>({start,kind:'rain',duration:60,intensity:.00001}))
  weather.restore(state,1800*10.25)
  near(h.climate.solar.hour,19.25)
  assert.equal(h.climate.solar.name,'Dusk')
  const resumed=decodeSave(encodeSave(weather.state()))
  for(let i=0;i<55;i++)weather.advance(1)
  const later=h.climate.solar
  weather.restore(resumed,99)
  near(h.climate.solar.hour,19.25)
  assert.deepEqual(h.climate.forecast(),state.showers)
  for(let i=0;i<55;i++)weather.advance(1)
  assert.deepEqual(h.climate.solar,later)
})

test('dawn mist, twilight activity and a speed-aware forecast share the same solar phase',()=>{
  const h={inflow:1,tributaries:[]}
  const weather=makeClimate(h,23),state=weather.state()
  state.time=2000
  state.showers=[2300,2750].map(start=>({start,kind:'rain',duration:60,intensity:.00001}))
  weather.restore(state)
  const {solar,morning}=h.climate
  assert.ok(morning>.5&&solar.dawn>.9&&solar.dusk===0)
  for(const rate of [.5,1,2,4,10]){
    const seconds=Math.ceil(solar.until/rate)
    const stamp=seconds<60?seconds+'s':Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s'
    assert.ok(forecast(h,rate).includes('Daylight in '+stamp))
  }
  const visit=t=>{
    const v=makeVisitors({climate:{solar:sky(t)}},{})
    v.advance(20)
    const {heron,deer}=v.state()
    return [heron.wait,deer.wait]
  }
  const day=visit(540),night=visit(1740)
  for(const t of [1460,2015]){
    const peak=visit(t)
    assert.ok(peak[0]<day[0]&&peak[1]<day[1])
    assert.ok(peak[0]<night[0]&&peak[1]<night[1])
  }
  assert.equal(sky(1460).morning,0)
  assert.equal(sky(540).morning,0)
})
