import {makeGeology,blankSoil,fractions} from './geology.js'
import {tributaries,tributaryBed,makeWatershed} from './tributaries.js'

// Heights, distances and times are in metres and seconds. Water is a depth,
// while flowX[i] and flowZ[i] are face discharges (m²/s) towards +x and +z.
export const N = 209, S = 0.5
const half = (N - 1) / 2, count = N * N, area = S * S
const sea = z => -0.008 * z
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
function smooth(a, b, x) {
  const f = clamp((x - a) / (b - a), 0, 1)
  return f*f*(3-2*f)
}
function hash(x,z) {
  let a = Math.imul(x, 374761393) + Math.imul(z, 668265263)
  a = Math.imul(a ^ (a >>> 13), 1274126177)
  return (a ^ (a >>> 16)) / 2147483648
}
function noise(x,z,scale) {
  x = x/scale + 199.4
  z = z/scale + 48.8
  const i = Math.floor(x), j = Math.floor(z)
  const u = smooth(0, 1, x-i), v = smooth(0, 1, z-j)
  const a = hash(i,j)*(1-u) + hash(i+1,j)*u
  const b = hash(i,j+1)*(1-u) + hash(i+1,j+1)*u
  return a*(1-v)+b*v
}

export function channel(z) {
  const d = Math.max(0, Math.abs(z)-5)
  return .14*Math.sin(.53*z) + Math.sign(z)*smooth(0,9,d) *
    (3.4*Math.sin(.157*d) - 1.65*Math.sin(.072*d))
}

// Continuous valley function shared by the grid and optional distant scenery.
export function elevation(x, z) {
  const d = Math.abs(x-channel(z))
  const bar = noise(x,z,3.8)
  const detail = .029*noise(x,z,1.3) + .014*noise(x,z,.63)
  const shore = 2.22 + .37*noise(x,z,7) + .16*bar
  const h = (.695 + .079*noise(0,z,9))
  const bed = h*((d/shore)**1.55 - 1) + .058*bar + detail
  const toe = d - shore
  // A low alluvial bench with an old side channel and two spill points.
  const right = smooth(-1,1,x-channel(z))
  const plain = right*smooth(-34,-20,z)*(1-smooth(-1,7,z))
  const saddle = .16*Math.exp(-((z+4.8)**2)/5) + .10*Math.exp(-((z+16)**2)/9)
  const bank = .52 - plain*(.205+saddle) + .09*bar
  const beach = smooth(4,8,z)*(1-smooth(8,15,z))*(1-right)
  const berm = bank*(1 - Math.exp(-Math.max(0,toe)*1.8)) - beach*.2
  const oxbow = Math.exp(-((x-8-2.2*Math.sin(z*.39))**2)/14)
  const floodplain = .54 + .1*bar - plain*(.31 + .15*oxbow)
  const terrace = berm + (floodplain-berm)*smooth(.9,3.6,toe)
  const high = Math.max(0, toe-4.3-7*plain)
  const slope = .038*high + .0059*high**2 + smooth(0,14,high)*
     (1.9*noise(x,z,14) + .66*noise(x,z,5.6) + .22*bar)
  const valley = terrace + Math.max(.015*high,slope) + detail
  let y = bed + (valley-bed)*smooth(-.22,.63,toe)
  const pad = (1-smooth(1.6,3.45,Math.abs(x+6.85))) * (1-smooth(2,5,Math.abs(z)))
  y += (.54+detail*.32-y)*pad
  return sea(z)+y
}

// On the cutover reach a natural levee and an old extraction track divide
// the floodplain into two backswamps. A shallow gravel chute still carries
// high flows around the east end of the starter dam.
function loggedBed(x,z,y) {
  const across=x-channel(z)
  const d=Math.abs(across)
  const bank=smooth(2.5,4.4,d)*(1-smooth(8,16,d))
  const terrace=y+.63*bank*Math.max(smooth(9,17,-z),smooth(5,12,z))
  if(across<0)return terrace
  const chute=Math.exp(-(z*z)/9)
  const levee=4.15+.28*noise(x,z,5)+2.4*chute
  const inland=across-levee
  const rim=Math.max(x-29+1.6*noise(x,z,7),-32-z+1.6*Math.sin(x*.48),z-9+1.7*Math.sin(x*.31))
  if(rim>6)return terrace
  const spill=smooth(1.9,3,across)*(1-smooth(4.5,6.6,across))*Math.exp(-(z*z)/11)
  const gravel=terrace+(.045+sea(z)-terrace)*spill
  const notch=Math.exp(-((z+5)**2)/3)
  const track=11.4+1.25*Math.sin(.28*z)
  const ridge=Math.max(-inland,rim)
  const crest=1.09+sea(z)+.1*noise(x,z,4)-.29*notch+.51*smooth(8,26,-z)
  const ground=.225+sea(z)*.58+.095*noise(x,z,3.8)+.035*noise(x,z,1.2)
  const hummocks=.56*smooth(.25,.91,noise(x,z,2.4))
  const road=(.76-.23*notch+.08*noise(x,z,6))*(1-smooth(.12,1.8,Math.abs(x-track)))
  const basin=ground+Math.max(hummocks,road)
  const blended=crest+(basin-crest)*smooth(.1,1.8-.35*notch,-ridge)
  const outside=Math.max(smooth(.1,1.9,-inland),smooth(.1,6,rim))
  return blended+(gravel-blended)*outside
}

// Two rock riffles drop the stream between three logging benches. The
// reference level sets the initial water profile and capillary wetness;
// subsequent inflow, head and overtopping are solved on the usual grid.
function shelf(z) {
  return 1-smooth(-13,-9,z)-smooth(5,9,z)
}

