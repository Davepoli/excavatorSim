import * as T from 'three'

// One palette shared by the forest batches. Four RGBA texels per moving
// piece, 64 pieces per row. Slot zero leaves static vertices on the fast path.
const declarations=`
  attribute float timberSlot;
  uniform highp sampler2D timberPoses;
  vec3 timberRotate(vec4 q, vec3 v) {
    return v + 2. * cross(q.xyz, cross(q.xyz,v) + q.w * v);
  }
`
const readPose=`
  ivec2 poseUV = ivec2((int(timberSlot) % 64) * 4, int(timberSlot) / 64);
  vec4 timberQ = vec4(0.,0.,0.,1.);
  if (timberSlot > 0.) timberQ = texelFetch(timberPoses, poseUV, 0);
`
const moveVertex=`
  if (timberSlot > 0.) {
    vec4 pivot = texelFetch(timberPoses, poseUV + ivec2(1,0), 0);
    vec3 anchor = texelFetch(timberPoses, poseUV + ivec2(2,0), 0).xyz;
    vec3 offset = transformed - pivot.xyz;
    if (pivot.w < 1.) {
      vec3 axis = texelFetch(timberPoses, poseUV + ivec2(3,0), 0).xyz;
      offset = offset * pivot.w + axis * (dot(axis,offset) * (1.-pivot.w));
    }
    transformed = timberRotate(timberQ, offset) + anchor;
  }
`

function withPoses(material,texture) {
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-timber'
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.timberPoses={value:texture}
    shader.vertexShader=declarations+shader.vertexShader
      .replace('void main() {','void main() {'+readPose)
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        if (timberSlot > 0.) objectNormal = timberRotate(timberQ, objectNormal);`)
      .replace('#include <begin_vertex>','#include <begin_vertex>'+moveVertex)
  }
  return material
}

export function makeTimberRenderer(meshes,count) {
  const rows=Math.ceil((count+1)/64)
  const data=new Float32Array(256*rows*4)
  const texture=new T.DataTexture(data,256,rows,T.RGBAFormat,T.FloatType)
  texture.needsUpdate=true
  const depth=withPoses(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),texture)
  const materials=new Map()
  for(const mesh of meshes){
    const {geometry,material}=mesh
    // Crowns and shavings elsewhere share the original material but have
    // no timber attributes. Keep the shader change local to these batches.
    if(!materials.has(material)){
      const copy=material.clone()
      copy.onBeforeRender=material.onBeforeRender
      copy.onBeforeCompile=material.onBeforeCompile
      copy.customProgramCacheKey=material.customProgramCacheKey
      materials.set(material,withPoses(copy,texture))
    }
    mesh.material=materials.get(material)
    mesh.customDepthMaterial=depth
    // Logs can be dragged completely out of their original bounding sphere.
    mesh.frustumCulled=false
    const slots=new T.Uint16BufferAttribute(geometry.attributes.position.count,1)
    geometry.setAttribute('timberSlot',slots)
  }

  const rotation=new T.Quaternion(),direction=new T.Vector3()
  let dirty=false
  function pose(item,slot){
    const {geometry,body,a,axis,start,end,bite,cut}=item
    // A beaver leaves the stump behind. Uprooted trees carry the roots.
    // Only the first move changes the vertex buffer.
    const slots=geometry.attributes.timberSlot
    if(!slots.getX(start)){
      const stop=bite?cut.base:end
      slots.array.fill(slot,start,stop)
      slots.addUpdateRange(start,stop-start)
      slots.needsUpdate=true
    }
    const offset=slot*16
    direction.subVectors(body.b,body.a).normalize()
    rotation.setFromUnitVectors(axis,direction).toArray(data,offset)
    a.toArray(data,offset+4)
    data[offset+7]=body.woodScale??1
    body.a.toArray(data,offset+8)
    axis.toArray(data,offset+12)
    dirty=true
  }
  function flush(){
    if(dirty)texture.needsUpdate=true
    dirty=false
  }
  return {pose,flush}
}
