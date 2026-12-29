// Stored water depth in the shallow soil, independent of surface puddles
// and of the instantaneous wetness used by tracks. All rates in m/s.
export const capacity=.014
const {min,max,exp}=Math
export function makeSoilWater(h,N,S,totals){
  const area=S*S
  const {bed,water,initialWater,wet,rutDepth}=h
  const stored=h.soilWater=new Float32Array(bed.length)
  const losses=h.lossRate=new Float32Array(bed.length)
  // The existing spring lenses are local. Only drainage near one of
  // those headwaters can re-enter its reserve.
  const lenses=new Map(),middle=(N-1)/2
  for(const s of h.tributaries||[]){
    for(let dz=-4;dz<=4;dz+=S)for(let dx=-4;dx<=4;dx+=S){
      if(dx*dx+dz*dz<=16)lenses.set((middle+(s.z+dz)/S)*N+middle+(s.x+dx)/S,s)
    }
  }
  let pending=0
  function initialize(){
    // Old ponds have had time to wet their lining. Do not remove any
    // surface water to reconstruct historical soil moisture.
    for(let i=0;i<stored.length;i++)stored[i]=capacity*min(1,max(wet[i]*.72,water[i]*12))
  }
  initialize()
  function shade(i){
    const cover=h.bankCover
    if(!cover)return h.logged?0:.45
    if(i<N||i>=bed.length-N||i%N===0||i%N===N-1)return cover[i]
    return max(cover[i],.8*max(cover[i-1],cover[i+1],cover[i+N],cover[i-N]))
  }
  // Strong showers exceed intake on bare, compacted or saturated slopes.
  // Excess water enters the surface solver at its own cell, not a spring.
  function receive(i,amount,heavy){
    const sheltered=shade(i),track=min(1,rutDepth[i]*9)
    const bare=h.logged?1-sheltered:0
    const excess=min(.91,.18*bare+.36*track+.42*stored[i]/capacity)*heavy
    const intake=amount*(1-excess)
    const before=stored[i]
    stored[i]=min(capacity,before+intake*(.26+.26*sheltered))
    const retained=stored[i]-before
    wet[i]=min(1,wet[i]+intake*82)
    if(excess>0)water[i]+=amount-intake
    return max(0,intake-retained)
  }
  // Batch tiny losses. Removing a few nanometres at every physics step
  // would round to zero for a deep pond on the Float32 water grid.
  function advance(dt,c){
    pending+=dt
    if(pending<4)return
    const elapsed=pending
    pending=0
    const heat=(1+.38*Number(c.season==='Summer')+1.6*c.drought)*(1-.82*c.winter)
    const drying=heat*(1-.92*h.rain)*(1-.87*c.snowCover)
    const drainFraction=1-exp(-elapsed/9800)
    let evaporated=0,seeped=0,drained=0,transpired=0
    for(let i=0;i<water.length;i++){
      const d=water[i],s=stored[i]
      losses[i]=0
      if(!d&&!s)continue
      const trees=shade(i),sat=min(1,s/capacity)
      // A river cell already touches the water table. Saturated banks and
      // exposed spring eyes offer little further empty pore space.
      const level=h.soilHead?h.soilHead[i]:h.reference[Math.floor(i/N)]
      const lens=lenses.get(i)
      const head=min(1,max(0,(bed[i]-(lens?.table??level)+.04)/.32))
      const free=initialWater[i]>.012?0:head*(1-sat)**2
      const compact=min(1,rutDepth[i]*9)
      const wind=1-.59*trees
      if(d>0){
        const air=elapsed*.00000076*drying*wind
        const seep=elapsed*.00000245*free*(1-.64*compact)*(1-.65*c.winter)
        const loss=air+seep
        if(loss>0){
          water[i]=max(0,d-loss)
          const removed=d-water[i],ground=min(removed*seep/loss,max(0,capacity-s))
          losses[i]=removed*3600000/elapsed
          evaporated+=removed-ground
          seeped+=ground
          stored[i]+=ground
        }
      }
      // Drain slowly below the root zone. This is a regional lower
      // boundary sink, not an instant underground pipe to the two springs.
      const underground=stored[i]*drainFraction
      const air=d>0?0:min(stored[i]-underground,elapsed*.0000017*drying*wind*sat)
      stored[i]=max(0,stored[i]-underground-air)
      if(lens)lens.reserve+=underground*area
      drained+=underground
      transpired+=air
      wet[i]=max(wet[i],min(.74,stored[i]/capacity*.74))
    }
    totals.evaporated+=evaporated*area
    totals.seeped+=seeped*area
    totals.percolated+=drained*area
    totals.soilDrying+=transpired*area
    h.surfaceLoss=totals.evaporated+totals.seeped
  }
  return {advance,receive,state:()=>({pending,stored:Array.from(stored)}),
    restore(saved){
      pending=saved?.pending??0
      if(saved?.stored?.length===stored.length)stored.set(saved.stored)
      else initialize()
      h.surfaceLoss=totals.evaporated+totals.seeped
    }}
}
