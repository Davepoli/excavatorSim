// Stored water depth in the shallow soil, independent of surface puddles
// and of the instantaneous wetness used by tracks. All rates in m/s.
export const capacity=.014
// Saturated topsoil in m/s. Even gravel (3.6x) adds less than 1 mm
// per 20-minute season at full head, before compaction and frost.
const saturatedSeepage=2.2e-7
const {min,max,exp}=Math
export function makeSoilWater(h,N,S,totals,aquifer){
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
  function initialStore(i){
    return (h.geology?.capacity[i]??capacity)*min(1,max(wet[i]*.72,water[i]*12))
  }
  function initialize(){
    // Old ponds have had time to wet their lining. Do not remove any
    // surface water to reconstruct historical soil moisture.
    for(let i=0;i<stored.length;i++)stored[i]=initialStore(i)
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
    const w=h.woodland
    const absorb=w?.roots[i]||0,litter=w?.humus[i]||0
    const sheltered=shade(i),track=min(1,rutDepth[i]*9)
    const bare=h.logged?1-sheltered:0
    const pores=h.geology?.capacity[i]??capacity,perm=h.geology?.intake[i]??1
    const excess=min(.98,min(.91,(.18*bare+.36*track+.42*stored[i]/pores)/Math.sqrt(max(.15,perm)))*heavy
      +.72*max(0,1-perm))
    // Roots and humus reopen pore space on exposed slopes. Preserve
    // the resistance of a sealed pond and never exceed incoming rain.
    const extra=(.23*absorb+.13*litter)*min(1,perm)*(1-track*.72)
    const intake=amount*(1-excess*(1-extra))
    const before=stored[i]
    // A cut may expose a smaller pore store. Preserve existing
    // moisture and let it drain, without a sudden change in water level.
    stored[i]=before+min(max(0,pores-before),intake*(.26+.26*sheltered))
    const retained=stored[i]-before
    wet[i]=min(1,wet[i]+intake*82)
    if(excess>0)water[i]+=amount-intake
    return max(0,intake-retained)
  }
  // Net loss to the atmosphere and subsurface for surface-only budgets.
  // Cumulative seepage and return flow stay separate in the full ledger.
  function balance(){
    h.surfaceLoss=totals.evaporated+totals.seeped-(totals.returned||0)
  }
  // Batch tiny losses. Removing a few nanometres at every physics step
  // would round to zero for a deep pond on the Float32 water grid.
  function advance(dt,c){
    pending+=dt
    if(pending<4)return
    const elapsed=pending
    pending=0
    const heat=(1+.38*Number(c.season==='Summer')+1.6*c.drought+1.85*(c.heat||0))*(1-.82*c.winter)
    const drying=heat*(1-.92*h.rain)*(1-.87*c.snowCover)
    const drainFraction=1-exp(-elapsed/9800)
    let evaporated=0,seeped=0,drained=0,transpired=0
    for(let i=0;i<water.length;i++){
      const d=water[i],s=stored[i]
      losses[i]=0
      if(!d&&!s)continue
      const pores=h.geology?.capacity[i]??capacity,perm=h.geology?.intake[i]??1
      const trees=shade(i),sat=min(1,s/pores)
      // A river cell already touches the water table. Saturated banks and
      // exposed spring eyes offer little further empty pore space.
      const lens=lenses.get(i)
      const table=aquifer?.table(i)??lens?.table??(h.soilHead?h.soilHead[i]:h.reference[Math.floor(i/N)])
      const difference=bed[i]+(aquifer?d:0)-table
      const head=initialWater[i]>.012?0:min(1,max(0,(difference+(aquifer?0:.04))/.32))
      const compact=min(1,rutDepth[i]*9)
      const wind=(1-.59*trees)*(1-.32*(h.woodland?.shade[i]||0))
      let deep=0
      if(d>0){
        const air=elapsed*.00000076*drying*wind*(1-.91*(h.ice?.[i]||0))
        const exposure=elapsed*head*(1-.54*(h.frozen?.[i]||0))*(1-.64*compact)*(1-.65*c.winter)*(1-.5*(c.frost||0))
        const seep=min(max(0,pores-s),exposure*.00000245*(1-sat)**2*perm)
        // Wet pores transmit some water below the root zone even when
        // there is no room to store more. A thin puddle has little pressure.
        const conductance=h.geology?.drainage?.[i]??perm
        const through=difference>0?exposure*saturatedSeepage*conductance*sat*d/(d+.10):0
        const loss=air+seep+through
        if(loss>0){
          water[i]=max(0,d-loss)
          const removed=d-water[i],ground=min(removed*seep/loss,max(0,pores-s))
          losses[i]=removed*3600000/elapsed
          deep=removed*through/loss
          h.pond?.source(i,'evaporation',removed-ground-deep)
          h.pond?.source(i,'seepage',ground+deep)
          evaporated+=removed-ground-deep
          seeped+=ground+deep
          stored[i]+=ground
        }
      }
      // Drain slowly below the root zone. This is a regional lower
      // boundary sink, not an instant underground pipe to the two springs.
      const underground=min(stored[i],stored[i]*drainFraction*perm)
      const air=d>0?0:min(stored[i]-underground,elapsed*.0000017*drying*wind*sat)
      stored[i]=max(0,stored[i]-underground-air)
      if(lens)lens.reserve+=(underground+deep)*area
      else aquifer?.recharge(i,underground+deep)
      drained+=underground+deep
      transpired+=air
      wet[i]=max(wet[i],min(.74,stored[i]/pores*.74))
    }
    aquifer?.advance(elapsed,c)
    totals.evaporated+=evaporated*area
    totals.seeped+=seeped*area
    totals.percolated+=drained*area
    totals.soilDrying+=transpired*area
    balance()
  }
  return {advance,receive,state:()=>({pending,stored:Array.from(stored)}),
    restore(saved){
      pending=saved?.pending??0
      // Repair damaged pore readings without drawing down standing water.
      const values=saved?.stored
      for(let i=0;i<stored.length;i++){
        if(!Number.isFinite(wet[i]))wet[i]=water[i]>.002?1:0
        stored[i]=values?.length===stored.length&&Number.isFinite(values[i])?values[i]:initialStore(i)
      }
      balance()
    }}
}
