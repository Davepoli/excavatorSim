import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro} from '../hydro.js'
import {Timber} from '../timber.js'
import {operator} from '../operator.js'
import {makeWoodTools} from '../woodTools.js'

const h=new Hydro()
function trial(fps,mode,kind,start=-2.9,height=.3){
  for(const name of ['original','bed','water','wet','rutDepth','flowX','flowZ'])h[name].fill(0)
  const scene=new Scene(),keys=new Set(),timber=new Timber(h)
  const world={compact:true,disturb(){},imprint(){},blocked:(x,z,r)=>timber.blocked(x,z,r)}
  const op=operator(scene,h,world,()=>{},keys)
  // Swing the bucket clear so only the front blade reaches the wood.
  op.restore({...op.state(),x:start,z:0,pose:[Math.PI/2,.83,-1.7,-.82]})
  const wood=makeWoodTools(scene,h,timber,op,world,()=>{},keys)
  const radius=.18,y=.87*radius
  const body=timber.add(kind==='log'
    ?{id:'log',kind,radius,a:[0,y,-1.5],b:[0,y,1.5]}
    :{id:'stump',kind,radius,a:[0,0,0],b:[0,height,0]})
  const step=()=>{
    const prev=op.task
    op.update(1/fps)
    timber.step(1/fps,wood.move(1/fps,prev))
  }
  op.setBlade(mode)
  for(let i=0;i<fps;i++)step()
  return {body,p:op.root.position,keys,step}
}

function advance({body,p,keys,step}){
  keys.add('KeyW')
  for(let i=0;i<360&&p.x<-.35;i++){
    step()
    if(body.state==='loose')assert.ok(Math.min(body.a.x,body.b.x)>p.x+1.6,'tracks overran the wood')
  }
  keys.clear()
  assert.ok(p.x>=-.35,'the tracks never reached the obstacle')
}

for(const [fps,mode] of [[18,1],[60,2]])test(`308 moves a log with the blade at ${fps} Hz and leaves it behind on reversal`,()=>{
  const rig=trial(fps,mode,'log')
  const {body,p,keys,step}=rig
  assert.equal(body.a.x,0)
  advance(rig)
  const pushed=Math.min(body.a.x,body.b.x)
  assert.ok(Math.abs(body.a.distanceTo(body.b)-3)<1e-5)
  keys.add('KeyS')
  for(let i=0;i<2*fps;i++)step()
  assert.ok(p.x< -1.5)
  assert.ok(Math.min(body.a.x,body.b.x)>pushed-.15)
})

test('308 in Push breaks the roots and drives the stump ahead',()=>{
  const rig=trial(30,2,'stump')
  const {body}=rig
  assert.equal(body.state,'rooted')
  advance(rig)
  assert.equal(body.state,'loose')
  assert.equal(body.cause,'Blade push')
})

test('uprooting leaves a hollow and redeposits the soil without creating fill',()=>{
  const rig=trial(30,1,'stump')
  rig.keys.add('KeyW')
  for(let i=0;i<120&&rig.body.state==='rooted';i++)rig.step()
  assert.equal(rig.body.cause,'Blade push')
  assert.ok(h.ground(0,0)<-.01)
  assert.ok(h.ground(1,0)>.005)
  assert.ok(Math.abs(h.bed.reduce((sum,y)=>sum+y,0))<.0001)
})

test('a stopped or raised blade leaves a low stump rooted',()=>{
  const parked=trial(30,2,'stump',-1.95,.16)
  assert.equal(parked.body.state,'rooted')
  parked.keys.add('KeyS')
  for(let i=0;i<30;i++)parked.step()
  assert.equal(parked.body.state,'rooted')
  const up=trial(30,0,'stump',-2.9,.16)
  advance(up)
  assert.equal(up.body.state,'rooted')
  assert.equal(up.body.strain,0)
})
