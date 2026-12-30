import {N,S} from './hydro.js'

const half=(N-1)/2, area=S*S, size=N*N
const index=(x,z)=>Math.round(x/S)+half+(Math.round(z/S)+half)*N
const xy=i=>({x:(i%N-half)*S,z:(Math.floor(i/N)-half)*S})
const blank=()=>({inflow:0,outflow:0,seepage:0,evaporation:0,rain:0,springs:0})

// One gauge. A connected, nearly level surface is a useful approximation
// to a pond even when it is on a river. Freeze its perimeter between samples
// so each shared face is counted only once, with the solver's actual flux.
export function makePondMonitor(h,register=true){
  const mask=new Uint8Array(size), cells=[], faces=[]
  const surface=i=>h.bed[i]+h.water[i]
  let data=null,revision=0
  function map(){
    mask.fill(0);cells.length=faces.length=0
    const a=data.anchor,y=surface(a)
    if(h.water[a]>.003){
      cells.push(a);mask[a]=1
      for(let k=0;k<cells.length;k++){
        const i=cells[k]
        for(const j of [i-1,i+1,i-N,i+N]){
          if(j<0||j>=size||mask[j]||h.water[j]<=.003||Math.abs(i%N-j%N)>1)continue
          if(Math.abs(surface(j)-y)>.065||Math.abs(surface(j)-surface(i))>.035)continue
          cells.push(j);mask[j]=1
        }
      }
    }
    data.volume=cells.reduce((v,i)=>v+h.water[i]*area,0)
    data.area=cells.length*area
    data.level=cells.length?y:null
    perimeter()
  }
  function perimeter(){
    faces.length=0
    for(const i of cells){
      for(const dir of [-1,1,-N,N]){
        const j=i+dir
        const wall=(dir===-1&&i%N===0)||(dir===1&&i%N===N-1)
        if(wall||!mask[j])faces.push({i,dir,wall})
      }
    }
    revision++
  }
  function select(x,z){
    if(!Number.isFinite(x+z)||Math.max(Math.abs(x),Math.abs(z))>half*S)return false
    const a=index(x,z)
    if(h.water[a]<=.003)return false
    if(mask[a])return true
    data={anchor:a,elapsed:0,age:0,history:[],sum:blank(),rates:null}
    map()
    // Pin to the deepest part so a receding shoreline doesn't end the record.
    data.anchor=cells.reduce((b,i)=>h.water[i]>h.water[b]?i:b,a)
    map()
    data.history.push([0,data.level,data.volume])
    if(register)h.pond=api
    return true
  }
  function flux(dt){
    const sum=data.sum
    for(const {i,dir,wall} of faces){
      if(wall)continue
      const f=Math.abs(dir)===N?h.flowZ:h.flowX
      const q=i+dir<0?-h.inlet[i]*h.inflow*S:dir>0?f[i]*S:-f[i+dir]*S
      if(q>0)sum.outflow+=q*dt
      else sum.inflow-=q*dt
    }
    data.elapsed+=dt
  }
  function sample(){
    if(data.elapsed<12-1e-8)return
    const dt=data.elapsed,prior=data.volume
    data.age+=dt
    map()
    data.history.push([data.age,data.level,data.volume])
    if(data.history.length>401)data.history.shift()
    data.rates={change:(data.volume-prior)/dt}
    for(const [key,value] of Object.entries(data.sum))data.rates[key]=value/dt
    data.sum=blank();data.elapsed=0
  }
  function source(i,key,depth){
    if(mask[i])data.sum[key]+=depth*area
  }
  // Keep the sampled perimeter with the partial budget. Recomputing a
  // shoreline mid-interval would lose changes between the sample and save.
  function state(){
    return data&&{...structuredClone(data),footprint:cells.slice()}
  }
  function restore(saved){
    if(!saved||!Number.isInteger(saved.anchor)||saved.anchor<0||saved.anchor>=size)return
    const {footprint,...reading}=saved
    data=structuredClone(reading)
    if(Array.isArray(footprint)&&footprint.length<=size&&
       footprint.every(i=>Number.isInteger(i)&&i>=0&&i<size)){
      mask.fill(0);cells.length=0
      for(const i of footprint){mask[i]=1;cells.push(i)}
      perimeter()
    }else map()
    if(register)h.pond=api
  }
  const api={select,remap:map,flux,sample,source,mask,faces,state,restore,
    get reading(){return data},get revision(){return revision},get location(){return data&&xy(data.anchor)}}
  return api
}
