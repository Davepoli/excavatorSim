import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,Vector3} from 'three'
import {Hydro,N} from '../hydro.js'
import {makeBrush} from '../brush.js'

// A short dry approach to a steady current. Use the actual wood face
// solver without warming up a second valley for each brush fixture.
function stream(){
  const h=Object.create(Hydro.prototype)
  const grid=v=>new Float32Array(N*N).fill(v)
  Object.assign(h,{bed:grid(-.42),water:grid(.42),flowX:grid(.21),flowZ:grid(0),woodFaces:new Map()})
  for(let i=0;i<h.bed.length;i++){
    if(i%N<(N-1)/2-2){h.bed[i]=.02;h.water[i]=0;h.flowX[i]=0}
  }
  const log={id:'log1',state:'loose',kind:'log',radius:.135,
    a:new Vector3(.75,-.12,-2),b:new Vector3(.75,-.12,2)}
  const timber={dynamic:new Set([log]),byId:new Map([[log.id,log]])}
  const s={x:-2,y:.02,z:0,angle:0,sx:1,sy:1,sz:1}
  let count=0
  const brush=makeBrush(h,timber,[s],()=>count++)
  const refresh=()=>h.setWood([log],brush.bundles())
  refresh()
  function run(steps){
    for(let i=0;i<steps;i++){
      brush.step(.05)
      if(i%4===0)refresh()
    }
    refresh()
  }
  return {h,brush,log,s,run,changes:()=>count}
}

test('the blade floats a fork into a working gap and removal releases it again',()=>{
  const {h,brush,log,s,run}=stream()
  const blade={left:new Object3D(),right:new Object3D()}
  const open=h.woodCoverage(.75,0,'x')
  for(let i=0;i<30;i++){
    blade.left.position.set(-2.7+.05*i,.01,-1.17)
    blade.right.position.set(-2.7+.05*i,.01,1.17)
    brush.pushBrush(blade,.05)
    run(1)
  }
  assert.ok(s.x> -1.5&&s.motion.wet)
  const afloat=JSON.parse(JSON.stringify(brush.brushState()))
  const copy=stream()
  copy.brush.restoreBrush(afloat)
  run(160);copy.run(160)
  assert.deepEqual(copy.brush.brushState(),brush.brushState())
  const [bundle]=brush.bundles()
  assert.ok(bundle)
  assert.ok(Math.abs(bundle.x-.75)<.02)
  assert.ok(Math.abs(Math.cos(bundle.angle))<.01)
  assert.ok(bundle.y<-.25&&bundle.y>-.42)
  assert.ok(h.woodCoverage(.75,0,'x').blocked>open.blocked+.15)
  const jammed=JSON.parse(JSON.stringify(brush.brushState()))
  const reload=stream()
  reload.brush.restoreBrush(jammed)
  assert.deepEqual(reload.brush.bundles(),brush.bundles())
  log.a.z+=4;log.b.z+=4
  run(40)
  assert.deepEqual(brush.bundles(),[])
  assert.ok(s.x>1.2&&s.y>-.05)
  assert.equal(h.woodCoverage(.75,0,'x').blocked,0)
  reload.log.state='held'
  reload.run(1)
  assert.deepEqual(reload.brush.bundles(),[])
})

test('old five-number saves remain rooted on dry ground until flooded',()=>{
  const {brush,s,run,h,changes}=stream()
  const saved=[[0,-2,.02,.1,.3]]
  brush.restoreBrush(saved)
  run(20)
  assert.deepEqual(brush.brushState(),saved)
  assert.equal(changes(),1)
  h.water.fill(.2)
  run(20)
  assert.ok(s.motion.wet&&s.y>.15)
  h.water.fill(0)
  run(20)
  assert.equal(s.motion,undefined)
  assert.ok(Math.abs(s.y-h.ground(s.x,s.z))<.001)
})
