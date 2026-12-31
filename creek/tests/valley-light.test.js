import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {daylightAt,valleyLight,makeContacts} from '../valleyLight.js'
import {atmosphere,surfaceAir} from '../atmosphere.js'
import {presets} from '../graphics.js'
import {surfaceLayer} from '../waterline.js'
import {Hydro,N} from '../hydro.js'

import {solarAt,dialSeconds} from '../daylight.js'

const sky=(hour,time)=>solarAt(time,dialSeconds(hour)-time)
test('light follows the saved dashboard clock, with a lower winter sun and continuous dusk',()=>{
  const midsummer=30*60,midwinter=70*60
  const arc=(hour,time=midsummer,override=false)=>daylightAt(sky(hour,time),override)
  assert.equal(arc(9).hour,9)
  assert.ok(arc(7).warmth>arc(12).warmth)
  assert.ok(arc(8).x>0&&arc(16).x<0)
  assert.ok(arc(12,midwinter).y<arc(12,midsummer).y)
  const at=t=>daylightAt(solarAt(midsummer+t,dialSeconds(18)-midsummer))
  assert.ok(Math.abs(at(89.98).day-at(90.02).day)<.002)
  assert.ok(at(90).power<.001)
  assert.ok(arc(1).moon&&!arc(1,midsummer,true).moon)
  assert.equal(arc(1,midsummer,true).hour,1)
  assert.equal(arc(1,midsummer,true).day,1)
})

test('localized contacts follow loose timber and release the ground when lifted',()=>{
  const mask=makeContacts({ground:()=>0})
  const log={state:'loose',a:new T.Vector3(-3,.26,0),b:new T.Vector3(3,.26,0),length:6,radius:.26}
  const timber={byId:new Map([['log',log]])}
  const stones=[{sx:.4,sz:.3,sy:.2,x:12,z:0,y:.2,offset:0}]
  for(const p of Object.values(presets)){
    mask.configure(p)
    log.a.y=log.b.y=.26
    const map=mask.update(0,timber,stones)
    const n=p.contacts,centre=n*(n/2)+n/2
    assert.equal(map.image.width,n)
    assert.ok(map.image.data[centre]>125)
    assert.ok(map.image.data[centre+Math.round(12*n/104)]>80)
    log.a.y=log.b.y=2
    assert.equal(mask.update(1,timber,stones),map)
    assert.equal(map.image.data[centre],0)
  }
})

test('dry wind, sheltered soil, recovered banks and open water produce distinct effects',()=>{
  const h={logged:true,climate:{},original:[0],bed:[0],wet:[0],water:[0],initialWater:[0],ice:[0],
    frozen:[0],recovery:[0],woodland:{shade:[0]}}
  assert.ok(surfaceAir(h,0)<0)
  h.woodland.shade[0]=1
  assert.ok(surfaceAir(h,0)===0)
  h.woodland.shade[0]=0
  h.climate.active=true
  assert.equal(surfaceAir(h,0),0)
  h.climate.active=false
  h.frozen[0]=1
  assert.equal(surfaceAir(h,0),0)
  h.frozen[0]=0
  h.wet[0]=.95
  const bare=surfaceAir(h,0)
  h.recovery[0]=.85
  assert.ok(surfaceAir(h,0)>bare)
  h.water[0]=.32
  const pond=surfaceAir(h,0)
  h.initialWater[0]=.32
  assert.ok(pond>surfaceAir(h,0))
  h.ice[0]=1
  assert.equal(surfaceAir(h,0),0)
})

