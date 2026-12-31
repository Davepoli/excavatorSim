import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeTimberRenderer} from '../timberRender.js'

test('motion and decay use one shared pose in the colour and shadow passes',()=>{
  const geometry=new T.BoxGeometry()
  const source=new T.MeshLambertMaterial()
  const mesh=new T.Mesh(geometry,source)
  const renderer=makeTimberRenderer([mesh],130)
  assert.notEqual(mesh.material,source)
  const shader={...T.ShaderLib.lambert,uniforms:{}}
  mesh.material.onBeforeCompile(shader)
  const shadow={...T.ShaderLib.depth,uniforms:{}}
  mesh.customDepthMaterial.onBeforeCompile(shadow)
  const texture=shader.uniforms.timberPoses.value
  assert.equal(texture,shadow.uniforms.timberPoses.value)
  assert.match(shader.vertexShader,/objectNormal = timberRotate/)
  for(const s of [shader,shadow])assert.match(s.vertexShader,/transformed = timberRotate/)

  const V=T.Vector3,axis=new V(2,.25,-1).normalize(),a=new V(-2,1,-1)
  const body={a:new V(5,2,1),b:new V(5,2,4),woodScale:.64}
  const item={geometry,start:0,end:24,bite:1,cut:{base:18},axis,a,body}
  const slot=130,slots=geometry.attributes.timberSlot
  renderer.pose(item,slot)
  renderer.flush()
  assert.ok(slots.array.slice(0,18).every(id=>id===slot))
  assert.ok(slots.array.slice(18).every(id=>id===0))
  const version=texture.version,marked=slots.version
  const p=texture.image.data,o=16*slot
  const q=new T.Quaternion().fromArray(p,o)
  const pivot=new V().fromArray(p,o+4),anchor=new V().fromArray(p,o+8)
  const rest=new V().fromArray(p,o+12)
  const v=new V(1,2,3).sub(pivot)
  const axial=v.dot(rest)
  v.multiplyScalar(p[o+7]).addScaledVector(rest,axial*(1-p[o+7])).applyQuaternion(q).add(anchor)
  // Previous CPU transform, evaluated independently from the texture.
  const expected=new V(1,2,3).sub(a)
  const along=axis.clone().multiplyScalar(expected.dot(axis))
  expected.sub(along).multiplyScalar(.64).add(along)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(axis,new V(0,0,1))).add(body.a)
  assert.ok(expected.distanceTo(v)<1e-5)
  renderer.flush()
  assert.equal(texture.version,version)
  body.a.y+=.1
  renderer.pose(item,slot)
  renderer.flush()
  assert.equal(texture.version,version+1)
  assert.equal(slots.version,marked)
  assert.equal(geometry.attributes.position.version,0)
  assert.equal(geometry.attributes.normal.version,0)
})
