import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {presets} from '../graphics.js'
import {beamStrength,makeSunbeams} from '../sunbeams.js'

function setup(){
  const climate={solar:{elevation:.4,day:1},morning:.8,afterRain:0,wind:.12,cloud:0,
    approach:0,snow:0,blizzard:0,storm:0}
  const sun=new T.DirectionalLight(0xffffff,3)
  sun.shadow.map=new T.WebGLRenderTarget(2048,2048)
  const camera=new T.PerspectiveCamera()
  const beams=makeSunbeams(sun,climate,{uniforms:{sun:{value:new T.Vector3(1,1,0).normalize()}}})
  const calls=[]
  let destination=null
  const renderer={
    autoClear:true,
    getDrawingBufferSize:v=>v.set(1920,1080),
    getRenderTarget:()=>destination,
    setRenderTarget:target=>{destination=target},
    render(mesh,eye){
      assert.equal(eye,camera)
      assert.equal(this.autoClear,false)
      assert.equal(mesh.material.depthWrite,false)
      calls.push({mesh,destination})
    }
  }
  return {renderer,calls,beams,climate,sun,camera}
}

test('morning and clearing mist favour shafts, wind and cloud mute them',()=>{
  const {climate,sun}=setup()
  const strength=change=>beamStrength({...climate,...change},sun,false)
  const dry=strength({morning:0})
  assert.ok(dry>0&&dry<strength())
  assert.ok(strength({morning:0,afterRain:.9})>dry)
  assert.ok(strength({wind:.7})<strength())
  assert.ok(strength({cloud:.5})<strength())
  assert.ok(strength({solar:{elevation:.99,day:1}})<strength())
})

test('Performance, survey, night, severe weather and missing shadows skip every pass',()=>{
  const {beams,renderer,camera,climate,calls,sun}=setup()
  beams.configure(presets.performance.beamWidth)
  beams.draw(renderer,camera,false)
  beams.configure(presets.high.beamWidth)
  beams.draw(renderer,camera,true)
  for(const [key,value] of [['solar',{day:0,elevation:-.5}],['blizzard',.5],['snow',1],['storm',1],['cloud',.85]]){
    const original=climate[key]
    climate[key]=value
    beams.draw(renderer,camera,false)
    climate[key]=original
  }
  sun.shadow.map=null
  beams.draw(renderer,camera,false)
  assert.equal(calls.length,0)
})

test('light uses existing shadows, reuses small buffers, depth tests and frees resources on a preset switch',()=>{
  const {beams,renderer,camera,sun,calls}=setup()
  for(const [preset,width,height,steps] of [[presets.high,320,180,4],[presets.cinematic,560,315,10]]){
    beams.configure(preset.beamWidth)
    beams.draw(renderer,camera,false)
    assert.equal(calls.length,3)
    const [trace,soften,blend]=calls.splice(0)
    assert.equal(trace.mesh.material.uniforms.occluders.value,sun.shadow.map.texture)
    assert.equal(trace.mesh.material.defines.STEPS,steps)
    assert.equal(soften.mesh.material.uniforms.field.value,trace.destination.texture)
    assert.equal(blend.mesh.material.uniforms.field.value,soften.destination.texture)
    assert.equal(blend.destination,null)
    assert.equal(blend.mesh.geometry.instanceCount,4)
    assert.ok(blend.mesh.material.depthTest)
    assert.equal(renderer.autoClear,true)
    assert.equal(renderer.getRenderTarget(),null)
    beams.configure(preset.beamWidth)
    beams.draw(renderer,camera,false)
    let releases=0
    for(const [index,{destination}] of [trace,soften].entries()){
      assert.equal(calls[index].destination,destination)
      assert.deepEqual([destination.width,destination.height],[width,height])
      destination.addEventListener('dispose',()=>releases++)
    }
    calls.length=0
    beams.configure(0)
    beams.draw(renderer,camera,false)
    assert.equal(releases,2)
    assert.equal(calls.length,0)
  }
})

test('portrait buffers stay proportional and renderer state survives an interrupted pass',()=>{
  const {beams,renderer,camera}=setup()
  const original=new T.WebGLRenderTarget()
  renderer.setRenderTarget(original)
  renderer.getDrawingBufferSize=v=>v.set(360,640)
  renderer.render=()=>{
    const target=renderer.getRenderTarget()
    assert.deepEqual([target.width,target.height],[180,320])
    throw new Error('test interruption')
  }
  beams.configure(presets.cinematic.beamWidth)
  assert.throws(()=>beams.draw(renderer,camera,false),/test interruption/)
  assert.equal(renderer.getRenderTarget(),original)
  assert.equal(renderer.autoClear,true)
})
