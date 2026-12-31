import test from 'node:test'
import assert from 'node:assert/strict'
import {baseRatio,makePerformancePanel,resolutionControl} from '../performance.js'

test('full resolution keeps the original device and pixel budgets',()=>{
  assert.equal(baseRatio(1280,720,1),1)
  assert.equal(baseRatio(800,600,2),1.7)
  const scale=baseRatio(3840,2160,2)
  assert.equal(Math.round(scale*scale*3840*2160),2350000)
})

test('resolution ignores isolated and CPU-bound slow frames, backs off and recovers gradually',()=>{
  const c=resolutionControl()
  for(let i=0;i<12;i++)assert.equal(c.sample(33,28),false)
  assert.equal(c.sample(30,6),false)
  assert.equal(c.sample(16,6),false)
  assert.equal(c.sample(30,6),false)
  assert.equal(c.sample(30,6),true)
  assert.equal(c.scale,.92)
  for(let i=0;i<15;i++)c.sample(30,6)
  assert.equal(c.scale,.76)
  for(let i=0;i<4;i++)assert.equal(c.sample(16,6),false)
  assert.equal(c.sample(16,6),true)
  assert.equal(c.scale,.84)
  for(let i=0;i<20;i++)c.sample(16,6)
  assert.equal(c.scale,1)
})

test('optional readings use actual intervals, ignore pauses and work at fixed resolution',()=>{
  const strong={},span={},canvas={width:1280,height:720}
  const panel={querySelector:key=>key==='strong'?strong:span}
  const p=makePerformancePanel(panel,canvas,'?expert&fixed')
  assert.equal(p.visible,false)
  p.toggle()
  assert.equal(p.visible,true)
  p.record(200,20,20,20)
  p.record(5000,0,0,0)
  for(let i=0;i<6;i++){
    for(let n=0;n<40;n++)assert.equal(p.record(25,6,n%2?4:0,.3),false)
  }
  assert.equal(p.scale,1)
  assert.match(strong.textContent,/40 FPS.*25.0 ms p95/)
  assert.match(span.textContent,/1280 × 720.*100%/)
  assert.match(span.textContent,/Water step +2.00 ms/)
  assert.match(span.textContent,/Forest sync +0.30 ms/)
  p.toggle()
  assert.equal(p.visible,false)
  const auto=makePerformancePanel(panel,canvas,'?perf')
  assert.equal(auto.visible,true)
  auto.toggle()
  for(let i=0;i<120;i++)auto.record(25,6,0,0)
  assert.equal(auto.scale,.92)
})
