// Named snapshots share a database with a lightweight catalogue. Fetching
// a list of names never deserializes every valley's seven simulation grids.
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
export async function saveGame(meta,data){
  return access(['valleys','catalogue'],'readwrite',tx=>{
    const req=tx.objectStore('valleys').add(data)
    req.onsuccess=()=>tx.objectStore('catalogue').add({...meta,id:req.result},req.result)
    return req
  })
}
export function deleteGame(id){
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
  let items=[]
  try{items=await access(['catalogue'],'readonly',tx=>tx.objectStore('catalogue').getAll())}
  catch(error){if(!old.length)throw error}
  return items.reverse().concat(old)
}
export async function readGame(id){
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
  let revision=0,busy=false
  function leave(){
    if(busy)return
    revision++
    back()
  }
  $('saveBack').onclick=leave
  name.oninput=()=>{$('saveNow').disabled=!name.value.trim()}
  form.onsubmit=async e=>{
    e.preventDefault()
    const title=name.value.trim()
    if(busy||!title)return
    busy=true
    $('saveNow').disabled=$('saveBack').disabled=name.disabled=true
    notice.textContent='Saving…'
    try{
      const {meta,data}=snapshot()
      await saveGame({...meta,name:title,date:Date.now()},data)
      finish(title)
    }catch{notice.textContent='Could not save this valley. Check available space and browser storage access.'}
    finally{busy=false;$('saveNow').disabled=$('saveBack').disabled=name.disabled=false}
  }
  function element(tag,text,cls){
    const node=document.createElement(tag)
    node.textContent=text
    if(cls)node.className=cls
    return node
  }
  function row(item){
    const entry=element('div','','valley')
    const pick=element('button','','chooseValley')
    if(item.image){
      const img=element('img','')
      img.src=item.image;img.alt=''
      pick.append(img)
    }
    const text=element('span','','saveInfo')
    text.append(element('strong',item.name))
    if(item.date){
      const date=new Date(item.date).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})
      text.append(element('span',(item.level==='expert'?'Expert':item.level==='logged-v1'?'Logged · Original':item.level==='logged'?'Logged':'Classic')+(item.compact?' · CAT 308':'')+' · '+date),element('b',item.progress+'% restored · '+item.area+' m² · '+item.clock))
    }else text.append(element('span','Earlier version · progress recalculated on load'))
    pick.append(text)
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
    entry.append(pick)
    if(typeof item.id==='number'){
      const remove=element('button','','removeSave')
      remove.setAttribute('aria-label','Delete '+item.name)
      remove.title='Delete save'
      remove.innerHTML='<svg><use href="#trash"/></svg>'
      remove.onclick=()=>{
        if(busy)return
        const cancel=element('button','Cancel')
        const confirm=element('button','Delete','danger')
        entry.replaceChildren(element('strong','Delete “'+item.name+'”?'),cancel,confirm)
        cancel.focus()
        cancel.onclick=()=>entry.replaceChildren(pick,remove)
        confirm.onclick=async()=>{
          if(busy)return
          busy=true
          try{
            await deleteGame(item.id)
            entry.remove()
            if(!list.children.length)notice.textContent='No saved valleys yet.'
          }catch{notice.textContent='Could not delete this save.'}
          finally{busy=false}
        }
      }
      entry.append(remove)
    }
    list.append(entry)
  }
  async function show(saving){
    const current=++revision
    $('heading').textContent=saving?'Save game':'Load game'
    $('summary').textContent=saving?'Create a new save in this browser. Earlier saves stay intact.':'Select a valley to load. This replaces any unsaved progress in the current game.'
    form.hidden=!saving
    list.hidden=saving
    list.replaceChildren()
    notice.textContent=''
    if(saving){
      name.value='';name.oninput();name.focus()
    }else{
      notice.textContent='Finding saved valleys…'
      try{
        const items=await savedGames()
        if(current!==revision)return
        notice.textContent=items.length?'':'No saved valleys yet.'
        items.forEach(row)
      }catch{notice.textContent='Allow local storage to view your saved valleys.'}
    }
  }
  return {show,leave,get busy(){return busy}}
}
