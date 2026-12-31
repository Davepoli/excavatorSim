import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Scene } from 'three'
import { Hydro, N, S } from '../hydro.js'
import { presets } from '../graphics.js'
import { loggingLayout } from '../saves.js'
import { Timber } from '../timber.js'
import { makeForest, forestCover } from '../forest.js'
import { tributaryZ } from '../tributaries.js'

function valley(level,layout=0){
  const scene=new Scene(),hydro=new Hydro(level),timber=new Timber(hydro)
  hydro.loggingLayout=layout
  hydro.openCut=layout>0
  let east=0,time=0
  hydro.recoveryAt=x=>x>0?east:0
  // Only geometry and placement are tested. The canvas normally paints the atlas.
  const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  let forest
  try {forest=makeForest(scene,hydro,timber)}
  finally {if(old)globalThis.document=old;else delete globalThis.document}
  function meadow(fraction){
    east=fraction
    forest.update(++time)
    const m=scene.getObjectByName('Meadow'),v=m.instanceMatrix.array
    const sides=[[],[]]
    for(let i=0;i<m.count*16;i+=16){
      const x=v[i+12],z=v[i+14]
      if(Math.abs(x)<18&&Math.abs(z)<18)sides[Number(x>0)].push(x,z,v[i+5])
    }
    return sides
  }
  const bodies=[...timber.byId.values()]
  return {scene,meadow,bodies,hydro,forest,timber}
}

test('new cuts thin the working valley while legacy trees and stream forage stay addressable',()=>{
  const trees=layout=>layout.bodies.filter(t=>t.kind==='tree')
  const old=trees(valley('expert')),fresh=trees(valley('expert',1))
  assert.equal(old.length,906)
  assert.ok(fresh.length<old.length*.96&&fresh.length>old.length*.89)
  const middle=stand=>stand.filter(t=>Math.abs(t.a.x)<32&&Math.abs(t.a.z)<34).length
  assert.ok(middle(fresh)<middle(old)*.91&&middle(fresh)>middle(old)*.75)
  const forage=stand=>stand.filter(t=>t.species==='forage').map(t=>[t.a.x,t.a.z])
  assert.deepEqual(forage(fresh),forage(old))
  const reloaded=trees(valley('expert',1))
  assert.deepEqual(reloaded.map(t=>[t.id,t.a]),fresh.map(t=>[t.id,t.a]))
})

test('new cuts leave fewer riverside alders and loose logs without moving other trees or saved wood',()=>{
  assert.equal(loggingLayout('classic',null),0)
  assert.equal(loggingLayout('logged-v1',null),0)
  assert.equal(loggingLayout('expert',{}),0)
  assert.equal(loggingLayout('logged',null),2)
  const previous=valley('expert',loggingLayout('expert',{openCut:true}))
  const layout=loggingLayout('expert',null)
  const fresh=valley('expert',layout)
  const reload=valley('expert',loggingLayout('expert',{loggingLayout:layout,openCut:true}))
  const wood=v=>v.bodies.map(t=>[t.id,t.a,t.b])
  assert.deepEqual(wood(reload),wood(fresh))
  const forest=v=>v.bodies.filter(t=>t.kind==='tree'&&t.species!=='forage').map(t=>t.a)
  assert.deepEqual(forest(fresh),forest(previous))
  const logs=v=>v.bodies.filter(t=>t.kind==='log')
  assert.equal(logs(previous).length,26)
  assert.equal(logs(fresh).length,20)
  for(const s of fresh.hydro.tributaries){
    assert.ok(logs(fresh).some(t=>Math.hypot(s.x-t.a.x,s.z-t.a.z)<15))
  }
  const alders=fresh.bodies.filter(t=>t.species==='forage')
  assert.equal(alders.length,11)
  assert.ok(alders.reduce((sum,t)=>sum+t.yield,0)>=40)
  for(const side of [-1,1])assert.ok(alders.some(t=>t.a.z*side>8&&Math.abs(t.a.z)<17))
})

test('the logged cut keeps timber interactive, spare forage and sheltered islands',()=>{
  const {scene,bodies}=valley('logged')
  assert.equal(forestCover(0,0),0)
  assert.ok(forestCover(19,-13)>.9)
  assert.ok(forestCover(44,0)>.9)
  const trees=bodies.filter(b=>b.kind==='tree')
  const near=trees.filter(t=>Math.abs(t.a.x)<22&&Math.abs(t.a.z)<22)
  assert.ok(near.length<40)
  const forage=trees.filter(t=>t.species==='forage')
  assert.ok(forage.reduce((total,t)=>total+t.yield,0)>=40)
  for(const side of [-1,1])assert.ok(forage.some(t=>t.a.z*side>8&&Math.abs(t.a.z)<17))
  assert.ok(bodies.filter(t=>t.kind==='stump'&&t.state==='rooted').length>90)
  assert.ok(bodies.filter(t=>t.kind==='log'&&t.state==='loose').length>10)
  for(const name of ['Logging slash','Saw chips'])assert.ok(scene.getObjectByName(name).count>0)
})

