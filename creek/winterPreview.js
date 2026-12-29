import {N,S} from './hydro.js'

// Opt-in practice start only. Leave the regular scenarios and saved grids
// alone. A shallow hollow on the cleared bench lets either machine reach
// the frozen water in seconds without changing the creek's inlet.
export function winterPreview(h){
  if(h.terraced){
    const mid=(N-1)/2
    for(let j=-10;j<=10;j++)for(let k=-13;k<=-5;k++){
      const i=mid+k+(mid+j)*N,x=k*S,z=j*S
      const u=(x+4.32+.13*Math.cos(z*1.7))/1.76
      const v=(z-.55+.24*Math.sin(x*3.1))/4.3
      const shape=1-u*u-v*v
      if(shape<=0)continue
      const before=h.bed[i]
      h.bed[i]=Math.min(before,.51-.44*shape)
      h.geology?.take(i,before,h.bed[i])
      const depth=Math.max(0,.325-h.bed[i])
      if(!depth)continue
      h.water[i]=depth
      h.wet[i]=1
      h.soilWater[i]=h.geology?.capacity[i]??.014
    }
  }
  h.watershed.winterStart()
}
