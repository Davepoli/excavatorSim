import {makeGroundwater} from './groundwater.js'
import {makeWinterGround} from './winterGround.js'
import {makeIce} from './ice.js'
import {makeSoilWater} from './soilWater.js'
import {makeClimate} from './weather.js'
import {winterStartSeconds} from './calendar.js'
// Old watercourses run east from two perched aquifers. Both the buried
// gravel and the obstructed spillways are ordinary excavatable bed cells.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
function smooth(a,b,v){
  const f=clamp((v-a)/(b-a),0,1)
  return f*f*(3-2*f)
}

// The same winding thalweg guides the terrain, wet gravel and bucket cues.
export function tributaryZ(site,x) {
  const r=x-site.x,run=site.mouthX-site.x
  const side=Math.sign(site.z)
  const bend=1.28*Math.sin(.43*r+side*.8)+.39*Math.sin(.89*r)+.26*Math.sin(.24*r)
  return site.z+bend*smooth(2,7,r)*(1-smooth(run-4,run,r))
}

export function tributaries(channel,head) {
  return [[-29,-37,4.08],[-31,36.5,2.52]].map(([x,z,rise])=>{
    const table=head(z)+rise
    const site={
      name:z<0?'North spring':'South spring',x,z,base:table,table:table-.085,
      mouthX:Math.round((channel(z)-3.5)*2)/2,mouthZ:z,
      flow:0,outflow:0,connected:false,connectedFor:0,exposed:false,pondVolume:0,conductance:0,
      pondArea:0,pondWater:0,width:0,gentle:0,soil:0,reserve:0,bankGrowth:0,
      treeCover:0,treeCount:0,pioneers:[],run:0,firstSeep:.38,bankStorage:0,bankRelease:0
    }
    site.spots=Array.from({length:6},(_,i)=>({x:x+2*i,z:tributaryZ(site,x+2*i)}))
    return site
  })
}

export function tributaryBed(site,x,z,y,head) {
  const r=x-site.x,run=site.mouthX-site.x
  if(r< -10 || r>run+2.4 || Math.abs(z-site.z)>12)return y
  const pond=1-smooth(1.9,5.5,Math.abs(r))
  const w=Math.abs(z-tributaryZ(site,x))
  const tail=smooth(run+.8,run+2.4,r)
  // Broad silt fans bury the spring eyes. Thinner plugs clog their
  // outlets until the gully tips into a steep, winding downhill chute.
  const ribs=.055*Math.cos(2.6*r+.3*Math.sin(z))+.04*Math.sin(1.33*r+z*.55)
  const cover=site.z<0?.77:.38
  const filled=site.base+cover*pond+(.25+ribs)*(1-pond)+.026*Math.cos(.91*x-.73*z)
  const t=clamp((r-7.6)/(run-6),0,1)
  const fall=.68*(1-(1-t)**1.42)+.32*smooth(0,.84,t)
  const invert=filled+(head+.028-filled)*fall
  const bank=smooth(.61+1.96*pond,2.34+2.41*pond+.28*Math.sin(.83*x+.65*z),w)
  const rolled=.1*Math.sin(.61*x+.9*z)+.12*Math.cos(.39*x-.52*z)
  const profile=invert+bank*(.61+.28*pond+rolled)+smooth(2.4,6,-r)*1.12
  const shoulder=smooth(3.1+1.3*pond,7.1+1.6*pond,w)
  return y+(profile-y)*smooth(-10,-4,r)*(1-tail)*(1-shoulder)
}

