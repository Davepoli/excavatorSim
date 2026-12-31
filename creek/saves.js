import {encodeSave,decodeSave} from './saveCodec.js'

// Only the local launcher adds this marker. Static hosts and the standalone
// game never contact a server for saves. Preserve numeric IndexedDB keys
// across reloads even when SQLite has a snapshot with the same row number.
const onDisk=typeof document!=='undefined' &&
  document.querySelector('meta[name="blackpine-storage"]')?.content==='sqlite'
const diskId=id=>typeof id==='string' && /^db:[1-9][0-9]*$/.test(id)
async function disk(method,id,body){
  if(!onDisk)throw Error('Local save server unavailable')
  const headers={'X-Blackpine':'1'}
  if(body)headers['Content-Type']='application/json'
  const response=await fetch('/api/saves'+(id?'/'+id.slice(3):''),{
    method,headers,body,cache:'no-store',mode:'same-origin',redirect:'error'
  })
  if(!response.ok)throw Object.assign(Error('Save request failed ('+response.status+')'),{status:response.status})
  return id && method==='GET'?decodeSave(await response.text()):response.json()
}

// Fetching a catalogue never deserializes the valleys' simulation grids.
const oldSlots=[
  ['blackpine-wood-v2','Previous quicksave'],
  ['blackpine-save-v1','Original valley']
]
const requestKey='blackpine-load-id'
let database

function open(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('blackpine-creek',1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('valleys',{autoIncrement:true})
      req.result.createObjectStore('catalogue')
    }
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      db.onversionchange=()=>{db.close();database=null}
      resolve(db)
    }
  }).catch(error=>{database=null;throw error})
  return database
}
async function access(stores,mode,run){
  const db=await open()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode)
    tx.onabort=()=>reject(tx.error)
    const req=run(tx)
    tx.oncomplete=()=>resolve(req.result)
  })
}
class SnapshotError extends Error {}
export async function saveGame(meta,data,target=null){
  if(diskId(target)||(target===null&&onDisk)){
    let body
    try{body=encodeSave({meta,data})}
    catch(cause){throw new SnapshotError('Unable to encode the valley',{cause})}
    const {id}=await disk(target?'PUT':'POST',target,body)
    if(!diskId(id)||(target&&target!==id))throw Error('Missing local save ID')
    return id
  }
  if(target!==null&&!Number.isSafeInteger(target))throw Error('Invalid browser save')
  return access(['valleys','catalogue'],'readwrite',tx=>{
    const valleys=tx.objectStore('valleys'),catalogue=tx.objectStore('catalogue')
    if(target!==null){
      // Check and replace in one transaction. A different tab may have
      // deleted the chosen slot since this menu was opened.
      const req=valleys.getKey(target)
      req.onsuccess=()=>{
        if(req.result===undefined){tx.abort();return}
        valleys.put(data,target)
        catalogue.put({...meta,id:target},target)
      }
      return req
    }
    const req=valleys.add(data)
    req.onsuccess=()=>catalogue.add({...meta,id:req.result},req.result)
    return req
  })
}
export function deleteGame(id){
  if(diskId(id))return disk('DELETE',id)
  return access(['valleys','catalogue'],'readwrite',tx=>{
    tx.objectStore('catalogue').delete(id)
    return tx.objectStore('valleys').delete(id)
  })
}
export async function savedGames(){
  const old=oldSlots.flatMap(([id,name])=>{
    try{return localStorage.getItem(id)?[{id,name}]:[]}
    catch{return []}
  })
  // Keep the other catalogue usable if the server is down or IndexedDB
  // is unavailable in this browser profile.
  const [local,browser]=await Promise.allSettled([
    onDisk?disk('GET'):[],
    access(['catalogue'],'readonly',tx=>tx.objectStore('catalogue').getAll())
  ])
  const items=[...(local.value??[]),...(browser.value??[]).sort((a,b)=>b.date-a.date),...old]
  const warning=local.status==='rejected'?'Disk saves unavailable. Check that the local game server is running.':
    browser.status==='rejected'?'Browser saves unavailable. Check site storage permissions.':''
  return {items,warning}
}
export async function readGame(id){
  if(diskId(id))return disk('GET',id)
  if(oldSlots.some(([slot])=>slot===id)){
    const data=JSON.parse(localStorage.getItem(id))
    if(data)data.arrays=data.arrays.map(encoded=>new Float32Array(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer))
    return data
  }
  return access(['valleys'],'readonly',tx=>tx.objectStore('valleys').get(id))
}
// Bookmarked builds from before the logged valley keep their original terrain.
export function startingLevel(query){
  const flags=new URLSearchParams(query)
  if(flags.has('logged-v1'))return 'logged-v1'
  if(flags.has('expert'))return 'expert'
  return ['classic','habitat','trees'].some(key=>flags.has(key))?'classic':'logged'
}
export function saveLevel(data){
  return data.level==='logged'&&data.version<5?'logged-v1':data.level||'classic'
}
// Timber IDs are positional. Rebuild the saved starting stand before
// applying any felled trees, moved logs, brush bundles or beaver dams.
export function loggingLayout(level,saved){
  if(level!=='logged'&&level!=='expert')return 0
  if(saved===null)return 2
  return saved?.loggingLayout??(saved?.openCut===true?1:0)
}
// The inlet is part of the starting flood reference. Older games keep
// their original supply even if saved again in a newer format.
export function valleySettings(level,saved){
  return {
    loggingLayout:loggingLayout(level,saved),
    reducedFlow:level!=='logged-v1'&&(saved===null||saved?.reducedFlow===true)
  }
}
export function startLevel(level){
  if(startingLevel(location.search)===level)return location.reload()
  const target=new URL(location.href)
  target.search='?'+level
  location.replace(target.href)
}
// Rebuild the correct terrain and timber IDs before applying a snapshot.
// Only this tab consumes the request, and only on its next page load.
export function queueLoad(id,level){
  sessionStorage.setItem(requestKey,JSON.stringify(id))
  startLevel(level)
}
export function pendingLoad(){
  const raw=sessionStorage.getItem(requestKey)
  if(!raw)return null
  sessionStorage.removeItem(requestKey)
  return JSON.parse(raw)
}

