import test from 'node:test'
import assert from 'node:assert/strict'
import {goals,restoration} from '../restoration.js'

test('even a huge flood cannot earn greenery or wildlife credit',()=>{
  assert.equal(restoration(0).percent,0)
  assert.equal(restoration(500).percent,25)
  assert.equal(restoration(10000).percent,35)
  assert.equal(restoration(500,goals,6).percent,90)
})

test('all six current habitat conditions count and none can substitute for another',()=>{
  const score=s=>restoration(s.area,s,s.ducks)
  const abundant=Object.fromEntries(Object.entries(goals).map(([k,v])=>[k,v*2]))
  assert.equal(score(goals).percent,100)
  assert.equal(score(abundant).percent,100)
  for(const key of Object.keys(goals)){
    assert.ok(score({...abundant,[key]:goals[key]-.25}).percent<100,key)
  }
  assert.equal(score({...goals,trees:0}).greenery,20)
  assert.equal(score({...goals,loads:0,ducks:0}).wildlife,0)
})

test('small wetlands register immediately and one pond cannot restore a whole logged valley',()=>{
  assert.equal(restoration(175,goals,6,null,true).percent,25)
  assert.equal(restoration(700,goals,6,null,true).percent,100)
  assert.ok(restoration(4,{},0,{dams:0,channels:0}).percent>0)
  assert.ok(restoration(370,goals,6,{dams:1,channels:1}).percent<50)
})

test('Expert credits connected works anywhere and permits different mixes',()=>{
  const score=(dams,channels,area=900)=>restoration(area,goals,6,{dams,channels})
  for(const [d,c] of [[3,3],[2,4],[4,2],[5,1]])assert.equal(score(d,c).percent,100)
  for(const [d,c] of [[1,6],[2,3],[6,0],[0,9]])assert.ok(score(d,c).percent<100)
  assert.ok(score(7,7,899).percent<100)
  assert.equal(score(7,7).percent,100)
})
