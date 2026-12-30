import {makeFloes,floeLimit} from './floes.js'

const {min,max,sqrt,abs}=Math
const unit=v=>max(0,min(1,v))

// Thickness in metres. Ice occupies the surface of the water column,
// never a second reservoir. Flexural loads are scaled for gameplay only.
export function makeIce(h,N,S){
  const {water,flowX,flowZ,climate}=h,mid=(N-1)/2
  const field=()=>new Float32Array(water.length)
  const cover=h.ice=field(),thickness=h.iceThickness=field(),damage=h.iceDamage=field()
  // Packed or scraped snow still contributes to spring melt. Only the
  // loose surface depth changes, and later snowfall fills in the marks.
  const scraped=h.snowPacked=field()
  let hadSnow=false
  const pieces=makeFloes(h,N,S)
  let pending=0
  h.iceActive=false
  h.iceArea=0
  function measure(){
    let area=0
    for(const f of cover)area+=f
    h.iceActive=area>0
    h.iceArea=area*S*S
  }
  function advance(dt){
    if(pieces.list.length){
      const steps=Math.ceil(dt/.05)
      for(let n=0;n<steps&&pieces.list.length;n++)pieces.drift(dt/steps)
    }
    if(hadSnow&&!climate.pack){scraped.fill(0);hadSnow=false}
    if(!climate.frost&&!h.iceActive){pending=0;return}
    pending+=dt
    if(pending<1)return
    const elapsed=pending
    pending=0
    const cold=climate.frost,thaw=max(0,climate.temperature)
    // Snow insulates older ice. Thin new skins grow faster than thick sheets.
    const depthAt=i=>h.winterGround?.local(i)??(climate.pack||0)
    for(let i=0;i<water.length;i++){
      const pack=depthAt(i),frost=cold/(1+38*pack)
      if(scraped[i])scraped[i]=min(scraped[i],pack)
      const d=water[i]
      if(d<.003){cover[i]=thickness[i]=damage[i]=0;continue}
      const u=abs(flowX[i])+abs(i%N?flowX[i-1]:0)
      const v=abs(flowZ[i])+abs(i>=N?flowZ[i-N]:0)
      const current=sqrt(u*u+v*v)/max(.05,2*d)
      const moving=unit((current-.05)/(.48+.15*cold))
      const still=(1-moving)**2,depth=min(1,d)
      // A broken lane needs a fresh skin before it can bear a load again.
      damage[i]=max(0,damage[i]-elapsed*(.0028+.003*frost+thaw*.003))
      const growth=cold*still*(1-.91*damage[i])/(96+115*depth)
      const loss=thaw/460+moving*moving*.025
      cover[i]=unit(cover[i]+elapsed*(growth-loss))
      if(!cover[i]){thickness[i]=0;continue}
      const freeze=.000074*frost*still*(1-damage[i])**2/(1+depth)
      const sheet=sqrt(thickness[i]**2+elapsed*freeze)-elapsed*(thaw*.00024+moving*moving*.004)
      thickness[i]=max(0,min(sheet,d*.93,cover[i]*.26))
      if(!thickness[i])cover[i]=0
    }
    measure()
    if(!h.iceActive&&!cold)damage.fill(0)
  }

  // Local failure sends stress into an irregular ring of neighbouring
  // cells. Only the contact punches through. Remote cracks can later heal.
  function fracture(i,dx=0,dz=0){
    const t=thickness[i],f=cover[i]
    if(!f)return
    cover[i]=thickness[i]=0
    h.iceArea=max(0,h.iceArea-f*S*S)
    if(t<.003&&damage[i]>.85)return
    damage[i]=1
    if(t<.007)return
    pieces.detach(i,t,dx,dz)
    const col=i%N,row=Math.floor(i/N)
    // Displace a small pulse through the four shared faces. The regular
    // flux limiter still owns all water transfers and the boundary cells.
    const impulse=min(.13,1.35*t)
    if(col>0)flowX[i-1]-=impulse*min(water[i],water[i-1])
    if(col<N-1)flowX[i]+=impulse*min(water[i],water[i+1])
    if(row>0)flowZ[i-N]-=impulse*min(water[i],water[i-N])
    if(row<N-1)flowZ[i]+=impulse*min(water[i],water[i+N])
    const radius=t>.066?3:2
    for(let z=-radius;z<=radius;z++)for(let x=-radius;x<=radius;x++){
      const r2=x*x+z*z
      if(!r2||r2>radius*radius||col+x<0||col+x>=N||row+z<0||row+z>=N)continue
      const k=i+x+z*N
      if(!cover[k])continue
      const shock=(.74+.22*Math.sin(23*k+17*i))/sqrt(r2)
      damage[k]=max(damage[k],min(.94,max(damage[k],shock)+.025))
    }
    h.onIceBreak?.((col-mid)*S,(row-mid)*S,t)
  }

  // The footprint of each crawler is tested in the machine's local frame.
  // Bending resistance scales with thickness squared. Cracks, spring thaw
  // and a sustained overload weaken it. The two tracks can fail separately.
  function press(x,z,yaw,scale,track,load,travel,turn,dt){
    if(!(dt>0)||!h.iceActive)return
    const c=Math.cos(yaw),s=Math.sin(yaw)
    const length=2.06*scale,width=.37*scale
    const r=Math.ceil((length+track+width)/S)
    const u=mid+Math.round(x/S),v=mid+Math.round(z/S)
    const drive=travel/dt,spin=turn/dt
    const force=(scale<1?.155:.305)**2*(1+.06*abs(drive)+.14*abs(spin)+.055*load)
    const warm=1-.48*unit(climate.temperature/4)
    for(let b=max(0,v-r);b<=min(N-1,v+r);b++)for(let a=max(0,u-r);a<=min(N-1,u+r);a++){
      const i=b*N+a
      if(!cover[i])continue
      const px=(a-mid)*S-x,pz=(b-mid)*S-z
      const along=abs(px*c-pz*s),across=abs(abs(px*s+pz*c)-track)
      const overlap=unit((length+S*.5-along)/S)*unit((width+S*.5-across)/S)
      if(!overlap)continue
      const strength=thickness[i]**2*warm*(1-.8*damage[i])*cover[i]
      const stress=force*overlap/max(.00001,strength)
      if(stress>.63)damage[i]=min(1,damage[i]+dt*min(8,(stress-.63)**2*2.7))
      if(stress>2.25||damage[i]>=.98){
        fracture(i,.54*(drive*c+spin*pz),.54*(-drive*s-spin*px))
      }
    }
  }
  function support(x,z){
    const a=mid+Math.round(x/S),b=mid+Math.round(z/S)
    if(!h.iceActive||a<0||b<0||a>=N||b>=N)return 0
    const i=a+b*N
    return cover[i]*unit(thickness[i]/.07)*(1-.35*damage[i])
  }
  function restore(saved){
    pending=saved?.pending??0
    cover.fill(0);thickness.fill(0);damage.fill(0)
    if(saved?.cover?.length===cover.length){
      cover.set(saved.cover)
      if(saved.thickness?.length===cover.length)thickness.set(saved.thickness)
      else for(let i=0;i<cover.length;i++)thickness[i]=min(.075*cover[i],water[i]*.93)
    }
    if(saved?.damage?.length===damage.length)damage.set(saved.damage)
    hadSnow=saved?.scraped?.length===scraped.length
    if(hadSnow)scraped.set(saved.scraped)
    else scraped.fill(0)
    pieces.list.length=0
    if(saved?.floes)pieces.list.push(...structuredClone(saved.floes.slice(-floeLimit)))
    measure()
  }
  function state(){
    return {pending,cover:h.iceActive?Array.from(cover):null,
      thickness:h.iceActive?thickness.slice():null,damage:damage.some(Boolean)?damage.slice():null,
      scraped:hadSnow?scraped.slice():null,floes:structuredClone(pieces.list)}
  }
  function pack(i,fraction=1){
    if(!climate.pack)return
    scraped[i]=max(scraped[i],(h.winterGround?.local(i)??climate.pack)*fraction)
    hadSnow=true
  }
  function punch(x,z){
    const a=mid+Math.round(x/S),b=mid+Math.round(z/S)
    if(a>=0&&b>=0&&a<N&&b<N)fracture(a+b*N)
  }
  h.iceSheet={fracture,press,support,punch,pack}
  return {advance,restore,state}
}
