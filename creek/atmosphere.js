import * as T from 'three'
import {N,S} from './hydro.js'
import {presets} from './graphics.js'
import {surfaceLayer} from './waterline.js'
const {smoothstep,clamp}=T.MathUtils

// The simulation stores moisture in the topsoil, water on the surface
// and canopy shelter independently. Keep all three inputs read-only.
export function surfaceAir(sim,i){
  const c=sim.climate,d=sim.water[i],wet=sim.wet[i],growth=sim.recovery?.[i]||0
  const shade=sim.woodland?.shade[i]||0
  if(d>.014){
    const newPool=sim.initialWater[i]<.014
    return (newPool?1:.54)*(1-clamp(sim.ice[i],0,1))*smoothstep(d,.014,.066)
  }
  const bank=smoothstep(wet,.42,.95)
  const hollow=1-smoothstep(sim.bed[i],.22,2.4)
  if(bank>0)return bank*(.24*hollow+.74*growth+.32*(sim.bankDamp?.[i]||0))
  if(!sim.logged||c.active||c.snowCover>.02||d>.001||sim.frozen[i]>.05)return 0
  const exposure=(1-smoothstep(growth,.015,.29))*(1-smoothstep(shade,.05,.48))
  return -exposure*(1-smoothstep(wet,.07,.37))*(1-smoothstep(Math.abs(sim.bed[i]-sim.original[i]),.035,.25))
}

// A dam can have a dry, raised bank beside a low pool. Place each leaf
// on its own water triangle, never at the higher of the two cell centres.
function leafHeight(river,x,z){
  const u=x/S+(N-1)/2,v=z/S+(N-1)/2
  if(u<0||v<0||u>=N-1||v>=N-1)return null
  const i=Math.floor(v)*N+Math.floor(u)
  let a=u%1,b=v%1,corner=i
  if(a+b>1){corner+=N+1;[a,b]=[1-b,1-a]}
  const c=1-a-b,{position,fluid,silt}=river.attributes
  const depth=fluid.getX(corner)*c+fluid.getX(i+1)*a+fluid.getX(i+N)*b
  if(depth<.01||silt.getZ(corner)*c+silt.getZ(i+1)*a+silt.getZ(i+N)*b>.2)return null
  return position.getY(corner)*c+position.getY(i+1)*a+position.getY(i+N)*b+.01
}