// Relict bends cut into the east bank. Overlapping scour pools leave
// narrow throats, tributary coves and projecting spurs between the bends.
function pool(x,z,cx,cz,rx,rz,slope) {
  const u=x-cx,v=z-cz-u*slope
  return (u/rx)**2+(v/rz)**2
}

function backwaters(x,z,y) {
  const warp=smooth(6,14,x)
  const u=x+warp*(1.9*noise(x,z,6)+.64*Math.sin(.63*z))
  const v=z+warp*(2.85*Math.sin(.29*x)+1.85*noise(x,z,10)+.46*noise(x,z,3))
  const r=Math.sqrt(Math.min(
    pool(u,v,11,-23.4,8.2,7,-.18),pool(u,v,19,-20.3,9.3,6.7,.26),
    pool(u,v,27,-18.5,6.4,4.6,-.23),pool(u,v,14,-29,4.7,5.1,-.5),
    pool(u,v,10,-2.5,6.7,6.4,.17),pool(u,v,18,-4.5,8,4.9,-.08),
    pool(u,v,26,-.4,7.8,6.4,.21),pool(u,v,29,-6.5,3.4,3.6,.15),
    pool(u,v,16,.5,4.6,4.6,-.16),
    pool(u,v,11.7,15.2,6.4,6.2,-.27),pool(u,v,16,21.8,6.8,6.3,.18),
    pool(u,v,23.4,16,6.3,7.2,-.19),pool(u,v,21,23,4.2,5,.3)
  ))
  const detail=noise(x,z,2.4),drift=noise(x,z,6.2)
  const gravel=.16+.15*r*r+.082*drift+.045*detail+.022*noise(x,z,.83)
  const hummocks=.33*smooth(.32,.92,detail)+.39*Math.exp(-pool(u,v,19,19,2.2,2.8,-.25))
  const hills=1.2+.49*drift+.17*detail+Math.max(0,y-1.6)*smooth(20,40,x)
  const rim=smooth(.94,1.54+.26*drift,r)
  const grade=shelf(v-1.25)+sea(v)
  return grade+(gravel+hummocks)*(1-rim)+hills*rim
}

// On the valley's steep side a buried channel snakes behind the low
// alluvial bank. Its broad mouths are diggable straight across the bank.
// The undisturbed bank itself remains high enough to drive along.
function westBends(x,z,d,grade,y) {
  if(x> -2 || x< -44 || Math.abs(z)>35)return y
  const drift=noise(x,z,5),detail=noise(x,z,1.8)
  const warp=smooth(7,21,-x)
  const u=x+warp*(1.55*drift+.61*Math.sin(z*.64))
  const v=z+warp*(1.55*Math.cos(.32*x)+1.4*noise(x,z,8))
  const high=Math.min(pool(u,v,-15,-22,7.1,6.4,-.28),pool(u,v,-22.3,-18,8.6,5.3,-.38),
    pool(u,v,-26,-24,7.2,5,.16))
  const mid=Math.min(pool(u,v,-14,-4,6.8,4.7,.1),pool(u,v,-19,-1,6.3,6.9,-.65),
    pool(u,v,-24,3,8.5,4.3,.24),pool(u,v,-23,-6.8,6.5,4.3,.32))
  const low=Math.min(pool(u,v,-13,14,6.6,4.6,-.38),pool(u,v,-17,20,6.3,5,-.35),
    pool(u,v,-24,22.5,8.4,5.4,.33),pool(u,v,-26.7,17,5.7,5.3,.28))
  const r=Math.sqrt(Math.min(high,mid,low))
  if(r>1.92)return y
  const upper=Math.exp(-4*high),middle=Math.exp(-4*mid),lower=Math.exp(-4*low)
  const datum=(1.18*upper+.018*middle-1.125*lower)/(upper+middle+lower)
  // Rocky spurs divide overlapping swales and make each one a pond
  // instead of an uninterrupted shortcut around the main creek.
  const spur=1.35*(1-smooth(.02,.74,Math.min(Math.abs(high-mid),Math.abs(low-mid))))
  const hummock=.57*smooth(.35,.95,noise(x,z,2.7))
  const bottom=datum+.10+.18*r*r+.067*drift+.037*detail+hummock+spur
  const bank=grade+.64+.078*drift+.04*detail
  const inside=(1-smooth(.86,1.8+.11*drift,r))*smooth(8.15,12.5,-x)
  const sill=smooth(2.4,4,d)*(1-smooth(8,13,-x))*(1-smooth(1.05,1.78,r))
  const shoulder=y+sill*Math.min(0,bank-y)
  return shoulder+(bottom-shoulder)*inside
}

function terracedBed(x,z,y) {
  const across=x-channel(z),d=Math.abs(across)
  const step=shelf(z),base=sea(z)
  const bank=smooth(2.5,4.4,d)*(1-smooth(8,16,d))
  const west=smooth(5,17,-x)
  const rise=west? shelf(z+west*(4.8*Math.sin(.24*x)+2.5*noise(x,z,9))):step
  const natural=y+rise+.31*bank*smooth(6,11,Math.abs(z))
  if(across<0)return westBends(x,z,d,step+base,natural)
  if(z< -42 || z>38 || x>42)return natural
  const reach=z< -11?-18:z<7?0:18
  const along=z-reach
  const spill=Math.exp(-along*along/10)
  const chute=smooth(1.9,3,across)*(1-smooth(4.5,6.6,across))*spill
  const gravel=natural+(base+step+.045-natural)*chute
  const notch=Math.exp(-((along+5)**2)/3.2)
  const levee=4.1+.2*noise(x,z,5)+2.4*spill
  const inland=across-levee
  const crest=base+step+1.06+.08*noise(x,z,4)-.27*notch
  const width=1.8+(reach===0?-.3:.5)*notch
  const height=crest+(backwaters(x,z,y)-crest)*smooth(.1,width,inland)
  const outside=Math.max(smooth(.1,1.9,-inland),smooth(35,42,-z),smooth(31,38,z),smooth(34,42,x))
  return height+(gravel-height)*outside
}

