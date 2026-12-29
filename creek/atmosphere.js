import * as T from 'three'
import {N,S} from './hydro.js'

// Snow outside the cab, low ribbons of fog anchored to inundated ground,
// and litter at the faces where the flow solver has caught it.
export function atmosphere(scene,sim,time){
  const c=sim.climate,fall={value:0},mist={value:0}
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
    const material=new T.ShaderMaterial({uniforms:{time,fall,mist,gale,gust},vertexShader,fragmentShader,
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
    void main(){
      float a=1.-smoothstep(.18,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.9,.95,1.,alpha*.78*a);
      #include <colorspace_fragment>
    }`)
  const fog=points('Morning mist',new Float32Array(256*3),`
    uniform float time,mist;
    varying float opacity,phase;
    void main(){
      phase=position.x*2.7+position.z;
      vec3 p=position+vec3(.52*sin(time*.18+phase),.38+.14*sin(time*.35+phase),.37*cos(time*.23+phase));
      float d=distance(cameraPosition,p);
      opacity=mist*.21*smoothstep(3.,7.,d)*(1.-smoothstep(27.,47.,d));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      gl_PointSize=clamp(4700./max(3.,d),1.,500.);
    }`,`
    uniform float time;
    varying float opacity,phase;
    void main(){
      vec2 p=gl_PointCoord-.5;
      p.y=3.9*p.y+.058*sin(10.*p.x+phase+time*.22);
      float v=.75+.21*sin(p.x*24.+p.y*4.+phase+time*.22);
      float a=1.-smoothstep(.06,.49,length(p));
      gl_FragColor=vec4(.65,.77,.81,a*v*opacity);
      #include <colorspace_fragment>
    }`)
  const mats=points('Leaves caught in timber',new Float32Array(2400*3),`
    varying float light;
    void main(){
      light=fract(sin(53.*position.x+169.*position.z)*751.3);
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      gl_PointSize=clamp((46.+32.*light)/max(1.,gl_Position.w),1.,14.);
    }`,`
    varying float light;
    void main(){
      vec2 p=gl_PointCoord-.5;
      if(length(vec2(p.x+p.y*(light-.5),p.y*1.64))>.47)discard;
      gl_FragColor=vec4(mix(vec3(.12,.043,.012),vec3(.69,.31,.043),light),.91);
      #include <colorspace_fragment>
    }`)
  let last=-1,previous=0
  function update(camera){
    fall.value=c.snow
    gale.value=c.blizzard
    const travel=Math.min(.1,time.value-previous)*c.wind*(.62+5*c.blizzard)
    previous=time.value
    gust.value.x=(gust.value.x+travel*Math.cos(c.windAngle))%27
    gust.value.y=(gust.value.y+travel*Math.sin(c.windAngle))%27
    snow.geometry.setDrawRange(0,1800+Math.round(9400*c.blizzard))
    mist.value=c.morning
    if(time.value-last>.4||last<0){
      last=time.value
      const vapor=fog.geometry.attributes.position,leaves=mats.geometry.attributes.position
      let n=0,m=0
      if(mist.value>.01){
        // Alternate rows so the mist follows the changing shore, including
        // new ponds outside the creek. Avoid an opaque blanket on the river.
        for(let j=3;j<N&&n<vapor.count;j+=6)for(let k=2+j%7;k<N&&n<vapor.count;k+=7){
          const i=j*N+k
          if(sim.water[i]<.027||sim.initialWater[i]>.012)continue
          vapor.setXYZ(n++,(k-(N-1)/2)*S,sim.bed[i]+sim.water[i],(j-(N-1)/2)*S)
        }
      }
      for(const [key,packed] of c.seals){
        const face=sim.woodFaces.get(key)
        if(!face)continue
        const {i,stride}=face
        const h=Math.max(sim.bed[i]+sim.water[i],sim.bed[i+stride]+sim.water[i+stride])
        if(Math.max(sim.water[i],sim.water[i+stride])<.015)continue
        const x=(i%N-(N-1)/2)*S,z=(Math.floor(i/N)-(N-1)/2)*S
        const sign=Math.sign((stride===1?sim.flowX:sim.flowZ)[i])
        for(let k=0;k<packed*12-1&&m<leaves.count;k++){
          const a=S*(.5-sign*(.12+.05*(k%5))),b=S*(Math.sin(key*3+k*2.4)*.43)
          leaves.setXYZ(m++,x+(stride===1?a:b),h+.018,z+(stride===1?b:a))
        }
      }
      fog.geometry.setDrawRange(0,n)
      mats.geometry.setDrawRange(0,m)
      if(n)vapor.needsUpdate=true
      if(m)leaves.needsUpdate=true
    }
    const low=camera.position.y<22
    snow.visible=low&&fall.value>.01
    fog.visible=low&&mist.value>.01&&fog.geometry.drawRange.count>0
    mats.visible=mats.geometry.drawRange.count>0
  }
  return {update,snow,fog}
}
