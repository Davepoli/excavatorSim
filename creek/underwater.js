import * as T from 'three'

const {smoothstep}=T.MathUtils

// A small seamless light map. Project a uniform sheet of rays through
// crossing waves and accumulate where they converge. No simulation RNG.
export function causticMap(){
  const n=256,mask=n-1,counts=new Float32Array(n*n)
  const sin=new Float32Array(n*3)
  for(let i=0;i<sin.length;i++)sin[i]=Math.sin(i*2*Math.PI/sin.length)
  const wave=i=>sin[(i+sin.length*32)%sin.length]
  for(let j=0;j<n*3;j++)for(let i=0;i<n*3;i++){
    const a=wave(5*i+2*j),b=wave(3*i-6*j),c=wave(4*i+7*j),d=wave(8*i-3*j)
    const x=i/3+6*a+2.2*b+2*c+2.9*d+3*wave(i-3*j)
    const y=j/3+2.4*a-4.4*b+3.5*c-1.1*d+5*wave(2*i+3*j)
    const u=Math.floor(x),v=Math.floor(y),fx=x-u,fy=y-v
    const l=u&mask,r=(u+1)&mask,up=(v&mask)*n,down=((v+1)&mask)*n
    counts[up+l]+=(1-fx)*(1-fy)
    counts[up+r]+=fx*(1-fy)
    counts[down+l]+=(1-fx)*fy
    counts[down+r]+=fx*fy
  }
  const bytes=Uint8Array.from(counts,v=>255*smoothstep(v,7,43))
  const map=new T.DataTexture(bytes,n,n,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

export function causticLight(c,survey){
  if(survey||c.storm||c.blizzard||c.solar.day<.5)return 0
  return smoothstep(c.solar.elevation,.1,.76)*(1-smoothstep(c.cloud+.16*c.approach,.16,.78))
}

// The main canvas is RGB with antialiasing. Resolve it once immediately
// before water, at exactly the drawing buffer size required for MSAA.
// Keep colour and depth paired. No CPU readback or second scene render.
export function makeUnderwater(sun){
  const size=new T.Vector2()
  const uniforms={
    underColor:{value:null},underDepth:{value:null},lensScale:{value:new T.Vector2()},
    bedWarp:{value:false},useScene:{value:false},optics:{value:false},poolLight:{value:0},
    lightWeb:{value:causticMap()},sunDepth:{value:null},toSun:{value:sun.shadow.matrix}
  }
  let target,enabled=false,supported
  function release(){
    target?.dispose()
    target=null
    uniforms.underColor.value=uniforms.underDepth.value=null
    uniforms.useScene.value=false
  }
  function configure(preset){
    enabled=preset.waterDetail>0
    if(!enabled)release()
  }
  function update(climate,survey){
    uniforms.useScene.value=false
    uniforms.optics.value=!survey
    uniforms.bedWarp.value=!survey&&(!enabled||supported===false)
    uniforms.poolLight.value=causticLight(climate,survey)
  }
  function capture(renderer,scene,camera){
    uniforms.useScene.value=false
    uniforms.sunDepth.value=sun.shadow.map?.texture??null
    if(!sun.shadow.map)uniforms.poolLight.value=0
    if(!enabled||!uniforms.optics.value||supported===false||renderer.getRenderTarget())return
    const gl=renderer.getContext()
    renderer.getDrawingBufferSize(size)
    if(!size.x||!size.y)return
    if(!target){
      const depth=new T.DepthTexture(size.x,size.y,T.UnsignedInt248Type)
      depth.format=T.DepthStencilFormat
      target=new T.WebGLRenderTarget(size.x,size.y,{
        format:T.RGBFormat,stencilBuffer:true,depthTexture:depth
      })
      target.texture.name='Creek view before water'
      uniforms.underColor.value=target.texture
      uniforms.underDepth.value=depth
    }
    target.setSize(size.x,size.y)
    try{
      renderer.setRenderTarget(target)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
      gl.blitFramebuffer(0,0,size.x,size.y,0,0,size.x,size.y,
        gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
      // Some drivers expose an incompatible canvas depth format. Check
      // once, then use the low-cost creek bed distortion on those devices.
      if(supported===undefined)supported=gl.getError()===gl.NO_ERROR
    }finally{
      renderer.setRenderTarget(null)
    }
    if(!supported){release();return}
    const m=camera.projectionMatrix.elements
    uniforms.lensScale.value.set(m[0],m[5])
    uniforms.useScene.value=true
  }
  return {uniforms,configure,update,capture}
}

// Performance keeps the scene in the canvas. Displace only the bed's
// material coordinates, so dry banks and survey lines remain stationary.
export const bedRefraction=`
  float bedTransmission=1.;
  if(bedWarp && surfaceDepth>.012 && bedFlow.z<.41){
    vec2 current=clamp(bedFlow.xy,vec2(-1.),vec2(1.));
    vec2 q=vGround.xz;
    vec2 wobble=sin(q*13.+q.yx*6.-creekTime*(1.8+3.*current))+
      .52*sin(q.yx*23.+creekTime*(2.3-6.*current.yx));
    float wetPath=smoothstep(.012,.28,surfaceDepth)*(1.-smoothstep(.03,.41,bedFlow.z));
    bedTransmission-=.52*wetPath*min(surfaceDepth,1.);
    p+=wobble*wetPath*(.006+.012*length(current));
  }
`

export const underwaterFields=`
  #include <packing>
  uniform bool useScene,optics;
  uniform highp sampler2D underDepth;
  uniform sampler2D underColor,lightWeb,sunDepth;
  uniform vec2 lensScale;
  uniform mat4 toSun;
  uniform float poolLight;

  // Return the world location seen through this pixel before the water draw.
  vec3 beneath(vec2 coord){
    float z=texture2D(underDepth,coord).r;
    float forward=mirrorRange.x*mirrorRange.y/mix(mirrorRange.y,mirrorRange.x,z);
    vec3 ray=vec3((2.*coord-1.)/lensScale,-1.)*mat3(viewMatrix);
    return cameraPosition+ray*forward;
  }

  float sunlight(vec3 floorPoint,vec2 waveSlope){
    vec3 q=(toSun*vec4(floorPoint,1.)).xyz;
    if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 0.;
    float shadow=unpackRGBAToDepth(texture2D(sunDepth,q.xy));
    float lit=1.-smoothstep(.001,.006,q.z-shadow);
    vec2 p=floorPoint.xz+sun.xz*(vPos.y-floorPoint.y)*.5;
    vec2 drift=time*vec2(.031,-.018);
    vec2 tile=p*.42+waveSlope*.24;
    float bands=texture2D(lightWeb,tile+drift).r;
    if(waterDetail>.5){
      float second=texture2D(lightWeb,tile.yx*1.31-drift*.88).r;
      bands=.58*bands+.62*second;
      if(waterDetail>1.5)bands+=.27*texture2D(lightWeb,p*1.15+drift.yx).r;
    }
    return lit*bands;
  }
`

export const underwaterView=`
  // Alpha controls the balance between the reflected surface and the bed.
  // The actual submerged path can be much shorter than the full water
  // column when looking at a floating log or a half-buried stone.
  vec3 transmitted=vec3(0.);
  float path=f.x/max(.42,V.y);
  vec3 hit=vPos-V*path;
  bool throughWater=useScene && openWater>.001;
  if(throughWater){
    vec2 screen=gl_FragCoord.xy/vec2(textureSize(underDepth,0));
    vec3 straight=beneath(screen);
    float below=max(0.,vPos.y-straight.y);
    // Air to water. Reduce the displacement near an intersection and
    // cap the offset where a grazing ray would leave the captured view.
    vec3 ray=refract(-V,N,.7502);
    vec3 aim=vPos+ray*min(2.,below/max(.28,-ray.y));
    vec3 eye=mat3(viewMatrix)*(aim-cameraPosition);
    vec2 shift=.5+.5*lensScale*eye.xy/max(.01,-eye.z)-screen;
    shift*=min(.54,.022/max(.0001,length(shift)));
    shift*=openWater*(1.-contact)*smoothstep(.008,.11,below)*(1.-foam);
    #if WHITEWATER
      // Distort the submerged edge between shelf and pool even when
      // the camera would otherwise see a straight line through the jet.
      float scatter=max(broken,apron)*smoothstep(.005,.061,below)*(1.-contact);
      shift=mix(shift,(wave.rg-.5)*.034+(grain-.5)*.019*crossFlow,
        scatter*(1.-foam));
      shift*=shoreCover;
    #endif
    vec2 uv2=screen+shift;
    vec3 bent=beneath(uv2);
    // Reject samples that cross dry banks, foreground geometry, or
    // the edge of the frame. Only mix colours of permitted samples.
    vec2 margin=min(uv2,1.-uv2);
    #if WHITEWATER
      // An underwater ledge may separate two valid submerged samples
      // by metres. Let the falling sheet refract across that edge, while
      // still rejecting anything in the air or outside the view.
      float accept=smoothstep(.0,.012,min(margin.x,margin.y))*
        smoothstep(.005,.065,vPos.y-bent.y)*
        (1.-(1.-scatter)*smoothstep(.3,1.1,abs(bent.y-straight.y)));
    #else
    float accept=smoothstep(.0,.012,min(margin.x,margin.y))*
      smoothstep(.005,.065,vPos.y-bent.y)*
      (1.-smoothstep(.3,1.1,abs(bent.y-straight.y)));
    #endif
    hit=mix(straight,bent,accept);
    #if WHITEWATER
      // At a steep lip the camera ray can jump from the near wall to
      // the far pool in a single pixel. Use the local water column to
      // bound that change. Preserve occlusion around exposed objects.
      float column=min(2.,path);
      path=min(6.,length(hit-vPos));
      float edgeWeight=max(bankFade*rough,shelf)*openWater*(1.-contact);
      path=mix(path,clamp(path,.62*column,column+.025),edgeWeight);
    #else
      path=min(6.,length(hit-vPos));
    #endif
    transmitted=mix(texture2D(underColor,screen).rgb,texture2D(underColor,uv2).rgb,accept);
  }
  if(optics && openWater>.001){
    float attenuation=1.-exp(-path*(1.15+2.8*plume+.6*algae));
    float opacity=clamp(.19+.71*attenuation+fresnel+.41*foam+.21*plume,.0,.98);
    alpha=mix(alpha,opacity,openWater);
    // Preferential loss of warm light. The canvas copy is already display
    // encoded, so apply the extinction there without a second tone map.
    if(throughWater)transmitted*=exp(-openWater*min(path,5.)*vec3(.39,.085,.055));
    float light=poolLight*openWater*shade*(1.-smoothstep(.04,.55,plume))*
      (1.-foam)*smoothstep(.025,.16,path)*(1.-smoothstep(.42,1.85,path));
    #if WHITEWATER
      // Surface turbulence scatters the rays that form clear pool caustics.
      light*=1.-.85*roll;
    #endif
    if(light>.005){
      float caustic=light*sunlight(hit,n);
      if(throughWater)transmitted*=1.+vec3(.67,.69,.58)*caustic;
      // On the lightweight path compensate for surface opacity so the
      // light fades with the bed instead of brightening reflected trees.
      else tone+=caustic*vec3(.09,.115,.074)*(1.-alpha)*(.54+.7*wave.b);
    }
  }
  #if WHITEWATER
    // Opacity is resolved in two places depending on the graphics
    // preset. Do this after both so Performance keeps the same lanes.
    alpha*=1.-clearLane*(.32+.24*shallows);
    alpha+=(1.-alpha)*broken*(.27+.25*run);
  #endif
`

export const compositeUnderwater=`
  if(throughWater){
    // Colour has already passed through the display transform on both
    // sides. Let canvas blending handle only the thin shoreline coverage.
    gl_FragColor.rgb=mix(transmitted,gl_FragColor.rgb,alpha);
    gl_FragColor.a=smoothstep(.002,.037,f.x);
  }
`
