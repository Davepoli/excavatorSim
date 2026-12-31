import * as T from 'three'

const {smoothstep,clamp}=T.MathUtils

// The light volume stops at the local shadow frustum. Don't brighten
// moonlight, survey overlays, or snow and rain curtains.
export function beamStrength(c,sun,survey){
  if(survey||c.solar.day<.5||c.solar.elevation<=0||c.blizzard>.01)return 0
  const clear=1-smoothstep(c.cloud+.16*c.approach,.16,.71)
  const lowSun=1-smoothstep(c.solar.elevation,.25,.96)
  const mist=Math.max(c.morning,c.afterRain*.84)*(1-smoothstep(c.wind,.17,.65))
  const air=.18+.51*lowSun+.91*mist
  return clear*air*smoothstep(sun.intensity,.06,2.1)*(1-c.snow)*(1-c.storm)
}

// Pack four consecutive parts of each view ray into one small RGBA texture.
// Each component can then be depth-tested against the existing main buffer.
// No scene colour copy, second forest draw, or new shadow casters.
const lightVertex=`
  varying vec3 ray;
  void main(){
    vec3 local=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
    ray=local*mat3(viewMatrix);
    gl_Position=vec4(position.xy,0.,1.);
  }`
const lightFragment=`
  #include <packing>
  uniform sampler2D occluders;
  uniform mat4 toSun;
  uniform vec3 lightDir;
  varying vec3 ray;

  float blocked(vec3 q){
    float z=unpackRGBAToDepth(texture2D(occluders,q.xy));
    return smoothstep(.001,.009,q.z-z);
  }

  float integrate(vec3 origin,vec3 travel,float start,float width,float jitter){
    float total=0.;
    float stride=width/float(STEPS);
    for(int i=0;i<STEPS;i++){
      float t=start+(float(i)+jitter)*stride;
      vec3 q=origin+travel*t;
      vec2 border=abs(q.xy-.5);
      float edge=1.-smoothstep(.35,.495,max(border.x,border.y));
      float height=cameraPosition.y+ray.y*t;
      float air=smoothstep(-1.6,.6,height)*(1.-smoothstep(7.,20.,height));
      float direct=1.-blocked(q);
      // A shaft needs contrast with nearby shade. Broad open sky should
      // not put a glowing veil over the clearing. Shadow width is 50 m.
      float signX=mod(float(i),2.)<.5?-1.:1.;
      vec3 offset=vec3(signX*.052,.024,0.);
      float shade=blocked(q+offset);
      #ifdef VOLUME
        shade=.5*(shade+blocked(q-offset));
        air*=exp(-.034*t*length(ray));
      #endif
      total+=edge*air*direct*shade;
    }
    return total/float(STEPS);
  }

  void main(){
    vec3 origin=(toSun*vec4(cameraPosition,1.)).xyz;
    vec3 travel=(toSun*vec4(ray,0.)).xyz;
    float facing=dot(normalize(ray),lightDir);
    float forward=.16+.84*pow(max(0.,.5+.5*facing),3.);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec4 lit=vec4(integrate(origin,travel,1.6,4.4,jitter),
                  integrate(origin,travel,6.,6.,fract(jitter+.25)),
                  integrate(origin,travel,12.,8.,fract(jitter+.5)),
                  integrate(origin,travel,20.,12.,fract(jitter+.75)));
    gl_FragColor=lit*forward;
  }`

// Gather along the projected sunlight as well as across it. Filtering the
// small field once avoids doing these taps four times at display resolution.
const softenVertex=`
  uniform vec3 lightDir;
  varying vec2 coord,axis;
  void main(){
    coord=position.xy*.5+.5;
    vec3 sun=mat3(viewMatrix)*lightDir;
    axis=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*sun.xy+position.xy*sun.z;
    gl_Position=vec4(position.xy,0.,1.);
  }`
const softenFragment=`
  uniform sampler2D field;
  varying vec2 coord,axis;
  void main(){
    vec2 size=vec2(textureSize(field,0));
    vec2 dir=axis*size;
    dir/=max(length(dir),1.);
    vec2 a=dir*2.15/size;
    vec2 b=vec2(-dir.y,dir.x)*1.25/size;
    vec4 core=texture2D(field,coord);
    vec4 crossTaps=texture2D(field,coord+a)+texture2D(field,coord-a)
                  +texture2D(field,coord+b)+texture2D(field,coord-b);
    vec4 corners=texture2D(field,coord+a+b)+texture2D(field,coord-a+b)
                +texture2D(field,coord+a-b)+texture2D(field,coord-a-b);
    gl_FragColor=core*.2+crossTaps*.125+corners*.075;
  }`

