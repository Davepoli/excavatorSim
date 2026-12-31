import * as T from 'three'
import {N,S,channel} from './hydro.js'

// HUD geometry and effects already drawn on the water belong only to
// the player's view. The reflected camera disables this one layer.
export const surfaceLayer=1

// Blend fixed water samples around the focus. Moving over a dam changes
// their weights continuously, even as cells enter or leave the circle.
const half=(N-1)/2,nearRadius=5.5/S,bankRadius=10/S
export function reflectionLevel(sim,focus){
  const u=T.MathUtils.clamp(focus.x/S+half,0,N-1)
  const v=T.MathUtils.clamp(focus.z/S+half,0,N-1)
  return sampleLevel(sim,u,v,nearRadius)
}

function sampleLevel(sim,u,v,radius){
  const {bed,water}=sim
  const left=Math.max(0,Math.ceil(u-radius)),right=Math.min(N-1,u+radius)
  const top=Math.max(0,Math.ceil(v-radius)),bottom=Math.min(N-1,v+radius)
  let sum=0,weight=0
  for(let j=top;j<=bottom;j++){
    const dz2=(v-j)**2
    for(let i=left;i<=right;i++){
      const k=j*N+i,d=water[k]
      if(d<=.003)continue
      const r=1-((u-i)**2+dz2)/(radius*radius)
      if(r<=0)continue
      // A thin film on a high bank should have little say in the mirror.
      const w=r*r*r*T.MathUtils.smoothstep(d,.003,.18)
      sum+=w*(bed[k]+d)
      weight+=w
    }
  }
  if(weight>=1)return sum/weight
  // On dry banks widen the search once, then fall back to the channel.
  // Crossfade while the last sample dries or moves out of range.
  const z=(v-half)*S
  const fallback=radius===nearRadius?sampleLevel(sim,u,v,bankRadius):channelLevel(sim,z)
  return weight>0?T.MathUtils.lerp(fallback,sum/weight,T.MathUtils.smoothstep(weight,0,1)):fallback
}

function channelLevel(sim,z){
  const x=channel(z)
  return sim.ground(x,z)+sim.depth(x,z)
}

// The mirror still uses one camera, but the valley has many different
// water levels. Sample the same two triangles per cell as PlaneGeometry,
// using separate water and soil heights. The mirror looks up from below
// the terrain, where the forest parks props buried by excavation.
const clip=`
  varying vec3 vMirrorPoint;
  uniform highp sampler2D waterline;
  uniform float highestWater;
  bool submerged(vec3 p){
    if(p.y>highestWater)return false;
    vec2 grid=p.xz/${S.toFixed(5)}+${((N-1)/2).toFixed(1)};
    if(any(lessThan(grid,vec2(0.)))||any(greaterThan(grid,vec2(${N-1}.))))return false;
    ivec2 cell=min(ivec2(grid),ivec2(${N-2}));
    vec2 f=grid-vec2(cell);
    bool upper=f.x+f.y>1.;
    if(upper)f=1.-f.yx;
    vec2 corner=texelFetch(waterline,cell+ivec2(upper?1:0),0).rg;
    vec2 alongX=texelFetch(waterline,cell+ivec2(1,0),0).rg;
    vec2 alongZ=texelFetch(waterline,cell+ivec2(0,1),0).rg;
    vec2 surface=corner*(1.-f.x-f.y)+f.x*alongX+f.y*alongZ;
    return p.y<max(surface.x,surface.y);
  }
`

