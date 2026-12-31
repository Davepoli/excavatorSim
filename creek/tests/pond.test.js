import test from 'node:test'
import assert from 'node:assert/strict'
import {Hydro,N,S} from '../hydro.js'
import {makePondMonitor} from '../pond.js'
import {makeClimate} from '../weather.js'
import {forecast} from '../forecast.js'

const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
function pool(){
  const field=()=>new Float64Array(N*N)
  const h={bed:field(),water:field(),flowX:field(),flowZ:field()}
  const i=(N*N-1)/2
  h.water[i]=.5;h.water[i+1]=.5;h.water[i+2]=.34;h.water[i+4]=.5
  const g=makePondMonitor(h)
  assert.equal(g.select(0,0),true)
  return {g,h,i}
}

test('connected shore and signed flux exclude a separate pond and a lower reach',()=>{
  const {g,h,i}=pool()
  assert.equal(g.reading.area,.5)
  assert.equal(g.reading.volume,.25)
  h.flowX[i-1]=.2;h.flowX[i]=.95;h.flowX[i+1]=.12
  h.flowZ[i]=-.04;h.flowZ[i-N]=-.08
  g.source(i,'seepage',.004);g.source(i+1,'evaporation',.003)
  g.source(i+4,'seepage',.5)
  g.source(i,'rain',.002);g.source(i+1,'springs',.0006)
  g.flux(12);g.sample()
  const r=g.reading.rates
  near(r.inflow,.12);near(r.outflow,.10)
  near(r.seepage,.004*S*S/12);near(r.evaporation,.003*S*S/12)
  near(r.rain,.002*S*S/12);near(r.springs,.0006*S*S/12)
  assert.equal(g.select(0,4),false)
  assert.equal(g.select(.5,0),true)
  assert.equal(g.reading.history.length,2)
  assert.equal(g.select(2,0),true)
  assert.equal(g.reading.history.length,1)
})

test('dry and refilled gauge, partial readings and bounded history survive save/load',()=>{
  const {g,h,i}=pool()
  g.flux(6);g.source(i,'rain',.001)
  const b=makePondMonitor(h)
  b.restore()
  assert.equal(b.reading,null)
  h.water[i]=0
  b.restore(JSON.parse(JSON.stringify(g.state())))
  assert.deepEqual(b.state(),g.state())
  b.flux(6);b.sample()
  assert.equal(b.reading.volume,0)
  assert.equal(b.reading.level,null)
  near(b.reading.rates.change,-.25/12)
  near(b.reading.rates.rain,.00025/12)
  h.water[i]=.5
  for(let n=0;n<550;n++){b.flux(12);b.sample()}
  assert.equal(b.reading.history.length,401)
  assert.equal(b.reading.level,.5)
})

test('the gauge observes actual soil losses and creek inflow without changing the solver',()=>{
  const h=new Hydro('classic',{layers:true})
  const g=makePondMonitor(h)
  h.water.fill(0);h.flowX.fill(0);h.flowZ.fill(0)
  h.bed.fill(2)
  for(let j=40;j<48;j++)for(let k=60;k<68;k++){h.bed[j*N+k]=1.3;h.water[j*N+k]=.42}
  assert.ok(g.select(-22,-32))
  for(let i=0;i<121;i++)h.step(.1)
  const r=g.reading.rates
  assert.ok(r.evaporation>0&&r.seepage>0)
  near(r.change,r.springs-r.evaporation-r.seepage,1e-7)
  const inlet=h.inlet.indexOf(Math.max(...h.inlet))
  h.water[inlet]=.6
  assert.ok(g.select((inlet-(N-1)/2)*S,-52))
  h.flowX.fill(0);h.flowZ.fill(0);g.flux(12);g.sample()
  near(g.reading.rates.inflow,h.inlet[inlet]*h.inflow*S)
})

test('strong summer drought is visible, and the warning ends when rain starts',()=>{
  for(let seed=1;seed<=30;seed++){
    const h={inflow:1,tributaries:[]},w=makeClimate(h,seed*7919),c=h.climate
    let drought=0,recovered=false
    for(let i=1;i<42*60;i++){
      w.advance(1)
      if(c.condition==='Drought'||c.condition==='Dry spell'){
        assert.equal(h.rain,0)
        assert.equal(c.active,false)
      }
      if(c.condition==='Drought'){
        if(!drought)assert.match(forecast(h,1),/Drought intensity/)
        drought++
      }
      if(drought&&h.rain>0)recovered=true
    }
    assert.ok(drought>240&&recovered)
  }
})
