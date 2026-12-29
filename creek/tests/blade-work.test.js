import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {makeFleet} from '../fleet.js'

const cell=(x,z)=>(N*N-1)/2+Math.round(x/S)+N*Math.round(z/S)
const volume=bed=>bed.reduce((a,b)=>a+b,0)*S*S
function setup(){
  const h=new Hydro(),keys=new Set()
  for(const field of ['original','bed','water','wet','rutDepth','flowX','flowZ'])h[field].fill(0)
  const fleet=makeFleet(new Scene(),h,{waterMode:false,disturb(){},imprint(){}},()=>{},keys,true)
  const {op}=fleet
  op.restore({...op.state(),x:-7,z:0})
  function drive(key,seconds,hz=30){
    if(key)keys.add(key)
    for(let i=0;i<seconds*hz;i++)op.update(1/hz)
    keys.clear()
  }
  return {fleet,op,h,drive}
}

test('Grade shaves humps and fills depressions on a pond bank without changing bucket contents',()=>{
  const {op,h,drive}=setup()
  op.restore({...op.state(),load:.15,water:.15})
  const line=[]
  for(let x=-4;x<1;x+=S)for(let z=-2;z<=2;z+=S){
    const i=cell(x,z)
    h.original[i]=h.bed[i]=.14*Math.cos(x*3)+.045*Math.sin(z*1.5)
    if(z===0)line.push(i)
  }
  const roughness=()=>line.reduce((q,i)=>q+Math.abs(h.bed[i]),0)
  const before=roughness(),soil=volume(h.bed)
  op.setBlade(1)
  drive(null,1)
  drive('KeyW',8)
  assert.ok(roughness()<before*.4)
  assert.ok(h.bed[cell(-4,0)]<.05)
  assert.ok(h.bed[cell(-3,0)]>-.09)
  assert.ok(Math.abs(volume(h.bed)-soil)<.0001)
  assert.equal(op.load,.15)
  assert.equal(op.water,.15)
})

test('height changes, idling and backing away never push a pile',()=>{
  const {op,h,drive}=setup()
  h.drop(-5,0,1.05,.5)
  const bed=h.bed.slice()
  op.setBlade(2)
  op.update(1/30)
  assert.ok(op.motion.hydraulic>0)
  assert.ok(op.state().blade.height>0)
  drive(null,2)
  assert.ok(op.state().blade.height<-.1)
  assert.deepEqual(h.bed,bed)
  drive('KeyS',1)
  assert.equal(op.motion.blade,0)
  for(let x=-5.5;x<-3;x+=S)for(let z=-2;z<=2;z+=S)assert.equal(h.bed[cell(x,z)],bed[cell(x,z)])
  op.setBlade(0)
  drive(null,2)
  assert.equal(op.state().blade.height,.24)
})

test('a forward cut follows the track heading even when the turret is swung away',()=>{
  const {op,h,drive}=setup()
  const yaw=Math.PI/4,s=op.state()
  s.pose[0]=Math.PI/2
  op.restore({...s,x:0,z:0,yaw})
  op.setBlade(2)
  drive(null,1)
  drive('KeyW',5)
  assert.ok(op.motion.blade>.1)
  assert.ok(op.motion.bladeX>2&&op.motion.bladeZ< -2)
  assert.ok(h.bed[cell(2,-2)]<-.065)
  assert.equal(h.bed[cell(2,2)],0)
  assert.ok(Math.abs(volume(h.bed))<.0001)
  assert.equal(op.load,0)
  const x=op.motion.bladeX+.5,z=op.motion.bladeZ-.5
  assert.ok(h.ground(x,z)>.12)
})

test('saved compact blade position restores, older saves and equipment swaps start raised',()=>{
  const {op,fleet,drive}=setup()
  op.setBlade(2)
  drive(null,1)
  drive('KeyW',2)
  const saved=JSON.parse(JSON.stringify(op.state()))
  op.setBlade(0)
  drive(null,1)
  op.restore(saved)
  assert.equal(op.bladeMode,2)
  assert.deepEqual(op.state().blade,saved.blade)
  const {blade,...old}=saved
  op.restore(old)
  assert.equal(op.bladeMode,0)
  assert.equal(op.state().blade.height,.24)
  op.setBlade(1)
  fleet.select(false)
  op.setBlade(2)
  assert.equal(op.bladeMode,0)
  assert.equal(op.state().blade,undefined)
  fleet.select(true)
  assert.equal(op.bladeMode,0)
})
