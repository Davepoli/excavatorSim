import * as T from 'three'
import {forestCover} from './forest.js'
import { N, S, channel } from './hydro.js'

const V=T.Vector3, SIZE=(N-1)*S,edge=SIZE/2
const sunPosition=new V(-19,32,18)
export function buildWorld(scene,renderer,sim){
  scene.background=new T.Color(0xc8e1eb)
  scene.fog=new T.FogExp2(0xc0d1db,0.015)
  const sun=new T.DirectionalLight(0xffedce,3.5)
  sun.position.copy(sunPosition)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-25,top:25,near:.5,far:90})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=.023
  sun.shadow.bias=-.0002
  sun.shadow.radius=2
  scene.add(sun,sun.target,new T.HemisphereLight(0xd8eeff,0xd3be9c,1.47))
  const sky=new T.Mesh(new T.SphereGeometry(220,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sunPosition.clone().normalize()}},
    vertexShader:`varying vec3 dir; void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 dir; uniform vec3 sun;
    float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(123.4,247.7)))*4375.312);}
    float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
    void main(){vec3 v=normalize(dir);float h=max(0.,v.y);
      vec3 color=mix(vec3(.91,1.14,1.34),vec3(.11,.38,.77),pow(h,.53));
      vec2 uv=2.2*v.xz/(h+.09);float n=noise(uv)*.56+noise(uv*2.7)*.29+noise(uv*6.)*.11+noise(uv*14.)*.04;
      color=mix(color,vec3(1.7,1.65,1.58),smoothstep(.51,.74,n)*smoothstep(0.,.26,h));
      color+=vec3(1.,.75,.44)*(.4*pow(max(0.,dot(v,sun)),8.)+4.*pow(max(0.,dot(v,sun)),600.));
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }))
  scene.add(sky)
  // Distant ridges close the valley beyond the simulated terrain.
  const skirt=new T.PlaneGeometry(230,230,164,164).rotateX(-Math.PI/2)
  const pos=skirt.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),r=Math.max(Math.abs(x),Math.abs(z))
    const y=sim.ground(x,z)
    pos.setY(i,r<edge?-9:y-1+(r-edge)*(.39+.105*Math.sin(x*.063)+.08*Math.sin(z*.091)+.013*Math.sin(x*.64+z*.37)))
  }
  skirt.computeVertexNormals()
  const surrounding=new T.MeshLambertMaterial({color:0x50684b})
  // Give the wooded hills beyond the grid a canopy texture in survey view.
  surrounding.onBeforeCompile=shader=>{
    shader.uniforms.canopy=uniform.sod
    shader.fragmentShader='uniform sampler2D canopy;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 tile=vMapUv;
      vec3 crowns=texture2D(canopy,tile*36.).rgb;
      float shade=texture2D(canopy,tile*9.).r;
      diffuseColor.rgb*=vec3(.11)+crowns*vec3(3.1,3.8,4.6)*(1.+2.*shade);
    `)
  }
  scene.add(new T.Mesh(skirt,surrounding))
  const loader=new T.TextureLoader()
  function tex(name,col=false){
    const src='assets/'+name+'.jpg'
    const t=loader.load(window.embedded?.[src]||src)
    if(col)t.colorSpace=T.SRGBColorSpace
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
    return t
  }
  const tracks=document.createElement('canvas')
  tracks.width=tracks.height=2048
  const pen=tracks.getContext('2d')
  pen.fillStyle='#000';pen.fillRect(0,0,2048,2048)
  const tire=new T.CanvasTexture(tracks)
  const trackHistory=[]
  function imprint(x,z,yaw){
    trackHistory.push([Math.round(x*100)/100,Math.round(z*100)/100,Math.round(yaw*100)/100])
    if(trackHistory.length>5000)trackHistory.splice(0,500)
    pen.save();pen.translate(1024+x*2048/SIZE,1024+z*2048/SIZE);pen.rotate(-yaw)
    pen.scale(90/SIZE,90/SIZE)
    for(const side of [-26,26]){
      pen.fillStyle='#575757';pen.fillRect(-3,side-9,6,18)
      pen.fillStyle='#fafafa';pen.fillRect(-1,side-7,1.8,14)
    }
    pen.restore();tire.needsUpdate=true
  }
  for(let i=0;i<55;i++){
    const t=i*.217
    imprint(-5-t,t*t*.014,-Math.atan(-.028*t))
  }
  const land=new T.PlaneGeometry(SIZE,SIZE,N-1,N-1).rotateX(-Math.PI/2)
  const river=land.clone()
  const soil=new T.BufferAttribute(new Float32Array(N*N*4),4)
  const margin=new T.BufferAttribute(new Float32Array(N*N*3),3)
  land.setAttribute('margin',margin)
  const fluid=new T.BufferAttribute(new Float32Array(N*N*4),4)
  const sediment=new T.BufferAttribute(new Float32Array(N*N),1)
  river.setAttribute('silt',sediment)
  land.setAttribute('soil',soil);river.setAttribute('fluid',fluid)
  const gp=land.attributes.position,wp=river.attributes.position
  for(let i=0;i<N*N;i++){
    const x=gp.getX(i),z=gp.getZ(i)
    let d=Math.abs(x-channel(z))
    const bare=1-T.MathUtils.smoothstep(Math.hypot((x+7)*.64,z*.76),1.85,4.35)
    soil.setZ(i,d);soil.setW(i,bare)
    margin.setZ(i,sim.logged?forestCover(x,z):1)
  }
  const uniform={contours:{value:0},stamp:{value:tire},base:{value:new V()},heading:{value:0}}
  for(const [k,n] of Object.entries({sod:'grass_path_2',clay:'brown_mud_02',rock:'forest_ground_04',wild:'rocky_terrain_02'})){
    uniform[k]={value:tex(n+'_diff',true)}
    uniform[k+'N']={value:tex(n+'_nor_gl')}
  }
  surrounding.map=uniform.sod.value
  const landMat=new T.MeshStandardMaterial({roughness:.89,normalMap:uniform.sodN.value})
  landMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniform)
    shader.vertexShader='attribute vec3 margin; varying vec3 vMargin; attribute vec4 soil; varying vec4 vSoil; varying vec3 vGround;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vMargin=margin;vSoil=soil;vGround=position;')
    shader.fragmentShader=`varying vec3 vMargin; varying vec4 vSoil; varying vec3 vGround;
    uniform sampler2D stamp,sod,clay,rock,wild,clayN,rockN,wildN;
    uniform vec3 base; uniform float heading,contours;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
    vec2 p=vGround.xz*vec2(1,-1);
    float stripe=texture2D(stamp,p/${SIZE.toFixed(1)}+.5).r;
    float var1=texture2D(sod,p*.053).r, var2=texture2D(rock,p*.27).g;
    float wet=clamp(vSoil.x+stripe*.33+smoothstep(.03,.25,vSoil.y)*.29,0.,1.);
    float cut=smoothstep(.02,.17,vSoil.y);
    float dirt=max(max(cut,vSoil.w),min(1.,stripe*2.));
    float pasture=smoothstep(2.5,4.7,vSoil.z+3.*var1+var2*1.6-.42);
    float stone=smoothstep(6.,12.,vSoil.z+var1*10.);
    vec2 guv=p*.275,ruv=p*.42,cuv=p*.49;
    vec3 grass=mix(texture2D(sod,guv).rgb*vec3(.78,1.13,.53),texture2D(wild,p*.13).rgb,stone);
    vec3 gravel=texture2D(rock,ruv).rgb*vec3(1.05,1.,.91);
    vec3 mud=texture2D(clay,cuv).rgb*vec3(1.04,.92,.79);
    float brown=clamp(dirt*(.88+var2)+wet*.24,0.,1.);
    vec3 c=mix(mix(gravel,grass,pasture),mud,brown);
    // Weathered skid trails and fine, dry silt give way to damp clay
    // and finally sod on persistent margins. Fresh cuts expose the subsoil.
    float clearing=1.-vMargin.z;
    float soilCover=smoothstep(.04,.77,vMargin.x+min(vMargin.x,.14)*(var1*3.-.34));
    float dust=clearing*(1.-soilCover)*(1.-wet*.86)*(1.-cut*.91);
    vec3 scree=texture2D(wild,p*.22).rgb;
    float patches=smoothstep(.065,.245,var1+var2*.44);
    vec3 fine=mix(mud*vec3(2.42,2.1,1.66),gravel*vec3(1.34,1.08,.94),.27+.36*patches);
    vec3 bare=mix(fine,scree*vec3(1.08,.76,.53),.14+.27*patches);
    c=mix(c,bare,dust);
    wet=max(wet,.68*vMargin.y);
    c=mix(c,texture2D(sod,guv).rgb*vec3(.78,1.42,.58),.91*soilCover);
    brown=mix(brown,.62,dust)*(1.-soilCover);
    pasture=mix(pasture,1.,soilCover);
    vec2 rel=vGround.xz-base.xz;
    rel=mat2(cos(heading),sin(heading),-sin(heading),cos(heading))*rel;
    float ao=smoothstep(.60,1.55,length(rel*vec2(.42,.64)));
    c*=mix(.32,1.,ao)*(1.-stripe*.48)*(1.-wet*.48)*(.91+var1*1.15);
    if(contours>.5){
      // Quarter-metre intervals in true world elevation. Fade the steeper
      // valley walls where the contours would be less than a few pixels apart.
      float h=vGround.y*4.;
      float px=max(fwidth(h),.003);
      float line=1.-smoothstep(.15,1.08,abs(fract(h+.5)-.5)/px);
      float fade=1.-smoothstep(.21,.5,px);
      float major=1.-step(.25,mod(floor(h+.5),4.));
      c=mix(c,vec3(.94,.74,.40),line*fade*(.40+.25*major));
    }
    diffuseColor.rgb=c;`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.96,.27,wet);')
      .replace('#include <normal_fragment_maps>',`
      vec3 gN=mix(texture2D(normalMap,guv).rgb,texture2D(wildN,p*.13).rgb,stone);
      vec3 mapped=mix(mix(texture2D(rockN,ruv).rgb,gN,pasture),texture2D(clayN,cuv).rgb,brown)*2.-1.;
      float track=texture2D(stamp,(p+vec2(.045,0.))/${SIZE.toFixed(1)}+.5).r;
      float tread=texture2D(stamp,(p+vec2(0.,.045))/${SIZE.toFixed(1)}+.5).r;
      mapped.xy=mapped.xy*.87+vec2(stripe-track,stripe-tread)*.46;normal=normalize(tbn*mapped);`)
  }
  const ground=new T.Mesh(land,landMat);ground.receiveShadow=true;scene.add(ground)
  const rt=new T.WebGLRenderTarget(640,384,{type:T.HalfFloatType})
  const mirror=new T.PerspectiveCamera()
  const matrix=new T.Matrix4(),clock={value:0}
  const splash={value:new T.Vector3(0,0,-10)}
  function disturb(x,z){
    if(clock.value-splash.value.z>.55)splash.value.set(x,z,clock.value)
  }
  const waterMat=new T.ShaderMaterial({
    uniforms:{splash,time:clock,normalTex:uniform.rockN,env:{value:rt.texture},reflection:{value:matrix},sun:{value:sunPosition.clone().normalize()}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec4 fluid;attribute float silt;varying float turbidity;
      varying vec4 f;varying vec3 vPos; varying vec4 projected;
      uniform mat4 reflection;uniform float time;
      void main(){
        turbidity=silt;f=fluid;vPos=position;
        vPos.y+=.009*sin(position.x*6.+position.z*3.-time*2.)*smoothstep(.02,.32,f.x);
        projected=reflection*vec4(vPos,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`,
    fragmentShader:`
    varying vec4 f; varying vec3 vPos; varying vec4 projected;
    varying float turbidity;uniform sampler2D normalTex,env;uniform vec3 sun,splash;uniform float time;
    void main(){
      if(f.x<.003)discard;
      vec3 V=normalize(cameraPosition-vPos);
      float speed=clamp(length(f.yz),0.,1.4);
      vec2 flow=f.yz;
      vec2 uv=vPos.xz;
      float phase=fract(time*.35),other=fract(time*.35+.5);
      vec2 a=texture2D(normalTex,uv*.137-flow*phase*.16).xy;
      vec2 b=texture2D(normalTex,uv*.137-flow*other*.16).xy;
      vec2 n=(mix(b,a,1.-abs(2.*phase-1.))-.5)*.49;
      n+=(texture2D(normalTex,uv.yx*vec2(.23,.095)-time*.018).rg-.5)*.21;
      n+=.018*vec2(sin(uv.x*9.+uv.y*5.-time*2.),sin(uv.y*13.+uv.x*4.-time*3.4));
      // Current-driven distortion recedes as an impoundment broadens.
      n*=.28+.85*smoothstep(.04,1.15,speed);
      vec2 offset=uv-splash.xy;
      float age=time-splash.z;
      float radial=length(offset)-age*1.72;
      float wake=exp(-abs(radial)*3.-age*1.57);
      n+=.48*cos(radial*19.)*wake*offset/(.03+length(offset));
      vec3 N=normalize(vec3(n.x,1.,n.y));
      float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
      vec2 ref=projected.xy/projected.w*.5+.5;
      vec3 sky=texture2D(env,clamp(ref+n*.23,.001,.999)).rgb;
      float s=pow(max(0.,dot(normalize(sun+V),N)),380.);
      float deep=1.-exp(-f.x*3.1);
      vec3 tone=mix(vec3(.16,.315,.235),vec3(.012,.114,.135),deep);
      tone=mix(tone,sky,clamp(.29+.94*fresnel,.15,.94));
      float crest=smoothstep(.069,.15,length(n))*smoothstep(.34,1.25,speed);
      float foam=smoothstep(.25,.68,f.w)*smoothstep(.05,.13,length(n));
      tone=mix(tone,vec3(.28,.155,.069),min(1.,2.*wake+sqrt(max(turbidity,0.))*.93));
      tone+=s*vec3(4.,3.7,2.9)+vec3(.7,.86,.92)*(.32*crest+foam);
      gl_FragColor=vec4(tone,smoothstep(.002,.06,f.x)*clamp(.24+.54*deep+fresnel+.25*crest+.4*foam,.0,.98));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  })
  const stream=new T.Mesh(river,waterMat);stream.renderOrder=2;scene.add(stream)
  function sync(dirty=true){
    const {bed,water,flowX,flowZ,wet,original}=sim
    for(let i=0;i<bed.length;i++){
      const d=water[i];sediment.array[i]=sim.turbidity[i]
      if(dirty)gp.setY(i,bed[i])
      soil.setXY(i,wet[i],Math.abs(bed[i]-original[i]))
      if(sim.logged)margin.setXY(i,sim.recovery[i],sim.bankDamp[i])
      let y=bed[i]+d,depth=d
      if(d<.003){
        let s=0,num=0
        for(let j=0;j<4;j++){
          const k=i+(j===0?-1:j===1?1:j===2?-N:N)
          if(water[k]>.003){s+=water[k]+bed[k];num++}
        }
        y=num?s/num:bed[i]-.07;depth=Math.min(y-bed[i],0)
      }
      wp.setY(i,y+.009)
      const u=flowX[i]/Math.max(.1,d),v=flowZ[i]/Math.max(.1,d)
      fluid.setXYZW(i,depth,u,v,Math.abs((flowX[i]-flowX[i-1]||0)+(flowZ[i]-flowZ[i-N]||0))/Math.max(.1,d))
    }
    if(dirty){gp.needsUpdate=true;land.computeVertexNormals()}
    if(sim.logged)margin.needsUpdate=true
    sediment.needsUpdate=wp.needsUpdate=fluid.needsUpdate=soil.needsUpdate=true
  }
  sync()
  function reflect(camera,t,root,yaw,refresh,focus){
    clock.value=t;uniform.base.value.copy(root.position);uniform.heading.value=yaw
    sky.position.copy(camera.position)
    sun.target.position.copy(root.position);sun.position.copy(root.position).add(sunPosition)
    if(!refresh)return
    const z=sim.terraced?(focus.z< -11?-23:focus.z<7?-5:13):-4
    const h=sim.ground(channel(z),z)+sim.depth(channel(z),z)
    mirror.copy(camera);mirror.position.y=2*h-camera.position.y
    const dir=camera.getWorldDirection(new V());dir.y*=-1
    mirror.up.set(0,-1,0);mirror.lookAt(dir.add(mirror.position));mirror.updateMatrixWorld()
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    stream.visible=ground.visible=skirt.visible=false
    renderer.shadowMap.autoUpdate=false
    renderer.setRenderTarget(rt);renderer.render(scene,mirror);renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate=true
    stream.visible=ground.visible=skirt.visible=true
  }
  return {ground,stream,sync,reflect,imprint,sun,disturb,contours:uniform.contours,trackState:()=>trackHistory,restoreTracks:list=>{
    trackHistory.length=0;list.forEach(item=>imprint(...item))
  }}
}
