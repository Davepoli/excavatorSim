// Display settings live on this device. They never enter a valley snapshot.
export const presets={
  performance:{
    name:'Performance',beamWidth:0,vegetationDetail:0,waterDetail:0,pixels:1280*720,dpr:1.7,lowFps:33,recoverFps:42,
    shadowSize:1024,shadowFrames:2,reflectionWidth:320,reflectionFrames:6,
    contacts:256,contactHz:4,mistStep:8,particles:.5,plantDistance:22,woodRange:[20,34],plantShadows:false,fullCover:false
  },
  high:{
    name:'High',beamWidth:320,vegetationDetail:1,waterDetail:1,pixels:2350000,dpr:1.7,lowFps:48,recoverFps:56,
    shadowSize:2048,shadowFrames:1,reflectionWidth:640,reflectionFrames:4,
    contacts:384,contactHz:7,mistStep:6,particles:1,plantDistance:0,woodRange:[30,48],plantShadows:true,fullCover:false
  },
  cinematic:{
    name:'Cinematic',beamWidth:560,vegetationDetail:2,waterDetail:2,pixels:2560*1440,dpr:2,lowFps:48,recoverFps:56,
    shadowSize:3072,shadowFrames:1,reflectionWidth:960,reflectionFrames:2,
    contacts:512,contactHz:10,mistStep:5,particles:1,plantDistance:0,woodRange:[42,66],plantShadows:true,fullCover:true
  }
}

// Only query the default framebuffer at startup or a preset change.
// Performance keeps the single-sample fade even on drivers exposing MSAA.
export function foliageSamples(gl,preset){
  if(preset===presets.performance)return 1
  const samples=gl.getParameter(gl.SAMPLES)
  return samples>=2?samples:1
}

const key='blackpine.graphics.v1'

export function defaultPreset(gl){
  // Some browsers mask the GPU name. Only use it to pick a first-run
  // default, and never store a hardware identifier.
  try{
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    const name=info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
    if(/intel.*\b(?:uhd|hd)\b/i.test(name))return 'performance'
  }catch{}
  return 'high'
}

export function readGraphics(gl,host=window){
  let saved
  try{saved=JSON.parse(host.localStorage.getItem(key))}catch{}
  const preset=typeof saved?.preset==='string'&&Object.hasOwn(presets,saved.preset)
    ?saved.preset:defaultPreset(gl)
  return {preset,adaptive:saved?.adaptive!==false,vignette:saved?.vignette===true,daylight:saved?.daylight===true,sunbeams:saved?.sunbeams!==false}
}

export function storeGraphics(settings,host=window){
  try{
    host.localStorage.setItem(key,JSON.stringify(settings))
    return true
  }catch{return false}
}

// Resize the existing targets so the water shader and directional light
// keep referencing the same textures. Rain is made up of vertex pairs.
export function setRenderDetail(preset,shadow,reflection,rain,snow,maxSize){
  const size=Math.min(preset.shadowSize,maxSize)
  shadow.mapSize.set(size,size)
  shadow.map?.setSize(size,size)
  shadow.autoUpdate=preset.shadowFrames===1
  shadow.needsUpdate=true
  reflection.setSize(preset.reflectionWidth,preset.reflectionWidth*3/5)
  for(const geometry of [rain,snow]){
    const count=geometry.attributes.position.count
    geometry.setDrawRange(0,Math.floor(count*preset.particles/2)*2)
  }
}

export function graphicsMenu(gl,root,perf,onApply){
  const selection=readGraphics(gl)
  const radios=root.querySelectorAll('[name=quality]')
  const adaptive=root.querySelector('#adaptive')
  const vignette=root.querySelector('#vignette')
  const daylight=root.querySelector('#daylight')
  const sunbeams=root.querySelector('#sunbeams')
  const diagnostics=root.querySelector('#diagnostics')
  const note=root.querySelector('#graphicsNote')
  let pending=true,temporary=false
  function apply(){
    if(!pending)return
    pending=false
    onApply(presets[selection.preset],selection.adaptive,selection.vignette,selection.daylight,selection.sunbeams)
  }
  function show(){
    for(const radio of radios)radio.checked=radio.value===selection.preset
    adaptive.disabled=perf.fixed
    adaptive.checked=!perf.fixed&&selection.adaptive
    vignette.checked=selection.vignette
    daylight.checked=selection.daylight
    sunbeams.disabled=!presets[selection.preset].beamWidth
    sunbeams.checked=!sunbeams.disabled&&selection.sunbeams
    diagnostics.checked=perf.visible
    note.textContent=temporary?'Browser storage is unavailable. Changes last until reload.':
      perf.fixed?'The fixed URL option locks the drawing resolution.':''
  }
  root.onchange=event=>{
    const input=event.target
    if(input===diagnostics){
      if(input.checked!==perf.visible)perf.toggle()
      return
    }
    if(input.name==='quality')selection.preset=input.value
    if(input===adaptive)selection.adaptive=input.checked
    if(input===vignette)selection.vignette=input.checked
    if(input===daylight)selection.daylight=input.checked
    if(input===sunbeams)selection.sunbeams=input.checked
    pending=true
    temporary=!storeGraphics(selection)
    show()
  }
  return {apply,show}
}
