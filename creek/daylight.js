import {yearPhase,yearSeconds} from './calendar.js'

// Seconds of active play at 1×. Keep more of the cycle for operating in
// full light. The dial moves at one minute per second outside 08–16 and
// one minute per three seconds inside it. All physics still uses elapsed dt.
export const daySeconds=40*60
const noon=daySeconds/2, twilight=90
const wrap=t=>((t%daySeconds)+daySeconds)%daySeconds
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
export function dialSeconds(hour){
  const h=((hour%24)+24)%24
  return h*60+120*Math.min(8,Math.max(0,h-8))
}
export function legacyOffset(tick,time){
  // Pre-v17 clocks started at 09:00 and advanced 1 minute per 30 s.
  // Read the old dial once, including its fractional minute.
  return wrap(dialSeconds(9+(tick%43200)/1800)-time)
}

export function solarAt(time,offset,longSummerFrom=0){
  const at=wrap(time+offset),midnight=time-at
  const hour=at<480?at/60:at<1920?8+(at-480)/180:(at-960)/60
  const phase=t=>yearPhase(t<0?t+yearSeconds:t,longSummerFrom)
  const summer=t=>Math.cos((phase(t)-1.5)*Math.PI/2)
  // Sample the season at each nominal crossing. Seasons can change within
  // a day, but neither end of an ongoing three-minute transition will move.
  const rise=360-90*summer(midnight+360)
  const set=2040+90*summer(midnight+2040)
  const am=at<noon
  const delta=am?at-rise:set-at
  const edge=am?rise:daySeconds-set
  const angle=Math.PI/2*delta/(delta>=0?noon-edge:edge)
  const day=smooth((delta+twilight)/(2*twilight))
  const peak=1-smooth(Math.abs(delta)/165)
  const dawn=am?peak:0,dusk=am?0:peak
  // The vapour builds before sunrise and burns off over the next few minutes.
  const morning=am?smooth((delta+95)/125)*(1-smooth((delta-65)/395)):0
  let name,next,until
  if(at<rise-twilight){
    name='Night';next='Dawn';until=rise-twilight-at
  }else if(at<rise+twilight){
    name='Dawn';next='Daylight';until=rise+twilight-at
  }else if(at<set-twilight){
    name='Daylight';next='Dusk';until=set-twilight-at
  }else if(at<set+twilight){
    name='Dusk';next='Night';until=set+twilight-at
  }else{
    const tomorrow=360-90*summer(midnight+daySeconds+360)
    name='Night';next='Dawn';until=daySeconds-at+tomorrow-twilight
  }
  return {hour,day,dawn,dusk,morning,name,next,until,
    elevation:Math.sin(angle),east:(am?1:-1)*Math.cos(angle),
    altitude:(42+21*summer(time))*Math.PI/180}
}
