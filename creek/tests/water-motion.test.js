import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {N} from '../hydro.js'
import {presets} from '../graphics.js'
import {surfaceLayer} from '../waterline.js'
import {makeWaterMotion,spillPower,surfaceTrails} from '../waterMotion.js'
import {rippleMap,whitewaterPixels,bankExtension} from '../waterSurface.js'

const count=N*N,center=(count-1)/2
const field=()=>new Float32Array(count)
function channel(){
  const sim={bed:field(),water:field().fill(.3),flowX:field(),flowZ:field(),ice:field(),iceActive:false}
  const fluid=new Float32Array(count*4)
  for(let i=0;i<count;i++)fluid[4*i+2]=1
  return {sim,fluid}
}

test('the water texture uploads repeatable, mipmapped slopes and foam',()=>{
  const map=rippleMap()
  assert.ok(map.version>0)
  assert.ok(map.generateMipmaps)
  assert.equal(map.wrapS,T.RepeatWrapping)
  assert.equal(map.wrapT,T.RepeatWrapping)
  assert.deepEqual(map.image.data,rippleMap().image.data)
  for(let j=0;j<4;j++){
    const bins=new Set()
    for(let i=j;i<map.image.data.length;i+=4)bins.add(map.image.data[i])
    assert.ok(bins.size>150)
  }
})

test('the preview bakes new foam in place of the old grain without losing the original map',()=>{
  const {image}=rippleMap(),base=image.data.slice()
  const preview=whitewaterPixels(image)
  assert.deepEqual(preview,whitewaterPixels(image))
  assert.deepEqual(image.data,base)
  assert.equal(preview.length,base.length)
  assert.notDeepEqual(preview,base)
  for(let i=0;i<base.length;i+=4){
    assert.equal(preview[i],base[i])
    assert.equal(preview[i+1],base[i+1])
  }
})

test('a diagonally connected dry corner cannot lift the water mesh up the bank',()=>{
  const {bed,water}=channel().sim
  water.fill(0)
  bed[center]=2
  for(const off of [1-N,N-1]){
    water[center+off]=.25
    bed[center+off]=.5
    assert.equal(bankExtension(bed,water,center,N),.75)
    water[center+off]=0
  }
  // Opposite diagonal is not an edge of PlaneGeometry.
  water[center+N+1]=.5
  assert.equal(bankExtension(bed,water,center,N),1.93)
  // Two disconnected pools on opposite sides still have a dry divide.
  water[center+N-1]=water[center-N+1]=.25
  bed[center+N-1]=1.25
  assert.equal(bankExtension(bed,water,center,N),.75)
  assert.equal(bed[center],2)
  assert.equal(water[center],0)
  bed[center]=0
  assert.equal(bankExtension(bed,water,center,N),-.07)
})

test('shoreline extension does not wrap across the edges of the valley',()=>{
  const {bed,water}=channel().sim
  water.fill(0)
  for(const i of [N,2*N-1]){
    bed[i]=1
    water[i]=.25
    assert.equal(bankExtension(bed,water,i,N),1-.07)
  }
  assert.equal(bankExtension(bed,water,0,N),-.07)
  assert.equal(bankExtension(bed,water,count-1,N),-.07)
})

test('falling water keeps its slope across the dry triangle at either bank',()=>{
  for(const [key,axis,side] of [['flowZ',N,1],['flowX',1,N]]){
    const {sim,fluid}=channel()
    const lip=center-axis
    sim.bed[lip]=.5
    sim[key][lip]=.5
    for(const i of [lip,center])sim.water[i+side]=sim.water[i-side]=0
    const before=structuredClone(sim)
    const falls=new Uint16Array(count*2),trails=surfaceTrails(sim,fluid)
    const hits=[]
    const field=trails.step(.15,i=>hits.push(i),falls)
    for(const offset of [side,-side]){
      assert.equal(falls[2*(lip+offset)],65535)
      assert.equal(falls[2*(center+offset)+1],65535)
      assert.equal(field[3*(center+offset)],0)
    }
    assert.deepEqual(hits,[center])
    assert.deepEqual(sim,before)
    // A real wetted or ice-covered neighbour has its own surface.
    sim.water[lip+side]=sim.water[center+side]=.1
    sim.iceActive=true
    sim.ice[lip-side]=sim.ice[center-side]=.8
    trails.step(.15,()=>{},falls)
    assert.equal(falls.filter(Boolean).length,2)
  }
})

test('the waterfall mask connects a flowing lip to its landing and clears without a drop',()=>{
  const falls=new Uint16Array(count*2)
  for(const [offset,key,sign] of [[-1,'flowX',1],[1,'flowX',-1],[-N,'flowZ',1],[N,'flowZ',-1]]){
    const {sim,fluid}=channel()
    const lip=center+offset
    const trails=surfaceTrails(sim,fluid)
    const advance=()=>trails.step(.15,()=>{},falls)
    sim.bed[lip]=.5
    advance()
    assert.ok(!falls.some(Boolean))
    sim[key][offset<0?lip:center]=.4*sign
    const before=structuredClone(sim)
    const activity=advance()
    assert.deepEqual(sim,before)
    assert.equal(falls[2*lip],65535)
    assert.equal(falls[2*center+1],65535)
    assert.equal(falls.filter(Boolean).length,2)
    assert.deepEqual(activity,surfaceTrails(sim,fluid).step(.15,()=>{}))
    sim.water[center]+=.5
    advance()
    assert.ok(!falls.some(Boolean))
    sim.water[center]=.30
    sim.iceActive=true
    sim.ice[center]=.8
    advance()
    assert.ok(!falls.some(Boolean))
  }
})

