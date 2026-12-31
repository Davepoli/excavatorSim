import * as T from 'three'

// A small pool of ground-level billboards for disturbed dry fines. Movement
// and impacts drive emission, independent of the rate of the water solver.
export function makeDust(scene,sim,light){
  const c=sim.climate
  const limit=64
  const puffs=Array.from({length:limit},()=>({life:0}))
  const plane=new T.PlaneGeometry()
  const geo=new T.InstancedBufferGeometry()
  geo.index=plane.index
  geo.attributes=plane.attributes
  const data=new T.InstancedBufferAttribute(new Float32Array(limit*4),4)
  data.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('puff',data)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{skyLight:light?.uniforms.skyLight??{value:new T.Vector3(1,1,1)}},
    vertexShader:`
      attribute vec4 puff;
      varying vec2 uvDust;
      varying float strength;
      void main(){
        float t=puff.w;
        uvDust=uv*2.-1.;
        strength=.51*smoothstep(0.,.09,t)*pow(1.-t,1.35);
        vec4 center=modelViewMatrix*vec4(puff.xyz,1.);
        center.xy+=position.xy*vec2(1.52,1.08)*(.36+1.23*t);
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      uniform vec3 skyLight;
      varying vec2 uvDust;
      varying float strength;
      void main(){
        vec2 v=uvDust;
        float noise=sin(v.x*8.+v.y*3.)*cos(v.y*9.);
        float soft=1.-smoothstep(.0,1.,dot(v,v)+noise*.065);
        gl_FragColor=vec4(vec3(.71,.49,.28)*skyLight,soft*strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name='Dry soil dust'
  mesh.frustumCulled=mesh.visible=false
  mesh.renderOrder=3
  scene.add(mesh)
  let cursor=0
  function disturb(x,z){
    if(c?.active||c?.snow||c?.frost>.1||c?.snowCover>.01||sim.depth(x,z)>.002 || sim.moisture(x,z)>.42 || sim.recoveryAt?.(x,z)>.13)return
    const a=puffs[cursor++%limit]
    a.x=x;a.y=sim.ground(x,z)+.08;a.z=z
    a.life=1
    a.rate=.48+Math.random()*.35
    a.vx=Math.random()*.64-.23
    a.vz=Math.random()*.54-.27
    a.vy=.23+Math.random()*.25
  }
  function update(dt){
    let n=0
    for(const a of puffs){
      if(a.life<=0)continue
      a.life-=dt*a.rate
      if(a.life<=0)continue
      a.x+=(a.vx+(light?.wind.x||0)*2.1)*dt;a.y+=a.vy*dt;a.z+=(a.vz+(light?.wind.y||0)*2.1)*dt
      data.setXYZW(n++,a.x,a.y,a.z,1-a.life)
    }
    geo.instanceCount=n
    mesh.visible=n>0
    if(n)data.needsUpdate=true
  }
  return {disturb,update}
}
