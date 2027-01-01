import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {N,S} from '../hydro.js'
import {presets} from '../graphics.js'
import {makeWaterView,makeViewSchedule,sceneInMotion} from '../viewPasses.js'

function look(x,y,z,toX=0,toY=0,toZ=0){
  const c=new T.PerspectiveCamera(43,16/9,.05,280)
  c.position.set(x,y,z)
  c.lookAt(toX,toY,toZ)
  c.updateMatrixWorld()
  return c
}

function pool(){
  const span=(N-1)*S
  const g=new T.PlaneGeometry(span,span,N-1,N-1).rotateX(-Math.PI/2)
  const fluid=new T.BufferAttribute(new Float32Array(N*N*4),4)
  g.setAttribute('fluid',fluid)
  g.setAttribute('sheetInfo',new T.BufferAttribute(new Float32Array(N*N*2),2))
  const original=g.index.array.slice(),view=makeWaterView(g)
  const list=()=>g.index.array.slice(0,g.drawRange.count)
  return {g,fluid,original,view,list}
}

test('single wet corner retains all adjoining shoreline triangles and clears on drainage',()=>{
  const {g,fluid,original,view,list}=pool()
  const eye=look(0,8,2),middle=(N*N-1)/2
  view.sync()
  assert.equal(view.coverage(eye),0)
  assert.equal(g.drawRange.count,0)
  fluid.setX(middle,.003)
  view.sync()
  assert.ok(view.coverage(eye)>0)
  const result=list()
  assert.equal(result.length,4*8*8*6)
  assert.equal(result.filter(v=>v===middle).length,6)
  const version=g.index.version
  view.sync()
  assert.ok(view.coverage(eye)>0)
  assert.equal(g.index.version,version)
  assert.equal(view.coverage(look(0,3,8,0,3,19)),0)
  assert.equal(g.drawRange.count,0)
  assert.ok(view.coverage(eye)>0)
  assert.deepEqual(list(),result)
  assert.equal(original.length,g.index.count)
  fluid.setX(middle,0)
  view.sync()
  assert.equal(view.coverage(eye),0)
  assert.equal(g.drawRange.count,0)
})

test('camera selection preserves original wet triangle order, vertex IDs and depth in a wide survey',()=>{
  const {g,fluid,original,view,list}=pool()
  for(let i=0;i<fluid.count;i++){
    const x=i%N,z=Math.floor(i/N)
    if(i%719===0||Math.abs(x-104-12*Math.sin(z*.09))<4)fluid.setX(i,.25)
  }
  for(const edge of [0,N-1,N*(N-1),N*N-1])fluid.setX(edge,.005)
  const untouched=fluid.array.slice()
  const wet=idx=>{
    const out=[]
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2]
      if(Math.max(fluid.getX(a),fluid.getX(b),fluid.getX(c))>=.003)out.push(a,b,c)
    }
    return out
  }
  const survey=look(0,170,.1)
  view.sync()
  assert.ok(view.coverage(survey)>0)
  assert.ok(g.drawRange.count<original.length)
  assert.deepEqual(wet(list()),wet(original))
  assert.deepEqual(fluid.array,untouched)
  for(let i=0;i<fluid.count;i++)fluid.setX(i,.1)
  view.sync()
  assert.ok(view.coverage(survey)>0)
  assert.deepEqual(list(),original)
})

test('ice and displaced bank vertices are included, even on a newly exposed hillside',()=>{
  const {g,fluid,view}=pool()
  const i=24*N+8,x=g.attributes.position.getX(i),z=g.attributes.position.getZ(i)
  const eye=look(x,4,z+1.5,x,4,z)
  eye.fov=2
  eye.updateProjectionMatrix()
  fluid.setX(i,.02)
  view.sync()
  assert.equal(view.coverage(eye),0)
  g.attributes.position.setY(i,3.98)
  g.attributes.sheetInfo.setX(i,.4)
  view.sync()
  assert.ok(view.coverage(eye)>0)
  g.attributes.sheetInfo.setX(i,0)
  g.attributes.position.setY(i,2)
  g.attributes.position.setY(i+1,4.2)
  view.sync()
  assert.ok(view.coverage(eye)>0)
})

function schedule(preset){
  const shadow={needsUpdate:true}
  const schedule=makeViewSchedule(shadow)
  schedule.configure(preset)
  const camera=look(0,4,10),sun=new T.Vector3(0,1,0)
  let time=0
  function draw(area,opts={}){
    const mirror=schedule.plan(camera,area,{now:time,sun,survey:false,lightning:0,...opts})
    const update=shadow.needsUpdate
    shadow.needsUpdate=false
    time+=16
    return {mirror,shadow:update}
  }
  return {draw,camera,sun,schedule}
}

