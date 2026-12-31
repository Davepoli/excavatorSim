// Resolution is a display preference. Never feed these timings back into
// the clock, step size, simulation grids or input coordinates.
export function baseRatio(width,height,dpr){
  return Math.min(dpr,1.7,Math.sqrt(2350000/(width*height)))
}

// Each sample covers at least one second. A brief stutter or CPU-heavy
// fast-forward should not make the picture blurry. Recover more slowly.
export function resolutionControl(){
  const scales=[1,.92,.84,.76]
  let level=0,slow=0,fast=0,settle=1
  return {
    get scale(){return scales[level]},
    reset(){slow=fast=0},
    sample(frameMs,updateMs){
      if(settle){settle--;return false}
      const overloaded=frameMs>1000/48 && updateMs<frameMs*.72
      slow=overloaded?slow+1:0
      fast=frameMs<1000/56?fast+1:0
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
  const control=resolutionControl()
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
        '\nWater step  '+(water/frames).toFixed(2)+' ms / frame'+
        '\nForest sync  '+(forest/frames).toFixed(2)+' ms / frame'
    }
    const changed=!fixed&&control.sample(frameMs,updates/frames)
    reset()
    return changed
  }
  return {toggle,reset:restart,record,get visible(){return !panel.hidden},get scale(){return control.scale}}
}
