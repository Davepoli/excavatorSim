// Material order is part of the save format. Fractions are by loose volume.
//                  intake  pores(m) bite  slope  scour     dry colour
const strata=[
  ['Topsoil',      1,      .014,    1,    1,      1,      0x8e6d50],
  ['Sand',         2.2,    .009,    1,    .76,    1.15,   0xceb488],
  ['Gravel',       3.6,    .006,    .78,  .91,    .79,    0x928e85],
  ['Clay',         .12,    .018,    .69,  1.27,   .58,    0x9e634a],
  ['Peat',         .52,    .034,    1,    .8,     1,      0x4d3b2e],
  ['Bedrock',      .15,    .003,    .04,  2.3,    .025,   0x73787b],
  ['Silt',         .72,    .016,    .96,  .9,     1,      0xac8c65]
]
const [TOP,SAND,GRAVEL,CLAY,PEAT,ROCK,SILT]=strata.map((_,k)=>k)
const {min,max,sin,cos,exp}=Math
const n=strata.length
const drainageDepth=.6 // metres of soil beneath the pool bed
export const blankSoil=()=>Array(n).fill(0)
const pure=strata.map((_,k)=>blankSoil().map((_,j)=>Number(j===k)))
export function fractions(amounts){
  if(amounts?.length!==n||amounts.some(x=>!Number.isFinite(x)||x<0))return pure[TOP]
  const sum=amounts.reduce((a,b)=>a+b,0)
  return sum?amounts.map(x=>x/sum):pure[TOP]
}
export function combine(a,volume,b,added){
  return a.map((v,k)=>(v*volume+b[k]*added)/(volume+added))
}
export function describe(mix){
  const k=mix.indexOf(max(...mix))
  const clay=Math.round(100*mix[CLAY])
  const label=strata[k][0]
  return {label,clay,purity:Math.round(100*mix[k]),color:strata[k][6],details:mix.map((v,k)=>v>=.005?strata[k][0]+' '+Math.round(v*100)+'%':'').filter(Boolean).join(' · ')}
}

