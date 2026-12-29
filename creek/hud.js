import {N,S} from './hydro.js'
import {forestCover} from './forest.js'

export const $=id=>document.getElementById(id)
export function makeRadar(sim,op){
  const c=$('radar').getContext('2d')
  const extent=(N-1)*4
  const base=document.createElement('canvas');base.width=base.height=extent
  const b=base.getContext('2d'),U=8
  const cover=sim.logged?sim.bed.map((_,i)=>forestCover((i%N-(N-1)/2)*S,((i/N|0)-(N-1)/2)*S,sim)):null
  function land(){
    const a=sim.bed
    b.fillStyle='#414c39';b.fillRect(0,0,extent,extent)
    for(let i=0;i<a.length;i++){
      const x=i%N,z=(i/N)|0,d=sim.water[i],h=a[i]
      const hash=()=>{let f=Math.sin(47.33*i+Math.PI)*4578.113;return f-Math.floor(f)}
      const t=hash(),steep=Math.min(1,(a[i+N+1]-a[i-1]||0))
      if(d>.018)b.fillStyle=d>.21?'#528e98':'#639e9d'
      else if(sim.wet[i]>.68)b.fillStyle='#9a9670'
      else{
        const v=Math.round(45+20*t+15*steep+Math.max(0,1.8-h)*11)
        const dry=cover?Math.round(54*(1-cover[i])):0
        b.fillStyle='rgb('+(v+dry)+','+(v+14+dry*.43)+','+(v-7+dry*.28)+')'
      }
      b.fillRect(x*4-2,z*4-2,4,4)
      if(h>0&&Math.floor(h/.46)!==Math.floor((a[i-1]||0)/.46)){
        b.fillStyle='#f6e8aa45';b.fillRect(x*4-2,z*4-2,1.5,4)
      }
    }
    for(let i=0;i<a.length;i++){
      const x=i%N,z=(i/N)|0,t=Math.sin(i*37.261)
      if((cover?cover[i]>.4:((x-(N-1)/2)*S< -20||(x-(N-1)/2)*S>12||(z-(N-1)/2)*S< -16||(z-(N-1)/2)*S>19))&&t>.83&&sim.water[i]<.01){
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
      else if(sim.logged&&sim.recovery[i]>.04){
        a[j]=68;a[j+1]=119;a[j+2]=58;a[j+3]=Math.min(255,sim.recovery[i]*310)
      }else if(Math.abs(sim.original[i]-sim.bed[i])>.08||sim.wet[i]>.7||sim.initialWater[i]>.018){
        a[j]=145;a[j+1]=126;a[j+2]=83;a[j+3]=255
      }else a[j+3]=0
    }
    map.putImageData(im,0,0)
  }
  return function radar(angle,dirty,source){
    if(dirty)water()
    const {x,z}=op.root.position
    c.clearRect(0,0,410,410);c.save();c.translate(205,205)
    function circle(r,color,l=0){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fillStyle=c.strokeStyle=color
      if(l){c.lineWidth=l;c.stroke()}else c.fill()
    }
    circle(202,'#101919df');circle(200,'#fff6',1.8)
    c.save();circle(173,'#263221');c.clip();c.rotate(angle)
    const l=-extent/2-x*U,t=-extent/2-z*U
    c.drawImage(base,l,t);c.drawImage(mask,l-2,t-2,extent+4,extent+4)
    const shade=c.createRadialGradient(0,0,45,0,0,174)
    shade.addColorStop(0,'#0000');shade.addColorStop(1,'#0e201d87');circle(174,shade)
    c.setLineDash([6,7]);circle(80,'#fdfde986',2);c.setLineDash([])
    if(source){
      const dx=source.x-x,dz=source.z-z,scale=Math.min(U,158/Math.hypot(dx,dz))
      c.save();c.translate(dx*scale,dz*scale)
      circle(14,'#0c202a');circle(11,'#8becfd',4);circle(4,'#8becfd')
      c.restore()
    }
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
