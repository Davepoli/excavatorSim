import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { makeDust } from '../dust.js'

test('dust is restricted to dry bare soil, dissipates and stays within the particle budget',()=>{
  const scene=new Scene()
  const sim={depth:x=>x>4?.2:0,moisture:z=>z<0?.85:0,recoveryAt:(x,z)=>z>0?.5:0,ground:()=>0}
  const dust=makeDust(scene,sim),mesh=scene.getObjectByName('Dry soil dust')
  dust.disturb(5,0)
  dust.disturb(-1,0)
  dust.disturb(1,1)
  dust.update(.1)
  assert.equal(mesh.visible,false)
  for(let i=0;i<100;i++)dust.disturb(1,0)
  dust.update(.1)
  assert.equal(mesh.visible,true)
  assert.equal(mesh.geometry.instanceCount,64)
  assert.ok(mesh.geometry.attributes.puff.array.every(Number.isFinite))
  dust.update(2)
  assert.equal(mesh.visible,false)
})
