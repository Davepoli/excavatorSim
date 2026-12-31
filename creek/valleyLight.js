import * as T from 'three'
import {N,S} from './hydro.js'
import {makeVegetation} from './vegetation.js'

const {smoothstep,clamp,lerp}=T.MathUtils
const vec=()=>({value:new T.Vector3()})

// Daylight only is a rendering preference. Wildlife always sees the real sky.
export function daylightAt(solar,daylightOnly=false){
  const {hour,elevation,east,altitude}=solar
  const path=daylightOnly?Math.max(.45,Math.abs(elevation)):elevation
  const day=daylightOnly?1:solar.day
  const warmth=(1-smoothstep(path,.03,.64))*smoothstep(path,-.40,.05)
  const moon=path<0
  const x=east*(moon?-1:1)
  const y=Math.max(.105,Math.abs(path)*Math.sin(altitude))
  const z=Math.cos(altitude)*Math.abs(path)
  return {hour,day,warmth,x,y,z,moon,power:smoothstep(Math.abs(path),0,.41)}
}

// Repeatable soft cloud cover shared by sky, land and treetops. Generate
// once so even the integrated GPU can sample it with one filtered lookup.
function clouds(){
  const size=128,bytes=new Uint8Array(size*size)
  const hash=(x,y,n)=>{
    const a=43758.5453*Math.sin(13.137*(x%n)+71.73*(y%n)+n*1.181)
    return a-Math.floor(a)
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let total=0,k=.55
    for(let n=4;n<=64;n*=2,k*=.47){
      const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v)
      const a=smoothstep(u-i,0,1),b=smoothstep(v-j,0,1)
      total+=k*lerp(lerp(hash(i,j,n),hash(i+1,j,n),a),lerp(hash(i,j+1,n),hash(i+1,j+1,n),a),b)
    }
    bytes[y*size+x]=Math.min(255,total*255)
  }
  const map=new T.DataTexture(bytes,size,size,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// World-space contact mask. Sample the live canopy field and project only
// the parts of each trunk or stone close to the earth. No second scene draw.
export function makeContacts(sim){
  let map,data,size,scale,interval,next
  function configure(preset){
    interval=1/preset.contactHz
    next=-1
    if(size===preset.contacts)return
    size=preset.contacts
    scale=size/((N-1)*S)
    map?.dispose()
    data=new Uint8Array(size*size)
    map=new T.DataTexture(data,size,size,T.RedFormat)
    map.magFilter=map.minFilter=T.LinearFilter
  }
  function shade(x,z,r,strength){
    if(strength<.025)return
    const u=x*scale+(size-1)/2,v=z*scale+(size-1)/2
    const radius=Math.max(1.34,r*scale),inv=1/(radius*radius)
    const left=Math.max(0,Math.ceil(u-radius)),right=Math.min(size-1,u+radius)
    const bottom=Math.min(size-1,v+radius)
    for(let j=Math.max(0,Math.ceil(v-radius));j<=bottom;j++){
      const row=1-(j-v)*(j-v)*inv
      for(let i=left;i<=right;i++){
        const w=row-(i-u)*(i-u)*inv
        if(w<=0)continue
        const k=j*size+i
        data[k]=Math.max(data[k],255*strength*w*w)
      }
    }
  }
  function update(t,timber,stones){
    if(t<next)return map
    next=t+interval
    data.fill(0)
    for(const s of stones){
      if(s.held||s.sx<.09)continue
      const gap=s.y+s.offset-s.sy-sim.ground(s.x,s.z)
      shade(s.x,s.z,1.08*(s.sx+s.sz),.8*(1-smoothstep(gap,0,.4)))
    }
    for(const body of timber.byId.values()){
      const {a,b,radius:r}=body
      if(body.state==='rooted'){
        shade(a.x,a.z,r*2.7+.23,.91)
        continue
      }
      const steps=Math.ceil(body.length/Math.max(.22,r))
      for(let j=0;j<=steps;j++){
        const u=j/steps,x=lerp(a.x,b.x,u),z=lerp(a.z,b.z,u)
        const gap=lerp(a.y,b.y,u)-r-sim.ground(x,z)
        if(gap< -2*r)continue
        shade(x,z,r*1.95+.19,.96*(1-smoothstep(gap,.01,.58)))
      }
    }
    map.needsUpdate=true
    return map
  }
  return {configure,update}
}

const cloudVertex=`
  uniform sampler2D cloudNoise;
  uniform vec3 cloudPath;
  varying float cloudShade;
`
export function shadeClouds(shader,light){
  const {cloudNoise,cloudPath}=light.uniforms
  Object.assign(shader.uniforms,{cloudNoise,cloudPath})
  shader.vertexShader=cloudVertex+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    vec3 surface=cameraPosition+mvPosition.xyz*mat3(viewMatrix);
    cloudShade=1.-cloudPath.z*smoothstep(.47,.81,texture2D(cloudNoise,surface.xz/128.+cloudPath.xy).r);
  `)
  shader.fragmentShader='varying float cloudShade;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    reflectedLight.directDiffuse*=cloudShade;
    reflectedLight.directSpecular*=cloudShade;
  `)
}

