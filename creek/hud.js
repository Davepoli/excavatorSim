import {N,S} from './hydro.js'

export const $=id=>document.getElementById(id)
export function makeRadar(sim,op){
  const c=$('radar').getContext('2d')
  const base=document.createElement('canvas');base.width=base.height=720
  const b=base.getContext('2d'),U=8
  function land(){
    const a=sim.bed
    b.fillStyle='#414c39';b.fillRect(0,0,720,720)
    for(let i=0;i<a.length;i++){
      const x=i%N,z=(i/N)|0,d=sim.water[i],h=a[i]
      const hash=()=>{let f=Math.sin(47.33*i+Math.PI)*4578.113;return f-Math.floor(f)}
      const t=hash(),steep=Math.min(1,(a[i+N+1]-a[i-1]||0))
      if(d>.018)b.fillStyle=d>.21?'#528e98':'#639e9d'
      else if(sim.wet[i]>.68)b.fillStyle='#9a9670'
      else{
        const v=Math.round(45+20*t+15*steep+Math.max(0,1.8-h)*11)
        b.fillStyle='rgb('+v+','+(v+14)+','+(v-7)+')'
      }
      b.fillRect(x*4-2,z*4-2,4,4)
      if(h>0&&Math.floor(h/.46)!==Math.floor((a[i-1]||0)/.46)){
        b.fillStyle='#f6e8aa45';b.fillRect(x*4-2,z*4-2,1.5,4)
      }
    }
    for(let i=0;i<a.length;i++){
      const x=i%N,z=(i/N)|0,t=Math.sin(i*37.261)
      if((x<50||x>114||z<58||z>129)&&t>.83&&sim.water[i]<.01){
        b.fillStyle=t>.91?'#192e237d':'#36432aaf';b.beginPath();b.arc(x*4,z*4,2+t*4,0,2*Math.PI);b.fill()
      }
    }
  }
  land()
  const mask=document.createElement('canvas')
  mask.width=mask.height=N
  const map=mask.getContext('2d')
  const im=map.createImageData(N,N)
  function water(){
    const a=im.data
    for(let i=0;i<sim.water.length;i++){
      const d=sim.water[i],j=i*4
      if(d>.018){a[j]=d>.21?82:99;a[j+1]=d>.21?142:158;a[j+2]=d>.21?152:157;a[j+3]=255}
      else if(Math.abs(sim.original[i]-sim.bed[i])>.08||sim.wet[i]>.7||sim.initialWater[i]>.018){
        a[j]=145;a[j+1]=126;a[j+2]=83;a[j+3]=255
      }else a[j+3]=0
    }
    map.putImageData(im,0,0)
  }
  return function radar(angle,dirty){
    if(dirty)water()
    const {x,z}=op.root.position
    c.clearRect(0,0,410,410);c.save();c.translate(205,205)
    function circle(r,color,l=0){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fillStyle=c.strokeStyle=color
      if(l){c.lineWidth=l;c.stroke()}else c.fill()
    }
    circle(202,'#101919df');circle(200,'#fff6',1.8)
    c.save();circle(173,'#263221');c.clip();c.rotate(angle)
    c.drawImage(base,-360-x*U,-360-z*U);c.drawImage(mask,-362-x*U,-362-z*U,724,724)
    const shade=c.createRadialGradient(0,0,45,0,0,174)
    shade.addColorStop(0,'#0000');shade.addColorStop(1,'#0e201d87');circle(174,shade)
    c.setLineDash([6,7]);circle(80,'#fdfde986',2);c.setLineDash([])
    c.rotate(-angle)
    c.fillStyle='#fff3';c.beginPath();c.moveTo(0,0);c.lineTo(-45,-94);c.lineTo(45,-94);c.fill()
    c.rotate(Math.PI/2+angle-op.yaw)
    c.fillStyle='#ffc244';c.strokeStyle='#191f18';c.lineWidth=4;c.beginPath();c.moveTo(0,-29);c.lineTo(21,19);c.lineTo(0,10);c.lineTo(-21,19);c.closePath();c.fill();c.stroke();c.restore()
    c.rotate(angle)
    for(let j=0;j<60;j++){
      c.rotate(Math.PI/30)
      if(j%15===14)continue
      c.fillStyle=j%5===4?'#ffffffba':'#ffffff65';c.fillRect(-1,-194,2,j%5===4?12:6)
    }
    c.font='bold 20px Inter, sans-serif';c.textAlign='center';c.textBaseline='middle'
    for(const dir of 'NESW'){
      c.save();c.translate(0,-185);c.rotate(-angle);c.fillStyle=dir==='N'?'#ffc448':'#fff';c.fillText(dir,0,0);c.restore();c.rotate(Math.PI/2);angle+=Math.PI/2
    }
    c.restore()
  }
}

export function makeSound(){
  let ac,master,filter,rumble,hiss,motor,enabled=false
  function init(){
    ac=new AudioContext()
    master=ac.createGain();master.gain.value=0;master.connect(ac.destination)
    const buffer=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate)
    const noise=buffer.getChannelData(0)
    for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1
    const src=ac.createBufferSource();src.buffer=buffer;src.loop=true
    const band=(hz,gain,q)=>{
      const f=ac.createBiquadFilter();f.type='bandpass';f.frequency.value=hz;f.Q.value=q
      const g=ac.createGain();g.gain.value=gain;src.connect(f);f.connect(g);g.connect(master);return [f,g]
    }
    ;[filter,rumble]=band(97,.6,.87)
    ;[,hiss]=band(970,.03,1.1);band(3100,.032,.62);src.start()
    motor=ac.createOscillator();motor.type='triangle';motor.frequency.value=36
    const level=ac.createGain();level.gain.value=.068;motor.connect(level);level.connect(master);motor.start()
  }
  function toggle(){
    if(!ac)init()
    ac.resume();enabled=!enabled
    $('sound').querySelector('use').setAttribute('href',enabled?'#audio':'#muted')
    if(!enabled)master.gain.setTargetAtTime(0,ac.currentTime,.07)
  }
  function update(active,pause=false){
    if(!enabled)return
    const t=ac.currentTime
    master.gain.setTargetAtTime(pause?0:.72,t,.1)
    filter.frequency.setTargetAtTime(active?148:76,t,.28)
    rumble.gain.setTargetAtTime(active?.88:.51,t,.25)
    hiss.gain.setTargetAtTime(active?.11:.043,t,.11)
    motor.frequency.setTargetAtTime((active?58:32)+Math.sin(7*t)*.72,t,.17)
  }
  return {update,toggle}
}
