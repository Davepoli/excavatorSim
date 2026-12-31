import {east,south} from './foodWeb.js'
import {sampleCreek} from './creekAudio.js'
import {$} from './hud.js'

const {min,max,sqrt,hypot,sin,random}=Math
const clips=['creek','woods','diesel','pump','tracks','clack','dig','dump','split','crash','gnaw','splash','duck','wings']
const clamp=x=>max(0,min(1,x))
const variation=(n=.1)=>1+n*(random()*2-1)

// A pair of throaty, unevenly pulsed calls. Spatialise at an active
// frog pool with the same attenuation and cab filter as the other wildlife.
function frogCall(ac){
  const b=ac.createBuffer(1,Math.floor(ac.sampleRate*1.28),ac.sampleRate),data=b.getChannelData(0)
  let phase=0
  for(let i=0;i<data.length;i++){
    const t=i/ac.sampleRate,p=t<.63?t:t-.63,f=clamp(p/.45)
    const pulse=.23+.77*(.5+.5*sin(p*131+sin(p*30)))**2
    phase+=2*Math.PI*(t<.63?201:184)*(1-.19*f+.034*sin(38*t))/ac.sampleRate
    data[i]=sin(Math.PI*f)*pulse*(.32*sin(phase)+.28*sin(phase*2)+.18*sin(phase*4)+.065*(2*random()-1))
  }
  return b
}

// Short, irregular impacts on leaves and puddles. Bake the decays into a
// seamless stereo loop once, without an always-on noise source or a new
// audio node for every drop.
function makeShower(ac){
  const rate=24000,n=rate*13,buffer=ac.createBuffer(2,n,rate)
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
  for(let i=0;i<1900;i++){
    const at=Math.floor(random()*n),pan=.1+.8*random()
    const mass=random()**3,amp=.085+.33*mass
    const frequency=(1500+random()*2600)*(1-.55*mass)
    const life=rate*(.0011+.0025*mass)
    for(let j=1;j<life*7;j++){
      const age=j/life,phase=6.283185*frequency*j/rate
      const tone=sin(phase*(1+.055*age))+.41*sin(1.71*phase)+.23*sin(2.13*phase)
      const tap=amp*tone*(1-Math.exp(-7*age))*Math.exp(-age)
      left[(at+j)%n]+=tap*sqrt(1-pan)
      right[(at+j)%n]+=tap*sqrt(pan)
    }
  }
  return buffer
}

// A short distant crack followed by several low, scattered reflections.
function thunderRoll(ac){
  const rate=24000,n=6*rate,buf=ac.createBuffer(2,n,rate)
  for(let side=0;side<2;side++){
    const channel=buf.getChannelData(side)
    let low=0,deep=0
    for(let i=0;i<n;i++){
      const t=i/rate,x=random()*2-1
      low+=.052*(x-low)
      deep+=.025*(low-deep)
      const roll=Math.exp(-.78*t)*(1+.22*sin(t*8.4)+.17*sin(t*13.9))+.36*Math.exp(-3*(t-1.6)**2)
      const air=.56*Math.exp(-7*Math.abs(t-.22))
      channel[i]=(2.4*deep*roll+low*air)*Math.min(1,28*t,6-t)
    }
  }
  return buf
}

// Keep only the sustained part of a mono soil or water recording. Blend
// the tail into the head so a long push has no repeated impact or click.
function bladeLoop(ac,clip,start,end){
  const rate=clip.sampleRate,fade=Math.round(rate*.12)
  const a=Math.round(start*rate),length=Math.round(end*rate)-a-fade
  const source=clip.getChannelData(0),loop=ac.createBuffer(1,length,rate)
  const out=loop.getChannelData(0)
  out.set(source.subarray(a,a+length))
  for(let i=0;i<fade;i++){
    const f=i/(fade-1)
    out[i]=sqrt(f)*out[i]+sqrt(1-f)*source[a+length+i]
  }
  return loop
}

