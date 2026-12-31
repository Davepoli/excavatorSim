// The valley calendar is accelerated separately from the dashboard clock.
// It advances only on the water solver's clock, including in fast forward.
import {seasonAt,yearPhase,yearSeconds,quarterYear} from './calendar.js'
import {solarAt,dialSeconds,legacyOffset} from './daylight.js'
const clamp=x=>Math.min(1,Math.max(0,x))
function smooth(x){
  x=clamp(x)
  return x*x*(3-2*x)
}
// Liquid depth (mm) over the whole valley per short summer event.
const summerDepth={rain:[.9,1.6],storm:[3,5],flood:[6,9]}
const peakRate=(mm,duration)=>mm*.001*Math.PI/(2*duration)
export const frontName=f=>f.blizzard?'Blizzard':frontNames[f.kind||'rain']
export const frontNames={rain:'Light rain',storm:'Thunderstorm',flood:'Heavy storm',snow:'Snowfall'}

// Keep only two fronts and the random stream position. Looking at the
// forecast or opening a menu can never change the future weather.
export function makeClimate(h,seed=(Math.random()*4294967296)>>>0){
  const c=h.climate={time:0,event:0,pack:0,surge:0,dryFor:0,flash:0,thunder:0,
    gust:0,windAngle:0,seals:new Map(),leafClock:0}
  let dayOffset=dialSeconds(9),rainEnd=null
  c.longSummerFrom=0
  c.summerExposure=0
  const seasonFor=t=>seasonAt(t,c.longSummerFrom)
  const base=h.inflow
  const peakLoss=h.terraced?.40:h.logged?.35:.30
  const discharge=()=>base*(1+c.surge-c.flowReduction)
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  // Random starts within seasonal windows (seconds at 1x). Keep the queue
  // short: only the next two fronts are rolled, including across a year end.
  // The summer gap leaves a real interval for hot banks to dry between bursts.
  // [earliest, latest, minimum duration, maximum duration, any storm odds, flood odds, chance of skipping]
  const windows=[
    [[245,405,102,156,0,0],[579,712,90,156,0,0],[891,1015,94,153,.13,.012,.16]],
    // Two short bursts bookend a long dry middle. A passing shower near
    // either season boundary is possible, but usually skips this valley.
    [[12,36,29,44,.12,.01,.79],[105,170,48,74,.65,.085],
      [950,1025,42,69,.42,.045],[1110,1151,30,45,.16,.01,.79]],
    [[53,171,126,185,.055,.01],[392,460,85,134,.06,.008,.23],[885,995,122,184,.08,.01]],
    [[59,178,129,196,0,0],[438,590,158,221,0,0],[865,981,128,203,0,0]]
  ]
  // Upgrade the middle snowfall in place. Keep its slot, wind direction
  // and random draw so a forecast is stable across saves.
  function midwinter(front){
    if(front.kind!=='snow'||front.blizzard)return front
    const season=seasonFor(front.start)
    if(season.index!==3)return front
    const age=front.start%yearSeconds-season.start
    if(age>=438&&age<=590){
      front.blizzard=true
      front.intensity=peakRate(10+4*(front.force??.8),front.duration)
    }
    return front
  }
  function schedule(after,first=false,returning=false){
    let start,duration,storm=0,flood=0
    if(returning){
      start=after+60+60*random()
      duration=90+random()*54
    }else{
      let origin=after-after%yearSeconds+seasonFor(after).start
      search: for(;;){
        const {index,duration:length}=seasonFor(origin)
        for(const [lo,hi,short,long,thunder,heavy,skip] of windows[index]){
          // Fit spring and autumn fronts into their shorter seasons with
          // the same event totals. Summer keeps its original storm lengths
          // and gets the extra four minutes between its two main bursts.
          const scale=Math.min(1,length/quarterYear)
          const shift=index===1&&lo>quarterYear/2?length-quarterYear:0
          const earliest=origin+shift+lo*scale
          if(earliest<=after+12||(skip&&random()<skip))continue
          start=earliest+(hi-lo)*scale*random()
          duration=(short+(long-short)*random())*scale
          storm=thunder;flood=heavy
          break search
        }
        origin+=length
      }
    }
    const season=seasonFor(start).index,odds=random()
    const kind=season===3?'snow':first?'rain':odds<flood?'flood':odds<storm?'storm':'rain'
    // Storms concentrate a large share of summer rain into short events.
    // These are scaled game depths, in mm of liquid water equivalent.
    const range=season===1?summerDepth[kind]:null
    const mm=range?range[0]+random()*(range[1]-range[0]):
      kind==='flood'?24+random()*14:kind==='storm'?8+random()*7:
      kind==='snow'?3.2+random()*3.4:season===2?2+random()*1.6:2.7+random()*1.5
    const intensity=peakRate(mm,duration)
    return midwinter({start,duration,intensity,kind,windAngle:random()*Math.PI*2,
      strike:10+random()*13,gustAt:duration*(.35+.3*random()),force:.66+random()*.34})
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

  function describe(dt=0){
    const t=c.time,front=showers[0],slot=seasonFor(t),season=slot.index
    const phase=yearPhase(t,c.longSummerFrom)
    const age=t-front.start,kind=front.kind||'rain'
    const wet=age>=0&&age<front.duration
    const wave=wet?Math.sin(Math.PI*age/front.duration):0
    c.season=slot.name
    c.nextSeason=slot.next
    c.seasonDuration=slot.duration
    c.untilSeason=slot.start+slot.duration-t%yearSeconds
    c.front=front
    c.active=wet
    c.storm=kind==='storm'||kind==='flood'?wave:0
    c.snow=kind==='snow'?wave:0
    c.blizzard=front.blizzard?c.snow:0
    h.rain=c.snow?0:wave
    c.windAngle=front.windAngle??0
    c.wind=.16+.08*Math.sin(t*.12)+wave*.18+c.storm*(.58+.18*Math.sin(t*1.72))
    c.cloud=smooth((age+48)/65)*smooth((front.duration-age)/33)*(.58+.34*c.storm)
    c.wind+=c.blizzard*(.91+.15*Math.sin(.69*t)+.095*Math.cos(2.25*t))
    c.cloud+=.40*c.blizzard
    c.autumn=smooth((phase-1.88)/.43)*(1-smooth((phase-2.85)/.32))
    c.leafFall=season===2?smooth((phase-2)/.4)*smooth((3-phase)/.23):0
    const firstSpring=t<yearSeconds&&season===0
    c.winter=firstSpring?0:season===3?smooth((phase-3)*6):1-smooth(phase*6)
    const part=phase-season
    const summer=season===1?smooth(part*6)*smooth((1-part)*6):0
    c.drought=smooth((c.dryFor-440+summer*270)/(220-summer*80))*(1-c.winter)
    // An inland valley, with temperature in °C. Clouds cool hot afternoons.
    const cycle=Math.sin(part*Math.PI)
    const normal=season===0?2+19*smooth(part):season===1?21+7*cycle:
      season===2?21-22*smooth(part):-1-5*cycle+3*smooth((part-.85)/.15)
    c.temperature=normal+5*summer*c.drought+1.6*Math.sin(t*.028)-c.cloud*(season===3?1:6)
    if(kind==='snow'&&wet)c.temperature=Math.min(-.5,c.temperature)
    c.frost=smooth(-c.temperature/5)
    c.heat=smooth((c.temperature-21)/12)
    if(season===3)c.drought=0
    // Use the ordinary dry-spell response outside summer. A pre-upgrade
    // save opened at peak drought eases into its new limit over 90 s.
    c.summerExposure=Math.min(summer,c.summerExposure+dt/90)
    c.flowReduction=c.drought*(.29+(peakLoss-.29)*c.summerExposure)
    c.thaw=season===0&&c.pack>0
    c.snowDepth=c.pack*10
    c.snowCover=clamp(c.pack/.014)
    // Buds open through the thaw, peak mid-spring and fade before summer.
    // This is derived from the calendar so loading never rerolls the forecast.
    const buds=firstSpring?.46+.54*smooth(phase/.27):smooth(phase/.28)
    c.bloom=season===0?buds*(1-smooth((phase-.55)/.4))*(1-c.snowCover):0
    c.precipitation=wave*front.intensity
    c.solar=solarAt(t,dayOffset,c.longSummerFrom)
    c.morning=c.solar.morning*(1-wave)*(1-.83*c.drought)
    // Render and audio cues only. A shower leaves a short surface sheen
    // and drips without creating a second source of rain or groundwater.
    c.approach=kind==='storm'||kind==='flood'?smooth((age+65)/65)*(1-smooth(age/45)):0
    const since=rainEnd===null?Infinity:t-rainEnd
    const clearing=wet&&kind!=='snow'?smooth(1-(front.duration-age)/18):0
    c.afterRain=Math.max(clearing,since>=0?1-smooth(since/85):0)
    c.film=Math.max(c.afterRain,wet&&!c.snow?smooth(age/20):0)
    c.shimmer=season===1&&!wet?c.heat*c.drought*c.solar.day*(1-c.cloud):0
    c.condition=wet?frontName(front):c.thaw?'Snowmelt':c.surge>.56?'High water':
      c.frost>.08?'Frost':c.season==='Summer'&&c.drought>=.8?'Drought':c.drought>.2?'Dry spell':c.heat>.5?'Hot':c.cloud>.17?'Cloudy':'Clear'
  }
  describe()
  function advance(dt){
    c.time+=dt
    while(c.time>=showers[0].start+showers[0].duration){
      const ended=showers.shift()
      if(ended.kind!=='snow')rainEnd=ended.start+ended.duration
      c.event++
      refill()
    }
    const front=showers[0],age=c.time-front.start
    // Beyond 440 + 220 seconds the drought response is fully saturated.
    // Extra hot days should not hide the next storm's entire runoff pulse.
    if(age>=0&&c.time>=c.longSummerFrom&&c.season==='Summer')c.dryFor=Math.min(c.dryFor,660)
    c.dryFor=age>=0?Math.max(0,c.dryFor-dt*12):c.dryFor+dt
    describe(dt)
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
    c.snowDepth=c.pack*10
    c.snowCover=clamp(c.pack/.014)
    // Distinct upstream catchment. Local rain is added to cells separately.
    // The creek rises over tens of seconds, then recedes more slowly.
    // A short summer storm only wets part of the upstream catchment.
    // Scale its response with peak rain rate so longer, weaker bursts
    // (including old forecasts) cannot sustain the same flood pulse.
    const rise=seasonFor(front.start).index===1?Math.min(.4,1800*front.intensity):
      front.kind==='flood'?2.15:.72
    const pulse=rise*c.storm+c.melt*8700
    c.surge+=(pulse-c.surge)*(1-Math.exp(-dt/(pulse>c.surge?32:104)))
    if(h.inflow>0)h.inflow=discharge()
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
    return {time,event,dayOffset,rainEnd,longSummerFrom:c.longSummerFrom,showers:structuredClone(showers),
      climate:{seed,pack,surge,dryFor,flash,thunder,gust,leafClock,summerExposure:c.summerExposure,seals:[...seals]}}
  }
  function restore(saved={},tick=0){
    c.time=saved.time??tick
    rainEnd=Number.isFinite(saved.rainEnd)?saved.rainEnd:null
    dayOffset=Number.isFinite(saved.dayOffset)?saved.dayOffset:legacyOffset(tick,c.time)
    // Keep an old valley on its original calendar until the next thaw.
    // Store the exact boundary so saving again cannot defer the change.
    c.longSummerFrom=saved.longSummerFrom??Math.ceil(c.time/yearSeconds)*yearSeconds
    c.event=saved.event??0
    c.summerExposure=0
    if(saved.climate){
      const {seals,seed:resume,summerExposure,...values}=saved.climate
      Object.assign(c,values)
      if(Number.isFinite(summerExposure))c.summerExposure=clamp(summerExposure)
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
    // Older saves can have two much wetter summer events queued. Limit
    // only future input, preserving existing water, timing and random state.
    // Applying the same ceiling on subsequent loads is idempotent.
    for(const front of showers){
      if(front.start>c.time)midwinter(front)
      const range=summerDepth[front.kind??'rain']
      if(range&&seasonFor(front.start).index===1)
        front.intensity=Math.min(front.intensity,peakRate(range[1],front.duration))
    }
    refill()
    describe()
    h.inflow=discharge()
  }
  function startMorning(){
    dayOffset=dialSeconds(9)-c.time
    describe()
  }
  return {advance,leaves,state,restore,startMorning}
}
