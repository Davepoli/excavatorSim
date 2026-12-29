import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {makeMachine} from '../machine.js'
import {Timber} from '../timber.js'
import {BucketContact} from '../bucketContact.js'
import {makeWoodTools} from '../woodTools.js'
import {operator} from '../operator.js'
import {Hydro} from '../hydro.js'

function sweep({root,boom,stick,bucket,tip},fps,rate){
  const timber=new Timber({ground:()=>0,depth:()=>0})
  const radius=.19,y=.87*radius
  const log=timber.add({kind:'log',id:'trunk',a:[0,y,-2],b:[0,y,2],radius})
  // Align the cutting edge with the log's axis, then advance at 1.5 m/s.
  boom.rotation.z=.2
  stick.rotation.z=-1.35
  bucket.rotation.z=1.15
  const tooth=new Vector3()
  root.position.set(0,0,0)
  tip.getWorldPosition(tooth)
  root.position.set(-1.1,y,0).sub(tooth)
  const contact=new BucketContact(bucket)
  const stride=1.5/fps
  let first,center
  for(let i=0;i<2*fps;i++){
    root.position.x+=stride
    tip.getWorldPosition(tooth)
    contact.move(bucket)
    timber.step(rate/fps,contact)
    center=(log.a.x+log.b.x)/2
    if(center>.0001)first??=tooth.x
    assert.ok(center>=tooth.x+radius-.01,'teeth crossed into the log')
    assert.ok(Math.abs(log.a.distanceTo(log.b)-4)<1e-5)
  }
  assert.ok(first>=-radius-.01&&first<=-radius+stride+.01,'contact missed the tooth edge')
  assert.ok(Math.abs(center-tooth.x-radius)<.02,'log escaped the pushing teeth')
  return center
}

for(const compact of [false,true])test(`${compact?'308':'330F'} teeth keep a crosswise log ahead at different frame rates`,()=>{
  const machine=makeMachine(compact)
  const baseline=sweep(machine,60,1)
  for(const [fps,rate] of [[18,1],[18,2],[60,2]]){
    assert.ok(Math.abs(sweep(machine,fps,rate)-baseline)<.01)
  }
})

test('a fast side sweep pushes the log with the cheek and backing off does not pull it',()=>{
  const {root,boom,stick,bucket}=makeMachine(true)
  const timber=new Timber({ground:()=>0,depth:()=>0})
  const radius=.19,y=.87*radius
  const log=timber.add({kind:'log',id:'trunk',a:[-2,y,0],b:[2,y,0],radius})
  boom.rotation.z=stick.rotation.z=bucket.rotation.z=0
  const cheek=()=>bucket.localToWorld(new Vector3(.47,.47,.7))
  const start=cheek()
  root.position.set(0,y,-.55).sub(start)
  const contact=new BucketContact(bucket)
  function shift(dz){
    root.position.z+=dz
    contact.move(bucket)
    timber.step(1/18,contact)
  }
  for(let i=0;i<4;i++){
    shift(.44)
    assert.ok(Math.min(log.a.z,log.b.z)>=cheek().z+radius-.01)
    assert.ok(Math.max(log.a.y,log.b.y)<y+.03)
  }
  const before=log.a.z
  for(let i=0;i<20;i++)shift(-.2)
  assert.ok(log.a.z>=before&&log.a.z<before+.55)
})

test('a log sliding into a parked bucket stops against the steel',()=>{
  const {root,boom,stick,bucket,tip}=makeMachine()
  const timber=new Timber({ground:()=>0,depth:()=>0})
  const radius=.19,y=.87*radius
  const log=timber.add({kind:'log',id:'trunk',a:[0,y,-2],b:[0,y,2],radius})
  boom.rotation.z=stick.rotation.z=bucket.rotation.z=0
  const start=tip.getWorldPosition(new Vector3())
  root.position.set(-.55,y,0).sub(start)
  const contact=new BucketContact(bucket)
  log.va.x=log.vb.x=-4
  for(let i=0;i<60;i++)timber.step(1/60,contact)
  assert.ok(Math.abs((log.a.x+log.b.x)/2+.55-radius)<.01)
  assert.ok(Math.abs(log.va.x)<.01&&Math.abs(log.vb.x)<.01)
  const a=log.a.clone(),b=log.b.clone()
  for(let i=0;i<30;i++)timber.step(1/60,contact)
  assert.ok(log.a.distanceTo(a)<.001&&log.b.distanceTo(b)<.001)
})

function controls(compact){
  const scene=new Scene(),h=new Hydro(),keys=new Set()
  for(const field of ['original','bed','water','wet','rutDepth','flowX','flowZ'])h[field].fill(0)
  const world={compact,disturb(){},imprint(){}}
  const timber=new Timber(h),op=operator(scene,h,world,()=>{},keys)
  // Teeth just above the bed, carrying a little soil as in normal digging.
  op.restore({...op.state(),x:0,z:0,load:.1,pose:[0,compact?.475:.4681,-1.89,-.65]})
  const wood=makeWoodTools(scene,h,timber,op,world,()=>{},keys)
  function frame(){
    const previous=op.task
    op.update(1/18)
    timber.step(2/18,wood.move(1/18,previous))
  }
  return {op,wood,timber,keys,frame}
}

for(const compact of [false,true])test(`${compact?'308':'330F'} Q and E swings pivot a log at its near end at 2×`,()=>{
  const {op,timber,keys,frame}=controls(compact)
  for(const sign of [-1,1]){
    const {x,z}=op.tip.getWorldPosition(new Vector3())
    const line=z+sign*(compact?1:1.32)
    const log=timber.add({kind:'log',id:'trunk'+sign,a:[x-.1,.17835,line],b:[x+3.1,.17835,line],radius:.205})
    keys.add(sign===1?'KeyE':'KeyQ')
    frame()
    assert.ok(Math.abs(log.a.z-line)<.001,'moved before contact')
    for(let i=0;i<6;i++)frame()
    assert.ok((log.a.z-log.b.z)*sign>.6,'the near end should pivot farther')
    const pushed=(log.a.z+log.b.z)*.5
    assert.ok((pushed-line)*sign>1)
    keys.clear()
    keys.add(sign===1?'KeyQ':'KeyE')
    for(let i=0;i<7;i++)frame()
    keys.clear()
    assert.ok(((log.a.z+log.b.z)*.5-pushed)*sign>=-.01,'bucket pulled the log back')
    assert.equal(op.load,.1)
  }
})

test('automatic digging pushes loose timber while still cutting soil',()=>{
  const {op,wood,timber,frame}=controls(false)
  op.restore({...op.state(),x:-6.8,load:0})
  wood.syncPosition()
  const log=timber.add({kind:'log',id:'trunk',a:[0,.174,-1.8],b:[0,.174,1.8],radius:.2})
  op.command(0,0)
  for(let i=0;op.task&&i<180;i++)frame()
  assert.ok(log.a.x<-1&&log.b.x<-1)
  assert.ok(op.load>1.8)
})
