import {Group} from 'three'
import {operator} from './operator.js'

// Keep the valley live during equipment changes. Each machine owns its
// linkages and particle pools, but only the selected machine is stepped.
export function makeFleet(scene,sim,world,toast,keys,compact=false){
  const machines=new Map()
  let current
  function select(small){
    const parked=current?.driver.state()
    if(current)current.group.visible=false
    world.compact=small
    if(!machines.has(small)){
      const group=new Group()
      scene.add(group)
      const driver=operator(group,sim,world,toast,keys)
      machines.set(small,{group,driver,pose:driver.state().pose})
    }
    current=machines.get(small)
    current.group.visible=true
    if(parked)current.driver.restore({...parked,pose:current.pose})
  }
  select(compact)
  // Instrumentation, camera, sound and timber tools retain a shared handle.
  const op=new Proxy({}, {get:(_,key)=>current.driver[key]})
  return {op,select}
}
