import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {foliageSamples,presets} from '../graphics.js'
import {foliageMaterial} from '../forest.js'
import {makeTimberRenderer} from '../timberRender.js'

test('Performance skips multisampling and other presets follow the actual canvas',()=>{
  const canvas=samples=>({SAMPLES:32937,getParameter(key){
    assert.equal(key,this.SAMPLES)
    return samples
  }})
  assert.equal(foliageSamples(null,presets.performance),1)
  for(const p of [presets.high,presets.cinematic]){
    for(const n of [null,0,1,2,4,8]){
      assert.equal(foliageSamples(canvas(n),p),Math.max(n,1))
    }
  }
})

test('camera fade follows live switches, reflection targets and cloned timber materials',()=>{
  // The atlas and blossom maps need a canvas when compiled in Node.
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{
    const focus={value:14,samples:4},time={value:0}
    const source=foliageMaterial(time,focus)
    const tree=new T.Mesh(new T.BoxGeometry(),source)
    makeTimberRenderer([tree],1)
    const screen={getRenderTarget:()=>null},mirror={getRenderTarget:()=>({samples:0})}
    for(const mat of [source,tree.material]){
      focus.samples=4
      mat.onBeforeRender(screen)
      const shader={...T.ShaderLib.lambert,uniforms:{}}
      mat.onBeforeCompile(shader)
      const {fadeSamples,focusDepth}=shader.uniforms
      assert.equal(focusDepth,focus)
      assert.equal(mat.alphaToCoverage,true)
      assert.equal(fadeSamples.value,4)
      const version=mat.version
      mat.onBeforeRender(mirror)
      assert.equal(fadeSamples.value,1)
      const reflection={...T.ShaderLib.lambert,uniforms:{},outputColorSpace:T.LinearSRGBColorSpace}
      mat.onBeforeCompile(reflection)
      assert.doesNotMatch(reflection.fragmentShader,/float hide=/)
      assert.match(shader.fragmentShader,/float hide=/)
      focus.value=-3 // wildlife camera
      mat.onBeforeRender(screen)
      assert.equal(fadeSamples.value,4)
      assert.equal(focusDepth.value,-3)
      assert.equal(mat.version,version)
      focus.samples=1
      mat.onBeforeRender(screen)
      assert.equal(mat.alphaToCoverage,false)
      assert.equal(fadeSamples.value,1)
      mat.onBeforeRender(screen)
      assert.equal(mat.version,version+1)
      focus.samples=2
      mat.onBeforeRender(screen)
      assert.equal(mat.alphaToCoverage,true)
      assert.equal(fadeSamples.value,2)
      assert.equal(mat.version,version+2)
    }
    const unfaded=foliageMaterial(time)
    unfaded.onBeforeRender(screen)
    assert.equal(unfaded.alphaToCoverage,false)
  }finally{
    if(old===undefined)delete globalThis.document
    else globalThis.document=old
  }
})