// Two roof lamps share one unshadowed beam. They follow the slew ring and
// the working end of the boom, even when the operator changes machines.
function workLights(scene){
  const beam=new T.SpotLight(0xffedc4,0,19,.78,.57,1.8)
  const lenses=new T.InstancedMesh(new T.BoxGeometry(.085,.108,.26),
    new T.MeshBasicMaterial({color:0xfff0cc,toneMapped:false}),2)
  lenses.name='Cab work lights'
  lenses.frustumCulled=false
  const pose=new T.Matrix4(),target=beam.target.position
  scene.add(beam,beam.target,lenses)
  return function illuminate(op,tip,strength){
    beam.visible=lenses.visible=strength>.001
    if(!beam.visible)return
    const {compact,house,scale}=op
    const x=compact?1.616:1.675,y=compact?3.954:3.37,z=compact?1.04:.89
    beam.position.set(x+.1,y,z).applyMatrix4(house.matrixWorld)
    for(let i=0;i<2;i++){
      pose.makeTranslation(x,y,z+(i-.5)*(compact?.84:.71)).premultiply(house.matrixWorld)
      lenses.setMatrixAt(i,pose)
    }
    lenses.instanceMatrix.needsUpdate=true
    lenses.material.color.setRGB(1,.86,.61).multiplyScalar(strength)
    beam.distance=18*scale
    beam.intensity=93*strength*scale**1.8
    target.set(6.7,0,-.32).applyMatrix4(house.matrixWorld).lerp(tip,.51)
    target.y=Math.min(target.y,beam.position.y-1.55*scale)
  }
}