test('only incoming discharges down a free surface drop generate spray',()=>{
  for(const [offset,key,sign] of [[-1,'flowX',1],[1,'flowX',-1],[-N,'flowZ',1],[N,'flowZ',-1]]){
    const {sim}=channel(),face=offset<0?center+offset:center
    sim.bed[center+offset]=.2
    assert.equal(spillPower(sim,center),0)
    sim[key][face]=-sign*.5
    assert.equal(spillPower(sim,center),0)
    sim[key][face]=sign*.5
    assert.ok(spillPower(sim,center)>.08)
    sim.water[center]=.5
    assert.equal(spillPower(sim,center),0)
  }
})

test('foam moves with flow, dissipates and clears on dried or frozen cells',()=>{
  const {sim,fluid}=channel()
  sim.bed[center-N]=.25
  sim.flowZ[center-N]=.43
  const trails=surfaceTrails(sim,fluid),hits=[]
  const advance=()=>trails.step(.15,i=>hits.push(i))
  const initial=advance()[center*3]
  assert.deepEqual(hits,[center])
  sim.flowZ.fill(0)
  const foam=advance()
  assert.ok(foam[center*3]<initial)
  assert.ok(foam[(center+N)*3]>0)
  assert.equal(foam[(center-N)*3],0)
  sim.iceActive=true
  sim.ice[center]=1
  sim.water[center+N]=0
  const clear=advance()
  assert.equal(clear[center*3],0)
  assert.equal(clear[(center+N)*3],0)
  for(let n=0;n<36;n++)advance()
  assert.ok(advance().every(q=>Math.abs(q)<.003))
})

test('surface contacts produce opposite eddies and moving wakes without changing water',()=>{
  const {sim,fluid}=channel()
  const before=structuredClone(sim),trails=surfaceTrails(sim,fluid)
  const current=trails.step(.1,()=>{})
  trails.contact(0,1,0,.2,1)
  trails.contact(0,0,0,.15,1)
  assert.ok(current.every(q=>q===0))
  trails.contact(0,.3,0,.25,1)
  assert.ok(current[center*3+2]>0)
  const left=current[(center+N-1)*3+1],right=current[(center+N+1)*3+1]
  assert.ok(left>0&&right===-left)
  assert.deepEqual(sim,before)
})

test('the preview separates the landing, flat shelf and next smaller step',()=>{
  const {sim,fluid}=channel()
  const falls=new Uint16Array(count*2),lip=center-N,step=center+N
  const trails=surfaceTrails(sim,fluid)
  sim.bed[lip]=.72
  sim.bed[center]=sim.bed[step]=.17
  sim.flowZ[lip]=sim.flowZ[center]=sim.flowZ[step]=.5
  const advance=()=>trails.step(.15,()=>{},falls)
  advance()
  assert.equal(falls[2*lip],65535)
  assert.equal(falls[2*center+1],65535)
  assert.equal(falls[2*center],0)
  assert.equal(falls[2*step+1],0)
  assert.ok(falls[2*step]>0&&falls[2*step]<4096)
  assert.ok(falls[2*(step+N)+1]>falls[2*step])
  sim.water[lip]=0
  sim.iceActive=true
  sim.ice[step]=.8
  advance()
  assert.ok(!falls.some(Boolean))
})

test('the preview smooths compatible currents without changing the original trails or flow',()=>{
  const {sim,fluid}=channel(),k=4*center
  const guide=new Int8Array(count*4),preview=surfaceTrails(sim,fluid),original=surfaceTrails(sim,fluid)
  fluid[k+2]=2
  preview.step(.12,()=>{},undefined,guide)
  assert.equal(guide[k+1],-21)
  original.step(.12,()=>{})
  fluid[k-2]=-3
  sim.water[center+1]=0
  sim.iceActive=true
  sim.ice[center+N]=.9
  fluid[k-4*N+2]=2
  const before=structuredClone(sim),currents=fluid.slice()
  for(let n=0;n<3;n++){
    const a=preview.step(.12,()=>{},undefined,guide)
    const b=original.step(.12,()=>{})
    assert.equal(guide[k+1],0)
    for(const t of [original,preview])t.contact(0,.3,0,.32,0,.32,true)
    assert.deepEqual(a,b)
  }
  assert.deepEqual(sim,before)
  assert.deepEqual(fluid,currents)
})