export function sample(field, x, z) {
  const a = clamp(x/S+half,0,N-1), b = clamp(z/S+half,0,N-1)
  const ix = Math.min(N-2,Math.floor(a)), iz = Math.min(N-2,Math.floor(b))
  const i = iz*N+ix, u = a-ix, v = b-iz
  return (field[i]*(1-u)+field[i+1]*u)*(1-v)
       + (field[i+N]*(1-u)+field[i+N+1]*u)*v
}

// Local-inertial shallow-water equation, discretized on staggered faces.
// The higher bed forms a sill. A dry ridge cannot transmit water uphill.
// Semi-implicit Manning drag and the critical-flow limit keep rapids bounded.
function discharge(q, ba, bb, da, db, dt) {
  const a = ba+da, b = bb+db, h = Math.max(a,b)-Math.max(ba,bb)
  if (h < 0.00015) return 0
  const gravity = 9.81, n = .047
  const drag = gravity*dt*n*n / (h*h*Math.cbrt(h))
  const next = (q + dt*gravity*h*(a-b)/S) / (1 + drag*Math.abs(q))
  // Momentum left over from a draining cell cannot export water from dry land.
  if ((next>0 && !da) || (next<0 && !db)) return 0
  const limit = .96*h*Math.sqrt(gravity*h)
  return clamp(next,-limit,limit)
}

// Project a log onto the cross section normal to a flow direction. A trunk
// across the current covers its full span; one pointing downstream presents
// mainly its end. Share each strip between the two nearest staggered faces so
// a narrow floating log still resists the current between grid lines.
function woodStrips(faces,a,b,r,along,across,stride) {
  const u=a[across], span=b[across]-u, rise=b.y-a.y
  const endOn=Math.abs(span)<1e-6
  const tilt=endOn?1:Math.hypot(1,rise/span)
  const lo=Math.min(u,b[across])-r, hi=Math.max(u,b[across])+r
  const first=Math.max(0,Math.ceil(lo/S+half-.5))
  const last=Math.min(N-1,Math.floor(hi/S+half+.5))
  for(let k=first;k<=last;k++){
    const center=(k-half)*S
    const left=Math.max(lo,center-S/2), right=Math.min(hi,center+S/2)
    if(right-left<1e-7)continue
    const offset=(left+right)*.5-u
    const t=endOn?.5:clamp(offset/span,0,1)
    const y=a.y+t*rise
    const edge=offset-t*span
    const thickness=Math.sqrt(Math.max(0,r*r-edge*edge))
    const extent=thickness*tilt+(endOn?.5*Math.abs(rise):0)
    const bottom=Math.max(Math.min(a.y,b.y)-r,y-extent)
    const top=Math.min(Math.max(a.y,b.y)+r,y+extent)
    const position=(a[along]+t*(b[along]-a[along]))/S+half-.5
    if(position<=-1 || position>=N-1)continue
    const start=Math.floor(position)
    for(let j=start;j<=start+1;j++){
      const weight=1-Math.abs(position-j)
      if(j<0 || j>=N-1 || weight<=0)continue
      const i=j*stride+k*(stride===1?N:1), key=stride===1?i:i+count
      let face=faces.get(key)
      if(!face)faces.set(key,face={i,stride,strips:[],sections:null})
      face.strips.push({left,right,bottom,top,weight})
    }
  }
}

function addWood(faces,a,b,radius) {
  if(!(radius>0))return
  woodStrips(faces,a,b,radius,'x','z',1)
  woodStrips(faces,a,b,radius,'z','x',N)
}

// Sum the union of horizontal intervals between consecutive log elevations.
// A duplicate strip then adds no resistance, and a raised log leaves a gap.
// A strip shared 30/70 between faces should contribute to a complete jam on
// the first only 30% of the time. Interpolate the loss, not the aperture.
function woodSections(strips) {
  if(strips.length===1){
    const {left,right,bottom,top,weight}=strips[0]
    return [{weight,threshold:weight,bands:[{bottom,top,width:(right-left)/S}]}]
  }
  const weights=[...new Set(strips.map(s=>s.weight))].sort((a,b)=>a-b)
  const sections=[]
  let prev=0
  for(const w of weights){
    const active=strips.filter(s=>s.weight>=w).sort((a,b)=>a.left-b.left)
    const cuts=[...new Set(active.flatMap(s=>[s.bottom,s.top]))].sort((a,b)=>a-b)
    const bands=[]
    for(let k=1;k<cuts.length;k++){
      const bottom=cuts[k-1], top=cuts[k]
      let end=-Infinity, width=0
      for(const s of active){
        if(s.top<=bottom||s.bottom>=top||s.right<=end)continue
        width+=s.right-Math.max(s.left,end)
        end=s.right
      }
      if(width>0)bands.push({bottom,top,width:width/S})
    }
    sections.push({weight:w-prev,threshold:w,bands})
    prev=w
  }
  return sections
}

function coveredDepth(bands,sill,level) {
  let covered=0
  for(const {bottom,top,width} of bands){
    covered+=width*Math.max(0,Math.min(top,level)-Math.max(bottom,sill))
  }
  return covered
}

