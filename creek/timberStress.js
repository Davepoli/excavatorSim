import {N,S,sample} from './hydro.js'

const {min,max,abs,hypot,round}=Math
const mid=(N-1)/2
const unit=x=>min(1,max(0,x))

// Inspect the most highly loaded submerged part of a transverse member.
// Compare water levels normal to the log, including on a reversed flow.
// Drag, buoyancy, contact and final movement are owned by Timber.step.
function gauge(h,t){
  const {a,b,radius:r}=t
  const dx=b.x-a.x,dz=b.z-a.z,len=hypot(dx,dz)
  if(len<.65)return
  const nx=-dz/len,nz=dx/len,n=Math.ceil(len/S)
  let best
  for(let k=0;k<n;k++){
    const f=(k+.5)/n,x=a.x+f*dx,z=a.z+f*dz,y=a.y+(b.y-a.y)*f
    const base=h.ground(x,z),d=h.depth(x,z)
    if(d<.025||y-r>=base+d||y+r<=base)continue
    const u=sample(h.flowX,x-S*.5,z),v=sample(h.flowZ,x,z-S*.5)
    const normal=u*nx+v*nz
    const level=side=>{
      const px=x+side*nx*.86,pz=z+side*nz*.86,depth=h.depth(px,pz)
      return {y:h.ground(px,pz)+depth,depth}
    }
    const back=level(-1),front=level(1)
    const l=back.y,m=front.y,head=abs(l-m)
    // An exposed high bank is a support, never a source of pressure.
    if((l>=m?back:front).depth<.025)continue
    if(head<.035&&abs(normal)<.055||head<.12&&abs(normal)<.33*hypot(u,v))continue
    const sign=Math.sign(l-m||normal)
    const immersion=unit((base+d+r-y)/(2*r))
    const speed=min(3,abs(normal)/max(.08,d))
    const pressure=immersion*(head+.032*speed*speed)
    if(best&&best.pressure>=pressure)continue
    const i=mid+round(x/S)+N*(mid+round(z/S))
    const high=max(l,m),low=min(l,m),crest=y+r
    const flow=abs(normal)*S,overflow=flow*unit((base+d-crest)/d)
    best={kind:'timber',id:t.id,x,z,i,high,low,head,crest,pressure,
      dry:(l>=m?front:back).depth<.003,
      nx:sign*nx,nz:sign*nz,overflow,leak:flow-overflow}
  }
  return best
}

export function timberSections(h,timber,wood,sections,dt){
  const active=new Set()
  const forks=timber.brush?.bundles()??[]
  for(const t of timber.dynamic){
    if(!t.placed||t.state!=='loose'||t.kind==='stump'||max(t.va.length(),t.vb.length())>.22)continue
    const p=gauge(h,t)
    if(!p)continue
    const {a,b,radius:r,id}=t
    // A trunk resting above the waterline on the end of a bank resists
    // twisting more than one merely touching the flooded channel bed.
    function seat(v){
      const floor=h.ground(v.x,v.z)
      const contact=unit((1.35*r+.035+floor-v.y)/(.66*r))
      let packed=0
      for(const s of timber.ballast?.values()??[]){
        if(s.held)continue
        const reach=r+s.sx
        packed+=unit((reach+.15-hypot(s.x-v.x,s.z-v.z,s.y+s.offset-v.y))/.32)*s.sy*2
      }
      return unit(contact*(.25+.75*unit(1-h.depth(v.x,v.z)/(.1+2*r)))+packed)
    }
    const left=seat(a),right=seat(b)
    const patch=(timber.beaverBrush??[]).filter(s=>s.packed&&!s.removed&&s.log===id)
    const twigs=forks.filter(s=>hypot(s.x-p.x,s.z-p.z)<1.25)
    const brace=min(1,.17*twigs.length+patch.reduce((m,s)=>m+(s.mud?.27:.14),0))
    p.support=unit(.42*(left+right)+.52*brace+(t.touching?.11:0))
    const weakened=1+.22*(t.rot||0)*(1-brace)
    p.load=unit((p.pressure-.055)*weakened/(.27+1.6*r))*(1-p.support)
    const old=wood.get(id)
    const same=old&&hypot(old.x-a.x,old.z-a.z)<.55
    const prior=same?old.damage:0
    p.damage=unit(prior+dt*(unit((p.load-.19)/.81)/6000-(p.load<.13?1/14400:0)))
    if(dt){
      let cooldown=max(0,(same?old.cooldown:0)-dt)
      if(p.damage>.68&&p.load>.31&&!cooldown&&patch.length){
        // A washed-out weave opens a real gap for the colony's next survey.
        // Leave the deposited mud on the bed for the water solver to erode.
        const s=patch.find(s=>!s.mud)??patch[0]
        s.removed=true
        cooldown=840
        timber.nextWater=0
      }
      if(p.damage>.72&&p.load>.19){
        // Apply pressure to the less firmly seated end. Never teleport
        // or delete a log. The pile and banks can still keep it wedged.
        const v=left<right?t.va:t.vb
        const push=min(.68,dt*(p.damage-.72)*1.6*p.load)
        v.x+=p.nx*push;v.z+=p.nz*push
      }
      wood.set(id,{x:a.x,z:a.z,damage:p.damage,cooldown})
    }
    active.add(id)
    sections.push(p)
  }
  if(dt)for(const [id,v] of wood)if(!active.has(id)){
    v.damage=max(0,v.damage-dt/14400)
    if(!v.damage||timber.byId.get(id)?.state!=='loose')wood.delete(id)
  }
}
