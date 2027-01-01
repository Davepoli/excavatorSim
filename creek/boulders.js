import {N,S,sample} from './hydro.js'

const {abs,min,max,sin,cos,floor,ceil}=Math
const mid=(N-1)/2, strips=5

// The renderer sinks natural stones out of sight when the bed is recut.
// Use the same rule in the solver, even beyond the camera's view.
export const stoneTolerance=.13
export const largeRock=s=>s.sx>.26&&s.sy>.10&&s.sz>.18

// Vertical intersections with the actual non-indexed triangles, rotated
// and stretched exactly as for the gravel instances. Heights are relative
// to the centre so erosion can shift them without rebuilding the profiles.
function triangles(s,positions){
  const c=cos(s.angle),d=sin(s.angle),v=[]
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i)*s.sx,z=positions.getZ(i)*s.sz
    v.push({x:s.x+c*x+d*z,z:s.z+c*z-d*x,y:positions.getY(i)*s.sy})
  }
  return v
}

function intersect(vertices,x,z,band){
  for(let j=0;j<vertices.length;j+=3){
    const a=vertices[j],b=vertices[j+1],c=vertices[j+2]
    const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z
    const det=bx*cz-bz*cx
    if(abs(det)<1e-10)continue
    const u=((x-a.x)*cz-(z-a.z)*cx)/det
    const v=((z-a.z)*bx-(x-a.x)*bz)/det
    if(u<0||v<0||u+v>1)continue
    const y=a.y+u*(b.y-a.y)+v*(c.y-a.y)
    band.lo=min(band.lo,y)
    band.hi=max(band.hi,y)
  }
}

// Sample the passage between cell centres. Testing only the midpoint
// misses a boulder centred on a node. Do this once at valley creation.
function project(faces,rock,vertices,stride){
  const alongX=stride===1,axis=alongX?'x':'z',cross=alongX?'z':'x'
  const u=vertices.map(p=>p[axis]/S+mid),v=vertices.map(p=>p[cross]/S+mid)
  const end=min(N-2,floor(max(...u))),side=min(N-1,floor(max(...v)+.5))
  for(let a=max(0,floor(min(...u)));a<=end;a++){
    for(let b=max(0,ceil(min(...v)-.5));b<=side;b++){
      const i=alongX?a+b*N:b+a*N,key=alongX?i:i+N*N
      for(let k=0;k<strips;k++){
        const across=(b-mid+(k+.5)/strips-.5)*S
        const band={rock,k,lo:Infinity,hi:-Infinity}
        for(let l=0;l<3;l++){
          const along=(a-mid+(l+.5)/3)*S
          intersect(vertices,alongX?along:across,alongX?across:along,band)
        }
        if(band.hi<=band.lo)continue
        let face=faces.get(key)
        if(!face)faces.set(key,face={i,stride,bands:[]})
        face.bands.push(band)
      }
    }
  }
}

export function makeBoulders(h,stones,positions){
  const rocks=[],byFace=new Map()
  for(const s of stones){
    if(!largeRock(s))continue
    const rock={s,y:0,active:false}
    const vertices=triangles(s,positions)
    rocks.push(rock)
    project(byFace,rock,vertices,1)
    project(byFace,rock,vertices,N)
  }
  const faces=Array.from(byFace.values()),cover=new Float64Array(strips)
  function resist(dt){
    const {water,bed,flowX,flowZ}=h
    for(const rock of rocks){
      const s=rock.s
      // The thumb hands placed stones to the existing ballast system,
      // which also tracks their support for logs. Never count them twice.
      const ground=sample(bed,s.x,s.z)
      rock.active=!s.held&&!s.placed&&abs(ground-s.y)<=stoneTolerance
      rock.y=ground+s.offset
    }
    for(const {i,stride,bands} of faces){
      const flow=stride===1?flowX:flowZ,q=flow[i]
      if(!q)continue
      const j=i+stride,sill=max(bed[i],bed[j])
      const level=max(bed[i]+water[i],bed[j]+water[j]),depth=level-sill
      if(depth<=0)continue
      cover.fill(0)
      for(const {rock,k,lo,hi} of bands){
        if(!rock.active)continue
        // Only the wetted silhouette resists the current. Count overlapping
        // stones once per strip and leave the water above their crowns open.
        cover[k]=max(cover[k],min(level,rock.y+hi)-max(sill,rock.y+lo))
      }
      let area=0
      for(let k=0;k<strips;k++)area+=cover[k]
      if(!area)continue
      const blocked=area/(strips*depth),open=1-blocked
      // Shared-face drag, like immersed timber. The head difference
      // sends flow down open side passages. Never add a sideways source.
      flow[i]=open<.001?0:q/(1+dt*1.1*blocked*abs(q)/(2*S*depth*open*open))
    }
  }
  return {faces,resist}
}
