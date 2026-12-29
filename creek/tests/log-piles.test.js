import test from 'node:test'
import assert from 'node:assert/strict'
import {Line3,Ray,Scene,Vector3 as V} from 'three'
import {Hydro} from '../hydro.js'
import {Timber} from '../timber.js'
import {operator} from '../operator.js'
import {makeWoodTools} from '../woodTools.js'

const h=new Hydro(),radius=.18,rest=.87*radius
const center=t=>new V().lerpVectors(t.a,t.b,.5)
function log(id,x,z=0,cross=false){
  const dx=cross?1.5:0,dz=cross?0:1.5
  return {id,kind:'log',radius,a:[x-dx,rest,z-dz],b:[x+dx,rest,z+dz]}
}

function rig(specs,x){
  for(const field of ['original','bed','water','wet','rutDepth','flowX','flowZ'])h[field].fill(0)
  const scene=new Scene(),keys=new Set(),timber=new Timber(h)
  const world={compact:true,disturb(){},imprint(){},blocked:(x,z,r)=>timber.blocked(x,z,r)}
  const op=operator(scene,h,world,()=>{},keys)
  op.restore({...op.state(),x,z:0,pose:[Math.PI/2,.83,-1.7,-.82]})
  const wood=makeWoodTools(scene,h,timber,op,world,()=>{},keys)
  const logs=specs.map(spec=>timber.add(spec))
  const frame=()=>{
    const previous=op.task
    op.update(1/30)
    timber.step(1/30,wood.move(1/30,previous))
  }
  function finish(type){
    assert.equal(op.task?.wood,type)
    for(let i=0;i<240&&op.task;i++)frame()
    assert.equal(op.task,null)
  }
  return {op,wood,timber,keys,frame,finish,logs}
}

// Probe the whole span, including both ends. Centre distances alone miss
// interpenetration when one trunk pivots or lies across the others.
function checkPile(logs){
  const sample=new V(),nearest=new V()
  for(const [i,t] of logs.entries()){
    assert.ok(Math.abs(t.a.distanceTo(t.b)-3)<1e-4)
    for(const other of logs.slice(i+1)){
      const axis=new Line3(other.a,other.b)
      let distance=Infinity
      for(let j=0;j<=60;j++){
        sample.lerpVectors(t.a,t.b,j/60)
        axis.closestPointToPoint(sample,true,nearest)
        distance=Math.min(distance,sample.distanceTo(nearest))
      }
      assert.ok(distance>=t.radius+other.radius-.015,
        `${t.id} and ${other.id} axis separation fell to ${distance.toFixed(4)} m`)
    }
  }
}

test('a 308 blade pushes a chain of four logs and leaves them in place when reversing',()=>{
  const {op,keys,frame,logs}=rig([0,.58,1.16,1.74].map((x,i)=>log('log'+i,x)),-2.9)
  op.setBlade(1)
  for(let i=0;i<30;i++)frame()
  const firstMotion=logs.map(()=>Infinity)
  keys.add('KeyW')
  // Stop before the blade itself reaches the last two original positions.
  for(let i=0;i<150&&op.root.position.x< -1;i++){
    frame()
    checkPile(logs)
    for(const [j,t] of logs.entries()){
      if(center(t).x>j*.58+.01&&firstMotion[j]===Infinity)firstMotion[j]=i
    }
  }
  assert.ok(op.root.position.x>=-1)
  assert.ok(op.blade.left.getWorldPosition(new V()).x<1.16)
  const pushed=logs.map(t=>center(t).x)
  assert.ok(logs.every(t=>t.placed),'the whole chain should register as handled wood')
  assert.ok(pushed[3]>1.92,'last trunk was never pushed by its neighbour')
  for(let i=1;i<pushed.length;i++){
    assert.ok(firstMotion[i]>firstMotion[i-1],'distant trunks moved before contact')
    assert.ok(pushed[i]>pushed[i-1])
  }
  keys.clear()
  keys.add('KeyS')
  for(let i=0;i<60;i++)frame()
  assert.ok(op.root.position.x< -2)
  checkPile(logs)
  for(const [i,t] of logs.entries())assert.ok(center(t).x>pushed[i]-.1,'reversing dragged the pile')
})

for(const cross of [false,true])test(`place a ${cross?'crosswise':'parallel'} trunk on two supports and reload the pile`,()=>{
  const spacing=cross?.8:.2,z=cross?.32:0
  const specs=[log('left',-spacing),log('right',spacing),log('top',0,3.55,cross)]
  const {op,timber,wood,logs,frame,finish}=rig(specs,-4.1)
  const top=logs[2]
  wood.activate(new Ray(new V(0,6,3.55),new V(0,-1,0)),new V(0,0,3.55))
  finish('Lift')
  assert.equal(timber.held,top)
  wood.activate(null,new V(0,0,z))
  finish('Place')
  assert.equal(timber.held,null)
  for(let i=0;i<90;i++)frame()
  checkPile(logs)
  for(const base of logs.slice(0,2))assert.ok(Math.abs(center(base).y-rest)<.03)
  assert.ok(center(top).y>rest+.24,'placed trunk fell through the two supports')
  assert.ok(center(top).y<rest+2*radius+.03,'placed trunk is floating above the pile')
  assert.ok(Math.abs(center(top).z-z)<.1,'placement missed the intended crossing')
  const saved=JSON.parse(JSON.stringify({driver:op.state(),wood:timber.state()}))
  const restored=rig(specs,-4.1)
  restored.op.restore(saved.driver)
  restored.wood.syncPosition()
  restored.timber.restore(saved.wood)
  for(let i=0;i<180;i++)restored.frame()
  checkPile(restored.logs)
  for(const [i,t] of restored.logs.entries()){
    assert.equal(t.placed,logs[i].placed)
    assert.ok(t.a.distanceTo(logs[i].a)<.045&&t.b.distanceTo(logs[i].b)<.045,
      `${t.id} drifted after reloading the settled pile`)
  }
})

test('a third tier clears the crosspieces and settles back down when both are lifted away',()=>{
  const specs=[log('left',-.8),log('right',.8),log('near',0,-.8,true),log('far',0,.8,true),log('top',0,3.55)]
  for(const piece of specs.slice(2,4)){
    piece.a[1]+=2*radius
    piece.b[1]+=2*radius
  }
  const {op,timber,wood,logs,frame,finish}=rig(specs,-4.1)
  wood.activate(new Ray(new V(0,6,3.55),new V(0,-1,0)),new V(0,0,3.55))
  finish('Lift')
  const top=logs[4],height=rest+4*radius
  assert.equal(timber.held,top)
  const preview=wood.highlight(null,new V())
  assert.ok(Math.abs(preview-height-radius-.03)<.01)
  wood.activate(null,new V())
  assert.ok(op.task.h>height-radius)
  finish('Place')
  for(let i=0;i<60;i++)frame()
  assert.ok(Math.abs(center(top).y-height)<.02)
  checkPile(logs)
  for(const [i,t] of logs.slice(2,4).entries()){
    assert.ok(timber.grip(t,center(t)))
    timber.carry(new V(0,1,-4-i),0,.5)
    timber.release()
  }
  for(let i=0;i<60;i++)frame()
  assert.ok(Math.abs(center(top).y-rest)<.03,'unsupported wood should fall')
  checkPile(logs)
})
