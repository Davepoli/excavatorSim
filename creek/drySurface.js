import * as T from 'three'

// Tile a small warped network of drying fissures once. A mipmapped sample
// lets the lines taper away in the distance without shimmering in survey.
export function dryCracks(){
  const size=384,cells=13,data=new Uint8Array(size*size)
  const seeds=new Float32Array(cells*cells*2)
  let seed=9347
  for(let i=0;i<seeds.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    seeds[i]=.08+.84*seed/4294967296
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const a=2*Math.PI*x/size,b=2*Math.PI*y/size
    const u=x*cells/size+.16*Math.sin(5*b+3*a)+.038*Math.sin(22*b-10*a)+.014*Math.cos(53*b+21*a)
    const v=y*cells/size+.13*Math.sin(5*a-b)+.042*Math.cos(14*a+9*b)+.01*Math.sin(42*a-36*b)
    const p=Math.floor(u),q=Math.floor(v)
    let near=4,next=4
    for(let j=q-1;j<=q+1;j++)for(let i=p-1;i<=p+1;i++){
      const n=2*((i+cells)%cells+cells*((j+cells)%cells))
      const dx=u-i-seeds[n],dy=v-j-seeds[n+1],d=dx*dx+dy*dy
      if(d<near){next=near;near=d}else if(d<next)next=d
    }
    const edge=Math.sqrt(next)-Math.sqrt(near)
    data[y*size+x]=255*(1-T.MathUtils.smoothstep(edge,.009,.071))
  }
  const map=new T.DataTexture(data,size,size,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
