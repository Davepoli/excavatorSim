import * as T from 'three'

const {sin,cos,abs,min,max,sqrt,PI}=Math
const clamp=(x,lo=0,hi=1)=>max(lo,min(hi,x))
const ramp=x=>{x=clamp(x);return x*x*(3-2*x)}
const columns=38,rows=32,stride=columns+1,count=stride*(rows+1)
const vec=()=>new T.Vector3()

// Match the bank material, including the offline build's embedded images.
let mudMaps
function mud(){
  if(!mudMaps&&typeof window!=='undefined'&&typeof document!=='undefined'){
    const loader=new T.TextureLoader()
    const texture=type=>{
      const path='assets/brown_mud_02_'+type+'.jpg'
      const t=loader.load(window.embedded?.[path]||path)
      if(type==='diff')t.colorSpace=T.SRGBColorSpace
      t.wrapS=t.wrapT=T.RepeatWrapping
      t.anisotropy=4
      return t
    }
    mudMaps={map:texture('diff'),normalMap:texture('nor_gl'),normalScale:new T.Vector2(.97,.97)}
  }
  return new T.MeshStandardMaterial({color:mudMaps?0xffead5:0x684631,
    ...mudMaps,vertexColors:true,side:T.DoubleSide,roughness:.89})
}

function waterMaterial(){
  // The river reflection is projected onto a fixed world level. A moving
  // bucket reflects a separate sky, tree line and sun in its own free surface.
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{time:{value:0},energy:{value:0}},
    vertexShader:`
      varying vec3 worldPos, worldNormal;
      varying vec2 basin;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        worldPos=p.xyz;
        worldNormal=(vec4(normalize(normalMatrix*normal),0.)*viewMatrix).xyz;
        basin=uv;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 worldPos, worldNormal;
      varying vec2 basin;
      uniform float time, energy;
      void main(){
        vec3 eye=normalize(cameraPosition-worldPos);
        vec2 p=basin;
        float u=sin(p.x*7.+p.y*9.+time*1.6);
        float v=cos(p.y*8.-p.x*3.-time*2.7);
        float a=sin(21.*p.x+8.*p.y-time*4.4+1.6*v);
        float b=cos(17.*p.y+5.*p.x+time*3.1+1.8*u);
        vec2 fine=vec2(sin(53.*p.x+4.*b+time*5.),sin(48.*p.y+4.*a-time*4.));
        vec2 n=(vec2(a,b)+fine*.42)*(.032+.028*energy);
        vec3 N=normalize(worldNormal+vec3(n.x,0.,n.y));
        vec3 reflected=reflect(-eye,N);
        float fresnel=pow(1.-clamp(dot(N,eye),0.,1.),3.);
        float trees=.38+.1*sin(16.*reflected.z)+.043*cos(33.*reflected.x);
        vec3 sky=mix(vec3(.035,.075,.05),vec3(.70,.89,1.),smoothstep(trees-.14,trees+.14,reflected.y));
        float sun=pow(max(0.,dot(reflected,normalize(vec3(-19.,32.,18.)))),240.);
        float zenith=smoothstep(.22,.85,eye.y);
        vec3 c=mix(vec3(.016,.114,.135),sky,.24+.69*fresnel-.11*zenith);
        vec2 border=min(p,1.-p);
        float edge=min(border.x,border.y);
        float rim=1.-smoothstep(.0,.015+.007*b,edge);
        float crest=smoothstep(.08,.155,length(N.xz))*(.21+.46*energy+.23*zenith);
        c+=vec3(.39,.55,.68)*zenith*(dot(N.xz,vec2(.8,.3))+.014*fine.y);
        c+=sun*vec3(3.2,2.7,1.9)+vec3(.7,.86,.92)*(.28*rim+.58*crest);
        gl_FragColor=vec4(c,.86+.13*fresnel);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

// Clip the actual convex bowl section against a plane normal to apparent
// gravity. Integrate the area below it, then invert to find the fill level.
// The last edge joins the upper rim and teeth and is open to spillage.
function section(inner) {
  const size=inner.length
  const projected=new Float32Array(size)
  let nx=0,ny=1,deep,lip,left,right
  function area(h){
    let u=0,v=0,first=true,sum=0
    // Close the clipped polygon via a fan about its first retained point.
    let ox=0,oy=0
    function include(x,y){
      if(first){first=false;ox=x;oy=y}
      x-=ox;y-=oy
      sum+=u*y-v*x
      u=x;v=y
    }
    for(let i=0,j=size-1;i<size;j=i++){
      const a=projected[j]-h,b=projected[i]-h
      if((a>0)!==(b>0)){
        const t=a/(a-b)
        include(inner[j][0]+t*(inner[i][0]-inner[j][0]),inner[j][1]+t*(inner[i][1]-inner[j][1]))
      }
      if(b>0)include(inner[i][0],inner[i][1])
    }
    return abs(sum)*.5
  }
  function set(angle){
    nx=sin(angle);ny=cos(angle);deep=-Infinity
    for(let i=0;i<size;i++){
      projected[i]=inner[i][0]*nx+inner[i][1]*ny
      deep=max(deep,projected[i])
    }
    lip=max(projected[0],projected[size-1])
  }
  set(0)
  const capacity=area(-3)
  return {
    level(angle,fraction){
      set(angle)
      const target=fraction*capacity
      // Past the lower rim, additional material is already discharging.
      let lo=lip+.002,hi=deep
      if(area(lo)<=target)return lo
      for(let j=0;j<13;j++){
        const mid=(lo+hi)*.5
        if(area(mid)>target)lo=mid
        else hi=mid
      }
      return (lo+hi)*.5
    },
    chord(height){
      const h=clamp(height,lip+.001,deep-.0001)
      left=Infinity;right=-Infinity
      for(let i=1;i<size;i++){
        const a=projected[i-1]-h,b=projected[i]-h
        if((a>0)===(b>0))continue
        const t=a/(a-b)
        const x=inner[i-1][0]+t*(inner[i][0]-inner[i-1][0])
        const y=inner[i-1][1]+t*(inner[i][1]-inner[i-1][1])
        const along=ny*x-nx*y
        left=min(left,along);right=max(right,along)
      }
      this.x=nx*h+ny*left;this.y=ny*h-nx*left
      this.dx=ny*(right-left);this.dy=-nx*(right-left)
    }
  }
}

function surface(){
  const g=new T.BufferGeometry(),indices=[]
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const a=j*stride+i,b=a+stride
    // The opening faces local -Y.
    indices.push(a,a+1,b,b,a+1,b+1)
  }
  g.setIndex(indices)
  for(const [name,n] of [['position',3],['uv',2],['color',3]]){
    g.setAttribute(name,new T.BufferAttribute(new Float32Array(count*n),n).setUsage(T.DynamicDrawUsage))
  }
  return g
}

// Coarse clods and gravel ride the moving surface. Every particle has a
// fixed anchor in the material, so a held load doesn't sparkle or reshuffle.
function aggregate(bucket,random){
  const shape=new T.IcosahedronGeometry(1,1)
  const p=shape.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const r=1+.2*sin(7*x+1.3*z)*cos(y*8)+.099*cos(z*12)
    p.setXYZ(i,x*r,y*r,z*r)
  }
  shape.computeVertexNormals()
  const pieces=216,sites=[]
  const mat=new T.MeshStandardMaterial({roughness:.94})
  const mesh=new T.InstancedMesh(shape,mat,pieces)
  mesh.name='Clods and gravel'
  mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),scale=vec(),pt=vec(),normal=vec()
  for(let i=0;i<pieces;i++){
    const size=.009+.071*random()**4
    const u=.094+.812*random(),v=.095+.81*random()
    const idx=Math.round(v*rows)*stride+Math.round(u*columns)
    const tint=i%12===0?0x948677:i%3===0?0x5c3a23:0x735039
    mesh.setColorAt(i,new T.Color(tint).multiplyScalar(.46+random()*.91))
    const q=rotation.setFromEuler(new T.Euler(random()*.67,random()*PI,random()*.95)).clone()
    sites.push({idx,size,q,ratio:.55+.36*random(),length:.73+.58*random(),offset:random()*.51})
  }
  bucket.add(mesh)
  return (g,amount,wet)=>{
    mesh.visible=amount>.001
    if(!mesh.visible)return
    mat.roughness=.91-.43*wet
    mat.color.setScalar(1-.48*wet)
    const factor=Math.cbrt(amount)
    mesh.count=Math.ceil(pieces*factor)
    for(let i=0;i<mesh.count;i++){
      const s=sites[i],r=s.size*factor
      pt.fromBufferAttribute(g.attributes.position,s.idx)
      normal.fromBufferAttribute(g.attributes.normal,s.idx)
      pt.addScaledVector(normal,-s.offset*r)
      scale.set(r*s.length,r*s.ratio,r)
      mesh.setMatrixAt(i,matrix.compose(pt,s.q,scale))
    }
    mesh.instanceMatrix.needsUpdate=true
  }
}

export function makeBucketContents(bucket,inner,scale=1){
  let seed=9421
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const geometry=surface(),soil=mud(),water=waterMaterial()
  const mesh=new T.Mesh(geometry,soil)
  mesh.name='Bucket contents';mesh.frustumCulled=false;mesh.receiveShadow=true
  bucket.add(mesh)
  const stones=aggregate(bucket,random)
  const cut=section(inner)
  const {position,uv,color}=geometry.attributes
  const relief=new Float32Array(count),tone=new Float32Array(count)
  // Correlated ridges, crumbled edges and cavities at several granular scales.
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const k=j*stride+i
    const bump=.043*sin(.54*i+.18*j)*cos(.48*j)+.032*sin(.24*i-.43*j)+
      .018*sin(1.33*i+.53*j)*sin(1.12*j)+.045*(random()-.5)
    relief[k]=bump
    tone[k]=.96+2.9*bump+.24*(random()-.5)
  }
  let previous=0,clock=0,slump=0,cross=0,heave=0,velX=0,velZ=0,lastPitch=0
  const origin=vec(),last=vec(),velocity=vec(),speed=vec(),accel=vec(),inverse=new T.Quaternion()
  const neutral=soil.color.clone(),reference=new T.Color(0x956b45)
  return function update(load,liquid,moisture,dt,soilColor=0x956b45){
    const fluid=liquid>.001
    const f=clamp(load),wet=clamp(moisture)
    mesh.visible=f>.001
    if(!mesh.visible){previous=0;stones(geometry,0,0);return}
    const fresh=previous===0||!(dt>0)
    dt=clamp(dt||0,0,.08)
    bucket.updateWorldMatrix(true,false)
    const m=bucket.matrixWorld.elements
    // Transform gravity into the bucket frame. The opening faces local -Y,
    // with the cutting edge towards +X and cheek plates on either side of Z.
    const pitch=Math.atan2(-m[1],-m[5]),roll=-m[9]/scale
    origin.set(.47,.54,0).applyMatrix4(bucket.matrixWorld)
    const repose=.43+wet*.23
    const slope=clamp(Math.sign(pitch)*max(0,abs(pitch)-repose)+.09*pitch,-.62,.8)
    if(fresh){
      velocity.setScalar(0)
      velX=velZ=heave=cross=0
      lastPitch=pitch
      slump=slope
    }else{
      speed.subVectors(origin,last).multiplyScalar(1/dt)
      bucket.getWorldQuaternion(inverse).invert()
      accel.subVectors(speed,velocity).multiplyScalar(1/dt).applyQuaternion(inverse)
      velocity.copy(speed)
      const change=clamp(pitch-lastPitch,-.19,.19)
      lastPitch=pitch
      // Wet earth holds a steeper face. Release gradually as the shell tips.
      slump+=(slope-slump)*(1-Math.exp(-dt*(6-2*wet)))
      // First free-surface mode of a shallow moving basin; acceleration
      // excites the two axes and viscous damping settles them when held.
      velX+=change*1.35+(f-previous)*1.3
      for(let i=0;i<4;i++){
        // A shorter trough has a faster natural slosh period.
        const h=dt*.25/sqrt(scale)
        velX+=(-32*heave-3.1*velX+clamp(accel.x,-8,8)*.49)*h
        velZ+=(-37*cross-3.7*velZ+clamp(accel.z,-8,8)*.41)*h
        heave=clamp(heave+velX*h,-.15,.15)
        cross=clamp(cross+velZ*h,-.15,.15)
      }
    }
    last.copy(origin);clock+=dt
    const pouring=f<previous-.0001
    previous=f
    const angle=fluid?clamp(pitch+heave,-.91,1.04):slump
    const nx=sin(angle),ny=cos(angle)
    const level=cut.level(angle,fluid?f*.9:f*.96)
    const height=fluid?0:(.15+.245*ramp((f-.28)/.72))*(1-.46*abs(slump))
    const offset=fluid?0:clamp(.19*slump+(pouring?.1:0),-.23,.24)
    const width=fluid?.635:.635*ramp(f*9)
    const sway=min(1,abs(velX)+abs(velZ)+abs(heave)+abs(cross))
    const detail=Math.cbrt(f)
    water.uniforms.time.value=clock
    water.uniforms.energy.value=sway
    mesh.material=fluid?water:soil
    mesh.renderOrder=fluid?5:0
    mesh.castShadow=!fluid
    if(!fluid){
      soil.color.setHex(soilColor)
      soil.color.r*=neutral.r/reference.r
      soil.color.g*=neutral.g/reference.g
      soil.color.b*=neutral.b/reference.b
    }
    soil.roughness=.93-.55*wet
    for(let j=0;j<=rows;j++){
      const v=j/rows,z=(2*v-1)*width
      cut.chord(level-z*(roll+(fluid?cross:.06*cross)))
      for(let i=0;i<=columns;i++){
        const k=j*stride+i,u=i/columns
        const apron=max(0,16*u*(1-u)*v*(1-v))
        let rise
        if(fluid){
          const ripple=sin(u*8+clock*5.4)*cos(v*5-clock*3.1)+.46*sin(u*17+v*19+clock*7.6)
          rise=ripple*(.007+.015*sway)*sqrt(apron)*detail
        }else{
          const core=max(0,1-2.27*(u-.5-offset)**2-1.11*(v-.52)**2)
          rise=detail*Math.pow(apron,.53)*(height*core+relief[k])
          const light=tone[k]*(.57+.56*sqrt(apron))*(1-.49*wet)
          color.setXYZ(k,light,light,light)
        }
        const x=cut.x+u*cut.dx-nx*rise,y=cut.y+u*cut.dy-ny*rise
        position.setXYZ(k,x,y,z)
        if(fluid)uv.setXY(k,u,v)
        else uv.setXY(k,x*.6+.32,z*.6+.46)
      }
    }
    position.needsUpdate=uv.needsUpdate=true
    if(!fluid)color.needsUpdate=true
    geometry.computeVertexNormals()
    stones(geometry,fluid?0:f,wet)
  }
}
