import {$} from './hud.js'

const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
const rate=q=>(q<.01?(1000*q).toFixed(1):Math.round(1000*q))+' L/s'
export function springStatus(s){
  if(s.connected)return rate(s.outflow)+' to creek'
  if(s.flow>.0001)return (s.flow<.001?'Drops · ':'Seep · ')+rate(s.flow)
  return s.exposed?'Ponded':'Damp soil'
}

function advice(s,depth){
  if(!s.exposed)return 'Look for dark, damp soil uphill. Groundwater is about '+depth.toFixed(1)+' m down.'
  if(s.pondArea<15||s.width<4.5)return 'Excavate a basin about 5 m wide, with sloping edges. Keep the centre below the water table.'
  if(s.pondVolume<3.5)return 'Deepen the centre with Soil. Keep the shallow edges for roots.'
  if(s.conductance<.7)return 'Widen the shallow shelf. Leave space for roots around the pond.'
  if(s.connected)return s.treeCover<.5?'The stream reaches the creek. Keep the young banks intact through dry weather.':'The stream reaches the creek. Rooted banks help sustain the flow.'
  if(s.run<1)return 'Open a narrow outlet from the pond and grade it downhill.'
  return 'The trickle fades after '+s.run.toFixed(1)+' m. Extend the cut or let the banks recover.'
}

// The map marks the former bed. No automatic actions or shortcuts to the
// site. It is up to the driver to uncover the seep and grade the outlet.
export function makeHeadwaters(sim,op,ring,toast){
  const sources=sim.tributaries||[]
  const pins=[]
  let selected=-1
  const button=$('springs')
  button.hidden=!sources.length
  const visited=sources.map(s=>s.connected)
  for(const s of sources){
    pins.push(s.spots.map((point,i)=>({point,mesh:ring(i?.51:1.04,i?0xffcc66:0x7ceeff,.075)})))
  }
  function select(index,restore=false){
    selected=sources[index]?index:-1
    button.classList.toggle('on',selected>=0)
    if(restore)sources.forEach((s,i)=>visited[i]=s.connected)
  }
  function inspect(){
    const pos=op.root.position
    return sources.map((s,i)=>{
      const depth=Math.max(0,sim.ground(s.x,s.z)-s.table)
      const action=selected===i?'Stop tracking':'Track spring'
      const progress=s.exposed?'<small>'+s.width.toFixed(1)+' m wide · '+s.pondArea.toFixed(1)+' m² below the water table<br>'+
        Math.round(s.pondWater*1000).toLocaleString('en-US')+' L stored · '+Math.floor(s.soil*100)+'% soil moisture · '+
        Math.floor(s.bankGrowth*100)+'% cover · '+s.treeCount+(s.treeCount===1?' tree':' trees')+'<br>'+
        'Bank reserve '+s.bankStorage.toFixed(2)+' m³ · Spring '+rate(s.flow)+
        (s.bankRelease>.00005?' including '+rate(s.bankRelease)+' from banks':'')+'</small>':''
      return '<section><div class="line"><strong>'+s.name+' · '+Math.round(distance(s,pos))+' m</strong><span>'+springStatus(s)+'</span></div>'+
        progress+'<p>'+advice(s,depth)+'</p><button class="trackSpring" data-source="'+i+'">'+action+'</button></section>'
    }).join('')
  }
  function draw(hide){
    if(!sources.length)return
    for(let i=0;i<pins.length;i++)for(const {mesh,point} of pins[i]){
      const source=sources[i],eye=point===source.spots[0]
      mesh.visible=!hide&&i===selected&&!source.connected&&(eye?!source.exposed:source.conductance>.5)
      if(!mesh.visible)continue
      const {x,z}=point,d=sim.depth(x,z)
      mesh.position.set(x,sim.ground(x,z)+d+.08,z)
      mesh.material.opacity=eye?.55:d>.05?.24:.75
    }
  }
  function hud(angle,hidden,quiet){
    const pos=op.root.position
    if(!sources.length)return
    for(let i=0;i<sources.length;i++){
      const s=sources[i]
      if(s.connected&&!visited[i])toast(s.name+' now feeds the creek',3800)
      visited[i]=s.connected
    }
    button.hidden=hidden
    const s=sources[selected]
    $('springArrow').toggleAttribute('hidden',!s)
    $('springDrop').toggleAttribute('hidden',!!s)
    $('springLabel').textContent=s?s.name+' · '+Math.round(distance(s,pos))+' m':
      'Springs · '+sources.filter(p=>p.connected).length+'/'+sources.length
    if(!s)return
    const azimuth=Math.atan2(s.x-pos.x,pos.z-s.z)+angle
    $('springArrow').style.transform='rotate('+azimuth+'rad)'
    if(quiet)return
    const gap=Math.max(0,sim.ground(s.x,s.z)-s.table)
    const size=s.pondArea.toFixed(1)+' m² below the water table'
    $('springTip').textContent=s.connected?springStatus(s)+' · protect the damp banks':
      distance(s,pos)>12&&!s.exposed?'Follow the west bank uphill · look for dark soil':
      !s.exposed?'Dig into damp soil · groundwater '+gap.toFixed(1)+' m down':
      op.load?'Leave the spoil at least 4 m off the stream bed':
      s.conductance<.7?'Shape a 5 m pond · '+size:
      s.pondWater<.4?'Water is seeping in · '+rate(s.flow):
      s.run>1?s.run.toFixed(1)+' m of flow · extend the cut or protect new growth':
      'Cut the amber ridges toward the creek · '+springStatus(s)
  }
  return {draw,inspect,select,get selected(){return selected},update(angle,hidden,quiet){
    $('springTip').hidden=quiet||selected===-1
    hud(angle,hidden,quiet)
  }}
}
