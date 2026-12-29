// The valley calendar is accelerated separately from the dashboard clock.
// It advances only on the water solver's clock, including in fast forward.
export const seasonSeconds=1200
const seasons=['Spring','Summer','Autumn','Winter']
const clamp=x=>Math.min(1,Math.max(0,x))
function smooth(x){
  x=clamp(x)
  return x*x*(3-2*x)
}
const seasonAt=t=>Math.floor(t/seasonSeconds)%4
export const frontNames={rain:'Light rain',storm:'Thunderstorm',flood:'Heavy storm',snow:'Snowfall'}

// Keep only two fronts and the random stream position. Looking at the
// forecast or opening a menu can never change the future weather.
export function makeClimate(h,seed=(Math.random()*4294967296)>>>0){
  const c=h.climate={time:0,event:0,pack:0,surge:0,dryFor:0,flash:0,thunder:0,
    gust:0,windAngle:0,seals:new Map(),leafClock:0}
  const base=h.inflow
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  function schedule(after,first=false,returning=false){
    const summer=seasonAt(after)===1
    const dry=!first&&random()<(summer?.44:.095)
    const gap=returning?60+60*random():first?295+145*random():
      dry?570+random()*350:125+random()*(summer?295:210)
    const start=after+gap,season=seasonAt(start),odds=random()
    const kind=first?'rain':season===3?'snow':odds<.035?'flood':
      odds<(season===1?.36:.20)?'storm':'rain'
    const duration=(kind==='storm'?72:kind==='flood'?135:128)+random()*87
    // Integrate a half-sine pulse. Longer light rain should not have a
    // storm's total depth. Millimetres here are liquid equivalent.
    const mm=kind==='flood'?36+random()*18:kind==='storm'?13+random()*12:
      kind==='snow'?9+random()*9:2.7+random()*1.5
    const intensity=mm*.001*Math.PI/(2*duration)
    return {start,duration,intensity,kind,windAngle:random()*Math.PI*2,
      strike:14+random()*17,gustAt:duration*(.35+.3*random()),force:.66+random()*.34}
  }
  let showers=[]
  function refill(){
    while(showers.length<2){
      const tail=showers.at(-1)
      showers.push(tail?schedule(tail.start+tail.duration):schedule(c.time,true))
    }
  }
  refill()
  c.forecast=()=>structuredClone(showers)

  function describe(){
    const t=c.time,front=showers[0],phase=t/seasonSeconds%4,season=Math.floor(phase)
    const age=t-front.start,kind=front.kind||'rain'
    const wet=age>=0&&age<front.duration
    const wave=wet?Math.sin(Math.PI*age/front.duration):0
    c.season=seasons[season]
    c.nextSeason=seasons[(season+1)%4]
    c.untilSeason=(1-(phase-season))*seasonSeconds
    c.front=front
    c.active=wet
    c.storm=kind==='storm'||kind==='flood'?wave:0
    c.snow=kind==='snow'?wave:0
    h.rain=c.snow?0:wave
    c.windAngle=front.windAngle??0
    c.wind=.16+.08*Math.sin(t*.12)+wave*.18+c.storm*(.58+.18*Math.sin(t*1.72))
    c.cloud=smooth((age+48)/65)*smooth((front.duration-age)/33)*(.58+.34*c.storm)
    c.autumn=smooth((phase-1.88)/.43)*(1-smooth((phase-2.85)/.32))
    c.leafFall=season===2?smooth((phase-2)/.4)*smooth((3-phase)/.23):0
    c.winter=t<seasonSeconds?0:season===3?smooth((phase-3)*6):1-smooth(phase*6)
    c.drought=smooth((c.dryFor-440)/220)*(1-c.winter)
    c.thaw=season===0&&c.pack>0
    c.snowCover=clamp(c.pack/.014)
    // Buds open through the thaw, peak mid-spring and fade before summer.
    // This is derived from the calendar so loading never rerolls the forecast.
    const buds=t<seasonSeconds?.46+.54*smooth(phase/.27):smooth(phase/.28)
    c.bloom=season===0?buds*(1-smooth((phase-.55)/.4))*(1-c.snowCover):0
    c.precipitation=wave*front.intensity
    const hour=(9+t/1800)%24
    c.morning=smooth((hour-4.5)/1.8)*smooth((10.7-hour)/2.3)*(1-wave)*(1-c.drought)
    c.condition=wet?frontNames[kind]:c.thaw?'Snowmelt':c.surge>.56?'High water':
      c.drought>.2?'Dry spell':c.cloud>.17?'Cloudy':'Clear'
  }
  describe()
  function advance(dt){
    c.time+=dt
    while(c.time>=showers[0].start+showers[0].duration){
      showers.shift()
      c.event++
      refill()
    }
    const front=showers[0],age=c.time-front.start
    c.dryFor=age>=0?Math.max(0,c.dryFor-dt*12):c.dryFor+dt
    describe()
    // An event has exactly one peak gust. The next lightning time is
    // serialized so reloading cannot replay the peak or reroll a strike.
    c.flash=Math.max(0,c.flash-dt*3.2)
    if(c.storm>0){
      if(age>=front.strike&&age<front.duration-4){
        c.flash=1
        c.thunder++
        front.strike=age+12+random()*24
      }
      if(age>=front.gustAt&&!front.spent){
        front.spent=true
        c.gust=front.force+(front.kind==='flood'?.17:0)
      }
    }
    // Snow-water equivalent (metres). Release the finite pack gradually,
    // allowing rain on thawing snow to produce a higher spring crest.
    const amount=c.precipitation*dt
    if(c.snow)c.pack+=amount
    c.sublimation=Math.min(c.pack,dt*.00000042*(1-c.cloud)*(1+c.wind))
    c.pack-=c.sublimation
    const melt=c.thaw?Math.min(c.pack,dt*(.000038+.000030*h.rain)):0
    c.pack-=melt
    c.melt=melt/dt
    // Distinct upstream catchment. Local rain is added to cells separately.
    // The creek rises over tens of seconds, then recedes more slowly.
    const pulse=(front.kind==='flood'?2.15:front.kind==='storm'?.72:0)*h.rain+c.melt*8700
    c.surge+=(pulse-c.surge)*(1-Math.exp(-dt/(pulse>c.surge?32:104)))
    if(h.inflow>0)h.inflow=base*(1+c.surge-.29*c.drought)
    return (c.snow?0:amount)+melt
  }

  // Local mats of autumn litter collect on submerged timber. Clearing
  // a jam releases its mat, and fast spillways strip litter back off.
  function leaves(dt){
    c.leafClock+=dt
    if(c.leafClock<1)return
    const seconds=c.leafClock
    c.leafClock=0
    for(const key of c.seals.keys())if(!h.woodFaces.has(key))c.seals.delete(key)
    if(!c.leafFall&&!c.seals.size)return
    for(const [key,{i,stride,strips}] of h.woodFaces){
      const depth=Math.max(h.water[i],h.water[i+stride])
      const speed=Math.abs((stride===1?h.flowX:h.flowZ)[i])/Math.max(.03,depth)
      const surface=Math.max(h.bed[i]+h.water[i],h.bed[i+stride]+h.water[i+stride])
      const contact=depth>.025&&strips.some(p=>p.bottom<surface&&p.top>surface-depth)
      const rate=contact?c.leafFall*Math.min(1,speed*5)*.004:0
      const loss=.00085+Math.max(0,speed-.67)*.052+(contact?0:.05)
      const old=c.seals.get(key)||0
      const cover=clamp((old+seconds*rate)/(1+seconds*(loss+rate)))
      if(cover<.0005)c.seals.delete(key)
      else c.seals.set(key,cover)
    }
  }
  function state(){
    const {time,event,pack,surge,dryFor,flash,thunder,gust,leafClock,seals}=c
    return {time,event,showers:structuredClone(showers),
      climate:{seed,pack,surge,dryFor,flash,thunder,gust,leafClock,seals:[...seals]}}
  }
  function restore(saved={},tick=0){
    c.time=saved.time??tick
    c.event=saved.event??0
    if(saved.climate){
      const {seals,seed:resume,...values}=saved.climate
      Object.assign(c,values)
      c.seals=new Map(seals)
      seed=resume
      showers=structuredClone(saved.showers)
    }else{
      // v1–7. Retain any unspent showers, including a half-played one.
      // No historical runoff, wind damage or extra years of snow on load.
      seed=(Math.floor(c.time*1000)^Math.floor((saved.showers?.[0]?.start||0)*1e5)^0xced017)>>>0
      showers=structuredClone((saved.showers||[]).slice(c.event)
        .filter(f=>f.start+f.duration>c.time))
      if(!showers.length)showers.push(schedule(c.time,true,true))
    }
    refill()
    describe()
    h.inflow=base*(1+c.surge-.29*c.drought)
  }
  return {advance,leaves,state,restore}
}
