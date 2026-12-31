import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {N,S,sample} from '../hydro.js'
import {makeTimberRenderer} from '../timberRender.js'
import {makeWaterlineClip,reflectionLevel} from '../waterline.js'

function valley(){
  const bed=new Float32Array(N*N),water=new Float32Array(N*N)
  return {bed,water,ground:(x,z)=>sample(bed,x,z),depth:(x,z)=>sample(water,x,z)}
}

test('driving across a dam blends two pond levels smoothly in either direction',()=>{
  const sim=valley(),mid=(N-1)/2
  for(let k=0;k<N*N;k++){
    const x=k%N-mid
    if(Math.abs(x)<2)continue
    sim.water[k]=.5
    sim.bed[k]=x<0?-.75:.25
  }
  const bed=sim.bed.slice(),water=sim.water.slice()
  const at=x=>reflectionLevel(sim,{x,z:.13})
  assert.ok(Math.abs(at(0)-.25)<1e-8)
  const forward=Array.from({length:1201},(_,i)=>at((i-600)/100))
  assert.ok(Math.abs(forward[0]+.25)<1e-8)
  assert.ok(Math.abs(forward.at(-1)-.75)<1e-8)
  for(let i=forward.length-1;i>0;i--){
    assert.equal(at((i-600)/100),forward[i])
    const step=forward[i]-forward[i-1]
    assert.ok(step>=-1e-8&&step<.01)
  }
  assert.deepEqual(sim.bed,bed)
  assert.deepEqual(sim.water,water)
})

test('the mirror follows a perched pond from dry ground and eases back as it drains',()=>{
  const sim=valley(),mid=(N-1)/2
  const focus={x:24,z:0}
  const k=mid*N+mid+focus.x/S
  sim.bed[k]=2
  sim.water[k]=.5
  assert.equal(reflectionLevel(sim,focus),2.5)
  let previous=0
  for(let i=0;i<=200;i++){
    sim.water[k]=i*.001
    const h=reflectionLevel(sim,focus)
    assert.ok(h>=previous&&h-previous<.04)
    if(i<=3)assert.ok(h<1e-8)
    previous=h
  }
  // An isolated pond beyond the near radius still influences the mirror.
  for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
    sim.bed[k+j*N+i]=2
    sim.water[k+j*N+i]=.5
  }
  assert.ok(Math.abs(reflectionLevel(sim,{x:30,z:0})-2.5)<1e-8)
  assert.equal(reflectionLevel(sim,{x:40,z:0}),0)
})

test('mirror sampling stays inside the valley and ignores films on high banks',()=>{
  const sim=valley()
  sim.bed.fill(-1)
  sim.water.fill(.5)
  for(const x of [-60,60])for(const z of [-60,60])
    assert.equal(reflectionLevel(sim,{x,z}),-.5)
  const mid=(N*N-1)/2
  sim.bed[mid]=6
  sim.water[mid]=.004
  assert.ok(Math.abs(reflectionLevel(sim,{x:0,z:0})+.5)<.0001)
})

function setup(){
  const span=(N-1)*S
  const river=new T.PlaneGeometry(span,span,N-1,N-1).rotateX(-Math.PI/2)
  for(const [name,n] of [['fluid',4],['sheetInfo',2],['silt',3]])
    river.setAttribute(name,new T.Float32BufferAttribute(N*N*n,n))
  const scene=new T.Scene(),target=new T.WebGLRenderTarget(320,192)
  const gl={current:null,getRenderTarget(){return this.current}}
  const land=river.clone()
  land.setAttribute('snow',new T.Float32BufferAttribute(N*N*2,2))
  const {prepare}=makeWaterlineClip(gl,target,river,land)
  function compile(mat,pass,base=T.ShaderLib.lambert){
    gl.current=pass
    const shader={...base,uniforms:{},outputColorSpace:pass?T.LinearSRGBColorSpace:T.SRGBColorSpace}
    mat.onBeforeCompile(shader,gl)
    return shader
  }
  return {scene,gl,target,attrs:river.attributes,ground:land.attributes,compile,draw:(t,h)=>prepare(scene,t,h)}
}

test('the water and the reflected object share the same offset on either side of a dam',()=>{
  const {scene,target,attrs,compile,draw}=setup()
  const log=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial())
  scene.add(log)
  const {position,fluid,silt}=attrs
  const i=(N*N-1)/2
  for(const [k,h] of [[i,-.35],[i+6,.61],[i+12,9]]){
    position.setY(k,h)
    fluid.setX(k,.32)
    silt.setZ(k,1) // hold the wave still
  }
  const before=Object.values(attrs).map(a=>a.array.slice())
  draw(0,.13)
  const shader=compile(log.material,target)
  const {waterOffset,waterline,mirrorLevel}=shader.uniforms
  assert.equal(mirrorLevel.value,.13)
  const map=waterOffset.value,shift=k=>T.DataUtils.fromHalfFloat(map.image.data[k])
  assert.equal(map.magFilter,T.LinearFilter)
  assert.equal(map.image.data.byteLength,2*N*N)
  assert.ok(Math.abs(shift(i)-.48*1.55)<.001)
  assert.ok(Math.abs(shift(i+6)+.48*1.55)<.001)
  assert.ok(Math.abs(shift(i+12))<=1.8)
  const version=map.version
  const clip=waterline.value.image.data.slice()
  draw(1,.61)
  assert.ok(Math.abs(shift(i+6))<.001)
  assert.equal(waterOffset.value,map)
  assert.equal(map.version,version+1)
  assert.deepEqual(waterline.value.image.data,clip)
  assert.deepEqual(Object.values(attrs).map(a=>a.array),before)
  assert.doesNotMatch(compile(log.material,null).vertexShader,/waterOffset/)
})

test('contact adjustment settles as water recedes and cannot wrap across valley edges',()=>{
  const {scene,target,attrs,compile,draw}=setup()
  const stone=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial())
  scene.add(stone)
  const i=2*N-1
  attrs.position.setY(i,1)
  attrs.position.setY(i-1,1)
  attrs.silt.setZ(i,1) // compare still water with the dry bank extension
  draw(0)
  const {waterOffset}=compile(stone.material,target).uniforms
  const shift=k=>T.DataUtils.fromHalfFloat(waterOffset.value.image.data[k])
  let previous=-Infinity
  for(const depth of [.2,.04,.03,.02,.01,.004,.002,0]){
    attrs.fluid.setX(i,depth)
    draw(0,.5)
    assert.ok(shift(i)>=previous)
    assert.ok(Math.abs(shift(i-1)-shift(i))<.001)
    assert.equal(shift(i+1),0)
    if(depth===.02)assert.ok(shift(i)<0&&shift(i)>-.7)
    if(depth<.003)assert.equal(shift(i),0)
    previous=shift(i)
  }
})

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
