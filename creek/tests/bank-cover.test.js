import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {Timber} from '../timber.js'
import {makeBankCover} from '../bankCover.js'

const index=(x,z)=>(N*N-1)/2+Math.round(z/S)*N+Math.round(x/S)
function bank(logged=true){
  const grid=()=>new Float32Array(N*N)
  const sim=Object.assign(Object.create(Hydro.prototype),{
    logged,bed:grid(),original:grid(),initialWater:grid(),water:grid(),rutDepth:grid()
  })
  if(logged)sim.recovery=grid()
  const timber=new Timber(sim)
  function tree(id,x,z,kind='tree'){
    const y=sim.ground(x,z)
    return timber.add({id,kind,a:[x,y,z],b:[x,y+5,z],radius:.18,species:'alder'})
  }
  return {sim,timber,tree}
}

test('bank protection follows logged islands, Classic grass and the initial waterline',()=>{
  const cleared=index(-8,0),island=index(19,-13),creek=index(0,0)
  for(const logged of [true,false]){
    const {sim,timber}=bank(logged)
    sim.initialWater[creek]=.25
    const {cover,update}=makeBankCover(sim,timber)
    assert.ok(cover instanceof Float32Array&&cover.length===N*N)
    assert.equal(cover[creek],0)
    assert.ok(cover[island]>.5)
    if(logged)assert.equal(cover[cleared],0)
    else assert.equal(cover[cleared],cover[island])
    sim.bed[island]=-.025
    update()
    assert.ok(cover[island]>.5,'small losses leave the root mat intact')
    sim.bed[island]=-.24
    update()
    assert.equal(cover[island],0)
  }
})

test('local recovery stabilizes a cut while adjacent bare, rutted and submerged ground stays weaker',()=>{
  const {sim,timber}=bank()
  const {cover,update}=makeBankCover(sim,timber)
  const cut=index(-12,-2)
  for(let i=cut;i<=cut+3;i++){
    sim.bed[i]=-.9+(i-cut)*.2
    if(i>cut)sim.recovery[i]=1
  }
  sim.rutDepth[cut+2]=.12
  sim.water[cut+3]=.5
  update()
  assert.equal(cover[cut],0)
  assert.ok(cover[cut+1]>.6)
  assert.ok(cover[cut+2]<cover[cut+1]*.5)
  assert.equal(cover[cut+3],0)
  sim.recovery[cut+1]=0
  update()
  assert.equal(cover[cut+1],0)
})

test('living roots can bind a reshaped bank but a dropped tree or stump cannot',()=>{
  const {sim,timber,tree}=bank()
  const {cover,update}=makeBankCover(sim,timber)
  sim.bed.fill(-.8)
  const a=tree('a',-8,0)
  tree('stump',-4,0,'stump')
  const i=index(-8,0)
  update()
  assert.ok(cover[i]>.8&&cover[i+2]>0&&cover[i+2]<cover[i])
  assert.equal(cover[index(-4,0)],0)
  const before=cover[i]
  const b=tree('b',-7.5,0)
  update()
  assert.ok(cover[i]>before&&cover.every(v=>v>=0&&v<=1))
  timber.fell(b,new Vector3(1,0,0))
  update()
  assert.equal(cover[i],before)
  timber.fell(a,new Vector3(1,0,0))
  update()
  assert.equal(cover[i],0)
})

test('gradual scour weakens rooted protection and eventually undermines a real Timber body',()=>{
  const {sim,timber,tree}=bank()
  const a=tree('a',-8,0),i=index(-8,0)
  const {cover,update}=makeBankCover(sim,timber)
  const strong=cover[i]
  for(let step=1;step<=8;step++){
    sim.bed.fill(-step*.04)
    timber.inspect(a,.5)
    update()
    if(step===2)assert.ok(cover[i]>strong*.75)
    if(step===5){
      assert.equal(a.state,'rooted')
      assert.ok(cover[i]>0&&cover[i]<strong*.5)
    }
  }
  assert.equal(a.state,'falling')
  assert.equal(a.cause,'Undercut roots')
  assert.equal(cover[i],0)
})
