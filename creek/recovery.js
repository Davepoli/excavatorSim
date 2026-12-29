import {N,S,sample} from './hydro.js'
import {makeProjects} from './projects.js'

// Root-zone recovery belongs to the terrain. A full reservoir is no help
// to plants on the dry side of a levee. Spread moisture a short distance
// out from *new* shallows, losing head across each half-metre of ground.
export function makeRecovery(sim){
  if(!sim.logged)return null
  const {bed,water,initialWater}=sim
  const projects=sim.terraced?(sim.projects=makeProjects(sim)):null
  const green=sim.recovery=new Float32Array(bed.length)
  const damp=sim.bankDamp=new Float32Array(bed.length)
  const previous=bed.slice(),front=new Int32Array(bed.length),next=new Int32Array(bed.length)
  const head=new Float32Array(bed.length)
  // Thin, persistent flow can nurse a dry gully. The stripped hillsides
  // recover more slowly than the floodplain, even during a wet spell.
  const upland=new Uint8Array(bed.length)
  for(const s of sim.tributaries||[]){
    const mid=(N-1)/2
    for(let z=s.z-4;z<=s.z+4;z+=S)for(let x=s.x-3.5;x<s.mouthX-1;x+=S)
      upland[(mid+z/S)*N+mid+x/S]=1
  }
  sim.recoveryAt=(x,z)=>sample(green,x,z)
  sim.habitatRecovery=0
  sim.recoveredShore=0
  let pending=0
  function measure(dt){
    let n=0
    damp.fill(0)
    head.fill(-Infinity)
    for(let i=0;i<water.length;i++){
      if(initialWater[i]>=.012||water[i]<(upland[i]?.025:.045))continue
      head[i]=bed[i]+water[i]+.37
      damp[i]=1
      front[n++]=i
    }
    // Each wave advances at most one cell. Do not cross high ground
    // or propagate across opposite edges of the map.
    let from=front,to=next
    for(let step=1;step<=6&&n;step++){
      let m=0
      for(let j=0;j<n;j++){
        const i=from[j],level=head[i]-.052
        if(i<N||i>=bed.length-N||i%N===0||i%N===N-1)continue
        for(let side=0;side<4;side++){
          const k=i+(side===0?-1:side===1?1:side===2?-N:N)
          if(level<=bed[k]||head[k]>=level||water[k]>.04)continue
          if(!damp[k])to[m++]=k
          head[k]=level
          damp[k]=Math.min(1-step/7,(level-bed[k])*4)
        }
      }
      n=m
      const tmp=from;from=to;to=tmp
    }
    projects?.update(dt)
    let established=0,fringe=0,shore=0
    for(let i=0;i<green.length;i++){
      const depth=water[i],supply=damp[i]*Math.min(1,(.44-depth)/.16)
      if(Math.abs(previous[i]-bed[i])>.035)green[i]=0
      else if(supply>0)green[i]=Math.min(1,green[i]+dt*supply/(upland[i]?780:360))
      else green[i]=Math.max(0,green[i]-dt/(depth>.44?70:220))
      if(supply>0){
        established+=green[i]*S*S
        fringe+=S*S
        // Count exposed, rooted margins anywhere in the valley. Compare
        // both sides so a sharp crest cannot pass as a gentle bank.
        if(depth<.01&&initialWater[i]<.012&&damp[i]>.2&&green[i]>.4&&
          i>=N&&i<bed.length-N&&i%N>0&&i%N<N-1){
          const y=bed[i],rise=Math.max(Math.abs(y-bed[i-1]),Math.abs(y-bed[i+1]),
            Math.abs(y-bed[i-N]),Math.abs(y-bed[i+N]))
          if(rise<=.4*S)shore+=S*S*Math.min(1,(green[i]-.4)/.4)
        }
      }
    }
    previous.set(bed)
    // A broad but newly flooded basin still needs time to establish.
    sim.recoveredShore=shore
    sim.habitatRecovery=Math.min(1,established/Math.max(projects?192:135,fringe*.58))
  }
  return {
    update(dt){
      pending+=dt
      if(pending<1)return
      measure(Math.floor(pending))
      pending%=1
    },
    state:()=>({green:green.slice(),pending,projects:projects?.state()}),
    restore(saved){
      if(saved?.green?.length!==green.length)throw Error('Missing bank recovery')
      projects?.restore(saved.projects)
      green.set(saved.green)
      pending=saved.pending
      previous.set(bed)
      measure(0)
    }
  }
}