test('mirror sleeps on dry land and refreshes immediately on water return, survey, resize and preset changes',()=>{
  const {camera,draw,schedule:controller}=schedule(presets.performance)
  assert.deepEqual(draw(0),{shadow:true,mirror:false})
  for(const preset of Object.values(presets)){
    controller.configure(preset)
    assert.deepEqual(draw(.25),{shadow:true,mirror:true})
    assert.equal(draw(.25).mirror,false)
    assert.equal(draw(0,{refresh:true}).mirror,false)
    assert.equal(draw(.01).mirror,true)
    assert.equal(draw(.01,{survey:true}).mirror,true)
    assert.equal(draw(.01).mirror,true)
    camera.aspect+=.2
    camera.updateProjectionMatrix()
    assert.equal(draw(.01).mirror,true)
    assert.equal(draw(.01,{refresh:true}).mirror,true)
    camera.position.x+=2
    assert.equal(draw(.01).mirror,true)
  }
})

test('small distant reflections coast only in a still view, keeping the active preset budget',()=>{
  for(const p of Object.values(presets)){
    const n=p.reflectionFrames
    const {draw}=schedule(p)
    assert.equal(draw(.01).mirror,true)
    for(let i=1;i<2*n;i++)assert.equal(draw(i%2 ? .02 : .07).mirror,false)
    assert.equal(draw(.01).mirror,true)
    for(let i=1;i<n;i++)assert.equal(draw(.01).mirror,false)
    assert.equal(draw(.3).mirror,true)
    for(let i=1;i<n;i++)assert.equal(draw(.01).mirror,false)
    assert.equal(draw(.01,{active:true}).mirror,true)
    assert.equal(draw(.01,{lightning:1}).mirror,true)
    assert.equal(draw(.01,{now:900}).shadow,true)
  }
})

test('quiet shadows reuse the map, rapid changes wake it, and laptop mirror and shadow draws are staggered',()=>{
  for(const p of Object.values(presets)){
    const {draw,sun}=schedule(p)
    assert.equal(draw(0).shadow,true)
    for(let i=1;i<2*p.shadowFrames;i++)assert.equal(draw(0).shadow,false)
    assert.equal(draw(0).shadow,true)
    sun.x+=.1
    assert.equal(draw(0).shadow,true)
    assert.equal(draw(0,{lightning:.3}).shadow,true)
    const active=schedule(p).draw
    const busy=Array.from({length:25},()=>active(.4,{active:true}))
    assert.equal(busy.filter(f=>f.mirror).length,1+24/p.reflectionFrames)
    if(p===presets.performance){
      assert.ok(busy.slice(1).every(f=>!f.shadow||!f.mirror))
      assert.ok(busy.filter(f=>f.shadow).length>=12)
    }else assert.ok(busy.every(f=>f.shadow))
  }
})

test('active machine, blade, falling wood, wind and storms protect the working refresh rate',()=>{
  const op={motion:{}},timber={dynamic:new Set()},climate={wind:.15}
  const check=()=>sceneInMotion(op,timber,climate,false)
  assert.equal(check(),false)
  op.active=true
  assert.ok(check())
  op.active=false
  op.motion.blade=.2
  assert.ok(check())
  op.motion.blade=0
  timber.dynamic.add({state:'falling'})
  assert.ok(check())
  timber.dynamic.clear()
  climate.wind=.48
  assert.ok(check())
  climate.wind=0;climate.storm=1
  assert.ok(check())
})

test('the same small pool uses close detail at the bank and slower refresh across the valley',()=>{
  const {g,fluid,view}=pool()
  for(let j=100;j<110;j++)for(let k=100;k<110;k++)fluid.setX(j*N+k,.2)
  view.sync()
  const across=look(0,7,32),near=look(0,3,5)
  const farArea=view.coverage(across)
  assert.ok(farArea>0&&farArea<.05)
  const count=g.drawRange.count
  const nearArea=view.coverage(near)
  assert.ok(nearArea>.10)
  assert.equal(g.drawRange.count,count)
  const {draw,camera}=schedule(presets.high)
  camera.copy(across)
  assert.ok(draw(farArea).mirror)
  for(let i=0;i<4;i++)assert.equal(draw(farArea).mirror,false)
  camera.copy(near)
  assert.ok(draw(nearArea).mirror)
})

test('camera motion and elapsed time bound reflection reuse on slower hardware',()=>{
  const p=presets.performance
  const {draw,camera}=schedule(p)
  assert.ok(draw(.01).mirror)
  for(let i=1;i<=p.reflectionFrames;i++){
    camera.position.x+=.025
    assert.equal(draw(.01).mirror,i===p.reflectionFrames)
  }
  for(let i=1;i<p.reflectionFrames;i++)assert.equal(draw(.01).mirror,false)
  assert.ok(draw(.01,{now:500}).mirror)
  camera.rotateY(.25)
  assert.ok(draw(.01,{now:530}).mirror)
})
