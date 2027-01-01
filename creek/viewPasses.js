import * as T from 'three'
import {N,S} from './hydro.js'

// Each square owns 8 × 8 quads. Neighbours share edge vertices, including
// the last row/column and the corners where four patches meet.
const side=8,edge=N-1,span=edge*S/2
export function makeWaterView(river){
  const tiles=[],stride=Math.ceil(edge/side)
  for(let z=0;z<edge;z+=side)for(let x=0;x<edge;x+=side){
    tiles.push({x,z,right:Math.min(x+side,edge),bottom:Math.min(z+side,edge),
      box:new T.Box3(),wetArea:0,visible:false})
  }
  const {position,fluid,sheetInfo}=river.attributes
  const indices=river.index.setUsage(T.DynamicDrawUsage)
  const original=indices.array.slice()
  const clip=new T.Matrix4(),frustum=new T.Frustum(),projected=new T.Box3()
  river.setDrawRange(0,0)

  // Read only the finished display buffers. A triangle can pass the water
  // shader's .003 m cutoff if any one of its three vertices reaches it.
  function sync(){
    const depths=fluid.array,heights=position.array,ice=sheetInfo.array
    for(const tile of tiles){
      const {x,z,right,bottom,box}=tile
      let left=N,top=N,lastX=-1,lastZ=-1,wet=0
      for(let j=z;j<=bottom;j++){
        for(let k=x;k<=right;k++){
          if(depths[4*(j*N+k)]<.00299)continue
          // Shared edges count half and shared corners a quarter.
          wet+=(k===x||k===right ? .5 : 1)*(j===z||j===bottom ? .5 : 1)
          if(k<left)left=k
          if(k>lastX)lastX=k
          if(j<top)top=j
          lastZ=j
        }
      }
      tile.wetArea=wet*S*S
      if(!wet)continue
      // Retain every vertex of a shoreline triangle, including the dry
      // ones sitting above or below the pool, ice freeboard and wave motion.
      left=Math.max(x,left-1);lastX=Math.min(right,lastX+1)
      top=Math.max(z,top-1);lastZ=Math.min(bottom,lastZ+1)
      let low=Infinity,high=-Infinity
      for(let j=top;j<=lastZ;j++)for(let k=left;k<=lastX;k++){
        const i=j*N+k,y=heights[3*i+1]+ice[2*i]*.09
        low=Math.min(low,y);high=Math.max(high,y)
      }
      box.min.set(left*S-span,low,top*S-span)
      box.max.set(lastX*S-span,high,lastZ*S-span)
      box.expandByScalar(.015)
    }
  }

  // Compact the draw into one call without changing the order of the
  // transparent triangles, their vertex IDs or the waterline lookup grid.
  function rebuild(){
    let count=0
    for(let row=0;row<edge;row++){
      const start=Math.floor(row/side)*stride
      for(let t=start;t<start+stride;t++){
        const tile=tiles[t]
        if(!tile.visible)continue
        const base=row*edge
        const end=(base+tile.right)*6
        for(let i=(base+tile.x)*6;i<end;i++)indices.array[count++]=original[i]
      }
    }
    river.setDrawRange(0,count)
    indices.clearUpdateRanges()
    if(count){
      indices.addUpdateRange(0,count)
      indices.needsUpdate=true
    }
  }

  // The footprint only chooses a refresh rate. It can overestimate
  // overlapping patches, and never rejects a surface behind a hill.
  function coverage(camera){
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip)
    const e=clip.elements,p=camera.projectionMatrix.elements
    const scale=.25*p[0]*p[5]
    let changed=false,area=0
    for(const tile of tiles){
      const {box}=tile
      const visible=tile.wetArea>0&&frustum.intersectsBox(box)
      if(visible!==tile.visible){tile.visible=visible;changed=true}
      if(!visible||area>=.12)continue
      if(box.distanceToPoint(camera.position)<7||frustum.planes[5].intersectsBox(box)){
        area=1
        continue
      }
      const {min,max}=projected.copy(box).applyMatrix4(clip)
      const w=Math.min(1,max.x)-Math.max(-1,min.x)
      const h=Math.min(1,max.y)-Math.max(-1,min.y)
      // Approximate the screen area of the horizontal wet portion at
      // the patch centre, capped by its clipped rectangle. A distant
      // stream seen edge-on occupies far less than its box of steep banks.
      const x=(box.min.x+box.max.x)*.5,y=(box.min.y+box.max.y)*.5,z=(box.min.z+box.max.z)*.5
      const depth=Math.max(.01,e[3]*x+e[7]*y+e[11]*z+e[15])
      const footprint=tile.wetArea*scale*Math.abs(camera.position.y-y)/(depth*depth*depth)
      area+=Math.max(.000001,Math.min(w*h*.25,footprint))
    }
    if(changed)rebuild()
    return Math.min(1,area)
  }
  return {sync,coverage}
}

// Preserve the preset's active cadence for moving machinery and timber.
// Only defer a pass when its cached image is still useful.
export function makeViewSchedule(shadow){
  let preset,first=true,wet=false,small=false,previousSurvey=false
  let shadowAge=0,mirrorAge=0,lastShadow=0,lastMirror=0,flash=0
  const eye=new T.Vector3(),orientation=new T.Quaternion(),projection=new T.Matrix4()
  const sunDirection=new T.Vector3()

  function configure(p){
    preset=p
    first=true
    shadow.autoUpdate=false
  }

  function plan(camera,area,{now,survey,refresh,active,sun,lightning}){
    const reset=first||previousSurvey!==survey||!projection.equals(camera.projectionMatrix)
    const lightChange=sunDirection.distanceToSquared(sun)>.0004||Math.abs(flash-lightning)>.05
    const moving=active||lightChange
    const shifted=eye.distanceToSquared(camera.position)
    const turn=1-Math.abs(orientation.dot(camera.quaternion))
    const steady=!moving&&shifted<.0004&&turn<.0000005
    // Hysteresis prevents a thin creek at the threshold alternating rates.
    small=area>0&&area<(small ? .10 : .05)
    const base=preset.reflectionFrames
    const interval=small&&steady?base*2:base
    mirrorAge++
    const limit=now-lastMirror>=250&&mirrorAge>=base
    const mirror=area>0&&(!wet||refresh||reset||lightChange||shifted>1||turn>.001||
      mirrorAge>=interval||limit)
    if(mirror){
      mirrorAge=0;lastMirror=now
      eye.copy(camera.position);orientation.copy(camera.quaternion)
    }
    wet=area>0

    // Avoid a shadow draw on the next scheduled mirror frame when possible.
    // Reuse is bounded in both frames and wall time on slower hardware.
    const cadence=preset.shadowFrames
    const gap=moving?cadence:2*cadence
    const stagger=wet&&!mirror&&mirrorAge+1===interval
    shadowAge++
    if(reset||lightChange||shadow.needsUpdate||shadowAge>=gap||
       (gap>1&&stagger&&shadowAge===gap-1)||
       (shadowAge>=cadence&&now-lastShadow>=85)){
      shadow.needsUpdate=true
      shadowAge=0;lastShadow=now
      sunDirection.copy(sun);flash=lightning
    }
    first=false
    previousSurvey=survey
    projection.copy(camera.projectionMatrix)
    return mirror
  }
  return {configure,plan}
}

export function sceneInMotion(op,timber,climate,dirty){
  if(op.active||dirty||op.motion.blade||climate.storm||climate.blizzard||climate.wind>.32)return true
  for(const body of timber.dynamic){
    if(body.state==='falling'||body.va.lengthSq()>.36||body.vb.lengthSq()>.36)return true
  }
  return false
}
