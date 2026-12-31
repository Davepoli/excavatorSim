import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeClimate} from '../weather.js'
import {yearSeconds,seasonAt,yearPhase} from '../calendar.js'
import {Hydro,N,S,channel} from '../hydro.js'
import {Timber} from '../timber.js'
import {encodeSave,decodeSave} from '../saveCodec.js'
import {forecast} from '../forecast.js'

function valley(seed=47){
  const sim={inflow:1,woodFaces:new Map()}
  const weather=makeClimate(sim,seed)
  return {sim,weather,c:sim.climate}
}

test('the 80-minute year has a 24-minute summer and a speed-aware forecast',()=>{
  const {weather,c,sim}=valley()
  sim.tributaries=[]
  assert.equal(yearSeconds,4800)
  for(const [index,name,seconds] of [[0,'Spring',1080],[1,'Summer',1440],[2,'Autumn',1080],[3,'Winter',1200]]){
    assert.equal(c.season,name)
    assert.equal(c.untilSeason,seconds)
    assert.equal(yearPhase(c.time),index)
    assert.ok(forecast(sim,.5).includes(name+' lasts '+seconds/30+'m 00s'))
    for(let i=0;i<seconds/2;i++)weather.advance(1)
    assert.equal(yearPhase(c.time),index+.5)
    assert.equal(c.untilSeason,seconds/2)
    for(let i=0;i<seconds/2;i++)weather.advance(1)
  }
  assert.equal(c.time,yearSeconds)
  assert.equal(c.season,'Spring')
  assert.equal(c.untilSeason,1080)
})

test('old saves keep the current season and forecast, switching just once at the next spring',()=>{
  const a=valley(),b=valley(482)
  const old=a.weather.state()
  delete old.longSummerFrom
  old.time=yearSeconds+2445
  old.showers=[{kind:'rain',start:old.time-10,duration:130,intensity:.000035},
    {kind:'rain',start:old.time+400,duration:110,intensity:.00003}]
  a.weather.restore(old)
  assert.equal(a.c.season,'Autumn')
  assert.equal(a.c.untilSeason,1155)
  assert.equal(a.c.longSummerFrom,2*yearSeconds)
  assert.deepEqual(a.c.forecast(),old.showers)
  assert.ok(a.c.active)
  while(a.c.time<2*yearSeconds-30)a.weather.advance(1)
  const queued=a.c.forecast()
  assert.ok(queued.every(f=>f.start>=2*yearSeconds))
  b.weather.restore(decodeSave(encodeSave(a.weather.state())))
  for(let i=0;i<1110;i++){
    assert.equal(a.weather.advance(1),b.weather.advance(1))
    if(i===29){
      assert.deepEqual(b.c.forecast(),queued)
      assert.equal(b.c.season,'Spring')
      assert.equal(b.c.untilSeason,1080)
    }
  }
  assert.equal(a.c.season,'Summer')
  assert.equal(b.c.untilSeason,1440)
  const hot=b.weather.state()
  b.weather.restore(decodeSave(encodeSave(hot)))
  assert.deepEqual(b.weather.state(),a.weather.state())
  assert.equal(b.c.season,'Summer')
})

test('forecasts recur over many years with bounded state, seasons, droughts and rare floods',()=>{
  // This sequence includes both a summer downpour and an autumn flood.
  const {weather,c,sim}=valley(2)
  const counts={},seasons=new Set()
  let low=1,high=1,summerHigh=0
  assert.notDeepEqual(c.forecast(),valley(48).c.forecast())
  for(let i=0;i<yearSeconds*20;i++){
    const current=c.front
    weather.advance(1)
    if(current!==c.front){
      counts[current.kind]=(counts[current.kind]||0)+1
      const [a,b]=c.forecast()
      assert.equal(c.forecast().length,2)
      assert.ok(b.start>a.start+a.duration)
      for(const f of [a,b])assert.equal(seasonAt(f.start),seasonAt(f.start+f.duration))
    }
    seasons.add(c.season)
    assert.ok(c.pack>=0&&sim.rain>=0&&sim.rain<=1)
    low=Math.min(low,sim.inflow);high=Math.max(high,sim.inflow)
    if(c.season==='Summer'&&c.active&&c.front.kind==='flood')summerHigh=Math.max(summerHigh,sim.inflow)
  }
  assert.ok(c.event>100)
  assert.deepEqual([...seasons],['Spring','Summer','Autumn','Winter'])
  assert.ok(counts.snow>0&&counts.storm>0&&counts.flood>0&&counts.rain>counts.storm)
  assert.ok(high>2&&low<.8)
  assert.ok(summerHigh>1.05&&summerHigh<1.4)
})