test('a grading pass carries loose slash through a windrow and saves only displaced branches',()=>{
  const {scene,hydro,forest,timber}=valley('logged')
  const wood=timber.byId.size,slash=scene.getObjectByName('Logging slash')
  const matrix=slash.instanceMatrix.array
  const i=Array.from({length:slash.count},(_,i)=>i).find(i=>
    Math.abs(matrix[16*i+12]+8)<5&&Math.abs(matrix[16*i+14])<6)
  const offset=i*16+12,x=matrix[offset],z=matrix[offset+2]
  const y=hydro.ground(x,z)+.1
  hydro.ground=()=>y
  forest.restoreBrush(undefined)
  forest.update(1)
  const chips=scene.getObjectByName('Saw chips').instanceMatrix.array.slice()
  assert.ok(matrix[offset+1]<y-2)
  const blade={left:new Object3D(),right:new Object3D()}
  function push(distance,height,advance){
    blade.left.position.set(x+distance,y+height,z-1.17)
    blade.right.position.set(x+distance,y+height,z+1.17)
    forest.pushBrush(blade,advance)
  }
  push(-.1,.24,.05)
  push(-.1,0,0)
  push(-.1,0,-.05)
  assert.deepEqual(forest.brushState(),[])
  for(let n=0;n<40;n++){
    const before=matrix[offset]
    push(-.1+.05*n,0,.05)
    assert.ok(matrix[offset]-before<.07)
  }
  forest.update(2)
  assert.ok(matrix[offset]>x+1.8&&matrix[offset+1]>y)
  assert.deepEqual(scene.getObjectByName('Saw chips').instanceMatrix.array, chips)
  assert.equal(timber.byId.size,wood)
  const saved=JSON.parse(JSON.stringify(forest.brushState()))
  assert.ok(saved.length>0&&saved.length<slash.count/10)
  const reload=valley('logged')
  reload.hydro.ground=hydro.ground
  reload.forest.restoreBrush(saved)
  reload.forest.update(2)
  assert.deepEqual(reload.forest.brushState(),saved)
  assert.deepEqual(reload.scene.getObjectByName('Logging slash').instanceMatrix.array,matrix)
})

test('logged ground cover emerges locally in stages and leaves the classic forest unchanged',()=>{
  const logged=valley('logged'),classic=valley('classic')
  const [west,bare]=logged.meadow(0),[dry,partial]=logged.meadow(.45)
  const [unchanged,full]=logged.meadow(1)
  assert.deepEqual(dry,west)
  assert.deepEqual(unchanged,west)
  assert.ok(bare.length<full.length*.25)
  assert.ok(bare.length<partial.length&&partial.length<full.length)
  assert.deepEqual(logged.meadow(0),[west,bare])
  assert.deepEqual(logged.meadow(1),[west,full])
  assert.deepEqual(classic.meadow(0),classic.meadow(1))
  assert.equal(classic.scene.getObjectByName('Logging slash'),undefined)
  // The unlogged forest has only bank-side driftwood. An immersed fork
  // uses its own height and tilt through scatter updates, even underwater.
  const branches=classic.scene.getObjectByName('Fallen branches')
  assert.ok(branches.count>0)
  const {hydro,forest,timber}=classic
  const z=.25,ground=hydro.ground(0,z),y=ground+hydro.depth(0,z)-.08
  timber.add({kind:'log',id:'support',radius:.155,a:[-2,y,z],b:[2,y,z]})
  timber.refreshWater()
  forest.restoreBrush([[0,0,ground,z,.3]])
  for(let i=0;i<20;i++)timber.brush.step(.1)
  forest.update(3)
  const [fork]=timber.brush.bundles(),matrix=branches.instanceMatrix.array
  assert.ok(fork)
  assert.ok(Math.abs(matrix[13]-fork.y)<.06)
  assert.ok(Math.abs(matrix[1])<.001&&Math.abs(matrix[9])<.001)
  assert.ok(Math.abs(matrix[12]-fork.x)<.001&&Math.abs(matrix[14]-fork.z)<.001)
})

