import {N,S,channel} from './hydro.js'

export const reaches=['North','Middle','South']
export const zoneAt=z=>z< -11?0:z<7?1:2
export const holdTime=15
export const reachArea=240
const half=(N-1)/2,cell=S*S
const row=z=>Math.round(z/S)+half
const coord=j=>(j-half)*S

// Keep the operator's contribution separate from brush placed by the colony.
// Recheck the live crest, impounded water and open inlet after every breach.
export function makeProjects(sim){
  const {bed,water,initialWater,original}=sim
  const placed=new Float32Array(bed.length)
  const cross=new Float32Array(bed.length)
  const queue=new Int32Array(bed.length),visited=new Uint8Array(bed.length)
  const zones=reaches.map((name,id)=>({
    name,id,area:0,dam:false,channel:false,damTime:0,channelTime:0,cover:0
  }))
  const rows=Array.from({length:N},(_,j)=>{
    const z=coord(j),x=channel(z)
    for(let k=0;k<N;k++)cross[j*N+k]=coord(k)-x
    return {zone:zones[zoneAt(z)],centre:j*N+row(x),fill:0,rise:0}
  })
  function place(x,z,radius,volume){
    const r=Math.ceil(radius/S)
    for(let j=Math.max(0,row(z)-r);j<=Math.min(N-1,row(z)+r);j++){
      for(let k=Math.max(0,row(x)-r);k<=Math.min(N-1,row(x)+r);k++){
        const w=1-((coord(j)-z)**2+(coord(k)-x)**2)/(radius*radius)
        if(w>0)placed[j*N+k]+=volume*3*w*w/(Math.PI*radius*radius)
      }
    }
  }

  // Search the whole reach, not a prescribed set of dump sites. A deposit
  // has to span the original current AND back up water on its upstream side.
  function findDams(){
    for(const z of zones){z.pond=false;z.fill=0}
    for(let j=0;j<N;j++){
      const r=rows[j]
      r.fill=r.rise=0
      for(let k=-4;k<=4;k++){
        const i=r.centre+k
        if(placed[i]>0){
          placed[i]=Math.min(placed[i],Math.max(0,bed[i]-original[i]))
          if(initialWater[i]>.06)r.fill+=cell*placed[i]
        }
        if(Math.abs(k)<=1)r.rise+=(bed[i]+water[i]-original[i]-initialWater[i])/3
      }
    }
    for(let j=6;j<N-6;j++){
      const z=rows[j].zone
      let fill=0
      for(let t=j-3;t<=j+3;t++)if(rows[t].zone===z)fill+=rows[t].fill
      z.fill=Math.max(z.fill,fill)
      if(fill<2.1||z.pond)continue
      // Allow a curved, leaky dam. A large spoil heap on one bank alone
      // provides neither the cross-stream sill nor the difference in head.
      let width=0
      for(let k=-3;k<=3;k++){
        for(let t=j-3;t<=j+3;t++){
          if(rows[t].zone===z && placed[rows[t].centre+k]>.23){width++;break}
        }
      }
      const up=rows[j-5],down=rows[j+5]
      if(width>=5&&up.rise>.105&&up.rise-down.rise>.065&&water[up.centre]>.1)z.pond=true
    }
  }

  // Flood-fill wet cells in each reach. A useful channel passes through
  // excavated bank soil and carries water to formerly dry land away from
  // the creek. Disconnected pits, wheel ruts and a brief pour do not count.
  function findChannels(){
    visited.fill(0)
    for(const z of zones){z.area=0;z.inlet=false;z.outside=0}
    for(let i=0;i<water.length;i++){
      const z=rows[Math.floor(i/N)].zone
      if(initialWater[i]<.012&&water[i]>.055)z.area+=cell
      if(visited[i]||water[i]<.022||Math.abs(cross[i])>1||initialWater[i]<.08)continue
      let n=1,westCut=0,eastCut=0,westPool=0,eastPool=0
      queue[0]=i;visited[i]=1
      for(let a=0;a<n;a++){
        const k=queue[a],dist=Math.abs(cross[k])
        if(initialWater[k]<.012){
          const cut=original[k]-bed[k]
          if(dist>=2 && dist<=5.75 && cut>.16){
            if(cross[k]>0)eastCut+=cut*cell
            else westCut+=cut*cell
          }
          if(dist>5.75 && water[k]>.055){
            if(cross[k]>0)eastPool+=cell
            else westPool+=cell
          }
        }
        if(k<N||k>=bed.length-N||k%N===0||k%N===N-1)continue
        for(let side=0;side<4;side++){
          const p=k+(side===0?-1:side===1?1:side===2?-N:N)
          if(visited[p]||water[p]<.022||rows[Math.floor(p/N)].zone!==z)continue
          queue[n++]=p;visited[p]=1
        }
      }
      z.outside=Math.max(z.outside,westPool,eastPool)
      if((westPool>=10&&westCut>=.48)||(eastPool>=10&&eastCut>=.48))z.inlet=true
    }
  }
  function sustain(z,key,valid,dt){
    const time=key+'Time'
    z[time]=Math.min(holdTime,Math.max(0,z[time]+(valid?dt:-2*dt)))
    if(z[time]===holdTime)z[key]=true
    if(!z[time])z[key]=false
  }
  function update(dt){
    findDams()
    findChannels()
    for(const z of zones){
      sustain(z,'dam',z.pond,dt)
      sustain(z,'channel',z.inlet,dt)
    }
  }
  function state(){
    return {placed:placed.slice(),zones:zones.map(({dam,channel,damTime,channelTime})=>({dam,channel,damTime,channelTime}))}
  }
  function restore(saved){
    if(saved?.placed?.length!==bed.length || saved.zones?.length!==zones.length)throw Error('Missing creek works')
    placed.set(saved.placed)
    zones.forEach((z,i)=>Object.assign(z,saved.zones[i]))
  }
  return {zones,zoneAt,update,place,state,restore}
}
