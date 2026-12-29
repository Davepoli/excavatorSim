import { N, S } from './hydro.js'

const half = (N-1)/2, reach = 17
const { min, max, abs, sqrt } = Math

// Pure mixer controls. Scan only grid points inside earshot, once per audio
// control tick. Using the fixed water grid keeps narrow spills audible when
// the camera moves, without ray casting or allocating individual emitters.
export function sampleCreek(hydro,x,z,rx,rz) {
  const { water,bed,flowX,flowZ } = hydro
  const x0=max(0,Math.ceil(half+(x-reach)/S)), x1=min(N-1,Math.floor(half+(x+reach)/S))
  const z0=max(0,Math.ceil(half+(z-reach)/S)), z1=min(N-1,Math.floor(half+(z+reach)/S))
  let stream=0, rapids=0, side=0
  for(let j=z0;j<=z1;j++){
    const dz=(j-half)*S-z
    for(let k=x0;k<=x1;k++){
      const i=j*N+k, h=water[i]
      if(h<.012)continue
      const dx=(k-half)*S-x, r2=dx*dx+dz*dz
      if(r2>=reach*reach)continue

      // Average opposing face discharges before converting to m/s. Suppress
      // trickles on almost dry cells, where dividing by depth amplifies noise.
      const qx=flowX[i], qz=flowZ[i]
      const u=(qx+(k?flowX[i-1]:qx))*.5, v=(qz+(j?flowZ[i-N]:qz))*.5
      const speed=min(4,sqrt(u*u+v*v)/max(.06,h))
      const wet=min(1,h/.24), current=max(0,speed-.09)
      // Moving water crossing a step in free-surface elevation releases
      // energy even if the flow slows as it reaches the pool below a spill.
      const level=bed[i]+h
      const jumpX=k<N-1?max(0,abs(qx)-.008)*max(0,abs(level-bed[i+1]-water[i+1])-.025):0
      const jumpZ=j<N-1?max(0,abs(qz)-.008)*max(0,abs(level-bed[i+N]-water[i+N])-.025):0
      const fast=max(0,speed-1.14)
      const fade=1-r2/(reach*reach), range=1+r2/12
      const gain=S*S*fade*fade/(range*sqrt(range))
      const flow=gain*wet*current*current
      const white=gain*(wet*fast*fast+40*(jumpX+jumpZ))
      stream+=flow
      rapids+=white
      side+=(flow+white)*(dx*rx+dz*rz)/sqrt(1+r2)
    }
  }
  return {
    stream:stream/(stream+9),
    rapids:rapids/(rapids+4),
    pan:min(1,max(-1,side/(stream+rapids+.02)))
  }
}