test('logged hillside cuts leave accessible shoulders and dormant headwater banks',()=>{
  const {hydro,timber,bodies}=valley('expert')
  for(const s of hydro.tributaries){
    const side=Math.sign(s.z)
    for(let z=0;z<Math.abs(s.z);z+=.25)assert.equal(timber.blocked(-9,side*z),false)
    for(let x=-9;x>s.x-2;x-=.25){
      for(const z of [s.z-3.5,s.z+3.5,tributaryZ(s,x)]){
        assert.equal(timber.blocked(x,z),false)
        assert.equal(forestCover(x,z,hydro),0)
      }
    }
    const hillside=bodies.filter(t=>Math.hypot(s.x-t.a.x,s.z-t.a.z)<15)
    assert.ok(hillside.some(t=>t.kind==='stump'))
    assert.ok(hillside.some(t=>t.kind==='log'))
    assert.ok(hillside.some(t=>t.kind==='tree'))
    assert.ok(hillside.every(t=>t.kind!=='tree'||Math.hypot(s.x-t.a.x,s.z-t.a.z)>7.5))
  }
})

function headwater(h,filled,radius=2.85,rise=.91){
  const pond=h.tributaries[0],mid=(N-1)/2
  for(let dx=-5;dx<=5;dx+=S)for(let dz=-5;dz<=5;dz+=S){
    const i=mid+(pond.x+dx)/S+N*(mid+(pond.z+dz)/S)
    const bank=Math.hypot(dx,dz)>radius
    h.bed[i]=pond.base+(bank?rise:-.24)
    h.water[i]=!bank&&filled?.24:0
  }
  pond.exposed=true
  h.recoveryAt=(x,z)=>Math.hypot(x-pond.x,z-pond.z)<radius+1?.76:0
  return pond
}

test('pioneer trees establish only on the moist exposed rim, in two successive cohorts',()=>{
  const {hydro,forest,timber,scene}=valley('expert')
  const s=headwater(hydro,false)
  s.bankGrowth=.65
  forest.syncSprings()
  assert.equal(s.treeCount,0)
  assert.equal(s.treeCover,0)
  headwater(hydro,true)
  timber.step(1)
  s.bankGrowth=.349
  forest.update(.05)
  assert.equal(s.treeCount,0)
  s.bankGrowth=.35
  forest.update(.06)
  assert.equal(s.treeCount,1)
  assert.ok(s.treeCover>0&&s.treeCover<.1)
  const willow=timber.byId.get('spring0_0'),initial=willow.length
  s.bankGrowth=.62
  forest.update(.07)
  assert.equal(s.treeCount,2)
  assert.ok(willow.length>initial)
  assert.equal(hydro.tributaries[1].treeCount,0)
  s.bankGrowth=.96
  forest.update(1)
  assert.equal(s.treeCover,1)
  assert.ok(scene.getObjectByName('Flowers').count>0)
  for(const name of ['Spring alder','Spring willow']){
    const {x,y,z}=scene.getObjectByName(name).position
    assert.equal(hydro.depth(x,z),0)
    assert.equal(hydro.ground(x,z),y)
    assert.ok(Math.hypot(x-s.x,z-s.z)<4.5)
  }
  // After showers the pond surface can rise within 3 cm of dry roots.
  // Keep the benefit through these small waterline fluctuations.
  const mid=(N-1)/2
  for(let dx=-3;dx<=3;dx+=S)for(let dz=-3;dz<=3;dz+=S){
    if(Math.hypot(dx,dz)<=2.85)hydro.water[mid+(s.x+dx)/S+N*(mid+(s.z+dz)/S)]=.24+.91-.027
  }
  forest.syncSprings()
  assert.equal(s.treeCover,1)
  // Soil remains damp but open water at the root has disappeared.
  headwater(hydro,false)
  forest.syncSprings()
  assert.equal(s.treeCover,0)
})