export function makeWatershed(h,N,S){
  const area=S*S,mid=(N-1)/2,index=(x,z)=>Math.round(x/S)+mid+N*(Math.round(z/S)+mid)
  const sites=h.tributaries
  const beds=sites.map(site=>{
    const cells=[],pond=[],gravel=[],sections=[],damp=[]
    for(let dz=-1;dz<=1;dz+=S)for(let dx=-1;dx<=1;dx+=S){
      const weight=1-(dx*dx+dz*dz)/1.21
      if(weight>0)cells.push({i:index(site.x+dx,site.z+dz),weight})
    }
    for(let dx=-3.5;dx<=3;dx+=S)pond.push(index(site.x+dx,site.z))
    // Seep stains precede standing water. This capillary fringe changes
    // soil colour and traction only. It cannot grant surface-water credit.
    for(let dx=-4;dx<=4;dx+=S)for(let dz=-4;dz<=4;dz+=S){
      const shape=dx*dx*.87+dz*dz*1.35+.51*Math.sin(3*dx+dz)+.32*Math.cos(dx-5*dz)
      const stain=1-smooth(.25,8,shape)
      if(!stain)continue
      const i=index(site.x+dx,site.z+dz)
      damp.push({i,stain})
      h.wet[i]=Math.max(h.wet[i],.87*stain)
    }
    for(let x=site.x+3.5;x<=site.mouthX;x+=S){
      const center=index(x,tributaryZ(site,x))
      sections.push(center)
      if(x<site.mouthX)for(let k=-8;k<=8;k++)gravel.push(center+k*N)
    }
    return {cells,pond,damp,gravel,sections,moist:new Float32Array(gravel.length)}
  })
  const sky=makeClimate(h),climate=h.climate
  let soil=0
  const totals={rain:0,springs:0,infiltration:0,absorbed:0,evaporated:0,snow:0,melt:0,
    sublimated:0,seeped:0,percolated:0,soilDrying:0,treeUptake:0,recharged:0,returned:0,deepLoss:0,captured:0}
  h.surfaceLoss=0
  const aquifer=makeGroundwater(h,N,S,totals)
  const ground=makeSoilWater(h,N,S,totals,aquifer),ice=makeIce(h,N,S)
  const winter=makeWinterGround(h,N,S)
  function rainfall(dt){
    const total=sky.advance(dt)
    winter.advance(dt)
    sky.leaves(dt)
    h.rainRate=0
    totals.sublimated+=climate.sublimation*area*h.water.length
    if(climate.snow)totals.snow+=climate.precipitation*dt*area*h.water.length
    totals.melt+=climate.melt*dt*area*h.water.length
    if(total>0){
      let runoff=0,infiltrated=0,drip=0
      const {water,bed,original}=h
      for(let i=0;i<water.length;i++){
        const amount=total+climate.melt*dt*(winter.share[i]-1)
        const before=water[i]
        // A thin film on a hillside still lets rain soak in. Transition
        // gradually to open water, keeping deep cuts as rain collectors.
        if(before>=.02||original[i]-bed[i]>.12){
          water[i]=before+amount
        }else{
          const direct=amount*smooth(.002,.02,before)
          if(direct)water[i]=before+direct
          const percolation=ground.receive(i,amount-direct,climate.storm)
          // Reserve the existing pair of spring catchments (at most
          // 40.5% each). Route the remainder under its actual rain cell.
          const local=sites.length?.19:1
          aquifer.recharge(i,percolation*local)
          drip+=percolation*(1-local)
          infiltrated+=amount-(water[i]-before)
        }
        if(h.pond?.mask[i])h.pond.source(i,'rain',water[i]-before)
        runoff+=water[i]-before
      }
      h.rainRate=runoff*area/dt
      totals.rain+=runoff*area
      totals.infiltration+=infiltrated*area
      soil+=drip*area
    }
    ground.advance(dt,climate)
    const drainage=soil*(1-Math.exp(-dt/105))
    soil-=drainage
    return drainage
  }

  // A deep trench gives little bank habitat. Measure the broad submerged
  // footprint at the unpressurised water table, and the gently graded shelf
  // on both sides. A higher water surface alone cannot enlarge that footprint.
  function measure(site,{pond,damp}){
    const {bed,water}=h
    let volume=0,held=0,footprint=0,shelf=0,width=0
    for(const {i,stain} of damp){
      const moisture=.87+.12*(1-smooth(.06,.68,bed[i]-site.table))
      h.wet[i]=Math.max(h.wet[i],stain*moisture)
    }
    for(const c of pond){
      let span=0
      for(let j=-7;j<=7;j++){
        const i=c+j*N,d=site.base-bed[i]
        if(d>0){
          volume+=d*area
          held+=Math.min(water[i],d)*area
          footprint+=area
          span+=S
        }
        if(d>-.14&&d<.17){
          const slope=Math.hypot(bed[i+2]-bed[i-2],bed[i+2*N]-bed[i-2*N])/(4*S)
          shelf+=area*(1-smooth(.4,.95,slope))
        }
      }
      width=Math.max(width,span)
    }
    site.pondVolume=volume
    site.pondWater=held
    site.pondArea=footprint
    site.width=width
    site.gentle=smooth(1,5,shelf)
    site.conductance=smooth(9,18,footprint)*smooth(2.9,4.7,width)*smooth(.9,3.5,volume)*(.62+.38*site.gentle)
  }

  // Soil holds a fraction of each shower. A wet, vegetated rim slows its
  // loss and helps recharge the local lens. Trees affect retention, never
  // inject water directly. Regional seepage enters only at exposed gravel.
  function waterTable(s,recharge){
    return s.base-.085+.055*s.soil+.1*recharge+.035*s.treeCover-.065*climate.drought*(1-.65*s.treeCover)
  }
  function spring(dt,s,cells,drainage){
    const {water,bed}=h
    const habitat=s.conductance,roots=s.treeCover
    const damp=smooth(.08,1.3,s.pondWater)
    const capture=.075+.12*habitat+.09*s.bankGrowth+.12*roots
    s.reserve+=drainage*capture/.81
    // Mature woodland in the actual catchment slows the loss of
    // existing recharge. The lens still empties without new water.
    const retention=1+.22*(s.woodlandCover||0)
    const beforeDrain=s.reserve
    s.reserve*=Math.exp(-dt*(1+climate.drought)/((175+245*habitat+180*s.bankGrowth+420*roots)*retention))
    // Recover part of the water otherwise lost below this spring. Only a
    // broad, established bank stores appreciable recharge. A stripped bank
    // gradually loses its remaining store rather than dumping it at once.
    const shelter=habitat*s.bankGrowth*(.2+.65*roots+.15*(s.woodlandCover||0))
    const retained=Math.min(Math.max(0,18*shelter-s.bankStorage),
      (beforeDrain-s.reserve)*.8*shelter)
    s.bankStorage=(s.bankStorage+retained)*Math.exp(-dt/(600+9000*shelter))
    const recharge=smooth(.05,5,s.reserve)
    const target=Math.min(1,damp*(.31+.25*habitat+.27*roots)+.57*recharge)
    s.soil+=(target-s.soil)*(1-Math.exp(-dt/(target>s.soil?72:155+220*roots)))
    s.table=waterTable(s,recharge)
    let deficit=0
    s.exposed=false
    for(const cell of cells){
      const i=cell.i
      if(bed[i]<s.table)s.exposed=true
      cell.share=cell.weight*Math.max(0,s.table-bed[i]-water[i])
      deficit+=cell.share*area
    }
    const bank=smooth(.15,.55,s.soil)*habitat
    if(s.exposed&&s.pondWater>.12){
      s.bankGrowth=Math.min(1,s.bankGrowth+dt*bank*(.47+.53*damp)/1240)
    }else s.bankGrowth=Math.max(0,s.bankGrowth-dt/235)

    const early=Math.min(s.firstSeep/dt,.00028)
    const pulse=Math.min(s.reserve/dt,s.reserve*(.00032+.0012*habitat))
    const regional=.00026+.00185*habitat+bank*(.00085+.094*roots*roots)
    // A finite summer contribution, in m³/s. Release only into exposed
    // spring cells below the local head. The surface solver alone carries
    // this water to the creek, across every cut, gravel bed and blockage.
    const capacity=early+pulse+regional*(1-.5*climate.drought*(1-.7*roots))
    const seep=Math.min(.17*deficit,capacity)
    // The shallow bank drains in parallel with the deeper spring. Mixing
    // both capacities before the head limit would just displace base flow.
    const release=Math.min(.018,s.bankStorage/600,.08*deficit)*climate.summerExposure*climate.drought
    const factor=deficit>0?Math.min(1,dt*(seep+release)/deficit):0
    let added=0
    if(factor)for(const {i,share} of cells){
      const before=water[i]
      water[i]+=factor*share*(1-(h.geology?.seal[i]??0))
      h.pond?.source(i,'springs',water[i]-before)
      added+=(water[i]-before)*area
    }
    const used=release>0?Math.min(s.bankStorage,added*release/(seep+release)):0
    s.firstSeep=Math.max(0,s.firstSeep-(added-used)*early/capacity)
    s.reserve=Math.max(0,s.reserve-(added-used)*pulse/capacity)
    s.bankStorage-=used
    s.bankRelease=used/dt
    s.flow=added/dt
    h.springRate+=s.flow
    totals.springs+=added
  }


  // A thin sheet loses water to every dry patch it touches. A longer,
  // narrower graded bed wets less gravel and can carry the same seep farther.
  // Remove only available water and debit it explicitly in the surface budget.
  function soak(dt,s,{gravel,moist}){
    const {bed,original,water,wet}=h
    const dry=Math.exp(-dt/(170+180*s.treeCover))
    let soaked=0
    for(let j=0;j<gravel.length;j++){
      const i=gravel[j],depth=water[i]
      let sat=Math.min(1,moist[j]*dry+h.rain*dt*.009)
      if(depth>0){
        const cut=smooth(.05,.42,original[i]-bed[i])
        const rate=(.00021+.0016*(1-sat)**2)*(1-.77*cut)*(1-.40*s.treeCover)
        // The gravel reach already has its own fast absorption term.
        // A placed lining must protect it as well as ordinary pore storage.
        const conductance=Math.min(1,h.geology?.intake[i]??1)
        water[i]=Math.max(0,depth-dt*rate*conductance*(1-.66*climate.frost))
        const loss=depth-water[i]
        h.pond?.source(i,'seepage',loss)
        soaked+=loss
        sat=Math.min(1,sat+loss/0.058)
        wet[i]=Math.max(wet[i],sat)
      }
      moist[j]=sat
    }
    totals.absorbed+=soaked*area
  }
  function gauge(dt,s,{sections}){
    let run=0,q=0,continuous=true
    for(const c of sections){
      q=0
      let depth=0
      for(let j=-8;j<=8;j++){
        const i=c+j*N
        q+=h.flowX[i]*S
        depth=Math.max(depth,h.water[i])
      }
      if(depth<.003)continuous=false
      if(continuous)run+=S
    }
    s.run=run
    s.outflow+=(q-s.outflow)*(1-Math.exp(-dt/3))
    s.connectedFor=continuous&&s.flow>.0004&&s.outflow>.00065?s.connectedFor+dt:0
    s.connected=s.connectedFor>=8
  }
  function advance(dt){
    const drainage=rainfall(dt)
    ice.advance(dt)
    h.springRate=0
    for(let j=0;j<sites.length;j++){
      const s=sites[j],bed=beds[j]
      measure(s,bed)
      spring(dt,s,bed.cells,drainage)
      soak(dt,s,bed)
      gauge(dt,s,bed)
    }
  }
  function state(){
    return {...sky.state(),aquifer:aquifer.state(),winter:winter.state(),soil,ground:ground.state(),ice:ice.state(),totals:{...totals},rain:h.rain,rainRate:h.rainRate,springRate:h.springRate,
      moist:beds.map(b=>Array.from(b.moist)),sites:sites.map(({spots,...site})=>structuredClone(site))}
  }
  function restore(saved,tick){
    sky.restore(saved||{},tick)
    for(const k of Object.keys(totals)){
      const value=saved?.totals?.[k]
      totals[k]=Number.isFinite(value)?value:0
    }
    aquifer.restore(saved?.aquifer)
    ground.restore(saved?.ground)
    ice.restore(saved?.ice)
    winter.restore(saved?.winter)
    if(!saved)return
    soil=Number.isFinite(saved.soil)?saved.soil:0
    h.rainRate=saved.rainRate??0;h.springRate=saved.springRate??0
    sites.forEach((s,j)=>{
      const incoming=saved.sites?.[j]
      if(incoming){
        Object.assign(s,structuredClone(incoming))
        // A bad infiltration value could reach both spring reserves. Recover
        // their local state immediately, before the first HUD or physics tick.
        if(!Number.isFinite(s.reserve)||s.reserve<0)s.reserve=0
        for(const key of ['bankStorage','bankRelease']){
          const value=incoming[key]
          s[key]=Number.isFinite(value)&&value>=0?value:0
        }
        if(!Number.isFinite(s.soil))s.soil=0
        if(!Number.isFinite(s.firstSeep))s.firstSeep=0
        if(!Number.isFinite(s.table)){
          s.table=waterTable(s,smooth(.05,5,s.reserve))
          measure(s,beds[j])
          s.exposed=beds[j].cells.some(({i})=>h.bed[i]<s.table)
        }
      }
      if(saved.moist)beds[j].moist.set(saved.moist[j])
    })
  }
  // Optional fresh start before the blizzard. Precondition only the
  // weather and ice over the initial creek, without fast-forwarding life.
  function winterStart(){
    sky.restore({time:winterStartSeconds,longSummerFrom:0,showers:[]})
    const start=climate.forecast()[1].start-20
    while(climate.time<start){
      const dt=Math.min(1,start-climate.time)
      const pack=climate.pack
      sky.advance(dt)
      winter.advance(dt)
      totals.snow+=(climate.pack-pack+climate.sublimation)*area*h.water.length
      totals.sublimated+=climate.sublimation*area*h.water.length
      ice.advance(dt)
    }
    sky.startMorning()
  }
  return {advance,state,restore,winterStart}
}
