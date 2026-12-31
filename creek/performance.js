import {presets} from './graphics.js'

// Resolution is a display preference. Never feed these timings back into
// the clock, step size, simulation grids or input coordinates.
export function baseRatio(width,height,dpr,preset=presets.high){
  return Math.min(dpr,preset.dpr,Math.sqrt(preset.pixels/Math.max(1,width*height)))
}

// Each sample covers at least one second. A brief stutter or CPU-heavy
// fast-forward should not make the picture blurry. Recover more slowly.
export function resolutionControl(preset=presets.high){
  const scales=[1,.92,.84,.76]
  let level=0,slow=0,fast=0,settle=1
  return {
    get scale(){return scales[level]},
    reset(){slow=fast=0},
    sample(frameMs,updateMs){
      if(settle){settle--;return false}
      const overloaded=frameMs>1000/preset.lowFps && updateMs<frameMs*.72
      slow=overloaded?slow+1:0
      fast=frameMs<1000/preset.recoverFps?fast+1:0
      if(slow>=2&&level<scales.length-1)level++
      else if(fast>=5&&level>0)level--
      else return false
      slow=fast=0
      settle=2
      return true
    }
  }
}

export function makePerformancePanel(panel,canvas,query){
  const options=new URLSearchParams(query)
  const fixed=options.has('fixed')
  let preset=presets.high,control=resolutionControl(preset),adaptive=true
  function configure(quality,auto){
    if(quality===preset&&auto===adaptive)return
    preset=quality
    adaptive=auto
    control=resolutionControl(quality)
    headline.textContent=quality.name
    details.textContent='Measuring…'
    reset()
  }
  const intervals=[]
  const headline=panel.querySelector('strong'),details=panel.querySelector('span')
  let frames=0,duration=0,updates=0,water=0,forest=0
  panel.hidden=!options.has('perf')
  function reset(){
    frames=duration=updates=water=forest=intervals.length=0
  }
  function restart(){
    control.reset()
    reset()
  }
  function toggle(){
    panel.hidden=!panel.hidden
    reset()
  }
  function record(interval,updateMs,waterMs,forestMs){
    if(interval<=0||interval>250){restart();return false}
    frames++
    duration+=interval
    updates+=updateMs
    if(!panel.hidden){
      intervals.push(interval)
      water+=waterMs
      forest+=forestMs
    }
    if(duration<1000)return false
    const frameMs=duration/frames
    if(!panel.hidden){
      intervals.sort((a,b)=>a-b)
      const p95=intervals[Math.ceil(frames*.95)-1]
      headline.textContent=Math.round(1000/frameMs)+' FPS   ·   '+p95.toFixed(1)+' ms p95'
      details.textContent=canvas.width+' × '+canvas.height+'   ·   '+Math.round(100*control.scale)+'%'+
        '\n'+preset.name+'   ·   '+(adaptive&&!fixed?'Auto':'Fixed')+
        '\nWater step  '+(water/frames).toFixed(2)+' ms / frame'+
        '\nForest sync  '+(forest/frames).toFixed(2)+' ms / frame'
    }
    const changed=adaptive&&!fixed&&control.sample(frameMs,updates/frames)
    reset()
    return changed
  }
  return {toggle,reset:restart,record,configure,fixed,get visible(){return !panel.hidden},get scale(){return control.scale}}
}
