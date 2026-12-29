import { N, S, channel } from './hydro.js'

const {abs,min,max,hypot,cos,sin,atan2,round} = Math
const snap=x=>round(x/S)*S
const cell=(x,z)=>round(x/S)+(N-1)/2+N*(round(z/S)+(N-1)/2)
const clamp=(x,lo,hi)=>max(lo,min(hi,x))
const copy=items=>items.map(item=>({...item}))

// A colony surveys the *current* valley. Each dam is a row of grid-aligned
// construction sites. Delivered bundles also bring sediment, making a real
// sill in the hydraulic bed. No water depths are assigned here.
export function makeColony(hydro,timber,sticks) {
  const dams=[]
  const workers=[-1,1].map(side=>({
    side,x:channel(-20)+side*.84,z:-20,angle:Math.PI/2,
    task:-1,phase:'idle',tree:null,branches:0,timer:0,walking:false
  }))
  const depth=(x,z)=>hydro.depth(x,z)
  const ground=(x,z)=>hydro.ground(x,z)
  const level=(x,z)=>ground(x,z)+depth(x,z)
  const flow=(x,z)=>abs(hydro.flowZ[cell(x,z)]||0)
  let scan=0,work=-1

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
      if(abs(z)<4.5 || dams.some(d=>abs(z-d.z)<10))continue
      const candidate=survey(z)
      if(candidate && (!best || candidate.score>best.score))best=candidate
    }
    if(best){dams.push(best);return dams.length-1}
    return -1
  }
  function inspect(d){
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
    // Return to damaged crests before opening a fresh site. Complete the
    // current structure before moving upstream or downstream.
    let priority=0
    for(let i=0;i<dams.length;i++){
      const d=dams[i],wasComplete=d.complete
      const need=inspect(d)
      if(wasComplete && need>priority){work=i;priority=need}
    }
    if(work<0 || dams[work].complete)work=dams.findIndex(d=>!d.complete)
    if(work<0 && dams.length<4)work=newDam()
  }
  function task(w,other){
    if(work<0 || dams[work].complete)return false
    const d=dams[work]
    let needed=false
    // Step both abutments toward the channel, one course at a time.
    // Prefer the low points if the central span has already closed.
    let best=Infinity,at
    for(let x=d.left;x<=d.right;x+=S){
      const missing=d.crest-ground(x,d.z)
      if(missing<.065)continue
      needed=true
      if(other.task===work && other.slot===x)continue
      const progress=w.side<0?x-d.left:d.right-x
      const score=progress*(d.loads<10?.41:.10)-missing*(d.loads<10?.17:.88)
      if(score<best){best=score;at=x}
    }
    if(!needed){d.complete=true;scan=min(scan,1)}
    if(at===undefined)return false
    w.slot=at;w.task=work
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
        if(max(abs(x),abs(z))>43 || dist<1.6 || hypot(x-other.x,z-other.z)<1.2)continue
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
  function place(w){
    const d=dams[w.task],x=w.slot,z=d.z
    const missing=d.crest-ground(x,z)
    if(missing>.04){
      // A section stores the two exposed courses only. Older material is
      // already in the bed, so long games don't accumulate hidden meshes.
      const amount=clamp(missing*.83,.084,.269)
      hydro.drop(x,z,.94,amount)
      const tier=d.loads%2
      let stick=sticks.find(s=>s.x===x && s.site===w.task && s.tier===tier)
      if(!stick){
        stick={x,site:w.task,tier}
        sticks.push(stick)
      }
      const jitter=sin(d.loads*13.47+z)
      Object.assign(stick,{z:z+(tier?.172:-.167),a:.52*jitter+.11*w.side,
        size:.96+.18*jitter,rise:.082+.042*tier,peak:ground(x,z),removed:false})
      d.loads++
    }
    w.phase='idle';w.task=-1;w.timer=.52
    return missing>.04
  }
  function next(w,other,dt){
    w.walking=false
    if(w.phase==='idle'){
      w.timer-=dt
      if(w.timer>0){
        if(w.leisure)downtime(w,other,dt)
        return
      }
      if(w.task<0 && !task(w,other)){
        w.timer=1.5
        return downtime(w,other,dt)
      }
      if(!w.branches || !timber.byId.has(w.tree)){
        const {z}=dams[w.task]
        let tree=timber.beaverTree(w.side,z,other.tree)
        // A short swim to the opposite bank costs less than following a
        // depleted shoreline to the far end of the valley.
        if(!tree || abs(tree.a.z-z)>7){
          const across=timber.beaverTree(-w.side,z,other.tree)
          if(across && (!tree || abs(across.a.z-z)+4<abs(tree.a.z-z)))tree=across
        }
        if(!tree){w.timer=3;w.task=-1;return downtime(w,other,dt)}
        w.tree=tree.id
        w.branches=0
      }
      w.leisure=null;w.phase='forage'
    }
    if(w.phase==='carry'){
      const d=dams[w.task]
      if(approach(w,w.slot,d.z,.44,dt))return place(w)
      return
    }
    const tree=timber.byId.get(w.tree)
    // An operator may carry the source away. Find another tree instead of
    // teleporting to the load or procuring a bundle without a source.
    if(!tree || tree.state==='held' || abs(tree.a.x)>43 || abs(tree.a.z)>43){
      w.phase='idle';w.tree=null;w.branches=0;w.timer=.3
      return
    }
    if(tree.state==='rooted'){
      if(!approach(w,tree.a.x,tree.a.z,.49+tree.radius,dt))return
      w.phase='gnaw'
      if(!timber.gnaw(tree,dt/clamp(4+tree.radius*30,5,12)))return
    }
    // The last bite can coincide with a stress-induced fall in Timber.step.
    // Credit that tree once, but only to the worker that actually bit it.
    if(w.phase==='gnaw' && tree.notch>0){
      w.phase='wait'
      w.branches=clamp(round(7+tree.radius*20),8,12)
    }
    if(tree.state==='falling'){w.phase='wait';return}
    if(!w.branches){
      // A tree already released by earthworks hasn't been felled for us.
      w.phase='idle';w.tree=null;w.timer=.3
      return
    }
    w.phase='gather'
    const t=.32+.054*(w.branches%10)
    const x=tree.a.x+(tree.b.x-tree.a.x)*t,z=tree.a.z+(tree.b.z-tree.a.z)*t
    if(approach(w,x,z,.45,dt)){
      w.branches--
      w.phase='carry'
    }
  }
  function advance(dt){
    if(!timber || dt<=0)return false
    let dirty=false
    const n=Math.ceil(dt/.125),step=dt/n
    for(let j=0;j<n;j++){
      scan-=step
      if(scan<=0){scan=5;chooseWork()}
      for(let i=0;i<2;i++)if(next(workers[i],workers[1-i],step))dirty=true
    }
    return dirty
  }
  function state(){return {scan,work,workers:copy(workers),dams:copy(dams)}}
  function restore(saved){
    if(saved){
      scan=saved.scan;work=saved.work
      workers.splice(0,workers.length,...copy(saved.workers))
      dams.splice(0,dams.length,...copy(saved.dams))
    }else if(sticks.length){
      // Older saves have a single fixed dam and no job records. Keep its
      // deposited material and let the next survey find unfinished sections.
      const z=-13,mid=snap(channel(z)),crest=level(mid,z-2)+.18
      dams.push({z,mid,left:mid-2.5,right:mid+2.5,upstream:-1,crest,limit:crest+.23,
        complete:false,loads:sticks.length,repairs:0})
    }
  }
  return {advance,workers,dams,state,restore}
}