export class Hydro {
  constructor(level='classic',{layers=false,reducedFlow=true}={}) {
    this.terraced=level==='expert'
    this.logged=this.terraced||level==='logged'||level==='logged-v1'
    const springs=this.terraced||level==='logged'
    const waterline=z=>sea(z)+(this.terraced?shelf(z):0)
    this.tributaries=springs?tributaries(channel,waterline):[]
    this.rain=0;this.rainRate=0;this.springRate=0
    this.reference=new Float64Array(N)
    this.soilHead=this.terraced?new Float32Array(count):null
    this.bed = new Float32Array(count)
    this.water = new Float32Array(count)
    this.turbidity = new Float32Array(count)
    this.lastScoopTurbidity = 0
    this.lastScoopSilt = 0
    this.rutDepth = new Float32Array(count)
    this.tracer = new Float32Array(count)
    this.wet = new Float32Array(count)
    this.flowX = new Float32Array(count)
    this.flowZ = new Float32Array(count)
    this.woodFaces = new Map()
    this.inlet = new Float32Array(N)
    // Select before warmup. The starting water mask also determines
    // wetland credit, groundwater heads and the original bank vegetation.
    this.reducedFlow=reducedFlow&&level!=='logged-v1'
    this.inflow=this.reducedFlow
      ? (this.terraced?.86:springs?1.05:1.65)
      : (this.terraced?.96:springs?1.15:1.75)
    let weights = 0
    for (let j=0; j<N; j++) {
      const z = (j-half)*S
      const head=this.reference[j]=waterline(z)
      for (let k=0; k<N; k++) {
        const x = (k-half)*S, i = j*N+k
        const natural=elevation(x,z)
        const valley=this.terraced?terracedBed(x,z,natural):this.logged?loggedBed(x,z,natural):natural
        const base=this.bed[i]=springs?tributaryBed(this.tributaries[z<0?0:1],x,z,valley,head):valley
        // A low hollow beyond the levee starts dry, even when it lies
        // below the elevation of the creek on the opposite side.
        const datum=this.terraced?head-smooth(3.2,6,Math.abs(x-channel(z)))*Math.max(0,head-base+.32):head
        if(this.soilHead)this.soilHead[i]=datum
        const depth = this.water[i] = Math.max(0,datum-base)
        this.wet[i] = 1-smooth(.015,.39,base-datum)
        this.flowZ[i] = depth**(5/3)*Math.sqrt(.008)/.047
        if (!j) weights += this.inlet[k] = depth**(5/3)
      }
    }
    for (let k=0; k<N; k++) this.inlet[k] /= S*weights
    this.original = this.bed.slice()
    // Let the lower expert discharge travel past both riffles and reach
    // the downstream boundary before taking the initial flood reference.
    const warmup=springs?1850:680
    for (let i=0; i<warmup; i++) this._advance(.0625)
    this.initialWater = this.water.slice()
    if(layers)makeGeology(this,N,S)
    this.watershed=makeWatershed(this,N,S)
  }

  weatherState() { return this.watershed?.state()??null }
  restoreWeather(saved,tick=0) { this.watershed.restore(saved,tick) }

  ground(x,z) { return sample(this.bed,x,z) }
  depth(x,z) { return sample(this.water,x,z) }
  iced(x,z) { return this.iceActive&&sample(this.ice,x,z)>.22 }
  thawMud(x,z) { return sample(this.slush,x,z) }
  moisture(x,z) { return sample(this.wet,x,z) }

  setWood(bodies,brush=[]) {
    // Branches resist flow but cannot earn structural credit as logs.
    this.projects?.setWood?.(bodies)
    this.woodFaces.clear()
    for(const {a,b,radius} of bodies)addWood(this.woodFaces,a,b,radius)
    for(const {x,y,z,angle,length,radius} of brush){
      if(!(length>0))continue
      const dx=.5*length*Math.cos(angle), dz=-.5*length*Math.sin(angle)
      addWood(this.woodFaces,{x:x-dx,y,z:z-dz},{x:x+dx,y,z:z+dz},radius)
    }
  }

  // Inspect the closest face normal to the flow. Drag is interpolated, but
  // for placement use the actual geometry assigned to this face (ties count).
  woodCoverage(x,z,axis) {
    const alongX=axis==='x', stride=alongX?1:N
    const k=clamp(Math.round(x/S+half-(alongX?.5:0)),0,alongX?N-2:N-1)
    const j=clamp(Math.round(z/S+half-(alongX?0:.5)),0,alongX?N-1:N-2)
    const i=j*N+k, next=i+stride
    const bottom=Math.max(this.bed[i],this.bed[next])
    const top=Math.max(bottom,this.bed[i]+this.water[i],this.bed[next]+this.water[next])
    const result={blocked:0,bottom,top,y:(bottom+top)/2,gap:top-bottom}
    const face=this.woodFaces.get(alongX?i:i+count)
    if(!face||top===bottom)return result
    face.sections??=woodSections(face.strips)
    const core=face.sections.find(s=>s.threshold>=.5)
    if(!core)return result
    result.blocked=clamp(coveredDepth(core.bands,bottom,top)/(top-bottom),0,1)
    if(!result.blocked)return result

    // A short fork can leave a taller opening beside its tip than above it.
    // Check each strip of constant vertical coverage, from the sill upward.
    const wet=face.strips.filter(s=>s.weight>=.5&&s.bottom<top&&s.top>bottom)
      .sort((a,b)=>a.bottom-b.bottom)
    const left=((alongX?j:k)-half-.5)*S
    const cuts=[left,left+S,...wet.flatMap(s=>[s.left,s.right])].sort((a,b)=>a-b)
    result.gap=0
    function consider(lo,hi){
      if(hi-lo>result.gap+1e-7){
        result.gap=hi-lo
        result.y=(lo+hi)/2
      }
    }
    for(let n=1;n<cuts.length;n++){
      if(cuts[n]-cuts[n-1]<1e-7)continue
      let base=bottom
      for(const s of wet){
        if(s.left>=cuts[n]||s.right<=cuts[n-1])continue
        consider(base,s.bottom)
        base=Math.max(base,s.top)
      }
      consider(base,top)
    }
    return result
  }

