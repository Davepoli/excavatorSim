import {Vector3 as V,MathUtils} from 'three'

const {clamp}=MathUtils
const axis=new V(),offset=new V(),point=new V(),normal=new V(),motion=new V(),velocity=new V()

// Small overlapping contact pads on the steel, leaving the scoop hollow.
// Their centres follow the same linkage and nonuniform width as the mesh.
function shellPads({bowl,inner,toothCount}){
  const pads=[]
  function pad(x,y,z){
    pads.push({local:new V(x,y,z),start:new V(),end:new V()})
  }
  const rim=bowl.map(([x,y],i)=>[(x+inner[i][0])/2,(y+inner[i][1])/2])
  rim.push([1.3,-.06],[.06,-.06])
  for(let i=0;i<rim.length;i++){
    const [x,y]=rim[i],[u,v]=rim[(i+1)%rim.length]
    const n=Math.ceil(Math.hypot(u-x,v-y)/.11)
    for(let j=0;j<n;j++){
      const a=x+(u-x)*j/n,b=y+(v-y)*j/n
      if(i<bowl.length-1)for(let k=-5;k<=5;k++)pad(a,b,k*.11)
      const rows=Math.ceil(Math.hypot(a-.47,b-.51)/.12)
      for(let k=0;k<rows;k++){
        const f=k/rows,p=a+(.47-a)*f,q=b+(.51-b)*f
        pad(p,q,-.658);pad(p,q,.658)
      }
    }
  }
  for(let i=0;i<toothCount;i++){
    const z=(i/(toothCount-1)-.5)*1.18
    for(const x of [1.29,1.39,1.49])pad(x,.017,z)
  }
  return pads
}

export class BucketContact{
  constructor(bucket){
    this.center=new V()
    this.reset(bucket)
  }
  reset(bucket){
    // On load or machine swap, never sweep from the old bucket position.
    this.pads=shellPads(bucket.userData.shell)
    this.move(bucket,true)
  }
  move(bucket,reset=false){
    bucket.updateWorldMatrix(true,false)
    const matrix=bucket.matrixWorld
    if(!reset&&!this.travel&&matrix.equals(this.pose))return
    if(reset)this.pose=matrix.clone()
    else this.pose.copy(matrix)
    this.center.set(.55,.45,0).applyMatrix4(matrix)
    this.scale=point.setFromMatrixColumn(matrix,0).length()
    let travel=0
    for(const p of this.pads){
      p.start.copy(p.end)
      p.end.copy(p.local).applyMatrix4(matrix)
      if(reset)p.start.copy(p.end)
      travel=Math.max(travel,p.start.distanceToSquared(p.end))
    }
    this.travel=Math.sqrt(travel)
    this.steps=Math.max(1,Math.ceil(this.travel/.08))
  }
  near(t,seconds){
    axis.subVectors(t.b,t.a)
    const f=clamp(offset.subVectors(this.center,t.a).dot(axis)/axis.lengthSq(),0,1)
    const drift=Math.max(t.va.length(),t.vb.length(),1)*seconds
    return point.lerpVectors(t.a,t.b,f).distanceToSquared(this.center)<
      (1.4*this.scale+this.travel+t.radius+drift)**2
  }
  resolve(t,terrain,alpha,seconds){
    const {a,b,va,vb,radius}=t
    axis.subVectors(b,a)
    const len2=axis.lengthSq(),reach=radius+.06*this.scale
    if(len2<1e-10)return
    let depth=0,weight=0,along=0
    normal.setScalar(0);motion.setScalar(0)
    // Combine simultaneous contacts into one constraint. A crosswise log
    // spanning five teeth mustn't receive five kicks or pivot on one tooth.
    for(const p of this.pads){
      point.lerpVectors(p.start,p.end,alpha)
      const f=clamp(offset.subVectors(point,a).dot(axis)/len2,0,1)
      offset.multiplyScalar(-1).addScaledVector(axis,f)
      const d2=offset.lengthSq()
      if(d2>=reach*reach||d2<1e-12)continue
      const d=Math.sqrt(d2),overlap=reach-d,w=overlap*overlap
      depth=Math.max(depth,overlap);weight+=w;along+=w*f
      normal.addScaledVector(offset,w/d)
      motion.addScaledVector(offset.subVectors(p.end,p.start),w)
    }
    if(!weight||normal.lengthSq()<1e-20)return
    const f=along/weight,g=1-f,k=1/(g*g+f*f)
    normal.normalize()
    motion.multiplyScalar(1/(weight*seconds))
    point.lerpVectors(a,b,f)
    // A trunk pinned to the bed can slide aside, not accelerate into it.
    if(normal.y<0&&point.y+depth*normal.y<=terrain.ground(point.x,point.z)+radius*.87){
      normal.y=0
      if(normal.lengthSq()<.0025)normal.set(motion.x,0,motion.z)
      if(normal.lengthSq()<1e-8)return
      normal.normalize()
    }
    const correction=Math.min(.09,depth)*k
    a.addScaledVector(normal,g*correction);b.addScaledVector(normal,f*correction)
    const target=clamp(motion.dot(normal),-3,3)
    const speed=velocity.lerpVectors(va,vb,f).dot(normal)
    const impulse=Math.max(0,target-speed)*k
    va.addScaledVector(normal,g*impulse);vb.addScaledVector(normal,f*impulse)
  }
}
