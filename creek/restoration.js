// Each point comes from a current condition in the valley. Surplus water
// cannot offset missing habitat or a lack of returning wildlife.
export const goals={area:700,flowers:120,reeds:120,trees:3,ducks:4,loads:40}
export const expertGoals={...goals,area:900}
export const treeThreshold=50
const fraction=(value,goal)=>Math.max(0,Math.min(1,value/goal))
export function restoration(area,habitat={},ducks=0,projects=null,logged=false,bankRecovery=0){
  const {flowers=0,reeds=0,trees=0,loads=0}=habitat
  // Every wet square metre, plant and animal belongs to the same valley.
  // Expert asks for six enduring works in any combination after the first
  // two impoundments and one channel. Live spring outlets count as channels.
  const dams=projects?.dams??0,channels=projects?.channels??0
  const works=Math.min(2,dams)+Math.min(1,channels)+
    Math.min(3,Math.max(0,dams-2)+Math.max(0,channels-1))
  const coverage=fraction(area,projects?expertGoals.area:goals.area)
  const water=projects?17*coverage+3*works:35*coverage
  const habitatShare=logged||projects?coverage:1
  // Reserve the final five canopy points for established gentle banks.
  // Seedlings can still unlock at the same progress as before.
  const shoreGoal=projects?120:logged?90:0,shore=habitat.shore??0
  const canopy=fraction(trees,goals.trees)
  const treePoints=shoreGoal?10*canopy+5*Math.min(canopy,fraction(shore,shoreGoal)):15*canopy
  const plants=habitatShare*(10*fraction(flowers,goals.flowers)+10*fraction(reeds,goals.reeds)+treePoints)
  const wildlife=habitatShare*(15*fraction(ducks,goals.ducks)+15*fraction(loads,goals.loads))
  // Early ground cover can earn up to four of the plant points while the
  // canopy establishes. Full credit still requires all three plant targets.
  const greenery=plants+4*bankRecovery*(1-plants/35)
  const total=water+greenery+wildlife
  const percent=total>0&&total<10?Math.max(.1,Math.floor(total*10)/10):Math.floor(total)
  return {area,flowers,reeds,trees,shore,shoreGoal,ducks,loads,water,greenery,wildlife,percent,dams,channels,works,expert:!!projects}
}

export function objective(s,logged=false){
  if(s.percent===100)return 'Valley restored'
  const bankTip='Grade a gentle shelf just above the waterline. Keep it damp while the plants take root.'
  if(s.expert){
    if(!s.dams&&!s.channels)return 'Explore both banks with O. Build a low dam or track a hillside spring with I. Every new wetland counts.'
    if(s.dams<2)return 'Retain water behind two separate low dams. Try a narrow bend with a natural hollow nearby.'
    if(!s.channels)return 'Open a side channel from a pool to dry ground on either bank, or reconnect a hillside spring.'
    if(s.works<6)return 'Add another working dam or flowing channel anywhere in the valley. Keep each connection wet for 15 seconds.'
    if(s.area<expertGoals.area)return 'Reach 900 m² of new wetland. Use the contours to find low ground near your existing pools.'
    if(s.flowers<goals.flowers||s.reeds<goals.reeds)return 'Protect damp banks and shallow pools until flowers and reeds take root.'
    if(s.trees<goals.trees)return 'Keep damp banks exposed while the new trees mature.'
    if(s.shore<s.shoreGoal)return bankTip
    if(s.ducks<goals.ducks)return 'Give the mallards room to land. Keep the machine away from sheltered shallows.'
    return 'Leave branches close to the creek for the beaver colony to build and repair its dams.'
  }
  if(logged&&s.area<50)return 'Use Survey (V) to find a low bank. Build a dam just downstream to hold water beside it.'
  if(logged&&s.area<475)return 'Follow a low pass on either bank. Open a channel to a hollow and keep spoil clear of the inlet.'
  if(logged&&s.area<goals.area)return 'Follow the water. Extend a leaking dam, dig another inlet or start a new pond at a narrow bend.'
  if(logged&&(s.flowers<goals.flowers||s.reeds<goals.reeds))return 'Keep water in the hollows for several minutes. Leave some banks exposed for flowers and trees, and shallow pools for reeds.'
  if(logged&&s.trees>=goals.trees&&s.shore<s.shoreGoal)return bankTip
  if(s.area<90)return 'Spread water onto the floodplain. Build a low dam or open a channel to a shallow bank.'
  if(s.flowers<goals.flowers || s.reeds<goals.reeds)return 'Keep the banks damp for flowers and the shallows wet for reeds. Deep water can drown young plants.'
  if(s.area<goals.area)return 'Extend your wetland. Try a second low dam or widen a side channel while keeping exposed banks for trees.'
  if(s.ducks<goals.ducks)return 'Give the mallards room to land. Keep the machine away from sheltered shallows.'
  if(s.loads<goals.loads)return 'Leave fallen branches near the water. Give the beavers time to build and repair their dams.'
  return 'Protect damp banks while young trees mature. Flooding a seedling or digging around its roots can kill it.'
}
