import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Batch} from '../forest.js'
import {presets} from '../graphics.js'
import {sectionTimber,sectionGravel} from '../forestVisibility.js'
import {atmosphere} from '../atmosphere.js'
import {N} from '../hydro.js'

function camera(x,z=8){
  const eye=new T.PerspectiveCamera(42,1,.05,160)
  eye.position.set(x,2,z)
  eye.lookAt(x,2,0)
  eye.updateMatrixWorld()
  return eye
}

function timber(positions=[-38,0,38]){
  const parts=[],batch=new Batch(parts)
  const items=positions.map(x=>{
    const a=new T.Vector3(x,0,0),b=new T.Vector3(x,5,0),start=batch.wind.length
    batch.wood(a,b,.2,.1,new T.Color(),8)
    return {start,end:batch.wind.length,a,body:{a:a.clone()}}
  })
  const mesh=new T.Mesh(batch.build())
  const range={value:new T.Vector2(...presets.performance.woodRange)}
  sectionTimber(mesh,items,parts,range)
  const g=mesh.geometry,original=g.index
  function select(eye,shadow=false){
    if(shadow)mesh.onBeforeShadow(null,mesh,camera(0),eye)
    else mesh.onBeforeRender(null,null,eye)
    const indices=g.index
    const list=indices.array.slice(0,g.drawRange.count)
    if(shadow)mesh.onAfterShadow()
    else mesh.onAfterRender()
    assert.equal(g.index,original)
    assert.equal(g.drawRange.count,Infinity)
    return {indices,list}
  }
  return {select,items,range,original,mesh}
}

test('main, mirror and shadow cameras select separate sections without changing timber indices',()=>{
  const {select,original}=timber(),main=camera(0),mirror=camera(38),shadow=camera(-38)
  const before=original.array.slice()
  const first=select(main),version=first.indices.version
  assert.deepEqual(first.list,before.slice(48,96))
  assert.deepEqual(select(mirror).list,before.slice(96))
  assert.deepEqual(select(shadow,true).list,before.slice(0,48))
  assert.equal(select(main).indices,first.indices)
  assert.equal(first.indices.version,version)
  assert.equal(select(camera(22)).list.length,0)
  main.position.x=-38;main.updateMatrixWorld()
  assert.deepEqual(select(main).list,before.slice(0,48))
  assert.deepEqual(original.array,before)
})

test('interleaved forest sections retain the draw order of overlapping surfaces',()=>{
  const {select,original}=timber([1,-1,2,-2])
  assert.deepEqual(select(camera(0)).list,original.array)
})

test('moving timber and the original cut both remain addressable during harvest',()=>{
  const {select,items,original}=timber()
  const eye=camera(0),piece=items[0]
  piece.mobile=true
  piece.body.a.x=0
  assert.deepEqual(select(eye).list,original.array.slice(0,96))
  assert.equal(select(camera(-38)).list.length,48)
  original.array.fill(0,0,12)
  original.needsUpdate=true
  assert.deepEqual(select(eye).list,original.array.slice(0,96))
  piece.body.a.x=38
  assert.deepEqual(select(eye).list,original.array.slice(48,96))
  assert.equal(select(camera(38)).list.length,96)
})

test('ring simplification waits for the full distance band and reacts to a live graphics switch',()=>{
  const {select,range,mesh}=timber()
  const eye=camera(0,40)
  const shift=mesh.geometry.attributes.lodShift
  assert.ok(shift.array.some(x=>x!==0))
  assert.equal(select(eye).list.length,24)
  assert.equal(select(eye,true).list.length,48)
  for(const p of [presets.high,presets.cinematic,presets.performance]){
    range.value.fromArray(p.woodRange)
    assert.equal(select(eye).list.length,p===presets.performance?24:48)
    assert.equal(select(camera(0,10)).list.length,48)
  }
})

test('gravel drops only collapsed faces and carries its bounds across the valley',()=>{
  const scene=new T.Scene(),stone=new T.IcosahedronGeometry(1,0)
  const pos=stone.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    pos.setXYZ(i,x+.14*Math.cos(y*5+z),y*.9+.09*Math.sin(z*7.2),z)
  }
  const src=new T.InstancedMesh(stone,new T.MeshLambertMaterial(),2)
  const sites=[{x:0,z:0},{x:30,z:0}]
  sites.forEach(({x},i)=>{
    src.setColorAt(i,new T.Color())
    src.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,0))
  })
  scene.add(src)
  const rocks=sectionGravel(scene,src,sites,{value:new T.Vector2(20,34)})
  const mesh=scene.children[0]
  assert.equal(scene.children.length,2)
  mesh.onBeforeRender(null,null,camera(0,62))
  assert.equal(stone.drawRange.count,24)
  const v=i=>new T.Vector3().fromBufferAttribute(pos,i)
    .add(new T.Vector3().fromBufferAttribute(stone.attributes.lodShift,i))
  for(let i=0;i<60;i+=3){
    const area=new T.Triangle(v(i),v(i+1),v(i+2)).getArea()
    assert.equal(area>1e-5,i<24)
  }
  mesh.onAfterRender()
  assert.equal(stone.drawRange.count,Infinity)
  const at=new T.Vector3(41,5,-11)
  assert.ok(!mesh.boundingSphere.containsPoint(at))
  src.setMatrixAt(0,new T.Matrix4().makeTranslation(...at.toArray()))
  rocks.move(0);rocks.flush()
  assert.ok(mesh.boundingSphere.containsPoint(at))
  assert.ok(mesh.boundingBox.containsPoint(at.clone().addScalar(.5)))
  assert.deepEqual(sites,[{x:0,z:0},{x:30,z:0}])
})

test('dawn mist survives orbit zoom and live quality changes, with a clear survey and no extra water',()=>{
  const grid=()=>new Float32Array(N*N)
  const sim={climate:{morning:1,snowCover:0,afterRain:0,heat:0,temperature:9,blizzard:0,
    wind:.1,windAngle:0,seals:new Map(),film:0,snow:0},logged:false,rain:0,
    bed:grid(),water:grid(),initialWater:grid(),wet:grid(),ice:grid()}
  sim.water.fill(.25)
  const water=sim.water.slice()
  const sky={value:new T.Color()},light={wind:new T.Vector2(1,0),uniforms:{skyLight:sky,horizon:sky}}
  const eye=camera(0),clock={value:0},air=atmosphere(new T.Scene(),sim,clock,light)
  for(const p of Object.values(presets)){
    air.setGraphics(p)
    for(const y of [5,21.99,22,22.01,30,36]){
      eye.position.y=y
      clock.value+=.5
      air.update(eye,false)
      assert.ok(air.fog.visible)
      const g=air.fog.geometry
      assert.ok(g.instanceCount<=g.attributes.source.count)
      const seeds=g.attributes.patchSeed.array.slice(0,g.instanceCount)
      assert.ok(seeds.includes(0)&&seeds.some(x=>x>0))
    }
    air.update(eye,true)
    assert.equal(air.fog.visible,false)
    air.update(eye,false)
    assert.equal(air.fog.visible,true)
  }
  sim.climate.wind=1
  air.update(eye)
  assert.equal(air.fog.visible,false)
  sim.climate.wind=.1
  sim.ice.fill(1)
  clock.value+=1
  air.update(eye)
  assert.equal(air.fog.visible,false)
  assert.deepEqual(sim.water,water)
})
