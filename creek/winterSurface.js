import * as T from 'three'
import {floeLimit} from './floes.js'

// The water shader interpolates measured damage. Cell edges in this small
// distorted Voronoi pattern are only visible close to actual fractures.
export const iceSurface=`
  if(turbidity.z>.001){
    vec3 crystal=texture2D(normalTex,uv*.45).xyz;
    float mist=texture2D(siltTex,uv*.21).r;
    float rim=smoothstep(.04,.31,abs(crystal.x-crystal.y));
    float skin=smoothstep(.02,.81,turbidity.z+.57*(mist-.19));
    float thick=smoothstep(.008,.165,sheet.x);
    float stress=sheet.y;
    vec3 glaze=mix(vec3(.067,.20,.27),vec3(.53,.73,.81),clamp(.05+.35*thick+mist+rim*.36,0.,1.));
    glaze=mix(glaze,vec3(.69,.82,.92)*(.8+.55*mist),
      powder*smoothstep(.02,.1,sheet.x)*(1.-stress)*.94);
    glaze*=radiance;
    glaze+=sky*(.18-.12*powder);
    if(stress>.025){
      vec2 p=uv*vec2(1.37,2.38)+.052*crystal.xy;
      p+=.22*sin(p.yx*2.4)+.065*sin(p.yx*6.2);
      p.x+=.59*p.y;
      vec2 grid=floor(p),q=fract(p);
      float first=10.,second=10.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 shift=vec2(float(x),float(y));
        vec2 delta=shift+drop(grid+shift).xy-q;
        float d=dot(delta,delta);
        second=min(second,max(d,first));
        first=min(first,d);
      }
      float dist=sqrt(second)-sqrt(first);
      float crack=smoothstep(.07,.55,stress+.12*sin(uv.y*8.+uv.x*5.));
      float width=.01+.039*stress;
      float aa=clamp(fwidth(dist)*.64,.01,.17);
      glaze=mix(glaze,vec3(.90,.98,1.),crack*(1.-smoothstep(width,width+aa+.06,dist)));
      glaze=mix(glaze,vec3(.024,.095,.13),crack*(1.-smoothstep(.0,width+aa,dist)));
    }
    tone=mix(tone,glaze,skin*.97);
    alpha=mix(alpha,.96,skin);
  }`

export function makeFloatingIce(scene,sim){
  const geom=new T.CylinderGeometry(.89,1,1,6)
  const pos=geom.attributes.position,colors=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i)
    pos.setXYZ(i,x*(1+.37*z)+.27*z,y,z*(.75+.28*x))
    colors.push(...(y>0?[.69,.86,.92]:[.12,.34,.45]))
  }
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mat=new T.MeshStandardMaterial({roughness:.36,flatShading:true,vertexColors:true})
  const chunks=new T.InstancedMesh(geom,mat,floeLimit)
  chunks.name='Broken ice'
  chunks.frustumCulled=false
  chunks.receiveShadow=true
  chunks.count=0
  scene.add(chunks)
  const dummy=new T.Object3D()
  return ()=>{
    chunks.count=0
    for(const p of sim.floes){
      dummy.position.set(p.x,p.y+.014,p.z)
      dummy.rotation.set(.24*p.vy,p.angle,p.vy*.35,'YXZ')
      const cut=Math.sin(128*p.r)
      dummy.scale.set(p.r*(1.1+.38*cut),Math.max(.014,p.t*.45),p.r*(1.-.23*cut))
      dummy.updateMatrix()
      chunks.setMatrixAt(chunks.count++,dummy.matrix)
    }
    if(chunks.count)chunks.instanceMatrix.needsUpdate=true
  }
}
