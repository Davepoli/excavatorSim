import {N,S} from './hydro.js'
import {timberSections} from './timberStress.js'

const {min,max,abs,round,hypot}=Math
const count=N*N,mid=(N-1)/2,area=S*S
const unit=v=>max(0,min(1,v))
const directions=[1,N,N+1,N-1]
const coord=k=>(k-mid)*S
const interval=2
// A season is 1,200 simulated seconds. Even the most exposed section needs
// more than an hour of continuous overload to reach full weakness.
const wearTime=5400

export function makeDamStability(h,timber){
  const {bed,water,flowX,flowZ,geology,original,erosion}=h
  // Only placed material is a possible barrier. Do not pipe water through
  // natural divides, bedrock, isolated sediment deposits or untouched banks.
  const fill=new Float32Array(count),allowance=new Float32Array(count).fill(-1)
  const rates=new Map(),earth=new Map(),wood=new Map()
  let pending=0,sections=[],transferred=0
  const model=h.stability={advance,state,restore,allowance,
    get sections(){return sections},get transferred(){return transferred}}

  // Find the toes of a cross-section at either side of a local high point.
  // Stop at a new ridge. Do not carry water across two successive dams.
  function toe(i,stride){
    for(let n=1;n<=7;n++){
      const k=i+n*stride
      if(bed[k]>bed[k-stride]+.035)return 0
      if(fill[k]<.06||fill[k]<fill[i]*.32&&bed[k]<bed[i]-.16)return k
    }
    return 0
  }
  function section(i){
    let best=null,quality=0
    for(const dir of directions){
      if(bed[i]<bed[i-dir]||bed[i]<=bed[i+dir])continue
      const a=toe(i,-dir),b=toe(i,dir)
      if(!a||!b)continue
      const s=bed[a]+water[a]>=bed[b]+water[b]?dir:-dir
      const up=s===dir?a:b,down=s===dir?b:a
      const high=bed[up]+water[up],low=bed[down]+water[down],head=high-low
      const base=max(bed[up],bed[down],bed[i]-fill[i])
      const wet=min(high,bed[i])-base
      if(water[up]<.055||head<.055||wet<.045||bed[i]-bed[down]<.09)continue
      // The shortest crossing with a sustained difference in water level
      // usually runs normal to the crest. Also sample oblique side creeks.
      const diagonal=dir!==N&&dir!==1
      const length=(down-up)/s*S*(diagonal?Math.SQRT2:1)
      const score=(min(head,wet)+.15*head)/length
      if(score<=quality)continue
      const qx=dir===N?0:(flowX[i-1]+flowX[i])*.5*(dir===N-1?-1:1)
      const qz=dir===1?0:(flowZ[i-N]+flowZ[i])*.5
      const flow=max(0,(qx+qz)*Math.sign(s)/(diagonal?Math.SQRT2:1))
      const overflow=water[i]>.004&&high>=bed[i]-.025?flow*S:0
      best={i,s,up,down,high,low,head,wet,length,overflow,crest:bed[i],
        x:coord(i%N),z:coord(Math.floor(i/N)),kind:'earth'}
      quality=score
    }
    return best
  }

  // Flow through the porous core is a small, head-limited transfer between
  // surface cells. Filtered suspended fines stay upstream. Outgoing volumes
  // are capped even where several samples share one upstream cell.
  function seep(p,q,dt){
    if(!dt)return q
    const {up,down}=p
    const before=water[up]
    const depth=min(before*.06,max(0,bed[up]+before-bed[down]-water[down])*.2,q*dt/area)
    water[up]=before-depth
    const sent=before-water[up]
    water[down]+=sent
    // Through a dam core is a subsurface exchange, separate from the
    // surface solver's over-crest flow and internal to a merged pool.
    const gauge=h.pond
    if(gauge&&gauge.mask[up]!==gauge.mask[down]){
      gauge.source(up,'seepage',sent)
      gauge.source(down,'springs',sent)
    }
    h.maxDepth=max(h.maxDepth,water[down])
    transferred+=sent*area
    return sent*area/dt
  }
  function protect(i,rate){
    rates.set(i,min(rate,rates.get(i)??Infinity))
  }
  // Bank ties carry the return flow at the ends of the crest. Ramp
  // ordinary scour back up over the adjacent 2.5 m, leaving the plunge
  // pool and distant river untouched. This limits wear, never discharge.
  function abutments(p,aperture){
    const scale=.000004+.000048*aperture
    for(let z=-5;z<=5;z++)for(let x=-5;x<=5;x++){
      const r2=z*z+x*x
      if(r2>25)continue
      const k=p.i+x+z*N
      if(h.initialWater[k]>.12&&fill[k]<.06)continue
      const fringe=unit((r2-9)/17)
      protect(k,scale+.000018*fringe*fringe)
    }
  }
  function stress(p,dt,scour){
    const {i,s,up,down,head,wet,length,overflow}=p
    // Resistances act in series. A packed clay core buried beneath fresh
    // fill still works. A compacted tread helps other soils more modestly.
    let resistance=0,seal=0,cover=0
    for(let j=up+s;j!==down;j+=s){
      const pack=unit(h.rutDepth[j]*9)
      const skin=geology?.seal[j]??0
      const permeability=geology?.intake[j]??1
      resistance+=1/max(.008,permeability*(1-.38*pack))
      seal=max(seal,skin,.32*pack)
      cover=max(cover,h.bankCover?.[j]??0)
    }
    const permeability=((down-up)/s-1)/resistance
    const porous=unit(permeability/3)
    const steep=unit((head/length-.10)*2.1)
    const exposed=unit(wet/.24)
    const support=unit(.84*seal+.38*cover)
    const ice=1-.80*(h.ice?.[up]||0)
    const prior=earth.get(i)??{sat:0,damage:0,height:bed[i]}
    // Added soil relieves local damage. Drying lowers saturation faster
    // than it heals the structure. Time before a save existed is never aged.
    const repair=unit((bed[i]-prior.height)/.16)
    const target=exposed*(1-.8*seal)
    const tau=target>prior.sat?580/(.48+porous):270
    const sat=prior.sat+(target-prior.sat)*(1-Math.exp(-dt/tau))
    const wash=unit((overflow-.017)/.145)
    const pressure=unit((head-.19)/.59)
    const internal=steep*pressure*sat*(.2+.8*porous)
    // A tight core limits piping much more than surface overflow.
    const load=unit((internal*(1-support)+wash*(.46+.33*steep+.4*sat)*(1-.68*support))*ice)
    const strain=unit((load-.18)/.82)
    const damage=unit(prior.damage*(1-.85*repair)+dt*(strain/wearTime-(load<.12?1/24000:0)))
    if(dt)earth.set(i,{sat,damage,height:bed[i]})
    const aperture=unit((damage-.38)/.62)**2
    const q=.000028*S*wet*permeability*head/length*(.2+.8*sat)*ice*(1+7*aperture)
    p.leak=seep(p,q,dt)
    p.saturation=sat;p.damage=damage;p.load=load;p.seal=seal
    // On intact fill, even a jet cutting at the normal scour cap can take
    // only a few mm per season. Remove that protection locally as a notch
    // develops. Nearby natural bed and the rest of the creek remain free.
    const budget=(.0000014+.000002*strain+.000095*aperture*load)*(1-.7*support)
    abutments(p,aperture)
    for(let j=up+s;j!==down;j+=s)protect(j,budget)
    if(!dt||!aperture||load<.2)return
    // Feed the removed material into the plume at the toe. Reuse the
    // regular scour routine for capacity, geology, mass balance and survey.
    const receiver=overflow>.01?i:down
    const cut=dt*.00012*aperture*load
    scour(i,receiver,cut,true)
    // Slumping starts at the wet edge of the opening, not all along a dam.
    const side=abs(s)===1?N:abs(s)===N?1:abs(s)===N+1?N-1:N+1
    for(const j of [i-side,i+side]){
      const drop=bed[j]-bed[i]
      if(fill[j]>.04&&drop>.085&&sat>.48)
        scour(j,receiver,cut*.54*unit((drop-.085)/.21)*(1-(geology?.seal[j]??0)),true)
    }
  }

  function scan(dt,scour){
    const active=new Set()
    sections=[]
    rates.clear()
    for(let i=0;i<count;i++){
      const raised=bed[i]-original[i]-erosion.change[i]
      fill[i]=max(raised,geology?.fill[i]??0)
      if(fill[i]<.065&&h.projects?.crossingFill&&bed[i]<original[i]-.03)
        fill[i]=max(fill[i],h.projects.crossingFill(i))
    }
    for(let i=7*N;i<count-7*N;i++){
      if(fill[i]<.085||i%N<7||i%N>=N-7)continue
      const p=section(i)
      if(p){active.add(i);sections.push(p)}
    }
    // Local ridges in single piles of spoil aren't necessarily dams. Require
    // another loaded section nearby or a former flowing channel beneath it.
    sections=sections.filter(({i})=>{
      if(h.initialWater[i]>.03)return true
      for(const d of directions)if(active.has(i-d)||active.has(i+d))return true
      active.delete(i)
      return false
    })
    for(const p of sections)stress(p,dt,scour)
    if(dt)for(const [i,v] of earth)if(!active.has(i)){
      v.sat*=Math.exp(-dt/270)
      v.damage=max(0,v.damage-dt/24000)
      if(fill[i]<.04||(!v.damage&&v.sat<.001))earth.delete(i)
    }
    if(timber)timberSections(h,timber,wood,sections,dt)
    for(const p of sections)p.rate=max(0,-erosion.rate[p.i])*60000
  }
  function advance(dt,scour){
    pending+=dt
    if(pending>=interval){
      scan(pending,scour)
      pending=0
    }
    allowance.fill(-1)
    for(const [i,rate] of rates)allowance[i]=rate*dt
  }
  function state(){
    return {pending,transferred,earth:Array.from(earth,([i,v])=>[i,{...v}]),
      wood:Array.from(wood,([id,v])=>[id,{...v}])}
  }
  function restore(saved){
    earth.clear();wood.clear()
    pending=saved?.pending??0;transferred=saved?.transferred??0
    for(const [i,v] of saved?.earth??[])earth.set(i,{...v})
    for(const [id,v] of saved?.wood??[])wood.set(id,{...v})
    scan(0)
  }
  return model
}
