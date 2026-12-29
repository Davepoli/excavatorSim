import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Matrix4} from 'three'
import {N} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeColony} from '../beavers.js'
import {makeEcology} from '../ecology.js'

// A side stream flowing east, well outside the natural site survey strip.
// Freeze the water solver so each test controls exactly when a leak seals.
function fixture(stock=true){
  const transfers=[],x=-14,z=-17
  const hydro={
    flowZ:new Float32Array(N*N),ground:()=>0,moisture:()=>.5,
    depth:(u,v)=>u< -12&&Math.abs(v-z)<2.5?.24:0,
    dig(x,z,r,amount){
      const actual=amount*.6
      transfers.push({x,z,amount:-actual})
      return actual
    },
    drop(x,z,r,amount){transfers.push({x,z,amount});return amount}
  }
  const timber=new Timber(hydro),sticks=[]
  const support=timber.add({kind:'log',id:'frame',a:[x,.14,z+2],b:[x,.14,z-2],radius:.16})
  const gap={x,z,y:.17,need:.22,upX:-1,upZ:0}
  const site={id:support.id,x,z,angle:Math.PI/2,gaps:[gap]}
  const sites=[site]
  timber.damSites=()=>sites
  let tree
  if(stock){
    tree=timber.add({kind:'tree',species:'willow',id:'stock',radius:.22,
      a:[x+3,.19,z-3],b:[x+3,.19,z+3]})
    tree.state='loose'
  }
  const colony=makeColony(hydro,timber,sticks)
  return {hydro,timber,colony,tree,support,sites,site,gap,transfers,sticks}
}
function until(colony,stop){
  for(let i=0;i<800;i++){
    colony.advance(.125)
    if(stop())return
  }
  assert.fail('work did not progress within 100 seconds')
}

test('a player leak takes priority, consumes real branches, and accepts only sediment from upstream',()=>{
  const {hydro,timber,colony,tree,site,gap,transfers,sticks}=fixture()
  // The competing natural reach would normally be chosen immediately.
  const depth=hydro.depth
  hydro.depth=(x,z)=>Math.abs(x)<2&&z===-12?.32:depth(x,z)
  hydro.flowZ.fill(.5)
  assert.equal(timber.beaverBrush,sticks)
  until(colony,()=>colony.workers.some(w=>w.phase==='trim'))
  assert.equal(tree.harvest,0)
  until(colony,()=>colony.workers.some(w=>w.phase==='carry'))
  assert.equal(tree.harvest,1/tree.yield)
  assert.equal(sticks.length,0)
  // Another piece of timber plugs the first hole while the beaver swims.
  site.gaps=[{...gap,z:gap.z+1}]
  until(colony,()=>sticks.length>0)
  assert.equal(sticks[0].packed,true)
  assert.equal(sticks[0].z,gap.z+1)
  assert.equal(sticks[0].y,gap.y)
  assert.ok(Math.abs(sticks[0].a-site.angle)<.35)
  assert.equal(transfers.length,0)
  until(colony,()=>sticks[0].mud>0)
  assert.equal(transfers.length,2)
  assert.ok(transfers[0].x<gap.x-1)
  assert.equal(transfers[1].x,gap.x)
  assert.equal(transfers[1].z,sticks[0].z)
  assert.equal(transfers[1].amount,-transfers[0].amount)
  assert.ok(sticks[0].mud<=.064)
})

test('colony ignores drifting or sealed supports and cannot pack a gap without timber stock',()=>{
  const {support,site,tree,colony,sticks}=fixture()
  support.va.x=.8
  colony.advance(30)
  assert.equal(tree.harvest,0)
  support.va.x=0;site.gaps=[]
  colony.advance(30)
  assert.equal(sticks.length,0)
  const barren=fixture(false)
  barren.colony.advance(70)
  assert.equal(barren.sticks.length,0)
  assert.equal(barren.transfers.length,0)
})

test('two supports share a leak budget and removing them unseats brush without erasing deposited soil',()=>{
  const {colony,timber,transfers,sticks,sites,site,support,tree}=fixture()
  const second=timber.add({kind:'log',id:'second',a:[site.x+.24,.14,site.z+2],
    b:[site.x+.24,.14,site.z-2],radius:.16})
  sites.push({...site,id:second.id,x:site.x+.24})
  colony.advance(135)
  assert.equal(colony.dams.length,1)
  assert.equal(sticks.length,3)
  assert.equal(transfers.length,6)
  assert.equal(Math.round(tree.harvest*tree.yield),3)
  support.state='held'
  colony.advance(6)
  assert.ok(sticks.every(s=>!s.removed&&s.log===second.id))
  sites.length=0
  colony.advance(7)
  assert.ok(sticks.every(s=>s.removed))
  assert.equal(colony.dams[0].loads,0)
  assert.equal(transfers.length,6)
})

test('a lost support interrupts a mud run and leaves the upstream bed untouched',()=>{
  const {colony,transfers,sticks,sites}=fixture()
  until(colony,()=>colony.workers.some(w=>w.phase==='carryMud'))
  sites.length=0
  colony.advance(15)
  assert.ok(sticks[0].removed)
  assert.equal(transfers.length,0)
  assert.ok(colony.workers.every(w=>w.task===-1))
})

test('beavers appear on schedule, render packed brush at its leak, and resume a saved mud run once',t=>{
  // The headless scene needs a canvas shim only for the foliage atlas.
  const ctx=new Proxy({}, {get:(_,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}})
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  const {hydro,timber,transfers,site}=fixture()
  const scene=new Scene(),eco=makeEcology(scene,hydro,timber)
  eco.update(20,40)
  assert.equal(eco.watch(),null)
  assert.equal(timber.beaverBrush.length,0)
  for(let i=0;i<480&&!eco.workers.some(w=>w.phase==='carryMud');i++)eco.update(.125,46)
  assert.match(eco.watch().activity,/Carrying mud/)
  assert.equal(scene.getObjectByName('Mud for the log dam').count,1)
  const mesh=scene.getObjectByName('Woven branch dam'),matrix=new Matrix4()
  assert.equal(mesh.count,1)
  mesh.getMatrixAt(0,matrix)
  assert.ok(Math.abs(matrix.elements[13]-site.gaps[0].y)<1e-5)
  const saved=JSON.parse(JSON.stringify(eco.state()))
  const restored=makeEcology(new Scene(),hydro,timber)
  restored.restore(saved)
  assert.equal(transfers.length,0)
  site.gaps=[]
  for(let i=0;i<80;i++)restored.update(.125,46)
  assert.equal(transfers.length,2)
  assert.equal(restored.habitat().loads,1)
  assert.equal(timber.beaverBrush.length,1)
})
