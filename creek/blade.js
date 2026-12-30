import {Vector3, MathUtils} from 'three'
import {blankSoil,fractions} from './geology.js'
import {N,S} from './hydro.js'

const {clamp}=MathUtils
const half=(N-1)/2,cell=S*S
const heights=[.24,0,-.125]
const liftSpeed=.46

// The windrow is ordinary terrain. Each strip of soil leaves the face of
// the moving edge and lands just ahead, where the next step can catch it.
// Raising the blade simply leaves that material in place.
export function makeGrader(sim,blade,root){
  const {bed,water,original,wet,rutDepth}=sim
  const left=new Vector3(),right=new Vector3()
  let mode=0,height=heights[0],resistance=0,grade=null
  const cut=[],fill=[]
  function sweep(distance,slope){
    const span=Math.hypot(right.x-left.x,right.z-left.z)
    const dx=(right.z-left.z)/span,dz=(left.x-right.x)/span
    const roll=(right.y-left.y)/span,mid=(left.y+right.y)*.5
    const x=(left.x+right.x)*.5-dx*distance*.5,z=(left.z+right.z)*.5-dz*distance*.5
    const k0=Math.round(x/S)+half,j0=Math.round(z/S)+half
    let n=0,m=0
    for(let j=Math.max(1,j0-5);j<=Math.min(N-2,j0+5);j++){
      for(let k=Math.max(1,k0-5);k<=Math.min(N-2,k0+5);k++){
        const px=(k-half)*S,pz=(j-half)*S
        const along=(px-x)*dx+(pz-z)*dz
        if(along<-.34||along>1.36)continue
        const side=(pz-z)*dx-(px-x)*dz,i=j*N+k
        const edge=mid+side*roll+(along-distance*.5)*slope
        if(along<=.28){
          const overlap=clamp(.5+(span*.5-Math.abs(side))/S,0,1)
          const depth=bed[i]-Math.max(edge,original[i]-4.4)
          if(overlap&&sim.iceActive&&bed[i]+water[i]>=edge)sim.iceSheet.fracture(i,dx*.62,dz*.62)
          if(overlap&&sim.climate?.pack&&bed[i]+sim.winterGround.local(i)*10>edge){
            sim.winterGround.push(i,dx,dz,distance*overlap)
          }
          if(mode===1&&overlap&&depth>-.055)sim.geology?.compact(i,distance*overlap*1.9)
          if(!overlap||depth<.0001)continue
          // Integrate over travel, not time spent touching the soil. Limit
          // the bite through a tall bank and taper at both blade corners.
          const advance=distance*overlap
          const shave=Math.min(depth*(1-Math.exp(-7*advance)),1.55*advance)*(sim.geology?.bite[i]??1)*(1-.70*(sim.frozen?.[i]||0))
          const c=cut[n]??={}
          c.i=i;c.side=side;c.shave=shave
          n++
        }else if(Math.abs(side)<span*.5+.7){
          const f=fill[m]??={}
          f.i=i;f.side=side;f.x=px;f.z=pz;f.add=0
          // Soil rides up the mouldboard and spills around the ends.
          // It drops into a low spot before it can build a taller ridge.
          const rise=clamp(bed[i]-edge,-.45,.65)
          f.bias=Math.exp(-5*(along-.56)**2-3.8*rise)
          m++
        }
      }
    }
    if(!n||!m)return 0
    const amounts=sim.geology?blankSoil():null
    let removed=0
    for(let a=0;a<n;a++){
      const {i,side,shave}=cut[a]
      let total=0
      for(let b=0;b<m;b++){
        const f=fill[b]
        f.weight=f.bias*Math.max(0,1-((f.side-side)/.91)**2)**2
        total+=f.weight
      }
      if(!total)continue
      const before=bed[i]
      bed[i]-=shave
      if(sim.iceActive)sim.iceSheet.fracture(i)
      sim.geology?.take(i,before,bed[i],amounts)
      const amount=before-bed[i]
      removed+=amount
      rutDepth[i]=Math.max(0,rutDepth[i]-amount)
      if(water[i]>.003)sim.turbidity[i]=1
      for(let b=0;b<m;b++)fill[b].add+=amount*fill[b].weight/total
    }
    if(!removed)return 0
    const mix=fractions(amounts)
    let balance=removed,peak=fill[0]
    for(let b=0;b<m;b++){
      const f=fill[b],i=f.i
      if(!f.add)continue
      if(f.add>peak.add)peak=f
      sim.projects?.observeFill(f.x,f.z,true)
      const before=bed[i]
      bed[i]+=f.add
      if(sim.iceActive)sim.iceSheet.fracture(i)
      if(sim.climate?.pack)sim.iceSheet.pack(i)
      f.before=before
      const gain=bed[i]-before
      balance-=gain
      rutDepth[i]=Math.max(0,rutDepth[i]-gain)
      if(water[i]>.003)sim.turbidity[i]=1
      sim.projects?.placeCell(i,gain)
    }
    // Return the rounding residue to the ridge, then use the same wet and
    // dry angle-of-repose limits as a bucket deposit. Water stays in the grid.
    bed[peak.i]+=balance
    if(sim.geology)for(let b=0;b<m;b++){
      const f=fill[b]
      if(f.add)sim.geology.place(f.i,f.before,bed[f.i],mix)
    }
    sim._slump(k0-4,k0+4,j0-4,j0+4)
    return removed*cell
  }
  function set(value){
    if(!Number.isInteger(value)||value<0||value>=heights.length)return
    if(value!==mode)grade=null
    mode=value
  }
  function restore(saved){
    mode=0
    set(saved?.mode)
    height=clamp(saved?.height??heights[mode],-.16,.25)
    grade=saved?.grade?{...saved.grade}:null
    resistance=0
    blade.setHeight(height)
  }
  function step(dt,travel,motion){
    // Hold the starting grade over short bumps. The linkage compensates
    // for the tracks riding over freshly disturbed soil, within its actual
    // travel. On a longer change of slope the reference follows the carrier.
    const slope=Math.tan(root.rotation.z)
    // Transport is forward only. Reversing or lining up in a new direction
    // starts a fresh pass, while a brief stop keeps the previous setting.
    if(travel<0||!mode||(!travel&&motion.turn))grade=null
    let target=heights[mode]
    if(mode&&(travel>0||grade)){
      const base=root.position.y+1.88*Math.sin(root.rotation.z)
      grade??={level:base-travel*slope,slope}
      grade.level+=travel*grade.slope
      grade.slope+=(slope-grade.slope)*(1-Math.exp(-travel/4))
      grade.level=clamp(grade.level,base-.17,base+.24)
      target=clamp(target+grade.level-base,-.16,.25)
    }
    const delta=clamp(target-height,-dt*liftSpeed,dt*liftSpeed)
    height+=delta
    if(delta)blade.setHeight(height)
    motion.hydraulic=Math.max(motion.hydraulic,dt?Math.abs(delta)/(dt*liftSpeed):0)
    motion.blade=motion.bladeWet=0
    let volume=0
    if(mode&&travel>0&&dt>0){
      blade.left.getWorldPosition(left)
      blade.right.getWorldPosition(right)
      motion.bladeX=(left.x+right.x)*.5
      motion.bladeZ=(left.z+right.z)*.5
      volume=sweep(travel,grade.slope)
      motion.blade=Math.min(1,volume/(.86*dt))
      const k=Math.round(motion.bladeX/S)+half,j=Math.round(motion.bladeZ/S)+half
      motion.bladeWet=clamp(Math.max(wet[j*N+k],water[j*N+k]*10),0,1)
    }
    resistance+=(motion.blade-resistance)*(1-Math.exp(-dt*7))
    return volume
  }
  return {set,step,restore,state:()=>({mode,height,grade:grade&&{...grade}}),get mode(){return mode},
    get speedFactor(){return mode?(mode===1?.84:.74)*(1-.5*resistance):1}}
}
