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
