import {N,S} from './hydro.js'

const half=(N-1)/2
const {abs,min,max,hypot,round}=Math
const unit=x=>max(0,min(1,x))

// A bundle can bridge two supports. When one is lifted, let the other
// retain the bundle only if it still reaches the packed branches.
export function brushSupport(bodies,x,y,z){
  let best=null,score=Infinity
  for(const t of bodies){
    if(t.state!=='loose'||t.kind==='stump')continue
    const {a,b,radius}=t,dx=b.x-a.x,dz=b.z-a.z
    const f=unit(((x-a.x)*dx+(z-a.z)*dz)/max(.0001,dx*dx+dz*dz))
    const side=hypot(a.x+dx*f-x,a.z+dz*f-z)-radius
    const rise=abs(a.y+(b.y-a.y)*f-y)-radius
    if(side>.75||rise>.55)continue
    const d=max(0,side)**2+max(0,rise)**2
    if(d<score){score=d;best=t.id}
  }
  return best
}

// Survey the actual cross-section of each handled trunk. A jet under the
// wood or around its ends is a repair cue, even away from the original creek.
// The major axis picks which staggered water faces to sample. Test the
// full current vector as well so wood pointing downstream isn't a dam.
export function logDams(h,bodies){
  if(!h.woodCoverage)return []
  const sites=[]
  for(const t of bodies){
    if(t.state!=='loose'||t.kind==='stump'||!t.placed)continue
    const {a,b,radius:r}=t,dx=b.x-a.x,dz=b.z-a.z
    const length=hypot(dx,dz)
    if(length<.65)continue
    const site={id:t.id,x:(a.x+b.x)*.5,z:(a.z+b.z)*.5,angle:Math.atan2(-dz,dx),gaps:[]}
    sites.push(site)
    if(t.va.length()>.18||t.vb.length()>.18)continue
    const alongX=abs(dx)>=abs(dz),axis=alongX?'z':'x'
    const start=alongX?a.x:a.z,end=alongX?b.x:b.z
    const first=round(min(start,end)/S),last=round(max(start,end)/S)
    let wet=false
    for(let k=first-1;k<=last+1;k++){
      const f=unit((k*S-start)/(end-start))
      const x=alongX?k*S:a.x+dx*f,z=alongX?a.z+dz*f:k*S
      if(max(abs(x),abs(z))>(half-3)*S)continue
      const stem=a.y+(b.y-a.y)*f
      const {blocked,bottom,top,y,gap}=h.woodCoverage(x,z,axis)
      if(top-bottom<.03||top<stem-r-.12||bottom>stem+r+.12)continue
      if(k>=first&&k<=last&&top>=stem-r&&bottom<=stem+r)wet=true
      const need=min(gap,(top-bottom)*(1-blocked))
      if(!(need>.035))continue
      const i=round(x/S)+half+N*(round(z/S)+half)
      const u=(h.flowX[i]+h.flowX[i-1])*.5,v=(h.flowZ[i]+h.flowZ[i-N])*.5
      const q=hypot(u,v),through=abs(dx*v-dz*u)/length
      if(through<.006||through<.42*q)continue
      // Start at the exposed edge of the wood in deep slots. A branch
      // suspended far above a buried trunk wouldn't catch on anything.
      const height=max(stem-r-.10,min(stem+r+.10,y))
      if(height<bottom-.03||height>top+.03)continue
      const priority=through*Math.sqrt(need)*(k<first||k>last?.75:1)
      site.gaps.push({x,z,y:height,need,upX:-u/q,upZ:-v/q,priority})
    }
    if(!wet)site.gaps.length=0
    else site.gaps.sort((a,b)=>b.priority-a.priority)
  }
  return sites
}
