import * as T from 'three'

// These sections are just lists of geometry. Timber IDs, brush, stone
// indices and the positions used by the simulation stay in creation order.
const cellKey=(x,z)=>Math.floor(x/12)+','+Math.floor(z/12)
const point=new T.Vector3(),clip=new T.Matrix4(),frustum=new T.Frustum()

// Reduce the roundness of trunks and saw cuts, and taper small offshoots
// to their axes. Only drop triangles once their projected area is zero.
// Crown, twig atlas, wind weights and the main root plate stay intact.
function woodDetail(geometry,parts){
  const pos=geometry.attributes.position,next=new T.Vector3()
  const delta=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  const map=new Uint32Array(pos.count)
  for(let i=0;i<map.length;i++)map[i]=i
  function move(i,x,y,z,to){
    delta.setXYZ(i,x-pos.getX(i),y-pos.getY(i),z-pos.getZ(i))
    map[i]=to
  }
  for(const {first,sides,cap} of parts){
    const stride=cap?3:2
    if(sides===8||sides===14){
      // Move odd vertices onto the chord between even neighbours.
      // UVs keep their original spacing until the faces are coplanar.
      for(let j=1;j<sides;j+=2)for(let k=0;k<stride;k++){
        const i=first+j*stride+k,to=i-stride
        point.fromBufferAttribute(pos,to).add(next.fromBufferAttribute(pos,i+stride)).multiplyScalar(.5)
        move(i,point.x,point.y,point.z,to)
      }
    }else if(cap&&sides<=4){
      const base=new T.Vector3()
      for(let j=0;j<sides;j++)base.add(point.fromBufferAttribute(pos,first+j*stride))
      base.divideScalar(sides)
      const tip=first-1
      for(let j=0;j<=sides;j++){
        const i=first+j*stride
        move(i,base.x,base.y,base.z,first)
        for(let k=1;k<=2;k++)move(i+k,pos.getX(tip),pos.getY(tip),pos.getZ(tip),tip)
      }
    }
  }
  geometry.setAttribute('lodShift',delta)
  return map
}

