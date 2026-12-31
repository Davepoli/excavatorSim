import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {presets} from '../graphics.js'
import {causticMap,causticLight,makeUnderwater} from '../underwater.js'

const noon=Object.freeze({solar:{day:1,elevation:.91},cloud:0,approach:0,storm:0,blizzard:0})

test('the sunlight tile is stable across reloads, single-channel and filtered at distance',()=>{
  const map=causticMap()
  assert.equal(map.format,T.RedFormat)
  assert.equal(map.image.data.length,256*256)
  assert.equal(map.wrapS,T.RepeatWrapping)
  assert.equal(map.wrapT,T.RepeatWrapping)
  assert.equal(map.generateMipmaps,true)
  assert.equal(map.minFilter,T.LinearMipmapLinearFilter)
  assert.ok(map.image.data.some(x=>x>200)&&map.image.data.some(x=>x<5))
  assert.deepEqual(map.image.data,causticMap().image.data)
})

test('sunlight fades with cloud and low sun and stays off in storms, darkness and survey',()=>{
  const strength=options=>causticLight({...noon,...options},false)
  assert.equal(strength(),1)
  for(const options of [{solar:{day:1,elevation:.38}},{cloud:.52}]){
    assert.ok(strength(options)>0&&strength(options)<1)
  }
  for(const options of [{solar:{day:0,elevation:.9}},{cloud:.9},{storm:.4},{blizzard:.1}]){
    assert.equal(strength(options),0)
  }
  assert.equal(causticLight(noon,true),0)
})

function setup(error=0){
  const sun=new T.DirectionalLight()
  sun.shadow.map=new T.WebGLRenderTarget(1024,1024)
  const camera=new T.PerspectiveCamera(43,1.8,.065,340)
  const water=makeUnderwater(sun),u=water.uniforms
  const copies=[],size=new T.Vector2(1280,720)
  let target=null
  const gl={
    READ_FRAMEBUFFER:36008,COLOR_BUFFER_BIT:16384,DEPTH_BUFFER_BIT:256,NEAREST:9728,NO_ERROR:0,
    bindFramebuffer(slot,src){assert.equal(slot,this.READ_FRAMEBUFFER);assert.equal(src,null)},
    blitFramebuffer(...args){
      const [w,h]=size.toArray()
      assert.deepEqual(args,[0,0,w,h,0,0,w,h,this.COLOR_BUFFER_BIT|this.DEPTH_BUFFER_BIT,this.NEAREST])
      assert.equal(target.width,w)
      assert.equal(target.height,h)
      copies.push(target)
    },
    getError:()=>error
  }
  const renderer={
    getRenderTarget:()=>target,setRenderTarget:t=>{target=t},
    getDrawingBufferSize:v=>v.copy(size),getContext:()=>gl
  }
  function frame(survey=false){
    const previous=target
    water.update(noon,survey)
    water.capture(renderer,null,camera)
    assert.equal(target,previous)
  }
  return {water,frame,camera,u,copies,size,sun,renderer}
}

test('Performance skips capture, survey leaves the bed alone and offscreen passes never sample themselves',()=>{
  const {water,u,frame,copies,sun,renderer}=setup()
  water.configure(presets.performance)
  frame()
  assert.ok(u.bedWarp.value&&!u.useScene.value&&u.poolLight.value>0)
  assert.equal(u.sunDepth.value,sun.shadow.map.texture)
  sun.shadow.map=null
  frame()
  assert.equal(u.poolLight.value,0)
  for(const p of Object.values(presets)){
    water.configure(p)
    frame(true)
    assert.ok(!u.optics.value&&!u.useScene.value&&!u.bedWarp.value&&!u.poolLight.value)
  }
  renderer.setRenderTarget(new T.WebGLRenderTarget(160,96))
  frame()
  assert.equal(copies.length,0)
  assert.equal(u.underColor.value,null)
  assert.equal(u.underDepth.value,null)
})

test('High and Cinematic reuse one target, follow canvas and lens changes and release it on Performance',()=>{
  const {water,u,frame,camera,copies,size}=setup()
  water.configure(presets.high)
  frame()
  const [target]=copies
  assert.ok(u.useScene.value&&!u.bedWarp.value)
  assert.equal(u.underColor.value,target.texture)
  assert.equal(u.underDepth.value,target.depthTexture)
  assert.equal(target.texture.format,T.RGBFormat)
  assert.equal(target.depthTexture.format,T.DepthStencilFormat)
  frame(true)
  assert.ok(!u.useScene.value)
  size.set(900,510)
  camera.fov=73
  camera.updateProjectionMatrix()
  water.configure(presets.cinematic)
  frame()
  assert.equal(copies.length,2)
  assert.equal(copies[1],target)
  assert.equal(u.lensScale.value.y,camera.projectionMatrix.elements[5])
  let disposed=false
  target.addEventListener('dispose',()=>{disposed=true})
  water.configure(presets.performance)
  frame()
  assert.ok(disposed&&u.bedWarp.value&&!u.useScene.value)
  assert.equal(u.underColor.value,null)
  assert.equal(u.underDepth.value,null)
  assert.equal(copies.length,2)
})

test('an incompatible canvas falls back once and keeps the original framebuffer active',()=>{
  const {water,u,frame,copies}=setup(1282)
  water.configure(presets.high)
  frame()
  water.configure(presets.cinematic)
  frame()
  assert.ok(!u.useScene.value&&u.bedWarp.value)
  assert.equal(u.underColor.value,null)
  assert.equal(u.underDepth.value,null)
  assert.equal(copies.length,1)
})
