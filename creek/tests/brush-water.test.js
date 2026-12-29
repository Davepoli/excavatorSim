import test from 'node:test'
import assert from 'node:assert/strict'
import {Hydro,N,S} from '../hydro.js'

const centre=(N*N-1)/2
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} ≠ ${expected}`)

test('a fork plugs only its part of the wet opening and a rising pool can spill over it',()=>{
  const sim=new Hydro()
  // A 1 m water column with a 20 cm slit between two trunks across +X.
  for(const i of [centre,centre+1]){
    sim.bed[i]=-1
    sim.water[i]=1
  }
  const logs=[-.8,-.2].map(y=>({a:{x:.25,y,z:-2},b:{x:.25,y,z:2},radius:.2}))
  const slot=()=>sim.woodCoverage(.25,0,'x')
  sim.setWood(logs)
  near(slot().blocked,.8)
  near(slot().gap,.2)
  near(slot().y,-.5)

  const fork={x:.25,z:0,y:slot().y,angle:Math.PI/2,length:1,radius:.1}
  sim.setWood(logs,[{...fork,z:.6}])
  near(slot().blocked,.9)
  near(slot().gap,.2) // the other half of the width remains clear
  sim.setWood(logs,[fork])
  near(slot().blocked,1)
  near(slot().gap,0)
  sim.water[centre]=1.25
  near(slot().blocked,.8)
  near(slot().gap,.25)
  near(slot().y,.125)
  sim.water[centre]=sim.water[centre+1]=0
  near(slot().gap,0)
  near(slot().bottom,slot().top)
})

test('lodged brush throttles a real creek gap without creating water, soil or log credit',()=>{
  const sim=new Hydro(), dt=1/30
  const logs=[-.56,-.04].map(y=>({a:{x:-2.3,y,z:.25},b:{x:2.3,y,z:.25},radius:.18}))
  let reported
  sim.projects={setWood:bodies=>{reported=bodies}}
  sim.setWood(logs)
  const {y,gap}=sim.woodCoverage(0,.25,'z')
  near(y,-.3)
  near(gap,.16)
  const forks=[0,1,-1].map(x=>({x,y,z:.25,length:1,radius:.08,angle:0}))
  const baseline=['water','flowX','flowZ'].map(key=>[key,sim[key].slice()])
  function run(brush,steps=1){
    for(const [key,field] of baseline)sim[key].set(field)
    sim.setWood(logs,brush)
    assert.deepEqual(reported,logs)
    const volume=()=>sim.water.reduce((total,d)=>total+d,0)*S*S
    let budget=volume()+sim.surfaceLoss,flux
    for(let n=0;n<steps;n++){
      sim.step(dt)
      if(!n)flux=sim.flowZ[centre]
      let out=0
      for(let i=N*(N-1);i<N*N;i++)out+=sim.flowZ[i]*S
      budget+=(sim.inflow-out)*dt
    }
    assert.ok(Math.abs(volume()+sim.surfaceLoss-budget)<.0001)
    return {flux,depth:sim.depth(0,-1.5)}
  }
  const open=run([],510)
  const thin=run([{...forks[0],radius:.04}])
  const full=run(forks,510)
  assert.ok(full.flux>0 && full.flux<thin.flux && thin.flux<open.flux*.6)
  assert.ok(full.depth>open.depth+.03)
  near(run([forks[0],forks[0]]).flux,full.flux)
  near(run([]).flux,open.flux)
  assert.deepEqual(sim.bed,sim.original)
})