// Early 90 m maps use the same half-metre cells centred on the same origin.
// Keep all saved samples verbatim and use the fresh outer terrain as a collar.
export function expandGrid(saved,base){
  if(saved?.length===base.length)return saved
  const side=Math.sqrt(base.length),old=181,offset=(side-old)/2
  if(saved?.length!==old*old||offset<0||!Number.isInteger(offset))throw Error('Missing grid')
  const out=base.slice()
  for(let j=0;j<old;j++)out.set(saved.subarray(j*old,j*old+old),(j+offset)*side+offset)
  return out
}

export function preview(renderer,scene,camera){
  try{
    renderer.render(scene,camera)
    const src=renderer.domElement
    const c=document.createElement('canvas')
    c.width=192;c.height=120
    const scale=Math.max(c.width/src.width,c.height/src.height)
    const w=src.width*scale,h=src.height*scale
    c.getContext('2d').drawImage(src,(c.width-w)/2,(c.height-h)/2,w,h)
    return c.toDataURL('image/jpeg',.78)
  }catch{return ''}
}

export function saveMenu({snapshot,back,finish}){
  const $=id=>document.getElementById(id)
  const list=$('valleys'),name=$('saveName'),form=$('saveForm'),notice=$('saveNotice')
  let revision=0,busy=false,active=null
  function leave(){
    if(busy)return
    revision++
    back()
  }
  $('saveBack').onclick=leave
  name.oninput=()=>{$('saveNow').disabled=!name.value.trim()}
  form.onsubmit=e=>{e.preventDefault();write(name.value.trim())}
  async function write(title,target=null){
    if(busy||!title)return
    busy=true
    const local=target===null?onDisk:diskId(target)
    $('saveNow').disabled=$('saveBack').disabled=name.disabled=true
    notice.textContent='Saving…'
    let prepared=false
    try{
      const {meta,data}=snapshot()
      prepared=true
      active=await saveGame({...meta,name:title,date:Date.now()},data,target)
    }catch(error){
      console.error('Valley save failed',error)
      notice.textContent=!prepared||error instanceof SnapshotError?
        'Could not prepare the valley for saving. Keep this tab open. Your previous saves are unchanged.':
        !local?'Could not save in this browser. Check available space and storage permissions.':
        error.status===404?'This slot is missing. Enter a name to save a new copy.':
        error.status===413?'This valley exceeds the 32 MiB disk save limit. Keep this tab open.':
        error.status===400?'The server rejected the snapshot. Your previous saves are unchanged.':
        error.status?'Disk save failed (HTTP '+error.status+'). Keep this tab open and check the local server.':
        'Could not reach the local save server. Keep this tab open and retry when it is running.'
      return
    }finally{busy=false;$('saveBack').disabled=name.disabled=false;name.oninput()}
    finish(title,local)
  }
  function element(tag,text,cls){
    const node=document.createElement(tag)
    node.textContent=text
    if(cls)node.className=cls
    return node
  }
  function row(item,saving){
    const entry=element('div','','valley')
    const pick=element(saving?'div':'button','','chooseValley')
    if(item.image?.startsWith('data:image/jpeg;base64,')){
      const img=element('img','')
      img.src=item.image;img.alt=''
      pick.append(img)
    }
    const text=element('span','','saveInfo')
    const local=diskId(item.id)
    const title=element('strong',item.name)
    if(onDisk)title.prepend(element('span',local?'Disk':'Browser','saveSource'))
    if(active===item.id)title.append(element('span','Current','currentSave'))
    text.append(title)
    const date=item.date?new Date(item.date).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'}):''
    if(item.date){
      text.append(element('span',(item.level==='expert'?'Expert':item.level==='logged-v1'?'Logged · Original':item.level==='logged'?'Logged':'Classic')+(item.compact?' · CAT 308':'')+' · '+date),element('b',item.progress+'% restored · '+item.area+' m² · '+item.clock))
    }else text.append(element('span','Earlier version · progress recalculated on load'))
    pick.append(text)
    entry.append(pick)
    list.append(entry)
    function confirmAction(label,action){
      if(busy)return
      const cancel=element('button','Cancel')
      const confirm=element('button',label,'danger')
      const source=onDisk?(local?'disk':'browser')+' copy of ':''
      const actions=[...entry.children]
      const prompt=element('strong',label+' '+source+'“'+item.name+'”?')
      if(date)prompt.append(element('small',date))
      // The first button occupied the far right. A double-click there
      // should cancel the prompt, never confirm an overwrite or deletion.
      entry.replaceChildren(prompt,confirm,cancel)
      cancel.focus()
      cancel.onclick=()=>entry.replaceChildren(...actions)
      confirm.onclick=()=>{if(!busy)action()}
    }
    if(saving){
      const replace=element('button','Overwrite','overwriteSave')
      replace.onclick=()=>confirmAction('Overwrite',()=>write(item.name,item.id))
      entry.append(replace)
      return
    }
    pick.onclick=async()=>{
      if(busy)return
      busy=true
      notice.textContent='Opening valley…'
      try{
        const data=await readGame(item.id)
        if(!data?.machine||!data?.eco||data.arrays?.length!==7)throw Error('Missing valley')
        queueLoad(item.id,saveLevel(data))
      }catch{notice.textContent='Unable to open this save. Your running valley is still here.';busy=false}
    }
    if(onDisk&&!local){
      const copy=element('button','Copy to disk','copySave')
      copy.title='Keep the browser original and create a SQLite copy'
      copy.onclick=async()=>{
        if(busy)return
        busy=true
        copy.disabled=true
        notice.textContent='Copying to disk…'
        try{
          const {id,...meta}=item
          const data=await readGame(id)
          await saveGame(meta,data)
          await show(false)
          list.scrollTop=0
          if(!notice.textContent)notice.textContent='Copied “'+item.name+'” to disk. The browser original is unchanged.'
        }catch{notice.textContent='Could not copy this save. The browser original is unchanged.'}
        finally{busy=false;copy.disabled=false}
      }
      entry.append(copy)
    }
    if(local||typeof item.id==='number'){
      const remove=element('button','','removeSave')
      remove.setAttribute('aria-label','Delete '+item.name)
      remove.title='Delete save'
      remove.innerHTML='<svg><use href="#trash"/></svg>'
      remove.onclick=()=>confirmAction('Delete',async()=>{
        busy=true
        try{
          await deleteGame(item.id)
          if(active===item.id)active=null
          entry.remove()
          notice.textContent=list.children.length?'':'No saved valleys yet.'
        }catch{notice.textContent='Could not delete this save.'}
        finally{busy=false}
      })
      entry.append(remove)
    }
  }
  async function show(saving){
    const current=++revision
    $('heading').textContent=saving?'Save game':'Load game'
    $('summary').textContent=saving?
      (onDisk?'New saves go to SQLite on this computer.':'New saves stay in this browser.')+' Choose Overwrite to replace a specific save.':
      'Select a valley to load. This replaces any unsaved progress in the current game.'
    form.hidden=!saving
    list.hidden=true
    list.replaceChildren()
    notice.textContent='Finding saved valleys…'
    if(saving){
      name.value='';name.oninput();name.focus()
    }
    try{
      const {items,warning}=await savedGames()
      if(current!==revision)return
      const slots=saving?items.filter(item=>diskId(item.id)||typeof item.id==='number'):items
      if(!saving||!busy)notice.textContent=warning||(!saving&&!slots.length?'No saved valleys yet.':'')
      slots.forEach(item=>row(item,saving))
      list.hidden=!slots.length
    }catch{if(current===revision)notice.textContent='Unable to list saved valleys.'}
  }
  return {show,leave,loaded(id){active=id},get busy(){return busy}}
}
