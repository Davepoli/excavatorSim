import {reachArea} from './projects.js'

// Each point comes from a current condition in the valley. Surplus water
// cannot offset missing habitat or a lack of returning wildlife.
export const goals={area:700,flowers:120,reeds:120,trees:3,ducks:4,loads:40}
export const expertGoals={...goals,area:900}
export const treeThreshold=50
const fraction=(value,goal)=>Math.max(0,Math.min(1,value/goal))
export function restoration(area,habitat={},ducks=0,projects=null){
  const {flowers=0,reeds=0,trees=0,loads=0}=habitat
  if(projects){
    // Each reach gets its own plant allowance. A wide pond in one reach
    // cannot supply another one's nursery, functioning inlet or impoundment.
    const zones=projects.zones.map((zone,i)=>({...zone,...habitat.zones?.[i]}))
    const sum=fn=>zones.reduce((total,z)=>total+fn(z),0)
    const dams=sum(z=>Number(z.dam)),channels=sum(z=>Number(z.channel))
    const water=3*(dams+channels)+4*sum(z=>fraction(z.area,reachArea))+5*fraction(area,expertGoals.area)
    const credited=key=>sum(z=>Math.min(expertGoals[key]/3,z[key]||0))
    const flowers=credited('flowers'),reeds=credited('reeds'),trees=credited('trees')
    const greenery=10*fraction(flowers,goals.flowers)+10*fraction(reeds,goals.reeds)+15*fraction(trees,goals.trees)
    // Mallards benefit from the shallow channels and the colony from the
    // retained water. Both need habitat distributed along the whole stream.
    const wildlife=5*channels*fraction(ducks,goals.ducks)+5*dams*fraction(loads,goals.loads)
    const percent=Math.floor(water+greenery+wildlife)
    return {area,flowers,reeds,trees,ducks,loads,water,greenery,wildlife,percent,zones,dams,channels}
  }
  const water=35*fraction(area,goals.area)
  const greenery=10*fraction(flowers,goals.flowers)+10*fraction(reeds,goals.reeds)+15*fraction(trees,goals.trees)
  const wildlife=15*fraction(ducks,goals.ducks)+15*fraction(loads,goals.loads)
  const percent=Math.floor(water+greenery+wildlife)
  return {area,flowers,reeds,trees,ducks,loads,water,greenery,wildlife,percent}
}

export function objective(s,logged=false){
  if(s.percent===100)return 'Valley restored'
  if(s.zones){
    const order=[s.zones[1],s.zones[0],s.zones[2]]
    const pending=order.find(z=>!z.dam||!z.channel)
    if(pending){
      const name=pending.name
      if(!pending.dam){
        if(pending.pond)return name+' · Water is backing up. Hold the pond for 15 seconds to confirm the dam.'
        if(pending.fill>1)return name+' · Check for a gap across the current. Extend the low dam until the upstream water rises.'
        if(name==='Middle')return 'Build a low dam in each reach and dig a channel into each eastern hollow. Press B for the first dam and V to survey.'
        return name+' · Follow the west bank '+(name==='North'?'upstream':'downstream')+' to the next marker. Build a low dam across the current.'
      }
      if(pending.inlet)return name+' · Keep the side channel connected for 15 seconds.'
      return name+' · Cut through the east bank about 5 m upstream of your dam. Clear the full inlet so water reaches the hollow.'
    }
    const low=order.find(z=>z.area<reachArea)
    if(low||s.area<expertGoals.area)return (low?low.name+' · ':'')+'Widen the inlet and close low gaps. Retain at least '+reachArea+' m² in each reach and 900 m² overall.'
    if(s.flowers<goals.flowers||s.reeds<goals.reeds)return 'Protect damp banks and shallow pools in every reach. Each needs 40 established flowers and 40 reeds.'
    if(s.trees<goals.trees)return 'Protect the emerging forest. Leave space on damp exposed banks for one mature tree in each reach.'
    if(s.ducks<goals.ducks)return 'Give the mallards room to land. Keep the machine away from sheltered shallows.'
    return 'Leave branches close to the creek for the beaver colony to build and repair its dams.'
  }
  if(logged&&s.area<50)return 'Build a starter dam across the creek. Then use Survey (V) to find the low points on the east bank.'
  if(logged&&s.area<475)return 'Dig a side channel east from the pond, just upstream of your dam. Cut through both ridges and keep the spoil clear of the inlet.'
  if(logged&&s.area<goals.area)return 'Look for water spilling around the east end of your dam. Extend the dam with spoil from the ridges to raise the pond.'
  if(logged&&(s.flowers<goals.flowers||s.reeds<goals.reeds))return 'Keep water in the hollows for several minutes. Leave some banks exposed for flowers and trees, and shallow pools for reeds.'
  if(s.area<90)return 'Spread water onto the floodplain. Build a low dam or open a channel to a shallow bank.'
  if(s.flowers<goals.flowers || s.reeds<goals.reeds)return 'Keep the banks damp for flowers and the shallows wet for reeds. Deep water can drown young plants.'
  if(s.area<goals.area)return 'Extend your wetland. Try a second low dam or widen a side channel while keeping exposed banks for trees.'
  if(s.ducks<goals.ducks)return 'Give the mallards room to land. Keep the machine away from sheltered shallows.'
  if(s.loads<goals.loads)return 'Leave fallen branches near the water. Give the beavers time to build and repair their dams.'
  return 'Protect damp banks while young trees mature. Flooding a seedling or digging around its roots can kill it.'
}
