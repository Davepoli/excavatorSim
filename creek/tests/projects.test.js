import test from 'node:test'
import assert from 'node:assert/strict'
import {N,S,channel} from '../hydro.js'
import {makeProjects,holdTime} from '../projects.js'
import {expandGrid,saveLevel,startingLevel} from '../saves.js'

test('expanded saves stay centred and old maps retain their original water supply',()=>{
  assert.equal(startingLevel('?expert'),'expert')
  assert.equal(startingLevel('?logged-v1'),'logged-v1')
  assert.equal(saveLevel({version:1}),'classic')
  assert.equal(saveLevel({version:3,level:'logged'}),'logged-v1')
  assert.equal(saveLevel({version:5,level:'logged'}),'logged')
  const old=new Float32Array(181*181).fill(2),base=new Float32Array(N*N).fill(1)
  old[90*181+90]=9
  const grid=expandGrid(old,base)
  assert.equal(grid[(grid.length-1)/2],9)
  assert.equal(grid[0],1)
  assert.equal(grid.filter(v=>v>1).length,old.length)
  assert.equal(base[(grid.length-1)/2],1)
  assert.throws(()=>expandGrid(new Float32Array(180*180),base))
})

test('verified dams need retained operator fill, hydraulic head and an actual wet cut for the inlet',()=>{
  const grid=()=>new Float32Array(N*N)
  const h={bed:grid(),water:grid(),initialWater:grid(),original:grid()}
  const mid=(N-1)/2
  const cell=(x,z)=>Math.round(mid+x/S)+N*Math.round(mid+z/S)
  for(let z=-40;z<=40;z+=S)for(let k=-3;k<=3;k++){
    const i=cell(channel(z)+k*S,z)
    h.initialWater[i]=h.water[i]=.25
    if(z<0&&z>-7)h.water[i]+=.45
  }
  const projects=makeProjects(h)
  function fill(height){
    for(let z=-1;z<=1;z+=S)for(let k=-3;k<=3;k++)h.bed[cell(channel(z)+k*S,z)]=height
  }
  fill(.65)
  projects.update(holdTime)
  assert.equal(projects.dams,0,'a non-player obstruction cannot complete the project')
  for(let x=-2;x<=2;x++)projects.place(x,0,1.35,2)
  const cx=channel(-4)
  for(let x=6;x<11;x+=S)for(let z=-5;z<=-2;z+=S)h.water[cell(cx+x,z)]=.18
  for(let x=2;x<=6;x+=S){
    h.bed[cell(cx+x,-4)]=-.2
    h.original[cell(cx+x,-4)]=.27
  }
  projects.update(holdTime-1)
  assert.equal(projects.dams,0)
  projects.update(1)
  assert.equal(projects.dams,1)
  assert.equal(projects.channels,0,'an isolated pool is insufficient')
  for(let x=1;x<=6;x+=S)h.water[cell(cx+x,-4)]=.18
  projects.update(holdTime)
  assert.equal(projects.channels,1)
  for(let x=8;x<10;x+=S){
    const k=cell(cx+x,-3)
    h.original[k]=.4;h.bed[k]=-.3;h.water[k]=.48
  }
  projects.update(holdTime)
  assert.equal(projects.channels,1,'an underwater borrow pit does not become an inlet')
  const copy=makeProjects(h)
  copy.restore(structuredClone(projects.state()))
  copy.update(0)
  assert.equal(copy.dams,1)
  assert.equal(copy.channels,1)
  fill(0)
  h.water[cell(cx+4,-4)]=0
  copy.update(holdTime)
  assert.equal(copy.dams,0)
  assert.equal(copy.channels,0)
})

test('a dam across a dug side stream needs a local rise and loses credit after breaching',()=>{
  const grid=()=>new Float32Array(N*N)
  const h={bed:grid(),water:grid(),initialWater:grid(),original:grid(),flowX:grid(),flowZ:grid()}
  const at=(x,z)=>(N*N-1)/2+Math.round(x/S)+N*Math.round(z/S)
  const projects=makeProjects(h)
  // Two streams flowing in opposite directions below the initial surface.
  for(const s of [-1,1]){
    const x=18*s
    for(let d=-4;d<=4;d+=S){
      const i=at(x+d,12)
      h.bed[i]=-.6+.12*s*d
      h.water[i]=.04
      h.flowX[i]=-.02*s
    }
    projects.observeFill(x,12)
    projects.place(x,12,.8,.35)
    h.bed[at(x,12)]+=.3
  }
  projects.update(holdTime)
  assert.equal(projects.dams,0,'existing gradient alone is insufficient')
  for(const s of [-1,1])for(let d=-4;d<=4;d+=S)h.water[at(18*s+d,12)]+=.2
  projects.update(holdTime)
  assert.equal(projects.dams,0,'rising water everywhere is insufficient')
  const copy=makeProjects(h)
  copy.restore(projects.state())
  for(const s of [-1,1])for(let d=.5;d<=4;d+=S)h.water[at((18-d)*s,12)]=.04
  copy.update(holdTime)
  assert.equal(copy.dams,2)
  h.bed[at(18,12)]=-.61
  copy.update(holdTime)
  assert.equal(copy.dams,1)
})
