import {N,S} from './hydro.js'
import {quarterYear,yearSeconds} from './calendar.js'

const {abs,min,max,hypot,round}=Math
const cell=(x,z)=>round(x/S)+(N-1)/2+N*(round(z/S)+(N-1)/2)
const distance=(p,q)=>hypot((p.mid??p.x)-q.x,p.z-q.z)
const family=id=>({id,home:null,candidate:null,cache:null,nextMeal:0,nextCut:0,work:-1,
  ready:0,shortage:0,lastBirth:-1,relocating:false})
export const lodgeLoads=12, helperAge=yearSeconds/2,adultAge=yearSeconds
export const populationLimit=10,cacheLimit=10,entranceMinimum=.24,scoutTime=108,woodForGrowth=12

// All timers use played seconds. A family retains its identity when its
// home becomes uninhabitable, so a move never duplicates workers or stores.
export function makeTerritories(h,timber,workers,dams,sticks){
  const families=[family(0)],ruins=[]
  let untilSurvey=18,elapsed=0,dirty=false
  const get=w=>families[w.family??0]
  const members=f=>workers.filter(w=>get(w)===f)
  const deep=(x,z)=>h.depth(x,z)
  const level=(x,z)=>h.ground(x,z)+deep(x,z)
  const flow=(x,z)=>{
    const i=cell(x,z)
    return hypot(h.flowX?.[i]||0,h.flowZ[i]||0)
  }
  const winter=()=>h.climate?.season==='Winter'
  // Use the very same checks for the family's decisions and the live inspector.
  function shelterRisk(p){
    if(!(deep(p.ex,p.ez)>=entranceMinimum))return 'shallow'
    if(!(deep(p.x,p.z)<.48))return 'flooded'
    if(!(abs(p.base-h.ground(p.x,p.z))<.32))return 'bank'
    if(!(flow(p.ex,p.ez)<.28))return 'current'
    return null
  }
  const safe=p=>!shelterRisk(p)
  function inspect(w){
    const f=get(w),p=f.home||f.candidate
    const stored=f.cache?.loads??0
    return {
      family:f.id,families:families.length,relocating:f.relocating,stored,
      winter:winter(),shortage:f.shortage,
      site:p?{x:p.x,z:p.z,depth:deep(p.ex,p.ez),risk:shelterRisk(p),
        confirmed:!!f.home,verified:p.verified??0,loads:p.loads,food:p.food}:null
    }
  }
  const habitable=p=>p&&p.loads>=lodgeLoads&&safe(p)
  const supply=(trees,x,z)=>{
    let loads=0
    for(const t of trees){
      if(abs(t.a.x-x)>17||abs(t.a.z-z)>17||hypot(t.a.x-x,t.a.z-z)>17)continue
      loads+=Math.round((1-t.harvest)*t.yield)
    }
    return loads
  }
  // Score quiet, sufficiently broad water, then look a metre toward the
  // bank for a seat. Search off-channel cuts as well as the original creek.
  function findPool(trees,from){
    let best,score=-Infinity
    for(let ez=-48;ez<=48;ez++)for(let ex=-48;ex<=48;ex++){
      const d=deep(ex,ez)
      if(d<.32||d>2.6||flow(ex,ez)>.38*d||h.iced?.(ex,ez))continue
      const spot={x:ex,z:ez}
      if(families.some(f=>(f.home||f.candidate)&&distance(f.home||f.candidate,spot)<24)||
         ruins.some(p=>distance(p,spot)<8))continue
      let wet=0
      for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)
        if(deep(ex+k,ez+j)>.18&&abs(level(ex+k,ez+j)-level(ex,ez))<.085)wet++
      if(wet<9)continue
      const food=supply(trees,ex,ez)
      if(food<lodgeLoads+3)continue
      for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]]){
        const x=ex+u,z=ez+v,base=h.ground(x,z)
        if(deep(x,z)>.2||flow(x,z)>.008||base>level(ex,ez)+.23||deep(ex+.5*u,ez+.5*v)<.08)continue
        const quality=wet*.12+min(.75,d)*3+min(80,food)*.023-flow(ex,ez)*3-distance(from,spot)*.027
        if(quality>score){best={x,z,ex,ez,base,loads:0,food,wet};score=quality}
      }
    }
    return best
  }

  // A low sill across the local flow, in either grid direction. Only use
  // running shallows with enough bank on both sides to seat the structure.
  function sill(f){
    const p=f.home
    let best,score=0
    for(let z=max(-47,p.z-19);z<=min(47,p.z+19);z+=S)
      for(let x=max(-47,p.x-19);x<=min(47,p.x+19);x+=S){
        const dist=hypot(x-p.ex,z-p.ez),d=deep(x,z)
        if(dist<2||dist>19||d<.022||d>.46||h.iced?.(x,z))continue
        const i=cell(x,z),qx=h.flowX?.[i]||0,qz=h.flowZ[i]||0,q=hypot(qx,qz)
        if(q<.002||q/d>1.8||dams.some(b=>distance(b,{x,z})<5))continue
        const acrossZ=abs(qx)>abs(qz),dir=Math.sign(acrossZ?qx:qz)
        const ux=acrossZ?-dir:0,uz=acrossZ?0:-dir
        const y=level(x,z),drop=level(p.ex,p.ez)-y
        if(drop<-.08||drop>1.1||level(x+ux,z+uz)<y-.04)continue
        const span=[{x,z}]
        let bank=Infinity
        for(const sign of [-1,1]){
          for(let k=S;k<=4;k+=S){
            const a=x+(acrossZ?0:k*sign),b=z+(acrossZ?k*sign:0)
            if(sign<0)span.unshift({x:a,z:b})
            else span.push({x:a,z:b})
            if(deep(a,b)<.015||k===4){bank=min(bank,h.ground(a,b));break}
          }
        }
        const crest=min(y+(f.shortage?.18:.12),bank+.075)
        if(crest<y+.045||span.length>p.food*.7)continue
        const value=(.17+min(.14,q)+max(0,.29-d))/(1+dist*.09+span.length*.13+abs(drop)*2)
        if(value>score){
          score=value
          best={x,z,span,crest,limit:crest+.11,ux,uz,loads:0,repairs:0,owner:f.id,complete:false}
        }
      }
    return best
  }
  function protectedCut(x,z,spoil=false){
    return abs(x)>49||abs(z)>49||h.iced?.(x,z)||h.frozen?.[cell(x,z)]>.16||
      (!spoil&&h.bed?.[cell(x,z)]-h.original?.[cell(x,z)]>.08)||dams.some(b=>distance(b,{x,z})<3||
      b.span?.some(a=>hypot(a.x-x,a.z-z)<1)||(!b.log&&!b.span&&abs(z-b.z)<1&&x>=b.left-1&&x<=b.right+1))
  }
  // Probe level banks toward a distant food source. Never cut a downhill
  // drain. Each visit removes one small mouthful and leaves a side berm.
  function planCanal(p,trees){
    const y=level(p.ex,p.ez)
    for(const t of trees){
      const dx=t.a.x-p.ex,dz=t.a.z-p.ez,r=hypot(dx,dz)
      if(r<6||r>16)continue
      const u=dx/r,v=dz/r
      const route=[]
      let prev={x:p.ex,z:p.ez}
      // Connect diagonal runs by a shared face, the same connectivity
      // used by the water solver.
      function append(x,z){
        prev={x,z}
        if(deep(x,z)>.11&&!route.length)return true
        if(protectedCut(x,z)||hypot(p.x-x,p.z-z)<1.2)return false
        if(h.ground(x,z)>y+.22||h.ground(x,z)<y-.14||protectedCut(x-v*.93,z+u*.93))return false
        route.push(prev)
        return true
      }
      for(let k=.5;k<min(r-.7,9);k+=S){
        const x=round((p.ex+k*u)/S)*S,z=round((p.ez+k*v)/S)*S
        if(x!==prev.x&&!append(x,prev.z))break
        if(z!==prev.z&&!append(x,z))break
      }
      if(route.length>=3&&distance(route.at(-1),t.a)<r*.55)
        return {route,u,v,tree:t.id,index:0,y,passes:0}
    }
  }
  function cut(f){
    const c=f.canal,p=c.route[c.index]
    const x=p.x-c.v*.93,z=p.z+c.u*.93
    const left=h.ground(p.x,p.z)-(c.y-.135)
    if(protectedCut(p.x,p.z)||protectedCut(x,z,true)||left>.39||!safe(f.home)||
       abs(level(f.home.ex,f.home.ez)-c.y)>.12){
      f.canal=null;return false
    }
    const q=left>.01?h.dig(p.x,p.z,.47,min(.016,left*S*S)):0
    if(q>0)h.drop(x,z,.74,q,h.lastSoil)
    c.passes++
    if(left<=.012||c.passes>=9){
      c.index++;c.passes=0
      if(c.index===c.route.length)c.done=true
    }
    return q>0
  }
  function abandon(f){
    ruins.push({...f.home,age:0})
    for(const d of dams)if(d.owner===f.id){d.abandoned=1;delete d.owner}
    for(const w of members(f)){
      if(['carry','weave','build'].includes(w.phase))w.spare=true
      Object.assign(w,{phase:'idle',task:-1,slotZ:null,log:null,patch:null,tree:null,
        lodge:false,storing:false,leisure:null,timer:2,route:null,restAt:0})
    }
    f.canal=null
    Object.assign(f,family(f.id),{relocating:true,lastBirth:f.lastBirth})
  }
  function decay(){
    for(const p of ruins)p.age+=18
    for(let i=ruins.length-1;i>=0;i--)if(ruins[i].age>3600)ruins.splice(i,1)
    for(const [i,d] of dams.entries())if(d.abandoned){
      d.abandoned+=18
      if(d.abandoned<900)continue
      const s=sticks.find(b=>b.site===i&&!b.removed)
      if(s){
        s.removed=true;d.loads=max(0,d.loads-1)
        // Slough only our own raised sill, never a player's log or later fill.
        if(d.span&&s.fill>0&&h.dig&&!h.iced?.(s.x,s.slotZ)){
          const bed=h.ground(s.x,s.slotZ)
          if(bed<=s.top+.01&&bed>s.before){
            const q=h.dig(s.x,s.slotZ,.49,min(s.fill,(bed-s.before)*S*S,.022))
            if(q>0){
              h.drop(s.x-d.ux*1.5,s.slotZ-d.uz*1.5,.9,q,h.lastSoil)
              dirty=true
            }
          }
        }
      }
      d.abandoned=630
    }
  }
  function grow(f,trees){
    const p=f.home,adults=members(f)
    const season=h.climate?.season,year=Math.floor((h.climate?.time??elapsed)/adultAge)
    if(season==='Spring'&&year!==f.lastBirth&&f.ready>=quarterYear&&
       adults.filter(w=>w.age==null||w.age>=adultAge).length>=2&&
       adults.length<min(5,2+Math.floor(p.food/18))&&workers.length<populationLimit){
      workers.push({family:f.id,age:0,side:adults.length%2?-1:1,x:p.ex,z:p.ez,
        angle:0,task:-1,phase:'kit',tree:null,timer:0,walking:false})
      f.lastBirth=year
    }
    // A mature pair leaves together. Reserve a separate catchment before
    // either animal leaves, and let both swim there in real simulation time.
    const grown=adults.filter(w=>w.age>=adultAge&&w.phase==='idle')
    if(grown.length<2||winter()||families.some(a=>!a.home))return
    const target=findPool(trees,p)
    if(!target)return
    const split=family(families.length)
    split.candidate={...target,verified:0};split.relocating=true
    families.push(split)
    grown.slice(0,2).forEach((w,i)=>{
      w.family=split.id;w.side=i?1:-1;delete w.age
      w.leisure=null;w.restAt=0;w.tree=null;w.phase='idle';w.timer=0
    })
  }
  function survey(){
    decay()
    const trees=[...timber.byId.values()].filter(t=>t.kind==='tree'&&!t.snag&&t.harvest<1&&
      (t.state==='loose'||(t.state==='rooted'&&t.radius<=.29&&t.species!=='pine')))
    for(const f of families.slice()){
      const group=members(f),p=f.home
      if(!p){
        if(!trees.length||winter()){f.candidate=null;continue}
        const c=f.candidate
        if(!c||!safe(c)||supply(trees,c.ex,c.ez)<lodgeLoads){
          f.candidate=null
          const pool=findPool(trees,group[0])
          f.candidate=pool?{...pool,verified:0}:null
        }else if(group.some(w=>distance(w,{x:c.ex,z:c.ez})<1.6)){
          c.verified+=18
          if(c.verified>=scoutTime){
            f.home=c;f.candidate=null;f.relocating=false;f.nextLodge=elapsed;f.nextPlan=elapsed+150
            f.nextCanal=elapsed+360
          }
        }
        continue
      }
      p.food=supply(trees,p.ex,p.ez)
      const water=safe(p)
      f.shortage=water&&(p.food||f.cache?.loads)?max(0,f.shortage-36):f.shortage+18
      if(f.shortage>=720){abandon(f);continue}
      if(!habitable(p)||p.food<woodForGrowth)f.ready=max(0,f.ready-18)
      else{
        f.ready+=18
        grow(f,trees)
      }
      if(winter()||!p.food)continue
      const builders=group.filter(w=>w.age==null||w.age>=helperAge).length
      // Extend the current network only as fast as there are workers,
      // wood and room. A falling entrance level raises repair priority.
      if(elapsed>=f.nextPlan&&(!water||p.loads>=lodgeLoads)){
        f.nextPlan=elapsed+(water?360:180)
        const tending=dams.filter(d=>d.owner===f.id&&!d.log)
        if(!tending.some(d=>!d.complete)&&tending.length<builders+Math.floor(p.food/45)){
          const plan=sill(f)
          if(plan)dams.push(plan)
        }
      }
      if(elapsed>=f.nextCanal&&habitable(p)&&!f.canal&&h.dig){
        f.nextCanal=elapsed+210
        f.canal=planCanal(p,trees)??null
        f.nextCutting=elapsed
      }
    }
  }
  function tick(dt){
    dirty=false;elapsed+=dt;untilSurvey-=dt
    for(const w of workers)if(w.age!=null)w.age+=dt
    for(const f of families){
      f.nextMeal=max(0,f.nextMeal-dt);f.nextCut=max(0,f.nextCut-dt)
    }
    if(untilSurvey<=0){untilSurvey+=18;survey()}
    return dirty
  }
  function state(){return structuredClone({families,ruins,untilSurvey,elapsed})}
  function restore(saved){
    const t=saved.territories
    if(t){
      const copy=structuredClone(t)
      families.splice(0,families.length,...copy.families)
      ruins.splice(0,ruins.length,...copy.ruins)
      untilSurvey=t.untilSurvey;elapsed=t.elapsed
    }else{
      families.splice(0,families.length,{...family(0),cache:saved.cache?{...saved.cache}:null,
        nextMeal:saved.nextMeal||0,nextCut:saved.nextCut||0})
      ruins.length=0;untilSurvey=18;elapsed=0
    }
  }
  return {tick,get,families,ruins,state,restore,cut,habitable,safe,inspect,get time(){return elapsed}}
}
