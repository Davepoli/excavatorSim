import {N,S,sample} from './hydro.js'
import {makeProjects} from './projects.js'

// Root-zone recovery belongs to the terrain. A full reservoir is no help
// to plants on the dry side of a levee. Spread moisture a short distance
// out from *new* shallows, losing head across each half-metre of ground.
export function makeRecovery(sim){
  if(!sim.logged)return null
  const {bed,water,initialWater}=sim
  const projects=sim.terraced?(sim.projects=makeProjects(sim)):null
  const bands=projects?.zones.map(()=>({established:0,fringe:0}))
  const byRow=bands&&Array.from({length:N},(_,j)=>bands[projects.zoneAt((j-(N-1)/2)*S)])
  const green=sim.recovery=new Float32Array(bed.length)
  const damp=sim.bankDamp=new Float32Array(bed.length)
  const previous=bed.slice(),front=new Int32Array(bed.length),next=new Int32Array(bed.length)
  const head=new Float32Array(bed.length)
  sim.recoveryAt=(x,z)=>sample(green,x,z)
  sim.habitatRecovery=0
  let pending=0
  function measure(dt){
    let n=0
    damp.fill(0)
    head.fill(-Infinity)
    for(let i=0;i<water.length;i++){
      if(initialWater[i]>=.012||water[i]<.045)continue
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
    if(bands)for(const b of bands)b.established=b.fringe=0
    let established=0,fringe=0
    for(let i=0;i<green.length;i++){
      const depth=water[i],supply=damp[i]*Math.min(1,(.44-depth)/.16)
      if(Math.abs(previous[i]-bed[i])>.035)green[i]=0
      else if(supply>0)green[i]=Math.min(1,green[i]+dt*supply/360)
      else green[i]=Math.max(0,green[i]-dt/(depth>.44?70:220))
      if(supply>0){
        established+=green[i]*S*S
        fringe+=S*S
        if(bands){
          const b=byRow[Math.floor(i/N)]
          b.established+=green[i]*S*S
          b.fringe+=S*S
        }
      }
    }
    previous.set(bed)
    // A broad but newly flooded basin still needs time to establish.
    if(projects){
      let sum=0
      for(const z of projects.zones){
        const b=bands[z.id]
        z.cover=Math.min(1,b.established/Math.max(68,b.fringe*.58))
        sum+=z.cover
      }
      sim.habitatRecovery=sum/3
    }else sim.habitatRecovery=Math.min(1,established/Math.max(135,fringe*.58))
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
