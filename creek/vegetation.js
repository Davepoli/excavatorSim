import * as T from 'three'
import {sample,S} from './hydro.js'

const {smoothstep,clamp}=T.MathUtils

// Sample only the two instanced bulrush batches. The flow grid holds
// discharge on cell faces, half a cell to the east/south of each centre.
export function reedLean(sim,x,z,out){
  const h=sample(sim.water,x,z)
  if(h<=.008)return out.set(0,0)
  const ice=sim.iceActive?sample(sim.ice,x,z):0
  if(ice>=.35)return out.set(0,0)
  const qx=sample(sim.flowX,x-S*.5,z),qz=sample(sim.flowZ,x,z-S*.5)
  const q=Math.hypot(qx,qz)
  if(q<1e-6)return out.set(0,0)
  const wet=smoothstep(h,.008,.18)*(1-smoothstep(ice,.03,.35))
  return out.set(qx,qz).multiplyScalar(.34*wet/(q+.46*h))
}

function reeds(mesh,sim){
  // The plants are upright with independent yaw and scale. Shearing just
  // the Y column leans the tips in world coordinates and pins the roots.
  const attr=mesh.instanceMatrix,a=attr.array
  const targets=new Float32Array(attr.count*6),lean=new T.Vector2()
  let lastCount=0,next=0
  return (time,dt,interval)=>{
    const sampleNow=time>=next||time<next-interval
    if(sampleNow)next=time+interval
    const blend=1-Math.exp(-dt*5)
    let dirty=false
    for(let i=0;i<mesh.count;i++){
      const m=i*16,k=i*6,x=a[m+12],z=a[m+14]
      // Growth can reuse an instance slot for a different patch.
      const fresh=i>=lastCount||targets[k]!==x||targets[k+1]!==z
      if(sampleNow||fresh){
        reedLean(sim,x,z,lean)
        targets[k]=x;targets[k+1]=z
        targets[k+2]=lean.x;targets[k+3]=lean.y
      }
      // Keep the bend across growth passes that rebuild the matrix.
      const f=fresh?1:blend
      targets[k+4]+=(targets[k+2]-targets[k+4])*f
      targets[k+5]+=(targets[k+3]-targets[k+5])*f
      const dx=targets[k+4]*a[m+5],dz=targets[k+5]*a[m+5]
      if(Math.abs(dx-a[m+4])+Math.abs(dz-a[m+6])<.00015)continue
      a[m+4]=dx;a[m+6]=dz
      dirty=true
    }
    lastCount=mesh.count
    if(dirty)attr.needsUpdate=true
  }
}

// The atlas uses 0/1 and 4/5 for spruce, 2/3 and 6/7 for broadleaf,
// 8–12 for low plants, 13 for pine tops, and 14/15 for solid timber.
// Only flexible vertices have a nonzero breeze weight. The input after
// <begin_vertex> already contains any timber pose (including a fallen tree).
const bending=`
  vec2 plantTile=floor(vec2(uv.x,1.-uv.y)*4.);
  float plantId=plantTile.x+4.*plantTile.y;
  bool lowPlant=plantId>=8.&&plantId<=12.;
  #ifdef USE_INSTANCING
    if(lowPlant)transformed.y*=1.-.57*plantAir.y;
  #endif
  if(breeze>0. && plantWind.z>0.){
    #ifdef USE_INSTANCING
      mat3 frame=mat3(instanceMatrix);
      vec2 locationXZ=instanceMatrix[3].xz;
    #else
      mat3 frame=mat3(modelMatrix);
      vec2 locationXZ=(modelMatrix*vec4(transformed,1.)).xz;
    #endif
    bool broadleaf=plantId<8.&&plantTile.x>=2.;
    float flex=lowPlant?1.26:(broadleaf?1.:.56);
    vec2 downwind=plantWind.xy;
    vec2 crosswind=vec2(-downwind.y,downwind.x);
    float t=plantAir.x;
    float phase=.48*dot(locationXZ,downwind)-plantWind.w;
    float localPhase=dot(locationXZ,vec2(1.47,2.13));
    if(plantAir.w>.5)phase+=.83*sin(.39*dot(locationXZ,crosswind)+t*.51);
    float crest=.5+.5*sin(phase);
    float flutter=sin(t*(lowPlant?4.7:(broadleaf?3.15:1.75))+localPhase);
    // The mean of crest² is 3/8. Deepen the lull and lift the peak
    // without adding a permanent lean or speeding up the wave.
    float wave=crest*crest;
    float contrast=lowPlant?plantGust.x:plantGust.y;
    float gust=.43+.94*wave+contrast*(wave-.375);
    #if defined(LAMBERT) && defined(USE_COLOR)
      // A turning leaf catches a little more daylight. Reuse its vertex
      // colour so the travelling front reads even at subpixel tip travel.
      vColor.rgb*=1.+plantGust.z*(wave-.375);
    #endif
    vec2 sway=downwind*(gust+.15*flutter)+crosswind*(.16*flutter);
    if(plantAir.w>.5){
      float trace=sin(t*1.22-dot(locationXZ,downwind)*.87+localPhase*.11);
      sway+=crosswind*(.17*trace*gust)+downwind*(.13*trace);
      if(plantAir.w>1.5 && (broadleaf||lowPlant))
        sway+=crosswind*(.09*sin(t*8.6+localPhase*2.7+position.y*4.));
    }
    // A rotated clump must bend in the same compass direction as its
    // neighbours. Convert a world offset back to the plant's local axes.
    vec3 scale2=vec3(dot(frame[0],frame[0]),dot(frame[1],frame[1]),dot(frame[2],frame[2]));
    vec3 offset=vec3(sway.x,0.,sway.y)*(breeze*plantWind.z*flex*sqrt(scale2.y));
    vec3 localBend=(offset*frame)/max(scale2,vec3(.000001));
    if(lowPlant)localBend.y=0.;
    transformed+=localBend;
  }
`