  step(dt) {
    // Deep excavations increase gravity-wave speed. Keep the Courant number
    // below the 2-D stability limit even during time acceleration.
    while (dt>1e-10) {
      const maxStep=Math.min(.0625,.61*S/Math.sqrt(9.81*this.maxDepth))
      const step=dt/Math.ceil(dt/maxStep)
      this._advance(step)
      dt-=step
    }
  }

  _advance(dt) {
    this.watershed?.advance(dt)
    const b = this.bed, d = this.water, fx = this.flowX, fz = this.flowZ
    const wet = this.wet, scale = dt/S, last = count-N
    // Weather modulates upstream discharge. Downstream is an open boundary
    // with an extrapolated bed slope and a one-way rating curve.
    for (let k=0;k<N;k++) {
      d[k] += scale*this.inflow*this.inlet[k]
      const h = d[last+k]
      fz[last+k] = h > 0 ? Math.min(h**(5/3)*Math.sqrt(.008)/.047,h*.96*Math.sqrt(9.81*h)) : 0
    }
    for (let j=0; j<count; j+=N) {
      const end = j+N-1
      for (let i=j; i<=end; i++) {
        if (i<end && (d[i] || d[i+1] || fx[i])) {
          fx[i] = discharge(fx[i],b[i],b[i+1],d[i],d[i+1],dt)
        }
        if (j<last && (d[i] || d[i+N] || fz[i])) {
          fz[i] = discharge(fz[i],b[i],b[i+N],d[i],d[i+N],dt)
        }
      }
    }
    // Ice drag is applied once to each shared face before flux limiting.
    // Water beneath the cover can still move through a dam or spillway.
    if(this.iceActive){
      const cover=this.ice
      for(let i=0;i<count;i++){
        if(fx[i]&&i%N<N-1)fx[i]/=1+dt*1.6*(cover[i]+cover[i+1])
        if(fz[i]&&i<last)fz[i]/=1+dt*1.6*(cover[i]+cover[i+N])
      }
    }
    // Apply quadratic form drag to the shared face flux, never to the water
    // storage or soil. Both the gap beneath a trunk and water spilling over
    // it remain open. A small residual aperture represents leaks in a jam.
    for(const [key,face] of this.woodFaces){
      const {i,stride}=face, j=i+stride
      const flow=stride===1?fx:fz
      if(!flow[i])continue
      const sill=Math.max(b[i],b[j]), level=Math.max(b[i]+d[i],b[j]+d[j])
      const h=level-sill
      if(h<=0)continue
      // Cache geometry only for faces carrying water. Reclip the same bands
      // every substep so digging a gap or overtopping immediately vents a jam.
      face.sections??=woodSections(face.strips)
      let loss=0
      for(const {weight,bands} of face.sections){
        const covered=coveredDepth(bands,sill,level)
        const blocked=covered/h, open=Math.max(.07,1-blocked)
        loss+=1.1*weight*blocked/(open*open)
      }
      if(loss){
        const seal=this.climate.seals.get(key)||0
        flow[i]/=1+dt*loss*(1+2.6*seal)*Math.abs(flow[i])/(2*S*h)
      }
    }
    this.boulders?.resist(dt)
    // A donor can only export the water it owns. Limit each outgoing face
    // exactly once so deposits displace water without creating or losing it.
    for (let i=0; i<count; i++) {
      const h = d[i]
      if (!h) continue
      const out = Math.max(0,fx[i])+Math.max(0,fz[i])
        - (i ? Math.min(0,fx[i-1]) : 0) - (i>=N ? Math.min(0,fz[i-N]) : 0)
      if (out*scale > h) {
        const factor = h/(out*scale)
        if (fx[i]>0) fx[i] *= factor
        if (fz[i]>0) fz[i] *= factor
        if (i && fx[i-1]<0) fx[i-1] *= factor
        if (i>=N && fz[i-N]<0) fz[i-N] *= factor
      }
    }
    // Transport actual sediment using the limited fluxes and donor depths.
    // Machine disturbance has its own short-lived visual turbidity tracer.
    this.pond?.flux(dt)
    this.erosion?.transport(dt)
    const tracers=this.turbidity, next=this.tracer, settling=Math.exp(-dt/7)
    const dry = Math.exp(-dt*(1+(this.climate?.drought||0))/65)
    let maximum=0
    for (let i=0; i<count; i++) {
      const h = Math.max(0,d[i]+scale*((i ? fx[i-1] : 0)+(i>=N ? fz[i-N] : 0)-fx[i]-fz[i]))
      if(h>.004){
        const left=i?Math.max(0,fx[i-1]):0, right=Math.max(0,-fx[i])
        const back=i>=N?Math.max(0,fz[i-N]):0, front=Math.max(0,-fz[i])
        const inputs=left+right+back+front
        const influx=(left?left*tracers[i-1]:0)+(right?right*tracers[i+1]:0)
          +(back?back*tracers[i-N]:0)+(front?front*tracers[i+N]:0)
        next[i]=clamp((tracers[i]*Math.max(0,h-inputs*scale)+influx*scale)*settling/h,0,1)
      }else next[i]=0
      d[i] = h
      if(h>maximum)maximum=h
      if (h>.002) wet[i]=1
      else if (wet[i]>0) {
        const datum=this.soilHead?this.soilHead[i]:this.reference[Math.floor(i/N)]
        const base = 1-smooth(.015,.39,b[i]-datum)
        wet[i] = base + (wet[i]-base)*dry
      }
    }
    this.turbidity=next;this.tracer=tracers
    this.maxDepth=maximum
    this.erosion?.exchange(dt)
    this.pond?.sample()
  }

