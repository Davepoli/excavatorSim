import * as T from 'three'
import {N,S,sample} from './hydro.js'
import {largeRock,stoneTolerance} from './boulders.js'
import {surfaceLayer} from './waterline.js'

const {min,max,abs,round}=Math
const {smoothstep,clamp,lerp}=T.MathUtils
const half=(N-1)/2,count=N*N

// Continue the visual slope sideways to the dry corner shared by
// two triangles. Otherwise the crest ends on the diagonal of the
// first triangle, leaving a hard slash in the second. Dry pixels
// remain clipped by the signed depth and never gain any water.
function bankSlope(falls,sim,i,side,channel,value){
  if(side===1&&(i%N===0||i%N===N-1))return
  for(let j=i-side;j<=i+side;j+=2*side){
    if(sim.water[j]<.003&&!(sim.iceActive&&sim.ice[j]>.25)){
      const k=2*j+channel
      falls[k]=max(falls[k],value)
    }
  }
}

// Record the two ends of each flowing drop using its head and discharge.
// A wide shallow current can move quickly without making a plunging sheet.
function fallingFace(falls,sim,from,to,flux,drop){
  const power=flux*max(0,drop)
  if(falls&&drop>.04&&power>.004&&sim.water[from]>.006&&
    !(sim.iceActive&&sim.ice[from]>.25)){
    // A lip needs a steep free surface. A shallower step still makes
    // white water where it hits a deeper pool or a flatter shelf.
    const energy=smoothstep(power,.004,.078)
    const ledge=smoothstep(sim.bed[from]-sim.bed[to],.06,.45)
    const lip=smoothstep(drop,.11,.46)*(.72+.28*ledge)
    const cushion=smoothstep(sim.water[to]-sim.water[from],.01,.26)
    const landing=smoothstep(drop,.04,.32)*(.64+.36*cushion)
    const start=round(65535*energy*lip),end=round(65535*energy*max(lip,landing))
    falls[2*from]=max(falls[2*from],start)
    falls[2*to+1]=max(falls[2*to+1],end)
    if(start>0){
      const side=abs(to-from)===1?N:1
      bankSlope(falls,sim,from,side,0,start)
      bankSlope(falls,sim,to,side,1,end)
    }
  }
  return power
}

// Only count incoming discharges down a free surface drop.
export function spillPower(sim,i,falls){
  const {bed,water,flowX:u,flowZ:v}=sim
  const head=bed[i]+water[i]+.024
  let power=0
  if(u[i-1]>.01)power+=fallingFace(falls,sim,i-1,i,u[i-1],bed[i-1]+water[i-1]-head)
  if(u[i]<-.01)power+=fallingFace(falls,sim,i+1,i,-u[i],bed[i+1]+water[i+1]-head)
  if(v[i-N]>.01)power+=fallingFace(falls,sim,i-N,i,v[i-N],bed[i-N]+water[i-N]-head)
  if(v[i]<-.01)power+=fallingFace(falls,sim,i+N,i,-v[i],bed[i+N]+water[i+N]-head)
  return power
}

