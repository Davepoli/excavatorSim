import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {makeHeadwaters} from '../headwaters.js'
import {operator} from '../operator.js'
import {encodeSave,decodeSave} from '../saveCodec.js'

test('tracking and re-digging a spring after a damaged soil save keeps the bucket and terrain finite',t=>{
  const h=new Hydro('expert',{layers:true}),[north,south]=h.tributaries
  const i=(N*N-1)/2+(north.x+north.z*N)/S
  const bad=h.weatherState()
  bad.soil=bad.ground.stored[i]=bad.totals.percolated=NaN
  for(const s of bad.sites)s.table=s.soil=s.reserve=s.firstSeep=NaN
  h.bed[i]=north.base-.25
  const bed=h.bed.slice(),water=h.water.slice()
  for(let dx=-3;dx<=3;dx++)for(let dz=-3;dz<=3;dz++)h.wet[i+dx+dz*N]=NaN
  h.geology.restore()
  h.restoreWeather(decodeSave(encodeSave(bad)))
  assert.deepEqual(h.bed,bed)
  assert.deepEqual(h.water,water)
  assert.ok(north.exposed&&!south.exposed)
  h.step(.05)
  assert.ok(north.flow>0)
  assert.ok(h.soilWater.every(Number.isFinite)&&h.wet.every(Number.isFinite))
  const op=operator(new Scene(),h,{compact:true,waterMode:false,disturb(){},imprint(){}},()=>{},new Set())
  const old=globalThis.document
  const stub={style:{},toggleAttribute(){},classList:{toggle(){}}}
  globalThis.document={getElementById:()=>stub}
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  const ui=makeHeadwaters(h,op,()=>({position:{set(){}},material:{}}),()=>{})
  assert.doesNotMatch(ui.inspect(),/NaN|Infinity/)
  assert.match(ui.inspect(),/Groundwater is about \d+\.\d m/)
  for(const [j,s] of h.tributaries.entries())for(let pass=0;pass<2;pass++){
    op.restore({...op.state(),x:s.x+3.85,z:s.z-1,yaw:Math.PI,load:0})
    ui.select(j)
    ui.update(0,false,false)
    ui.draw(false)
    assert.doesNotMatch(stub.textContent,/NaN|Infinity/)
    op.command(s.x,s.z)
    assert.ok(op.task)
    for(let n=0;n<400&&op.task;n++){
      op.update(1/30)
      assert.ok([op.root.position.y,op.motion.wet,op.state().soilMoisture].every(Number.isFinite))
    }
    assert.equal(op.task,null)
    assert.ok(op.load>0)
    ui.select(-1)
    h.step(1.1)
    assert.ok(h.bed.every(Number.isFinite)&&h.water.every(Number.isFinite))
    assert.ok(h.geology.capacity.every(v=>v>0)&&h.geology.intake.every(Number.isFinite))
    assert.doesNotMatch(ui.inspect(),/NaN|Infinity/)
  }
  assert.ok(!encodeSave(h.weatherState()).includes('"$scalar":"NaN"'))
})