// Snow outside the cab, low ribbons of fog anchored to inundated ground,
// and litter at the faces where the flow solver has caught it.
export function atmosphere(scene,sim,time,light,river){
  const c=sim.climate,fall={value:0},mist={value:0}
  const {skyLight,horizon}=light.uniforms
  const gale={value:0},gust={value:new T.Vector2()}
  const flurry=new Float32Array(11200*3)
  let seed=341
  for(let i=0;i<flurry.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    flurry[i]=seed/4294967296
  }
  function points(name,data,vertexShader,fragmentShader){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(data,3))
    const material=new T.ShaderMaterial({uniforms:{time,fall,mist,gale,gust,skyLight},vertexShader,fragmentShader,
      transparent:true,depthWrite:false})
    const cloud=new T.Points(geometry,material)
    cloud.name=name
    cloud.visible=cloud.frustumCulled=false
    cloud.renderOrder=4
    scene.add(cloud)
    return cloud
  }
  const snow=points('Drifting snow',flurry,`
    uniform float time,fall,gale;uniform vec2 gust;
    varying float alpha;
    void main(){
      float r=position.x;
      vec3 drift=vec3(.35*time+.36*sin(time*1.6+r*40.),-time*(.84+.54*r),.13*time+cos(3.*r+time));
      drift.xz+=gust;
      drift.y+=gale*sin(r*46.+time*2.35)*.27;
      vec3 p=mod(position*27.+drift-cameraPosition,27.)-13.5;
      float d=length(p);
      alpha=fall*smoothstep(1.7,3.8,d)*(1.-smoothstep(8.,13.5,d))*(.55+.45*position.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.);
      gl_PointSize=clamp((16.+19.*r+gale*9.)/max(d,1.),1.,8.);
    }`,`
    varying float alpha;
    uniform vec3 skyLight;
    void main(){
      float a=1.-smoothstep(.18,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(vec3(.9,.95,1.)*skyLight,alpha*.78*a);
      #include <colorspace_fragment>
    }`)
  // A single, bounded point pool for splash crowns and drops under trees.
  // Samples sit on real terrain or the water surface. Staggered world-space
  // phases keep the same patches active when the player turns the camera.
  const drops=points('Rain impacts and canopy drips',new Float32Array(1024*3),`
    attribute float shelter;
    uniform float time;
    uniform vec2 shower;
    varying float alpha,elongation;
    void main(){
      vec3 p=position;
      float seed=fract(dot(p.xz,vec2(.75637,.56984)));
      float age=fract(seed*7.+time*(.54+.7*seed));
      float dist=distance(cameraPosition,p);
      float splash=shower.x*(1.-shelter);
      float drip=shower.y*shelter;
      float falling=step(splash,drip);
      float height=1.8+2.6*seed;
      float fallTime=sqrt(height/4.905);
      float t=age/(.54+.7*seed);
      float hit=t-fallTime*falling;
      float flight=max(0.,height-4.905*t*t);
      p.y+=.016+flight*falling+max(0.,hit*(1.2-4.905*hit));
      elongation=hit<0.?1.:0.;
      float fade=smoothstep(.0,.08,t)*(1.-smoothstep(.07,.24,hit));
      alpha=fade*max(splash,drip)*smoothstep(1.5,3.,dist)*(1.-smoothstep(9.,16.,dist));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      gl_PointSize=clamp((27.+38.*elongation)/max(1.,dist),1.,12.);
    }`,`
    varying float alpha,elongation;
    uniform vec3 skyLight;
    void main(){
      vec2 p=gl_PointCoord-.5;
      p.x*=1.+4.*elongation;
      float shape=1.-smoothstep(.11,.5,length(p));
      gl_FragColor=vec4(vec3(.74,.87,1.)*skyLight,.76*alpha*shape);
      #include <colorspace_fragment>
    }`)
  const shower=drops.material.uniforms.shower={value:new T.Vector2()}
  const anchors=drops.geometry.attributes.position
  const shelter=new T.BufferAttribute(new Float32Array(anchors.count),1)
  drops.geometry.setAttribute('shelter',shelter)
  // Horizontal wisps stay a consistent size in metres as resolution
  // changes. One instanced draw handles water vapour and windblown fines.
  const quad=new T.PlaneGeometry()
  const veil=new T.InstancedBufferGeometry()
  veil.index=quad.index
  veil.attributes=quad.attributes
  // One soft, wide patch per four samples bridges the distance beyond
  // nearby wisps. Both bands share the same draw and wind.
  const dense=Math.min(...Object.values(presets).map(p=>p.mistStep))
  const capacity=Math.ceil(N/dense)**2+Math.ceil(N/(2*dense))**2
  const sources=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  const patchSeed=new T.InstancedBufferAttribute(new Uint8Array(capacity),1)
  sources.setUsage(T.DynamicDrawUsage)
  patchSeed.setUsage(T.DynamicDrawUsage)
  veil.setAttribute('source',sources)
  veil.setAttribute('patchSeed',patchSeed)
  veil.instanceCount=0
  const dust={value:0},wind={value:new T.Vector2()},travelled={value:0},spacing={value:1}
  const fog=new T.Mesh(veil,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time,mist,dust,wind,travelled,spacing,horizon,skyLight},
    vertexShader:`
      attribute vec4 source;
      attribute float patchSeed;
      uniform float time,mist,dust,travelled,spacing;
      uniform vec2 wind;
      varying vec2 offset;
      varying float opacity,phase,dry;
      void main(){
        dry=step(source.w,0.);
        float wide=step(.5,patchSeed);
        phase=mix(dot(source.xz,vec2(2.7,.67)),patchSeed*2.39996,wide);
        float age=fract(phase+travelled*mix(.061,.32,dry));
        float gust=sin(mix(.17,.48,dry)*time+phase);
        vec3 p=source.xyz;
        p.xz+=wind*(age-.5)*mix(4.,5.2,dry);
        p.y+=mix(.24+.54*age+.094*gust,.19+age*.53,dry);
        vec4 centre=modelViewMatrix*vec4(p,1.);
        float d=length(centre.xyz);
        float envelope=smoothstep(0.,.26,age)*(1.-smoothstep(.72,1.,age));
        float blend=smoothstep(18.,38.,d);
        float coverage=mix(1.-blend,blend*(1.-smoothstep(50.,83.,d)),wide);
        if(dry>.5)coverage=(1.-smoothstep(23.,44.,d))*(1.-smoothstep(16.,22.,cameraPosition.y));
        opacity=mix(mist*mix(.42,.34,wide),dust*.28*smoothstep(-.6,.59,gust),dry)*
          abs(source.w)*envelope*smoothstep(2.3,6.,d)*coverage;
        if(opacity<.0005){gl_Position=vec4(2.,2.,2.,1.);return;}
        offset=uv*2.-1.;
        // A high orbit sees the footprint of a wisp across the water.
        float overhead=abs(p.y-cameraPosition.y)/max(d,.1);
        vec2 size=vec2((6.7+1.6*gust)*spacing,1.25+.84*age);
        size*=mix(vec2(1.),vec2(1.86,1.64+overhead),wide);
        centre.xy+=position.xy*size;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      uniform vec3 horizon,skyLight;
      uniform float time;
      varying vec2 offset;
      varying float opacity,phase,dry;
      void main(){
        vec2 p=offset;
        float swirl=sin(5.*p.x+phase+time*.22);
        p.y+=.16*swirl+.066*sin(13.*p.x+phase-time*.28);
        float cloud=(1.-smoothstep(.01,.96,dot(p,p)))*(.79+.17*swirl+.09*sin(p.x*19.+p.y*6.+phase));
        vec3 color=mix(mix(horizon,vec3(.75,.85,.89)*skyLight,.58),vec3(.67,.46,.24)*skyLight,dry);
        gl_FragColor=vec4(color,cloud*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  fog.name='Wetland mist and dry soil drift'
  fog.frustumCulled=fog.visible=false
  fog.renderOrder=4
  scene.add(fog)
  const mats=points('Leaves caught in timber',new Float32Array(2400*3),`
    varying float light;
    void main(){
      light=fract(sin(53.*position.x+169.*position.z)*751.3);
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      gl_PointSize=clamp((46.+32.*light)/max(1.,gl_Position.w),1.,14.);
    }`,`
    varying float light;
    uniform vec3 skyLight;
    void main(){
      vec2 p=gl_PointCoord-.5;
      if(length(vec2(p.x+p.y*(light-.5),p.y*1.64))>.47)discard;
      gl_FragColor=vec4(mix(vec3(.12,.043,.012),vec3(.69,.31,.043),light)*skyLight,.91);
      #include <colorspace_fragment>
    }`)
  // Leaf mats already lie on the water. Keep their point sprites out
  // of the mirror, just like splash rings and spray.
  mats.layers.set(surfaceLayer)
  let last=-1,previous=0,preset=presets.high,wasLow=false,wasSurvey=false
  const sampleEye=new T.Vector3()
  function setGraphics(p){
    preset=p
    spacing.value=Math.sqrt(p.mistStep/6)
    last=-1
  }
  function update(camera,surveying=false){
    const low=!surveying&&camera.position.y<22
    fall.value=c.snow
    gale.value=c.blizzard
    const dt=Math.max(0,Math.min(.1,time.value-previous))
    const travel=dt*c.wind*(.62+5*c.blizzard)
    previous=time.value
    wind.value.copy(light.wind).normalize()
    travelled.value+=dt*c.wind
    // Strong wind disperses fog. Fine dry soil needs a breeze before it
    // lifts, with the strongest response during a hot summer dry spell.
    const melt=c.thaw?clamp(c.melt*22000,0,1):0
    shower.value.set(sim.rain*(.6+.4*c.storm),Math.max(c.afterRain,melt*.7,c.film*.48))
    const dampAir=Math.max(c.morning,c.afterRain*.53*(1-.55*c.heat),melt*.37)
    mist.value=dampAir*(1.28-.62*smoothstep(c.temperature,10,30))*(1-smoothstep(c.wind,.17,.64))*(1-c.blizzard)
    dust.value=sim.logged&&!c.active&&!c.snow?(1-c.snowCover)*(.56+.31*c.drought+.21*c.heat)*
      smoothstep(c.wind,.092,.225):0
    gust.value.x=(gust.value.x+travel*Math.cos(c.windAngle))%27
    gust.value.y=(gust.value.y+travel*Math.sin(c.windAngle))%27
    snow.geometry.setDrawRange(0,Math.round((1800+9400*c.blizzard)*preset.particles))
    if(time.value-last>.4||last<0||low!==wasLow||surveying!==wasSurvey||
       camera.position.distanceToSquared(sampleEye)>16){
      last=time.value
      sampleEye.copy(camera.position)
      wasSurvey=surveying
      wasLow=low
      let count=0
      if(low&&Math.max(shower.value.x,shower.value.y)>.01){
        const cx=Math.round(camera.position.x/S)+(N-1)/2,cz=Math.round(camera.position.z/S)+(N-1)/2
        const stride=preset===presets.performance?4:2
        for(let j=Math.max(stride,Math.ceil((cz-32)/stride)*stride);j<Math.min(N-1,cz+32);j+=stride){
          for(let k=Math.max(stride,Math.ceil((cx-32)/stride)*stride);k<Math.min(N-1,cx+32);k+=stride){
            const i=j*N+k,shade=sim.woodland?.shade[i]||0
            if((k-cx)**2+(j-cz)**2>1024||sim.ice[i]>.4)continue
            if(shower.value.x<.01&&shade<.16)continue
            const x=(k-(N-1)/2)*S+.21*Math.sin(i*37),z=(j-(N-1)/2)*S+.21*Math.sin(i*13)
            anchors.setXYZ(count,x,sim.bed[i]+sim.water[i],z)
            shelter.setX(count++,shade)
          }
        }
      }
      drops.geometry.setDrawRange(0,count)
      if(count)anchors.needsUpdate=shelter.needsUpdate=true
      const leaves=mats.geometry.attributes.position
      let n=0,m=0
      const step=preset.mistStep
      if(!surveying&&(mist.value>.01||low&&dust.value>.01)){
        const eye=camera.position
        for(let row=2;row<N;row+=2*step)for(let col=1;col<N;col+=2*step){
          let mass=0,cx=0,cy=0,cz=0
          for(let j=row;j<=row+step&&j<N;j+=step){
            const stagger=((j-2)/step)*7%step
            for(let k=col+stagger;k<=col+stagger+step&&k<N;k+=step){
              const x=(k-(N-1)/2)*S,z=(j-(N-1)/2)*S
              const d2=(x-eye.x)**2+(z-eye.z)**2
              if(d2>90**2)continue
              const i=j*N+k,weight=surfaceAir(sim,i)
              if(!weight||(weight<0?!low||dust.value<=.01:mist.value<=.01))continue
              const y=sim.bed[i]+sim.water[i]
              if(d2<50**2){
                patchSeed.setX(n,0)
                sources.setXYZW(n++,x,y,z,weight)
              }
              if(weight>0){
                mass+=weight;cx+=weight*x;cy+=weight*y;cz+=weight*z
              }
            }
          }
          if(mass>0){
            // A shifting shoreline moves the weighted centre. Seed by
            // cell so that movement never restarts the lifetime of a wisp.
            const seed=Math.imul(row*N+col,0x9e3779b1)>>>24
            patchSeed.setX(n,1+seed%255)
            sources.setXYZW(n++,cx/mass,cy/mass,cz/mass,mass*.25)
          }
        }
      }
      for(const [key,packed] of c.seals){
        const face=sim.woodFaces.get(key)
        if(!face)continue
        const {i,stride}=face
        if(Math.max(sim.water[i],sim.water[i+stride])<.015)continue
        const x=(i%N-(N-1)/2)*S,z=(Math.floor(i/N)-(N-1)/2)*S
        const sign=Math.sign((stride===1?sim.flowX:sim.flowZ)[i])
        for(let k=0;k<packed*12-1&&m<leaves.count;k++){
          const a=S*(.5-sign*(.12+.05*(k%5))),b=S*(Math.sin(key*3+k*2.4)*.43)
          const px=x+(stride===1?a:b),pz=z+(stride===1?b:a)
          const h=leafHeight(river,px,pz)
          if(h!==null)leaves.setXYZ(m++,px,h,pz)
        }
      }
      veil.instanceCount=n
      mats.geometry.setDrawRange(0,m)
      if(n)sources.needsUpdate=patchSeed.needsUpdate=true
      if(m)leaves.needsUpdate=true
    }
    drops.visible=low&&Math.max(shower.value.x,shower.value.y)>.01&&drops.geometry.drawRange.count>0
    snow.visible=low&&fall.value>.01
    fog.visible=!surveying&&(mist.value>.01||low&&dust.value>.01)&&veil.instanceCount>0
    mats.visible=mats.geometry.drawRange.count>0
  }
  return {update,snow,fog,drops,setGraphics}
}
