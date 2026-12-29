import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { makeMachine } from '../machine.js'

const position=node=>node.getWorldPosition(new Vector3())
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`)

test('only the compact crawler has a blade, raised by default and fixed to the chassis',()=>{
  assert.equal(makeMachine().blade,undefined)
  const {root,house,blade,update}=makeMachine(true)
  close(position(blade.left).y,.24)
  root.position.set(-11.2,3.8,12.4)
  root.rotation.set(.16,.78,-.21,'YXZ')
  const start=position(blade.left)
  house.rotation.y=1.97
  update(0,0,0)
  close(position(blade.left).distanceTo(start),0)
  blade.setHeight(-.08)
  const up=new Vector3(0,1,0).applyQuaternion(root.quaternion)
  for(const marker of [blade.left,blade.right]){
    close(position(marker).sub(root.position).dot(up),-.08)
  }
})

test('edge follows the arm arc, matches the steel strip and extends the piston without losing pin contact',()=>{
  const {root,blade}=makeMachine(true)
  const arms=blade.left.parent,strip=arms.children.find(node=>node.isMesh)
  const cylinder=root.getObjectByName('Blade lift cylinder')
  const rod=cylinder.children.find(node=>node.geometry.type==='CylinderGeometry')
  const vertices=strip.geometry.attributes.position
  const markers=[blade.left,blade.right]
  for(const marker of markers){
    let gap=Infinity
    const vertex=new Vector3()
    for(let i=0;i<vertices.count;i++){
      gap=Math.min(gap,vertex.fromBufferAttribute(vertices,i).distanceTo(marker.position))
    }
    close(gap,0)
  }
  let forward=Infinity,extension=0
  for(const h of [.4,.19,.1,0,-.08,-.3]){
    blade.setHeight(h)
    const [left,right]=markers.map(position)
    close(left.y,Math.max(-.16,Math.min(.25,h)))
    close(left.y,right.y)
    close(right.z-left.z,2.33934)
    close(right.distanceTo(left),blade.width)
    assert.ok(left.x<forward)
    forward=left.x
    const pin=arms.localToWorld(new Vector3(2.579-.616,.671-.489,0))
    const end=rod.localToWorld(new Vector3(0,1,0))
    close(end.distanceTo(pin),0)
    const length=end.distanceTo(position(cylinder))
    assert.ok(length>extension)
    extension=length
  }
})
