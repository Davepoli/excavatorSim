import test from 'node:test'
import assert from 'node:assert/strict'
import {IcosahedronGeometry} from 'three'
import {Hydro,N,S} from '../hydro.js'
import {makeBoulders} from '../boulders.js'
import {surfaceTrails} from '../waterMotion.js'

const shape=new IcosahedronGeometry(1,0).attributes.position
const middle=(N*N-1)/2
const rock=()=>({x:0,z:0,sx:.82,sy:.48,sz:.53,angle:0,y:0,offset:-.05})
const field=()=>new Float32Array(N*N)
const basin=()=>({water:field().fill(.18),bed:field(),flowX:field(),flowZ:field()})

test('boulders throttle both directions, admit overtopping and leave dry passages alone',()=>{
  const h=basin(),s=rock(),r=makeBoulders(h,[s],shape)
  const passage=(depth,q)=>{
    h.water.fill(depth)
    h.flowZ[middle]=q
    h.flowX[middle]=q
    r.resist(1/30)
    if(depth===.15)assert.equal(h.flowX[middle],0)
    if(depth>.5)assert.ok(Math.abs(h.flowX[middle])>0&&Math.abs(h.flowX[middle])<Math.abs(q))
    return h.flowZ[middle]
  }
  assert.equal(passage(.15,.25),0)
  assert.equal(Math.abs(passage(.15,-.25)),0)
  assert.equal(passage(0,.25),.25)
  const over=passage(.64,.25)
  assert.ok(over>0&&over<.25)
  assert.ok(passage(1,.25)>over)
  assert.equal(passage(.64,-.25),-over)
  assert.equal(h.water[middle],Math.fround(.64))
  assert.ok(h.bed.every(x=>x===0))
})

test('the rotated silhouette is clipped to each passage, including overlapping or moved stones',()=>{
  const h=basin(),s={...rock(),sx:.92,sz:.26}
  function probe(stones){
    const model=makeBoulders(h,stones,shape)
    h.flowZ.fill(.25)
    model.resist(1/30)
    return h.flowZ[middle+1]
  }
  const across=probe([s])
  assert.ok(across<.24)
  assert.equal(probe([s,{...s}]),across)
  assert.equal(probe([{...s,angle:Math.PI/2}]),.25)
  assert.equal(probe([{...s,x:3}]),.25)
  assert.equal(makeBoulders(h,[{...s,sx:.13}],shape).faces.length,0)
  const r=makeBoulders(h,[s],shape)
  for(const key of ['held','placed']){
    s[key]=true
    h.flowZ.fill(.25);r.resist(1/30)
    assert.ok(h.flowZ.every(x=>x===.25))
    s[key]=false
  }
  h.bed[middle]=-.18
  r.resist(1/30)
  assert.equal(h.flowZ[middle+1],.25)
  h.bed[middle]=0
  r.resist(1/30)
  assert.equal(h.flowZ[middle+1],across)
})

// A short closed reach with a steady initial current and no source, rain,
// plants or open boundaries. Let the pressure gradient do the diversion.
function flume(rocks,reverse){
  const h=new Hydro('expert'),direction=reverse?-1:1
  h.bed.fill(2);h.water.fill(0);h.flowX.fill(0);h.flowZ.fill(0)
  h.inflow=0;h.watershed=null
  for(let z=-30;z<=30;z++)for(let x=-4;x<=4;x++){
    const i=middle+z*N+x
    h.bed[i]=-.01*z*direction
    h.water[i]=.22
    if(z!==30)h.flowZ[i]=.22*direction
  }
  h.boulders=makeBoulders(h,rocks,shape)
  const volume=()=>h.water.reduce((a,x)=>a+x,0)*S*S
  const initial=volume()
  for(let n=0;n<100;n++)h.step(1/30)
  assert.ok(Math.abs(volume()-initial)<.00001)
  assert.ok(h.water.every(x=>x>=0&&Number.isFinite(x)))
  return h
}

test('the solver sends more water down both shoulders, slows the wake and conserves water',()=>{
  for(const reverse of [false,true]){
    const h=flume([rock()],reverse),open=flume([],reverse)
    const upstream=middle+(reverse?N:-N),downstream=2*middle-upstream
    const speed=(sim,i)=>Math.abs(sim.flowZ[i]+sim.flowZ[i-N])/(2*sim.water[i])
    assert.ok(h.water[upstream]>open.water[upstream])
    assert.ok(h.flowX[upstream-1]<0&&h.flowX[upstream]>0)
    assert.equal(speed(h,middle),0)
    for(const i of [middle-2,middle+2])assert.ok(speed(h,i)>1.15*speed(open,i))
    assert.ok(speed(h,downstream)<.6*speed(open,downstream))
    assert.ok(h.flowX[downstream-1]>0&&h.flowX[downstream]<0)
  }
})

test('foam builds at the upstream face, reverses with the current and fades under water and ice',()=>{
  const h=basin(),s=rock(),fluid=new Float32Array(N*N*4)
  const guide=new Int8Array(N*N*4),trails=surfaceTrails(h,fluid)
  const draw=()=>{
    const field=trails.step(.12,()=>{},undefined,guide)
    trails.boulder(s)
    return field
  }
  for(const dir of [1,-1]){
    for(let i=0;i<N*N;i++)fluid[4*i+2]=dir*1.35
    const before=structuredClone(h)
    const up=middle-dir*N,down=middle+dir*N
    for(let k=0;k<8;k++)draw()
    const field=draw()
    assert.ok(guide[4*up+3]>0&&guide[4*down+3]<0)
    assert.ok(field[3*up]>field[3*down])
    assert.ok(field[3*(down-1)+1]*field[3*(down+1)+1]<0)
    assert.deepEqual(h,before)
  }
  h.water.fill(.9);draw()
  assert.ok(!guide.some(Boolean))
  h.water.fill(.18);h.iceActive=true;h.ice=field().fill(.9);draw()
  assert.ok(!guide.some(Boolean))
  h.iceActive=false;s.held=true;draw()
  assert.ok(!guide.some(Boolean))
})
