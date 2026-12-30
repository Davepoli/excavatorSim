import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {encodeSave,decodeSave} from '../saveCodec.js'
import {Hydro} from '../hydro.js'
import {makeErosion} from '../erosion.js'

// Each run binds its own loopback port and uses only the test's SQLite file.
async function withServer(database,run){
  const child=spawn('python3',['-u','server.py','--port','0','--database',database],{
    cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit']
  })
  const closed=once(child,'close')
  const output=createInterface({input:child.stdout})
  try{
    const [url]=await Promise.race([
      once(output,'line',{signal:AbortSignal.timeout(8000)}),
      closed.then(([code])=>{throw Error('Save server exited before startup ('+code+')')})
    ])
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
    const request=(path,options={})=>fetch(url+path,{
      ...options,signal:AbortSignal.timeout(5000),
      headers:path.startsWith('api/')?{'X-Blackpine':'1',...options.headers}:options.headers
    })
    await run(request)
  }finally{
    output.close()
    child.kill()
    const force=setTimeout(()=>child.kill('SIGKILL'),1500)
    try{await closed}finally{clearTimeout(force)}
  }
}

test('the local launcher versions both the entry point and the modules it imports',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'blackpine-launch-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await withServer(join(dir,'saves.sqlite'),async request=>{
    const page=await request('?expert&compact')
    assert.equal(page.headers.get('cache-control'),'no-store')
    const html=await page.text()
    const {imports}=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1])
    assert.equal(imports.three,'./node_modules/three/build/three.module.js')
    for(const file of ['game.js','woodTools.js','thumb.js','saves.js','style.css']){
      const {mtimeNs}=await stat(new URL('../'+file,import.meta.url),{bigint:true})
      const versioned=file+'?v='+mtimeNs
      if(file==='style.css')assert.ok(html.includes('href="'+versioned+'"'))
      else assert.equal(imports['./'+file],'./'+versioned)
      if(file==='game.js')assert.ok(html.includes('src="./'+versioned+'"'))
      const asset=await request(versioned)
      assert.ok(asset.ok)
      assert.match(asset.headers.get('content-type'),file==='style.css'?/css/:/javascript/)
      await asset.text()
    }
  })
})

test('SQLite restores the eroding bed and suspended sediment after a restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'blackpine-silt-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const database=join(dir,'saves.sqlite')
  const sim=new Hydro(),erosion=makeErosion(sim)
  for(let x=-2;x<=2;x++)sim.drop(x,0,1.32,2)
  sim.step(8)
  const grids=['bed','water','flowX','flowZ','wet','rutDepth','turbidity']
  const data={version:7,level:'classic',arrays:grids.map(key=>sim[key].slice()),
    machine:{water:.2,silt:.003},eco:{stage:1},erosion:erosion.state()}
  assert.ok(erosion.eroded>0 && erosion.deposited>0 && sim.sediment.some(v=>v>0))
  let id
  await withServer(database,async request=>{
    const response=await request('api/saves',{method:'POST',headers:{'Content-Type':'application/json'},
      body:encodeSave({meta:{name:'Spillway'},data})})
    assert.equal(response.status,201)
    id=(await response.json()).id
  })
  await withServer(database,async request=>{
    const saved=decodeSave(await (await request('api/saves/'+id.slice(3))).text())
    assert.deepEqual(saved,data)
    const resumed=new Hydro(),model=makeErosion(resumed)
    grids.forEach((key,i)=>resumed[key].set(saved.arrays[i]))
    model.restore(saved.erosion)
    assert.deepEqual(model.state(),data.erosion)
    assert.deepEqual(resumed.bed,sim.bed)
  })
})

test('SQLite saves survive restart, keep duplicate names distinct and reject invalid writes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'blackpine-saves-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const database=join(dir,'saves.sqlite')
  const meta={name:'Štiavnica · hrádza 🦫',date:1735000000000,level:'expert',compact:true}
  const data={version:6,level:'expert',compact:true,machine:{x:-5.5,z:7},eco:{stage:2},
    arrays:Array.from({length:7},(_,i)=>new Float32Array(209*209).fill(i+.125))}
  const duplicate={...data,machine:{...data.machine,x:2}}
  const api='api/saves'
  const path=id=>api+'/'+id.slice(3)
  const ids=[]
  await withServer(database,async request=>{
    const page=await request('?expert&compact')
    assert.match(await page.text(),/<meta name="blackpine-storage" content="sqlite">/)
    const post=(body,headers={})=>request(api,{
      method:'POST',body,headers:{'Content-Type':'application/json',...headers}
    })
    assert.equal((await post('{')).status,400)
    // The origin check rejects the request before reading any body.
    // A full-size upload would still be writing when the server closes.
    assert.equal((await post('{}',{Origin:'https://example.invalid'})).status,403)
    for(const snapshot of [data,duplicate]){
      const response=await post(encodeSave({meta,data:snapshot}))
      assert.equal(response.status,201)
      const {id}=await response.json()
      assert.match(id,/^db:\d+$/)
      ids.push(id)
    }
    assert.notEqual(ids[0],ids[1])
  })
  await withServer(database,async request=>{
    const list=await (await request(api)).json()
    assert.deepEqual(list.map(item=>item.id).sort(),[...ids].sort())
    for(const item of list){
      assert.equal(item.name,meta.name)
      assert.equal(item.level,meta.level)
      assert.ok(!('data' in item)&&!('arrays' in item)&&!('machine' in item))
    }
    const read=async id=>decodeSave(await (await request(path(id))).text())
    const put=body=>request(path(ids[0]),{method:'PUT',body,headers:{'Content-Type':'application/json'}})
    const updated={meta:{...meta,date:meta.date+1000},data:{...data,eco:{stage:3}}}
    assert.deepEqual(await read(ids[0]),data)
    // A malformed snapshot must change neither the catalogue nor the valley.
    const invalid=encodeSave({...updated,data:{...updated.data,arrays:[]}})
    assert.equal((await put(invalid)).status,400)
    const damaged=JSON.parse(encodeSave(updated))
    damaged.data.arrays[3].base64='AA=='
    assert.equal((await put(JSON.stringify(damaged))).status,400)
    assert.deepEqual(await (await request(api)).json(),list)
    assert.deepEqual(await read(ids[0]),data)
    const response=await put(encodeSave(updated))
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),{id:ids[0]})
    assert.deepEqual(await read(ids[0]),updated.data)
    assert.deepEqual(await read(ids[1]),duplicate)
    const catalogue=await (await request(api)).json()
    assert.equal(catalogue.length,2)
    assert.equal(catalogue.find(item=>item.id===ids[0]).date,updated.meta.date)
    assert.equal(catalogue.find(item=>item.id===ids[1]).date,meta.date)
    assert.ok((await request(path(ids[0]),{method:'DELETE'})).ok)
    assert.equal((await request(path(ids[0]))).status,404)
    assert.equal((await put(encodeSave(updated))).status,404)
    const remaining=await (await request(api)).json()
    assert.deepEqual(remaining.map(item=>item.id),[ids[1]])
  })
})

