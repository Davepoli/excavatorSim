import test from 'node:test'
import assert from 'node:assert/strict'
import {makeSoilWater,capacity} from '../soilWater.js'

const fair={season:'Spring',drought:0,winter:0,snowCover:0}
function hole({wet=0,shade=0,ruts=0,level=0,depth=.04}={}){
  const field=(n=0)=>new Float32Array(9).fill(n)
  const h={bed:field(1),water:field(),wet:field(wet),soilHead:field(level),initialWater:field(),
    bankCover:field(shade),rutDepth:field(ruts),logged:true,rain:0}
  const totals={evaporated:0,seeped:0,percolated:0,soilDrying:0}
  const soil=makeSoilWater(h,3,1,totals)
  h.water[4]=depth
  return {soil,h,totals,loss:()=>depth-h.water[4]}
}

test('an isolated pit drains by millimetres, slowing on wet, shaded and saturated ground',()=>{
  const dry=hole(),wet=hole({wet:1}),forest=hole({wet:1,shade:.9}),spring=hole({level:1.1})
  const summer=hole()
  for(let i=0;i<150;i++){
    for(const a of [dry,wet,forest,spring])a.soil.advance(4,fair)
    summer.soil.advance(4,{...fair,season:'Summer',drought:1})
  }
  assert.ok(dry.loss()>.001&&dry.loss()<.0021)
  assert.ok(forest.loss()<wet.loss()&&wet.loss()<dry.loss())
  assert.ok(summer.loss()>dry.loss())
  assert.equal(spring.totals.seeped,0)
  assert.ok(dry.h.soilWater[4]>0)
  assert.ok(Math.abs(dry.loss()-dry.totals.seeped-dry.totals.evaporated)<1e-8)
  const soil=dry.h.soilWater[4]+dry.totals.percolated+dry.totals.soilDrying
  assert.ok(Math.abs(dry.totals.seeped-soil)<1e-7)
})

test('compaction impedes seepage but increases surface runoff during heavy rain',()=>{
  const loose=hole({depth:0}),skid=hole({ruts:.12,depth:0}),trees=hole({shade:1,depth:0})
  for(const {h,soil} of [loose,skid,trees]){
    const recharge=soil.receive(4,.003,1)
    assert.ok(Math.abs(h.water[4]+h.soilWater[4]+recharge-.003)<1e-8)
  }
  assert.ok(skid.h.water[4]>loose.h.water[4]&&loose.h.water[4]>trees.h.water[4])
  const pit=hole(),tracks=hole({ruts:.12})
  for(const {soil} of [pit,tracks])soil.advance(4,fair)
  assert.ok(pit.loss()>tracks.loss())
})

test('a tiny puddle runs dry without a negative depth and soil storage survives a save',()=>{
  const a=hole({depth:.0002}),b=hole()
  a.soil.advance(2,fair)
  const state=JSON.parse(JSON.stringify(a.soil.state()))
  b.h.water.set(a.h.water);b.soil.restore(state)
  for(let i=0;i<50;i++){
    a.soil.advance(4,fair);b.soil.advance(4,fair)
  }
  assert.deepEqual(a.soil.state(),b.soil.state())
  assert.equal(b.h.water[4],0)
  assert.ok(b.h.soilWater[4]>0&&b.h.soilWater[4]<capacity)
})
