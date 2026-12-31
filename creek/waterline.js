import * as T from 'three'
import {N,S} from './hydro.js'

// HUD geometry and effects already drawn on the water belong only to
// the player's view. The reflected camera disables this one layer.
export const surfaceLayer=1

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
      Object.assign(shader.uniforms,{waterline,highestWater})
      if(shader.outputColorSpace!==T.LinearSRGBColorSpace)return
      shader.vertexShader='varying vec3 vMirrorPoint;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`#include <project_vertex>
        vMirrorPoint=cameraPosition+mvPosition.xyz*mat3(viewMatrix);`)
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
  return function prepare(scene,time){
    // Snapshot the drawn water only when the preset refreshes reflections.
    // No reads from the GPU and no writes to the simulation or river mesh.
    const {position,fluid,sheetInfo,silt}=river.attributes
    const {position:bed,snow}=land.attributes
    top=-1e6
    for(let i=0;i<position.count;i++){
      const depth=fluid.getX(i)
      let y=position.getY(i)+sheetInfo.getX(i)*.09
      if(depth>.02)y+=.009*Math.sin(position.getX(i)*6+position.getZ(i)*3-time*2)*
        T.MathUtils.smoothstep(depth,.02,.32)*(1-silt.getZ(i))
      // A dry river vertex may extend the neighbouring water plane
      // over exposed soil. Never clip a dry object to that extension.
      const ground=bed.getY(i)+snow.getX(i)*.062
      if(depth<.003)y=Math.min(y,ground)
      data[2*i]=y
      data[2*i+1]=ground
      top=Math.max(top,y,ground)
    }
    map.needsUpdate=true
    // Include newly sprouted plants and swapped machine parts as they appear.
    scene.traverseVisible(visit)
  }
}
