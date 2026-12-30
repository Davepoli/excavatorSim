import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {makeMachine} from '../machine.js'
import {makeThumb} from '../thumb.js'
import {makeBrush} from '../brush.js'
import {Timber} from '../timber.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

for(const compact of [false,true])test('thumb is fitted when parked and moves with the jaws on the '+(compact?'308':'330F'),()=>{
  const machine=makeMachine(compact)
  const thumb=machine.root.getObjectByName('Hydraulic thumb')
  const cylinder=machine.root.getObjectByName('Thumb cylinder')
  const parked=thumb.rotation.z
  assert.ok(thumb.visible&&cylinder.visible)
  machine.setThumb(0,true)
  const open=thumb.rotation.z
  assert.ok(open>parked)
  machine.setThumb(1,true)
  assert.ok(thumb.rotation.z>open)
  machine.setThumb(0,false)
  assert.equal(thumb.rotation.z,parked)
  assert.ok(thumb.visible&&cylinder.visible)
})

const point=new Vector3()
function rig(kind,compact=false,r=.15,offset=0){
  const op=makeMachine(compact)
  op.compact=compact
  op.root.position.y=7
  op.bucket.localToWorld(point.set(1.28,-r/op.scale,0))
  const {x,y,z}=point
  const h={ground:()=>y,depth:()=>0,setWood(logs,brush){h.waterProps=brush.length}}
  const timber=new Timber(h)
  const forest={stones:[],placeStone(){}}
  const item={x,y,z,offset:0,angle:0,sx:kind==='branch'?1:r,sy:r,sz:r}
  if(kind==='rock')forest.stones.push(item)
  if(kind==='log')timber.add({kind:'log',id:'trunk',a:[x,y,z-2+offset],b:[x,y,z+2+offset],radius:r})
  timber.brush=makeBrush(h,timber,kind==='branch'?[item]:[],()=>{})
  const thumb=makeThumb(op,h,timber,forest,()=>{})
  function step(n,turn=0){for(let i=0;i<n;i++)thumb.update(1/40,turn)}
  return {op,h,timber,item,thumb,step}
}

test('a save without thumb data loads with empty jaws and can be saved again',()=>{
  for(const missing of [undefined,null]){
    const {thumb,step}=rig('log',true)
    thumb.restore(missing)
    assert.equal(thumb.enabled,false)
    assert.equal(thumb.held,null)
    thumb.toggle()
    step(1)
    thumb.clamp()
    step(35)
    const saved=decodeSave(encodeSave(thumb.state()))
    assert.equal(saved.held.kind,'log')
  }
})

test('assisted timber closes the thumb around the log and reopens on release',()=>{
  const {op,thumb,timber}=rig('log')
  const tines=op.root.getObjectByName('Hydraulic thumb')
  const parked=tines.rotation.z
  thumb.update(.025,0,true)
  const open=tines.rotation.z
  assert.ok(open>parked)
  const log=timber.byId.get('trunk')
  assert.ok(timber.grip(log,log.a.clone().lerp(log.b,.5)))
  thumb.update(.025,0,true)
  const moving=tines.rotation.z
  assert.ok(moving>open)
  for(let i=0;i<12;i++)thumb.update(.025,0,true)
  assert.ok(tines.rotation.z>moving&&tines.rotation.z<op.bucket.rotation.z)
  timber.release()
  for(let i=0;i<12;i++)thumb.update(.025,0,true)
  assert.equal(tines.rotation.z,open)
  thumb.update(.025,0,false)
  assert.equal(tines.rotation.z,parked)
})

for(const kind of ['log','branch','rock'])test('thumb closes, saves, turns and releases a '+kind,()=>{
  const rigA=rig(kind),{op,thumb,step,timber,h}=rigA
  thumb.toggle()
  step(1)
  assert.equal(thumb.ready.kind,kind)
  thumb.clamp()
  step(30)
  assert.equal(thumb.held.kind,kind)
  assert.ok(op.root.getObjectByName('Hydraulic thumb').visible)
  op.root.position.y+=1.2
  step(20,1)
  const snap=decodeSave(encodeSave({jaw:thumb.state(),wood:timber.state(),brush:timber.brush.brushState()}))
  const b=rig(kind)
  b.op.root.position.copy(op.root.position)
  b.timber.brush.restoreBrush(snap.brush)
  b.timber.restore(snap.wood)
  b.thumb.restore(snap.jaw)
  assert.equal(b.thumb.held.kind,kind)
  assert.deepEqual(b.thumb.state(),thumb.state())
  b.step(4)
  if(kind==='log')assert.ok(b.timber.held&&b.timber.gripYaw>1.8)
  else assert.ok(b.item.held&&b.item.angle<-.3)
  b.thumb.clamp()
  b.step(50)
  assert.ok(!b.thumb.held&&!b.timber.held&&!b.item.held)
  if(kind==='rock'){
    b.timber.refreshWater()
    assert.equal(b.h.waterProps,1)
  }
  assert.equal(h.waterProps??0,0)
})
test('outside the jaws there is no pickup, off-centre overloads slip',()=>{
  const {op,thumb,step,timber}=rig('log',true,.24,1.8)
  op.root.position.y+=1.9
  thumb.toggle();thumb.clamp();step(40)
  assert.ok(!thumb.held)
  thumb.clamp();step(40)
  op.root.position.y-=1.9
  thumb.clamp();step(20)
  assert.ok(thumb.held)
  step(100)
  assert.equal(timber.held,null)
  assert.equal(thumb.closing,false)
})
