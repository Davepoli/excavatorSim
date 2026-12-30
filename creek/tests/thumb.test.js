import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {makeMachine} from '../machine.js'
import {makeThumb} from '../thumb.js'
import {makeBrush} from '../brush.js'
import {Timber} from '../timber.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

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
