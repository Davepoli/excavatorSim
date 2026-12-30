import {N,S} from './hydro.js'
import {treeThreshold} from './restoration.js'
import {seasonSeconds} from './weather.js'

export const year=seasonSeconds*4
const {min,max,abs,hypot,round,floor}=Math
const mid=(N-1)/2,edge=mid*S
const unit=v=>max(0,min(1,v))
const field=()=>new Float32Array(N*N)
const inside=(x,z)=>max(abs(x),abs(z))<=edge
export const cell=(x,z)=>mid+round(x/S)+N*(mid+round(z/S))
export const living=t=>t.kind==='tree'&&t.state==='rooted'&&!t.snag
const speciesOf=t=>t.species==='forage'?'alder':t.species
const names={pine:'Pine',willow:'Willow',alder:'Alder'}
const tolerance={pine:.11,alder:.23,willow:.34}
const longevity={pine:1,alder:1.75,willow:2.6}
const period=12 // biological seconds between surveys, independent of render rate
const copy=a=>a.map(v=>({...v}))

function footprint(x,z,radius,visit){
  const n=radius*radius
  const x0=max(0,Math.ceil(mid+(x-radius)/S)),x1=min(N-1,floor(mid+(x+radius)/S))
  for(let j=max(0,Math.ceil(mid+(z-radius)/S));j<=min(N-1,floor(mid+(z+radius)/S));j++){
    const dz=(j-mid)*S-z
    for(let k=x0;k<=x1;k++){
      const dx=(k-mid)*S-x,d=1-(dx*dx+dz*dz)/n
      if(d>0)visit(j*N+k,d)
    }
  }
}

function paint(grid,x,z,r,strength){
  footprint(x,z,r,(i,f)=>{grid[i]+=(1-grid[i])*strength*f})
}

