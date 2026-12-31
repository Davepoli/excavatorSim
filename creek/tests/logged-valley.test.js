import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro, N, S, elevation} from '../hydro.js'
import {operator} from '../operator.js'
import {makeProjects} from '../projects.js'

test('default and explicit classic levels keep the original creek and flow',()=>{
  const h=new Hydro(),classic=new Hydro('classic')
  assert.equal(h.logged,false)
  assert.equal(classic.logged,false)
  for(const name of ['original','bed','initialWater','flowX','flowZ']){
    assert.deepEqual(classic[name],h[name])
  }
  const mid=(N-1)/2
  for(let i=0;i<N*N;i++){
    const x=(i%N-mid)*S,z=(Math.floor(i/N)-mid)*S
    assert.equal(h.bed[i],Math.fround(elevation(x,z)))
  }
})

function rig(h){
  const keys=new Set()
  const world={waterMode:false,disturb(){},imprint(){}}
  const op=operator(new Scene(),h,world,()=>{},keys)
  function tick(){op.update(1/30);h.step(1/30)}
  function stroke(x,z){
    op.command(x,z)
    assert.ok(op.task)
    for(let i=0;op.task && i<300;i++)tick()
    assert.equal(op.task,null)
  }
  function driveTo(x){
    keys.add('KeyW')
    for(let i=0;i<360 && op.root.position.x<x-.38;i++)tick()
    keys.clear()
    for(let i=0;i<30;i++)tick()
    assert.ok(Math.abs(op.root.position.x-x)<.4)
  }
  function guide(){
    for(const [i,z] of [-3.1,-5.7,-8.4,3.2,5.9].entries()){
      stroke(-2.8,z)
      assert.ok(op.load>1.8)
      stroke(i-2,0)
    }
  }
  // Isolate hydraulics by positioning the machine at each work site.
  // All excavation and placement still go through the live linkage.
  function station(x,z){
    op.restore({...op.state(),x,z})
    for(let i=0;i<30;i++)op.update(1/30)
  }
  function outerDams(){
    for(const [z,x,base] of [[-18,-1.7,-7.3],[18,1.7,-5.25]]){
      station(base,z)
      for(let i=-2;i<=2;i++){
        stroke(-12,z+2*i)
        stroke(x+i,z)
      }
    }
  }
  return {stroke,driveTo,guide,station,outerDams}
}

test('logged valley needs connected channels to flood the two eastern basins',()=>{
  const h=new Hydro('logged')
  const {stroke,driveTo,guide}=rig(h)
  assert.equal(h.logged,true)
  assert.equal(h.terraced,false)
  assert.equal(h.flooded(),0)
  assert.ok(h.ground(4,-5)>h.ground(7,-5)+.4)
  assert.ok(h.ground(10,-5)>h.ground(14,-5)+.4)
  guide()
  h.step(100)
  assert.ok(h.flooded()>75 && h.flooded()<430)
  assert.equal(h.depth(7,-5),0)
  assert.equal(h.depth(14,-5),0)

  // Cut the levee, placing the spoil across the gravel spill channel.
  driveTo(-2.2)
  stroke(4,-5)
  stroke(4,0)
  // Lower supply needs a little longer to wet the first hollow.
  h.step(30)
  assert.ok(h.depth(7,-5)>.08)
  assert.equal(h.depth(14,-5),0)

  // Cross the working dam and open the old logging track from the west.
  driveTo(4)
  stroke(10.3,-5)
  stroke(7,3)
  h.step(210)
  assert.ok(h.flooded()>=700)
  for(const [x,z] of [[14,-5],[20,-12],[14,-24],[22,4]])assert.ok(h.depth(x,z)>.055)
  assert.ok(h.water.every(d=>Number.isFinite(d) && d>=0))
  const lost=h.bed.reduce((sum,b,i)=>sum+h.original[i]-b,0)*S*S
  assert.ok(Math.abs(lost)<.0001)
})

function floodedByReach(h){
  const areas=[0,0,0]
  for(let i=0;i<N*N;i++){
    if(h.initialWater[i]>=.012 || h.water[i]<=.055)continue
    const z=(Math.floor(i/N)-(N-1)/2)*S
    areas[z< -11?0:z<7?1:2]+=S*S
  }
  return areas
}

test('expert terraces retain water locally and need separate dams and wet cuts',()=>{
  const h=new Hydro('expert')
  // Reproducible small showers keep a random flood from doing the work.
  const weather=h.weatherState()
  weather.showers=[310,620,890,1210,2270].map(start=>
    ({start,duration:80,kind:'rain',intensity:.001*Math.PI/160}))
  h.restoreWeather(weather)
  assert.equal(h.logged,true)
  assert.equal(h.terraced,true)
  const {station,stroke,guide,outerDams}=rig(h)
  guide()
  h.step(50)
  assert.ok(h.flooded()<100)

  function cut(x,z){
    station(x-6.5,z)
    stroke(x,z-5)
    stroke(x-10.5,z+3)
  }
  cut(4.4,-18)
  cut(5.5,-18)
  cut(6.4,18)
  cut(5.4,18) // Widen the lower inlet for the smaller creek.
  h.step(30)
  assert.ok(floodedByReach(h).every(a=>a<100))
  cut(4,0)
  h.step(238)
  const [north,middle,south]=floodedByReach(h)
  assert.ok(north<5 && south<5)
  assert.ok(middle>230 && middle<430)
  outerDams()
  h.step(90)
  assert.ok(h.flooded()<900)
  // Without restored springs the lower base flow needs several minutes
  // to work through all three impoundments.
  h.step(310)
  assert.ok(floodedByReach(h).every(a=>a>=240))
  assert.ok(h.flooded()>=900)
  for(const [x,z] of [[14,-23],[14,-5],[11,13]])assert.ok(h.depth(x,z)>.055)
  assert.ok(h.water.every(d=>Number.isFinite(d)&&d>=0))
})

test('expert restoration is also achievable entirely on the west bank',()=>{
  const h=new Hydro('expert')
  // Keep rain reproducible. A random upstream flood can wet the east
  // bank on its own during this fifteen-minute west-bank excavation.
  const weather=h.weatherState()
  weather.showers=[350,1200].map(start=>({...weather.showers[0],start,duration:160,intensity:.0035*Math.PI/320}))
  h.restoreWeather(weather)
  h.projects=makeProjects(h)
  const {station,stroke,guide,outerDams}=rig(h)
  function trench(z){
    for(const x of [-10,-8,-6,-4,-2]){
      station(x-6,z+1.55)
      stroke(x,z)
      stroke(x-6,z+6)
    }
  }
  guide()
  h.step(40)
  assert.equal(h.depth(-14,-4),0)
  trench(-4)
  h.step(100)
  assert.ok(h.depth(-14,-4)>.055)
  outerDams()
  h.step(75)
  trench(-23)
  trench(13)
  h.step(410)
  assert.ok(h.flooded()>=900)
  for(let i=0;i<N*N;i++){
    const x=(i%N-(N-1)/2)*S
    if(x>8)assert.ok(h.water[i]<.055)
  }
  h.projects.update(15)
  assert.ok(h.projects.dams>=3)
  assert.ok(h.projects.channels>=3)
})
