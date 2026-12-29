import test from 'node:test'
import assert from 'node:assert/strict'
import {encodeSave,decodeSave} from '../saveCodec.js'
import {N} from '../hydro.js'
import {makeRecovery} from '../recovery.js'
import {Timber} from '../timber.js'

test('a full POST snapshot retains the seven grids and decodes a data-only GET',()=>{
  const arrays=Array.from({length:7},(_,k)=>Float32Array.from({length:N*N},(_,i)=>Math.sin(k+i)))
  const sim={logged:true,terraced:true,bed:arrays[0],water:arrays[1],original:arrays[0].slice(),
    initialWater:arrays[1].slice()}
  const recovery=makeRecovery(sim)
  sim.recovery[100]=.57
  sim.projects.placeCell(55,.125)
  const meta={name:'Močiar na Štedrý deň',level:'expert',image:'data:image/jpeg;base64,abc='}
  const data={version:6,arrays,recovery:recovery.state(),wood:new Timber(sim).state(),
    eco:{plants:[[],[]]},machine:{blade:undefined}}
  const text=encodeSave({meta,data})
  assert.equal(typeof text,'string')
  const post=JSON.parse(text)
  assert.deepEqual(post.meta,meta)
  assert.equal(post.data.arrays.length,7)
  for(const entry of post.data.arrays){
    assert.equal(entry.$array,'Float32Array')
    assert.equal(atob(entry.base64).length,N*N*4)
  }
  const loaded=decodeSave(JSON.stringify(post.data))
  assert.deepEqual(loaded,data)
  loaded.arrays[0][0]=42
  assert.equal(arrays[0][0],0)
})

test('nested offset views preserve bytes without serializing neighboring samples',()=>{
  const values=[Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,
    Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array].map(Type=>{
    const raw=new Uint8Array(Type.BYTES_PER_ELEMENT*9)
    raw.fill(255)
    raw[4*Type.BYTES_PER_ELEMENT]=17
    return new Type(raw.buffer).subarray(2,7)
  })
  const nested={samples:[values],empty:new Uint8Array(0)}
  const copy=decodeSave(encodeSave(nested))
  assert.deepEqual(copy,nested)
  for(const [i,view] of copy.samples[0].entries()){
    const original=values[i]
    assert.equal(view.buffer.byteLength,original.byteLength)
    assert.deepEqual(new Uint8Array(view.buffer),new Uint8Array(original.buffer,original.byteOffset,original.byteLength))
  }
})

test('special scalar values survive without changing ordinary strings or nulls',()=>{
  const data={optional:undefined,items:[undefined,NaN,Infinity,-Infinity,-0,0,'-0','Infinity',null]}
  assert.deepEqual(decodeSave(encodeSave(data)),data)
  assert.throws(()=>decodeSave('{"$array":"constructor","base64":""}'))
  assert.throws(()=>decodeSave('{"$array":"Float64Array","base64":"AQ=="}'))
  assert.throws(()=>decodeSave('{"$array":"Uint8Array","base64":"!"}'))
})