test('the current splits and rejoins only at solid waterline contacts',()=>{
  const {sim,fluid}=channel(),guide=new Int8Array(count*4),trails=surfaceTrails(sim,fluid)
  const advance=()=>trails.step(.12,()=>{},undefined,guide)
  advance()
  trails.contact(0,.3,0,.32,0,.32,true)
  const front=4*center,lee=4*(center+N)
  assert.ok(guide[front+3]>0&&guide[lee+3]<0)
  assert.ok(guide[front-4+2]>0&&guide[front+4+2]<0)
  assert.ok(guide[lee-4+2]<0&&guide[lee+4+2]>0)
  advance()
  for(const height of [.05,.7])trails.contact(0,height,0,.18,0,.18,true)
  trails.contact(0,.3,0,.32,1)
  assert.ok(!guide.some(Boolean))
})

test('a boulder on a dry bank can still deflect its nearest wet edge',()=>{
  const {sim,fluid}=channel(),guide=new Int8Array(count*4),trails=surfaceTrails(sim,fluid)
  const rock={x:.11,z:0,sx:.47,sy:.3,sz:.40,y:.33,offset:0}
  sim.water[center]=0
  sim.bed[center]=.45
  function advance(){
    trails.step(.12,()=>{},undefined,guide)
    trails.bankRock(rock)
  }
  advance()
  assert.equal(guide[4*center+3],0)
  assert.ok(guide[4*(center+1)+3]>0)
  sim.iceActive=true
  sim.ice[center+1]=.9
  advance()
  assert.ok(!guide.some(Boolean))
})

test('impact mist shares the spray budget, follows drop strength and leaves original jets intact',()=>{
  const {sim,fluid}=channel()
  const river=new T.BufferGeometry(),scene=new T.Scene(),camera=new T.PerspectiveCamera()
  river.setAttribute('fluid',new T.BufferAttribute(fluid,4))
  const motion=makeWaterMotion(scene,river,sim,{value:0},{uniforms:{skyLight:{value:new T.Vector3()}}})
  const {geometry,material}=scene.getObjectByName('Spill spray')
  const {impact,jet}=geometry.attributes
  sim.flowZ[center-N]=.52
  let time=0
  function draw(drop){
    sim.bed[center-N]=drop
    motion.update(time+=.3,camera,false,{motion:{}},{byId:new Map()},[])
    return impact.array.slice(0,geometry.drawRange.count)
  }
  for(const preset of Object.values(presets)){
    motion.configure(preset)
    const tier=preset.waterDetail
    const low=draw(.16),high=draw(.54)
    assert.equal(high.length,[4,10,16][tier])
    assert.equal(high.filter(x=>x<0).length,[1,2,3][tier])
    assert.equal(material.uniforms.mistLimit.value,[52,96,120][tier])
    assert.ok(high[0]<-.9&&low[0]<0&&-low[0]<.25)
    assert.ok(high.at(-1)>.9)
    const jets=jet.array.slice(0,high.length*4)
    motion.setWhitewater(false)
    assert.deepEqual(draw(.54),new Float32Array(high.length))
    assert.deepEqual(jet.array.slice(0,high.length*4),jets)
    motion.setWhitewater(true)
    assert.deepEqual(draw(.54),high)
  }
  assert.ok(sim.water.every(x=>x===Math.fround(.3)))
  assert.equal(sim.flowZ[center-N],Math.fround(.52))
  assert.ok(draw(0).length===0)
})

test('a single spray pool follows presets, stays out of mirrors and stops in survey and ice',()=>{
  const {sim,fluid}=channel()
  sim.flowZ[center-N]=.5;sim.bed[center-N]=.2
  const river=new T.BufferGeometry(),scene=new T.Scene(),camera=new T.PerspectiveCamera()
  camera.layers.enable(surfaceLayer)
  const mirror=camera.clone()
  mirror.layers.disable(surfaceLayer)
  river.setAttribute('fluid',new T.BufferAttribute(fluid,4))
  const motion=makeWaterMotion(scene,river,sim,{value:0},{uniforms:{skyLight:{value:new T.Vector3()}}})
  const spray=scene.getObjectByName('Spill spray')
  assert.ok(spray.layers.test(camera.layers))
  assert.ok(!spray.layers.test(mirror.layers))
  let t=0
  const draw=survey=>motion.update(t+=.3,camera,survey,{motion:{}},{byId:new Map()},[])
  const counts=[]
  for(const preset of Object.values(presets)){
    motion.configure(preset)
    draw(false)
    assert.equal(scene.children.length,1)
    assert.ok(spray.visible)
    counts.push(spray.geometry.drawRange.count)
  }
  assert.deepEqual(counts,[4,10,16])
  const falls=river.getAttribute('waterfall')
  assert.ok(falls.normalized&&falls.array instanceof Uint16Array)
  const version=falls.version
  motion.setWhitewater(false)
  draw(false)
  assert.equal(falls.version,version)
  assert.equal(spray.geometry.drawRange.count,counts[2])
  motion.setWhitewater(true)
  draw(false)
  assert.ok(falls.version>version)
  assert.equal(scene.children.length,1)
  draw(true)
  assert.ok(!spray.visible)
  sim.iceActive=true
  sim.ice.fill(1)
  draw(false)
  assert.ok(!spray.visible)
  assert.ok(river.attributes.activity.array.every(v=>v===0))
})
