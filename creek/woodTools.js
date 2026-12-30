import {makeThumb} from './thumb.js'
import * as T from 'three'
import {nearest} from './timber.js'
import {BladeContact,BucketContact} from './toolContact.js'
import {$} from './hud.js'

const V=T.Vector3
export function makeWoodTools(scene,sim,timber,op,world,toast,keys,forest){
  const thumb=makeThumb(op,sim,timber,forest,toast)
  const flags=new T.InstancedMesh(new T.RingGeometry(.88,1,44).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.87,depthTest:false,depthWrite:false,toneMapped:false,side:T.DoubleSide}),100)
  flags.count=0;flags.frustumCulled=false;flags.renderOrder=10;scene.add(flags)
  const preview=new T.Mesh(new T.CylinderGeometry(1,1,1,16).rotateZ(Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.43,depthWrite:false,toneMapped:false}))
  preview.visible=false;preview.renderOrder=9;scene.add(preview)
  const gold=new T.Color(0xffc248),green=new T.Color(0x82ffdb),white=new T.Color(0xffffff)
  const transform=new T.Object3D(),prev=new V(),tip=new V(),contacts=[]
  let bucket,blade,uprooted
  function syncPosition(){
    op.tip.getWorldPosition(prev)
    bucket=new BucketContact(op.tip.parent)
    blade=op.blade?new BladeContact(op.blade,op.motion):null
  }
  syncPosition()
  let selected=null
  function toggle(){
    if(op.task){toast('Finish the current stroke first');return}
    if(op.load){toast('Empty the bucket before handling timber');return}
    if(timber.held||thumb.held){toast('Release the load first');return}
    if(thumb.enabled)thumb.toggle()
    world.woodMode=!world.woodMode
    $('timber').classList.toggle('on',world.woodMode)
    $('prompt').textContent=''
    if(!world.woodMode){flags.count=0;preview.visible=false}
  }
  function canReach(p){
    return Math.hypot(p.x-op.root.position.x,p.z-op.root.position.z)<=10.03*op.scale
  }
  function target(t){
    if(t.state==='rooted')return t.a.clone().lerp(t.b,Math.min(.64,1.65/t.length))
    // Use the nearest reachable point on a long trunk if its centre is too far.
    const center=t.a.clone().lerp(t.b,.5)
    if(!canReach(center)){
      const near=nearest(t,op.root.position)
      for(let k=1;k<=10;k++){
        const point=center.clone().lerp(near,k*.1)
        if(canReach(point))return point
      }
    }
    return center
  }
  function pick(ray,point){
    const onRay=new V(),onLog=new V()
    let score=Infinity,best=null
    for(const t of timber.byId.values()){
      if(t.state==='falling'||t.state==='held')continue
      const d=ray.distanceSqToSegment(t.a,t.b,onRay,onLog)
      const r=t.radius+(t.state==='loose'?.55:.49)
      if(d>r*r)continue
      const depth=onRay.distanceTo(ray.origin)
      if(point&&depth>point.distanceTo(ray.origin)+.94)continue
      const metric=d+.014*depth
      if(metric<score){score=metric;best=t}
    }
    return best
  }
  function action(t){
    if(!t)return ''
    return t.state==='rooted'?(t.kind==='stump'?'Pry':'Fell'):'Lift'
  }
  function activate(ray,point){
    if(op.task)return
    if(thumb.enabled){thumb.clamp();return}
    if(timber.held){
      if(!point)return
      const destination=point.clone(),r=timber.held.radius
      destination.y=Math.max(point.y+r+.12,timber.supportHeight(point.x,point.z)-r*.44+.06)
      op.workWood('Place',destination,()=>timber.release())
      return
    }
    const t=pick(ray,point)
    if(!t){toast('Click a marked trunk, stump or log');return}
    const p=target(t)
    const type=action(t)
    op.workWood(type,p,tooth=>{
      if(type==='Lift'){
        if(!timber.grip(t,tooth))toast('Lost contact · try the trunk again')
      }else if(nearest(t,tooth).distanceTo(tooth)<1.28){
        timber.fell(t,t.a.clone().sub(op.root.position))
      }else toast('Too steep to reach · reposition the tracks')
    })
  }
  function highlight(ray,point,hide=false){
    preview.visible=false
    if(hide){flags.count=0;return}
    if(thumb.enabled){
      flags.count=0
      if(thumb.ready&&!thumb.closing){
        transform.position.copy(thumb.ready.at);transform.position.y+=thumb.ready.r+.035
        transform.scale.setScalar(thumb.ready.r+.16);transform.updateMatrix()
        flags.setColorAt(0,green);flags.setMatrixAt(0,transform.matrix)
        flags.instanceMatrix.needsUpdate=flags.instanceColor.needsUpdate=true
        flags.count=1
      }
      return
    }
    selected=ray&&!timber.held?pick(ray,point):null
    flags.count=0
    if(timber.held){
      if(!point||op.task)return
      const {length,radius}=timber.held,yaw=timber.gripYaw
      const offset=(.5-timber.gripAt)*length
      const y=Math.max(point.y,timber.supportHeight(point.x,point.z))
      preview.position.set(point.x+offset*Math.cos(yaw),y,point.z+offset*Math.sin(yaw))
      preview.scale.set(length,radius,radius)
      preview.rotation.y=-yaw
      preview.material.color.setHex(op.check(point.x,point.z,true)?0xf28269:0x93f1c8)
      preview.visible=true
      return y+radius+.03
    }
    for(const t of timber.byId.values()){
      if(t.state==='falling'||t.state==='held')continue
      if(t.state==='rooted'&&t.a.distanceToSquared(op.root.position)>120)continue
      const p=target(t)
      if(!canReach(p)||op.check(p.x,p.z,true))continue
      const r=t===selected?.78:.54
      transform.position.copy(p)
      transform.position.y=Math.max(t.state==='rooted'?t.a.y:p.y+t.radius,sim.ground(p.x,p.z)+sim.depth(p.x,p.z))+.06
      transform.scale.setScalar(r);transform.updateMatrix()
      flags.setColorAt(flags.count,t===selected?white:t.state==='rooted'?gold:green)
      flags.setMatrixAt(flags.count++,transform.matrix)
      if(flags.count>=100)break
    }
    flags.instanceMatrix.needsUpdate=true
    if(flags.instanceColor)flags.instanceColor.needsUpdate=true
  }
  function move(dt,previousTask){
    op.tip.getWorldPosition(tip)
    bucket.move()
    contacts.length=0
    uprooted=false
    if(blade){
      blade.move()
      uprooted=blade.pry(timber,op.root,op.bladeMode)
      contacts.push(blade)
    }
    const rotation=Number(keys.has('KeyJ'))-Number(keys.has('KeyK'))
    thumb.update(dt,rotation)
    if(thumb.enabled){
      prev.copy(tip)
      if(!thumb.held&&!thumb.ready&&!thumb.closing)contacts.push(bucket)
      return contacts
    }
    if(timber.held)timber.carry(tip,rotation,dt)
    else if(!previousTask&&!op.task&&op.active)timber.push(prev,tip)
    prev.copy(tip)
    // Let the timber tool hook and release a log without pushing it away.
    if(!timber.held&&!previousTask?.wood&&!op.task?.wood)contacts.push(bucket)
    return contacts
  }
  function updateHUD(){
    $('grip').hidden=!world.woodMode
    $('thumb').classList.toggle('on',thumb.enabled)
    $('thumb').setAttribute('aria-pressed',String(thumb.enabled))
    $('release').hidden=!thumb.enabled&&!timber.held
    $('release').textContent=thumb.enabled?(thumb.held?'Release':thumb.closing?'Open':'Close'):'Release'
    for(const button of $('grip').querySelectorAll('[data-key]'))button.hidden=!thumb.held&&!timber.held
    if(thumb.enabled){
      $('action').textContent=thumb.closing?'Open':'Close'
      $('prompt').textContent=thumb.held?
        (thumb.slipping?'Grip slipping · lower the load':thumb.held.kind+' · J / K to turn · Space to release'):
        thumb.closing?'Thumb closed · Space to open':thumb.ready?
        'Space to grip '+thumb.ready.kind:'Guide the open jaws around a log, branch or rock · Space to close'
      return
    }
    if(!world.woodMode)return
    const actionName=op.task?.wood|| (timber.held?'Place':action(selected)||'Timber')
    $('action').textContent=actionName
    $('prompt').textContent=op.task?.wood?({Fell:'Pushing the trunk',Pry:'Uprooting the stump',Lift:'Hooking the log',Place:'Placing timber'}[actionName]):
      timber.held?'Click to place · J / K to rotate':selected?
      (op.check(target(selected).x,target(selected).z,true)||actionName+' '+(selected.state==='loose'?'log':selected.kind)):
      'Amber · fell or uproot    /    Mint · lift timber'
  }
  return {toggle,thumb,move,highlight,activate,updateHUD,syncPosition,get uprooted(){return uprooted}}
}