// A column consists of fixed native contacts plus a short stack of actual
// deposits. Removing a placed layer exposes what was underneath, even when
// the whole stack lies below original grade. All contacts use world heights.
export function makeGeology(h,N,S){
  const {bed,original}=h,size=bed.length,half=(N-1)/2
  const field=()=>new Float32Array(size)
  const surface=new Uint8Array(size),sub=new Uint8Array(size)
  const humus=field(),roof=field(),bottom=field(),rock=field(),fracture=field()
  const capacity=field(),intake=field(),drainage=field(),bite=field(),slope=field(),scour=field()
  const fill=field(),seal=field(),lining=field(),packing=field(),depth=field()
  const tint=new Float32Array(4*size),stacks=new Map()
  const palette=strata.map(s=>[16,8,0].map(shift=>((s[6]>>shift&255)/255)**2.2))
  for(let i=0;i<size;i++){
    const j=Math.floor(i/N),x=(i%N-half)*S,z=(j-half)*S
    const base=original[i],bank=base-h.reference[j]
    const bar=sin(.37*x+.19*z)+cos(.52*z-.21*x)
    const fold=sin(.18*x-.21*z)+.61*cos(.35*x+.12*z)+.37*sin(.53*z+.15*x)
    const creek=h.initialWater[i]>.01
    surface[i]=creek?(bar>.34?SAND:GRAVEL):bank<.27&&bar<-.46?PEAT:TOP
    sub[i]=bar>.1?SAND:GRAVEL
    humus[i]=base-(creek?.12:.23+.055*bar)
    // Undulating clay lenses, with shallow exposures on the starting bank.
    const exposure=1.48*exp(-((x+4.4)**2/12+(z+4.5)**2/9))
    const cover=max(0,.99+.65*fold+.18*bar-exposure+(creek?.48:0))
    roof[i]=base-cover
    rock[i]=base-3.54-.37*cos(.23*z+.16*x)-.28*sin(.31*x-.27*z)
    bottom[i]=max(rock[i],roof[i]-max(0,.86+.48*cos(.3*z-.12*x)+.32*sin(.22*x+.18*z)))
    fracture[i]=.4+1.6*max(0,sin(.8*x+.32*z))**6
  }
  // Returns the material and lower contact at an unfilled elevation.
  function native(i,y){
    if(y>original[i])return [TOP,original[i]] // legacy spoil
    if(y<=rock[i])return [ROCK,-Infinity]
    if(y<=bottom[i])return [GRAVEL,rock[i]]
    if(y<=roof[i])return [CLAY,bottom[i]]
    if(y<=humus[i])return [sub[i],max(roof[i],bottom[i])]
    return [surface[i],max(humus[i],roof[i],bottom[i])]
  }
  function nativeIntake(i,id){
    return strata[id][1]*(id===ROCK?fracture[i]:1)
  }
  // A legacy cut or fill can leave the bed and its deposit contacts out
  // of sync. Honour the actual terrain. Keep known material where it lies,
  // clip overlaps and treat unrecorded fill as ordinary spoil, never clay.
  function reconcile(i,height){
    const stack=stacks.get(i)
    if(!stack)return
    let ceiling=height
    const repaired=[]
    for(let k=stack.length-1;k>=0;k--){
      const layer=stack[k],hi=min(ceiling,layer.hi)
      if(!(hi>layer.lo))continue
      if(hi<ceiling)repaired.push({lo:hi,hi:ceiling,pack:0,mix:pure[TOP]})
      repaired.push({...layer,hi})
      ceiling=layer.lo
    }
    if(repaired.length)stacks.set(i,repaired.reverse())
    else stacks.delete(i)
  }
  function refresh(i){
    const old=stacks.get(i)
    if(old&&old.at(-1).hi!==bed[i])reconcile(i,bed[i])
    const stack=stacks.get(i),top=stack?.at(-1)
    const base=stack?stack[0].lo:bed[i]
    const [id]=native(i,base)
    const mix=top?.mix??pure[id]
    let clay=0,packed=0,barrier=0,fines=0
    const nativePerm=nativeIntake(i,id)
    const floor=bed[i]-drainageDepth
    let resistance=0,pores=0,deepResistance=0
    if(stack)for(const layer of stack){
      const d=layer.hi-layer.lo,f=layer.mix[CLAY]
      clay+=d*f
      packed+=d*f*layer.pack
      barrier+=d*f*f*(.36+.64*layer.pack)
      fines+=d*layer.mix[SILT]
      // Resolve the top 12 cm as a series of permeable strata. A dusting
      // of sand or silt must not instantly replace the pore store below.
      const share=max(0,layer.hi-max(layer.lo,bed[i]-.12))/.12
      if(layer.hi>floor){
        let permeability=0
        for(let k=0;k<n;k++){
          // Excavated rock is loose rubble, unlike rock still in place.
          const s=strata[k===ROCK?GRAVEL:k]
          permeability+=layer.mix[k]*s[1]
          pores+=share*layer.mix[k]*s[2]
        }
        resistance+=share/permeability
        deepResistance+=(layer.hi-max(layer.lo,floor))/permeability
      }
    }
    // A permeable surface can sit on a natural clay lens. Follow the
    // native contacts below any placed material without changing the stack.
    for(let y=base;y>floor;){
      const [kind,contact]=native(i,y),low=max(floor,contact)
      deepResistance+=(y-low)/nativeIntake(i,kind)
      y=low
    }
    // Exclude settled silt when looking for constructed ridges in excavated channels.
    fill[i]=max(0,bed[i]-base-fines)
    lining[i]=clay
    packing[i]=clay?packed/clay:0
    // Resistances act in series. A thin skin of fines can help but it
    // cannot substitute for a continuous compacted clay blanket.
    seal[i]=min(.993,1-exp(-19*barrier)*(.30+.70*exp(-22*fines)))
    depth[i]=base>bottom[i]&&roof[i]>bottom[i]?max(0,bed[i]-min(base,roof[i])):-1
    let cut=0,angle=0,erode=0,r=0,g=0,b=0
    for(let k=0;k<n;k++)if(mix[k]){
      const f=mix[k],s=strata[top&&k===ROCK?GRAVEL:k]
      cut+=f*s[3];angle+=f*s[4];erode+=f*s[5]
      r+=f*palette[k][0];g+=f*palette[k][1];b+=f*palette[k][2]
    }
    const remaining=max(0,1-(bed[i]-base)/.12)
    capacity[i]=strata[id][2]*remaining+pores
    intake[i]=(1-seal[i])/(remaining/nativePerm+resistance)
    // Both surface intake and the soil column limit downward flow.
    drainage[i]=min(intake[i],(1-seal[i])*drainageDepth/deepResistance)
    bite[i]=cut*(1-.18*packing[i])
    slope[i]=angle
    scour[i]=erode*(1-.55*packing[i])
    const exposed=top||id!==TOP
    tint[i*4]=exposed?r:0;tint[i*4+1]=exposed?g:0;tint[i*4+2]=exposed?b:0
    tint[i*4+3]=clay>.001?-max(.04,seal[i]):depth[i]<0?0:max(0,1-depth[i]/1.1)
  }
  function take(i,from,to,amounts){
    if(to>=from)return
    if(h.woodland)h.woodland.humus[i]*=max(0,1-(from-to)/.08)
    if(stacks.has(i)&&stacks.get(i).at(-1).hi!==from)reconcile(i,from)
    const stack=stacks.get(i)
    let y=from
    while(stack?.length&&y>to){
      const layer=stack.at(-1),low=max(to,layer.lo)
      if(amounts)for(let k=0;k<n;k++)amounts[k]+=(y-low)*S*S*layer.mix[k]
      if(low===layer.lo)stack.pop()
      else layer.hi=low
      y=low
    }
    if(stack&&!stack.length)stacks.delete(i)
    while(amounts&&y>to){
      const [id,contact]=native(i,y),low=max(to,contact)
      amounts[id]+=(y-low)*S*S
      y=low
    }
    refresh(i)
  }
  function place(i,lo,hi,mix=pure[TOP]){
    if(hi<=lo)return
    if(h.woodland)h.woodland.humus[i]*=max(0,1-(hi-lo)/.08)
    if(stacks.has(i)&&stacks.get(i).at(-1).hi!==lo)reconcile(i,lo)
    let stack=stacks.get(i)
    if(!stack){stack=[];stacks.set(i,stack)}
    const top=stack.at(-1)
    if(top&&!top.pack&&(top.mix===mix||top.mix.every((v,k)=>v===mix[k])))top.hi=hi
    else stack.push({lo,hi,mix,pack:0})
    // Repeated grading can lay hundreds of slivers. Blend the deepest
    // pair by volume, keeping the surface and recent interfaces intact.
    while(stack.length>10){
      const [a,b]=stack,va=a.hi-a.lo,vb=b.hi-b.lo
      const mix=combine(a.mix,va,b.mix,vb)
      const pack=mix[CLAY]?(a.pack*va*a.mix[CLAY]+b.pack*vb*b.mix[CLAY])/((va+vb)*mix[CLAY]):0
      stack.splice(0,2,{lo:a.lo,hi:b.hi,mix,pack})
    }
    refresh(i)
  }
  function compact(i,work){
    const stack=stacks.get(i)
    if(!stack||!lining[i]||work<=0)return
    for(const layer of stack){
      const cover=bed[i]-layer.hi
      if(cover<.32)layer.pack=1-(1-layer.pack)*exp(-work*(1-cover/.32))
    }
    refresh(i)
  }
  // Label the built core by volume. A film of recently deposited silt
  // on the surface should not rename a whole gravel or clay embankment.
  function core(i){
    const stack=stacks.get(i)
    if(!stack)return 'Topsoil'
    const amounts=blankSoil()
    for(const {lo,hi,mix} of stack)
      for(let k=0;k<n;k++)amounts[k]+=(hi-lo)*mix[k]
    return describe(fractions(amounts)).label
  }
  function inspect(i){
    const stack=stacks.get(i),layer=stack?.at(-1)
    const [id,low]=native(i,bed[i])
    return {...describe(layer?.mix??pure[id]),thickness:bed[i]-(layer?.lo??low),
      depth:depth[i],clay:lining[i],pack:packing[i],seal:seal[i],intake:intake[i],capacity:capacity[i]}
  }
  function state(){
    return Array.from(stacks,([i,layers])=>[i,layers.map(l=>[l.lo,l.hi,l.pack,...l.mix])])
  }
  function restore(saved,change){
    stacks.clear()
    if(saved)for(const [i,layers] of saved){
      stacks.set(i,layers.map(([lo,hi,pack,...mix])=>({lo,hi,pack,mix})))
      reconcile(i,bed[i])
    }
    for(let i=0;i<size;i++){
      if(!saved&&change?.[i]>0)place(i,bed[i]-change[i],bed[i],pure[SILT])
      else refresh(i)
    }
  }
  restore()
  return h.geology={core,fill,capacity,intake,drainage,bite,slope,scour,seal,tint,inspect,state,restore,take,place,compact,
    settle:(i,lo,hi)=>place(i,lo,hi,pure[SILT])}
}