export function valleyLight(scene,sim,sun,ambient){
  const uniforms={sun:vec(),zenith:vec(),horizon:vec(),directTint:{value:new T.Color()},skyLight:vec(),
    cloudNoise:{value:clouds()},cloudPath:vec(),cloudDrift:{value:new T.Vector2()},
    contactMap:{value:null},tooth:vec(),trackGap:{value:1.245},lamp:vec()}
  const contacts=makeContacts(sim),illuminate=workLights(scene),vegetation=makeVegetation(sim)
  const {sun:direction,zenith,horizon,directTint,skyLight,cloudPath,cloudDrift,tooth}=uniforms
  const air=new T.Color(),reflected=new T.Color(),wind=new T.Vector2()
  let previous=0
  function update(t,op,timber,stones,surveying){
    const c=sim.climate,sky=daylightAt(c.solar,light.daylight)
    const {day,warmth,power,moon}=sky
    light.night=day<.5
    const dt=Math.max(0,Math.min(.1,t-previous))
    previous=t
    const blend=dt>0&&wind.lengthSq()>0?1-Math.exp(-dt*1.6):1
    const breeze=c.wind+.38*c.approach
    wind.x=lerp(wind.x,Math.cos(c.windAngle)*breeze,blend)
    wind.y=lerp(wind.y,Math.sin(c.windAngle)*breeze,blend)
    vegetation.update(t,dt,wind,sky)
    cloudDrift.value.addScaledVector(wind,-dt*.018)
    direction.value.set(sky.x,sky.y,sky.z).normalize()
    const dir=direction.value,overcast=clamp(c.cloud+.16*c.approach,0,1)
    const sunShift=16/(dir.y+.18)
    cloudPath.value.set(cloudDrift.value.x+dir.x*sunShift/128,cloudDrift.value.y+dir.z*sunShift/128,
      day*power*(.23+.46*overcast))
    const {x,z}=op.root.position
    op.tip.getWorldPosition(tooth.value)
    const tip=tooth.value
    uniforms.trackGap.value=op.compact?1.422:1.245
    uniforms.contactMap.value=contacts.update(t,timber,stones)
    sun.target.position.copy(op.root.position)
    sun.position.copy(op.root.position).addScaledVector(dir,43)
    sun.color.setRGB(1,.88-.46*warmth,.7-.55*warmth).lerp(air.setRGB(.77,.85,1),overcast*.86)
    if(moon)sun.color.setRGB(.54,.72,1)
    sun.intensity=power*(moon?.85:(3.56+.38*c.heat-.53*c.winter))*(1-.73*overcast)
    directTint.value.copy(sun.color).multiplyScalar(sun.intensity*1.13)
    const gold=Math.min(warmth,day*1.3)*(1-.91*overcast)
    horizon.value.set(.054+day*.87+gold*.45,.09+day*1.04-gold*.61,.17+day*1.16-gold*.93)
    zenith.value.set(.006+day*.099,.018+day*.354-gold*.19,.052+day*.69-gold*.46)
    const cloudy=skyLight.value.set(.15+.65*day,.21+.68*day,.33+.67*day).multiplyScalar(1-.38*overcast)
    horizon.value.lerp(cloudy,overcast).addScalar(.46*c.flash)
    zenith.value.lerp(cloudy,overcast*.39).addScalar(.19*c.flash)
    scene.fog.color.setRGB(horizon.value.x,horizon.value.y,horizon.value.z).multiplyScalar(.69+.19*c.blizzard)
    const curtain=c.storm*(c.front.kind==='flood'?1.26:.73)
    scene.fog.density*=1+.34*overcast+.31*c.storm+1.94*c.blizzard+
      (surveying?0:curtain+.32*c.morning+.13*(1-day))
    skyLight.value.set(.16+.84*day,.25+.75*day-.16*gold,.41+.59*day-.31*gold)
      .multiplyScalar(1-.21*overcast).addScalar(.38*c.flash)
    ambient.color.setRGB(.48+.25*day,.65+.21*day,1)
    // Approximate bounced light at the cab from a small footprint. Sample
    // around the carrier to smooth changes while straddling a shoreline.
    let pooled=0,green=0
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const u=x+i*2,v=z+j*2
      pooled+=smoothstep(sim.depth(u,v),.008,.24)/9
      green+=clamp(sim.recoveryAt?.(u,v)??0,0,1)/9
    }
    ambient.groundColor.setRGB(.66-.23*pooled-.14*green,.49+.08*green+.08*pooled,.34+.32*pooled)
      .lerp(reflected.setRGB(.65,.77,.94),c.snowCover)
      .lerp(reflected.setRGB(.22,.31,.49),1-day)
    ambient.intensity=(.77+.71*day)*(1-.18*overcast)+.86*c.flash
    const lamps=1-smoothstep(day*power,.03,.65)
    illuminate(op,tip,lamps)
    uniforms.lamp.value.set(tip.x,tip.z,lamps)
    // The local contact fades rapidly once the teeth leave the ground.
    tip.y=1-smoothstep(tip.y-sim.ground(tip.x,tip.z),.04*op.scale,1.18*op.scale)
  }
  function configure(preset){
    contacts.configure(preset)
    vegetation.configure(preset)
  }
  const light={update,uniforms,wind,vegetation,configure,daylight:false,night:false}
  return light
}