// Move vertices continuously before switching the index list. The CPU
// checks the nearest point of the whole object's bounds. That way even
// the closest vertex has finished moving when the smaller list takes over.
export function distanceMaterial(material,range,stones=false){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-distance-'+stones
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.detailRange=range
    shader.vertexShader='attribute vec3 lodShift; uniform vec2 detailRange;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 lodPoint=${stones?'instanceMatrix[3].xyz':'position'};
        float lodAmount=smoothstep(detailRange.x,detailRange.y,distance(cameraPosition,lodPoint));
        transformed+=lodShift*lodAmount;
      `)
  }
}

function sectionsFor(geometry,items,parts){
  const remap=woodDetail(geometry,parts)
  const source=geometry.index.array,pos=geometry.attributes.position
  const extent=new T.Vector3()
  const groups=new Map(),entries=[],coarse=new source.constructor(source.length)
  let index=0,write=0
  for(const item of items){
    const {start,end,a}=item,key=cellKey(a.x,a.z)
    let group=groups.get(key)
    if(!group){
      group={bounds:new T.Box3(),inside:false}
      groups.set(key,group)
    }
    const bounds=new T.Box3()
    for(let i=start;i<end;i++)bounds.expandByPoint(point.fromBufferAttribute(pos,i))
    // Includes storm sway, then the full +/-1.8 m mirror correction.
    bounds.expandByScalar(.9)
    bounds.min.y-=1.81;bounds.max.y+=1.81
    group.bounds.union(bounds)
    const begin=index,small=write
    while(index<source.length&&source[index]<end){
      const x=remap[source[index++]],y=remap[source[index++]],z=remap[source[index++]]
      if(x===y||y===z||z===x)continue
      coarse[write++]=x;coarse[write++]=y;coarse[write++]=z
    }
    // The full diagonal also bounds a rotated tree around the root.
    const radius=bounds.getSize(extent).length()
    entries.push({group,item,bounds,radius,full:source.subarray(begin,index),low:coarse.subarray(small,write)})
  }
  return {groups:[...groups.values()],entries}
}

// One draw per original batch. Cache a compact index list per camera.
// The vertex buffers, including GPU timber slots, are shared across views.
export function sectionTimber(mesh,items,parts,range){
  const geometry=mesh.geometry,source=geometry.index
  const {groups,entries}=sectionsFor(geometry,items,parts)
  const views=new WeakMap(),moved=new T.Sphere()
  function select(camera,shadow){
    let view=views.get(camera)
    if(!view){
      const indices=new T.BufferAttribute(new source.array.constructor(source.count),1)
      indices.setUsage(T.DynamicDrawUsage)
      view={indices,lists:[],count:0,version:-1}
      views.set(camera,view)
    }
    const {indices,lists}=view
    let dirty=source.version!==view.version,n=0
    const limit=range.value.y**2
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    point.setFromMatrixPosition(camera.matrixWorld)
    for(const group of groups)group.inside=frustum.intersectsBox(group.bounds)
    // Keep creation order for overlapping cutouts and coplanar faces.
    for(const entry of entries){
      // A felled stem may be across the valley from its cut stump.
      // Retain both halves and always read live bite/harvest indices.
      const {item,bounds}=entry
      if(!entry.group.inside||!frustum.intersectsBox(bounds)){
        if(!item.mobile||!frustum.intersectsSphere(moved.set(item.body.a,entry.radius)))continue
      }
      const distant=!shadow&&!item.mobile&&distanceSquared(point,bounds)>limit
      const list=distant?entry.low:entry.full
      if(lists[n]!==list){dirty=true;lists[n]=list}
      n++
    }
    if(dirty||n!==lists.length){
      lists.length=n
      let at=0
      for(const list of lists){indices.array.set(list,at);at+=list.length}
      view.version=source.version
      view.count=at
      indices.clearUpdateRanges()
      if(at){indices.addUpdateRange(0,at);indices.needsUpdate=true}
    }
    geometry.setIndex(indices)
    geometry.setDrawRange(0,view.count)
  }
  function restore(){
    geometry.setIndex(source)
    geometry.setDrawRange(0,Infinity)
  }
  mesh.onBeforeRender=(renderer,scene,camera)=>select(camera,false)
  mesh.onBeforeShadow=(renderer,object,camera,shadowCamera)=>select(shadowCamera,true)
  mesh.onAfterRender=mesh.onAfterShadow=restore
}

function distanceSquared(p,box){
  const lo=box.min,hi=box.max
  const x=Math.max(0,lo.x-p.x,p.x-hi.x),y=Math.max(0,lo.y-p.y,p.y-hi.y),z=Math.max(0,lo.z-p.z,p.z-hi.z)
  return x*x+y*y+z*z
}

// The 20 faces of an icosahedron converge to eight faces by pairing
// vertices on the same major axis. The other twelve faces collapse into
// edges. Keep the original normals, variation and instance colours.
function gravelFaces(geometry){
  const pos=geometry.attributes.position
  const delta=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  const faces=[],edges=[]
  for(let i=0;i<pos.count;i+=3){
    const unique=new Set()
    for(let k=i;k<i+3;k++){
      const v=point.fromBufferAttribute(pos,k)
      const major=Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))
      const axis=Math.abs(v.x)===major?'x':Math.abs(v.y)===major?'y':'z'
      const sign=Math.sign(v[axis])
      unique.add(axis+sign)
      v.negate()
      v[axis]+=sign*1.04
      delta.setXYZ(k,v.x,v.y,v.z)
    }
    const group=unique.size===3?faces:edges
    group.push(i,i+1,i+2)
  }
  geometry.setAttribute('lodShift',delta)
  // The original has flat-shaded, independent faces. Keep non-indexed
  // instancing and move the surviving triangles to the front just once.
  const order=faces.concat(edges)
  for(const attr of Object.values(geometry.attributes)){
    const input=attr.array.slice(),size=attr.itemSize
    for(let i=0;i<order.length;i++)for(let k=0;k<size;k++){
      attr.array[i*size+k]=input[order[i]*size+k]
    }
  }
  return faces.length
}

// Keep the CPU instance array in saved order for the thumb and for bed
// updates. Only a section with a moved stone needs a new bounding volume.
export function sectionGravel(scene,source,sites,range){
  const {geometry,material}=source
  const short=gravelFaces(geometry)
  distanceMaterial(material,range,true)
  const cells=new Map(),slots=[],dirty=new Set()
  for(let i=0;i<sites.length;i++){
    const s=sites[i],key=cellKey(s.x,s.z)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(i)
  }
  const tone=new T.Color(),matrix=new T.Matrix4()
  for(const ids of cells.values()){
    const mesh=new T.InstancedMesh(geometry,material,ids.length)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.name=source.name
    mesh.castShadow=mesh.receiveShadow=true
    for(let slot=0;slot<ids.length;slot++){
      const id=ids[slot]
      slots[id]={mesh,slot}
      source.getColorAt(id,tone)
      mesh.setColorAt(slot,tone)
      move(id)
    }
    mesh.onBeforeRender=(renderer,scene,camera)=>{
      point.setFromMatrixPosition(camera.matrixWorld)
      if(mesh.boundingSphere.distanceToPoint(point)>range.value.y)
        geometry.setDrawRange(0,short)
    }
    mesh.onAfterRender=()=>geometry.setDrawRange(0,Infinity)
    scene.add(mesh)
  }
  scene.remove(source)
  function move(id){
    const {mesh,slot}=slots[id]
    source.getMatrixAt(id,matrix)
    mesh.setMatrixAt(slot,matrix)
    dirty.add(mesh)
  }
  function flush(){
    for(const mesh of dirty){
      mesh.instanceMatrix.needsUpdate=true
      // Bounds include the full vertical correction in the mirror.
      mesh.computeBoundingBox()
      mesh.boundingBox.min.y-=1.85
      mesh.boundingBox.max.y+=1.85
      mesh.boundingSphere=mesh.boundingBox.getBoundingSphere(mesh.boundingSphere||new T.Sphere())
    }
    dirty.clear()
  }
  flush()
  return {move,flush}
}
