import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { channel, Hydro } from '../hydro.js'
import { Timber } from '../timber.js'
import { makeMallards } from '../mallards.js'
import { makeEagle } from '../eagle.js'
import { makeSound } from '../sound.js'

// Keep the water deep enough for both species, so the recovery threshold
// is the only factor limiting their arrival.
function valley(){
  const scene=new Scene()
  const hydro={logged:true,habitatRecovery:0,
    depth(x,z){return Math.abs(x-channel(z))<2.35?.44:0},
    ground(x,z){return this.depth(x,z)?-.44:.2}
  }
  const timber=new Timber(hydro)
  function grow(){
    for(const z of [-14,-9,10,15]){
      const x=channel(z)+Math.sign(z)*3.65,y=hydro.ground(x,z)
      timber.add({kind:'tree',species:'willow',id:'sapling'+z,
        a:[x,y,z],b:[x,y+3.26,z],radius:.11})
    }
  }
  return {scene,hydro,timber,grow}
}

test('logged pools admit one pair at a time, retaining arrival intervals across saves',()=>{
  const {scene,hydro}=valley(),ducks=makeMallards(scene,hydro)
  hydro.habitatRecovery=.11
  ducks.update(300,2)
  assert.equal(ducks.watch(),null)
  hydro.habitatRecovery=.12
  ducks.update(12,1)
  assert.equal(ducks.settled,2)
  hydro.habitatRecovery=.44
  ducks.update(75,2)
  assert.equal(ducks.settled,2)
  hydro.habitatRecovery=.45
  ducks.update(12,2)
  assert.equal(ducks.settled,4)
  const restored=makeMallards(new Scene(),hydro)
  restored.restore(JSON.parse(JSON.stringify(ducks.state())))
  hydro.habitatRecovery=1
  for(const birds of [ducks,restored]){
    birds.update(15,3)
    assert.equal(birds.state().flock.length,4)
    birds.update(14,3)
    assert.equal(birds.settled,6)
  }
  assert.deepEqual(restored.state(),ducks.state())
})

test('logged eagle waits for recovery and a second stage before entering the valley',()=>{
  const {scene,hydro,timber,grow}=valley()
  grow()
  const eagle=makeEagle(scene,hydro,timber)
  const root=scene.getObjectByName('White-tailed eagle')
  assert.equal(root.visible,false)
  assert.equal(scene.getObjectByName('River fish').visible,false)
  hydro.habitatRecovery=.34
  eagle.update(300,3)
  assert.equal(eagle.watch(),null)
  hydro.habitatRecovery=1
  eagle.update(60,1)
  assert.equal(eagle.watch(),null)
  const empty=eagle.state()
  eagle.update(1,2)
  assert.equal(root.visible,true)
  assert.equal(eagle.watch().activity,'Flying into the valley')
  const arrival=JSON.parse(JSON.stringify(eagle.state()))
  eagle.restore(empty)
  assert.equal(eagle.watch(),null)
  assert.equal(root.visible,false)
  eagle.restore(arrival)
  assert.equal(root.visible,true)
  for(let i=0;i<280;i++){
    eagle.update(.1,2)
    assert.notEqual(eagle.state().mode,'hunt')
  }
})

test('eagle finds newly mature perches and only fishes after further growth',()=>{
  const {scene,hydro,timber,grow}=valley()
  const eagle=makeEagle(scene,hydro,timber)
  hydro.habitatRecovery=.35
  eagle.update(35,2)
  assert.equal(eagle.watch().activity,'Soaring above the valley')
  grow()
  let perched=false
  for(let i=0;i<800;i++){
    eagle.update(.1,2)
    perched ||= eagle.watch().perched
    assert.notEqual(eagle.state().mode,'hunt')
  }
  assert.ok(perched)
  hydro.habitatRecovery=.55
  for(let i=0;i<1500;i++){
    eagle.update(.1,2)
    if(eagle.watch().caught)return
  }
  assert.fail('eagle did not catch any fish')
})

async function mixer(t){
  // Capture mixer gains without opening a device or fetching sound files.
  const gains=new Map(),voices=[]
  const param=()=>({value:0,setTargetAtTime(v){this.value=v}})
  const node=()=>({connect(){}})
  let context
  class MockContext {
    constructor(){context=this;this.currentTime=0}
    resume(){}
    createGain(){return {...node(),gain:param()}}
    createStereoPanner(){return {...node(),pan:param()}}
    createBiquadFilter(){return {...node(),frequency:param(),Q:param()}}
    createDynamicsCompressor(){return {...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}}}
    createBufferSource(){return {playbackRate:param(),connect(n){this.volume=n.gain},
      start(){gains.set(this.buffer.name,this.volume);voices.push(this)}}}
    createBuffer(channels,length,sampleRate){
      const data=Array.from({length:channels},()=>new Float32Array(length))
      return {duration:length/sampleRate,sampleRate,getChannelData:i=>data[i]}
    }
    decodeAudioData(name){return {...this.createBuffer(1,4000,1000),name}}
  }
  const stub={
    AudioContext:MockContext,window:{},
    document:{getElementById:()=>({querySelector(){return this},setAttribute(){}})},
    fetch:async path=>({arrayBuffer:()=>path})
  }
  for(const [key,value] of Object.entries(stub)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key])
    globalThis[key]=value
  }
  const hydro=new Hydro('logged')
  const camera={matrixWorld:{elements:[1,0,0]}}
  const motion={drive:0,turn:0,swing:0,hydraulic:0,dig:0,dump:0,wet:0}
  const op={root:{position:{x:-7,z:0}},motion,load:0}
  const sound=makeSound(hydro,op)
  sound.toggle()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(sound.active)
  function tick(){
    context.currentTime++
    sound.update(camera,0,null,null,null,[])
  }
  return {hydro,op,motion,tick,gains,voices}
}

test('logged soundscape has no woodland calls at the start and tolerates an absent eagle',async t=>{
  const {hydro,tick,gains}=await mixer(t)
  function woods(h){
    hydro.habitatRecovery=h
    tick()
    return gains.get('assets/audio/woods.wav').value
  }
  assert.equal(woods(0),0)
  const midway=woods(.45),full=woods(1)
  assert.ok(midway>0 && midway<full)
  hydro.logged=false
  assert.equal(woods(0),full)
})

test('compact grading blends continuous soil and muck loops only when the blade moves material',async t=>{
  const {op,motion,tick,voices}=await mixer(t)
  op.compact=true
  Object.assign(motion,{drive:.7,blade:0,bladeX:-5,bladeZ:0,bladeWet:0})
  tick()
  const engine=voices.find(v=>v.buffer.name==='assets/audio/diesel.wav')
  const unloaded=engine.playbackRate.value,before=voices.length
  motion.blade=.9
  tick()
  assert.ok(engine.playbackRate.value>unloaded)
  const [scrape,muck]=voices.slice(before)
  assert.ok(scrape.loop&&muck.loop)
  const dry=scrape.volume.value
  assert.ok(dry>0&&dry<.15)
  assert.equal(muck.volume.value,0)
  motion.bladeWet=1
  for(let i=0;i<15;i++)tick()
  assert.ok(scrape.volume.value>0&&scrape.volume.value<dry)
  assert.ok(muck.volume.value>0&&muck.volume.value<.1)
  motion.blade=0
  tick()
  assert.equal(muck.volume.value+scrape.volume.value,0)
  motion.blade=.6
  tick()
  assert.ok(muck.volume.value>0)
  op.compact=false
  tick()
  assert.equal(muck.volume.value+scrape.volume.value,0)
  assert.equal(voices.length,before+2)
})
