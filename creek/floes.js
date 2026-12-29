// Detached pieces are part of the existing water column. They exchange
// momentum with the flow and one another without adding water when they melt.
export const floeLimit=100
export function makeFloes(h,N,S){
  const list=h.floes=[],mid=(N-1)/2
  const {bed,water,flowX,flowZ,ice}=h
  function cell(x,z){
    const u=Math.round(x/S)+mid,v=Math.round(z/S)+mid
    return u<0||v<0||u>=N||v>=N?-1:v*N+u
  }
  function detach(i,thickness,dx,dz){
    if(thickness<.009||water[i]<.025||!bed)return
    const x=(i%N-mid)*S,z=(Math.floor(i/N)-mid)*S
    const a=2.4*i+thickness*44
    for(const sign of [-1,1]){
      const u=sign*Math.cos(a),v=sign*Math.sin(a)
      if(list.length===floeLimit)list.shift()
      const r=S*(.285+.111*sign*Math.cos(i))
      list.push({x:x+u*S*.22,z:z+v*S*.22,y:bed[i]+water[i],vx:dx+.53*u,vz:dz+.53*v,
        vy:sign*.31,r,angle:a,spin:sign*1.7,t:thickness})
    }
  }
  function drift(dt){
    if(!list.length)return
    const fade=(.0004+Math.max(0,h.climate.temperature)*.00023)*dt
    for(let n=list.length-1;n>=0;n--){
      const p=list[n],i=cell(p.x,p.z)
      const d=water[i]
      p.t-=fade
      if(i<0||d<.01||ice[i]>.7||p.t<.005){
        list.splice(n,1)
        continue
      }
      const inv=.5/Math.max(.05,d)
      const u=(flowX[i]+(i%N?flowX[i-1]:0))*inv
      const v=(flowZ[i]+(i>=N?flowZ[i-N]:0))*inv
      const drag=1-Math.exp(-dt*(1.9+.38/p.r))
      p.vx+=(u-p.vx)*drag
      p.vz+=(v-p.vz)*drag
      p.spin*=Math.exp(-dt*1.24)
      p.angle+=dt*p.spin
      // Damped heave around the floating waterline, with a small freeboard.
      p.vy+=dt*((bed[i]+d+.1*p.t-p.y)*61-p.vy*7)
      p.y+=dt*p.vy
      const x=p.x+p.vx*dt,z=p.z+p.vz*dt
      const open=k=>k>=0&&water[k]>.01&&ice[k]<.66
      if(open(cell(x,p.z)))p.x=x
      else {p.vx*=-.28;p.spin+=p.vz*.17}
      if(open(cell(p.x,z)))p.z=z
      else {p.vz*=-.28;p.spin-=p.vx*.17}
      for(let j=n+1;j<list.length;j++){
        const q=list[j],dx=q.x-p.x,dz=q.z-p.z,span=p.r+q.r
        const square=dx*dx+dz*dz
        if(square>=span*span||square<1e-10)continue
        const dist=Math.sqrt(square),nx=dx/dist,nz=dz/dist
        const approach=(p.vx-q.vx)*nx+(p.vz-q.vz)*nz
        const m=p.r*p.r*p.t,k=q.r*q.r*q.t
        const impulse=(Math.max(0,approach)*1.25+(span-dist)*5)/(m+k)
        p.vx-=impulse*k*nx;p.vz-=impulse*k*nz
        q.vx+=impulse*m*nx;q.vz+=impulse*m*nz
      }
    }
  }
  return {list,detach,drift}
}