// One tree body is shared by the timber, animal, vegetation and water models.
// The original stand is captured before applying any saved transforms.
export function makeWoodland(h,timber){
  const original=[],sites=[],traits=new Map()
  const roots=field(),shade=field(),humus=field(),uptake=field()
  let elapsed=0,pending=0,seed=532681,serial=0
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(const t of timber.byId.values())if(living(t)&&inside(t.a.x,t.a.z)){
    original.push({x:t.a.x,z:t.a.z,species:t.species,height:t.length})
  }
  function refresh(){
    roots.fill(0);shade.fill(0)
    for(const t of timber.byId.values()){
      if(!living(t)||!inside(t.a.x,t.a.z))continue
      const {x,z}=t.a,leaf=t.species==='pine'?1:1-.65*(h.climate?.winter||0)
      const health=unit((t.vigor??1)*(1-t.loss)*(1-t.waterStress))
      const size=unit(t.radius/.14),r=max(.65,min(5,.34*t.length))
      paint(roots,x,z,min(3.5,t.rootRadius*(.85+1.35*size)),health*size)
      paint(shade,x,z-r*.28,r,.83*leaf*size*health)
    }
    for(const spring of h.tributaries||[]){
      let cover=0,n=0
      footprint(spring.x,spring.z,6,i=>{cover+=roots[i];n++})
      spring.woodlandCover=n?cover/n:0
    }
  }
  function conditions(x,z,species,aboveScrub=false){
    const i=cell(x,z),d=h.depth(x,z),y=h.ground(x,z)
    const soil=h.geology?.inspect(i).label??'Topsoil'
    const moisture=unit(max(h.moisture(x,z),h.recoveryAt?.(x,z)||0,
      (h.soilWater?.[i]||0)/(h.geology?.capacity[i]||.014)))
    const light=1-shade[i],fertility=humus[i]
    const poor=soil==='Sand'||soil==='Gravel'
    const high=unit((y-.65)/2)
    const fit=species==='pine'?(.55+.35*high+.1*Number(poor))*(1-.82*moisture):
      species==='willow'?(.12+.88*moisture)*(1-.32*high):(.42+.58*moisture)*(1-.16*high)
    const soilFit=soil==='Bedrock'?0:poor&&species!=='pine'?.51:soil==='Clay'?.77:1
    const lightFit=aboveScrub?1:unit((light-.09)/(species==='alder'?.6:.79))
    const quality=unit(fit*soilFit*lightFit+.18*fertility*lightFit)
    return {i,d,y,soil,moisture,light,fertility,quality}
  }
  // Bank seedlings keep the original eligibility and spacing rules. Slow
  // only future establishment, and resume the exact fraction in old saves.
  function pioneerStep(site,k,dt){
    const c=conditions(site.x,site.z,k===2?'willow':'alder')
    return dt*(.46+.54*c.quality)*(1-.95*(h.climate?.winter||0))
  }
  function startSite(x,z,species){
    const y=h.ground(x,z)
    const s={id:'grove'+serial++,x,y,z,species,turn:random()*Math.PI*2,
      age:0,growth:0,vigor:1,height:(species==='willow'?7.8:species==='alder'?10:13)*(.86+.27*random())}
    sites.push(s)
    return s
  }
  function disperse(){
    // Timber is re-created in batches on load. Keep the parent lottery
    // independent of insertion order after a save.
    const trees=[...timber.byId.values()].filter(t=>living(t)&&inside(t.a.x,t.a.z))
    trees.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
    if(!trees.length||sites.filter(s=>!s.bound||living(timber.byId.get(s.id))).length>=100)return
    let best,score=.19
    // A parent on either side of the valley may supply seed. Reject open
    // water, crowded canopy, fresh ruts, bare dry clearings and steep cuts.
    for(let n=0;n<64;n++){
      const t=trees[floor(random()*trees.length)],species=speciesOf(t)
      if(t.length<3.6||t.notch||t.vigor<.65)continue
      const angle=6.283185*random(),r=3.1+random()*11
      const x=t.a.x+r*Math.cos(angle),z=t.a.z+r*Math.sin(angle)
      if(max(abs(x),abs(z))>edge-2||h.depth(x,z)>.001||h.rutDepth[cell(x,z)]>.04)continue
      const c=conditions(x,z,species)
      const bank=h.recoveryAt?.(x,z)??c.moisture
      const supply=max(bank,c.fertility,.65*roots[c.i],.46*c.moisture)
      if(c.soil==='Bedrock'||supply<.13||c.light<.33||abs(h.ground(x+.5,z)-h.ground(x-.5,z))>.68||
         abs(h.ground(x,z+.5)-h.ground(x,z-.5))>.68)continue
      const value=c.quality*(.4+supply)*(.6+random()*.4)
      if(value<=score||trees.some(q=>(q.a.x-x)**2+(q.a.z-z)**2<3.55**2)||
         sites.some(q=>!q.bound&&(q.x-x)**2+(q.z-z)**2<3.55**2))continue
      best={x,z,species};score=value
    }
    if(best)startSite(best.x,best.z,best.species)
  }
  function bind(s){
    const {x,y,z,species,id}=s
    const r=species==='pine'?.016:.021
    const body=timber.add({id,kind:'tree',species,a:[x,y,z],b:[x,y+s.size,z],radius:s.size*r})
    s.bound=true
    s.rootRadius??=body.rootRadius
    // Keep the original root samples even as the canopy spreads. Otherwise
    // a saved tree on a slope can acquire phantom root damage on reload.
    if(body.rootRadius!==s.rootRadius){
      for(const p of body.support){
        p.x=x+(p.x-x)*s.rootRadius/body.rootRadius
        p.z=z+(p.z-z)*s.rootRadius/body.rootRadius
      }
      body.rootRadius=s.rootRadius
    }
    s.foundation??=body.support.map(p=>p.y)
    body.support.forEach((p,i)=>{p.y=s.foundation[i]})
    body.vigor=s.vigor
    return body
  }
  function grow(t,height,radius){
    if(t.state!=='rooted'||t.snag||t.notch||height<=t.length)return
    t.length=t.stemLength=height;t.b.y=t.a.y+height;t.radius=radius
    t.yield=max(4,min(24,round(height*1.52+radius*36)))
    t.version++
  }
  function growSites(dt){
    for(let n=sites.length-1;n>=0;n--){
      const s=sites[n],{x,z,species}=s
      const body=timber.byId.get(s.id)
      if(body&&!living(body))continue
      const c=conditions(x,z,species,!!body)
      if(!body&&(abs(c.y-s.y)>.14||c.d>.001||h.rutDepth[c.i]>.065)){
        sites.splice(n,1);continue
      }
      s.age+=dt
      // Once a tree has overtopped the scrub, its own canopy does not
      // prevent growth. Compare only taller neighbours for competition.
      let competition=0
      if(body)for(const t of timber.byId.values()){
        if(!living(t)||t===body||t.length<body.length)continue
        const reach=1+t.length*.29
        competition+=unit(1-((t.a.x-x)**2+(t.a.z-z)**2)/(reach*reach))
      }
      const quality=body?max(.22,c.quality)*(1-.7*unit(competition)):c.quality
      const stress=c.d>tolerance[species]||(!body&&(quality<.18||c.moisture<.065&&c.fertility<.1))||
        (c.moisture<.09&&h.climate?.drought>.4&&species!=='pine')
      if(!body){
        s.vigor=unit(s.vigor+(stress?-1.35:.54)*dt/year)
        if(!s.vigor){sites.splice(n,1);continue}
      }else s.vigor=body.vigor??1
      if(!stress)s.growth+=dt/year*(.64+.65*quality)*(1-.96*(h.climate?.winter||0))*s.vigor
      if(s.growth<.72)continue
      const size=s.height*min(1,.125+.875*(s.growth-.72)/5.5)
      if(!body){
        s.size=size;bind(s)
      }else{
        grow(body,size,size*(species==='pine'?.016:.021))
        s.size=body.length
      }
    }
  }
  function woodLife(dt){
    const c=h.climate
    const maintained=new Set((timber.beaverBrush||[]).filter(s=>s.packed&&!s.removed).map(s=>s.log))
    for(const t of timber.byId.values()){
      if(t.kind==='stump'||!inside(t.a.x,t.a.z))continue
      const {x,z}=t.a
      const species=speciesOf(t)
      const submerged=h.depth(x,z)
      let b=traits.get(t.id)
      if(t.state==='rooted'){
        const pioneer=t.id.startsWith('sapling')
        const stress=unit((submerged-(tolerance[species]??.22))/.19)
        const drought=c?.drought>.45&&h.moisture(x,z)<.06
        if(!b&&!stress&&!drought&&!pioneer&&!t.id.startsWith('spring'))continue
        if(!b){
          b={damage:0}
          if(pioneer)Object.assign(b,{height:t.length,radius:t.radius,growth:0})
          traits.set(t.id,b)
        }
        if(!b.dead){
          const loss=stress/(longevity[species]||1.7)+(drought?.26:0)
          b.damage=unit(b.damage+dt/year*(loss||-.24))
          t.vigor=1-b.damage
          if(pioneer&&!t.notch&&submerged<.17){
            b.growth+=dt/year*(1-.95*(c?.winter||0))*t.vigor
            const scale=1+1.62*unit(b.growth/5.5)
            grow(t,b.height*scale,b.radius*scale)
            t.growthScale=scale
          }
          if(b.damage<1)continue
          b.dead=true;b.since=elapsed;t.snag=true;t.version++
        }
        const age=elapsed-b.since
        if(age>year*.4&&t.length>=3&&!b.nest&&c?.season==='Spring'&&
           t.notch===0&&random()<.009)b.nest=true
        if(age>year*4)timber.fell(t,t.bias,'Deadwood collapse')
        continue
      }
      if(t.state!=='loose')continue
      if(!b){b={};traits.set(t.id,b)}
      b.nest=false
      const mx=(x+t.b.x)*.5,mz=(z+t.b.z)*.5
      if(!inside(mx,mz))continue
      const depth=h.depth(mx,mz),wet=max(h.moisture(mx,mz),unit(depth*14))
      const contact=(t.a.y+t.b.y)*.5-h.ground(mx,mz)<t.radius+.2
      const damp=depth>.24?.27:contact?.32+.68*wet:.19
      const old=b.rot||0
      b.rot=unit(old+dt/year*damp*(1-.86*(c?.winter||0))*(maintained.has(t.id)?.38:1)/7)
      b.fungi=contact&&depth<.13&&wet>.26&&b.rot>.035&&(c?.winter||0)<.42
      if(contact&&b.rot>old){
        for(let j=0;j<5;j++){
          const f=(j+.5)/5
          paint(humus,x+(t.b.x-x)*f,z+(t.b.z-z)*f,1.35,(b.rot-old)*.91)
        }
      }
      b.r??=t.radius
      applyRot(t,b)
    }
  }
  function applyRot(t,b){
    // Leave a woody core. Slow loss of section changes buoyancy, contact
    // and dam permeability, without ever deleting a held or supporting log.
    const rot=b.rot||0
    const scale=1-.36*unit((rot-.12)/.88)
    if(t.rot===rot)return
    t.rot=rot;t.woodScale=scale
    t.radius=b.r*scale
    // Rot and beavers draw from the same finite crown. Use the same
    // contact update for the last limb but never credit rot as a delivery.
    t.lost=b.lost||0
    if(t.kind==='tree'&&t.state==='loose'&&!t.snag){
      const lost=floor(t.yield*unit((rot-.06)/.62))
      while(t.lost<lost&&timber.takeBranch(t))b.lost=++t.lost
    }
    t.version++
  }
  function advance(dt,area,progress){
    pending+=dt
    while(pending>=period){
      pending-=period;elapsed+=period
      woodLife(period)
      growSites(period)
      refresh()
      if(elapsed%240===0&&progress>=treeThreshold&&area>=60&&
         h.climate?.season!=='Winter')disperse()
      if(elapsed%240===0)for(let i=0;i<humus.length;i++){
        if(humus[i])humus[i]*=h.rutDepth[i]>.06?.83:.997
      }
    }
  }
  function state(){
    return {elapsed,pending,seed,serial,sites:copy(sites),traits:Array.from(traits,([id,b])=>[id,{...b}]),humus:humus.slice()}
  }
  // Recreate growing trunks before restoring saved transforms, including
  // a log already held in the thumb. No pre-upgrade time is replayed.
  function restore(s){
    if(!s)return
    ;({elapsed,pending,seed,serial}=s)
    sites.push(...copy(s.sites))
    humus.set(s.humus)
    for(const site of sites)if(site.bound)bind(site)
    for(const [id,b] of s.traits){
      const t=timber.byId.get(id)
      if(!t)continue
      traits.set(id,{...b})
      if(b.height){
        const scale=1+1.62*unit(b.growth/5.5)
        grow(t,b.height*scale,b.radius*scale)
        t.growthScale=scale
      }
      if(b.damage!=null)t.vigor=1-b.damage
      if(b.dead){t.snag=true;t.version++}
      if(b.r)applyRot(t,b)
    }
  }
  function inspect(point,id){
    const t=timber.byId.get(id),b=traits.get(id)
    const site=sites.find(s=>s.id===id)||h.woodland.seedlings().find(s=>s.id===id)
    const species=t?speciesOf(t):site?.species
    const loose=t&&t.state!=='rooted'
    const clamp=v=>min(edge,max(-edge,v))
    const x=clamp(loose?(t.a.x+t.b.x)*.5:t?.a.x??site?.x??point.x)
    const z=clamp(loose?(t.a.z+t.b.z)*.5:t?.a.z??site?.z??point.z)
    const c=conditions(x,z,species),i=c.i
    let cover=0,protection=0,storage=0,draw=0,n=0
    footprint(x,z,3,j=>{
      cover+=shade[j];protection+=roots[j];storage+=h.soilWater?.[j]||0;draw+=uptake[j];n++
    })
    let trees=0,logs=0,nests=0,snags=0,shoots=0
    for(const tree of timber.byId.values()){
      if((tree.a.x-x)**2+(tree.a.z-z)**2>36)continue
      if(living(tree))trees++
      else if(tree.state==='loose')logs++
      else if(tree.snag){snags++;if(traits.get(tree.id)?.nest)nests++}
    }
    for(const s of [...sites,...h.woodland.seedlings()])if(!s.bound&&(s.x-x)**2+(s.z-z)**2<=36)shoots++
    const health=t?unit((t.vigor??1)*(1-t.loss)*(1-t.waterStress)*(1-t.notch)):site?.vigor
    const stage=loose?'Fallen timber':t?.snag?'Standing deadwood':
      !t&&site?(site.growth<.34?'Moss & seedlings':'Young scrub'):
      t?(t.length<3.6?'Sapling':t.length<6?'Young tree':'Canopy tree'):
      c.d>.001?'Open water':trees>=4?'Woodland':shoots?'Regenerating patch':trees?'Forest edge':'Clearing'
    const note=loose?(b?.fungi?'Fungi are breaking down damp wood and feeding the soil.':'Damp ground speeds decay. Cold and deep water slow it down.'):
      t?.snag?(b?.nest?'A nest occupies this standing trunk.':'This snag provides shelter and a potential nest site.'):
      c.d>.001?(t?(c.d<=tolerance[species]?'The roots can tolerate this water level.':'Prolonged flooding stresses these roots. Let the bank drain.'):'Seeds need exposed ground above the waterline.'):
      t?.loss>.15?'Soil is missing from the root plate. Protect this bank from scour.':
      h.rutDepth[i]>.04?'Compacted tracks restrict seedling establishment.':
      c.soil==='Bedrock'?'Exposed rock leaves too little soil for roots.':
      c.light<.33?'Deep shade limits new seedlings under this canopy.':
      c.moisture<.16?'Dry ground slows establishment. Retain water near the bank.':
      'Exposed, moist soil favours regeneration when nearby trees supply seed.'
    return {x,z,stage,species:names[species],health,loose,dead:t?.snag,
      height:t?.length,rot:b?.rot||0,nest:b?.nest,fungi:b?.fungi,
      years:site?.age!=null?site.age/year:t?.sprouted!=null?(elapsed-t.sprouted)/year:null,
      trees,logs,nests,snags,shoots,note,...c,shade:cover/n,roots:protection/n,storage:storage*1000/n,draw:draw/n}
  }
  refresh()
  return h.woodland={seedlings:()=>[],roots,shade,humus,uptake,traits,sites,original,inspect,pioneerStep,
    advance,refresh,state,restore,
    get established(){let n=0;for(const s of sites)if(s.bound&&living(timber.byId.get(s.id)))n++;return n},
    get elapsed(){return elapsed}}
}