// Short brittle impacts followed by the lower bending sound of a sheet.
// Pressure events use the existing spatial mixer and its overlap limit.
function iceSnap(ac){
  const rate=24000,out=ac.createBuffer(1,rate,rate),wave=out.getChannelData(0)
  for(const [delay,gain,pitch] of [[.009,1,1],[.044,.54,1.3],[.112,.38,.77],[.23,.18,1.2]]){
    let low=0
    for(let i=0;i<rate*.68;i++){
      const t=i/rate,x=random()*2-1
      low+=.35*(x-low)
      const snap=(.69*x+.34*low)*Math.exp(-t*84)
      const bend=sin(pitch*(558*t+37*(1-Math.exp(-65*t))))*.33*Math.exp(-14*t)
      const tail=sin(pitch*(4800*t-920*t*t))*.085*Math.exp(-8*t)
      wave[i+Math.round(rate*delay)]+=gain*(snap+bend+tail)*Math.min(1,t*2800)
    }
  }
  return out
}
function winterWind(ac){
  const rate=24000,n=rate*10,out=ac.createBuffer(2,n,rate)
  for(let side=0;side<2;side++){
    const wave=out.getChannelData(side)
    let low=0,slow=0
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n
      const gust=.66+.16*sin(a*3+side*.4)+.14*sin(a*5)+.07*sin(11*a)
      low+=(random()*2-1-low)*.12*gust
      slow+=(low-slow)*.022
      wave[i]=(low+.95*slow)*gust*Math.min(1,i/320,(n-i)/320)
    }
  }
  return out
}

