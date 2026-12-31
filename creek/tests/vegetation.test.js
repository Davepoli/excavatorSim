import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {N} from '../hydro.js'
import {presets} from '../graphics.js'
import {makeTimberRenderer} from '../timberRender.js'
import {makeVegetation,reedLean} from '../vegetation.js'

const sky={day:1,moon:false}
const grid=()=>new Float32Array(N*N)
const valley=()=>({water:grid(),ice:grid(),flowX:grid(),flowZ:grid(),climate:{snowCover:0}})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`)

test('bulrushes follow both staggered flow components only in moving, open water',()=>{
  const sim=valley(),i=(N*N-1)/2
  const tilt=()=>reedLean(sim,0,0,new T.Vector2())
  sim.flowX[i-1]=.5
  sim.flowZ[i-N]=-.25
  assert.equal(tilt().length(),0)
  sim.water[i]=.2
  const bend=tilt()
  assert.ok(bend.x>0 && bend.length()<.34)
  close(bend.x,-2*bend.y)
  sim.iceActive=true
  sim.ice[i]=.2
  assert.ok(tilt().length()<bend.length() && tilt().length()>0)
  sim.ice[i]=.5
  assert.equal(tilt().length(),0)
  sim.iceActive=false
  sim.flowX[i-1]=sim.flowZ[i-N]=0
  assert.equal(tilt().length(),0)
})

test('reed roots stay fixed through a reversal, growth rebuild and reuse of the slot',()=>{
  const sim=valley(),plants=makeVegetation(sim)
  const mesh=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshLambertMaterial(),1)
  const pose=new T.Matrix4().makeRotationY(.94).scale(new T.Vector3(1,1.3,1)).setPosition(0,2,0)
  const a=mesh.instanceMatrix.array
  sim.water.fill(.3)
  sim.flowX.fill(.15)
  const before=structuredClone(sim)
  mesh.setMatrixAt(0,pose)
  plants.bind(mesh,true)
  plants.configure(presets.performance)
  const step=(t,dt)=>plants.update(t,dt,new T.Vector2(),sky)
  step(0,0)
  const start=a[4]
  assert.ok(start>0)
  close(a[6],0)
  assert.deepEqual(sim,before)
  sim.flowX.fill(-.15)
  mesh.setMatrixAt(0,pose)
  step(.13,.13)
  close(a[4],start)
  step(.26,.13)
  assert.ok(a[4]<start && a[4]>-start)
  step(.36,.1)
  assert.ok(a[4]<0)
  assert.deepEqual([...a.slice(12,15)],[0,2,0])
  mesh.setMatrixAt(0,pose.setPosition(5,2,5))
  sim.water.fill(0)
  step(.37,.01)
  assert.equal(a[4],0)
  assert.equal(a[6],0)
  close(a[5],1.3)
})

test('calm, storm, wind direction, snow and night follow weather across live preset changes',()=>{
  const sim=valley(),plants=makeVegetation(sim)
  const shader={...T.ShaderLib.lambert,uniforms:{}}
  plants.apply(shader)
  const {plantWind:{value:wind},plantAir:{value:air}}=shader.uniforms
  for(const [index,preset] of Object.values(presets).entries()){
    plants.configure(preset)
    sim.climate.snowCover=0
    plants.update(0,0,new T.Vector2(),sky)
    assert.equal(wind.z,0)
    assert.equal(air.w,index)
    plants.update(.1,.1,new T.Vector2(-.16,0),sky)
    assert.equal(wind.x,-1)
    const light=wind.z,phase=wind.w
    plants.update(.2,.1,new T.Vector2(0,1),sky)
    assert.equal(wind.y,1)
    assert.ok(wind.z>light && wind.w!==phase)
    const storm=wind.z,day=air.z
    sim.climate.snowCover=1
    plants.update(.3,.1,new T.Vector2(0,1),sky)
    assert.ok(wind.z<storm && air.z<day)
    const held=wind.w
    plants.update(.3,0,new T.Vector2(0,1),{moon:true,day:.15})
    assert.equal(wind.w,held)
    assert.equal(air.z,0)
  }
})

test('passing gusts favour crowns in a light breeze and preserve storm and snow limits',()=>{
  const sim=valley(),plants=makeVegetation(sim)
  const shader={...T.ShaderLib.lambert,uniforms:{}}
  plants.apply(shader)
  const {plantGust:{value:gust},plantWind:{value:wind}}=shader.uniforms
  for(const preset of Object.values(presets)){
    plants.configure(preset)
    const update=(speed,light=sky)=>plants.update(0,0,new T.Vector2(speed,0),light)
    sim.climate.snowCover=0
    update(0)
    assert.equal(wind.z,0)
    assert.equal(gust.z,0)
    update(.16)
    assert.ok(gust.y>gust.x && gust.x>0)
    assert.ok(gust.z>0 && gust.z*.625<.12)
    const daylight=gust.z
    update(.16,{moon:true,day:.15})
    assert.equal(gust.z,0)
    update(1)
    assert.equal(gust.x+gust.y,0)
    sim.climate.snowCover=1
    update(.16)
    assert.equal(gust.x+gust.y,0)
    assert.ok(gust.z<daylight)
  }
})

test('the canopy and shadow share one wind field after the timber pose',()=>{
  const plants=makeVegetation(valley())
  const material=new T.MeshLambertMaterial()
  material.onBeforeCompile=plants.apply
  const tree=new T.Mesh(new T.BoxGeometry(),material)
  makeTimberRenderer([tree],1)
  plants.bind(tree)
  const leaf={...T.ShaderLib.lambert,uniforms:{}},depth={...T.ShaderLib.depth,uniforms:{}}
  tree.material.onBeforeCompile(leaf)
  tree.customDepthMaterial.onBeforeCompile(depth)
  for(const key of ['plantWind','plantAir','plantGust','timberPoses']){
    assert.ok(leaf.uniforms[key])
    assert.equal(leaf.uniforms[key].value,depth.uniforms[key].value)
  }
  for(const shader of [leaf,depth]){
    const v=shader.vertexShader
    assert.ok(v.includes('transformed = timberRotate'))
    assert.ok(v.indexOf('transformed = timberRotate')<v.indexOf('vec2 plantTile'))
    assert.ok(v.indexOf('vec2 plantTile')<v.indexOf('#include <project_vertex>'))
  }
})
