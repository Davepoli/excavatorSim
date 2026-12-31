import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {N,S} from '../hydro.js'
import {makeTimberRenderer} from '../timberRender.js'
import {makeWaterlineClip} from '../waterline.js'

function setup(){
  const span=(N-1)*S
  const river=new T.PlaneGeometry(span,span,N-1,N-1).rotateX(-Math.PI/2)
  for(const [name,n] of [['fluid',4],['sheetInfo',2],['silt',3]])
    river.setAttribute(name,new T.Float32BufferAttribute(N*N*n,n))
  const scene=new T.Scene(),target=new T.WebGLRenderTarget(320,192)
  const gl={current:null,getRenderTarget(){return this.current}}
  const land=river.clone()
  land.setAttribute('snow',new T.Float32BufferAttribute(N*N*2,2))
  const prepare=makeWaterlineClip(gl,target,river,land)
  function compile(mat,pass,base=T.ShaderLib.lambert){
    gl.current=pass
    const shader={...base,uniforms:{},outputColorSpace:pass?T.LinearSRGBColorSpace:T.SRGBColorSpace}
    mat.onBeforeCompile(shader,gl)
    return shader
  }
  return {scene,gl,target,attrs:river.attributes,ground:land.attributes,compile,draw:t=>prepare(scene,t)}
}

test('reflection heights follow local water, ice and waves without altering the input buffers',()=>{
  const {scene,gl,target,attrs,compile,draw}=setup()
  const stone=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),1)
  scene.add(stone)
  const {position,fluid,sheetInfo,silt}=attrs
  const i=(N*N-1)/2
  position.setY(i,1)
  fluid.setX(i,.5)
  position.setY(i+1,3)
  fluid.setX(i+1,.32)
  sheetInfo.setX(i+1,.25)
  silt.setZ(i+1,1)
  fluid.setX(i+2,-.25)
  const before=Object.values(attrs).map(a=>a.array.slice())
  draw(-Math.PI/4)
  const {waterline,highestWater}=compile(stone.material,target).uniforms
  const map=waterline.value,values=map.image.data
  assert.ok(Math.abs(values[2*i]-1.009)<1e-6)
  assert.ok(Math.abs(values[2*i+2]-3.0225)<1e-6)
  assert.equal(values[2*i+5],0)
  assert.equal(highestWater.value,3.0225)
  assert.deepEqual(Object.values(attrs).map(a=>a.array),before)
  gl.current={}
  assert.ok(highestWater.value<-100)
  gl.current=target
  const version=map.version
  fluid.setX(i+1,-.2)
  position.setY(i,.25)
  draw(0)
  assert.equal(highestWater.value,.25)
  assert.equal(values[2*i],.25)
  assert.equal(values[2*i+2],0)
  assert.equal(map.version,version+1)
})

test('the mirror hides buried gravel behind dry banks and follows cuts, snow and reflooding',()=>{
  const {scene,target,attrs,ground,compile,draw}=setup()
  const stone=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial())
  scene.add(stone)
  // The river extends the neighbouring plane across this dry vertex.
  const i=1234
  attrs.position.setY(i,1)
  attrs.fluid.setX(i,-.25)
  ground.position.setY(i,.75)
  draw(0)
  const shader=compile(stone.material,target)
  assert.match(shader.fragmentShader,/p.y<max\(surface.x,surface.y\)/)
  const {waterline,highestWater}=shader.uniforms
  const heights=waterline.value.image.data
  const cutoff=()=>Math.max(heights[i*2],heights[i*2+1])
  assert.equal(cutoff(),.75)
  assert.equal(highestWater.value,.75)
  ground.position.setY(i,.25)
  ground.snow.setX(i,1)
  draw(0)
  assert.ok(Math.abs(cutoff()-.312)<1e-6)
  attrs.fluid.setX(i,.02)
  draw(0)
  assert.equal(cutoff(),1)
})

test('only reflected surfaces are cut, with moving timber, fresh instances and reused materials',()=>{
  const {scene,draw,target,compile}=setup()
  const log=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial())
  makeTimberRenderer([log],1)
  scene.add(log)
  draw(0)
  const key=log.material.customProgramCacheKey(),version=log.material.version
  const screen=compile(log.material,null)
  assert.match(screen.vertexShader,/transformed = timberRotate/)
  assert.doesNotMatch(screen.fragmentShader,/submerged/)
  const dam=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),2)
  scene.add(dam)
  for(const width of [640,960,320]){
    target.setSize(width,width*.6)
    draw(1)
    const mirror=compile(log.material,target)
    assert.match(mirror.vertexShader,/transformed = timberRotate[\s\S]+vMirrorPoint=cameraPosition/)
    assert.match(mirror.fragmentShader,/if\(submerged\(vMirrorPoint\)\)discard/)
    assert.equal(log.material.version,version)
    assert.equal(log.material.customProgramCacheKey(),key)
    const mud=compile(dam.material,target,T.ShaderLib.standard)
    assert.equal(mud.uniforms.waterline,mirror.uniforms.waterline)
    assert.equal(compile(dam.material,null,T.ShaderLib.standard).fragmentShader,T.ShaderLib.standard.fragmentShader)
  }
  const depth=compile(log.customDepthMaterial,target,T.ShaderLib.depth)
  assert.doesNotMatch(depth.fragmentShader,/submerged/)
})
