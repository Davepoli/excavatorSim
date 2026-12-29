import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {operator} from '../operator.js'
import {makeProjects} from '../projects.js'

const mid=(N-1)/2,center=-18
const index=(x,z)=>Math.round(x/S+mid)+N*Math.round(z/S+mid)
const volume=field=>field.reduce((sum,d)=>sum+d,0)*S*S

function feeder(h) {
  // A 1.5 m-wide west-bank tributary with a dry approach. Initialize
  // both depth and face flux for steady flow down the valley's 0.8% grade.
  for(let k=0;k<N;k++)h.inlet[k]*=h.inflow
  for(let x=center-8;x<=center+5;x+=S){
    const rise=Math.min(.295,.35*(x-center)**2)
    const depth=Math.max(0,.134-rise)
    const discharge=depth**(5/3)*Math.sqrt(.008)/.047
    h.inflow+=S*discharge
    h.inlet[index(x,-mid*S)]=discharge
    for(let j=0;j<N;j++){
      const i=index(x,(j-mid)*S)
      h.original[i]=h.bed[i]=.63-.008*(j-mid)*S+rise
      h.water[i]=h.initialWater[i]=depth
      h.flowZ[i]=discharge
      h.wet[i]=depth?1:.1
    }
  }
  for(let k=0;k<N;k++)h.inlet[k]/=h.inflow
}

function trial(blade){
  const h=new Hydro(),keys=new Set()
  feeder(h)
  h.projects=makeProjects(h)
  const op=operator(new Scene(),h,{compact:true,waterMode:false,disturb(){},imprint(){}},()=>{},keys)
  // Start each run on the same flat bank. All fill must come from the
  // moving blade and stay in the bed after the blade lifts.
  op.restore({...op.state(),x:center-5.3,z:0})
  op.setBlade(blade)
  const level=()=>h.ground(center,-3)+h.depth(center,-3)
  function discharge(){
    const i=index(center,3)
    let flow=0
    for(let k=-8;k<=8;k++)flow+=h.flowZ[i+k]*S
    return flow
  }
  // Exclude the working area so water displaced by the cutting edge
  // cannot be mistaken for a sustained upstream rise.
  function stored(){
    let water=0
    for(let z=-10;z<=-2;z+=S)for(let x=center-2;x<=center+2;x+=S)
      water+=h.water[index(x,z)]*S*S
    return water
  }
  const pool=stored()
  const soil=volume(h.bed),start=level(),flow=discharge()
  let expected=volume(h.water)
  let steps=0
  function tick(){
    op.update(1/30)
    h.step(1/30)
    if(++steps%30===0)h.projects.update(1)
    let outlet=0
    for(let i=N*(N-1);i<N*N;i++)outlet+=h.flowZ[i]*S
    expected+=(h.inflow-outlet)/30
  }
  for(let i=0;i<30;i++)tick()
  assert.ok(flow>.04&&Math.abs(discharge()-flow)<.0001)
  keys.add('KeyW')
  for(let i=0;i<220&&op.root.position.x<center-2.13;i++)tick()
  keys.clear()
  for(let i=0;i<20;i++)tick()
  op.setBlade(0)
  for(let i=0;i<240;i++)tick()
  assert.ok(op.root.position.x>=center-2.13)
  assert.ok(Math.abs(volume(h.bed)-soil)<.0001)
  assert.ok(Math.abs(volume(h.water)+h.surfaceLoss-expected)<.001)
  const result={
    rise:level()-start,retained:stored()-pool,relativeFlow:discharge()/flow,
    berm:h.ground(center,0)-h.original[index(center,0)]
  }
  // The work should qualify under the same rules as a bucket-built dam.
  if(blade===2)for(let i=0;i<30*18;i++)tick()
  assert.equal(h.projects.dams,blade===2?1:0)
  return result
}

test('a compact blade builds a berm that backs up a flowing tributary',()=>{
  const up=trial(0)
  assert.ok(Math.abs(up.berm)<.001)
  assert.ok(Math.abs(up.rise)<.001)
  assert.ok(Math.abs(up.retained)<.001)
  assert.ok(Math.abs(up.relativeFlow-1)<.01)
  const grade=trial(1)
  assert.ok(grade.relativeFlow>.75)
  const push=trial(2)
  assert.ok(push.berm>grade.berm+.1)
  assert.ok(push.rise>.03)
  assert.ok(push.retained>.15)
  assert.ok(push.relativeFlow<.5)
})
