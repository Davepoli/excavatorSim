import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro, N, S, channel} from '../hydro.js'
import {operator} from '../operator.js'

// Gauge the whole cross section, including spillways. Face discharges are
// expressed per metre of width, while depth times width is wetted area.
function gauge(h,z){
  const start=Math.round(z/S+(N-1)/2)*N
  let flow=0,area=0
  for(let i=start;i<start+N;i++){
    flow+=h.flowZ[i]*S
    area+=h.water[i]*S
  }
  const x=channel(z)
  return {flow,velocity:flow/area,level:h.ground(x,z)+h.depth(x,z)}
}

test('expert pool fills from stream discharge, slows upstream flow and conserves water',()=>{
  const h=new Hydro('expert'),world={waterMode:false,disturb(){},imprint(){}}
  const op=operator(new Scene(),h,world,()=>{},new Set())
  const volume=()=>h.water.reduce((s,d)=>s+d,0)*S*S
  const initial=volume(),outlet=(N-1)*S/2
  let expected=initial
  function tick(){
    if(op.task)op.update(1/30)
    h.step(1/30)
    expected+=(h.inflow-gauge(h,outlet).flow)/30
  }
  function wait(seconds){for(let i=0;i<seconds*30;i++)tick()}
  function stroke(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;op.task && i<300;i++)tick()
    assert.equal(op.task,null)
  }
  wait(20)
  assert.equal(h.flooded(),0)
  const before=gauge(h,-5),below=gauge(h,5)
  assert.ok(Math.abs(before.flow-h.inflow)<.01)
  assert.ok(Math.abs(below.flow-h.inflow)<.01)
  for(const [i,z] of [-3.1,-5.7,-8.4,3.2,5.9].entries()){
    stroke(-2.8,z)
    stroke(i-2,0)
  }
  wait(3)
  assert.ok(gauge(h,5).flow<below.flow*.5)
  assert.ok(Math.abs(volume()+h.surfaceLoss-expected)<.001)
  wait(47)
  const pool=gauge(h,-5),outflow=gauge(h,5)
  assert.ok(pool.velocity<before.velocity*.5)
  assert.ok(pool.level-outflow.level>before.level-below.level+.4)
  assert.ok(Math.abs(outflow.flow-h.inflow)<.08)
  assert.ok(volume()>initial+20)
  assert.ok(Math.abs(volume()+h.surfaceLoss-expected)<.001)
})
