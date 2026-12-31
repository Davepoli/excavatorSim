import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Hydro,channel} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeEagle} from '../eagle.js'

function valley() {
  const hydro=new Hydro()
  const timber=new Timber(hydro)
  for(const z of [-14,-9,10,15]){
    const x=channel(z)+Math.sign(z)*3.65,y=hydro.ground(x,z)
    timber.add({kind:'tree',species:'forage',id:'alder'+z,
      a:[x,y,z],b:[x,y+5.25,z],radius:.1})
  }
  return {hydro,timber,eagle:makeEagle(new Scene(),hydro,timber)}
}

test('white-tailed eagle fishes in open water and carries its catch to a perch',()=>{
  const {hydro,timber,eagle}=valley()
  const activities=new Set()
  for(let i=0;i<1500;i++){
    eagle.update(.1,2,[])
    const p=eagle.watch()
    const above=p.y-hydro.ground(p.x,p.z)-hydro.depth(p.x,p.z)
    assert.ok(above>.25)
    if(p.activity==='Fishing')assert.ok(hydro.depth(p.x,p.z)>.1)
    for(const tree of timber.byId.values()){
      if(p.y<tree.b.y)assert.ok(Math.hypot(p.x-tree.a.x,p.z-tree.a.z)>1)
    }
    activities.add(p.activity)
  }
  for(const label of ['Fishing','Carrying a fish','Feeding on fish'])
    assert.ok(activities.has(label),label)
})

test('losing a perch or a nearby bucket triggers escape, and flight resumes from a save',()=>{
  const {timber,eagle}=valley()
  assert.equal(eagle.watch().perched,true)
  const p=eagle.watch(),initial=eagle.state()
  eagle.update(.1,1,[{x:p.x,z:p.z,radius:2}])
  assert.equal(eagle.watch().activity,'Flying to safety')
  eagle.restore(initial)
  timber.byId.get(initial.perch).state='falling'
  eagle.update(.2,1,[])
  assert.equal(eagle.watch().perched,false)
  const flying=JSON.parse(JSON.stringify(eagle.state()))
  for(let i=0;i<20;i++)eagle.update(.9,1,[])
  const observed=eagle.watch()
  eagle.restore(flying)
  for(let i=0;i<20;i++)eagle.update(.9,1,[])
  assert.deepEqual(eagle.watch(),observed)
})

test('with no surviving perch, the bird continues soaring',()=>{
  const {timber,eagle}=valley()
  for(const tree of timber.byId.values())tree.state='loose'
  for(let i=0;i<50;i++)eagle.update(.9,1,[])
  assert.equal(eagle.watch().activity,'Soaring above the valley')
})

test('eagle avoids frozen fishing lanes',()=>{
  const {hydro,eagle}=valley()
  hydro.iced=()=>true
  for(let j=0;j<500;j++){
    eagle.update(.3,2,[])
    assert.notEqual(eagle.state().mode,'hunt')
  }
})

test('night keeps an eagle on a safe perch, with escape and dawn departure intact',()=>{
  const {hydro,eagle}=valley()
  hydro.climate.solar.day=0
  eagle.update(60,2)
  const p=eagle.watch(),sleeping=eagle.state()
  assert.equal(p.activity,'Roosting')
  eagle.update(.1,2,[{x:p.x,z:p.z,radius:2}])
  assert.equal(eagle.watch().activity,'Flying to safety')
  eagle.restore(sleeping)
  hydro.climate.solar.day=.55
  eagle.update(1,2)
  assert.ok(!eagle.watch().perched)
})