// A cosmetic field on the existing half-metre water mesh. Red carries
// foam, green is signed spin and blue is the trail of a moving object.
// Backtrace the old field through the local current. Never write into
// depth, discharge, turbidity or the sediment that drives erosion.
export function surfaceTrails(sim,fluid){
  // Signed bytes. XY corrects the current by up to 3 m/s,
  // Z turns around obstacles, W marks their waterline (+) and lee (-).
  // Zero means no correction.
  let guide
  function steer(i,u,v){
    let x=4*u,z=4*v,w=4
    for(let n=0;n<4;n++){
      const j=i+(n===0?-1:n===1?1:n===2?-N:N)
      if(sim.water[j]<.012||sim.iceActive&&sim.ice[j]>.25)continue
      const a=fluid[4*j+1],b=fluid[4*j+2]
      if(a*u+b*v<=0)continue
      x+=a;z+=b;w++
    }
    const scale=127/3
    guide[4*i]=clamp(round((x/w-u)*scale),-127,127)
    guide[4*i+1]=clamp(round((z/w-v)*scale),-127,127)
  }
  function deflect(i,side,foam){
    if(sim.water[i]<.012||sim.iceActive&&sim.ice[i]>.25)return
    const k=4*i
    guide[k+2]=clamp(guide[k+2]+round(side*127),-127,127)
    const hit=round(foam*127)
    if(abs(hit)>abs(guide[k+3]))guide[k+3]=hit
  }
  let sourceScale=1
  let last=new Float32Array(count*3),next=new Float32Array(count*3)
  function step(dt,spill,falls,flowGuide){
    guide=flowGuide
    guide?.fill(0)
    falls?.fill(0)
    const {water,ice,iceActive}=sim
    const fade=Math.exp(-dt*.65),settle=Math.exp(-dt*1.7)
    sourceScale=1-Math.exp(-dt*5)
    next.fill(0)
    for(let i=N+1;i<count-N-1;i++){
      if(water[i]<.012||i%N===0||i%N===N-1||iceActive&&ice[i]>.25)continue
      const k=i*4,u=fluid[k+1],v=fluid[k+2],speed2=u*u+v*v
      if(guide&&speed2>.003)steer(i,u,v)
      // Limit traces to the four upstream neighbours, even at a breach.
      const x=clamp(-u*dt/S,-1,1),z=clamp(-v*dt/S,-1,1)
      const sx=x<0?-3:3,sz=z<0?-3*N:3*N,j=i*3
      for(let c=j;c<=j+2;c++){
        const a=lerp(last[c],last[c+sx],abs(x))
        const b=lerp(last[c+sz],last[c+sx+sz],abs(x))
        next[c]=lerp(a,b,abs(z))*(c===j?fade:settle)
      }
      const power=spillPower(sim,i,falls)
      const jet=smoothstep(power,.002,.078)
      const rapid=smoothstep(speed2,1.65,4.4)*smoothstep(fluid[k+3],.03,.39)
      next[j]=min(1,next[j]+dt*(2.3*jet+.84*rapid))
      if(power>.016)spill(i,u,v,jet,power)
      // Velocity shear, including the slow side of a fast channel.
      const curl=fluid[k+6]-fluid[k-2]-fluid[k+1+4*N]+fluid[k+1-4*N]
      next[j+1]=clamp(next[j+1]+dt*curl*.62,-1,1)
    }
    const tmp=last;last=next;next=tmp
    return last
  }
  function mark(i,spin,wake){
    if(sim.water[i]<.012||sim.iceActive&&sim.ice[i]>.25)return
    const j=i*3
    last[j+1]=clamp(last[j+1]+spin*sourceScale,-1,1)
    last[j+2]=max(last[j+2],wake)
  }
  // Release opposite swirls just downstream of an obstruction. A moving
  // tool or log can also leave a wake in a pool with no through-flow.
  function contact(x,y,z,r,motion=0,height=r,solid=false){
    const a=round(x/S)+half,b=round(z/S)+half
    if(a<2||a>=N-2||b<2||b>=N-2)return
    const i=a+N*b,h=sim.water[i]
    if(h<.018||sim.iceActive&&sim.ice[i]>.25)return
    const level=sim.bed[i]+h
    if(y-height>level||y+height<level)return
    const k=4*i,u=fluid[k+1],v=fluid[k+2],speed=Math.sqrt(u*u+v*v)
    const wake=smoothstep(motion,.04,1.4)
    if(wake)mark(i,0,wake)
    if(speed<.15)return
    const dx=round(u/speed),dz=round(v/speed)
    const lee=i+dx+dz*N,side=dx*N-dz
    const spin=min(.6,speed*r)
    mark(lee+side,spin,.4*spin)
    mark(lee-side,-spin,.4*spin)
    if(guide&&solid)obstacle(i,lee,side,speed,r)
  }
  function obstacle(i,lee,side,speed,r){
    // Split around the wetted face, converge downstream and return a
    // little foam towards the centre of the sheltered pocket.
    const strength=smoothstep(speed,.15,1.35)*min(1,r*3.4)
    deflect(i,0,strength)
    deflect(i+side,strength,.38*strength)
    deflect(i-side,-strength,.38*strength)
    deflect(lee,0,-.96*strength)
    deflect(lee+side,-.66*strength,.24*strength)
    deflect(lee-side,.66*strength,.24*strength)
  }
  // A boulder's centre can be dry, or nearly stagnant. Look for its
  // wetted edge and estimate the approach from incoming neighbours.
  function boulder(s){
    if(!guide||s.held)return
    const a=round(s.x/S)+half,b=round(s.z/S)+half
    if(a<4||a>=N-4||b<4||b>=N-4)return
    const bed=s.placed?s.y:sample(sim.bed,s.x,s.z)
    if(!s.placed&&abs(s.y-bed)>stoneTolerance)return
    const y=bed+s.offset,c=Math.cos(s.angle),d=Math.sin(s.angle)
    let weight=0,u=0,v=0,exposed=0
    for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
      const i=a+dx+(b+dz)*N,h=sim.water[i]
      if(h<.018||sim.iceActive&&sim.ice[i]>.25)continue
      const x=(a+dx-half)*S-s.x,z=(b+dz-half)*S-s.z
      const height=(sim.bed[i]+h-y)/s.sy
      // Approximate the rotated waterline ellipse with a small allowance
      // for a sample between grid points. Fade the bow as the crown sinks.
      const r2=((c*x-d*z)/(s.sx+.06))**2+((d*x+c*z)/(s.sz+.06))**2
      if(height>-.92&&r2<1-height*height)
        exposed=max(exposed,1-smoothstep(height,.36,.91))
      const q=fluid[4*i+1],p=fluid[4*i+2]
      const w=max(0,-x*q-z*p)/(.2+x*x+z*z)
      u+=w*q;v+=w*p;weight+=w
    }
    if(!exposed||!weight)return
    u/=weight;v/=weight
    const speed=Math.hypot(u,v)
    if(speed<.15)return
    const nx=u/speed,nz=v/speed
    const along=c*nx-d*nz,across=d*nx+c*nz
    const width=Math.hypot(across*s.sx,along*s.sz)
    const length=Math.hypot(along*s.sx,across*s.sz)
    const strength=exposed*smoothstep(speed,.15,1.12)
    // Work in continuous current coordinates, including diagonal and
    // reverse flow. Only these small patches need extra foam and spin.
    const reach=min(4,Math.ceil((max(width,length)+1.2)/S))
    for(let dz=-reach;dz<=reach;dz++)for(let dx=-reach;dx<=reach;dx++){
      const i=a+dx+(b+dz)*N
      if(sim.water[i]<.012||sim.iceActive&&sim.ice[i]>.25)continue
      const x=(a+dx-half)*S-s.x,z=(b+dz-half)*S-s.z
      const downstream=x*nx+z*nz,cross=z*nx-x*nz
      const t=downstream/(length+.14),r=cross/(width+.16)
      const flank=1-smoothstep(abs(abs(r)-1),0,.87)
      const outside=1-smoothstep(abs(t),.25,1.9)
      const bow=(1-smoothstep(abs(t+.82),.08,.94))*(1-smoothstep(abs(r),.28,1.35))
      const lee=smoothstep(t,.25,.96)*(1-smoothstep(t,1.12,2.52))
      const shelter=lee*(1-smoothstep(abs(r),.12,.96))
      const jet=flank*outside
      if(!(jet||bow||shelter||lee*flank))continue
      const k=i*4,sign=Math.sign(r)
      // Strengthen the existing split around each shoulder. The solver
      // supplies actual velocities. The guide moves only surface detail.
      const turn=sign*flank*(outside*(1-smoothstep(t,-.6,.65))-.72*lee)
      deflect(i,turn*strength,(.92*bow+.19*jet-.95*shelter)*strength)
      const boost=.22*jet-.58*bow+.42*shelter
      guide[k]=clamp(guide[k]+round(strength*boost*u*127/3),-127,127)
      guide[k+1]=clamp(guide[k+1]+round(strength*boost*v*127/3),-127,127)
      const spin=sign*flank*lee*strength
      mark(i,.83*spin,.36*abs(spin))
      // Hold foam at the nose and thin it in the quiet pocket, leaving
      // two curling trails downstream. The same decay works at 6–14 Hz.
      const j=3*i
      last[j]=lerp(last[j],1,sourceScale*bow*strength)
      last[j]*=1-.92*sourceScale*shelter*strength
    }
  }
  return {step,contact,boulder,initial:last}
}

