import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3 as V} from 'three'
import {Hydro} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeProjects} from '../projects.js'
import {operator} from '../operator.js'
import {makeWoodTools} from '../woodTools.js'

test('the 308 can place four starter logs one at a time and retain a pool in High Valley',()=>{
  const h=new Hydro('expert'),timber=new Timber(h),works=h.projects=makeProjects(h)
  const world={compact:true,woodMode:true,disturb(){},imprint(){},blocked:()=>false}
  const scene=new Scene(),keys=new Set()
  const op=operator(scene,h,world,()=>{},keys)
  op.restore({...op.state(),x:-4.3,z:0})
  const wood=makeWoodTools(scene,h,timber,op,world,()=>{},keys)
  const before=h.depth(0,-2.5),logs=[]
  function run(seconds){
    for(let i=0;i<18*seconds;i++){
      const prev=op.task,dt=1/18
      op.update(dt)
      const tools=wood.move(dt,prev)
      h.step(dt)
      timber.step(dt,tools)
      if(i%18===17)works.update(1)
    }
  }
  // Start each stroke with a trunk on the hook. Brace the downstream side,
  // tuck two short logs upstream and cap them with the second long one.
  const stock=[[6,4.1,.24,.25],[8,2.4,.175,-.25],[9,2.13,.14,-.65],[7,3.54,.21,-.25]]
  for(const [id,length,radius,z] of stock){
    const p=op.tip.getWorldPosition(new V())
    const t=timber.add({kind:'log',id:'log'+id,radius,
      a:[p.x-length/2,p.y,p.z],b:[p.x+length/2,p.y,p.z]})
    assert.ok(timber.grip(t,p))
    wood.activate(null,new V(0,h.ground(0,z)+h.depth(0,z),z))
    assert.equal(op.task?.wood,'Place')
    logs.push(t)
    run(12)
    assert.equal(timber.held,null)
  }
  run(22)
  const retained=h.depth(0,-2.5)
  assert.ok(retained>before+.105)
  assert.equal(works.dams,1)
  for(const [i,t] of logs.entries()){
    assert.ok(timber.grip(t,t.a.clone().lerp(t.b,.5)))
    timber.carry(new V(-7,1,i-2),0,.5)
    timber.release()
  }
  run(10)
  assert.equal(works.dams,0)
  assert.ok(h.depth(0,-2.5)<retained-.08)
})
