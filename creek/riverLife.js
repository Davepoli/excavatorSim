import * as T from 'three'
import {east,south} from './foodWeb.js'

const {sin,cos,min,max,PI}=Math
const mix=(a,b,u)=>a+(b-a)*u
const hash=i=>((Math.imul(i,2654435761)>>>0)/4294967296)

// Ellipsoids in a shared buffer. Positions and animation are derived
// from simulation time, never from the renderer's random stream.
export function makeRiverLife(scene,h,web,visitors){
  const pose=new T.Object3D(),color=new T.Color()
  const group=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshStandardMaterial({roughness:.71}),3600)
  group.frustumCulled=false;group.count=0;group.name='Creek wildlife'
  group.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(group)
  let x,y,z,dx,dz,scale
  function at(u,v,w,a,size=1){x=u;y=v;z=w;dx=cos(a);dz=sin(a);scale=size}
  function part(c,u,v,w,l,r,b,pitch=0,turn=0,roll=0){
    if(group.count>=group.instanceMatrix.count)return
    pose.position.set(x+scale*(dx*u-dz*w),y+scale*v,z+scale*(dz*u+dx*w))
    pose.scale.set(l*scale,r*scale,b*scale)
    pose.rotation.set(roll,-Math.atan2(dz,dx)-turn,pitch,'YZX')
    pose.updateMatrix()
    group.setMatrixAt(group.count,pose.matrix)
    group.setColorAt(group.count++,color.setHex(c))
  }
  function visitor(a,deer,t){
    if(a.mode==='away')return
    const u=min(1,a.t/a.duration)
    at(a.x,a.y,a.z,a.heading)
    if(deer){
      const dip=a.mode==='drink'?min(1,u*7,(1-u)*7):0
      const moving=['walk','leave','flee'].includes(a.mode)
      const stride=moving?t*(a.mode==='flee'?15:7):0
      const fur=0x9b5934,cream=0xeed3ab,hoof=0x302320
      function limb(c,x1,y1,x2,y2,z,width){
        part(c,(x1+x2)/2,(y1+y2)/2,z,Math.hypot(x2-x1,y2-y1)*.54,width,width*.92,Math.atan2(y2-y1,x2-x1))
      }
      const chest=.68-.077*dip
      part(fur,0,chest,0,.43,.196,.157,.03-.11*dip)
      part(cream,-.36,chest+.035,0,.095,.135,.124)
      part(0x75462c,-.405,chest+.14,0,.074,.035,.038,-.5)
      const mx=x+dx*.61,mz=z+dz*.61
      const lip=h.ground(mx,mz)+h.depth(mx,mz)-y
      const hx=.575-.12*dip,hy=mix(1.124,.106+lip,dip)
      limb(fur,.265,chest,hx-.04,hy,0,.111)
      limb(0xb4835b,.31,chest,hx+.02,hy-.055,0,.081)
      part(fur,hx,hy,0,.166,.101,.079,-.34-.18*dip)
      part(cream,hx+.086,hy-.054,0,.103,.057,.063,-.3)
      part(hoof,hx+.157,hy-.075,0,.045,.04,.055)
      for(const s of [-1,1]){
        part(hoof,hx+.049,hy+.014,s*.075,.019,.016,.009)
        const ear=2.1-.92*dip+.12*sin(2*t+s)
        part(fur,hx-.042,hy+.125,s*.111,.128,.045,.044,ear,0,s*.65)
        part(0xe3b388,hx-.04,hy+.13,s*.131,.096,.028,.033,ear,0,s*.65)
        for(const j of [-1,1]){
          // Sample the bank separately under each hoof. The diagonal
          // pairs swing through in turn, folding at the carpus or hock.
          const side=s*.11,hip=j*.25,fx=hip+s*j*sin(stride)*.159
          const px=x+dx*fx-dz*side,pz=z+dz*fx+dx*side
          const fy=h.ground(px,pz)-y+.03+(moving?max(0,s*j*cos(stride))*.075:0)
          const knee=mix(chest,fy,.48),kx=mix(hip,fx,.46)-j*.044
          limb(fur,hip,chest,kx,knee,side,.072)
          limb(0x6a432d,kx,knee,fx,fy,side,.028)
          part(hoof,fx,fy,side,.047,.034,.032)
        }
      }
      return
    }
    const flight=a.mode==='fly'||a.mode==='arrive',strike=a.mode==='strike'?u:
      a.mode==='eat'?max(0,1-5*u):0
    const lean=flight?.42:sin(t*1.35)*.045+strike
    const grey=0x778893,light=0xe4e5d9,black=0x253343,gold=0xe5a448
    part(grey,0,.495,0,.31,.139,.125,.09)
    part(light,.124,.5,0,.192,.117,.113,.36)
    part(black,-.268,.477,0,.134,.04,.087,.04)
    const hx=.378+.36*lean,hy=.978-.68*lean
    // Draw the two curved sections of the neck to meet the moving head.
    function neck(x1,y1,x2,y2,r){
      part(light,(x1+x2)/2,(y1+y2)/2,0,Math.hypot(x2-x1,y2-y1)*.62,r,r,Math.atan2(y2-y1,x2-x1))
    }
    const bend=.162+lean*.28,high=.83-lean*.41
    neck(.195,.516,.217+lean*.18,.67-lean*.30,.074)
    neck(.217+lean*.18,.67-lean*.30,bend,high,.057)
    neck(bend,high,hx,hy,.05)
    part(light,bend,high,0,.053,.055,.05)
    part(light,hx,hy,0,.119,.078,.068)
    part(black,hx-.072,hy+.041,0,.145,.024,.059,.145)
    part(black,hx-.18,hy+.021,0,.137,.011,.014,.24)
    part(light,hx,hy+.056,0,.092,.03,.044)
    part(gold,hx+.177,hy-.028-.056*strike,0,.159,.022,.021,-.11-.48*strike)
    if(a.mode==='eat'&&u<.44)part(0x91a38c,hx+.235,hy-.06,0,.031,.031,.128)
    for(const s of [-1,1]){
      part(gold,hx+.034,hy+.014,s*.063,.016,.016,.007)
      part(black,hx+.04,hy+.015,s*.069,.008,.009,.006)
      for(let k=0;k<5;k++){
        part(0x465766,-.038-.035*k,.508+.012*k,s*(.151-.004*k),.119,.015,.008,.15+.04*k)
        part(0x424950,.26+.008*k+lean*.17,.56+.043*k-lean*.29,s*.029,.009,.022,.009,.36)
      }
      const step=a.mode==='stalk'&&a.walking?s*.074*sin(t*5):0
      part(0x7d673d,flight?-.302:-.04+step,.247+(flight?.2:0),s*.048,.262,.015,.014,flight?.09:PI/2+step*4)
      const flap=flight?.84*sin(t*10):0
      part(grey,-.052,.541+sin(flap)*.35,s*(.11+.33*cos(flap)*Number(flight)),.27,.086,flight?.442:.044,.12,0,-s*flap)
      part(black,-.154,.527+sin(flap)*.69,s*(.13+.63*cos(flap)*Number(flight)),.179,.053,flight?.25:.035,.1,0,-s*flap)
    }
  }
  let last=-1
  const pads=[],swarm=[]
  function scatter(){
    pads.length=swarm.length=0
    for(const i of web.wet){
      const f=web.fields,p=hash(i)
      if(p<f.plants[i]*.24&&Math.hypot(h.flowX[i],h.flowZ[i])<h.water[i]*.25&&pads.length<460)pads.push(i)
      if(hash(i*19+3)<f.mosquitoes[i]*.12&&swarm.length<52)swarm.push(i)
    }
    last=web.revision
  }
  function draw(){
    const t=web.clock,u=web.fraction
    group.count=0
    visitor(visitors.current.heron,false,t)
    visitor(visitors.current.deer,true,t)
    for(const f of web.fish){
      const i=f.i
      if(h.water[i]<.06||h.ice[i]>.35)continue
      const a=mix(east(f.from),east(i),u),b=mix(south(f.from),south(i),u)
      const d=h.depth(a,b),wag=sin(t*10+f.id)
      if(d<.055)continue
      const delta=(f.turn??f.heading)-f.heading
      const angle=f.heading+Math.atan2(sin(delta),cos(delta))*max(0,1-4*u)
      at(a,h.ground(a,b)+d-min(.095,d*.51),b,angle+.054*wag,web.fry(f)?.52:1)
      part(0x869380,0,0,0,.162,.055,.04)
      part(0x344c40,-.008,.024,0,.154,.038,.033)
      part(0x51634d,-.168,0,.026*wag,.067,.041,.013,0,-.48*wag)
      for(const s of [-1,1]){
        part(0x182122,.117,.01,.025*s,.009,.009,.008)
        part(0x99734a,-.182,.024*s,.03*wag,.054,.023,.009,-.61*s,-.42*wag)
      }
    }
    for(const a of web.colonies){
      const i=a.i
      if(h.water[i]<.035||h.ice[i]>.2||web.fields.temperature[i]<6)continue
      for(let j=0;j<a.adults+a.tadpoles+min(5,a.eggs);j++){
        const angle=j*2.4+i,r=j<a.adults?.16+.044*j:.12+.079*sin(j+t*.71)
        const x=east(i)+r*cos(angle),z=south(i)+r*sin(angle)
        const d=h.depth(x,z)
        if(d<.014)continue
        const y=h.ground(x,z)+d
        at(x,y,z,angle+.16*sin(t+j))
        if(j<a.adults){
          part(0x5e772e,0,.008,0,.063,.029,.045)
          part(0x869040,.041,.022,0,.04,.021,.039)
          for(const s of [-1,1]){
            part(0x40571f,-.027,.001,s*.042,.045,.019,.016,0,s*.46)
            part(0x1e230e,.056,.043,s*.023,.009,.011,.009)
          }
        }else if(a.tadpoles){
          part(0x272b1a,0,-.014,0,.021,.011,.01)
          part(0x383c28,-.022,-.016,0,.021,.004,.004,0,.43*sin(t*10+j))
        }else part(0xafb482,0,0,0,.022,.011,.022)
      }
    }
    if(web.revision!==last)scatter()
    for(const i of pads){
      if(h.water[i]<.05||h.ice[i]>.18||web.fields.temperature[i]<7)continue
      at(east(i),h.bed[i]+h.water[i]+.011,south(i),i)
      part(0x53752e,0,0,0,.112,.009,.083)
      part(0x719442,.13,.004,.058,.081,.008,.051,0,1.3)
      if(hash(i*7)<.093)part(0xffedb5,.074,.026,.008,.033,.026,.032)
    }
    for(const i of swarm){
      if(h.water[i]<.02||h.ice[i]>.2||web.fields.temperature[i]<9)continue
      const p=t+i,y=h.bed[i]+h.water[i]
      at(east(i),y+.24,south(i),p)
      for(let j=0;j<4;j++)part(0x332c1a,.133*cos(2*p+j),.102*sin(3*p+j),.117*sin(p+j),.008,.005,.004)
      if(hash(i*13)>web.fields.dragonflies[i])continue
      at(east(i)+.51*sin(p),y+.31+.1*cos(t*3),south(i)+.36*cos(2*p),Math.atan2(-.72*sin(2*p),.51*cos(p)))
      part(0x129da5,0,0,0,.072,.011,.011)
      for(const s of [-1,1])part(0xbde3df,.006,.007,s*.043,.022,.004,.06,0,0,s*sin(54*t)*.58)
    }
    group.instanceMatrix.needsUpdate=true
    if(group.instanceColor)group.instanceColor.needsUpdate=true
  }
  return draw
}
