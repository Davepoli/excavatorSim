import {N,S} from './hydro.js'
import {makeBankCover} from './bankCover.js'

const {abs,min,max,exp,fround}=Math
const area=S*S, count=N*N, last=count-N
const background=.00016 // m³ of fines per m³ of incoming water
const erosionRate=.5 // Slow soil pickup while water and settling run at full speed.

// Attach after the hydraulic warm-up. Suspended volume per unit area is
// measured in metres of bed material, so pickup and settling are 1:1.
export function makeErosion(sim,timber){
  const {bed,water,initialWater,original,flowX:u,flowZ:v}=sim
  const sediment=sim.sediment=new Float64Array(count)
  const next=new Float64Array(count), change=new Float32Array(count)
  // Recent net bed motion in m/s. Surveying a new spot immediately
  // shows its last interval, independent of camera or playback speed.
  const rate=new Float32Array(count),rateStart=new Float32Array(count)
  let rateTime=0
  const previous=bed.slice(), reference=new Float32Array(count)
  const banks=makeBankCover(sim,timber)
  sim.bankCover=banks.cover
  let pending=0,coverTime=0
  const model=sim.erosion={change,rate,transport,exchange,state,restore,revision:0,
    eroded:0,deposited:0,imported:0,exported:0}

  // Use the water solver's final, limited face fluxes. Read all donors
  // before replacing their loads, including on a flow reversal.
  function transport(dt){
    const scale=dt/S
    for(let i=0;i<N;i++){
      const supply=scale*sim.inflow*sim.inlet[i]*background
      sediment[i]+=supply
      model.imported+=supply*area
    }
    next.fill(0)
    for(let i=0;i<count;i++){
      const mass=sediment[i]
      if(!mass)continue
      const east=max(0,u[i]),west=i%N?max(0,-u[i-1]):0
      const south=max(0,v[i]),north=i>=N?max(0,-v[i-N]):0
      const out=east+west+south+north
      if(!water[i]||!out){next[i]+=mass;continue}
      const q=mass*min(scale/water[i],1/out)
      next[i]+=max(0,mass-q*out)
      if(east)next[i+1]+=q*east
      if(west)next[i-1]+=q*west
      if(north)next[i-N]+=q*north
      if(i<last)next[i+N]+=q*south
      else model.exported+=q*south*area
    }
    sediment.set(next)
  }

  // Fast current cuts the bed. The incoming discharge times the drop
  // also captures the impact of a jet entering a slower plunge pool.
  function power(i,x,z){
    const depth=water[i],surface=previous[i]+depth
    const drop=max(0,
      max(0,u[i-1])*(previous[i-1]+water[i-1]-surface),
      max(0,-u[i])*(previous[i+1]+water[i+1]-surface),
      max(0,v[i-N])*(previous[i-N]+water[i-N]-surface),
      max(0,-v[i])*(previous[i+N]+water[i+N]-surface))
    return min(1,depth/.04)*((x*x+z*z)/max(.03,depth)**2+70*drop)
  }
  // Existing riffles are armoured to their usual current. New discharges
  // can exceed that resistance, and a fresh cut exposes softer material.
  for(let i=N;i<last;i++)if(water[i]>.002){
    reference[i]=power(i,(u[i]+u[i-1])*.5,(v[i]+v[i-N])*.5)
  }

  function scour(i,receiver,amount,structural=false){
    // Share one slow scour budget between all jets hitting a dam cell.
    // The internal erosion pass below also uses the sediment capacity limit.
    const limit=sim.stability?.allowance[i]
    if(!structural&&limit>=0)amount=min(amount,limit)
    const before=bed[i]
    const resistance=(1-banks.cover[i])**1.5*(sim.geology?.scour[i]??1)
    const remaining=min(1,max(0,1+change[i]/.85))
    const cut=min(amount*resistance*remaining,water[receiver]*.025-sediment[receiver],
      before-original[i]+4.4)
    if(cut<=0)return
    bed[i]=before-cut
    // Measure the actual Float32 bed movement, including its rounding.
    const moved=before-bed[i]
    sim.geology?.take(i,before,bed[i])
    if(limit>=0)sim.stability.allowance[i]=max(0,limit-moved)
    change[i]-=moved
    sediment[receiver]+=moved
    model.eroded+=moved*area
    sim.rutDepth[i]=max(0,sim.rutDepth[i]-moved)
  }

  function undercut(i,bank,amount){
    const rise=previous[bank]-previous[i]
    if(rise<=.04)return
    // Only the wetted foot of an adjoining bank is exposed to the jet.
    const contact=min(1,water[i]/rise)
    scour(bank,i,amount*.55*contact)
  }

  function settle(i,amount){
    const before=bed[i]
    let after=fround(before+amount)
    // Keep a sub-grid residue suspended if the nearest representable
    // bed height would consume more fines than this cell holds.
    if(after-before>sediment[i])after=fround(before+amount*.5)
    if(after<=before||after-before>sediment[i])return
    const moved=after-before
    bed[i]=after
    sim.geology?.settle(i,before,after)
    sediment[i]-=moved
    change[i]+=moved
    model.deposited+=moved*area
    sim.rutDepth[i]=max(0,sim.rutDepth[i]-moved)
  }

  // Recutting or covering a patch exposes a new surface. Keep cumulative
  // moved volumes in the report, but restart the local survey measurement.
  function edits(){
    for(let i=0;i<count;i++)if(previous[i]!==bed[i])change[i]=rateStart[i]=rate[i]=0
    previous.set(bed)
  }
  function exchange(dt){
    pending+=dt
    if(pending<.4)return
    dt=pending;pending=0
    const erosionDt=dt*erosionRate
    coverTime+=dt
    if(coverTime>=1.5){banks.update();coverTime=0}
    edits()
    const before=model.eroded+model.deposited
    sim.stability?.advance(dt,scour)
    for(let i=0;i<count;i++){
      const depth=water[i]
      if(depth<=.002){
        if(sediment[i])settle(i,sediment[i])
        continue
      }
      // Leave the hydraulic boundary conditions undisturbed.
      if(i<N||i>=last||i%N===0||i%N===N-1)continue
      const x=(u[i]+u[i-1])*.5,z=(v[i]+v[i-N])*.5
      const energy=power(i,x,z)
      const loose=abs(previous[i]-original[i]-change[i])>.015
      const threshold=loose?.55:max(1.05,reference[i]*1.14+.15)
      if(energy>threshold){
        const cut=erosionDt*min(.004,(energy-threshold)*.00048)
        scour(i,i,cut)
        const cross=abs(x)>abs(z)?N:1
        undercut(i,i+cross,cut)
        undercut(i,i-cross,cut)
      }else if(change[i]>0 && energy>.38){
        // A flushed pond can remobilise the soft layer first.
        scour(i,i,min(change[i],erosionDt*(energy-.38)*.001))
      }else if(sediment[i] && energy<.38){
        const trapped=depth>initialWater[i]+.025 || energy<reference[i]*.55
        const excess=sediment[i]-(trapped?0:background*depth)
        if(excess>0)settle(i,excess*(1-exp(-dt*.022*(1-energy/.38)/max(.02,depth))))
      }
    }
    rateTime+=dt
    if(rateTime>=2){
      for(let i=0;i<count;i++)rate[i]=(change[i]-rateStart[i])/rateTime
      rateStart.set(change)
      rateTime=0
    }
    previous.set(bed)
    if(model.eroded+model.deposited!==before)model.revision++
  }

  function state(){
    edits()
    const {eroded,deposited,imported,exported}=model
    return {sediment:sediment.slice(),change:change.slice(),pending,eroded,deposited,imported,exported}
  }
  function restore(saved){
    if(saved&&(saved.sediment?.length!==count||saved.change?.length!==count))throw Error('Missing sediment grid')
    if(saved){sediment.set(saved.sediment);change.set(saved.change)}
    else{sediment.fill(0);change.fill(0)}
    for(const key of ['eroded','deposited','imported','exported'])model[key]=saved?.[key]??0
    pending=saved?.pending??0;coverTime=0
    rateStart.set(change);rate.fill(0);rateTime=0
    previous.set(bed);banks.update()
    model.revision++
  }
  return model
}
