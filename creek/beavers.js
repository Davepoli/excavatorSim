import {makeTerritories,lodgeLoads,helperAge,cacheLimit} from './territories.js'
import { N, S, channel } from './hydro.js'

const {abs,min,max,hypot,cos,sin,atan2,round} = Math
const snap=x=>round(x/S)*S
const cell=(x,z)=>round(x/S)+(N-1)/2+N*(round(z/S)+(N-1)/2)
const clamp=(x,lo,hi)=>max(lo,min(hi,x))
const copy=items=>items.map(item=>({...item}))

// The colony builds new crests across the stream or weaves branches into
// live openings in a player's timber. Water responds to the new obstacles.
export function makeColony(hydro,timber,sticks) {
  const dams=[]
  if(timber)timber.beaverBrush=sticks
  const workers=[-1,1].map(side=>({
    side,x:channel(-20)+side*.84,z:-20,angle:Math.PI/2,
    task:-1,phase:'idle',tree:null,timer:0,walking:false
  }))
  const depth=(x,z)=>hydro.depth(x,z)
  const ground=(x,z)=>hydro.ground(x,z)
  const level=(x,z)=>ground(x,z)+depth(x,z)
  const flow=(x,z)=>abs(hydro.flowZ[cell(x,z)]||0)
  const territory=makeTerritories(hydro,timber,workers,dams,sticks)
  const {families}=territory
  let scan=0,work=-1
  const winter=()=>hydro.climate?.season==='Winter'
  // One worker brings fresh crown cuttings to a nearby pool. These are
  // actual forage trips, using the same wood inventory as dam builders.
  function stock(w,other){
    const f=territory.get(w),p=f.home
    if(w.side>0||f.nextCut>0||hydro.climate?.season!=='Autumn'||f.cache?.loads>=cacheLimit)return false
    if(workers.some(a=>a.storing&&territory.get(a)===f))return false
    f.nextCut=24
    if(p&&territory.safe(p)&&!f.cache?.loads)f.cache={x:p.ex,z:p.ez,loads:0}
    if(!f.cache||depth(f.cache.x,f.cache.z)<.12){
      let best=.18
      f.cache=null
      for(let j=-10;j<=10;j++)for(let k=-10;k<=10;k++){
        const x=snap(w.x)+k*S,z=snap(w.z)+j*S
        if(max(abs(x),abs(z))>49)continue
        const score=depth(x,z)-flow(x,z)*.14-.008*hypot(j,k)
        if(score>best){best=score;f.cache={x,z,loads:0}}
      }
    }
    if(!f.cache)return false
    w.slot=f.cache.x;w.slotZ=f.cache.z
    const tree=source(w,other)
    if(!tree){w.slotZ=null;return false}
    w.storing=true;w.leisure=null;w.tree=tree.id;w.phase='forage';w.chase=0
    return true
  }

  // A barrier may contain several loose trunks. Keep their live surveys
  // outside the save and group nearby parallel pieces into one job.
  const sites=new Map()
  let surveyed=false
  function sameBarrier(d,s){
    const dx=d.x-s.x,dz=d.z-s.z
    return abs(dx*cos(d.angle)-dz*sin(d.angle))<2.35 &&
      abs(dx*sin(d.angle)+dz*cos(d.angle))<1.05 &&
      (abs(sin(d.angle-s.angle))<.47 || hypot(dx,dz)<1)
  }
  function refreshSites(){
    surveyed=true
    if(!timber.damSites)return
    sites.clear()
    for(const s of timber.damSites()){
      const log=timber.byId.get(s.id)
      if(log && (log.state!=='loose' || max(log.va?.length()||0,log.vb?.length()||0)>.28))continue
      sites.set(s.id,s)
    }
    // Keep an old bundle if it is still wedged against another trunk.
    // A displaced support must never tow a patch across the valley.
    for(const s of sticks){
      if(!s.packed||s.removed)continue
      const log=sites.get(s.log)
      if(log && hypot(log.x-s.anchorX,log.z-s.anchorZ)<.64 &&
        abs(sin(log.angle-s.axis))<.39 && ground(s.x,s.z)>=s.peak-.29)continue
      const next=sites.get(timber.brushSupport?.(s.x,s.y,s.z))
      if(next && ground(s.x,s.z)>=s.peak-.29){
        s.log=next.id;s.anchorX=next.x;s.anchorZ=next.z;s.axis=next.angle
      }else s.removed=true
    }
    for(const [i,d] of dams.entries())if(d.log){
      d.loads=sticks.filter(s=>s.packed&&!s.removed&&s.site===i).length
    }
  }
  function opening(d,other,near){
    const owner=families[d.owner]
    // The founding pair has a small work radius. A settled family can
    // revisit as many supported openings as it can supply.
    if(!owner?.home&&d.loads>=14)return
    let best,priority=-1
    for(const s of sites.values()){
      if(!sameBarrier(d,s))continue
      for(const gap of s.gaps){
        const {x,z,need}=gap
        if(!(need>0))continue
        if(other&&workers.some(w=>w!==near&&w.log&&w.patch==null&&hypot(w.slot-x,w.slotZ-z)<.46))continue
        let layers=0
        for(const b of sticks)if(b.packed&&!b.removed&&hypot(b.x-x,b.z-z)<.46)layers++
        if(layers>=(need<.075?1:3))continue
        // Keep a reservation through small shifts in a floating support.
        // Otherwise compare the leaks across the entire pile.
        if(near && hypot(near.slot-x,near.slotZ-z)<.46)return {gap,s}
        const score=gap.priority??need
        if(score>priority){priority=score;best={gap,s}}
      }
    }
    return best
  }
  function reserve(w,other,d,refresh=false){
    const found=opening(d,other,refresh?w:null)
    if(!found)return false
    const {gap,s}=found
    w.slot=gap.x;w.slotZ=gap.z;w.slotY=gap.y;w.log=s.id
    w.need=gap.need;w.upX=gap.upX;w.upZ=gap.upZ;w.axis=s.angle
    return true
  }
  function adopt(){
    refreshSites()
    // A dry or already closed log barrier needs no construction. Reopen
    // the same job when a later flood exposes a fresh jet through it.
    for(const site of sites.values()){
      if(winter()||!site.gaps.length||dams.some(d=>d.log&&sameBarrier(d,site)))continue
      dams.push({log:site.id,x:site.x,z:site.z,angle:site.angle,loads:0,repairs:0,complete:false})
    }
    let best=-1
    for(const [i,d] of dams.entries())if(d.log){
      const open=opening(d)
      if(open&&d.complete&&d.loads)d.repairs++
      d.complete=!open
      if(d.pause>0){d.pause--;continue}
      if(open && (best<0 || work===i))best=i
    }
    return best
  }

  function survey(z){
    // Find the active thalweg, including any diversion the player has dug.
    const center=snap(channel(z))
    let mid=center,peak=0
    for(let x=center-6;x<=center+6;x+=S){
      const q=flow(x,z)
      if(q>peak && depth(x,z)>.065){mid=x;peak=q}
    }
    if(peak<.018 || depth(mid,z)>1.57)return
    const upstream=hydro.flowZ[cell(mid,z)]>0?-1:1
    const water=level(mid,z)
    let left=mid,right=mid
    while(left>mid-6 && depth(left-S,z)>.045)left-=S
    while(right<mid+6 && depth(right+S,z)>.045)right+=S
    const span=right-left+S
    if(span<1 || span>8.5)return
    let discharge=0,fill=0,storage=0
    const target=water+.205
    for(let x=left;x<=right;x+=S){
      discharge+=flow(x,z)*S
      fill+=max(0,target-ground(x,z))*S
    }
    if(discharge<.08)return
    // Value broad low upstream benches that could be inundated, with a
    // penalty for deep, wide sections requiring many more branch loads.
    for(let dz=2;dz<=10;dz+=2){
      const up=z+upstream*dz
      for(let x=mid-7;x<=mid+7;x++){
        storage+=clamp(target-level(x,up),0,.205)
      }
    }
    const proximity=1/(1+abs(z+13)*.045)
    const drop=clamp(level(mid,z+upstream*1.5)-water,0,.22)
    const score=(.8+min(discharge,2)+2*drop)*(.85+.09*storage)*(.65+.9*proximity)/
      (1+.42*fill+.17*span)
    return {z,left:left-S,right:right+S,mid,upstream,crest:target,limit:target+.23,score,
      complete:false,loads:0,repairs:0}
  }
  function newDam(){
    let best
    for(let z=-30;z<=30;z+=1.5){
      if(abs(z)<4.5 || dams.some(d=>!d.log&&abs(z-d.z)<10))continue
      const candidate=survey(z)
      if(candidate&&dams.some(d=>d.log&&d.loads&&hypot(d.x-candidate.mid,d.z-z)<4.5))continue
      if(candidate && (!best || candidate.score>best.score))best=candidate
    }
    if(best){dams.push(best);return dams.length-1}
    return -1
  }
  function inspect(d){
    if(d.span){
      const leaking=d.span.some(p=>depth(p.x,p.z)>.02&&d.crest-ground(p.x,p.z)>.09)
      if(leaking&&d.complete){d.repairs++;d.complete=false}
      if(d.complete&&d.crest<d.limit&&families[d.owner]?.shortage>36&&
         depth(d.x,d.z)>.045){
        d.crest=d.limit;d.complete=false;d.repairs++
      }
      return leaking?1:0
    }
    // Height and flow are resampled after a breach. New overtopping earns
    // one more course, bounded by the local banks and original site level.
    let pool=-Infinity,leak=0,gap=0
    for(let x=d.left;x<=d.right;x+=S){
      const y=ground(x,d.z),up=d.z+d.upstream*1.5
      if(depth(x,up)>.04)pool=max(pool,level(x,up))
      if(depth(x,d.z)>.045){
        gap=max(gap,d.crest-y)
        leak+=flow(x,d.z)*S
      }
    }
    if(gap>.125){
      if(d.complete)d.repairs++
      d.complete=false
      return gap+min(leak,1)
    }
    if(!d.complete)return 0
    for(const dir of [-1,1]){
      const x=(dir<0?d.left:d.right)+dir*S
      if(abs(x-d.mid)<5 && depth(x,d.z)>.085 && flow(x,d.z)>.05){
        if(dir<0)d.left=x
        else d.right=x
        d.complete=false
      }
    }
    if(d.complete && pool>d.crest-.04 && leak>.085 && d.crest<d.limit-.02){
      d.crest=min(d.limit,d.crest+.125)
      d.complete=false
    }
    return 0
  }
  function chooseWork(){
    const player=adopt()
    if(families.some(f=>f.home||f.relocating)){
      for(const f of families)f.work=-1
      for(const [i,d] of dams.entries()){
        const x=d.mid??d.x
        // The closest household tends a dam. Keep existing repairs
        // local even if a different family is available across the valley.
        let owner,dist=25
        for(const f of families)if(f.home){
          const r=hypot(f.home.x-x,f.home.z-d.z)
          if(r<dist){owner=f;dist=r}
        }
        if(!owner)continue
        d.owner=owner.id;d.abandoned=0
        if(!d.log)inspect(d)
        if(d.complete||d.pause>0)continue
        const urgency=(d.log?4:0)+(d.repairs?2:0)+(d.span&&owner.shortage?3:0)-dist/30
        if(owner.work<0||urgency>owner.priority){owner.work=i;owner.priority=urgency}
      }
      work=families[0].work
      return
    }
    if(player>=0){work=player;return}
    // Return to damaged crests before opening a fresh site. Complete the
    // current structure before moving upstream or downstream.
    let priority=0
    for(let i=0;i<dams.length;i++){
      const d=dams[i],wasComplete=d.complete
      if(d.log)continue
      const need=inspect(d)
      if(wasComplete && need>priority){work=i;priority=need}
    }
    if(work<0 || dams[work].log || dams[work].complete)work=dams.findIndex(d=>!d.log&&!d.complete)
    if(!winter() && work<0 && dams.filter(d=>!d.log).length<4)work=newDam()
  }
  function task(w,other){
    const f=territory.get(w)
    const site=f.home?f.work:work
    if(site<0 || dams[site].complete)return false
    const d=dams[site]
    if(winter()&&(!d.loads||!d.repairs||hydro.iced?.(d.mid??d.x,d.z)))return false
    if(d.log){
      if(!reserve(w,other,d))return false
      w.task=site
      return true
    }
    if(d.span){
      let best,gap=.065,needed=false
      for(const {x,z} of d.span){
        const missing=d.crest-ground(x,z)
        if(missing<.065)continue
        needed=true
        if(missing>=gap&&!workers.some(a=>a.task===site&&a.slot===x&&a.slotZ===z)){
          best={x,z};gap=missing
        }
      }
      if(!needed)d.complete=true
      if(!best)return false
      w.task=site;w.slot=best.x;w.slotZ=best.z
      return true
    }
    let needed=false
    // Step both abutments toward the channel, one course at a time.
    // Prefer the low points if the central span has already closed.
    let best=Infinity,at
    for(let x=d.left;x<=d.right;x+=S){
      const missing=d.crest-ground(x,d.z)
      if(missing<.065)continue
      needed=true
      if(workers.some(a=>a.task===site&&a.slot===x))continue
      const progress=w.side<0?x-d.left:d.right-x
      const score=progress*(d.loads<10?.41:.10)-missing*(d.loads<10?.17:.88)
      if(score<best){best=score;at=x}
    }
    if(!needed){d.complete=true;scan=min(scan,1)}
    if(at===undefined)return false
    w.slot=at;w.task=site
    return true
  }
  function approach(w,x,z,stop,dt){
    const dx=x-w.x,dz=z-w.z,d=hypot(dx,dz)
    if(d>.001)w.angle=atan2(dz,dx)
    const step=min(max(0,d-stop),dt*(depth(w.x,w.z)>.12?1.83:1.04))
    if(step>0){w.x+=dx*step/d;w.z+=dz*step/d;w.walking=true}
    return d-step<=stop+.005
  }
  // Between jobs, alternate short swims with browsing and resting near the
  // last worksite. Work polling continues independently of these pauses.
  function downtime(w,other,dt){
    if(!w.leisure){
      w.homeX=w.x;w.homeZ=w.z;w.rest=0
    }
    if(w.rest>0){
      w.rest-=dt
      return
    }
    if(w.leisure!=='roam'){
      const visit=w.visits=(w.visits||0)+1
      const seekBank=visit%2===(w.side>0?1:0)
      let best=-Infinity
      for(let j=0;j<28;j++){
        const a=j*2.4+visit*1.53+w.side,r=1.5+(j%7)*.7
        const x=snap(w.homeX+cos(a)*r),z=snap(w.homeZ+sin(a)*r)
        const dist=hypot(x-w.x,z-w.z)
        if(max(abs(x),abs(z))>(N-1)*S/2-2 || dist<1.6 || hypot(x-other.x,z-other.z)<1.2)continue
        const d=depth(x,z), wet=d>.11
        const shore=!wet && max(depth(x+1,z),depth(x-1,z),depth(x,z+1),depth(x,z-1))>.09
        const current=wet?flow(x,z)/d:0
        const score=(shore?3:wet?2.8-current:0)+(seekBank===shore?1.4:0)
          -.13*dist-.8*abs(level(x,z)-level(w.x,w.z))+.39*sin(visit+j*3.1)
        if(score>best){best=score;w.toX=x;w.toZ=z}
      }
      if(best===-Infinity){w.leisure='rest';w.rest=3;return}
      w.leisure='roam'
    }
    if(approach(w,w.toX,w.toZ,.08,dt*.57)){
      w.leisure=depth(w.x,w.z)>.11?'rest':'browse'
      w.rest=7+3*sin(w.visits*1.84+w.side)
    }
  }
  // The crown is a shared resource on the actual timber body, including
  // trees uprooted by flooding or moved into reach by the player.
  function trimPoint(tree){
    const used=round(tree.harvest*tree.yield)
    return .70-.45*clamp(used/max(1,tree.yield-1),0,1)
  }
  function nearby(w,tree){
    const t=tree.state==='loose'?trimPoint(tree):0
    const x=tree.a.x+(tree.b.x-tree.a.x)*t,z=tree.a.z+(tree.b.z-tree.a.z)*t
    if(max(abs(x),abs(z))>(N-1)*S/2-2 || w.avoid===tree.id)return Infinity
    const dist=hypot(w.slot-x,(w.slotZ??dams[w.task].z)-z)
    return dist<=(tree.harvest>0?24:18)?dist:Infinity
  }
  function fallen(w){
    let best,score=Infinity
    for(const t of timber.byId.values()){
      if(t.kind!=='tree' || t.snag || (t.state!=='loose' && t.state!=='falling') || t.harvest>=1)continue
      const cost=nearby(w,t)-(t.harvest>0?12:0)-(w.tree===t.id?2:0)
      if(cost<score){score=cost;best=t}
    }
    return best
  }
  function source(w,other){
    const stock=fallen(w)
    if(stock)return stock
    const canal=territory.get(w).canal
    if(canal?.done){
      const tree=timber.byId.get(canal.tree)
      if(tree?.state==='rooted'&&!tree.snag&&nearby(w,tree)<Infinity)return tree
    }
    // A single felling usually supplies both workers for several trips.
    // Wait for that cut rather than each starting on its own bank.
    for(const a of workers)if(w!==a&&a.phase!=='idle'){
      const partner=timber.byId.get(a.tree)
      if(partner?.state==='rooted'&&!partner.snag&&nearby(w,partner)<Infinity)return partner
    }
    // A side stream can be well outside the main channel's forage strip.
    // Look for a small riparian tree along that tributary first.
    if(w.log||w.lodge||territory.get(w).home){
      let nearbyTree,score=Infinity
      for(const t of timber.byId.values()){
        if(t.kind!=='tree'||t.snag||t.state!=='rooted'||t.radius>.29||t.species==='pine')continue
        const cost=nearby(w,t)+t.radius*18+(t.species==='forage'?0:4)
        if(cost<score){nearbyTree=t;score=cost}
      }
      if(nearbyTree)return nearbyTree
    }
    const z=w.slotZ??dams[w.task].z
    let tree=timber.beaverTree(w.side,z)
    if(!tree || abs(tree.a.z-z)>7){
      const across=timber.beaverTree(-w.side,z)
      if(across && (!tree || abs(across.a.z-z)+4<abs(tree.a.z-z)))tree=across
    }
    if(tree && nearby(w,tree)<Infinity)return tree
  }
  function idle(w,timer){
    w.phase='idle';w.task=-1;w.timer=timer;w.chase=0
    w.storing=false;w.lodge=false;w.slotZ=null;w.route=null
    if(territory.get(w).home)w.timer+=4
    if(w.log){
      w.log=null;w.slotZ=w.slotY=null
      w.patch=null
    }
  }
  function place(w){
    const d=dams[w.task],x=w.slot,z=w.slotZ??d.z
    const missing=d.crest-ground(x,z)
    // Place a real bundle even if a neighbouring pile slumped into this gap
    // in transit. There's no need for additional silt on a sealed section.
    const before=ground(x,z)
    let fill=0
    if(missing>.04){
      if(d.span){
        // Move mud from the wet upstream bed. Only the delivered wood
        // volume is new to the heightfield.
        const u=x+d.ux*1.65,v=z+d.uz*1.65
        const want=clamp(missing*.3,.015,.066)
        const mud=depth(u,v)>.04&&!hydro.iced?.(u,v)?hydro.dig?.(u,v,.68,want*.65)||0:0
        fill=hydro.drop(x,z,.66,want*.35+mud,mud?hydro.lastSoil:null)
      }else hydro.drop(x,z,.94,clamp(missing*.83,.084,.269))
    }
    const tier=d.loads%2
    let stick=sticks.find(s=>s.x===x && s.site===w.task && s.tier===tier && (!d.span||s.slotZ===z))
    if(!stick){
      stick={x,site:w.task,tier,slotZ:z}
      sticks.push(stick)
    }
    if(d.span&&fill>0)Object.assign(stick,{fill,before,top:ground(x,z)})
    const jitter=sin(d.loads*13.47+z)
    Object.assign(stick,{z:z+(d.ux?0:tier?.172:-.167),a:(d.ux?Math.PI/2:0)+.36*jitter+(tier?.21:-.21),
      size:.96+.18*jitter,rise:.082+.042*tier,peak:ground(x,z),removed:false})
    d.loads++
    idle(w,.52)
    return missing>.04
  }
  // Use the wet bed immediately upstream of the brush, never the material
  // at the foot of the sill. The flow may be oblique in a side channel.
  function mudSource(w,site){
    if(!hydro.dig)return false
    const u=w.upX??sin(site.angle),v=w.upZ??cos(site.angle)
    for(const reach of [1.32,1.8,2.3])for(const offset of [0,.62*w.side,-.62*w.side]){
      const x=w.slot+u*reach+v*offset,z=w.slotZ+v*reach-u*offset
      if(max(abs(x),abs(z))>(N-1)*S/2-1 || depth(x,z)<.034)continue
      w.mudX=x;w.mudZ=z
      return true
    }
    return false
  }
  function patch(w,other,d,dt){
    if(w.phase==='carry'||w.phase==='weave'){
      if(w.phase==='carry' && !approach(w,w.slot,w.slotZ,.44,dt))return
      if(w.phase==='weave' && (w.timer-=dt)>0)return
      // Check again at the actual delivery. A player may have filled the
      // original gap, or removed the entire trunk, during the round trip.
      refreshSites()
      if(!reserve(w,other,d,true)){
        w.spare=true
        idle(w,.3);scan=min(scan,.5)
        return
      }
      if(hypot(w.x-w.slot,w.z-w.slotZ)>.53){w.phase='carry';return}
      if(w.phase!=='weave'){w.phase='weave';w.timer=1.65;return}
      const site=sites.get(w.log),jitter=sin(13.47*d.loads+w.slotZ)
      const x=w.slot,z=w.slotZ
      const bundle={packed:true,log:w.log,site:w.task,anchorX:site.x,anchorZ:site.z,axis:site.angle,
        x,y:w.slotY,z,a:site.angle+.15*jitter+(d.loads%2?.17:-.17),size:.96+.13*jitter,
        peak:ground(x,z),removed:false}
      // Reuse a washed-out bundle's record, retaining stable indices for
      // mud runs in progress and keeping the render buffer bounded.
      let index=sticks.findIndex(s=>s.packed&&s.removed)
      if(index<0)index=sticks.length
      sticks[index]=bundle
      d.loads++
      if(mudSource(w,site)){
        w.phase='fetchMud';w.patch=index
      }else idle(w,.5)
      return true
    }
    const bundle=sticks[w.patch]
    if(!bundle||bundle.removed||bundle.x!==w.slot||bundle.z!==w.slotZ){idle(w,.3);return}
    if(w.phase==='fetchMud'){
      if(approach(w,w.mudX,w.mudZ,.22,dt)){w.phase='scoopMud';w.timer=1.25}
    }else if(w.phase==='scoopMud'){
      if((w.timer-=dt)<=0)w.phase='carryMud'
    }else if(w.phase==='carryMud'){
      if(approach(w,w.slot,w.slotZ,.42,dt)){w.phase='pack';w.timer=1.64}
    }else if(w.phase==='pack' && (w.timer-=dt)<=0){
      refreshSites()
      // Commit both sides of this small transfer together, so pausing or
      // losing the supporting logs cannot duplicate or delete sediment.
      if(!bundle.removed && depth(w.mudX,w.mudZ)>.018){
        const q=hydro.dig(w.mudX,w.mudZ,.61,clamp(w.need*.24,.022,.064))
        if(q>0){
          hydro.drop(w.slot,w.slotZ,.55,q,hydro.lastSoil)
          bundle.mud=q
          bundle.peak=ground(w.slot,w.slotZ)
        }
      }
      idle(w,.55);scan=min(scan,.75)
      return !!bundle.mud
    }
  }
  function gather(w,other,tree,dt){
    w.cutAt=trimPoint(tree)
    const dx=tree.b.x-tree.a.x,dz=tree.b.z-tree.a.z
    const x=tree.a.x+dx*w.cutAt,z=tree.a.z+dz*w.cutAt
    // Face the wood from opposite sides, so the pair can work a single
    // crown without standing on each other or taking the same branch.
    const angle=atan2(dz,dx)+w.side*Math.PI/2,stand=.49+tree.radius*.57
    const tx=x+stand*cos(angle),tz=z+stand*sin(angle)
    if(!w.chase)w.chase=6+1.5*hypot(w.x-tx,w.z-tz)
    const reached=approach(w,tx,tz,.025,dt)
    if(!reached && hypot(w.x-tx,w.z-tz)>.22){
      w.phase='gather'
      w.chase-=dt
      if(w.chase<=0){
        // A fast current can tow the log away faster than a beaver swims.
        w.avoid=tree.id;w.cooldown=18
        idle(w,.25)
      }
      return
    }
    w.angle=atan2(z-w.z,x-w.x)
    if(workers.some(a=>a!==w&&a.tree===tree.id&&a.phase==='trim')){w.phase='gather';return}
    if(w.phase!=='trim'){w.phase='trim';w.timer=1.28}
    w.timer-=dt
    if(w.timer>0)return
    if(timber.takeBranch(tree)){
      w.phase='carry'
      const c=territory.get(w).canal
      if(c?.tree===tree.id&&c.index>0)w.route=c.index-1
    }
    else idle(w,.25)
  }
  // A disturbance interrupts travel and bites without paying for a second
  // load. The work phase and the carried material are retained on retreat.
  function retreat(w,f,threats,dt){
    const threat=threats.find(t=>hypot(w.x-t.x,w.z-t.z)<t.radius)
    if(threat){
      w.alarm=9
      let best=-Infinity
      for(let j=0;j<20;j++){
        const a=j*2.4,r=3+j%5,x=w.x+r*cos(a),z=w.z+r*sin(a)
        if(max(abs(x),abs(z))>50)continue
        const score=hypot(x-threat.x,z-threat.z)+min(.55,depth(x,z))*14-
          (f.home?.12*hypot(x-f.home.ex,z-f.home.ez):0)
        if(score>best){best=score;w.escapeX=x;w.escapeZ=z}
      }
    }
    if(!w.alarm)return false
    w.alarm=max(0,w.alarm-dt)
    approach(w,w.escapeX,w.escapeZ,.2,dt*1.35)
    return true
  }
  function homeJob(w,other,f,dt){
    const p=f.home,c=f.candidate,now=territory.time
    if(!p){
      if(c&&(f.relocating||w.side<0)){
        w.leisure=f.relocating?'migrate':'scout'
        approach(w,c.ex+w.side*.28,c.ez,.14,dt*.7)
        return true
      }
      if(w.leisure==='migrate'||w.leisure==='scout')w.leisure=null
      if(f.relocating){downtime(w,other,dt);return true}
      return false
    }
    if(w.leisure==='migrate'||w.leisure==='scout')w.leisure=null
    if(w.phase==='den'){
      if(!territory.safe(p)){idle(w,2);return true}
      const u=p.x-p.ex,v=p.z-p.ez
      if(approach(w,p.ex-v*w.side*.22,p.ez+u*w.side*.22,.08,dt)){
        w.angle=atan2(v,u)
        if((w.timer-=dt)<=0)idle(w,0)
      }
      return true
    }
    if(now>=(w.restAt??0)&&territory.habitable(p)&&!f.shortage){
      w.phase='den';w.timer=24;w.restAt=now+134;w.leisure=null
      return true
    }
    if(winter()||!territory.safe(p))return false
    if(p.loads<lodgeLoads&&now>=f.nextLodge&&!workers.some(a=>a.lodge&&territory.get(a)===f)){
      w.slot=p.x;w.slotZ=p.z;w.lodge=true;w.leisure=null
      const t=w.spare?null:source(w,other)
      f.nextLodge=now+18
      if(t||w.spare){
        if(t){w.phase='forage';w.tree=t.id;w.chase=0}
        else{w.phase='carry';w.spare=false}
        return true
      }
      w.lodge=false;w.slotZ=null
    }
    const cwork=f.canal
    if(cwork&&!cwork.done&&now>=f.nextCutting&&
       !workers.some(a=>a.phase==='canal'&&territory.get(a)===f)){
      w.phase='canal';w.leisure=null;w.timer=4
      return true
    }
    return false
  }
  function lodge(w,f,dt){
    const p=f.home
    if(!territory.safe(p)||winter()){
      w.spare=true;idle(w,4);return
    }
    if(!approach(w,p.ex,p.ez,.08,dt))return
    if(w.phase==='carry'){w.phase='build';w.timer=4}
    w.angle=atan2(p.z-w.z,p.x-w.x)
    if((w.timer-=dt)>0)return
    p.loads++
    f.nextLodge=territory.time+23
    idle(w,3)
    // Pack the bank facing the lodge. Take the mud and place it in
    // one transaction, without filling the submerged approach.
    if(p.loads%3===0&&hydro.dig&&!hydro.iced?.(p.ex,p.ez)){
      const q=hydro.dig(p.ex,p.ez,.58,.021)
      if(q>0){
        const before=ground(p.x,p.z)
        hydro.drop(p.x,p.z,.8,q,hydro.lastSoil)
        p.base+=ground(p.x,p.z)-before
        return true
      }
    }
  }
  function next(w,other,dt,threats){
    w.walking=false
    const f=territory.get(w),cache=f.cache,p=f.home
    if(retreat(w,f,threats,dt))return
    if(w.age!=null&&w.age<helperAge){
      const a=territory.time*.11
      const at=p&&hypot(other.x-p.ex,other.z-p.ez)>4?{x:p.ex,z:p.ez}:other
      approach(w,at.x+cos(a)*.67,at.z+sin(a)*.67,.24,dt*.6)
      return
    }
    if(w.phase==='kit')idle(w,2)
    if(w.phase==='canal'){
      const c=f.canal
      if(!c||winter()){idle(w,2);return}
      const q=c.route[c.index]
      if(approach(w,q.x,q.z,.23,dt)&&(w.timer-=dt)<=0){
        idle(w,2);f.nextCutting=territory.time+19
        return territory.cut(f)
      }
      return
    }
    if(w.phase==='den'){homeJob(w,other,f,dt);return}
    if(w.lodge&&(w.phase==='carry'||w.phase==='build'))return lodge(w,f,dt)
    if(w.route!=null&&w.route>=0&&f.canal){
      const q=f.canal.route[w.route]
      if(!q||depth(q.x,q.z)<.06)w.route=null
      else if(approach(w,q.x,q.z,.2,dt))w.route--
      return
    }
    if(w.avoid && (w.cooldown-=dt)<=0)w.avoid=null
    if(w.phase==='feed'){
      if(!cache?.loads||!winter()||depth(cache.x,cache.z)<.09){idle(w,2);return}
      if(approach(w,cache.x,cache.z,.25,dt)&&(w.timer-=dt)<=0){cache.loads--;idle(w,6)}
      return
    }
    if(w.phase==='idle'){
      w.timer-=dt
      if(w.timer>0){
        if(w.leisure)downtime(w,other,dt)
        return
      }
      if(w.task<0&&winter()&&cache?.loads&&f.nextMeal<=0&&depth(cache.x,cache.z)>.09){
        w.phase='feed';w.timer=5;w.leisure=null;f.nextMeal=116
        return
      }
      if(w.task<0&&homeJob(w,other,f,dt))return
      if(w.task<0&&stock(w,other))return
      if(w.task<0 && !task(w,other)){
        w.timer=1.5
        return downtime(w,other,dt)
      }
      if(w.spare){
        w.phase='carry';w.spare=false;w.leisure=null
        return
      }
      const tree=source(w,other)
      if(!tree){
        if(w.log){dams[w.task].pause=3;scan=min(scan,1)}
        idle(w,3);return downtime(w,other,dt)
      }
      w.tree=tree.id;w.chase=0
      w.leisure=null;w.phase='forage'
    }
    if(w.storing&&w.phase==='carry'){
      if(!cache){w.spare=true;idle(w,1);return}
      if(approach(w,cache.x,cache.z,.25,dt)){
        cache.loads++;f.nextCut=65;idle(w,2)
      }
      return
    }
    const d=w.storing||w.lodge?null:dams[w.task]
    if(d?.log){
      if(d.complete&&w.patch==null){
        if(w.phase==='carry'||w.phase==='weave')w.spare=true
        idle(w,.3);return
      }
      if(w.phase==='carry'||w.phase==='weave'||w.patch!=null)return patch(w,other,d,dt)
      if(!sites.has(w.log)&&!reserve(w,other,d,true)){idle(w,.3);return}
    }
    if(w.phase==='carry'){
      if(approach(w,w.slot,w.slotZ??d.z,.44,dt))return place(w)
      return
    }
    const tree=timber.byId.get(w.tree)
    if(!tree || tree.snag || tree.state==='held' || tree.harvest>=1 || nearby(w,tree)===Infinity ||
       (d&&!d.log && d.crest-ground(w.slot,w.slotZ??d.z)<.04)){
      idle(w,.3)
      return
    }
    if(tree.state==='rooted'){
      const partnerCut=workers.some(a=>a!==w&&a.tree===tree.id&&(a.phase==='gnaw'||
        (a.phase==='forage'&&workers.indexOf(a)<workers.indexOf(w))))
      if(partnerCut && w.phase!=='gnaw'){
        w.phase='wait'
        approach(w,tree.a.x,tree.a.z,1.52+tree.radius,dt)
        return
      }
      if(!approach(w,tree.a.x,tree.a.z,.49+tree.radius,dt))return
      // Check for newly arrived driftwood before the first bite.
      if(w.phase!=='gnaw'){
        const stock=fallen(w)
        if(stock){w.tree=stock.id;w.phase='gather';return}
      }
      w.phase='gnaw'
      if(!timber.gnaw(tree,dt/clamp(4+tree.radius*30,5,12)))return
    }
    if(tree.state==='falling'){w.phase='wait';return}
    if(tree.state==='loose')gather(w,other,tree,dt)
  }
  function advance(dt,threats=[]){
    if(!timber || dt<=0)return false
    if(!surveyed && scan>0)refreshSites()
    let dirty=false
    const n=Math.ceil(dt/.125),step=dt/n
    for(let j=0;j<n;j++){
      scan-=step;if(territory.tick(step))dirty=true
      if(scan<=0){scan=5;chooseWork()}
      const hour=(9+(hydro.climate?.time??0)/1800)%24
      const twilight=abs(hour-6)<1.8||abs(hour-19)<1.8
      for(const w of workers){
        const f=territory.get(w)
        const other=workers.find(a=>a!==w&&territory.get(a)===f)??w
        const speed=winter()?(f.cache?.loads?.55:.32):f.home?(twilight?1:.76):1
        if(next(w,other,step*speed,threats))dirty=true
      }
    }
    return dirty
  }
  function state(){
    const {cache,nextMeal,nextCut}=families[0]
    return {scan,work,cache:cache&&{...cache},nextMeal,nextCut,territories:territory.state(),
      workers:copy(workers),dams:structuredClone(dams)}
  }
  function restore(saved){
    surveyed=false
    if(saved){
      scan=saved.scan;work=saved.work
      territory.restore(saved)
      workers.splice(0,workers.length,...copy(saved.workers))
      for(const w of workers)delete w.branches // obsolete per-worker inventory
      dams.splice(0,dams.length,...structuredClone(saved.dams))
    }else if(sticks.length){
      // Older saves have a single fixed dam and no job records. Keep its
      // deposited material and let the next survey find unfinished sections.
      const z=-13,mid=snap(channel(z)),crest=level(mid,z-2)+.18
      dams.push({z,mid,left:mid-2.5,right:mid+2.5,upstream:-1,crest,limit:crest+.23,
        complete:false,loads:sticks.length,repairs:0})
    }
  }
  return {advance,workers,dams,state,restore,families,ruins:territory.ruins,inspect:territory.inspect,
    get food(){return families.reduce((n,f)=>n+(f.cache?.loads||0),0)}}
}