const blendVertex=`
  varying vec2 coord;
  flat varying int band;
  void main(){
    coord=position.xy*.5+.5;
    band=gl_InstanceID;
    float d=vec4(3.8,9.,16.,26.)[band];
    vec4 p=projectionMatrix*vec4(0.,0.,-d,1.);
    gl_Position=vec4(position.xy,p.z/p.w,1.);
  }`
const blendFragment=`
  uniform sampler2D field;
  uniform vec3 scatter;
  uniform vec4 weights;
  varying vec2 coord;
  flat varying int band;
  void main(){
    float value=texture2D(field,coord)[band]*weights[band];
    gl_FragColor=vec4(scatter*value,1.);
  }`

function screen(material,layers=false){
  const geometry=layers?new T.InstancedBufferGeometry():new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  if(layers)geometry.instanceCount=4
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  return mesh
}

export function makeSunbeams(sun,climate,light){
  let limit=0,passes
  const size=new T.Vector2()

  function allocate(){
    const volume=limit>320
    const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
    target.texture.name='Canopy light volume'
    const filtered=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
    filtered.texture.name='Soft canopy light'
    const occluders={value:null},scatter={value:new T.Vector3()}
    const trace=screen(new T.ShaderMaterial({
      defines:volume?{STEPS:10,VOLUME:1}:{STEPS:4},
      uniforms:{occluders,toSun:{value:sun.shadow.matrix},lightDir:light.uniforms.sun},
      vertexShader:lightVertex,fragmentShader:lightFragment,
      depthTest:false,depthWrite:false,toneMapped:false,blending:T.NoBlending
    }))
    const soften=screen(new T.ShaderMaterial({
      uniforms:{field:{value:target.texture},lightDir:light.uniforms.sun},
      vertexShader:softenVertex,fragmentShader:softenFragment,
      depthTest:false,depthWrite:false,toneMapped:false,blending:T.NoBlending
    }))
    const blend=screen(new T.ShaderMaterial({
      uniforms:{scatter,field:{value:filtered.texture},
        weights:{value:volume?new T.Vector4(.26,.36,.48,.72):new T.Vector4(.22,.26,.29,.32)}},
      vertexShader:blendVertex,fragmentShader:blendFragment,
      // Screen blend brings out shafts against dark trees without clipping the sky.
      transparent:true,blending:T.CustomBlending,blendSrc:T.OneMinusDstColorFactor,
      blendDst:T.OneFactor,depthWrite:false,toneMapped:false
    }),true)
    return {trace,soften,blend,target,filtered,occluders,scatter}
  }

  function configure(width){
    if(width===limit)return
    limit=width
    if(!passes)return
    passes.target.dispose()
    passes.filtered.dispose()
    for(const mesh of [passes.trace,passes.soften,passes.blend]){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    passes=null
  }

  function draw(renderer,camera,survey){
    if(!limit||!sun.shadow.map)return
    const strength=beamStrength(climate,sun,survey)
    if(strength<.015)return
    passes??=allocate()
    const {trace,soften,blend,target,filtered,occluders,scatter}=passes
    renderer.getDrawingBufferSize(size)
    const scale=Math.min(.5,limit/Math.max(1,size.x,size.y))
    target.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)))
    filtered.setSize(target.width,target.height)
    occluders.value=sun.shadow.map.texture
    const warmth=clamp(1-climate.solar.elevation,0,1)
    scatter.value.set(1,.92-.2*warmth,.79-.34*warmth).multiplyScalar(strength*1.03)
    const clear=renderer.autoClear
    const previous=renderer.getRenderTarget()
    try{
      renderer.autoClear=false
      renderer.setRenderTarget(target)
      renderer.render(trace,camera)
      renderer.setRenderTarget(filtered)
      renderer.render(soften,camera)
      renderer.setRenderTarget(previous)
      renderer.render(blend,camera)
    }finally{
      renderer.setRenderTarget(previous)
      renderer.autoClear=clear
    }
  }
  return {configure,draw}
}