  // A tread displaces yielding soil into low berms alongside the track.
  // Limit compaction at each grid point so idling cannot carve a trench.
  rut(x,z,yaw,scale=1) {
    const c=Math.cos(yaw),s=Math.sin(yaw)
    const offset=scale<1?1.422*scale:1.14
    for(const side of [-1,1]){
      const tx=x+side*s*offset,tz=z+side*c*offset
      const k=Math.round(tx/S+half),j=Math.round(tz/S+half)
      if(k<4||j<4||k>=N-4||j>=N-4)continue
      const i=k+j*N
      // A loaded track is supported by an intact sheet until it fails.
      if(this.iceActive&&this.ice[i]>.01)continue
      if(this.climate?.pack)this.iceSheet.pack(i,.63)
      this.geology?.compact(i,.65)
      const softness=Math.min(1,this.wet[i]+.28*this.slush[i])*(1-.80*this.frozen[i]),limit=(.024+.145*softness)*scale
      const delta=Math.min(limit-this.rutDepth[i],(.006+.031*softness)*scale*scale)*(this.geology?.bite[i]??1)
      if(delta<=.00001)continue
      const q=Math.round(s*1.55*scale)+N*Math.round(c*1.55*scale)
      this.rutDepth[i]+=delta
      const before=this.bed[i],left=this.bed[i-q],right=this.bed[i+q]
      this.bed[i]-=delta;this.bed[i-q]+=delta*.5;this.bed[i+q]+=delta*.5
      if(this.geology){
        const amounts=blankSoil()
        this.geology.take(i,before,this.bed[i],amounts)
        const mix=fractions(amounts)
        this.geology.place(i-q,left,this.bed[i-q],mix)
        this.geology.place(i+q,right,this.bed[i+q],mix)
      }
      if(this.water[i]>.01)this.turbidity[i]=1
    }
  }

  flooded() {
    let n=0
    for (let i=0;i<count;i++) {
      if (this.initialWater[i] < .012 && this.water[i] > .055) n++
    }
    return n*area
  }

  dig(x,z,radius,amount) { return this._soil(x,z,radius,amount,-1) }
  drop(x,z,radius,amount,mix,spread=false) { return this._soil(x,z,radius,amount,1,mix,spread) }

  // Two world-space tooth edges {left, right}, before and after the linkage
  // moves. Integrate the strip between them, never a disc around the target.
  cutSoil(from,to,capacity,compact=false) { return this._sweep(from,to,capacity,false,compact) }
  cutWater(from,to,capacity) {
    this.lastScoopTurbidity=this.lastScoopSilt=0
    return this._sweep(from,to,capacity,true)
  }

