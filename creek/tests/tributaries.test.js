import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {tributaryZ} from '../tributaries.js'
import {operator} from '../operator.js'

const volume=h=>h.water.reduce((s,d)=>s+d,0)*S*S
function flow(h,z){
  const start=N*Math.round((N-1)/2+z/S)
  let q=0
  for(let i=start;i<start+N;i++)q+=h.flowZ[i]*S
  return q
}

test('classic and previous logged saves gain weather and keep their original flow and no springs',()=>{
  for(const name of ['classic','logged-v1']){
    const h=new Hydro(name,{reducedFlow:false})
    assert.equal(h.inflow,1.75)
    assert.equal(h.logged,name==='logged-v1')
    assert.deepEqual(h.tributaries,[])
    assert.equal(h.weatherState().showers.length,2)
    assert.deepEqual(h.weatherState().sites,[])
  }
})

function season(h){
  const state=h.weatherState()
  // Hold the third front until after the dry, unrooted comparison.
  state.showers=[{start:360,duration:50,intensity:.00014},{start:1030,duration:55,intensity:.00015},
    {start:2100,duration:140,intensity:.00006}]
  h.restoreWeather(state)
}

test('a compact excavator needs repeated cuts uphill before a slow seep appears',()=>{
  const h=new Hydro('expert'),s=h.tributaries[0]
  const world={compact:true,waterMode:false,disturb(){},imprint(){}}
  const op=operator(new Scene(),h,world,()=>{},new Set())
  op.restore({...op.state(),x:s.x+4.4,z:s.z})
  for(let i=0;i<30;i++)op.update(1/30)
  function stroke(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;op.task&&i<300;i++){op.update(1/30);h.step(1/30)}
    assert.equal(op.task,null)
  }
  let cuts=0
  while(!s.exposed&&cuts<8){
    stroke(s.x,s.z)
    assert.ok(op.load>0&&op.load<=.35)
    stroke(s.x+3,s.z-4.9)
    cuts++
  }
  assert.ok(cuts>=4&&s.exposed)
  assert.ok(s.flow>0&&s.flow<.001)
  assert.ok(s.pondArea<2&&s.conductance===0)
  assert.equal(s.connected,false)
})

test('a narrow seep fades, a larger pond needs a channel, rooted soil supports late flow',()=>{
  const h=new Hydro('expert'),world={waterMode:false,disturb(){},imprint(){}}
  season(h)
  const op=operator(new Scene(),h,world,()=>{},new Set())
  const initial=volume(h)
  let net=0
  function tick(dt){
    h.step(dt)
    net+=(h.inflow-flow(h,(N-1)*S/2))*dt
  }
  function wait(seconds){for(let i=0;i<seconds*18;i++)tick(1/18)}
  function stroke(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;op.task && i<300;i++){op.update(1/30);tick(1/30)}
    assert.equal(op.task,null)
  }
  const [north,south]=h.tributaries
  function excavate(s,wide){
    const sign=Math.sign(s.z)
    let loads=0
    function bite(dx,dz,n,base=6.6){
      const x=s.x+dx,z=tributaryZ(s,x)+dz
      op.restore({...op.state(),x:s.x+base,z:s.z-sign*1.5})
      for(let j=0;j<30;j++)op.update(1/30)
      for(let turn=0;turn<n;turn++){
        stroke(x,z)
        stroke(s.x+base-3+(loads%5)*1.5,s.z+sign*(4.8+.65*(Math.floor(loads/5)%3)))
        loads++
        if(wide&&loads===1)assert.ok(!s.exposed&&s.pondWater===0)
        if(wide&&loads===2)assert.ok(s.exposed&&s.flow>0&&s.flow<.001&&s.pondWater<.03)
      }
    }
    assert.ok(h.moisture(s.x,s.z)>.72)
    assert.ok(h.ground(s.x,s.z)>s.table)
    bite(0,0,wide?2:1)
    if(wide){
      for(const dz of [-1.2,1.2])bite(0,dz,2)
      for(const dz of [-2.4,2.4])bite(0,dz,1)
      for(const dz of [0,-1.2,1.2])bite(-1.85,dz,1)
    }
    bite(2,0,wide?2:1)
    if(wide)for(const dz of [-1.2,1.2])bite(2,dz,1)
    assert.ok(!s.connected && s.outflow<.005)
    for(const dx of [4,6,8,10])bite(dx,0,1,dx===4?-2:1.75)
  }
  excavate(north,true)
  excavate(south,false)
  assert.ok(north.width>=4.5&&north.pondArea>=17&&north.conductance>.7)
  assert.ok(north.pondWater<north.pondVolume*.25)
  assert.ok(south.width<=2.5&&south.conductance<.2)
  assert.ok(!north.connected&&!south.connected)
  wait(740)
  assert.ok(north.bankGrowth>.18&&north.soil>.4)
  assert.ok(south.bankGrowth<.1)
  // The mesh and timber lifecycle is tested separately in logged-forest.
  // Isolate groundwater response to a living stand, then loss of its cover.
  north.treeCover=1
  wait(350)
  assert.ok(north.connected&&north.outflow>.025,JSON.stringify({out:north.outflow,source:north.flow,run:north.run}))
  assert.ok(!south.connected&&south.outflow<.002)
  assert.ok(flow(h,0)>h.inflow+.015)
  const {totals,event}=h.weatherState()
  assert.equal(event,2)
  assert.ok(totals.rain>0&&totals.absorbed>0)
  assert.ok(Math.abs(volume(h)-initial-net-totals.rain-totals.springs+totals.absorbed+totals.evaporated+totals.seeped)<.002)
  const mature=north.outflow
  north.treeCover=0
  wait(180)
  assert.ok(north.outflow<mature*.35)
  h.drop(north.x+4,tributaryZ(north,north.x+4),1.3,2)
  wait(50)
  assert.equal(north.connected,false)
  assert.equal(totals.rain,h.weatherState().totals.rain)
})

test('shower times persist and recharge excavated ponds without flooding untouched land',()=>{
  const h=new Hydro('logged')
  assert.equal(h.inflow,1.05)
  const {showers}=h.weatherState()
  assert.equal(showers.length,2)
  assert.ok(showers[1].start>showers[0].start+showers[0].duration)
  h.step(showers[0].start-5)
  assert.equal(h.flooded(),0)
  assert.equal(h.springRate,0)
  h.dig(-6,0,1.2,1.2)
  assert.equal(h.depth(-6,0),0)
  const before=h.moisture(-9,0),head=h.tributaries[0].table
  h.step(5+showers[0].duration/2)
  assert.ok(h.rain>.9 && h.rainRate>0)
  assert.ok(h.depth(-6,0)>0)
  assert.ok(h.moisture(-9,0)>before)
  assert.ok(h.tributaries[0].table>head && !h.tributaries[0].exposed)
  const state=JSON.parse(JSON.stringify(h.weatherState()))
  assert.ok(state.soil>0 && state.totals.infiltration>0)
  const restored=new Hydro('logged')
  for(const key of ['bed','water','turbidity','flowX','flowZ','wet'])restored[key].set(h[key])
  restored.maxDepth=h.maxDepth
  restored.restoreWeather(state)
  const finish=showers[0].duration/2+2
  h.step(finish)
  restored.step(finish)
  assert.deepEqual(restored.weatherState(),h.weatherState())
  assert.deepEqual(restored.water,h.water)
  assert.equal(h.flooded(),0)
  assert.equal(h.rain,0)
  assert.equal(h.springRate,0)
})