// A small pool of ballistic drops. Each seed belongs to a particular
// spill cell, so changing the number of sources doesn't reshuffle a jet.
function makeSpray(scene,clock,light){
  const capacity=640,geometry=new T.BufferGeometry()
  const origin=new T.BufferAttribute(new Float32Array(capacity*3),3)
  const jet=new T.BufferAttribute(new Float32Array(capacity*4),4)
  // Signed impact strength selects low mist (-) or rebounding spray (+).
  const impact=new T.BufferAttribute(new Float32Array(capacity),1)
  geometry.setAttribute('impact',impact.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('position',origin.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('jet',jet.setUsage(T.DynamicDrawUsage))
  const points=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{time:clock,skyLight:light.uniforms.skyLight,pixels:{value:360},mistLimit:{value:52}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 jet;
      uniform float time;
      varying float mist;
      attribute float impact;
      uniform float pixels, mistLimit;
      varying float veil;
      void main(){
        float seed=jet.w;
        veil=impact<0.?1.:0.;
        float size=fract(seed*37.);
        vec2 jitter=vec2(sin(seed*74.),cos(seed*39.));
        vec3 p=position;
        // Hold the period steady when discharge changes. Only move a
        // source sideways between bursts, while it is invisible.
        float period=mix(.49+.13*fract(seed*21.),.72+.29*size,veil);
        float phase=time/period+seed;
        vec2 spread=fract((floor(phase)+37.*seed)*vec2(.618,.377))-.5;
        float t=fract(phase);
        if(impact<0.){
          // A shallow drift of spray lifts off the landing. The cap
          // bounds transparent pixels even with the camera very close.
          p.xz+=.15*jitter+.27*spread+t*(.12*jet.xy+.09*jitter);
          p.y+=.018+t*(.06-.13*impact);
          vec4 mv=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*mv;
          float width=(.29+.37*t)*(.75-.25*impact);
          gl_PointSize=clamp(width*pixels*projectionMatrix[1][1]/max(.5,-mv.z),1.,mistLimit);
          mist=-impact*.21*4.*t*(1.-t)*(1.-smoothstep(8.,12.,-mv.z));
          return;
        }
        // Spray follows a low first arc, then a short, dimmer skip.
        // Both arcs land before the seed can be reused.
        float flight=.135+.205*jet.z*size*size;
        float age=t*period;
        float skip=flight*(.24+.15*impact);
        float second=step(flight,age);
        float duration=mix(flight,skip,second);
        float arc=clamp(age-second*flight,0.,duration);
        t=arc/duration;
        p.xz+=.17*jitter+.25*spread+(min(age,flight)+.54*second*arc)*(jet.xy*.46+jitter*.55);
        p.y+=4.905*arc*(duration-arc)-.015*second;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((9.+19.*size)*(1.-.33*second)/max(.5,-mv.z),1.,9.);
        mist=4.*t*(1.-t)*(.45+.44*size)*jet.z*(1.-smoothstep(14.,27.,-mv.z));
        mist*=mix(1.,.58*impact,second);
      }`,
    fragmentShader:`
      uniform vec3 skyLight;
      varying float mist;
      varying float veil;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        q.y*=1.+.38*veil;
        float edge=max(0.,1.-dot(q,q));
        gl_FragColor=vec4(skyLight*vec3(.76,.94,1.),mist*mix(edge,edge*edge,veil));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  points.name='Spill spray'
  points.frustumCulled=points.visible=false
  points.layers.set(surfaceLayer)
  points.renderOrder=4
  const size=new T.Vector2()
  points.onBeforeRender=renderer=>{
    points.material.uniforms.pixels.value=.5*renderer.getDrawingBufferSize(size).y
  }
  scene.add(points)
  let n=0
  function add(i,x,y,z,u,v,strength,limit,energy){
    const wisps=limit>=4&&energy>.02?round(limit*.2):0
    for(let j=0;j<limit&&n<capacity;j++){
      const seed=(Math.imul(i*29+j,2654435761)>>>0)/4294967296
      origin.setXYZ(n,x,y,z)
      impact.setX(n,j<wisps?-energy:energy)
      jet.setXYZW(n++,u,v,strength,seed)
    }
  }
  function draw(){
    points.visible=n>0
    geometry.setDrawRange(0,n)
    if(n)origin.needsUpdate=jet.needsUpdate=impact.needsUpdate=true
    n=0
  }
  return {add,draw,material:points.material}
}

export function makeWaterMotion(scene,river,sim,clock,light){
  const trails=surfaceTrails(sim,river.attributes.fluid.array)
  const field=new T.BufferAttribute(trails.initial,3).setUsage(T.DynamicDrawUsage)
  river.setAttribute('activity',field)
  // Keep the pair four-byte aligned. The narrower byte pair costs more
  // to stream in Chrome on Metal. Update alongside foam at 6/10/14 Hz.
  const falls=new T.BufferAttribute(new Uint16Array(count*2),2,true).setUsage(T.DynamicDrawUsage)
  river.setAttribute('waterfall',falls)
  const guide=new T.BufferAttribute(new Int8Array(count*4),4,true).setUsage(T.DynamicDrawUsage)
  river.setAttribute('flowGuide',guide)
  const spray=makeSpray(scene,clock,light)
  let previous=-1,interval=1/6,drops=4,eye,survey
  function spill(i,u,v,jet,power){
    if(survey)return
    const x=(i%N-half)*S,z=(Math.floor(i/N)-half)*S
    const d2=(eye.x-x)**2+(eye.z-z)**2
    if(d2>=27*27)return
    const energy=Math.sqrt(falls.array[2*i+1]/65535)*(.22+.78*smoothstep(power,.016,.21))
    spray.add(i,x,sim.bed[i]+sim.water[i]+.025,z,u,v,jet,d2<12*12?drops:round(drops*.25),energy)
  }
  function update(time,camera,surveying,op,timber,stones){
    if(previous>=0&&time-previous<interval&&time>=previous)return
    const dt=previous<0?interval:clamp(time-previous,0,.2)
    previous=time;eye=camera.position;survey=surveying
    field.array=trails.step(dt,spill,falls.array,guide.array)
    falls.needsUpdate=guide.needsUpdate=true
    const {contact}=trails
    const {motion:m,root,yaw}=op
    if(m.drive||m.hydraulic||m.swing)
      contact(m.x,m.y+.26*op.scale,m.z,.48*op.scale,m.drive+m.hydraulic+m.swing)
    if(m.drive){
      const p=root.position
      for(const side of [-1,1]){
        const d=side*(op.compact?.89:1.24)
        contact(p.x+Math.sin(yaw)*d,p.y+.35,p.z+Math.cos(yaw)*d,.55,m.drive*1.4)
      }
    }
    for(const s of stones)if(!s.held&&s.sy>.10){
      if(largeRock(s))trails.boulder(s)
      else contact(s.x,s.y+s.offset,s.z,s.sy,0,s.sy,true)
    }
    for(const body of timber.byId.values()){
      const {a,b,radius,va,vb}=body
      if(body.state==='rooted'){
        const height=min(1,body.length)*.5
        contact(a.x,a.y+height,a.z,radius,0,height,true)
        continue
      }
      const steps=max(1,Math.ceil(body.length/.65))
      for(let j=0;j<=steps;j++){
        const t=j/steps
        contact(lerp(a.x,b.x,t),lerp(a.y,b.y,t),lerp(a.z,b.z,t),radius,
          Math.hypot(lerp(va.x,vb.x,t),lerp(va.z,vb.z,t)),radius,true)
      }
    }
    field.needsUpdate=true
    spray.draw()
  }
  return {update,configure(preset){
    interval=1/[6,10,14][preset.waterDetail]
    drops=[4,10,16][preset.waterDetail]
    spray.material.uniforms.mistLimit.value=[52,96,120][preset.waterDetail]
  }}
}