test('removing a pioneer costs local retention and survives a save until the bank recovers',()=>{
  const a=valley('logged'),s=headwater(a.hydro,true,1.45,.17)
  s.bankGrowth=.97
  a.forest.syncSprings()
  assert.equal(s.treeCover,1)
  const tree=a.timber.byId.get('spring0_0')
  a.hydro.dig(tree.a.x,tree.a.z,.8,1)
  a.forest.syncSprings()
  assert.equal(tree.state,'falling')
  assert.equal(s.treeCount,1)
  assert.equal(s.treeCover,.5)
  const weather=a.hydro.weatherState(),wood=a.timber.state()
  const b=valley('logged')
  b.hydro.bed.set(a.hydro.bed)
  b.hydro.water.set(a.hydro.water)
  b.hydro.restoreWeather(JSON.parse(JSON.stringify(weather)))
  b.forest.syncSprings()
  b.timber.restore(wood)
  b.forest.syncSprings()
  const restored=b.hydro.tributaries[0]
  assert.equal(restored.treeCover,.5)
  assert.equal(restored.pioneers.length,2)
  assert.equal(b.timber.byId.get(tree.id).state,'falling')
  restored.bankGrowth=1
  b.forest.syncSprings()
  assert.equal(restored.treeCount,1)
  restored.bankGrowth=.12
  b.forest.syncSprings()
  restored.bankGrowth=.44
  b.forest.syncSprings()
  assert.equal(restored.treeCount,2)
  assert.equal(restored.pioneers.length,3)
  assert.equal(b.timber.byId.get('spring0_2').state,'rooted')
  assert.equal(weather.sites[0].pioneers.length,2)
})

test('only a minority of new scrub returns and it waits for dry, established ground',()=>{
  const {hydro,scene,forest}=valley('expert'),scrub=scene.getObjectByName('Scrub')
  const survivors=scrub.count
  hydro.recoveryAt=()=>.4
  forest.update(1)
  assert.equal(scrub.count,survivors)
  hydro.recoveryAt=()=>1
  forest.update(2)
  const share=(scrub.count-survivors)/(scrub.instanceMatrix.count-survivors)
  assert.ok(share>.35&&share<.5)
  hydro.depth=()=>.01
  forest.update(3)
  assert.ok(scrub.count<=survivors)
})

test('a beaver cut leaves the stump at rest through motion, branch harvest and reload',()=>{
  const {scene,forest,timber,bodies}=valley('expert')
  const tree=bodies.find(b=>b.species==='forage')
  const slot=bodies.indexOf(tree)+1
  const mesh=scene.getObjectByName('Forest fringe')
  const {timberSlot,position}=mesh.geometry.attributes
  assert.equal(timber.gnaw(tree,.4),false)
  forest.update(.1)
  assert.ok(scene.getObjectByName('Beaver shavings').geometry.drawRange.count>0)
  assert.ok(!timberSlot.array.includes(slot))
  assert.equal(timber.gnaw(tree,.6),true)
  timber.step(1/30)
  forest.update(.2)
  const first=timberSlot.array.indexOf(slot),last=timberSlot.array.lastIndexOf(slot)
  assert.ok(first>=0&&last>first)
  assert.equal(timberSlot.getX(last+1),0)
  // The cut rings initially meet. Only the upper ring gets the transform.
  for(const key of ['getX','getY','getZ'])assert.equal(position[key](first+1),position[key](last+2))
  const version=position.version
  const baseIndex=mesh.geometry.index.version
  for(let n=0;n<160&&tree.state!=='loose';n++)timber.step(1/30)
  assert.equal(tree.state,'loose')
  while(timber.takeBranch(tree)){}
  forest.update(6)
  assert.equal(position.version,version)
  assert.ok(mesh.geometry.index.version>baseIndex)
  const saved=timber.state(),copy=valley('expert')
  copy.timber.restore(saved)
  copy.forest.update(6)
  const reloaded=copy.scene.getObjectByName('Forest fringe').geometry
  assert.deepEqual(reloaded.attributes.timberSlot.array,timberSlot.array)
  assert.deepEqual(reloaded.index.array,mesh.geometry.index.array)
  assert.deepEqual(reloaded.attributes.position.array,position.array)
})

test('wide survey trims crossed plant cards without dropping sites or changing timber',()=>{
  const {scene,forest,timber}=valley('expert')
  const grass=scene.getObjectByName('Grass')
  forest.update(1)
  const saved=timber.state(),sites=grass.count
  forest.update(1,0,60)
  assert.equal(grass.geometry.drawRange.count,6)
  forest.update(1,0,52)
  assert.equal(grass.geometry.drawRange.count,6)
  forest.update(1,0,40)
  assert.equal(grass.geometry.drawRange.count,12)
  const ferns=scene.getObjectByName('Ferns')
  const matrices=ferns.instanceMatrix.array.slice()
  for(const p of [presets.performance,presets.cinematic,presets.high]){
    forest.setGraphics(p)
    forest.update(1,0,85)
    assert.equal(ferns.castShadow,p!==presets.performance)
    assert.equal(grass.castShadow,false)
    assert.equal(grass.geometry.drawRange.count,p===presets.cinematic?12:6)
    assert.equal(grass.count,sites)
    assert.deepEqual(ferns.instanceMatrix.array,matrices)
    assert.deepEqual(timber.state(),saved)
  }
})
