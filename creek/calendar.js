// Seasons vary in length but the biological year and the spring boundary
// stay fixed. Calendar changes begin at a spring boundary in older valleys.
export const yearSeconds=80*60
export const quarterYear=yearSeconds/4
const names=['Spring','Summer','Autumn','Winter']
function calendar(minutes){
  let start=0
  return minutes.map((m,index)=>{
    const season={index,name:names[index],next:names[(index+1)%4],start,duration:m*60}
    start+=season.duration
    return season
  })
}
const original=calendar([20,20,20,20])
const extended=calendar([18,24,18,20])
export const winterStartSeconds=extended[3].start

// The two-front forecast can already be in the next year. Always choose
// the calendar for the instant being queried, even across a saved winter.
export function seasonAt(time,longSummerFrom=0){
  const seasons=time<longSummerFrom?original:extended
  const t=time%yearSeconds
  return t<seasons[1].start?seasons[0]:t<seasons[2].start?seasons[1]:
    t<seasons[3].start?seasons[2]:seasons[3]
}

// Continuous within a year, from 0 at the thaw to 3.5 in midwinter.
export function yearPhase(time,longSummerFrom=0){
  const s=seasonAt(time,longSummerFrom)
  return s.index+(time%yearSeconds-s.start)/s.duration
}
