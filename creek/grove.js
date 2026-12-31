import * as T from 'three'
import {Batch,foliageMaterial} from './forest.js'

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const radial=(a,r,y)=>V(r*Math.cos(a),y,r*Math.sin(a))
const color=(hex,f=1)=>new T.Color(hex).multiplyScalar(f)
const up=V(0,1,0),axis=V(),turn=new T.Quaternion(),pose=new T.Object3D()

// Unit trees are split into trunk and foliage. A standing dead tree or a
// stripped log keeps the same trunk and loses its leaf and branch batches.
function youngTree(species){
  const pine=species==='pine',willow=species==='willow'
  const wood=new Batch(),leaves=new Batch(),r=pine?.016:.021
  const bark=color(pine?0xdbcab7:0xd9ddd3)
  wood.wood(V(0,-.045,0),V(0,1,0),r,.003,bark,9,true)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,outer=radial(a,.04+.01*Math.sin(i),-.008)
    wood.wood(V(0,.026,0),outer,r*.65,r*.27,bark,5)
    wood.wood(outer,radial(a+.25,.075,-.035),r*.3,.002,bark,4,true)
  }
  for(let i=0;i<20;i++){
    const f=i/20,a=i*2.4+.12*Math.sin(6*i)
    const p=V(0,.24+.7*f,0),w=(pine?.17:.21)*(1-.73*f)*(.95+.1*Math.cos(i))
    const q=p.clone().add(radial(a,w,pine?-.025:.05+.06*f))
    wood.wood(p,q,.0055-.003*f,.001,bark,5)
    for(let k=0;k<4;k++){
      const b=a+(k-1.5)*.84,span=(pine?.118:.135)*(1-.45*f)
      const base=q.clone().lerp(p,k*.19)
      const tint=color(pine?0xc0e2d5:willow?0xb2d399:0xe1edb2,.76+f*.42+.11*Math.sin(k*14+i))
      const rise=pine?-.7:willow&&k<3?-1.35:1.04
      leaves.card((pine?0:2)+k%2,base,radial(b+1.57,span*.76,0),
        radial(b,span*.81,span*rise),radial(b,.7,.74),tint,willow?.026:.016)
    }
  }
  return {wood:wood.build(),leaves:leaves.build()}
}

// Low, uneven moss cushions, shelf fungi and a twig cup with a spring clutch.
function detail(kind){
  const b=new Batch()
  function dome(p,r,h,hex){
    for(let j=0;j<=4;j++){
      const a=j*Math.PI/8
      let last
      for(let i=0;i<=10;i++){
        const d=radial(i*Math.PI/5,Math.cos(a),Math.sin(a))
        const k=b.vertex(p.clone().add(V(d.x*r,d.y*h,d.z*r)),d,color(hex,.76+.24*d.y),14,.5,.5)
        if(i&&j)b.quad(last-11,last,k,k-11)
        last=k
      }
    }
  }
  if(kind==='moss')for(let j=0;j<12;j++){
    dome(radial(j*2.4,.15+.027*j,-.025),.13+.055*Math.sin(j),.073,j%2?0x739c48:0x60843c)
  }
  if(kind==='fungi')for(let j=0;j<7;j++){
    const p=radial(2.4*j,.035+.013*j,.03*Math.sin(j))
    dome(p,.047+.012*Math.sin(j),.023,0xffe6be)
    dome(p.add(V(0,.01,0)),.043+.012*Math.sin(j),.021,j%2?0xe09849:0xc0743f)
  }
  if(kind==='nest'){
    for(let i=0;i<47;i++){
      const a=i*2.4,r=.135+.035*Math.sin(i),y=.052*Math.sin(3*i)
      b.wood(radial(a,r,y),radial(a+.98,r+.023,y+.036),.012,.009,color(0xe4c798),5)
    }
    for(let j=0;j<3;j++)dome(radial(2.1*j,.045,0),.035,.051,0xc0dfdd)
  }
  return b.build()
}

export function makeGrove(scene,h,timber,forest){
  const w=h.woodland,clock={value:0},mat=foliageMaterial(clock,forest.wildlifeDepth,h.climate,null,forest.light)
  const batches=[]
  function batch(name,geometry,capacity=128){
    const m=new T.InstancedMesh(geometry,mat,capacity)
    m.name=name;m.count=0;m.frustumCulled=false
    m.receiveShadow=true;m.castShadow=name!=='Moss'
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(m);batches.push(m)
    return m
  }
  const stands={}
  for(const name of ['alder','willow','pine']){
    const {wood,leaves}=youngTree(name)
    stands[name]={stem:batch(name+' stems',wood),crown:batch(name+' foliage',leaves)}
    forest.light?.vegetation?.bind(stands[name].crown)
  }
  const moss=batch('Moss',detail('moss')),fungi=batch('Shelf fungi',detail('fungi')),nest=batch('Nests',detail('nest'))
  function place(mesh,x,y,z,width,height=width){
    if(mesh.count===mesh.instanceMatrix.count){
      const a=new Float32Array(mesh.count*32)
      a.set(mesh.instanceMatrix.array)
      mesh.instanceMatrix=new T.InstancedBufferAttribute(a,16).setUsage(T.DynamicDrawUsage)
    }
    pose.position.set(x,y,z);pose.scale.set(width,height,width);pose.updateMatrix()
    mesh.setMatrixAt(mesh.count++,pose.matrix)
  }
  return time=>{
    clock.value=time
    for(const mesh of batches)mesh.count=0
    for(const s of w.sites){
      const t=timber.byId.get(s.id)
      const {stem,crown}=stands[s.species]
      pose.quaternion.setFromAxisAngle(up,s.turn)
      if(!t){
        const y=h.ground(s.x,s.z)
        if(h.depth(s.x,s.z)>.001)continue
        place(moss,s.x,y,s.z,Math.min(1.45,.19+3.1*s.growth))
        if(s.growth<.15)continue
        const height=s.height*.125*(s.growth-.15)/.57,widen=1+.8*(1-s.growth/.72)
        place(stem,s.x,y,s.z,height*widen,height)
        place(crown,s.x,y,s.z,height*widen,height)
        continue
      }
      const {x,y,z}=t.a
      pose.quaternion.premultiply(turn.setFromUnitVectors(up,axis.subVectors(t.b,t.a).normalize()))
      place(stem,x,y,z,t.length*(t.woodScale||1),t.length)
      if(!t.snag&&t.harvest<1)place(crown,x,y,z,t.length*(1-.82*t.harvest)*(.6+.4*s.vigor),t.length)
    }
    pose.quaternion.identity()
    for(const [id,b] of w.traits){
      if(!b.fungi&&!b.nest)continue
      const t=timber.byId.get(id)
      if(b.fungi&&t.state==='loose'){
        const p=axis.lerpVectors(t.a,t.b,.5)
        place(fungi,p.x,p.y+t.radius*.95,p.z,1)
      }
      if(b.nest&&t.state==='rooted')place(nest,t.a.x+t.radius*.66,t.a.y+t.length*.72,t.a.z,1.3)
    }
    for(const mesh of batches)if(mesh.count)mesh.instanceMatrix.needsUpdate=true
  }
}
