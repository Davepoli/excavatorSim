import * as T from 'three'

// Tile a spectrum of travelling waves. Integer frequencies join at all
// four seams. RG stores the two slopes, B and A break up foam and silt.
// No file downloads or use of the simulation's random stream.
export function rippleMap(){
  const n=256,bytes=new Uint8Array(n*n*4),sine=new Float32Array(n)
  for(let i=0;i<n;i++)sine[i]=Math.sin(i*Math.PI*2/n)
  const spectrum=[]
  for(let i=1;i<=28;i++){
    const angle=i*2.39996,r=2+i*.91
    const a=Math.round(Math.cos(angle)*r),b=Math.round(Math.sin(angle)*r)
    spectrum.push({a,b,phase:i*53,weight:1/(r*(1+r*.055))})
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let u=0,v=0,foam=0,grain=0
    for(const {a,b,phase,weight} of spectrum){
      const k=x*a+y*b+phase
      const slope=sine[k&255]*weight
      u+=a*slope;v+=b*slope
      foam+=sine[(k+64)&255]
      grain+=sine[(2*k+phase)&255]
    }
    const offset=(y*n+x)*4
    bytes[offset]=128+113*Math.tanh(u*.31)
    bytes[offset+1]=128+113*Math.tanh(v*.31)
    bytes[offset+2]=128+124*Math.tanh(foam*.23)
    bytes[offset+3]=128+124*Math.tanh(grain*.21)
  }
  const map=new T.DataTexture(bytes,n,n,T.RGBAFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// Blend two overlapping flow cycles. Each sample has zero weight when
// its offset wraps. Explicit gradients keep the ripples filtered at a
// bank or current boundary where neighbouring flow vectors diverge.
export const surfaceWaves=`
  vec2 uv=vPos.xz;
  float speed=length(f.yz);
  vec2 flow=f.yz/max(1.,speed*.42);
  float current=smoothstep(.04,1.55,speed);
  float churn=max(movement.x,movement.z);
  float phase=fract(time*.72),other=fract(phase+.5);
  float blend=1.-abs(2.*phase-1.);
  vec2 tile=uv*.245;
  vec2 dx=dFdx(tile),dz=dFdy(tile);
  float spin=movement.y;
  vec2 swirl=vec2(-flow.y,flow.x)*spin;
  vec2 drift=(flow+.48*swirl)*.31;
  vec4 a=textureGrad(rippleTex,tile-drift*phase,dx,dz);
  vec4 b=textureGrad(rippleTex,tile-drift*other+vec2(.34,.72),dx,dz);
  vec4 wave=mix(b,a,blend);
  vec2 crossFlow=vec2(-flow.y,flow.x)/max(.2,length(flow));
  vec2 eddy=spin*crossFlow*(wave.b-.5);
  float gust=clamp(length(wind),0.,1.);
  float rough=min(1.,current+.6*churn+.3*abs(spin));
  vec2 n=(wave.rg-.5)*(.034+.175*rough+.026*gust);
  float bubbles=wave.a;
  // Reuse the filtered grain on Performance and the travelling wind
  // ripples on higher presets. No extra sample of the reflection.
  vec2 fineSlope=(wave.ab-.5)*.75;
  // Smaller travelling fronts keep the fast section legible even when
  // both banks reflect the same patch of sky.
  if(waterDetail>.5 && rough>.05){
    vec2 wobble=(wave.gr-.5)*.084;
    vec4 f1=textureGrad(rippleTex,(tile-drift*phase)*3.9+wobble,dx*3.9,dz*3.9);
    vec4 f2=textureGrad(rippleTex,(tile-drift*other)*3.9-wobble,dx*3.9,dz*3.9);
    vec4 bubblesAndSlopes=mix(f2,f1,blend);
    bubbles=bubblesAndSlopes.a*.52+.48*bubblesAndSlopes.b;
    n+=(bubblesAndSlopes.rg-.5)*.085*rough;
  }
  n+=eddy*.089;
  if(waterDetail>.5){
    vec2 breeze=uv.yx*vec2(1.02,1.35)+cloudDrift.yx*4.6-time*vec2(.013,.029);
    vec4 chop=texture2D(rippleTex,breeze+(wave.rg-.5)*.043);
    fineSlope=chop.ag-.5;
    n+=(chop.gr-.5)*(.009+.049*gust+.037*rough);
    if(waterDetail>1.5){
      vec2 fine=uv*.91+cloudDrift*7.2+chop.rg*.048;
      n+=(texture2D(rippleTex,fine).rg-.5)*(.009+.023*rough+.018*gust);
    }
  }else{
    n+=.012*gust*vec2(sin(dot(uv,wind)*13.-time*2.1),sin(uv.y*9.+time*1.6));
  }
  float openWater=1.-smoothstep(.03,.41,turbidity.z);
  n*=.06+.94*openWater;
  // Break up silhouettes in sheltered pools. Keep the extra distortion
  // out of splash rings, fast currents, foam, ice and specular light.
  vec2 pondRipples=(n*vec2(.043,.075)+fineSlope*vec2(.012,.010))*
    ((1.-rough)*openWater*(.84+.6*gust));
  vec2 offset=uv-splash.xy;
  float age=time-splash.z;
  float radial=length(offset)-age*1.72;
  float wake=exp(-abs(radial)*3.-age*1.57);
  n+=.29*cos(radial*19.)*wake*offset/(.03+length(offset));
`

export const reflectedWater=`
  vec3 N=normalize(vec3(n.x,1.,n.y));
  float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
  // Compare the distance along the cached mirror view with the surface
  // in that same view. The clear depth is sky, never a water contact.
  vec2 ref=projected.xy/max(.001,projected.w)*.5+.5;
  vec2 edge=min(ref,1.-ref);
  float rim=min(edge.x,edge.y);
  // Probe half a texel into the reflection so low resolutions don't
  // expose a thread of sky between a log and its first reflected texel.
  vec2 inset=vec2(0.,.55/float(textureSize(mirrorDepth,0).y));
  float sampleZ=texture2D(mirrorDepth,ref-inset).r;
  float distanceZ=mirrorRange.x*mirrorRange.y/mix(mirrorRange.y,mirrorRange.x,sampleZ);
  float contact=(1.-smoothstep(.015,.23,abs(distanceZ-projected.w)))*
    smoothstep(.0,.018,rim)*openWater*(1.-step(1.,sampleZ));
  // Dampen just the reflected image. Keep the wake, foam and light moving.
  vec2 distortion=n*(.073+.057*rough)+pondRipples;
  vec2 lookup=ref-contact*inset+distortion*(1.-.94*contact)*smoothstep(.0,.034,rim);
  vec3 sky=texture2D(env,clamp(lookup,.001,.999)).rgb;
  sky=mix(horizon,sky,smoothstep(-.026,.004,rim));
  float spec=max(0.,dot(normalize(sun+V),N));
  float s=pow(spec,mix(780.,285.,rough))*(.74-.34*rough);
  float deep=1.-exp(-f.x*3.1);
  vec3 tone=mix(vec3(.16,.315,.235),vec3(.012,.114,.135),deep);
  // Distinguish the settled bed, suspended sediment and newly churned
  // mud. The fine structure travels with the same current as the foam.
  float load=max(0.,turbidity.y-.00016);
  float suspended=.79*load/(load+.0021);
  float disturbed=sqrt(max(turbidity.x,0.));
  float grain=wave.a*.26+wave.b*.21-.235;
  float plume=clamp((suspended+disturbed*.9)*(1.+grain)+.36*wake,0.,.95);
  vec3 earth=mix(vec3(.29,.194,.093),vec3(.161,.092,.047),deep);
  tone=mix(tone,earth*(.96+grain),plume);
  tone=mix(tone,vec3(.21,.30,.087),.66*algae*(1.-plume));
  float crest=smoothstep(.058,.146,length(n))*smoothstep(.55,1.85,speed);
  float froth=clamp(.88*movement.x+.36*movement.z+.135*current,0.,1.);
  float lace=smoothstep(.81-.43*froth,.99-.23*froth,wave.b*.42+wave.a*.23+bubbles*.35);
  float threads=smoothstep(.68,.88,bubbles+.21*(wave.b-.5));
  float foam=min(.93,froth*(.038+.72*lace+.38*threads)+.17*crest+.19*rough*threads);
  foam*=smoothstep(.006,.055,f.x)*(1.-smoothstep(.01,.25,turbidity.z));
  tone+=vec3(.70,.86,.92)*(.082+.12*rain)*glint;
  float shade=1.-cloudPath.z*smoothstep(.47,.81,texture2D(cloudNoise,uv/128.+cloudPath.xy).r);
  float beam=lamp.z*(1.-smoothstep(.25,4.8,distance(uv,lamp.xy)));
  vec3 radiance=skyLight*(.73+.27*shade)+vec3(.84,.72,.44)*beam;
  tone*=radiance*(1.+rough*(.17*(bubbles-.5)+.28*(wave.b-.5)));
  float mirrorWeight=clamp(.19+.11*deep+.97*fresnel-.085*rough,.12,.92)*(1.-.69*froth)*(1.-.41*plume);
  tone=mix(tone,sky,mirrorWeight);
  tone+=s*shade*(1.-.72*rain)*directTint;
  tone*=1.-.35*contact;
  tone=mix(tone,vec3(.69,.82,.84)*radiance,foam);
  float alpha=clamp(.27+.5*deep+fresnel+.41*foam+.24*plume,.0,.98);
`
