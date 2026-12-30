// The weather model budgets a mean depth of snow water. Shares sum to
// the number of cells, so drifts change where melt lands, never its volume.
const {min,max,round,exp}=Math
export function makeWinterGround(h,N,S){
  const c=h.climate,n=h.bed.length
  const share=new Float64Array(n).fill(1),delta=new Float64Array(n)
  const frozen=h.frozen=new Float32Array(n),slush=h.slush=new Float32Array(n)
  let pending=0,active=false,reset=false
  const local=i=>c.pack*share[i]
  function push(i,dx,dz,travel){
    const j=i+round(dx)+round(dz)*N
    if(!c.pack||j<0||j>=n||Math.abs(i%N-j%N)>1)return
    const loose=max(0,share[i]-(h.snowPacked?.[i]||0)/c.pack)
    const moved=min(loose*(1-exp(-travel*5)),max(0,.085/c.pack-share[j]))
    share[i]-=moved
    share[j]+=moved
    if(moved&&h.snowPacked)h.snowPacked[j]*=.8
  }
  function drift(dt){
    const dx=round(Math.cos(c.windAngle)),dz=round(Math.sin(c.windAngle))
    const offset=dx+dz*N
    delta.fill(0)
    for(let i=N+1;i<n-N-1;i++){
      if(i%N===0||i%N===N-1)continue
      const j=i+offset
      const shelter=max(0,h.bed[i-offset]-h.bed[i])+((h.woodFaces?.has(i)||h.woodFaces?.has(i+n)) ? .45 : 0)
      const loose=max(0,share[i]-(h.snowPacked?.[i]||0)/c.pack)
      const exposure=1/(1+9*shelter+3*(h.bankCover?.[i]||0))
      const head=h.bed[i]+local(i)*10-h.bed[j]-local(j)*10
      const flux=min(loose*.22,dt*loose*exposure*c.wind*.027*max(0,min(2,1+head*6)),max(0,3-share[j]))
      delta[i]-=flux
      delta[j]+=flux
    }
    for(let i=0;i<n;i++)share[i]+=delta[i]
  }
  function advance(dt){
    if(reset){share.fill(1);reset=false}
    if(c.melt&&!c.pack)reset=true // keep shares for the last melt tick
    if(!c.frost&&!active&&!c.pack)return
    if(c.snow&&c.pack){
      // Fresh snow is spread evenly over old drifts.
      const fresh=min(1,c.precipitation*dt/(c.pack+c.sublimation))
      for(let i=0;i<n;i++)share[i]+=(1-share[i])*fresh
    }
    pending+=dt
    if(pending<4)return
    const t=pending
    pending=0
    if(c.pack&&c.wind>.24)drift(t)
    active=false
    const thaw=min(1,max(0,c.temperature)/6)
    for(let i=0;i<n;i++){
      const cold=c.frost/(1+local(i)*78+min(15,h.water[i]*100))
      const f=frozen[i],wet=h.wet[i]
      const ice=min(1,f+t*cold*(.38+.62*wet)/420)
      frozen[i]=max(0,ice-t*(thaw/215+min(.01,h.water[i]*.024)))
      slush[i]=min(1,slush[i]*exp(-t/220)+max(0,f-frozen[i])*(.6+wet))
      if(slush[i]<.001)slush[i]=0
      if(frozen[i]||slush[i])active=true
    }
  }
  function state(){
    return {pending,active,share:c.pack?share.slice():null,
      frozen:active?frozen.slice():null,slush:active?slush.slice():null}
  }
  function restore(s){
    pending=s?.pending||0;active=!!s?.active;reset=false
    for(const [a,b,d] of [[share,s?.share,1],[frozen,s?.frozen,0],[slush,s?.slush,0]]){
      if(b?.length===n&&b.every(v=>Number.isFinite(v)&&v>=0))a.set(b)
      else a.fill(d)
    }
  }
  return h.winterGround={advance,push,local,share,state,restore}
}
