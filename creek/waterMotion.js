import * as T from 'three'
import {N,S} from './hydro.js'
import {surfaceLayer} from './waterline.js'

const {min,max,abs,round}=Math
const {smoothstep,clamp,lerp}=T.MathUtils
const half=(N-1)/2,count=N*N

// Record the two ends of each flowing drop using its head and discharge.
// A wide shallow current can move quickly without making a plunging sheet.
function fallingFace(falls,from,to,flux,drop){
  const power=flux*max(0,drop)
  if(falls&&drop>.045&&power>.004){
    const sheet=round(65535*smoothstep(drop,.045,.36)*smoothstep(power,.004,.067))
    falls[2*from]=max(falls[2*from],sheet)
    falls[2*to+1]=max(falls[2*to+1],sheet)
  }
  return power
}

// Only count incoming discharges down a free surface drop.
export function spillPower(sim,i,falls){
  const {bed,water,flowX:u,flowZ:v}=sim
  const head=bed[i]+water[i]+.024
  let power=0
  if(u[i-1]>.01)power+=fallingFace(falls,i-1,i,u[i-1],bed[i-1]+water[i-1]-head)
  if(u[i]<-.01)power+=fallingFace(falls,i+1,i,-u[i],bed[i+1]+water[i+1]-head)
  if(v[i-N]>.01)power+=fallingFace(falls,i-N,i,v[i-N],bed[i-N]+water[i-N]-head)
  if(v[i]<-.01)power+=fallingFace(falls,i+N,i,-v[i],bed[i+N]+water[i+N]-head)
  return power
}