test('old saves keep a pending or active shower and get new ones after their last shower',()=>{
  const showers=[{start:310,duration:50,intensity:.00014},{start:1030,duration:60,intensity:.00015}]
  for(const time of [155,335,1060,6173]){
    const {weather,c,sim}=valley()
    const event=Number(time>=360)+Number(time>=1090)
    const old={time,event,showers}
    weather.restore(old)
    assert.equal(c.time,time)
    assert.equal(sim.inflow,1)
    if(event<2)assert.deepEqual(c.front,showers[event])
    else assert.ok(c.front.start-time>=60&&c.front.start-time<=120)
    if(time===335||time===1060)assert.equal(sim.rain,1)
    for(let i=0;i<2500;i++)weather.advance(1)
    assert.ok(c.event>2)
    assert.equal(showers.length,2)
  }
  const {weather,c}=valley()
  weather.restore(undefined,7200)
  assert.equal(c.time,7200)
  assert.equal(c.season,'Autumn')
  assert.equal(c.pack,0)
})

test('mid-storm loads preserve future strikes, water level changes and spent gusts',()=>{
  const a=valley(),b=valley(20)
  const state=a.weather.state()
  state.showers[0]={start:1,duration:145,intensity:.0004,kind:'flood',force:1,strike:13,gustAt:60}
  a.weather.restore(state)
  for(let i=0;i<85;i++)a.weather.advance(1)
  assert.ok(a.sim.inflow>2&&a.c.thunder>=2&&a.c.gust>1)
  a.c.gust=0
  b.weather.restore(decodeSave(encodeSave(a.weather.state())))
  for(let i=0;i<7000;i++){
    assert.equal(a.weather.advance(1),b.weather.advance(1))
    assert.equal(a.sim.inflow,b.sim.inflow)
    if(i<55)assert.equal(b.c.gust,0)
  }
  assert.deepEqual(a.weather.state(),b.weather.state())
})

test('finite snow storage loses a little to sublimation and thaws into water with a delayed crest',()=>{
  const {weather,c,sim}=valley()
  const state=weather.state()
  state.time=4550
  state.showers=[{kind:'snow',start:4552,duration:180,intensity:.00009},
    {kind:'rain',start:5700,duration:170,intensity:.00003}]
  weather.restore(state)
  let snow=0,melt=0,vapor=0,peak=0
  for(let i=0;i<1000;i++){
    const depth=weather.advance(1)
    if(c.time<4800)assert.equal(depth,0)
    snow+=c.precipitation
    vapor+=c.sublimation
    melt+=depth
    peak=Math.max(peak,sim.inflow)
  }
  assert.ok(peak>1.2&&snow>.009&&vapor>0&&melt>0)
  assert.equal(c.pack,0)
  assert.ok(Math.abs(snow-vapor-melt)<1e-10)
})

test('autumn seals build on submerged branches and are washed away or released',()=>{
  const {weather,c,sim}=valley()
  Object.assign(sim,{water:[.2,.2],bed:[0,0],flowX:[.05]})
  sim.woodFaces.set(0,{i:0,stride:1,strips:[{bottom:.1,top:.21}]})
  c.leafFall=1
  for(let i=0;i<180;i++)weather.leaves(1)
  const cover=c.seals.get(0)
  assert.ok(cover>.3)
  const restored=valley()
  restored.weather.restore(weather.state())
  assert.equal(restored.c.seals.get(0),cover)
  sim.flowX[0]=.6
  for(let i=0;i<45;i++)weather.leaves(1)
  assert.ok(c.seals.get(0)<cover/3)
  sim.woodFaces.clear();weather.leaves(1)
  assert.equal(c.seals.size,0)
})

