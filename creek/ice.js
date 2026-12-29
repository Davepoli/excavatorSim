// Fractional cover on the existing water surface. A skin of ice slows
// flow and evaporation. The water underneath remains in the same budget.
export function makeIce(h,N,S){
  const {water,flowX,flowZ,climate}=h
  const cover=h.ice=new Float32Array(water.length)
  let pending=0
  h.iceActive=false
  h.iceArea=0
  function measure(){
    let area=0
    for(const f of cover)area+=f
    h.iceActive=area>0
    h.iceArea=area*S*S
  }
  function advance(dt){
    if(!climate.frost&&!h.iceActive){pending=0;return}
    pending+=dt
    if(pending<1)return
    const elapsed=pending
    pending=0
    const cold=climate.frost
    const thaw=Math.max(0,climate.temperature)/460
    for(let i=0;i<water.length;i++){
      const d=water[i]
      if(d<.003){cover[i]=0;continue}
      const u=Math.abs(flowX[i])+Math.abs(i%N?flowX[i-1]:0)
      const v=Math.abs(flowZ[i])+Math.abs(i>=N?flowZ[i-N]:0)
      const current=Math.sqrt(u*u+v*v)/Math.max(.05,2*d)
      const moving=Math.min(1,Math.max(0,(current-.045)/.26))
      const growth=cold*(1-moving)**2/(96+115*Math.min(1,d))
      // Fast current fractures the skin. Shallow quiet margins freeze first.
      const loss=thaw+moving*.055
      cover[i]=Math.max(0,Math.min(1,cover[i]+elapsed*(growth-loss)))
    }
    measure()
  }
  function restore(saved){
    pending=saved?.pending??0
    if(saved?.cover?.length===cover.length)cover.set(saved.cover)
    else cover.fill(0)
    measure()
  }
  const state=()=>({pending,cover:h.iceActive?Array.from(cover):null})
  return {advance,restore,state}
}
