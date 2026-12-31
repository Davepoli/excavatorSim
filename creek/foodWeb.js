import {N,S} from './hydro.js'
import {quarterYear,yearPhase,yearSeconds} from './calendar.js'

const {min,max,abs,hypot,floor,round}=Math
const n=N*N,half=(N-1)/2,step=8,dirs=[-N,-1,1,N]
const unit=v=>max(0,min(1,v))
export const cell=(x,z)=>round(x/S)+half+N*(round(z/S)+half)
export const east=i=>(i%N-half)*S,south=i=>(floor(i/N)-half)*S
const inside=(i,j)=>j>=0&&j<n&&abs(i%N-j%N)<=1
const field=()=>new Float32Array(n)
const names=['temperature','oxygen','algae','plants','larvae','mosquitoes','dragonflies','age']

// Food and water quality are local, even when two pools join. No animal
// population or elapsed time belongs to the survey tool or its outline.
export function makeFoodWeb(h,timber){
  const fields=Object.fromEntries(names.map(k=>[k,field()]))
  const {temperature,oxygen,algae,plants,larvae,mosquitoes,dragonflies,age}=fields
  const shade=field(),clarity=field(),speed=field(),passage=new Uint8Array(n)
  const connected=new Uint8Array(n),queue=new Int32Array(n),wet=[],fish=[],colonies=[]
  const {water,bed}=h
  let seed,time,partial,nextFish,nextFrog,serial,revision=0
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const ice=i=>h.ice?.[i]||0
  const liquid=i=>water[i]-(h.iceThickness?.[i]||0)
  const season=()=>h.climate?.season||'Spring'
  const year=()=>floor((h.climate?.time??time)/yearSeconds)
  const air=()=>h.climate?.temperature??14
  const native=i=>(h.initialWater?.[i]??water[i])>.095
  const velocity=i=>hypot(h.flowX[i],h.flowZ[i])/max(.04,water[i])

  // Face neighbours only. A surface connection a few millimetres deep
  // passes water but cannot carry a fish. Check gaps in timber too.
  function pass(i,j){
    if(!dirs.includes(j-i)||!inside(i,j)||liquid(j)<.095||liquid(i)<.095)return false
    const a=bed[i]+water[i],b=bed[j]+water[j]
    if(abs(a-b)>.15||min(a,b)-max(bed[i],bed[j])<.078)return false
    const x=abs(i-j)===1,k=min(i,j)
    if(abs((x?h.flowX:h.flowZ)[k])>1.85*min(water[i],water[j]))return false
    if(h.woodFaces?.has(x?k:k+n)){
      const face=h.woodCoverage(east(k)+(x?S/2:0),south(k)+(x?0:S/2),x?'x':'z')
      if(face.blocked>.65&&face.gap<.095)return false
    }
    return true
  }
  function routes(){
    passage.fill(0)
    // A creek reach between two riffles may have resident fish even
    // though neither end of the map is accessible.
    connected.fill(0)
    for(const bit of [1,2,4]){
      let tail=0
      const flags=bit===4?connected:passage
      const start=bit===2?n-N:0,end=bit===4?n:start+N
      for(let i=start;i<end;i++)if(native(i)&&liquid(i)>=.095){
        flags[i]|=bit;queue[tail++]=i
      }
      for(let head=0;head<tail;head++){
        const i=queue[head]
        for(const d of dirs){
          const j=i+d
          if((flags[j]&bit)||!pass(i,j))continue
          flags[j]|=bit;queue[tail++]=j
        }
      }
    }
  }
  function canopy(){
    if(h.woodland){shade.set(h.woodland.shade);return}
    shade.fill(0)
    if(!timber)return
    for(const t of timber.byId.values()){
      if(t.kind!=='tree'||t.state!=='rooted')continue
      const r=min(5,max(1,t.length*.34)),strength=.83*unit(t.radius/.14)*
        (t.species==='pine'?1:1-.65*(h.climate?.winter||0))
      const x=t.a.x,z=t.a.z-r*.28
      for(let v=max(0,Math.ceil((z-r)/S+half));v<=min(N-1,(z+r)/S+half);v++)
        for(let u=max(0,Math.ceil((x-r)/S+half));u<=min(N-1,(x+r)/S+half);u++){
          const i=v*N+u
          if(water[i]<.012)continue
          const d=((east(i)-x)**2+(south(i)-z)**2)/(r*r)
          shade[i]+=(1-shade[i])*strength*unit(1-d)
        }
    }
  }
  function measure(){
    wet.length=0
    canopy()
    for(let i=0;i<n;i++)if(water[i]>=.012){
      wet.push(i)
      speed[i]=velocity(i)
      const fines=max(0,(h.sediment?.[i]||0)/water[i]-.00016)
      clarity[i]=unit(1-.7*(h.turbidity?.[i]||0)-.66*fines/(fines+.0015)-.53*algae[i])
    }
    routes()
  }
  // Relaxation times are in played seconds. Oxygen is an approximate
  // gameplay index in mg/L, with mixing, thermal and decay terms.
  function grow(){
    const weather=air()
    for(let i=0;i<n;i++)if(water[i]<.012&&age[i]){
      age[i]=temperature[i]=oxygen[i]=0
      plants[i]=larvae[i]=mosquitoes[i]=dragonflies[i]=algae[i]=0
    }
    for(const i of wet){
      const d=water[i],still=1-unit(speed[i]/.55),sun=(1-shade[i])*(1-.63*(h.climate?.cloud||0))
      const buffered=unit(.34*d+.43*(1-still)+.28*shade[i])
      const target=max(1,(weather*.84+sun*(1.9+3.1*still)+1)*(1-buffered)+10*buffered)
      if(!age[i]){temperature[i]=max(1,min(19,weather*.55+5));oxygen[i]=9.6}
      age[i]+=step
      temperature[i]+=(target*(1-ice(i))+2*ice(i)-temperature[i])*step/(105+min(2,d)*146)
      const hot=unit((temperature[i]-14)/13),warm=unit((temperature[i]-6)/11)*(1-ice(i))
      const bank=unit((1.05-d)/.72)*unit(d/.065),clear=clarity[i]
      const bloom=unit(.07+hot*still*sun*unit((age[i]-110)/540)-plants[i]*.32)
      algae[i]+=(bloom*warm-algae[i])*step/345
      const airMix=13-.235*temperature[i]+1.15*(1-still)
      const respiration=still*(hot*1.35+algae[i]*4.7)+ice(i)*2.65
      oxygen[i]+=(max(.6,airMix-respiration+plants[i]*.85)-oxygen[i])*step/(290-177*(1-still)+125*ice(i))
      const stable=unit((age[i]-105)/480)
      const rooted=bank*stable*clear*(.27+.73*still)*(.38+.62*sun)
      plants[i]+=(rooted*(.28+.72*warm)-plants[i])*step/(ice(i)>.2?1150:465)
      const nursery=unit((age[i]-35)/335)*warm*unit(oxygen[i]/6)*(.25+.75*bank)*(.31+.69*still)
      larvae[i]+=(nursery*(.53+.47*plants[i])-larvae[i])*step/167
      mosquitoes[i]+=(larvae[i]*still*warm*(1-.73*dragonflies[i])-mosquitoes[i])*step/132
      dragonflies[i]+=(unit(2.4*mosquitoes[i]+.43*larvae[i])*stable*warm-dragonflies[i])*step/294
    }
  }
  function forage(x,z){
    const i=cell(x,z)
    return unit((plants[i]||0)*.45+(larvae[i]||0)*.55)
  }
  function graze(x,z){
    const i=cell(x,z)
    if(water[i]<.04||ice(i)>.22||forage(x,z)<.02)return false
    plants[i]=max(0,plants[i]-.013);larvae[i]=max(0,larvae[i]-.025)
    return true
  }

  const crowded=new Uint8Array(n),shelter=new Uint16Array(n)
  function refuges(){
    // Distance through passable water, so a nearby deep cell across a
    // berm cannot rescue fish stranded by a receding waterline.
    shelter.fill(65535)
    let tail=0
    for(const i of wet)if(liquid(i)>.48&&oxygen[i]>5.2&&temperature[i]<25&&speed[i]<1){
      shelter[i]=0;queue[tail++]=i
    }
    for(let k=0;k<tail;k++){
      const i=queue[k]
      for(const d of dirs){
        const j=i+d
        if(shelter[j]===65535&&pass(i,j)){shelter[j]=shelter[i]+1;queue[tail++]=j}
      }
    }
  }
  function stock(i,young=false){
    fish.push({id:++serial,i,from:i,age:young?0:quarterYear*2,stress:0,spawned:-1,
      heading:random()*Math.PI*2})
  }
  const fry=f=>f.age<quarterYear*1.35
  function nearby(x,z,reach,adult=false){
    let best=null,dist=reach**2
    for(const f of fish){
      const r=(east(f.i)-x)**2+(south(f.i)-z)**2
      if(r>dist||ice(f.i)>.22||water[f.i]<.085||(adult&&fry(f)))continue
      // A line between the predator and prey must be continuously wet.
      const steps=Math.ceil(Math.sqrt(r)*2/S)
      let clear=true
      for(let k=1;k<steps;k++){
        const i=cell(x+(east(f.i)-x)*k/steps,z+(south(f.i)-z)*k/steps)
        if(liquid(i)<.035||ice(i)>.22){clear=false;break}
      }
      if(clear){best=f;dist=r}
    }
    return best
  }
  function take(f){
    const j=fish.indexOf(f)
    if(j<0)return false
    fish.splice(j,1)
    return true
  }
  // A pair can meet within two moves, never across a bank or a dam.
  function closePair(i,j){
    if(i===j||pass(i,j))return true
    if(abs(east(i)-east(j))+abs(south(i)-south(j))>2*S)return false
    return dirs.some(d=>pass(i,i+d)&&pass(i+d,j))
  }
  function swim(){
    crowded.fill(0)
    for(const f of fish)crowded[f.i]++
    const spring=season()==='Spring',cold=season()==='Winter'
    const phase=(yearPhase(h.climate?.time??time,h.climate?.longSummerFrom)%1)*quarterYear,summer=season()==='Summer'
    for(let k=fish.length-1;k>=0;k--){
      const f=fish[k],i=f.i
      f.from=i;f.turn=f.heading;f.age+=2
      const danger=liquid(i)<.14||temperature[i]>24||oxygen[i]<4.6||cold
      const spawning=spring&&!fry(f)&&f.spawned!==year()
      const start=(f.id*137+year()*89)%875
      const run=spawning&&(f.id+year())%3!==0&&phase>=start&&phase<start+114
      let best=i,score=random()*.48
      for(const d of dirs){
        const j=i+d
        if(!pass(i,j))continue
        const current=(abs(d)===N?h.flowZ[min(i,j)]:h.flowX[min(i,j)])*Math.sign(d)
        // Short, staggered runs. Some adults stay resident, and
        // dispersal downstream resumes after spawning.
        const drift=(run?-.32:summer&&phase<420?.026:0)*Math.sign(current)
        const retreat=danger&&shelter[i]<65535?1.82*(shelter[i]-shelter[j]):0
        const forward=Math.cos(f.heading)*(east(j)-east(i))+Math.sin(f.heading)*(south(j)-south(i))
        const v=random()+.69*forward+drift+retreat+larvae[j]*.54+plants[j]*.24-.48*crowded[j]
          -.57*max(0,speed[j]-.8)-unit((.2-liquid(j))/.1)-unit((5-oxygen[j])/3)
        if(v>score){best=j;score=v}
      }
      if(best!==i){
        crowded[i]--;crowded[best]++
        f.heading=Math.atan2(south(best)-south(i),east(best)-east(i));f.i=best
      }
      const j=f.i,meal=min(larvae[j],.004)
      larvae[j]-=meal
      const harm=liquid(j)<.044?7:oxygen[j]<3.2||temperature[j]>30?1:
        (meal<.0005&&!cold&&!native(j)?.14:-.55)
      f.stress=max(0,f.stress+2*harm)
      if(f.stress>230){fish.splice(k,1);continue}
      if(spawning&&phase>=390&&time>=420&&fish.length<95&&speed[j]<.77&&plants[j]+larvae[j]>.10&&liquid(j)>.17&&
        temperature[j]>9&&oxygen[j]>5.6&&random()<.004){
        const partner=fish.find(a=>a!==f&&!fry(a)&&a.spawned!==year()&&
          closePair(j,a.i))
        if(partner){f.spawned=partner.spawned=year();stock(j,true);if(random()<.25)stock(j,true)}
      }
    }
  }
  function migrants(){
    if(time<nextFish||season()==='Winter'||fish.length>=62)return
    nextFish=time+105+random()*95
    // Migrants enter at the natural creek boundaries, never straight into
    // a pond. A cut-off population can persist, reproduce or die out.
    const bottom=season()==='Spring'||random()<.48
    const entries=wet.filter(i=>(bottom?i>=n-N:i<N)&&native(i)&&passage[i]&&liquid(i)>.15&&oxygen[i]>5)
    if(entries.length)stock(entries[floor(random()*entries.length)])
  }
  function frogs(){
    const spring=season()==='Spring',summer=season()==='Summer'
    for(let k=colonies.length-1;k>=0;k--){
      const a=colonies[k]
      let i=a.i
      const suitable=j=>water[j]>.035&&water[j]<.46&&speed[j]<.35&&oxygen[j]>3.6
      if(!suitable(i)){
        a.stress+=step
        if(a.stress>72){a.eggs=0;a.tadpoles=0}
        if(a.stress>110){
          const j=dirs.map(d=>i+d).find(j=>inside(i,j)&&suitable(j))
          if(j!==undefined)a.i=i=j
        }
        if(a.stress>350){colonies.splice(k,1);continue}
      }else a.stress=max(0,a.stress-step*2)
      if(!suitable(i)||ice(i)>.22||temperature[i]<7)continue
      const eating=min(larvae[i],.009*a.adults)
      larvae[i]-=eating
      if(a.adults>=2&&spring&&a.year!==year()&&age[i]>310&&plants[i]>.025&&eating>.008){
        a.eggs=14+floor(random()*13);a.year=year();a.growth=0
      }
      if(a.eggs||a.tadpoles){
        a.growth+=step*unit((temperature[i]-5)/9)
        const hunter=nearby(east(i),south(i),1.25)
        if(hunter&&random()<.3){
          if(a.eggs)a.eggs--
          else a.tadpoles--
        }
        if(a.eggs&&a.growth>=260){a.tadpoles=floor(a.eggs*.85);a.eggs=0}
        if(a.tadpoles){
          algae[i]=max(0,algae[i]-.0008*a.tadpoles)
          if(a.growth>=950){a.adults=min(8,a.adults+Math.ceil(a.tadpoles*.18));a.tadpoles=0}
        }
      }
      if(!a.adults&&!a.eggs&&!a.tadpoles)colonies.splice(k,1)
    }
    if(time<nextFrog||!(spring||summer)||colonies.length>=16)return
    nextFrog=time+158+random()*130
    let best=-1,high=-1
    for(const i of wet){
      if(water[i]<.045||water[i]>.32||age[i]<280||speed[i]>.2||larvae[i]<.07||
         temperature[i]<9||oxygen[i]<4.3||ice(i)>.22)continue
      if(colonies.some(a=>hypot(east(i)-east(a.i),south(i)-south(a.i))<7))continue
      const value=plants[i]+larvae[i]+.37*random()+(passage[i]?0:.25)
      if(value>high){best=i;high=value}
    }
    if(best>=0)colonies.push({i:best,adults:2,eggs:0,tadpoles:0,year:-1,stress:0,growth:0})
  }
  function callers(){
    const hour=(9+(h.climate?.time??time)/1800)%24
    return hour>=17&&hour<23&&season()!=='Winter'&&air()>7?
      colonies.filter(a=>a.adults&&a.stress<40&&water[a.i]>.035&&ice(a.i)<.22):[]
  }

  function advance(dt){
    partial+=dt
    while(partial>=2){
      partial-=2;time+=2
      if(time%step===0){
        measure();grow();refuges();migrants();frogs()
      }
      swim();revision++
    }
  }
  function state(){
    return structuredClone({seed,time,partial,nextFish,nextFrog,serial,fields,fish,colonies})
  }
  function restore(saved){
    fish.length=colonies.length=0
    for(const k of names)fields[k].fill(0)
    if(saved){
      ;({seed,time,partial,nextFish,nextFrog,serial}=saved)
      for(const k of names)fields[k].set(saved.fields[k])
      fish.push(...structuredClone(saved.fish))
      colonies.push(...structuredClone(saved.colonies))
      measure()
    }else{
      seed=340277;time=partial=serial=0;nextFish=170;nextFrog=328
      measure()
      // The creek predates the excavator. A player's new ponds start
      // colonising now, even when loading a valley many years old.
      const candidates=[]
      for(const i of wet){
        const creek=native(i)
        age[i]=creek?310:1
        temperature[i]=ice(i)>.2?3:max(1,min(19,air()*.55+5))
        oxygen[i]=9.6
        if(!creek)continue
        plants[i]=.08;larvae[i]=.095
        if(liquid(i)>.16&&abs(bed[i]-(h.original?.[i]??bed[i]))<.25&&
          (passage[i]||dirs.some(d=>native(i+d)&&pass(i,i+d))))candidates.push(i)
      }
      const count=min(38,Math.ceil(candidates.length/12))
      for(let j=0;j<count;j++)stock(candidates[floor((j+random())*candidates.length/count)])
    }
    refuges();revision++
  }
  function report(mask){
    const r={cells:0,depth:0,temperature:0,oxygen:0,clarity:0,ice:0,plants:0,algae:0,
      larvae:0,mosquitoes:0,dragonflies:0,age:0,access:0,local:false,adult:0,young:0,eggs:0,tadpoles:0,frogs:0}
    for(const i of wet)if(mask[i]&&water[i]>=.012&&age[i]){
      r.cells++
      r.depth+=water[i];r.clarity+=clarity[i];r.ice+=ice(i)
      for(const k of names)r[k]+=fields[k][i]
      r.access|=passage[i];if(connected[i])r.local=true
    }
    if(!r.cells)return null
    for(const k of ['depth','clarity','ice',...names])r[k]/=r.cells
    for(const f of fish)if(mask[f.i])r[fry(f)?'young':'adult']++
    for(const a of colonies)if(mask[a.i]){r.frogs+=a.adults;r.eggs+=a.eggs;r.tadpoles+=a.tadpoles}
    r.condition=r.ice>.5?'Winter cover':r.oxygen<4.5?'Low oxygen':r.clarity<.42?'Cloudy water':
      r.age<235?'New water':r.eggs+r.tadpoles?'Frog nursery':r.young?'Fish nursery':
      r.larvae>.18?'Rich in insects':r.depth<.095?'Shallow pool':'Developing habitat'
    r.hint={
      'Winter cover':'Ice slows oxygen exchange. Deep pockets can shelter fish until thaw.',
      'Low oxygen':'A gently flowing inlet or more shade can help this pool stay cool and oxygenated.',
      'Cloudy water':r.algae>.5?'Warm, still water favours algae. Shade can limit a bloom.':'Let disturbed sediment settle. Bank plants can protect the edges.',
      'New water':'Give plants and insects several minutes of stable water to establish.',
      'Frog nursery':'Keep the margins wet. Fish can eat eggs and tadpoles.',
      'Fish nursery':'Young fish feed here. Keep a route to deeper water open.',
      'Shallow pool':'These shallows can feed insects. A deeper pocket can last through dry weather.'
    }[r.condition]||(!r.access&&r.local?'Fish can move locally. A shallow riffle, ice, a fast drop or a dam blocks the route out of this reach.':
       !r.access?'An isolated pool can shelter frogspawn. Fish need a continuous, passable channel.':
       'Let shallow shelves develop plants and insects. Deeper water gives fish shelter.')
    return r
  }
  const api={advance,state,restore,fields,fish,colonies,wet,clarity,passage,fry,nearby,take,graze,
    forage,callers,pass,report,get revision(){return revision},get clock(){return time+partial},
    get fraction(){return partial/2}}
  restore()
  h.foodWeb=api
  return api
}
