// Shallow, unconfined mobile water above a slowly varying regional datum.
// Depths are metres of water per unit area. Four-neighbour transfers are
// simultaneous and capped at a quarter of a donor's mobile water per face.
const {min,max,exp}=Math
const yieldFraction=.046
export function makeGroundwater(h,N,S,totals){
  const n=N*N,area=S*S,mid=(N-1)/2
  const field=()=>new Float64Array(n)
  const base=field(),mobile=field(),head=field(),delta=field(),conduct=field()
  const returnRate=new Float32Array(n),rechargeRate=new Float32Array(n)
  const lens=new Map()
  // The two perched springs retain their existing budgets. They can also
  // collect water routed in from outside their original catchments.
  for(const s of h.tributaries||[])for(let dz=-4;dz<=4;dz+=S)for(let dx=-4;dx<=4;dx+=S){
    if(dx*dx+dz*dz>16)continue
    const x=mid+Math.round((s.x+dx)/S),z=mid+Math.round((s.z+dz)/S)
    if(x>=0&&x<N&&z>=0&&z<N)lens.set(z*N+x,s)
  }
  for(let i=0;i<n;i++){
    const original=h.original[i],regional=h.soilHead?.[i]??h.reference[Math.floor(i/N)]
    // Bedrock relief follows the original hillside. Excavating does not
    // move the water table down along with the bucket.
    const depth=min(1.65,.17+.39*max(0,original-regional))
    base[i]=h.initialWater[i]>.012?original+h.initialWater[i]:original-depth
  }
  function table(i){
    return lens.get(i)?.table??(base[i]+mobile[i]/yieldFraction)
  }
  function recharge(i,depth){
    if(!(depth>0))return
    mobile[i]+=depth
    totals.recharged+=depth*area
  }
  function exchange(i,j,t){
    const diff=head[i]-head[j]
    const from=diff>0?i:j,to=diff>0?j:i
    if(!mobile[from])return
    const perm=min(conduct[from],conduct[to])
    const q=min(mobile[from]*.24,Math.abs(diff)*t*perm)
    delta[from]-=q;delta[to]+=q
  }
  function advance(dt,c){
    delta.fill(0)
    const {water,wet,geology}=h
    for(let i=0;i<n;i++){
      head[i]=table(i)
      const roots=h.bankCover?.[i]||0
      const paths=min(1,h.rutDepth[i]*9)
      conduct[i]=(geology?.drainage[i]??1)*(1-.48*paths*(1-roots))*(1-.66*(h.frozen?.[i]||0))
    }
    const t=dt*.000081/area
    for(let i=0;i<n;i++){
      if(i%N!==N-1)exchange(i,i+1,t)
      if(i<n-N)exchange(i,i+N,t)
    }
    let discharge=0,transpired=0
    const forest=h.woodland
    const summer=c.season==='Summer'
    const demand=summer?dt*(.000000095+.000000055*(c.heat||0)):0
    const deepLoss=1-exp(-dt*(1+.65*c.drought)/18500)
    for(let i=0;i<n;i++){
      returnRate[i]=0
      rechargeRate[i]=delta[i]*3600000/dt
      mobile[i]+=delta[i]
      if(forest)forest.uptake[i]=0
      if(mobile[i]<=0)continue
      const spring=lens.get(i)
      if(spring){
        const captured=mobile[i]*(1-exp(-dt/65))
        mobile[i]-=captured
        spring.reserve+=captured*area
        totals.captured+=captured*area
        continue
      }
      const roots=h.bankCover?.[i]||0
      const woody=forest?.roots[i]||0
      if(woody&&demand){
        // Only accessible mobile recharge can be transpired. Never draw
        // down the regional datum, the fixed spring lens or surface water.
        const reach=min(1,max(0,(table(i)-h.bed[i]+1.3)/.95))
        const taken=min(mobile[i],demand*woody*reach)
        mobile[i]-=taken
        transpired+=taken
        forest.uptake[i]=taken*3600000/dt
      }
      const drained=mobile[i]*deepLoss*(1-.39*roots)*(1-.23*woody)
      mobile[i]-=drained
      totals.deepLoss+=drained*area
      // Capillary contact wets a bank but never awards flooded area.
      // Return flow stops once the surface and aquifer equalise.
      const rise=table(i)-h.bed[i]
      if(rise>-.15)wet[i]=max(wet[i],min(.96,(rise+.15)*5))
      const surplus=rise-water[i]
      if(surplus<=0)continue
      const available=min(mobile[i],surplus*yieldFraction/(1+yieldFraction))
      const transfer=min(available,dt*.000015*min(1,surplus/.18)*conduct[i])
      const before=water[i]
      water[i]=before+transfer
      const added=water[i]-before
      // Charge only representable depth increments on the Float32 surface.
      if(added>available){water[i]=before;continue}
      h.pond?.source(i,'springs',added)
      mobile[i]-=added
      discharge+=added
      returnRate[i]=added*3600000/dt
    }
    // treeUptake is the groundwater component of the total drying loss.
    totals.soilDrying+=transpired*area
    totals.treeUptake=(totals.treeUptake||0)+transpired*area
    h.seepRate=discharge*area/dt
    totals.returned+=discharge*area
    totals.springs+=discharge*area
  }
  function restore(s){
    mobile.fill(0);returnRate.fill(0);rechargeRate.fill(0)
    h.seepRate=0
    if(s?.mobile?.length!==n)return
    for(let i=0;i<n;i++){
      const d=s.mobile[i]
      if(Number.isFinite(d)&&d>0)mobile[i]=d
    }
  }
  return h.aquifer={table,recharge,advance,returnRate,rechargeRate,restore,
    state:()=>({mobile:Array.from(mobile)}),get volume(){return mobile.reduce((a,b)=>a+b,0)*area}}
}