test('lighting, work lamps and mist switch live without touching the saved simulation',()=>{
  const sim=new Hydro('expert',{layers:true})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  scene.fog=new T.FogExp2()
  const sun=new T.DirectionalLight(),ambient=new T.HemisphereLight()
  const light=valleyLight(scene,sim,sun,ambient),clock={value:0}
  const air=atmosphere(scene,sim,clock,light)
  const timber={byId:new Map()},op={scale:1,compact:false,root:new T.Group(),house:new T.Group(),tip:new T.Group()}
  op.root.add(op.house);op.house.add(op.tip);op.tip.position.set(6,1,0)
  const state=sim.weatherState(),bed=sim.bed.slice(),water=sim.water.slice()
  const lamp=scene.children.find(o=>o.isSpotLight)
  function frame(hour,survey=false){
    clock.value+=.5
    scene.fog.density=.015
    sim.climate.solar=sky(hour,sim.climate.time)
    sim.climate.morning=sim.climate.solar.morning
    light.update(clock.value,op,timber,[],survey)
    air.update(camera,survey)
    for(const v of [sun.color,ambient.color,scene.fog.color,light.uniforms.horizon.value,light.uniforms.zenith.value]){
      assert.ok(v.toArray().every(n=>Number.isFinite(n)&&n>=0))
    }
  }
  for(const p of Object.values(presets)){
    light.configure(p);air.setGraphics(p)
    frame(9)
    assert.ok(!lamp.visible&&air.fog.visible)
    const mist=air.fog.material.uniforms.mist
    assert.ok(mist.value>0)
    frame(13)
    assert.equal(mist.value,0)
    frame(9)
    const count=air.fog.geometry.instanceCount
    assert.ok(count>0&&count<=air.fog.geometry.attributes.source.count)
    frame(9,true)
    assert.ok(!air.fog.visible)
    for(let i=0;i<24*4;i++)frame(i/4)
    assert.ok(lamp.visible&&!lamp.castShadow)
    const x=lamp.target.position.x
    op.house.rotation.y+=Math.PI
    frame(2)
    assert.ok(x*lamp.target.position.x<0)
    light.daylight=true;frame(2)
    assert.ok(!lamp.visible)
    light.daylight=false
    op.compact=true;op.scale=.635;op.root.scale.setScalar(op.scale)
    frame(1)
    assert.ok(lamp.visible&&lamp.distance<12)
  }
  assert.deepEqual(sim.weatherState(),state)
  assert.deepEqual(sim.bed,bed)
  assert.deepEqual(sim.water,water)
  assert.equal(sim.bed.length,N*N)
  sim.climate.snow=sim.climate.blizzard=1
  for(const p of Object.values(presets)){
    air.setGraphics(p);frame(10)
    assert.equal(air.snow.geometry.drawRange.count,11200*p.particles)
    assert.ok(!air.fog.visible)
  }
})

test('leaf mats follow the sloping water, avoid dry and frozen ground and stay out of mirrors',()=>{
  const sim=new Hydro('expert'),scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const clock={value:0},light=valleyLight(scene,sim,new T.DirectionalLight(),new T.HemisphereLight())
  const river=new T.PlaneGeometry((N-1)*.5,(N-1)*.5,N-1,N-1).rotateX(-Math.PI/2)
  const {position}=river.attributes
  const fluid=new T.BufferAttribute(new Float32Array(N*N*4),4)
  const silt=new T.BufferAttribute(new Float32Array(N*N*3),3)
  river.setAttribute('fluid',fluid).setAttribute('silt',silt)
  const air=atmosphere(scene,sim,clock,light,river)
  const leaves=scene.getObjectByName('Leaves caught in timber')
  assert.ok(!leaves.layers.test(camera.layers))
  camera.layers.enable(surfaceLayer)
  assert.ok(leaves.layers.test(camera.layers))
  const i=(N*N-1)/2
  sim.water[i]=.15
  sim.bed[i+1]=3
  sim.climate.seals.set(1,1)
  sim.woodFaces.set(1,{i,stride:1})
  for(const k of [i-N,i-N+1,i,i+1,i+N,i+N+1]){
    position.setY(k,.5+position.getX(k)*.3+position.getZ(k)*.1)
    fluid.setX(k,.15)
  }
  air.update(camera)
  assert.ok(leaves.visible)
  const p=leaves.geometry.attributes.position
  for(let k=0;k<leaves.geometry.drawRange.count;k++)
    assert.ok(Math.abs(p.getY(k)-(.51+.3*p.getX(k)+.1*p.getZ(k)))<1e-5)
  silt.array.fill(.5)
  clock.value++
  air.update(camera)
  assert.ok(!leaves.visible)
  silt.array.fill(0)
  fluid.array.fill(0)
  clock.value++
  air.update(camera)
  assert.ok(!leaves.visible)
})

test('canopy drips, melt and shower splashes stay local, bounded and out of survey',()=>{
  const h=new Hydro('expert'),scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const clock={value:0},light=valleyLight(scene,h,new T.DirectionalLight(),new T.HemisphereLight())
  const air=atmosphere(scene,h,clock,light)
  const water=h.water.slice()
  h.woodland={shade:new Float32Array(N*N)}
  const frame=(survey=false)=>{clock.value++;air.update(camera,survey);return air.drops.visible}
  h.climate.afterRain=1
  assert.ok(!frame())
  h.woodland.shade.fill(.8)
  for(const p of Object.values(presets)){
    air.setGraphics(p)
    assert.ok(frame())
    assert.ok(air.drops.geometry.drawRange.count<=1024*p.particles)
    assert.ok(!frame(true))
  }
  h.climate.afterRain=0
  assert.ok(!frame())
  h.climate.thaw=true;h.climate.melt=.00003
  assert.ok(frame())
  h.climate.thaw=false;h.woodland.shade.fill(0);h.rain=1
  assert.ok(frame())
  assert.deepEqual(h.water,water)
})
