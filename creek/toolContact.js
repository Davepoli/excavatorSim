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

// Both tools use the same sweep and contact response. Bounds, pad centres
// and thickness are measured in each linkage's local frame.
class SteelContact{
  constructor(node,pads,origin,bound,thickness){
    this.center=new V()
    this.node=node
    this.origin=origin
    this.bound=bound
    this.thickness=thickness
    this.pads=pads
    this.move()
  }
  move(){
    this.node.updateWorldMatrix(true,false)
    const matrix=this.node.matrixWorld,reset=!this.pose
    if(!reset&&!this.travel&&matrix.equals(this.pose))return
    if(reset)this.pose=matrix.clone()
    else this.pose.copy(matrix)
    this.center.copy(this.origin).applyMatrix4(matrix)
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
      (this.bound*this.scale+this.travel+t.radius+drift)**2
  }
  resolve(t,terrain,alpha,seconds){
    const {a,b,va,vb,radius}=t
    axis.subVectors(b,a)
    const len2=axis.lengthSq(),reach=radius+this.thickness*this.scale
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
    return true
  }
}

export class BucketContact extends SteelContact{
  constructor(bucket){
    super(bucket,shellPads(bucket.userData.shell),new V(.55,.45,0),1.4,.06)
  }
}

export class BladeContact extends SteelContact{
  constructor({left,right,profile},drive){
    const pads=[],r=.078,half=right.position.z-r
    const columns=Math.ceil(2*half/(2*r))
    for(let i=1;i<profile.length;i++){
      const a=profile[i-1],b=profile[i]
      const rows=Math.ceil(a.distanceTo(b)/(2*r))
      for(let j=0;j<=rows;j++){
        if(i>1&&!j)continue
        const p=new V().lerpVectors(a,b,j/rows)
        p.x-=r*.8
        p.y=Math.max(p.y,left.position.y+r)
        for(let k=0;k<=columns;k++){
          pads.push({local:new V(p.x,p.y,half*(2*k/columns-1)),start:new V(),end:new V()})
        }
      }
    }
    super(left.parent,pads,profile[2],right.position.z+.15,r)
    this.drive=drive
  }
  resolve(t,terrain,alpha,seconds){
    if(!super.resolve(t,terrain,alpha,seconds))return
    if(this.drive.advance>0)this.drive.woodLoad=Math.max(this.drive.woodLoad,.28)
    return true
  }
  // Compare the face to the actual saw cut. A short stump can pass under
  // a raised blade. Lowering in place or reversing cannot break roots.
  pry(timber,root,mode){
    this.drive.woodLoad=0
    if(this.drive.advance<=0)return false
    const forward=axis.setFromMatrixColumn(root.matrixWorld,0)
    forward.y=0;forward.normalize()
    let dirty=false
    for(const t of timber.byId.values()){
      if(t.kind!=='stump'||t.state!=='rooted'||this.center.distanceToSquared(t.a)>4)continue
      const r=this.thickness*this.scale,reach=t.radius+r
      let pressure=0
      for(const {start,end} of this.pads){
        if(end.y-r>t.b.y||end.y+r<t.a.y-.12)continue
        offset.subVectors(t.a,end);offset.y=0
        if(offset.dot(forward)<0)continue
        const depth=reach-offset.length()
        if(depth<=0)continue
        const advance=motion.subVectors(end,start).dot(forward)
        pressure=Math.max(pressure,Math.min(depth,advance,this.drive.advance))
      }
      if(!pressure)continue
      this.drive.woodLoad=1
      dirty=timber.pryStump(t,forward,pressure,mode)||dirty
    }
    return dirty
  }
}
