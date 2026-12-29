import {Vector3 as V,MathUtils} from 'three'

const {min,max,sqrt,abs}=Math
const unit=x=>MathUtils.clamp(x,0,1)
const u=new V(),v=new V(),w=new V(),normal=new V(),p=new V(),q=new V(),delta=new V()

// Both halves of a trunk carry equal mass. A shove at one end has more
// leverage than one in the middle. Share it by volume and contact position.
function distribute(a,b,f,g,vector,amount,velocity){
  const first=velocity?'va':'a',last=velocity?'vb':'b'
  a[first].addScaledVector(vector,amount*(1-f)*a.invMass)
  a[last].addScaledVector(vector,amount*f*a.invMass)
  b[first].addScaledVector(vector,-amount*(1-g)*b.invMass)
  b[last].addScaledVector(vector,-amount*g*b.invMass)
}

function contact(a,b,f,g){
  const reach=a.radius+b.radius
  normal.subVectors(p.lerpVectors(a.a,a.b,f),q.lerpVectors(b.a,b.b,g))
  const d2=normal.lengthSq()
  if(d2>(reach+.0005)**2)return
  const distance=sqrt(d2)
  if(distance>.000001)normal.multiplyScalar(1/distance)
  else{
    // Old saves may have coincident axes. Separate crossing logs vertically
    // and identical parallel logs sideways without injecting kinetic energy.
    normal.crossVectors(u,v)
    if(normal.lengthSq()<1e-8)normal.set(-u.z,0,u.x)
    if(normal.lengthSq()<1e-8)normal.set(1,0,0)
    normal.normalize()
    if(normal.y<0)normal.negate()
  }
  const k=1/(a.invMass*((1-f)**2+f*f)+b.invMass*((1-g)**2+g*g))
  const depth=min(.08,max(0,reach-distance))
  if(depth>0)distribute(a,b,f,g,normal,k*depth,false)

  delta.subVectors(p.lerpVectors(a.va,a.vb,f),q.lerpVectors(b.va,b.vb,g))
  const speed=delta.dot(normal)
  if(speed<0){
    distribute(a,b,f,g,normal,-k*speed,true)
    // Bark friction resists sliding along a neighbouring trunk. Limit it
    // by the compressive impulse so unsupported logs can still roll away.
    delta.addScaledVector(normal,-speed)
    const friction=min(1,-.68*speed/max(.000001,delta.length()))
    distribute(a,b,f,g,delta,-k*friction,true)
    a.hitSpeed=max(a.hitSpeed,-speed)
  }
  a.touching=b.touching=true
  if(a.driven||b.driven){
    a.driven=b.driven=true
    a.placed=b.placed=true
  }
}

// Closest points on two finite segments, including skew and end contacts.
// Nearly parallel trunks need contacts at both ends of the overlap to
// support a stack without seesawing around a single closest point.
function solvePair(a,b){
  u.subVectors(a.b,a.a);v.subVectors(b.b,b.a);w.subVectors(a.a,b.a)
  const uu=u.lengthSq(),vv=v.lengthSq(),uv=u.dot(v),uw=u.dot(w),vw=v.dot(w)
  if(min(uu,vv)<1e-10)return
  const determinant=uu*vv-uv*uv
  let f=determinant>1e-10*uu*vv?unit((uv*vw-vv*uw)/determinant):0
  const g=unit((vw+f*uv)/vv)
  f=unit((g*uv-uw)/uu)
  if(determinant<.06*uu*vv){
    const l=unit(-uw/uu),r=unit((uv-uw)/uu)
    if(abs(r-l)*sqrt(uu)>.04){
      contact(a,b,l,unit((vw+l*uv)/vv))
      contact(a,b,r,unit((vw+r*uv)/vv))
      if(determinant<1e-7*uu*vv||f<=min(l,r)||f>=max(l,r))return
    }
  }
  contact(a,b,f,g)
}

// Sweep along X before testing full segments. Only logs that can exchange
// pressure in this substep enter the iterative solve.
export function findPairs(loose,pairs){
  pairs.length=0
  for(const t of loose){
    const {a,b}=t,r=t.radius+.025
    t.lowX=min(a.x,b.x)-r;t.highX=max(a.x,b.x)+r
    t.lowY=min(a.y,b.y)-r;t.highY=max(a.y,b.y)+r
    t.lowZ=min(a.z,b.z)-r;t.highZ=max(a.z,b.z)+r
    t.invMass=1/(max(.35,t.length)*t.radius*t.radius)
  }
  loose.sort((a,b)=>a.lowX-b.lowX)
  for(let i=0;i<loose.length;i++){
    const a=loose[i]
    for(let j=i+1;j<loose.length;j++){
      const b=loose[j]
      if(b.lowX>a.highX)break
      if(a.highY<b.lowY||a.lowY>b.highY||a.highZ<b.lowZ||a.lowZ>b.highZ)continue
      pairs.push(a,b)
    }
  }
}
export function solvePairs(pairs){
  for(let i=0;i<pairs.length;i+=2)solvePair(pairs[i],pairs[i+1])
}