// The one directional light is evaluated last in the Lambert lighting
// chunk. Its colour already includes the sun shadow. shadeClouds applies
// to this contribution too. This is diffuse transmission, not alpha blending.
const throughLeaves=`
  #if NUM_DIR_LIGHTS > 0
    if((broad||herb)&&plantAir.z>0.){
      float back=max(0.,-dot(directLight.direction,geometryViewDir));
      float glow=back*back;
      if(plantAir.w>.5){
        float thinSide=max(0.,-dot(normal,directLight.direction));
        glow*=.75+.85*thinSide+.35*glow;
      }
      float thickness=smoothstep(.008,.066,diffuseColor.g)*(herb?.18:.24);
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*
        vec3(1.25,1.08,.64)*(glow*thickness*plantAir.z);
    }
  #endif
`

export function makeVegetation(sim){
  const plantWind={value:new T.Vector4(1,0,0,0)},plantAir={value:new T.Vector4(0,0,0,0)}
  const plantGust={value:new T.Vector3()}
  const banks=[],depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const shadows=new WeakSet()
  let detail=0,phase=0
  function update(time,dt,wind,sky){
    const speed=wind.length(),snow=sim.climate.snowCover||0
    const pressure=clamp(speed,0,1.35)
    phase=(phase+dt*.48*(1.55+4.4*pressure))%(2*Math.PI)
    const amplitude=(.92*smoothstep(pressure,.01,.34)+1.62*pressure)*(1-.59*snow)
    const dir=plantWind.value
    if(speed>.0001)dir.set(wind.x/speed,wind.y/speed,amplitude,phase)
    else dir.set(1,0,0,phase)
    const daylight=sky.moon?0:sky.day*(1-.89*snow)
    plantAir.value.set(time,snow,daylight,detail)
    // Give crowns a little more contrast than grass in a breeze. Leave
    // storm deflection alone and fade the daylight cue in calm air or snow.
    const extra=(1-smoothstep(pressure,.18,.85))*(1-snow)
    plantGust.value.set(.32*extra,.56*extra,.18*daylight*smoothstep(pressure,.01,.16))
    for(const bank of banks)bank(time,dt,detail===0?.25:detail===1?.125:1/12)
  }
  function bend(shader){
    Object.assign(shader.uniforms,{plantWind,plantAir,plantGust})
    shader.vertexShader='uniform vec4 plantWind,plantAir; uniform vec3 plantGust; attribute float breeze;\n'+
      shader.vertexShader.replace('#include <project_vertex>',bending+'\n#include <project_vertex>')
  }
  function apply(shader){
    bend(shader)
    shader.fragmentShader='uniform vec4 plantAir;\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>','#include <lights_fragment_end>'+throughLeaves)
  }
  function bind(mesh,isReed=false){
    if(isReed)banks.push(reeds(mesh,sim))
    const material=mesh.customDepthMaterial??=depth
    if(shadows.has(material))return
    shadows.add(material)
    const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+'-bending'
    material.onBeforeCompile=function(shader,gl){
      compile.call(this,shader,gl)
      bend(shader)
    }
  }
  return {apply,bind,update,configure(preset){detail=preset.vegetationDetail}}
}