  _sweep(from,to,capacity,liquid,compact=false) {
    this.lastFrost=0
    if(!liquid&&this.geology)this.lastSoil=blankSoil()
    if(!(capacity>0) || !Number.isFinite(capacity))return 0
    const a=from.left,b=from.right,c=to.left,d=to.right
    const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)
    const travel=Math.max(distance(a,c),distance(b,d)),span=Math.max(distance(a,b),distance(c,d))
    if(!(travel>1e-7 && span>1e-7) || !Number.isFinite(travel+span))return 0
    const steps=Math.ceil(travel/(S/8)), strips=Math.ceil(span/(S/10))
    const {bed,water}=this
    const field=liquid?water:bed
    // A grid column can take many frames to cross. Remember the top of
    // its uncut face while it touches the edge, so averaging a partial cut
    // over the cell doesn't artificially reduce the next slice's thickness.
    const prev=this._cutFace
    const continuous=prev && prev.liquid===liquid && distance(prev.left,a)<.01 && distance(prev.right,b)<.01
    let active=continuous?prev.cells:null
    let moved=0,sediment=0,xmin=N,zmin=N,xmax=0,zmax=0
    for(let n=0;n<steps && moved<capacity;n++){
      const t=(n+.5)/steps, cells=new Map()
      const ex=(b.x-a.x)*(1-t)+(d.x-c.x)*t, ez=(b.z-a.z)*(1-t)+(d.z-c.z)*t
      const width=Math.hypot(ex,ez)/strips
      for(let m=0;m<strips;m++){
        const u=(m+.5)/strips
        const dx=(c.x-a.x)*(1-u)+(d.x-b.x)*u
        const dy=(c.y-a.y)*(1-u)+(d.y-b.y)*u
        const dz=(c.z-a.z)*(1-u)+(d.z-b.z)*u
        const x=a.x+(b.x-a.x)*u+t*dx, y=a.y+(b.y-a.y)*u+t*dy, z=a.z+(b.z-a.z)*u+t*dz
        if(Math.max(Math.abs(x),Math.abs(z))>half*S)continue
        const k=Math.round(x/S+half),j=Math.round(z/S+half),i=j*N+k
        const bottom=liquid?bed[i]:this.original[i]-4.4
        const top=bed[i]+(liquid?water[i]:0)
        if(y>=top || top<=bottom || y>=this.ground(x,z)+(liquid?this.depth(x,z):0))continue
        // Project motion normal to the teeth. Going sideways sweeps no
        // ground. A downward penetration also displaces the 12 cm lip.
        const swept=Math.abs(dx*ez-dz*ex)/(steps*strips)
        const plunge=Math.max(0,Math.min(top,y-dy/(2*steps))-Math.max(bottom,y+dy/(2*steps)))
        if(swept<1e-12 && !plunge)continue
        let cell=cells.get(i)
        if(!cell){
          cell={i,k,j,top:Math.max(top,active?.get(i)?.top??top),floor:field[i],volume:0}
          cells.set(i,cell)
        }
        const lip=Math.max(y,bottom)
        cell.floor=Math.min(cell.floor,liquid?lip-bed[i]:lip)
        cell.volume+=swept*(cell.top-lip)+width*.12*plunge
      }
      active=cells
      let total=0
      for(const cell of cells.values()){
        const available=(field[cell.i]-cell.floor)*area
        if(!liquid)cell.volume*=(this.geology?.bite[cell.i]??1)*(1-(compact?.73:.45)*this.frozen[cell.i])
        cell.volume=Math.min(cell.volume,available)
        total+=cell.volume
      }
      if(!(total>0))continue
      const fraction=Math.min(1,(capacity-moved)/total)
      for(const {i,k,j,volume} of cells.values()){
        const before=field[i]
        field[i]=before-volume*fraction/area
        const delta=before-field[i]
        if(!(delta>0))continue
        moved+=delta*area
        if(this.iceActive)this.iceSheet.fracture(i)
        if(liquid)sediment+=this._withdraw(i,k,j,before)*area
        else{
          this.lastFrost+=delta*area*this.frozen[i]
          this.frozen[i]*=Math.max(0,1-delta/.36)
          if(this.climate?.pack)this.iceSheet.pack(i)
          this.geology?.take(i,before,field[i],this.lastSoil)
          this.turbidity[i]=Math.min(1,this.turbidity[i]+delta*5)
          this.rutDepth[i]=Math.max(0,this.rutDepth[i]-delta)
          xmin=Math.min(xmin,k);xmax=Math.max(xmax,k)
          zmin=Math.min(zmin,j);zmax=Math.max(zmax,j)
        }
      }
    }
    this._cutFace={liquid,left:{x:c.x,y:c.y,z:c.z},right:{x:d.x,y:d.y,z:d.z},cells:active}
    if(moved>0){
      if(liquid){
        this.lastScoopTurbidity=sediment/moved
        this.lastScoopSilt*=area/moved
        this._measureDepth()
      }else this._slump(xmin,xmax,zmin,zmax)
    }
    return Math.min(capacity,moved)
  }

  // Removing a fraction of a well-mixed cell removes the same fraction
  // of suspended fines and outgoing momentum.
  _withdraw(i,k,j,before) {
    const {water,turbidity,flowX,flowZ}=this
    const after=water[i], ratio=after/before
    const sediment=(before-after)*turbidity[i]
    if(this.sediment){
      const removed=this.sediment[i]*(1-ratio)
      this.lastScoopSilt+=removed
      this.sediment[i]-=removed
    }
    if(!after)turbidity[i]=0
    if(flowX[i]>0)flowX[i]*=ratio
    if(flowZ[i]>0)flowZ[i]*=ratio
    if(k && flowX[i-1]<0)flowX[i-1]*=ratio
    if(j && flowZ[i-N]<0)flowZ[i-N]*=ratio
    return sediment
  }

  // Volumes are in m³. The operator can blend lastScoopTurbidity across
  // partial loads, then pass the saved concentration when emptying the bucket.
  scoopWater(x,z,volume) {
    this.lastScoopTurbidity=this.lastScoopSilt=0
    return this._transfer(x,z,volume,true,0)
  }

  pourWater(x,z,volume,turbidity=this.lastScoopTurbidity,concentration=this.lastScoopSilt) {
    return this._transfer(x,z,volume,false,clamp(turbidity,0,1),concentration)
  }

  _transfer(x,z,volume,scoop,silt,concentration=0) {
    if(!(volume>0) || !Number.isFinite(volume) || Math.max(Math.abs(x),Math.abs(z))>half*S)return 0
    this._cutFace=null
    const radius=1.13, cells=[]
    const {water,turbidity,flowX,flowZ}=this
    const x0=Math.max(0,Math.ceil(half+(x-radius)/S)), x1=Math.min(N-1,Math.floor(half+(x+radius)/S))
    const z0=Math.max(0,Math.ceil(half+(z-radius)/S)), z1=Math.min(N-1,Math.floor(half+(z+radius)/S))
    let available=0, weights=0
    for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
      const i=j*N+k, dx=(k-half)*S-x, dz=(j-half)*S-z
      const w=1-(dx*dx+dz*dz)/(radius*radius)
      if(w<=0 || (scoop && !water[i]))continue
      cells.push({i,j,k,w,dx,dz})
      available+=water[i]
      weights+=scoop?w*water[i]:w
    }
    if(!cells.length)return 0
    const requested=volume/area
    const fraction=scoop?Math.min(1,requested/available):0
    const mean=scoop?weights/available:0
    let moved=0, sediment=0, rounding=0
    for(const {i,j,k,w,dx,dz} of cells){
      const before=water[i]
      // Take more at the centre, but keep each removed fraction in [0,1].
      // The weighted deviations sum to zero. At full withdrawal every
      // available cell drains, including thin water at the edge of a bank.
      const share=scoop?before*fraction*(1+(1-fraction)*(w-mean)):requested*w/weights
      const delta=Math.max(0,share+rounding)
      water[i]=scoop?Math.max(0,before-delta):before+delta
      const after=water[i], change=Math.abs(after-before)
      rounding+=share-change  // carry Float32 rounding to the next cell
      if(!change)continue
      if(this.iceActive)this.iceSheet.fracture(i)
      moved+=change
      if(scoop){
        sediment+=this._withdraw(i,k,j,before)
      }else{
        turbidity[i]=(before*turbidity[i]+change*silt)/after
        if(this.sediment)this.sediment[i]+=change*concentration
        this.wet[i]=1
        // Add an outward impulse on the donor side of each staggered face.
        // Cap it at the shallow-water speed limit, including tiny pours.
        const limit=after*Math.min(2.4,.96*Math.sqrt(9.81*after))
        const push=change*1.35/radius
        if(k<N-1 && dx>-S/2)flowX[i]=Math.min(limit,flowX[i]+push*(dx+S/2))
        if(k>0 && dx<S/2)flowX[i-1]=Math.max(-limit,flowX[i-1]+push*(dx-S/2))
        if(j<N-1 && dz>-S/2)flowZ[i]=Math.min(limit,flowZ[i]+push*(dz+S/2))
        if(j>0 && dz<S/2)flowZ[i-N]=Math.max(-limit,flowZ[i-N]+push*(dz-S/2))
      }
    }
    if(scoop && moved){
      this.lastScoopTurbidity=sediment/moved
      this.lastScoopSilt/=moved
    }
    this._measureDepth()
    return Math.min(volume,moved*area)
  }

  _measureDepth() {
    // The next accelerated step may immediately encounter a deeper pool.
    const water=this.water
    let peak=0
    for(let i=0;i<count;i++)if(water[i]>peak)peak=water[i]
    this.maxDepth=peak
  }

  _soil(x,z,radius,amount,sign,mix,spread) {
    if(sign<0&&this.geology)this.lastSoil=blankSoil()
    if(sign>0&&this.geology)mix=fractions(mix)
    if (!(amount>0)) return 0
    this._cutFace=null
    const a=x/S+half, b=z/S+half, r=Math.max(.85,radius/S)
    const xmin=Math.max(0,Math.floor(a-r)), xmax=Math.min(N-1,Math.ceil(a+r))
    const zmin=Math.max(0,Math.floor(b-r)), zmax=Math.min(N-1,Math.ceil(b+r))
    const bed=this.bed, weights=[]
    let total=0
    for (let j=zmin; j<=zmax; j++) for (let k=xmin; k<=xmax; k++) {
      const w=1-((k-a)**2+(j-b)**2)/(r*r)
      if (w<=0) continue
      // A spread pass lays a flat blanket with a feathered rim.
      const weight=spread?Math.min(1,w*3):w*w
      weights.push(j*N+k,weight)
      total+=weight
    }
    if (!total) return 0
    let moved=0
    for (let k=0;k<weights.length;k+=2) {
      const i=weights[k], before=bed[i]
      const delta=amount*weights[k+1]/(total*area)
      this.turbidity[i]=Math.min(1,this.turbidity[i]+delta*5)
      this.rutDepth[i]=Math.max(0,this.rutDepth[i]-delta)
      const floor=this.original[i]-4.4
      bed[i]=sign>0 ? before+delta : Math.max(floor,before-delta*(this.geology?.bite[i]??1))
      if(this.iceActive&&before!==bed[i])this.iceSheet.fracture(i)
      if(this.climate?.pack&&before!==bed[i])this.iceSheet.pack(i)
      if(sign>0){
        this.geology?.place(i,before,bed[i],mix)
        if(spread)this.projects?.placeCell(i,bed[i]-before)
      }else this.geology?.take(i,before,bed[i],this.lastSoil)
      moved+=sign*(bed[i]-before)*area
    }
    this._slump(xmin,xmax,zmin,zmax)
    return Math.max(0,moved)
  }

  _slump(xmin,xmax,zmin,zmax) {
    // Pairwise conservative talus relaxation. Saturated banks and soft spoil
    // collapse more easily than dry earth; untouched rocky slopes are stable.
    const bed=this.bed, wet=this.wet, original=this.original
    const x0=Math.max(1,xmin-8), x1=Math.min(N-2,xmax+8)
    const z0=Math.max(0,zmin-8), z1=Math.min(N-2,zmax+8)
    for (let t=0;t<12;t++) {
      let largest=0
      for (let j=z0; j<=z1; j++) for (let k=x0; k<=x1; k++) {
        const i=j*N+k
        for (let m=0;m<4;m++) {
          const p=i+(m===0?1:m===1?N:m===2?N-1:N+1)
          const dz=bed[i]-bed[p]
          if (Math.abs(dz)<.33) continue
          const high=dz>0?i:p,low=dz>0?p:i
          const slope=(.99-.32*Math.max(wet[i],wet[p]))*(this.geology?.slope[high]??1)*(1+.29*this.frozen[high]-.16*this.slush[high])
          const limit=Math.max(Math.abs(original[i]-original[p]),slope*S*(m<2?1:Math.SQRT2))
          const excess=Math.abs(dz)-limit
          if (excess<.0005) continue
          const transfer=.43*excess*Math.sign(dz)
          const from=bed[high],to=bed[low]
          bed[i]-=transfer
          bed[p]+=transfer
          if(this.geology){
            const amounts=blankSoil()
            this.geology.take(high,from,bed[high],amounts)
            this.geology.place(low,to,bed[low],fractions(amounts))
          }
          largest=Math.max(largest,excess)
        }
      }
      if (largest<.001) break
    }
  }
}
