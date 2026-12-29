// Each point comes from a current condition in the valley. Surplus water
// cannot offset missing habitat or a lack of returning wildlife.
export const goals={area:700,flowers:120,reeds:120,trees:3,ducks:4,loads:40}
export const treeThreshold=50
const fraction=(value,goal)=>Math.max(0,Math.min(1,value/goal))
export function restoration(area,{flowers=0,reeds=0,trees=0,loads=0}={},ducks=0){
  const water=35*fraction(area,goals.area)
  const greenery=10*fraction(flowers,goals.flowers)+10*fraction(reeds,goals.reeds)+15*fraction(trees,goals.trees)
  const wildlife=15*fraction(ducks,goals.ducks)+15*fraction(loads,goals.loads)
  const percent=Math.floor(water+greenery+wildlife)
  return {area,flowers,reeds,trees,ducks,loads,water,greenery,wildlife,percent}
}

export function objective(s,logged=false){
  if(s.percent===100)return 'Valley restored'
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