// A cosmetic field on the existing half-metre water mesh. Red carries
// foam, green is signed spin and blue is the trail of a moving object.
// Backtrace the old field through the local current. Never write into
// depth, discharge, turbidity or the sediment that drives erosion.
export function surfaceTrails(sim,fluid){
  let sourceScale=1
  let last=new Float32Array(count*3),next=new Float32Array(count*3)
  function step(dt,spill,falls){
    falls?.fill(0)
    const {water,ice,iceActive}=sim
    const fade=Math.exp(-dt*.65),settle=Math.exp(-dt*1.7)
    sourceScale=1-Math.exp(-dt*5)
    next.fill(0)
    for(let i=N+1;i<count-N-1;i++){
      if(water[i]<.012||i%N===0||i%N===N-1||iceActive&&ice[i]>.25)continue
      const k=i*4,u=fluid[k+1],v=fluid[k+2],speed2=u*u+v*v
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
      if(power>.016)spill(i,u,v,jet)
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
  function contact(x,y,z,r,motion=0,height=r){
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
  }
  return {step,contact,initial:last}
}

// A small pool of ballistic drops. Each seed belongs to a particular
// spill cell, so changing the number of sources doesn't reshuffle a jet.
function makeSpray(scene,clock,light){
  const capacity=640,geometry=new T.BufferGeometry()
  const origin=new T.BufferAttribute(new Float32Array(capacity*3),3)
  const jet=new T.BufferAttribute(new Float32Array(capacity*4),4)
  geometry.setAttribute('position',origin.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('jet',jet.setUsage(T.DynamicDrawUsage))
  const points=new T.Points(geometry,new T.ShaderMaterial({
    defines:{WHITEWATER:1},
    uniforms:{time:clock,skyLight:light.uniforms.skyLight},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 jet;
      uniform float time;
      varying float mist;
      void main(){
        float seed=jet.w;
#if WHITEWATER
        // A low fan of fine spray leaves the impact downstream. A few
        // heavier drops carry farther and above the foam.
        float size=fract(seed*37.);
        float life=.12+.27*jet.z*size*size;
        float period=.4+.12*fract(seed*21.);
#else
        float life=.16+.25*jet.z*(.5+.5*fract(seed*37.));
        float period=.41+.095*fract(seed*21.);
#endif
        // Keep the emission period independent of the changing discharge.
        // Otherwise a small change in flow jumps the phase in long games.
        float age=min(life,fract(time/period+seed)*period);
        float t=age/life;
        vec2 jitter=vec2(sin(seed*74.),cos(seed*39.));
        vec3 p=position;
#if WHITEWATER
        p.xz+=.21*jitter+age*(jet.xy*.53+jitter*.46);
#else
        p.xz+=.18*jitter+age*(jet.xy*.39+jitter*.78);
#endif
        p.y+=4.905*age*(life-age);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
#if WHITEWATER
        gl_PointSize=clamp((8.+17.*size)/max(.5,-mv.z),1.,9.);
        mist=4.*t*(1.-t)*(.34+.38*size)*jet.z*(1.-smoothstep(14.,27.,-mv.z));
#else
        gl_PointSize=clamp((6.+20.*fract(seed*8.))/max(.5,-mv.z),1.,9.);
        mist=sin(t*3.14159)*.86*jet.z*(1.-smoothstep(14.,27.,-mv.z));
#endif
      }`,
    fragmentShader:`
      uniform vec3 skyLight;
      varying float mist;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(skyLight*vec3(.76,.94,1.),mist*max(0.,1.-dot(q,q)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  points.name='Spill spray'
  points.frustumCulled=points.visible=false
  points.layers.set(surfaceLayer)
  points.renderOrder=4
  scene.add(points)
  let n=0
  function add(i,x,y,z,u,v,strength,limit){
    for(let j=0;j<limit&&n<capacity;j++){
      const seed=(Math.imul(i*29+j,2654435761)>>>0)/4294967296
      origin.setXYZ(n,x,y,z)
      jet.setXYZW(n++,u,v,strength,seed)
    }
  }
  function draw(){
    points.visible=n>0
    geometry.setDrawRange(0,n)
    if(n)origin.needsUpdate=jet.needsUpdate=true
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
  const spray=makeSpray(scene,clock,light)
  let previous=-1,interval=1/6,drops=4,eye,survey,preview=true
  function setWhitewater(enabled){
    preview=enabled
    spray.material.defines.WHITEWATER=Number(enabled)
    spray.material.needsUpdate=true
    // A long spell in the original view can leave an obsolete drop.
    // Hide stale markings until the next regular visual update.
    if(!enabled)falls.array.fill(0)
    else falls.needsUpdate=true
  }
  function spill(i,u,v,jet){
    if(survey)return
    const x=(i%N-half)*S,z=(Math.floor(i/N)-half)*S
    const d2=(eye.x-x)**2+(eye.z-z)**2
    if(d2>=27*27)return
    spray.add(i,x,sim.bed[i]+sim.water[i]+.025,z,u,v,jet,d2<12*12?drops:round(drops*.25))
  }
  function update(time,camera,surveying,op,timber,stones){
    if(previous>=0&&time-previous<interval&&time>=previous)return
    const dt=previous<0?interval:clamp(time-previous,0,.2)
    previous=time;eye=camera.position;survey=surveying
    field.array=trails.step(dt,spill,preview?falls.array:undefined)
    if(preview)falls.needsUpdate=true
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
    for(const s of stones)if(!s.held&&s.sy>.10)contact(s.x,s.y+s.offset,s.z,s.sy)
    for(const body of timber.byId.values()){
      const {a,b,radius,va,vb}=body
      if(body.state==='rooted'){
        const height=min(1,body.length)*.5
        contact(a.x,a.y+height,a.z,radius,0,height)
        continue
      }
      const steps=max(1,Math.ceil(body.length/.65))
      for(let j=0;j<=steps;j++){
        const t=j/steps
        contact(lerp(a.x,b.x,t),lerp(a.y,b.y,t),lerp(a.z,b.z,t),radius,
          Math.hypot(lerp(va.x,vb.x,t),lerp(va.z,vb.z,t)))
      }
    }
    field.needsUpdate=true
    spray.draw()
  }
  return {update,setWhitewater,configure(preset){
    interval=1/[6,10,14][preset.waterDetail]
    drops=[4,10,16][preset.waterDetail]
  }}
}