test('storm gusts can topple a damaged tree once and preserve timber on reload',()=>{
  const {sim,c}=valley()
  Object.assign(sim,{ground:()=>0,depth:()=>0,moisture:()=>1})
  const timber=new Timber(sim)
  const tree=timber.add({kind:'tree',id:'a',a:[0,0,0],b:[0,14,0],radius:.2})
  tree.loss=.78
  c.gust=1;c.windAngle=Math.PI/2
  timber.stormGust(c)
  assert.equal(tree.cause,'Storm damage')
  assert.equal(c.gust,0)
  assert.ok(tree.fall.z>.99)
  const saved=timber.state()
  const fresh=new Timber(sim)
  fresh.add({kind:'tree',id:'a',a:[0,0,0],b:[0,14,0],radius:.2})
  fresh.restore(saved)
  assert.equal(fresh.byId.get('a').cause,'Storm damage')
})

test('forecast uses active play time and resumes without changing the saved timeline',()=>{
  const h=new Hydro('expert')
  h.restoreWeather({time:6200,event:2,showers:[]})
  const first=h.climate.front
  const report=forecast(h,.5)
  assert.match(report,/Light rain/)
  assert.match(report,/40m 00s/)
  assert.match(forecast(h,10),/2m 00s/)
  assert.equal(first,h.climate.front)
})

test('spring blossoms follow the calendar, snowpack and saved time without consuming weather events',()=>{
  const {weather,c}=valley()
  const state=weather.state()
  function bloom(time,pack=0){
    weather.restore({...state,time,climate:{...state.climate,pack}})
    assert.deepEqual(c.forecast(),state.showers)
    return c.bloom
  }
  assert.ok(bloom(0)>0&&bloom(378)>bloom(0))
  assert.ok(bloom(918)<bloom(486))
  for(const start of [1080,2520,3600,4800])assert.equal(bloom(start),0)
  assert.equal(bloom(yearSeconds+346,.02),0)
  assert.equal(bloom(yearSeconds+346),1)
})

test('summer bursts leave a hot dry interval, autumn clears, winter brings snow',()=>{
  let storms=0,heavy=0,showers=0
  for(let seed=1;seed<=60;seed++){
    const {weather,c}=valley(seed*2654435761)
    let dry=0,hot=0,sun=0,snow=0,autumnRain=0,streak=0,longest=0,drought=0
    for(let i=0;i<yearSeconds;i++){
      weather.advance(1)
      if(c.season==='Summer'){
        if(c.drought>.2&&!c.active)dry++
        if(c.condition==='Drought')drought++
        streak=c.active?0:streak+1
        longest=Math.max(streak,longest)
        if(c.temperature>=30)hot++
        if(c.active&&c.time-c.front.start<1){
          const {kind,duration,intensity}=c.front
          const mm=intensity*duration*2000/Math.PI
          assert.ok(mm>0&&mm<={rain:1.6,storm:5,flood:9}[kind]+1e-8)
          if(c.front.kind==='storm')storms++
          else if(c.front.kind==='flood')heavy++
          else showers++
        }
      }
      if(c.season==='Autumn'){
        if(c.active)autumnRain++
        else if(c.cloud<.1)sun++
      }
      if(c.season==='Winter'&&c.active){
        assert.ok(c.snow>0&&c.temperature<0)
        snow++
      }
    }
    assert.ok(dry>400&&hot>160)
    assert.ok(longest>=945&&drought>650)
    assert.ok(autumnRain>200&&sun>500)
    assert.ok(snow>200&&c.pack>0)
  }
  assert.ok(heavy>0&&heavy<storms&&storms<showers)
})

test('old winter saves with no pending events get snow while an active storm survives loading',()=>{
  const {weather,c}=valley()
  weather.restore({time:3900,event:2,showers:[]})
  assert.equal(c.front.kind,'snow')
  const active={kind:'rain',start:3880,duration:145,intensity:.00006}
  weather.restore({time:3900,event:0,showers:[active]})
  assert.deepEqual(c.front,active)
  assert.ok(c.active)
  assert.equal(c.forecast()[1].kind,'snow')
})