export function makeWaterlineClip(renderer,target,river,land){
  const data=new Float32Array(N*N*2)
  const map=new T.DataTexture(data,N,N,T.RGFormat,T.FloatType)
  const waterline={value:map}
  // One filtered half-float per grid point (85 KiB). Both sides of the
  // reflection use this snapshot until the preset refreshes the mirror.
  const mirrorLevel={value:0}
  const shifts=new Uint16Array(N*N)
  const offset=new T.DataTexture(shifts,N,N,T.RedFormat,T.HalfFloatType)
  offset.magFilter=offset.minFilter=T.LinearFilter
  const waterOffset={value:offset}
  let top
  // Other offscreen views can share the linear program. Disable the clip
  // for them even if Three switches cameras without recompiling it.
  const highestWater={get value(){return renderer.getRenderTarget()===target?top:-1e6}}
  const installed=new WeakSet()
  function install(mat){
    if(installed.has(mat)||mat.isShaderMaterial)return
    installed.add(mat)
    const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
    mat.customProgramCacheKey=()=>key+'-waterline'
    mat.onBeforeCompile=function(shader,gl){
      compile.call(this,shader,gl)
      // Three shares uniforms between variants. Keep the screen shader
      // unchanged, including its view of the bed through the water.
      Object.assign(shader.uniforms,{waterline,highestWater,waterOffset,mirrorLevel})
      if(shader.outputColorSpace!==T.LinearSRGBColorSpace)return
      shader.vertexShader=`
        uniform highp sampler2D waterOffset;
        uniform float highestWater,mirrorLevel;
        varying vec3 vMirrorPoint;
      `+shader.vertexShader.replace(
        '#include <project_vertex>',`#include <project_vertex>
        vMirrorPoint=cameraPosition+mvPosition.xyz*mat3(viewMatrix);
        // Keep real coordinates for clipping. Shift only the mirror image
        // close to water, leaving high crowns and distant landmarks alone.
        if(vMirrorPoint.y<min(highestWater+5.,mirrorLevel+7.) &&
           max(abs(vMirrorPoint.x),abs(vMirrorPoint.z))<=${(half*S).toFixed(1)}){
          vec2 coords=vMirrorPoint.xz/${(N*S).toFixed(1)}+.5;
          float shift=textureLod(waterOffset,coords,0.).r;
          float above=vMirrorPoint.y-mirrorLevel+shift/1.55;
          gl_Position+=projectionMatrix*viewMatrix[1]*(shift*(1.-smoothstep(1.5,5.,above)));
        }`)
      shader.fragmentShader=clip+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        if(submerged(vMirrorPoint))discard;`)
    }
    mat.needsUpdate=true
  }
  function visit(object){
    if(!object.isMesh)return
    if(Array.isArray(object.material))object.material.forEach(install)
    else install(object.material)
  }
  function prepare(scene,time,level=0){
    // Snapshot the drawn water only when the preset refreshes reflections.
    // No reads from the GPU and no writes to the simulation or river mesh.
    const {position,fluid,sheetInfo,silt}=river.attributes
    const {position:bed,snow}=land.attributes
    mirrorLevel.value=level
    top=-1e6
    for(let i=0;i<position.count;i++){
      const depth=fluid.getX(i)
      let y=position.getY(i)+sheetInfo.getX(i)*.09
      if(depth>.02)y+=.009*Math.sin(position.getX(i)*6+position.getZ(i)*3-time*2)*
        T.MathUtils.smoothstep(depth,.02,.32)*(1-silt.getZ(i))
      // Extend the local plane across the first bank vertex, like the
      // drawn river. The real clip height below stays at the soil surface.
      let nearby=depth
      if(nearby<.045){
        const x=i%N
        nearby=Math.max(nearby,x>0?fluid.getX(i-1):0,x<N-1?fluid.getX(i+1):0,
          i>=N?fluid.getX(i-N):0,i<N*(N-1)?fluid.getX(i+N):0)
      }
      // A film of rain should not suddenly shift a whole bank. Bound the
      // correction when a high spring and the valley share the same view.
      const strength=T.MathUtils.smoothstep(nearby,.003,.045)
      shifts[i]=strength?T.DataUtils.toHalfFloat(strength*T.MathUtils.clamp(1.55*(level-y),-1.8,1.8)):0
      // A dry river vertex may extend the neighbouring water plane
      // over exposed soil. Never clip a dry object to that extension.
      const ground=bed.getY(i)+snow.getX(i)*.062
      if(depth<.003)y=Math.min(y,ground)
      data[2*i]=y
      data[2*i+1]=ground
      top=Math.max(top,y,ground)
    }
    map.needsUpdate=offset.needsUpdate=true
    // Include newly sprouted plants and swapped machine parts as they appear.
    scene.traverseVisible(visit)
  }
  return {prepare,waterOffset,mirrorLevel}
}
