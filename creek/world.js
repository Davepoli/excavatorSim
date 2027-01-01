import {valleyLight,shadeClouds} from './valleyLight.js'
import {makeSunbeams} from './sunbeams.js'
import {dryCracks} from './drySurface.js'
import {iceSurface,makeFloatingIce} from './winterSurface.js'
import {setRenderDetail} from './graphics.js'
import {makeWaterlineClip,reflectionLevel,surfaceLayer} from './waterline.js'
import {makeUnderwater,bedRefraction,underwaterFields,underwaterView,compositeUnderwater} from './underwater.js'
import {makeWaterView,makeViewSchedule,sceneInMotion} from './viewPasses.js'
import {makeWaterMotion} from './waterMotion.js'
import {rippleMap,whitewaterPixels,bankExtension,surfaceWaves,reflectedWater} from './waterSurface.js'
import {atmosphere} from './atmosphere.js'
import * as T from 'three'
import {forestCover} from './forest.js'
import { N, S, channel } from './hydro.js'

const V=T.Vector3, SIZE=(N-1)*S,edge=SIZE/2

// Wrap a fixed volume around the viewer. Drops keep their world positions
// while the camera turns, and disappear before reaching the cab interior.
function makeShower(time,rain,drift,slant) {
  const count=2800,points=new Float32Array(count*6)
  let seed=6841
  for(let i=0;i<points.length;i+=6)for(let k=0;k<3;k++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    points[i+k]=points[i+k+3]=seed/4294967296
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(points,3))
  const material=new T.ShaderMaterial({
    uniforms:{time,rain,drift,slant},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,rain;
      uniform vec2 drift,slant;
      varying float opacity;
      void main(){
        float head=mod(float(gl_VertexID),2.);
        float mass=fract(position.x*39.+position.z*57.);
        float chance=fract(position.y*421.);
        vec3 span=vec3(40.,31.,40.);
        vec3 fall=vec3(slant.x,-1.,slant.y);
        vec3 travel=vec3(drift.x,-time,drift.y)*(6.3+mass*2.7);
        vec3 local=mod(position*span+travel-cameraPosition,span)-.5*span;
        local+=head*fall*(.11+.18*mass+.08*rain);
        float reach=length(local);
        float weight=smoothstep(.0,.19,rain-.79*chance);
        float fade=smoothstep(1.7,3.8,reach)*(1.-smoothstep(8.,17.,reach));
        opacity=(.04+.19*head)*(.55+.55*mass)*weight*fade;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+local,1.);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.76,.87,.96,opacity);
        #include <colorspace_fragment>
      }`
  })
  const streaks=new T.LineSegments(geometry,material)
  streaks.name='Passing shower'
  streaks.frustumCulled=streaks.visible=false
  streaks.renderOrder=5
  return streaks
}

export function buildWorld(scene,renderer,sim){
  scene.background=new T.Color(0xc8e1eb)
  scene.fog=new T.FogExp2(0xc0d1db,0.015)
  const clock={value:0},rain={value:0},overcast={value:0}
  const drift={value:new T.Vector2()},slant={value:new T.Vector2()}
  const front={value:new V()}
  const streaks=makeShower(clock,rain,drift,slant)
  const season={value:new T.Vector4()}
  const ambient=new T.HemisphereLight(0xd8eeff,0xd3be9c,1.47)
  scene.add(streaks)
  const sun=new T.DirectionalLight(0xffedce,3.5)
  const light=valleyLight(scene,sim,sun,ambient)
  const underwater=makeUnderwater(sun)
  const beams=makeSunbeams(sun,sim.climate,light)
  let showHeat=true
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-25,top:25,near:.5,far:90})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=.023
  sun.shadow.bias=-.0002
  sun.shadow.radius=2
  scene.add(sun,sun.target,ambient)
  const sky=new T.Mesh(new T.SphereGeometry(220,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{overcast,front,...light.uniforms},
    vertexShader:`varying vec3 dir; void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 dir;
    uniform vec3 sun,zenith,horizon,directTint,front;
    uniform float overcast;
    uniform sampler2D cloudNoise;
    uniform vec2 cloudDrift;
    void main(){
      vec3 v=normalize(dir);
      float h=max(0.,v.y);
      vec3 color=mix(horizon,zenith,pow(h,.53));
      vec2 uv=(cameraPosition.xz+16.*v.xz/(h+.18))/128.+cloudDrift;
      float n=.76*texture2D(cloudNoise,uv).r+.24*texture2D(cloudNoise,uv*3.1).r;
      float fill=smoothstep(.48-.31*overcast,.78-.21*overcast,n)*smoothstep(.0,.21,h);
      vec3 cloud=mix(horizon*1.35,zenith*.78+horizon*.21,overcast)*(.75+.48*n);
      // A low, ragged bank advances from upwind before the first drops.
      float bank=front.z*smoothstep(-.3,.7,dot(v.xz,front.xy))
        *(1.-smoothstep(.06,.29,h-.18*(n-.5)));
      fill=max(fill,bank);
      cloud*=1.-.53*bank;
      float alignment=clamp(dot(v,sun),0.,1.);
      float disc=smoothstep(.99977,.99995,alignment);
      color+=directTint*(.12*pow(alignment,8.)+.7*pow(alignment,500.)+3.*disc);
      color=mix(color,cloud,fill);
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
    shader.uniforms.season=season
    shader.fragmentShader='uniform vec4 season; uniform sampler2D canopy;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 tile=vMapUv;
      vec3 crowns=texture2D(canopy,tile*36.).rgb;
      float shade=texture2D(canopy,tile*9.).r;
      float rim=max(abs(tile.x-.5),abs(tile.y-.5))*230.;
      diffuseColor.rgb*=mix(vec3(.39,.37,.31),vec3(.78),smoothstep(52.,65.,rim));
      diffuseColor.rgb*=vec3(.11)+crowns*vec3(3.1,3.8,4.6)*(1.+2.*shade);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.39,.45)*(.55+shade+crowns.g),season.w*.9);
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
  function imprint(x,z,yaw,scale=1){
    trackHistory.push([Math.round(x*100)/100,Math.round(z*100)/100,Math.round(yaw*100)/100,scale])
    if(trackHistory.length>5000)trackHistory.splice(0,500)
    pen.save();pen.translate(1024+x*2048/SIZE,1024+z*2048/SIZE);pen.rotate(-yaw)
    pen.scale(scale*90/SIZE,scale*90/SIZE)
    const spacing=scale<1?32.4:26
    for(const side of [-spacing,spacing]){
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
  const air=atmosphere(scene,sim,clock,light,river)
  const soil=new T.BufferAttribute(new Float32Array(N*N*4),4)
  // Regrowth, bank dampness, original cover and deposited thickness (m).
  const margin=new T.BufferAttribute(new Float32Array(N*N*4),4)
  land.setAttribute('margin',margin)
  const canopy=new T.BufferAttribute(new Float32Array(N*N),1)
  land.setAttribute('shelter',canopy)
  // Linear tint and signed clay survey value. Negative values mark a
  // placed lining, positive values the proximity of a native seam.
  const layer=new T.BufferAttribute(sim.geology?.tint??new Float32Array(N*N*4),4)
  land.setAttribute('layer',layer)
  const fluid=new T.BufferAttribute(new Float32Array(N*N*4),4)
  const silt=new T.BufferAttribute(new Float32Array(N*N*3),3)
  const sheet=new T.BufferAttribute(new Float32Array(N*N*2),2)
  const snow=new T.BufferAttribute(new Float32Array(N*N*2),2)
  land.setAttribute('snow',snow)
  river.setAttribute('sheetInfo',sheet)
  land.setAttribute('silt',silt)
  river.setAttribute('silt',silt)
  const bloom=new T.BufferAttribute(new Float32Array(N*N),1)
  river.setAttribute('bloom',bloom)
  land.setAttribute('soil',soil)
  // Matching triangles share the renderer's signed shoreline depth buffer.
  land.setAttribute('fluid',fluid);river.setAttribute('fluid',fluid)
  const gp=land.attributes.position,wp=river.attributes.position
  for(let i=0;i<N*N;i++){
    const x=gp.getX(i),z=gp.getZ(i)
    let d=Math.abs(x-channel(z))
    const bare=1-T.MathUtils.smoothstep(Math.hypot((x+7)*.64,z*.76),1.85,4.35)
    soil.setZ(i,d);soil.setW(i,bare)
    margin.setZ(i,sim.logged?forestCover(x,z,sim):1)
  }
  const uniform={...light.uniforms,cracks:{value:dryCracks()},season,clayMap:{value:0},contours:{value:0},stamp:{value:tire},base:{value:new V()},heading:{value:0},machineScale:{value:1}}
  uniform.bedWarp=underwater.uniforms.bedWarp
  uniform.seeps={value:[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)]}
  uniform.creekTime=clock
  uniform.rainSheen={value:0}
  uniform.heatHaze={value:0}
  for(const [k,n] of Object.entries({sod:'grass_path_2',clay:'brown_mud_02',rock:'forest_ground_04',wild:'rocky_terrain_02'})){
    uniform[k]={value:tex(n+'_diff',true)}
    uniform[k+'N']={value:tex(n+'_nor_gl')}
  }
  surrounding.map=uniform.sod.value
  const landMat=new T.MeshStandardMaterial({roughness:.89,normalMap:uniform.sodN.value})
  landMat.defines.WHITEWATER=1
  landMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniform)
    shadeClouds(shader,light)
    const groundFields=`
      varying float surfaceDepth,canopyShade;
      varying vec2 snowField;
      varying vec4 vLayer,vMargin,vSoil;
      varying vec3 vGround,bedFlow;
    `
    shader.vertexShader=groundFields+`
      attribute float shelter;
      attribute vec3 silt;
      attribute vec2 snow;
      attribute vec4 fluid,layer,margin,soil;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      surfaceDepth=fluid.x;bedFlow=vec3(fluid.yz,silt.z);
      canopyShade=shelter;
      snowField=snow;
      transformed.y+=snow.x*.062;
      vLayer=layer;vMargin=margin;vSoil=soil;vGround=position;
    `)
    shader.fragmentShader=groundFields+`
    uniform bool bedWarp;
    uniform sampler2D stamp,sod,clay,rock,wild,clayN,rockN,wildN,contactMap,cracks;
    uniform vec3 tooth;
    uniform float trackGap;
    uniform vec4 season; uniform vec3 base; uniform float heading,contours,clayMap,machineScale,creekTime,rainSheen,heatHaze;
    uniform vec4 seeps[2];
    `+shader.fragmentShader.replace('#include <map_fragment>',`
    vec2 p=vGround.xz*vec2(1,-1);
    float stripe=texture2D(stamp,p/${SIZE.toFixed(1)}+.5).r;
    ${bedRefraction}
    // Heat ripples across sunlit, distant bare soil. Keep the near cutting
    // edge, contact shadows, track stamps and survey overlays stable.
    if(heatHaze>.01){
      float d=distance(cameraPosition,vGround);
      float amount=heatHaze*(1.-canopyShade)*(1.-smoothstep(.09,.4,vSoil.x))
        *smoothstep(10.,32.,d)*(1.-smoothstep(.05,.4,snowField.x));
      vec2 ripple=sin(p.yx*vec2(4.5,9.)+creekTime*vec2(3.2,2.1)+vGround.y*8.);
      p+=amount*.033*ripple;
    }
    float var1=texture2D(sod,p*.053).r, var2=texture2D(rock,p*.27).g;
    float wet=clamp(vSoil.x+stripe*.33+smoothstep(.03,.25,vSoil.y)*.29,0.,1.);
    float film=max(rainSheen*(.56+.44*var2)*(1.-.52*canopyShade),snowField.y*.55);
    wet=max(wet,.68*film);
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
    // Fine exposed soil dries first. Break up the crust under tracks,
    // lose it in wet depressions, under living cover and beneath snow.
    float crust=clearing*(1.-soilCover)*(1.-smoothstep(.09,.49,wet))*
      (1.-max(cut,step(.02,stripe)))*(1.-season.y);
    float sparse=smoothstep(.118,.26,var1+var2*.36+.074*season.z);
    float fissure=texture2D(cracks,p*.204+.023*var1).r;
    float fracture=crust*sparse*fissure;
    c=mix(c,bare,dust);
    c=mix(c,c*vec3(1.17,1.093,1.02)+vec3(.035,.025,.017),crust);
    c*=1.-fracture*(.5+.25*season.z);
    float seep=clearing*smoothstep(.43,.88,wet)*(1.-soilCover);
    c=mix(c,mud*vec3(.62,.67,.68),seep*.68);
    wet=max(wet,.68*vMargin.y);
    c=mix(c,texture2D(sod,guv).rgb*vec3(.78,1.42,.58),.91*soilCover);
    brown=mix(brown,.62,dust)*(1.-soilCover);
    pasture=mix(pasture,1.,soilCover);
    // Thin washes collect among stones. Deeper drifts bury the rough
    // texture, drying from damp ochre to pale sand as the water recedes.
    float thickness=vMargin.w*clamp(.70+.71*var1+.89*var2,.72,1.34);
    float mantle=.22*smoothstep(.0006,.0045,thickness)+.70*smoothstep(.003,.023,thickness);
    vec3 alluvium=mix(vec3(.310,.228,.144),vec3(.225,.151,.091),wet);
    alluvium*=.72+min(.68,mud.r*2.7+gravel.g*.76);
    float exposed=max(cut,.62*step(.001,vLayer.r)*(1.-pasture));
    vec3 minerals=vLayer.rgb*(.54+min(1.05,mud.r*2.7+gravel.g*1.35));
    c=mix(c,minerals,.86*exposed*smoothstep(.0,.06,vLayer.r));
    c=mix(c,alluvium,mantle);
    vec2 rel=(vGround.xz-base.xz)/machineScale;
    rel=mat2(cos(heading),sin(heading),-sin(heading),cos(heading))*rel;
    float belly=1.-smoothstep(.42,1.3,length(rel*vec2(.45,.63)));
    vec2 shoe=abs(vec2(rel.x,abs(rel.y)-trackGap))-vec2(1.76,.18);
    float treadShade=1.-smoothstep(.0,.48,length(max(shoe,vec2(.0))));
    float bucketShade=tooth.y*(1.-smoothstep(.05,.94,length(vGround.xz-tooth.xz)/machineScale));
    float objects=texture2D(contactMap,vGround.xz/${SIZE.toFixed(1)}+.5).r;
    float contact=max(max(.74*belly,.89*treadShade),max(objects,.8*bucketShade));
    c*=(1.-stripe*.48)*(1.-wet*.48)*(.91+var1*1.15);
    // Weathered grasses turn ochre before the first snows. Wind scours
    // exposed hummocks and treads reveal dark earth under the powder.
    c*=mix(vec3(1.),vec3(1.17,.83,.57),season.x*pasture*(1.-cut));
    c=mix(c,vec3(dot(c,vec3(.30,.57,.13))),season.y*.51);
    c*=vec3(1.+season.z*.18,1.,1.-season.z*.14);
    float flakes=texture2D(sod,guv*2.2).r;
    float drift=snowField.x*(.78+.86*var2+.49*var1);
    float cover=smoothstep(.012,.71,drift)*(1.-snowField.y*.91*stripe);
    vec3 powderColor=mix(vec3(.48,.63,.79),vec3(.91,.97,1.),clamp(.32+var1*.83+flakes*.52,0.,1.));
    c=mix(c,powderColor,cover);
    c.r*=bedTransmission;
    // Show seepage only on exposed soil. The stream discards depths below
    // 3 mm, so finish the fade before even transparent shallows cover a bead.
    vec4 lens=seeps[vGround.z<0.?0:1];
    if(lens.w>0. && surfaceDepth<.003 && distance(vGround.xz,lens.xy)<1.12 && vGround.y<lens.z+.055){
      // Warp the spacing and leave gaps. Stable world-space seeds keep each
      // bead anchored as the camera moves, with independent timing and size.
      vec2 uv=vGround.xz*5.2;
      uv+=.39*sin(uv.yx*vec2(.88,1.03)+vec2(.7,1.9));
      vec2 cell=floor(uv);
      vec4 seed=fract(cell.xyxy*vec4(.1031,.1030,.0973,.1099));
      seed+=dot(seed,seed.wzxy+33.33);
      seed=fract((seed.xxyz+seed.yzzw)*seed.zywx);
      vec2 bead=fract(uv)-(.135+.73*seed.xy);
      float life=fract(creekTime*(.32+.41*seed.z)+seed.w);
      float size=(.025+.087*life)*(.8+.39*seed.w);
      float shine=(1.-smoothstep(size*.22,size,length(bead)))*smoothstep(.0,.27,life)*(1.-smoothstep(.69,.96,life));
      float edge=1.-smoothstep(.65,1.12,distance(vGround.xz,lens.xy));
      float exposed=(1.-smoothstep(0.,.003,surfaceDepth))*smoothstep(.28,.46,fract(seed.z*17.));
      c+=edge*shine*lens.w*exposed*vec3(.48,.73,.77);
    }
    if(clayMap>.5){
      float layerDepth=clamp(vLayer.w,0.,1.);
      float seal=clamp(-vLayer.w,0.,1.);
      vec3 shade=vec3(.025,.037,.04)+.42*dot(c,vec3(.30,.57,.13));
      c=mix(shade,vec3(1.,.28,.046),layerDepth);
      c=mix(c,vec3(.012,1.,.87),sqrt(seal));
    }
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
    diffuseColor.rgb=c;`).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse*=(1.-.86*contact)*(1.-.36*canopyShade);
      reflectedLight.indirectDiffuse+=vec3(.016,.039,.025)*canopyShade*diffuseColor.rgb;
      reflectedLight.directDiffuse*=1.-.42*contact;
      reflectedLight.directSpecular*=1.-.72*contact;`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      #if WHITEWATER
        // Broader highlights on saturated soil and the submerged bed.
        // Leave dry soil, track shading and snow unchanged.
        roughnessFactor=mix(.96,.44,max(wet,film)*(1.-cover));
      #else
        roughnessFactor=mix(.96,.27,max(wet,film)*(1.-cover));
      #endif
      `)
      .replace('#include <normal_fragment_maps>',`
      vec3 gN=mix(texture2D(normalMap,guv).rgb,texture2D(wildN,p*.13).rgb,stone);
      vec3 mapped=mix(mix(texture2D(rockN,ruv).rgb,gN,pasture),texture2D(clayN,cuv).rgb,brown)*2.-1.;
      float track=texture2D(stamp,(p+vec2(.045,0.))/${SIZE.toFixed(1)}+.5).r;
      float tread=texture2D(stamp,(p+vec2(0.,.045))/${SIZE.toFixed(1)}+.5).r;
      mapped.xy=mapped.xy*(.87-.51*mantle)*(1.-.84*cover)+vec2(stripe-track,stripe-tread)*.46*(1.-cover*.95);normal=normalize(tbn*mapped);`)
  }
  const ground=new T.Mesh(land,landMat);ground.receiveShadow=true;scene.add(ground)
  const rt=new T.WebGLRenderTarget(640,384,{type:T.HalfFloatType})
  // Sample the mirror's own depth attachment. It resizes with the preset
  // and stays paired with the cached colour and projection between updates.
  rt.depthTexture=new T.DepthTexture(rt.width,rt.height)
  const mirrorRange={value:new T.Vector2()}
  const waterline=makeWaterlineClip(renderer,rt,river,land)
  const mirror=new T.PerspectiveCamera()
  const matrix=new T.Matrix4()
  const splash={value:new T.Vector3(0,0,-10)}
  function disturb(x,z){
    if(clock.value-splash.value.z>.55)splash.value.set(x,z,clock.value)
  }
  const syncIce=makeFloatingIce(scene,sim)
  const motion=makeWaterMotion(scene,river,sim,clock,light)
  const waterDetail={value:0}
  const ripples=rippleMap()
  const originalPixels=ripples.image.data,previewPixels=whitewaterPixels(ripples.image)
  ripples.image.data=previewPixels
  const waterMat=new T.ShaderMaterial({
    defines:{WHITEWATER:1},
    uniforms:{...underwater.uniforms,waterOffset:waterline.waterOffset,mirrorRange,mirrorDepth:{value:rt.depthTexture},
      waterDetail,rippleTex:{value:ripples},wind:{value:light.wind},
      powder:{get value(){return sim.climate.snowCover}},clayMap:uniform.clayMap,rain,splash,time:clock,seeps:uniform.seeps,normalTex:uniform.rockN,siltTex:uniform.clay,env:{value:rt.texture},reflection:{value:matrix},...light.uniforms},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec3 activity;varying vec3 movement;
      #if WHITEWATER
        attribute vec2 waterfall;
        attribute vec4 flowGuide;
        varying vec4 spill;
        varying vec3 bankRun;
      #endif
      attribute float bloom;varying float algae;attribute vec2 sheetInfo;varying vec2 sheet;attribute vec4 fluid;attribute vec3 silt;varying vec3 turbidity;
      varying vec4 f;varying vec3 vPos; varying vec4 projected;
      uniform mat4 reflection;uniform float time;uniform highp sampler2D waterOffset;
      void main(){
        movement=activity;algae=bloom;sheet=sheetInfo;turbidity=silt;f=fluid;vPos=position;vPos.y+=sheetInfo.x*.09;
        #if WHITEWATER
          // A low shelf produces much less energy than a plunging jet.
          // Expand the low end before interpolation to keep both visible.
          spill=vec4(sqrt(sqrt(waterfall.x)),sqrt(waterfall.y),flowGuide.z,abs(flowGuide.w));
          // Interpolate distance from a landing independently of the
          // height of the step. Suppress the band mid-cascade.
          float foot=smoothstep(.008,.13,waterfall.y)*(1.-smoothstep(.006,.4,waterfall.x));
          bankRun=vec3(smoothstep(.0,.012,fluid.x),
            smoothstep(.013,.65,fluid.x*length(fluid.yz)),foot);
          vec2 current=fluid.yz+flowGuide.xy*(.86*3.);
          float lee=max(0.,-flowGuide.w);
          f.yz=current*(1.-1.28*lee)+.54*flowGuide.z*vec2(-current.y,current.x);
        #endif
        vPos.y+=.009*sin(position.x*6.+position.z*3.-time*2.)*smoothstep(.02,.32,f.x)*(1.-silt.z);
        // Use the same height correction for the water and reflected
        // objects meeting it. The main view always draws the true position.
        vec3 lookup=vPos;
        lookup.y+=texelFetch(waterOffset,ivec2(gl_VertexID%${N},gl_VertexID/${N}),0).r;
        projected=reflection*vec4(lookup,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`,
    fragmentShader:`
    varying vec4 f; varying vec3 vPos; varying vec4 projected;
    uniform highp sampler2D mirrorDepth;uniform vec2 mirrorRange;
    uniform vec3 directTint,skyLight,lamp,cloudPath;
    uniform sampler2D cloudNoise;
    varying float algae;varying vec2 sheet;uniform float powder; varying vec3 turbidity;uniform sampler2D normalTex,env,siltTex;uniform vec3 sun,splash;uniform float time,rain,clayMap;
    uniform vec4 seeps[2];
    uniform vec2 cloudDrift,wind;
    uniform vec3 horizon;
    uniform sampler2D rippleTex;
    uniform float waterDetail;
    varying vec3 movement;
    #if WHITEWATER
      varying vec4 spill;
      varying vec3 bankRun;
    #endif
    ${underwaterFields}
    vec3 drop(vec2 cell){
      vec3 p=fract(cell.xyx*vec3(.1031,.103,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.xxy+p.yzz)*p.zyx);
    }
    void main(){
      if(f.x<.003)discard;
      vec3 V=normalize(cameraPosition-vPos);
      ${surfaceWaves}
      // Each impact produces a short travelling ring, fading before the
      // edge of its cell and beyond the range of visible surface detail.
      float glint=0.;
      vec4 lens=seeps[uv.y<0.?0:1];
      float source=lens.w*(1.-smoothstep(.5,1.25,distance(uv,lens.xy)))*(1.-smoothstep(.04,.21,f.x));
      if(rain+source>.01){
        vec2 p=uv*1.35;
        vec2 cell=floor(p);
        float cycle=time*1.16+drop(cell).x;
        vec3 impact=drop(cell+floor(cycle)*.83);
        vec2 d=fract(p)-(.26+.48*impact.xy);
        float life=fract(cycle);
        float r=length(d),delta=r-.24*life;
        float light=smoothstep(.0,.19,rain+source-.79*impact.z)*smoothstep(.0,.09,life)
          *(1.-smoothstep(.34,.95,life))*(1.-smoothstep(9.,22.,distance(vPos,cameraPosition)));
        glint=light*exp(-abs(delta)*64.);
        // A brief bright impact inside the spreading ring in heavy rain.
        glint+=rain*light*(1.-smoothstep(.0,.061,r))*(1.-smoothstep(.1,.32,life));
        n+=(.049+.062*rain)*glint*d/(.015+r);
      }
      ${reflectedWater}
      ${underwaterView}
      ${iceSurface}
      gl_FragColor=vec4(tone,(1.-.84*clayMap)*smoothstep(.002,.037,f.x)*alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      ${compositeUnderwater}
      #if WHITEWATER
        // Both the scene-copy and canvas paths end here. Feather only
        // the wet side, where the depth tapers toward the bank.
        gl_FragColor.a*=shoreCover;
      #endif
    }`
  })
  // Only compile the selected path. Share all simulation data, textures,
  // render targets and the existing spray pool across comparisons.
  function setWhitewater(enabled){
    if(waterMat.defines.WHITEWATER===Number(enabled))return
    ripples.image.data=enabled?previewPixels:originalPixels
    ripples.needsUpdate=true
    landMat.defines.WHITEWATER=Number(enabled)
    landMat.needsUpdate=true
    waterMat.defines.WHITEWATER=Number(enabled)
    waterMat.needsUpdate=true
    motion.setWhitewater(enabled)
    // Rebuild the dry edge immediately, including when paused.
    sync(false)
  }
  const stream=new T.Mesh(river,waterMat);stream.renderOrder=2;scene.add(stream)
  stream.onBeforeRender=underwater.capture
  // The dynamic patch bounds replace the plane's static bounding sphere.
  stream.frustumCulled=false
  const waterView=makeWaterView(river),schedule=makeViewSchedule(sun.shadow)
  let hadWinter=false,nextShade=0
  function sync(dirty=true){
    if(sim.woodland&&canopy.array!==sim.woodland.shade){
      canopy.array=sim.woodland.shade
      canopy.needsUpdate=true
    }
    const preview=waterMat.defines.WHITEWATER
    const winter=sim.iceActive||sim.climate.pack>0
    const updateWinter=winter||hadWinter
    hadWinter=winter
    const {bed,water,flowX,flowZ,wet,original,sediment}=sim
    syncIce()
    const change=sim.erosion?.change
    for(const [j,s] of sim.tributaries.entries())
      uniform.seeps.value[j].set(s.x,s.z,s.table,s.exposed?Math.min(1,s.flow*2100):0)
    for(let i=0;i<bed.length;i++){
      const d=water[i], deposit=change?Math.max(0,change[i]):0
      // Convert suspended volume per unit area to concentration before
      // interpolation. A nearly dry vertex should not tint the whole bank.
      const concentration=sediment&&d>.003?Math.min(.02,Math.max(0,sediment[i]/d)):0
      bloom.setX(i,sim.foodWeb?.fields.algae[i]||0)
      silt.setXYZ(i,sim.turbidity[i],concentration,sim.ice[i])
      if(updateWinter){
        sheet.setXY(i,sim.iceThickness[i],sim.iceDamage[i])
        const loose=Math.max(0,sim.winterGround.local(i)-sim.snowPacked[i])
        const draped=Math.min(2.4,loose/.014)*Math.max(0,1-d*70)
        snow.setXY(i,draped,Math.min(1,sim.snowPacked[i]*180)*Math.max(0,1-loose*80))
      }
      if(dirty){gp.setY(i,bed[i]);margin.setW(i,deposit)}
      soil.setXY(i,wet[i],Math.abs(bed[i]-original[i]-deposit))
      if(sim.logged)margin.setXY(i,sim.recovery[i],sim.bankDamp[i])
      let y=bed[i]+d,depth=d
      if(d<.003){
        let s=0,num=0
        for(let j=0;j<4;j++){
          const k=i+(j===0?-1:j===1?1:j===2?-N:N)
          if(water[k]>.003){s+=water[k]+bed[k];num++}
        }
        y=num?s/num:(preview?bankExtension(bed,water,i,N):bed[i]-.07)
        depth=Math.min(y-bed[i],0)
      }
      wp.setY(i,y+.009)
      // Interpolate the solver's staggered face discharges to cell centres.
      const west=i%N?flowX[i-1]:flowX[i],north=i>=N?flowZ[i-N]:flowZ[i]
      const inv=d>.006?1/Math.max(.075,d):0
      fluid.setXYZW(i,depth,.5*(flowX[i]+west)*inv,.5*(flowZ[i]+north)*inv,
        Math.abs(flowX[i]-west+flowZ[i]-north)*inv)
    }
    waterView.sync()
    if(dirty){layer.needsUpdate=gp.needsUpdate=true;land.computeVertexNormals()}
    if(sim.logged||dirty)margin.needsUpdate=true
    if(updateWinter)sheet.needsUpdate=snow.needsUpdate=true
    bloom.needsUpdate=silt.needsUpdate=wp.needsUpdate=fluid.needsUpdate=soil.needsUpdate=true
  }
  sync()
  function setGraphics(preset){
    light.configure(preset)
    motion.configure(preset)
    underwater.configure(preset)
    waterDetail.value=preset.waterDetail
    showHeat=preset.particles>.5
    air.setGraphics(preset)
    setRenderDetail(preset,sun.shadow,rt,streaks.geometry,air.snow.geometry,renderer.capabilities.maxTextureSize)
    schedule.configure(preset)
  }
  function reflect(camera,t,op,timber,stones,surveying,refresh,focus,dirty=false,now=performance.now()){
    const {root,yaw}=op
    const elapsed=Math.min(.1,Math.max(0,t-clock.value))
    clock.value=t;uniform.base.value.copy(root.position);uniform.heading.value=yaw;uniform.machineScale.value=root.scale.x
    const c=sim.climate
    season.value.set(c.autumn,c.winter,c.drought,c.snowCover)
    if(t>=nextShade){canopy.needsUpdate=true;nextShade=t+.75}
    light.update(t,op,timber,stones,surveying)
    motion.update(t,camera,surveying,op,timber,stones)
    underwater.update(c,surveying)
    air.update(camera,surveying)
    uniform.heatHaze.value=surveying||!showHeat?0:c.shimmer
    uniform.rainSheen.value=c.film
    rain.value=sim.rain*(c.storm?.98:.64)
    // Integrate drift so gusts bend trajectories without teleporting drops.
    slant.value.copy(light.wind).multiplyScalar(.52)
    drift.value.addScaledVector(slant.value,elapsed)
    front.value.set(-Math.cos(c.windAngle),-Math.sin(c.windAngle),c.approach)
    overcast.value=Math.min(1,c.cloud+.16*c.approach)
    streaks.visible=!surveying&&rain.value>.015&&camera.position.y<22
    sky.position.copy(camera.position)
    const area=waterView.coverage(camera)
    stream.visible=area>0
    const renderMirror=schedule.plan(camera,area,{
      now,survey:surveying,refresh,active:sceneInMotion(op,timber,c,dirty),
      sun:light.uniforms.sun.value,lightning:c.flash
    })
    if(!renderMirror)return
    const h=reflectionLevel(sim,focus)
    mirrorRange.value.set(camera.near,camera.far)
    mirror.copy(camera);mirror.layers.disable(surfaceLayer);mirror.position.y=2*h-camera.position.y
    const dir=camera.getWorldDirection(new V());dir.y*=-1
    mirror.up.set(0,-1,0);mirror.lookAt(dir.add(mirror.position));mirror.updateMatrixWorld()
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    const previous=renderer.getRenderTarget(),autoShadow=renderer.shadowMap.autoUpdate
    stream.visible=ground.visible=skirt.visible=false
    renderer.shadowMap.autoUpdate=false
    const raining=streaks.visible,snowing=air.snow.visible,foggy=air.fog.visible,dripping=air.drops.visible
    streaks.visible=air.snow.visible=air.fog.visible=air.drops.visible=false
    try{
      waterline.prepare(scene,t,h)
      renderer.setRenderTarget(rt)
      renderer.render(scene,mirror)
    }finally{
      renderer.setRenderTarget(previous)
      streaks.visible=raining;air.snow.visible=snowing;air.fog.visible=foggy;air.drops.visible=dripping
      renderer.shadowMap.autoUpdate=autoShadow
      stream.visible=ground.visible=skirt.visible=true
    }
  }
  return {ground,stream,sync,light,beams,reflect,setGraphics,setWhitewater,imprint,sun,disturb,clayMap:uniform.clayMap,contours:uniform.contours,trackState:()=>trackHistory,restoreTracks:list=>{
    trackHistory.length=0;list.forEach(item=>imprint(...item))
  }}
}
