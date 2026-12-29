import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {operator} from '../operator.js'

function setup(compact=false){
  const h=new Hydro(),world={compact,waterMode:true,imprint(){},disturb(){}}
  h.sediment=new Float64Array(h.water.length)
  const op=operator(new Scene(),h,world,()=>{},new Set())
  // Keep the river stationary so all changes arise from the real teeth and pour.
  function run(until=()=>false){
    for(let i=0;i<500&&op.task;i++){
      op.update(1/60)
      if(until())return
    }
    assert.equal(op.task,null)
  }
  const suspended=()=>h.sediment.reduce((sum,d)=>sum+d,0)*S*S
  return {h,op,world,run,suspended}
}

for(const compact of [false,true])test(`${compact?'308':'330F'} conserves mixed suspended sediment across a saved partial pour`,()=>{
  const {h,op,world,run,suspended}=setup(compact)
  const before=h.water.slice()
  // Each half of the pass has a different mass concentration but identical colour.
  const concentration=i=>i%N<(N-1)/2-1?.014:.002
  h.turbidity.fill(.64)
  for(let i=0;i<before.length;i++)h.sediment[i]=before[i]*concentration(i)
  const initial=suspended(),bed=h.bed.slice()
  op.command(compact?-1.4:0,0)
  run()
  const removed=before.reduce((q,d,i)=>q+(d-h.water[i])*concentration(i),0)*S*S
  assert.ok(removed>0)
  assert.ok(op.silt>.0021&&op.silt<.0139)
  assert.ok(Math.abs(removed-op.water*op.silt)<1e-8)
  assert.ok(Math.abs(suspended()+removed-initial)<1e-8)
  assert.ok(Math.abs(op.state().turbidity-.64)<1e-5)
  const held=op.water,mix=op.silt
  world.waterMode=false
  op.command(-6.8,3.8)
  run(()=>op.water<held*.7)
  assert.ok(op.water>0&&op.water<held)
  assert.equal(op.silt,mix)
  assert.ok(Math.abs(suspended()+op.water*op.silt-initial)<1e-8)
  const saved=JSON.parse(JSON.stringify(op.state()))
  op.restore(saved)
  assert.equal(op.silt,mix)
  op.command(-6.8,3.8)
  run()
  assert.equal(op.water,0)
  assert.equal(op.silt,0)
  assert.ok(Math.abs(suspended()-initial)<1e-8)
  assert.deepEqual(h.bed,bed)
})

test('a legacy water payload keeps its colour without inventing suspended earth',()=>{
  const {h,op,run,suspended}=setup()
  const saved={...op.state(),water:.5,load:.5,turbidity:.71}
  delete saved.silt
  h.lastScoopSilt=.015
  op.restore(saved)
  assert.equal(op.silt,0)
  assert.equal(op.state().turbidity,.71)
  op.command(-6.8,3.8)
  run()
  assert.equal(op.water,0)
  assert.equal(suspended(),0)
})
