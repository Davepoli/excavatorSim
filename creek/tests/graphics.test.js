import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {presets,readGraphics,storeGraphics,setRenderDetail} from '../graphics.js'
import {baseRatio,makePerformancePanel,resolutionControl} from '../performance.js'

const gl=name=>({
  getExtension:()=>({UNMASKED_RENDERER_WEBGL:1}),
  getParameter:()=>name
})

test('Intel UHD starts on Performance, then a local choice takes precedence',()=>{
  const laptop=gl('ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)')
  const store=new Map([['blackpine.save','untouched']])
  const host={localStorage:{getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v)}}
  const defaults=readGraphics(laptop,host)
  assert.deepEqual(defaults,{preset:'performance',adaptive:true,vignette:false,daylight:false,sunbeams:true})
  // Existing graphics preferences predate daylight and sunbeams.
  storeGraphics({preset:'high',adaptive:false,vignette:true},host)
  assert.deepEqual(readGraphics(laptop,host),{preset:'high',adaptive:false,vignette:true,daylight:false,sunbeams:true})
  const choice={preset:'cinematic',adaptive:false,vignette:true,daylight:true,sunbeams:false}
  assert.equal(storeGraphics(choice,host),true)
  assert.deepEqual(readGraphics(laptop,host),choice)
  assert.equal(store.get('blackpine.save'),'untouched')
  assert.equal(store.size,2)
  assert.ok(!JSON.stringify([...store]).includes('Intel'))
  assert.equal(readGraphics(laptop,{localStorage:{getItem:()=>'{broken'}}).preset,'performance')
  assert.deepEqual(readGraphics(laptop,{localStorage:{getItem:()=>'{"preset":"constructor","adaptive":2,"vignette":"false"}'}}),defaults)
})

test('masked hardware and unavailable storage allow play with safe defaults',()=>{
  const host={get localStorage(){throw new Error('Storage disabled')}}
  assert.equal(readGraphics({getExtension:()=>null},host).preset,'high')
  assert.equal(readGraphics(gl('Intel HD Graphics 630'),host).preset,'performance')
  assert.equal(readGraphics(gl('NVIDIA GeForce'),host).preset,'high')
  assert.equal(storeGraphics({preset:'high'},host),false)
})

test('Performance caps 1080p at 720p and gives 30–40 FPS hardware a different target',()=>{
  const perf=presets.performance
  const ratio=baseRatio(1920,1080,1,perf)
  assert.equal(1920*ratio,1280)
  assert.equal(1080*ratio,720)
  assert.equal(baseRatio(1280,720,2,perf),1)
  assert.equal(baseRatio(960,540,1,perf),1)
  assert.equal(baseRatio(1280,720,2,presets.cinematic),2)
  const c=resolutionControl(perf)
  for(let i=0;i<8;i++)c.sample(1000/36,8)
  assert.equal(c.scale,1)
  for(let i=0;i<2;i++)c.sample(1000/27,8)
  assert.equal(c.scale,.92)
  for(let i=0;i<8;i++)c.sample(1000/45,8)
  assert.equal(c.scale,1)
})

test('automatic resolution recovers full detail on preset change or fixed selection',()=>{
  const panel={querySelector:()=>({})}
  const p=makePerformancePanel(panel,{},'')
  const slow=()=>{for(let i=0;i<80;i++)p.record(40,5,0,0)}
  slow()
  assert.ok(p.scale<1)
  p.configure(presets.performance,true)
  assert.equal(p.scale,1)
  slow()
  assert.ok(p.scale<1)
  p.configure(presets.performance,false)
  slow()
  assert.equal(p.scale,1)
  const locked=makePerformancePanel(panel,{},'?fixed')
  locked.configure(presets.cinematic,true)
  for(let i=0;i<80;i++)locked.record(40,5,0,0)
  assert.equal(locked.scale,1)
})

test('live switches reuse existing reflection and shadow textures and only change drawn precipitation',()=>{
  const shadow=new T.DirectionalLight().shadow
  shadow.map=new T.WebGLRenderTarget(2048,2048)
  const mirror=new T.WebGLRenderTarget(640,384)
  const depth=shadow.map.texture,env=mirror.texture
  const particles=n=>new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(n*3,3))
  const rain=particles(5600),snow=particles(11200)
  for(const [tier,size,width,rainCount] of [
    ['performance',1024,320,2800],['cinematic',3072,960,5600],['high',2048,640,5600]
  ]){
    const p=presets[tier]
    shadow.needsUpdate=false
    setRenderDetail(p,shadow,mirror,rain,snow,4096)
    assert.equal(shadow.mapSize.x,size)
    assert.equal(shadow.map.width,size)
    assert.equal(shadow.map.height,size)
    assert.equal(shadow.autoUpdate,tier!=='performance')
    assert.ok(shadow.needsUpdate)
    assert.equal(shadow.map.texture,depth)
    assert.equal(mirror.width,width)
    assert.equal(mirror.height,width*3/5)
    assert.equal(mirror.texture,env)
    assert.equal(rain.drawRange.count,rainCount)
    assert.equal(snow.drawRange.count,rainCount*2)
    assert.equal(snow.attributes.position.count,11200)
  }
  setRenderDetail(presets.cinematic,shadow,mirror,rain,snow,2048)
  assert.equal(shadow.map.width,2048)
  assert.equal(shadow.mapSize.x,2048)
})
