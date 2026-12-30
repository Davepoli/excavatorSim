import {N,S,channel} from './hydro.js'

export const holdTime=15
const half=(N-1)/2,cell=S*S
const row=z=>Math.round(z/S)+half
const coord=j=>(j-half)*S
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const neighbours=[-1,1,-N,N]

// Each credit follows a physical crest or cut. There are no geographic
// allotments. Breaching a structure reverses its credit wherever it was built.
export function makeProjects(sim){
  const {bed,water,initialWater,original}=sim
  const placed=new Float32Array(bed.length),cross=new Float32Array(bed.length)
  const queue=new Int32Array(bed.length),visited=new Uint8Array(bed.length)
  const connected=new Uint8Array(bed.length)
  const search=new Int32Array(bed.length),marked=new Int32Array(bed.length)
  let visit=0
  const rows=Array.from({length:N},(_,j)=>{
    const x=channel(coord(j))
    for(let k=0;k<N;k++)cross[j*N+k]=coord(k)-x
    return {centre:j*N+row(x),fill:0,rise:0}
  })
  let structures=[]
  const crossings=new Map(),woodGauges=new Map(),wood=new Map()
  // A grading cut already knows exactly which grid cells received soil.
  function placeCell(i,height){placed[i]+=height}
  // Side streams can be excavated below the original terrain and flow in
  // any direction. Record their bed and head before the first load lands.
  function observeFill(x,z,wide=false,gauges=crossings){
    const k=row(x),j=row(z),i=j*N+k
    if(k<6||k>=N-6||j<6||j>=N-6||Math.abs(cross[i])<3||water[i]<.015||gauges.has(i))return
    const u=(sim.flowX[i]+sim.flowX[i-1])*.5,v=(sim.flowZ[i]+sim.flowZ[i-N])*.5
    const flux=Math.hypot(u,v)
    if(flux<.004)return
    // Sample wet channel cells on either side, allowing for bends.
    function gauge(offset){
      let best=0,score=-Infinity
      for(let d=-2;d<=2;d++){
        const a=i+Math.round((offset*u-d*v)/flux)+N*Math.round((offset*v+d*u)/flux)
        const value=Math.min(.14,water[a])-.024*Math.abs(d)
        if(water[a]>.008&&value>score){best=a;score=value}
      }
      return best
    }
    // Sample beyond the ends of a blade-width crest and its slumped
    // shoulders. Fall back to the closer gauges around a tight bend.
    const up=(wide&&gauge(-5))||gauge(-3),down=(wide&&gauge(5))||gauge(3)
    if(up&&down)gauges.set(i,{i,up,down,base:bed[i],upDepth:water[up],downDepth:water[down],upBed:bed[up],downBed:bed[down]})
  }
  function place(x,z,radius,volume){
    const r=Math.ceil(radius/S)
    for(let j=Math.max(0,row(z)-r);j<=Math.min(N-1,row(z)+r);j++){
      for(let k=Math.max(0,row(x)-r);k<=Math.min(N-1,row(x)+r);k++){
        const w=1-((coord(j)-z)**2+(coord(k)-x)**2)/(radius*radius)
        if(w>0)placed[j*N+k]+=volume*3*w*w/(Math.PI*radius*radius)
      }
    }
  }

  // Sample only operator-handled wood when Hydro refreshes its obstacles.
  // Keep the side-stream reference from the first trunk, before the pile
  // slows the current. Never add a log to the permanent earth-fill map.
  function setWood(bodies){
    wood.clear()
    for(const t of bodies){
      if(!t.placed||t.kind==='stump'||(t.state&&t.state!=='loose'))continue
      const {a,b,radius}=t,dx=b.x-a.x,dz=b.z-a.z
      const steps=Math.ceil(Math.hypot(dx,dz)/(S*.7))
      if(!steps||!(radius>0))continue
      const settled=!(t.va?.length()>.18||t.vb?.length()>.18)
      for(let n=0;n<=steps;n++){
        const f=n/steps,x=a.x+f*dx,z=a.z+f*dz,y=a.y+f*(b.y-a.y)
        const k=row(x),j=row(z),i=j*N+k
        if(k<6||k>=N-6||j<6||j>=N-6||y+radius<=bed[i])continue
        // A second piece may rest on top of the wet one. A suspended
        // trunk above the flow cannot create a dam on its own.
        const level=bed[i]+water[i]
        if(y-radius>level+.16)continue
        if(Math.abs(cross[i])>=3)observeFill(x,z,true,woodGauges)
        const w=wood.get(i)
        if(!settled){
          if(!w)wood.set(i,{})
          continue
        }
        const wet=water[i]>.01&&y-radius<level
        if(w?.body){
          if(w.body!==t)w.pair=true
          if(wet)w.wet=true
        }else wood.set(i,{body:t,wet})
      }
    }
    for(const i of woodGauges.keys())if(!wood.has(i))woodGauges.delete(i)
  }
  function piled(i,w){
    if(w.pair)return true
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const t=wood.get(i+dz*N+dx)?.body
      if(t&&t!==w.body)return true
    }
    return false
  }
  function sideDam(candidates,g,fill,logs=false){
    const {i,up,down}=g
    if(water[up]<.065)return
    const upstream=bed[up]+water[up],downstream=bed[down]+water[down]
    const rise=upstream-g.upBed-g.upDepth
    // When the channel dries, spoil on the downstream gauge is no
    // longer a water surface. Count the loss of its original depth.
    const tail=water[down]<.005?-g.downDepth:downstream-g.downBed-g.downDepth
    // Uniform flooding and naturally steep channels earn no dam credit.
    if(water[up]-g.upDepth>.03&&rise>.032&&rise-tail>.03&&upstream-downstream>.08){
      candidates.push({type:'dam',x:coord(i%N),z:coord(Math.floor(i/N)),strength:fill*(rise-tail),logs})
    }
  }
  function dams(candidates){
    for(const [i,g] of crossings){
      const fill=bed[i]-g.base
      if(fill<.001)crossings.delete(i)
      else if(fill>=.18&&placed[i]>=.12)sideDam(candidates,g,fill)
    }
    for(const [i,g] of woodGauges){
      const w=wood.get(i)
      if(w?.wet&&piled(i,w))sideDam(candidates,g,2*w.body.radius,true)
    }
    for(const r of rows){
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
      let fill=0
      for(let t=j-3;t<=j+3;t++)fill+=rows[t].fill
      const up=rows[j-5],down=rows[j+5]
      if(up.rise<=.105||up.rise-down.rise<=.065||water[up.centre]<=.1)continue
      if(fill<2.1&&!wood.size)continue
      let width=0
      for(let k=-3;k<=3;k++){
        for(let t=j-3;t<=j+3;t++){
          if(placed[rows[t].centre+k]>.23){width++;break}
        }
      }
      const z=coord(j)
      if(fill>=2.1&&width>=5){
        candidates.push({type:'dam',x:channel(z),z,strength:fill*(up.rise-down.rise)})
      }else if(wood.size){
        // Apply the same wet span and upstream head tests to a timber
        // crest. Multiple nearby samples of one log still count as one.
        let span=0,pile=false
        for(let k=-3;k<=3;k++){
          for(let t=j-2;t<=j+2;t++){
            const i=rows[t].centre+k,w=wood.get(i)
            if(!w?.wet)continue
            span++
            if(!pile&&piled(i,w))pile=true
            break
          }
        }
        if(pile&&span>=5)candidates.push({type:'dam',x:channel(z),z,strength:span*S*(up.rise-down.rise),logs:true})
      }
    }
  }

  // Temporarily exclude the cut. For a useful inlet, water must extend
  // from its rim into two locally separate bodies. A sunken borrow pit
  // with only one opening (or water all around it) is not a new inlet.
  function throughCut(n){
    let left=N,right=0,top=N,bottom=0
    for(let i=0;i<n;i++){
      const k=queue[i],x=k%N,z=Math.floor(k/N)
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,z);bottom=Math.max(bottom,z)
      connected[k]=3
    }
    visit++
    let groups=0
    for(let i=0;i<n&&groups<2;i++)for(const d of neighbours){
      const p=queue[i]+d
      if(!connected[p]||connected[p]===3||marked[p]===visit)continue
      search[0]=p;marked[p]=visit
      let end=1
      for(let j=0;j<end;j++){
        const k=search[j],x=k%N,z=Math.floor(k/N)
        if(!x||!z||x===N-1||z===N-1||x<left-4||x>right+4||z<top-4||z>bottom+4)continue
        for(const offset of neighbours){
          const a=k+offset
          if(!connected[a]||connected[a]===3||marked[a]===visit)continue
          marked[a]=visit;search[end++]=a
        }
      }
      if(end*cell>=1)groups++
    }
    for(let i=0;i<n;i++)connected[queue[i]]=1
    return groups>=2
  }

  // Label continuous water outward from the original stream. Flooded
  // pockets on either bank are treated alike, including secondary ponds.
  function channels(candidates){
    connected.fill(0)
    visited.fill(0)
    let n=0
    for(const r of rows){
      for(let k=-2;k<=2;k++){
        const i=r.centre+k
        if(water[i]>=.022&&initialWater[i]>.06){
          connected[i]=1;queue[n++]=i
        }
      }
    }
    for(let a=0;a<n;a++){
      const i=queue[a]
      if(i<N||i>=bed.length-N||i%N===0||i%N===N-1)continue
      for(const d of neighbours){
        const j=i+d
        if(!connected[j]&&water[j]>=.022){connected[j]=1;queue[n++]=j}
      }
    }
    // Segment off-channel water by actual dry edges. A cut into a pocket
    // must reach useful pool area and break the original waterline.
    const off=i=>connected[i]&&initialWater[i]<.012&&Math.abs(cross[i])>=1.8
    for(let i=0;i<bed.length;i++){
      if(visited[i]||!off(i))continue
      let size=0,end=1
      queue[0]=i;visited[i]=1
      for(let a=0;a<end;a++){
        const k=queue[a]
        if(Math.abs(cross[k])>5.75&&water[k]>.055)size+=cell
        if(k<N||k>=bed.length-N||k%N===0||k%N===N-1)continue
        for(const d of neighbours){
          const j=k+d
          if(!visited[j]&&off(j)){visited[j]=1;queue[end++]=j}
        }
      }
      if(size<10)continue
      for(let a=0;a<end;a++){
        const k=queue[a]
        if(original[k]-bed[k]>.14)connected[k]=2
      }
    }
    for(let i=0;i<bed.length;i++){
      if(connected[i]!==2)continue
      let n=1,x=0,z=0,volume=0,sill=0
      queue[0]=i;connected[i]=1
      for(let a=0;a<n;a++){
        const k=queue[a],v=(original[k]-bed[k])*cell
        volume+=v
        x+=v*coord(k%N);z+=v*coord(Math.floor(k/N))
        if(original[k]>bed[k]+water[k]-.025)sill+=cell
        if(k<N||k>=bed.length-N||k%N===0||k%N===N-1)continue
        for(const d of neighbours){
          const j=k+d
          if(connected[j]===2){connected[j]=1;queue[n++]=j}
        }
      }
      if(volume<.44||sill<.5||!throughCut(n))continue
      x/=volume;z/=volume
      if(sim.tributaries?.some(s=>Math.abs(s.z-z)<3&&x<s.mouthX))continue
      candidates.push({type:'channel',x,z,strength:volume})
    }
    for(const s of sim.tributaries||[])if(s.connected){
      candidates.push({type:'channel',x:s.mouthX,z:s.mouthZ,strength:s.outflow})
    }
  }

  function update(dt){
    const candidates=[],active=[]
    dams(candidates)
    channels(candidates)
    candidates.sort((a,b)=>b.strength-a.strength)
    for(const c of candidates){
      // Adjacent samples along the same crest identify just one dam.
      if(active.some(a=>a.type===c.type&&distance(a,c)<(c.type==='dam'?4.5:3.5)))continue
      const old=structures.findIndex(a=>a.type===c.type&&distance(a,c)<3)
      const prev=old<0?null:structures.splice(old,1)[0]
      const time=Math.min(holdTime,(prev?.time||0)+dt)
      active.push({...c,time,confirmed:time===holdTime||!!prev?.confirmed})
    }
    for(const a of structures){
      if(a.logs)continue
      a.time-=dt*2
      if(a.time>0&&!active.some(b=>a.type===b.type&&distance(a,b)<4.5))active.push(a)
    }
    structures=active
  }
  function state(){return {placed:placed.slice(),structures:structures.map(s=>({...s})),crossings:Array.from(crossings.values(),g=>({...g})),
    woodGauges:Array.from(woodGauges.values(),g=>({...g}))}}
  function restore(saved){
    if(saved?.placed?.length!==bed.length)throw Error('Missing creek works')
    placed.set(saved.placed)
    crossings.clear()
    for(const g of saved.crossings||[])crossings.set(g.i,{...g})
    wood.clear();woodGauges.clear()
    for(const g of saved.woodGauges||[])woodGauges.set(g.i,{...g})
    structures=(saved.structures||[]).map(s=>({...s}))
  }
  // Legacy saves may predate the material stack. A side channel can be
  // filled well below native grade, so retain its pre-construction datum.
  function crossingFill(i){
    const gauge=crossings.get(i)
    return gauge?Math.max(0,Math.min(placed[i],bed[i]-gauge.base)):0
  }
  return {crossingFill,update,place,placeCell,observeFill,setWood,state,restore,get structures(){return structures},
    get dams(){return structures.filter(a=>a.type==='dam'&&a.confirmed).length},
    get channels(){return structures.filter(a=>a.type==='channel'&&a.confirmed).length}}
}