export function makeSound(sim,op){
  let ac,master,gate,enabled=false,ready=false,paused=false
  const samples={},layers={},last={}
  const ear={x:0,z:0,rx:1,rz:0,cab:false,high:0}
  let heard=0,due=Infinity,rumble=null
  let prev={},nextWater=0,nextCall=0,nextCroak=0,flow={stream:0,rapids:0,pan:0}
  function smooth(param,value,tc){
    param.setTargetAtTime(value,ac.currentTime,tc)
  }
  function volume(){if(master)smooth(master.gain,enabled&&ready&&!paused?.86:0,.055)}
  function pause(value){paused=value;volume()}
  function voice(name,loop){
    const src=ac.createBufferSource(),gain=ac.createGain(),pan=ac.createStereoPanner()
    src.buffer=samples[name];src.loop=loop
    gain.gain.value=0
    src.connect(gain);gain.connect(pan);pan.connect(gate)
    return {src,gain:gain.gain,pan:pan.pan}
  }
  function layer(id,name=id){
    const v=voice(name,true)
    layers[id]=v
    v.src.start(0,random()*v.src.buffer.duration)
  }
  function mix(id,level,rate,pan=0,response=.095){
    const v=layers[id]
    smooth(v.gain,level,response)
    smooth(v.src.playbackRate,rate,response)
    smooth(v.pan,pan,.13)
  }
  async function init(){
    ac=new AudioContext()
    const limiter=ac.createDynamicsCompressor()
    limiter.threshold.value=-12;limiter.knee.value=9;limiter.ratio.value=7
    limiter.attack.value=.003;limiter.release.value=.19
    master=ac.createGain();master.gain.value=0
    gate=ac.createBiquadFilter();gate.type='lowpass';gate.Q.value=-.8;gate.frequency.value=14700
    gate.connect(limiter);limiter.connect(master);master.connect(ac.destination)
    await Promise.all(clips.map(async name=>{
      const path='assets/audio/'+name+'.wav'
      const response=await fetch(window.embedded?.[path]||path)
      samples[name]=await ac.decodeAudioData(await response.arrayBuffer())
    }))
    for(const id of ['diesel','tracks','pump','creek','woods','gnaw'])layer(id)
    layer('rapids','creek');layer('load','diesel');layer('swing','pump')
    if(sim.climate&&ac.createBuffer){
      samples.frog=frogCall(ac)
      samples.shower=makeShower(ac)
      layer('shower')
      samples.thunder=thunderRoll(ac)
      samples.fracture=iceSnap(ac)
      samples.drift=winterWind(ac)
      layer('drift')
      heard=sim.climate.thunder
    }
    ready=true;volume()
  }
  function toggle(){
    if(!ac)init().catch(()=>{enabled=false;button();$('toast').textContent='Audio failed to load'})
    if(!ac)return
    ac.resume();enabled=!enabled;button();volume()
  }
  function button(){
    $('sound').querySelector('use').setAttribute('href',enabled?'#audio':'#muted')
    $('sound').setAttribute('aria-pressed',String(enabled))
  }
  function spatial(p,reach=10){
    const dx=p.x-ear.x,dz=p.z-ear.z,r=hypot(dx,dz,ear.high)
    return {pan:.81*(dx*ear.rx+dz*ear.rz)/max(1,r),gain:1/(1+(r/reach)**2)}
  }
  // An individual transient is heard once per event, independent of render
  // rate. Limit overlapping hits from clustered trees during fast forward.
  function play(key,name,p,level,rate,interval=.28,offset=0){
    if(!enabled||paused||!ready)return
    const t=ac.currentTime
    if(t-(last[key]??-10)<interval)return
    const spot=spatial(p,name==='duck'?14:11)
    if(spot.gain<.045)return
    last[key]=t
    const v=voice(name,false)
    v.src.playbackRate.value=rate*variation(.075)
    v.gain.setTargetAtTime(level*spot.gain*(ear.cab?.74:1),t,.007)
    v.pan.value=spot.pan;v.src.start(0,offset)
  }
  function wildlife(duck,eagle,beavers){
    const t=ac.currentTime,sky=sim.climate?.solar
    const peak=sky?sky.dawn+sky.dusk:0
    if(t>nextCroak&&sim.foodWeb){
      const sites=sim.foodWeb.callers()
      const range=a=>hypot(east(a.i)-ear.x,south(a.i)-ear.z)
      const site=sites.sort((a,b)=>range(a)-range(b))[0]
      if(site)play('frog','frog',{x:east(site.i),z:south(site.i)},.17,.92+random()*.23,2)
      nextCroak=t+(3+random()*7)*(1-.32*(sky?.dusk??0))
    }
    let chewing=0,pan=0
    for(const b of beavers){
      const spot=spatial(b,5)
      if(!b.alarm&&(b.phase==='gnaw'||b.phase==='trim')&&spot.gain>chewing){chewing=spot.gain;pan=spot.pan}
    }
    mix('gnaw',chewing*.4,1+.06*sin(t*4.3),pan)
    if(duck){
      if(duck.airborne&&!prev.flight){
        play('duckWings','wings',duck,.2,1.35,2)
        if(duck.alarm)play('duck','duck',duck,.18,1.04,6,.05)
      }
      if(!duck.airborne&&prev.flight)play('landing','splash',duck,.16,1.3,1,.29)
      if(!duck.airborne&&t>nextCall&&(!sky||sky.day>.1||peak>.25)){
        play('duck','duck',duck,.112,.99,7)
        nextCall=t+(12+random()*19)*(1-.42*peak)
      }
    }
    if(eagle && prev.perch&&!eagle.perched)play('takeoff','wings',eagle,.33,.79,2)
    if(eagle?.caught&&!prev.fish)play('catch','splash',eagle,.24,1.3,2)
  }
  function update(camera,mode,watch,duck,eagle,beavers){
    if(!enabled||!ready||paused)return
    const t=ac.currentTime
    if(prev.t!==undefined&&t-prev.t<.026)return
    const base=op.root.position,m=op.motion,cab=mode===1&&!watch
    const right=camera.matrixWorld.elements
    ear.rx=right[0];ear.rz=right[2];ear.cab=cab
    ear.x=watch?watch.x:cab?camera.position.x:base.x+2.4*right[2]
    ear.z=watch?watch.z:cab?camera.position.z:base.z-2.4*right[0]
    ear.high=watch?max(0,watch.y-sim.ground(ear.x,ear.z)-1):0
    smooth(gate.frequency,cab?1850:14100,.18)
    if(t>=nextWater){
      flow=sampleCreek(sim,ear.x,ear.z,ear.rx,ear.rz)
      nextWater=t+.125
    }
    const outside=(cab?.46:1)/(1+ear.high*.095)
    if(layers.shower){
      const rain=sim.rain||0
      const sky=sim.climate
      // Only a distant roll for the approaching front. Lightning retains
      // its own distance delay and does not replay on save/load.
      const lead=sky.front.start-sky.time
      if(sky.approach>0&&lead<=24&&lead>20&&rumble!==sky.front.start){
        rumble=sky.front.start
        play('distant','thunder',ear,.14,.67,8)
      }
      if(sky.thunder!==heard){
        heard=sky.thunder
        due=t+.8+random()*1.9
      }
      if(t>=due){
        play('weather','thunder',ear,.53,.9,2)
        due=Infinity
      }
      const gust=sky.blizzard||0
      mix('drift',outside*(.06*(sky.snow||0)+.52*gust+.095*sky.approach),.73+.43*gust+.04*sin(.95*t),.16*sin(.7*t),.28)
      mix('shower',rain*(.74+.84*sky.storm)*(cab?.125:.16),.84+.16*rain+.027*sin(t*.71),0,.22)
    }
    // Keep distant woodland calls out of the barren starting valley. The
    // stream, individual animals and machine keep their own sound sources.
    const woodland=sim.logged?clamp(((sim.habitatRecovery??0)-.12)/.73):1
    const sun=sim.climate?.solar
    const chorus=sun ? .18+.82*sun.day+1.15*sun.dawn+.62*sun.dusk : 1
    mix('woods',outside*(watch?.063:.043)*woodland*chorus,.93+.025*sin(t*.17),0,.38)
    mix('creek',outside*.226*sqrt(flow.stream),.76+.15*flow.stream+.024*sin(t*.78),flow.pan*.73,.34)
    mix('rapids',outside*.14*flow.rapids,.56+.093*flow.rapids,flow.pan*.91,.42)
    const source=spatial(base,7),engine=(watch?source.gain*.57:cab?.93:1)*(op.compact?.75:1)
    const pan=watch?source.pan:cab?-.11:source.pan*.5
    const blade=op.compact?clamp(m.blade||0):0
    const demand=clamp(.8*m.drive+.18*m.turn+.52*m.swing+.47*m.hydraulic+.34*m.dig+.13*m.dump+op.load*.084*m.hydraulic+.34*blade+.38*(m.woodLoad||0))
    const rpm=(op.compact?1.12:.88)+.48*demand+.011*sin(2.46*t)+.006*sin(6.15*t)
    mix('diesel',engine*(.29+.12*demand),rpm,pan,.24)
    mix('load',engine*(.19*demand+.04*blade),rpm*.727,pan,.165)
    mix('tracks',engine*(.235*m.drive+.052*m.turn),.61+.56*m.drive,pan)
    mix('pump',engine*(.137*m.hydraulic+.045*m.dig),.84+.33*m.hydraulic+.09*m.dig,pan*.48)
    mix('swing',engine*.105*m.swing,.62+.24*m.swing,pan)
    if(blade&&!layers.scrape){
      samples.scrape=bladeLoop(ac,samples.dig,.32,1.39)
      samples.muck=bladeLoop(ac,samples.splash,.21,.89)
      layer('scrape');layer('muck')
    }
    if(layers.scrape){
      const spot=spatial({x:m.bladeX??base.x,z:m.bladeZ??base.z},8)
      const wet=clamp(m.bladeWet||0),level=sqrt(blade)*spot.gain*(cab?.65:1)
      mix('scrape',level*(.118-.066*wet),.68+.21*m.drive+.04*sin(t*3.1),spot.pan,.11)
      mix('muck',level*.084*wet,.55+.14*m.drive+.035*sin(t*2.7),spot.pan,.14)
    }
    if(prev.drive>.1&&m.drive<=.1)play('brake','clack',base,.158,.76)
    if(prev.swing>.12&&m.swing<=.12)play('brake','clack',base,.09,.96)
    if(m.dig||m.dump){
      const digging=m.dig>0,k=digging?'dig':'dump'
      if(!prev[k]||t-last[k]>1.45){
        if(!m.water)play(k,k,m,.52-.17*m.wet,.96-.18*m.wet,.53,digging?.085:0)
        if(m.wet>.18)play(m.water?k:'mud','splash',m,(m.water?.46:.31)*m.wet,digging?.79:1.04,1.1,digging?.2:0)
      }
    }else if(m.wet>.72&&prev.wet<.5&&m.hydraulic>.11){
      play('dip','splash',m,.19,1.14,1.55)
    }
    wildlife(duck,eagle,beavers)
    prev={t,drive:m.drive,swing:m.swing,dig:m.dig,dump:m.dump,wet:m.wet,
      perch:eagle?.perched,fish:eagle?.caught,flight:duck?.airborne}
  }
  return {toggle,update,pause,play,get active(){return enabled&&ready&&!paused}}
}