test('a saved summer storm and its queued downpour soften once without changing their timing',()=>{
  const {weather,c,sim}=valley(),old=weather.state()
  old.time=1450
  old.showers=[{kind:'storm',start:1400,duration:100,intensity:.0225*Math.PI/200},
    {kind:'flood',start:1800,duration:176,intensity:.046*Math.PI/352}]
  const original=structuredClone(old)
  weather.restore(old)
  assert.deepEqual(old,original)
  const updated=weather.state()
  assert.deepEqual(updated.climate,old.climate)
  assert.deepEqual(c.forecast().map(f=>[f.start,f.duration,Math.round(f.intensity*f.duration*2000/Math.PI)]),
    [[1400,100,5],[1800,176,9]])
  weather.restore(decodeSave(encodeSave(updated)))
  assert.deepEqual(weather.state(),updated)
  let rain=0,peak=0
  for(let i=0;i<530;i++){
    rain+=weather.advance(1)
    peak=Math.max(peak,sim.inflow)
  }
  // The first half already fell. Only the remaining half and next event enter the solver.
  assert.ok(Math.abs(rain-.0115)<.0001)
  assert.ok(peak>1.05&&peak<1.2)
})

test('a heavy summer storm feeds an open cut without covering both High Valley banks',()=>{
  const h=new Hydro('expert',{layers:true})
  const w=h.weatherState()
  w.time=1380
  w.showers=[{start:1381,duration:60,kind:'flood',intensity:.009*Math.PI/120},
    {start:2100,duration:45,kind:'rain',intensity:.00004}]
  h.restoreWeather(w)
  h.dig(-6,0,1.2,1.2)
  assert.equal(h.depth(-6,0),0)
  h.step(61)
  assert.ok(h.depth(-6,0)>.008)
  assert.ok(h.inflow>1&&h.inflow<1.35)
  const banks=[0,0],mid=(N-1)/2
  for(let i=0;i<h.water.length;i++){
    const dx=(i%N-mid)*S-channel((Math.floor(i/N)-mid)*S)
    if(Math.abs(dx)>=5&&h.water[i]>.003)banks[dx<0?0:1]+=S*S
  }
  assert.ok(banks.every(area=>area<1000),banks.join(', '))
  const {rain,infiltration}=h.weatherState().totals
  assert.ok(rain>0&&infiltration>rain)
  assert.ok(Math.abs(rain+infiltration-.009*N*N*S*S)<.05)
})

test('a rain film still lets water into the soil while open ponds and deep cuts collect rain',()=>{
  const h=new Hydro('expert',{layers:true})
  const w=h.weatherState()
  w.time=1429
  w.showers=[{start:1400,duration:60,kind:'rain',intensity:.000035},
    {start:2100,duration:60,kind:'rain',intensity:.000035}]
  h.restoreWeather(w)
  const cells=[N*20+15,N*20+16,N*20+17]
  const [film,pond,cut]=cells
  h.water[film]=h.water[cut]=.003
  h.water[pond]=.03
  h.bed[cut]-=.2
  h.soilWater[film]=0
  const before=cells.map(i=>h.water[i])
  h.watershed.advance(1)
  const [a,b,c]=cells.map((i,k)=>h.water[i]-before[k])
  assert.ok(a>=0&&a<.00001&&h.soilWater[film]>0)
  assert.ok(Math.abs(b-.000035)<1e-8&&Math.abs(c-.000035)<1e-8)
})

test('approach, clearing and dry heat cues follow actual weather across saves',()=>{
  const {weather,c,sim}=valley()
  const w=weather.state()
  delete w.rainEnd
  w.showers=[{start:70,duration:90,intensity:.00011,kind:'storm',strike:12,gustAt:40,force:.8},
    {start:2300,duration:50,intensity:.00002,kind:'rain'}]
  weather.restore(w)
  assert.equal(c.film,0)
  const advance=n=>{for(let i=0;i<n;i++)weather.advance(1)}
  advance(60)
  assert.ok(c.approach>.8&&sim.rain===0)
  advance(55)
  assert.ok(c.film===1&&sim.rain>.9&&c.shimmer===0)
  advance(49)
  assert.ok(c.afterRain>.9&&sim.rain===0)
  const saved=decodeSave(encodeSave(weather.state())),wet=c.afterRain
  advance(86)
  assert.equal(c.afterRain,0)
  weather.restore(saved)
  assert.equal(c.afterRain,wet)
  advance(86)
  assert.equal(c.film,0)
  const hot=weather.state()
  hot.time=1700;hot.dayOffset=-500;hot.climate.dryFor=800
  weather.restore(hot)
  assert.ok(c.shimmer>.3)
  hot.dayOffset=-1700
  weather.restore(hot)
  assert.equal(c.shimmer,0)
})