test('existing SQLite valley with exhausted rain upgrades and resumes mid-shower after a restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'blackpine-weather-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const database=join(dir,'saves.sqlite')
  const h=new Hydro('expert'),grids=['bed','water','flowX','flowZ','wet','rutDepth','turbidity']
  h.dig(-6,0,1.3,1.5)
  const weather=h.weatherState()
  delete weather.climate
  delete weather.ground
  weather.time=6173
  weather.showers=[{start:320,duration:50,intensity:.00011},{start:999,duration:55,intensity:.00013}]
  weather.event=2
  const meta={name:'Upper creek'},data={version:7,level:'expert',weather,arrays:grids.map(k=>h[k].slice()),machine:{},eco:{}}
  const send=(method,d)=>({method,headers:{'Content-Type':'application/json'},body:encodeSave({meta,data:d})})
  let id,next
  await withServer(database,async request=>{
    const created=await request('api/saves',send('POST',data))
    assert.equal(created.status,201)
    id='api/saves/'+(await created.json()).id.slice(3)
    const old=decodeSave(await (await request(id)).text())
    const restored=new Hydro('expert')
    grids.forEach((g,i)=>restored[g].set(old.arrays[i]))
    restored.restoreWeather(old.weather)
    grids.forEach((g,i)=>assert.deepEqual(restored[g],old.arrays[i]))
    const delay=restored.climate.front.start-weather.time
    assert.ok(delay>=60&&delay<=120)
    restored.step(delay+6)
    assert.ok(restored.rain>0)
    next={...old,version:8,weather:restored.weatherState(),arrays:grids.map(g=>restored[g].slice())}
    assert.equal((await request(id,send('PUT',next))).status,200)
  })
  await withServer(database,async request=>{
    const loaded=decodeSave(await (await request(id)).text())
    assert.equal(loaded.version,8)
    const restored=new Hydro('expert')
    grids.forEach((g,i)=>restored[g].set(loaded.arrays[i]))
    restored.restoreWeather(loaded.weather)
    assert.deepEqual(restored.weatherState(),next.weather)
    assert.deepEqual(restored.water,next.arrays[1])
    restored.step(2)
    assert.ok(restored.rain>0)
  })
})

test('SQLite persists a v9 clay lining, compaction and mixed load across a restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'blackpine-clay-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const database=join(dir,'saves.sqlite')
  const h=new Hydro('classic',{layers:true})
  const keys=['bed','water','flowX','flowZ','wet','rutDepth','turbidity']
  const q=h.dig(-4,-4.5,.9,.42)
  assert.ok(h.lastSoil[3]>.2)
  h.drop(-5,5,.9,q,h.lastSoil,true)
  const i=h.geology.seal.indexOf(Math.max(...h.geology.seal))
  h.geology.compact(i,3)
  assert.ok(h.geology.inspect(i).seal>.5)
  const data={version:9,level:'classic',arrays:keys.map(k=>h[k]),weather:h.weatherState(),
    geology:h.geology.state(),machine:{load:.25,cargo:[.2,0,0,.8,0,0,0]},eco:{}}
  let path
  await withServer(database,async request=>{
    const created=await request('api/saves',{method:'POST',headers:{'Content-Type':'application/json'},
      body:encodeSave({meta:{name:'Liner'},data})})
    assert.equal(created.status,201)
    path='api/saves/'+(await created.json()).id.slice(3)
  })
  await withServer(database,async request=>{
    const saved=decodeSave(await (await request(path)).text())
    const restored=new Hydro('classic',{layers:true})
    keys.forEach((k,j)=>restored[k].set(saved.arrays[j]))
    restored.geology.restore(saved.geology)
    assert.deepEqual(restored.geology.inspect(i),h.geology.inspect(i))
    assert.deepEqual(saved.machine,data.machine)
    assert.deepEqual(restored.bed,h.bed)
  })
})
