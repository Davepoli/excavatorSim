import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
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

test('only a settled player pile that impounds water earns a main creek dam',()=>{
  const grid=()=>new Float32Array(N*N)
  const h={bed:grid(),water:grid(),initialWater:grid(),original:grid()}
  const works=makeProjects(h)
  for(let j=0;j<N;j++)for(let k=-4;k<=4;k++){
    const i=j*N+(N-1)/2+Math.round(channel((j-(N-1)/2)*S)/S)+k
    h.bed[i]=h.original[i]=-.4
    h.initialWater[i]=h.water[i]=.25
  }
  const logs=[-.25,.25].map(z=>({
    a:new Vector3(-2.3,-.4,z),b:new Vector3(2.3,-.4,z),radius:.28,
    kind:'log',state:'loose',placed:true,va:new Vector3(),vb:new Vector3()
  }))
  works.setWood(logs)
  works.update(holdTime)
  assert.equal(works.dams,0,'laying the logs alone does not count')
  // Hold the same head across each fixture to isolate attribution.
  for(let i=0;i<N*(N-1)/2;i++)if(h.water[i])h.water[i]+=.19
  const refresh=(seconds=holdTime)=>{
    works.setWood(logs)
    works.update(seconds)
    return works.dams
  }
  for(const log of logs)log.placed=false
  assert.equal(refresh(),0,'natural jams and beaver wood cannot score')
  logs[0].placed=true
  assert.equal(refresh(),0,'one player trunk is not a pile')
  logs[1].placed=true
  logs[1].va.x=.4
  assert.equal(refresh(),0,'passing driftwood cannot score')
  logs[1].va.x=0
  assert.equal(refresh(holdTime-1),0)
  assert.equal(refresh(1),1)
  assert.ok(works.state().placed.every(q=>q===0),'wood never becomes fill')
  logs.pop()
  assert.equal(refresh(1),0,'hoisting one piece revokes the pile before the pond drains')
})

test('side-stream log gauges survive a save and clear when the pile is taken away',()=>{
  const grid=()=>new Float32Array(N*N)
  const h={bed:grid(),water:grid(),initialWater:grid(),original:grid(),flowX:grid(),flowZ:grid()}
  const at=x=>(N*N-1)/2+Math.round(x/S)+N*24
  const works=makeProjects(h)
  for(let x=14;x<=22;x+=S){
    h.bed[at(x)]=-.03*x
    h.water[at(x)]=.12
    h.flowX[at(x)]=.04
  }
  const logs=[17.5,18].map(x=>({
    a:new Vector3(x,-.45,11),b:new Vector3(x,-.45,13),radius:.14,placed:true
  }))
  works.setWood(logs)
  works.update(holdTime)
  assert.equal(works.dams,0,'the pre-existing slope cannot count')
  for(let x=14;x<17.5;x+=S)h.water[at(x)]+=.15
  works.setWood(logs)
  works.update(holdTime-1)
  assert.equal(works.dams,0)
  const restored=makeProjects(h)
  restored.restore(structuredClone(works.state()))
  restored.setWood(logs)
  restored.update(1)
  assert.equal(restored.dams,1)
  restored.setWood([])
  restored.update(1)
  assert.equal(restored.dams,0)
  assert.deepEqual(restored.state().woodGauges,[])
})
