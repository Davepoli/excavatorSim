import {shadeClouds} from './valleyLight.js'
import * as THREE from 'three';
import { channel, N, S } from './hydro.js';
import { tributaryZ } from './tributaries.js';
import { makeTimberRenderer } from './timberRender.js';
import {distanceMaterial,sectionGravel,sectionTimber} from './forestVisibility.js'
import {makeBoulders,stoneTolerance} from './boulders.js'
import { makeBrush } from './brush.js';

const PI = Math.PI, TAU = PI*2;
const extent=(N-1)*S*.5;
const {sin, cos, abs, sqrt, max, min, hypot} = Math;
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const rad = (a, r=1, y=0) => V(cos(a)*r,y,sin(a)*r);
const col = (hex, light=1) => new THREE.Color(hex).multiplyScalar(light);
const rng = seed => (a=0,b=1) => {
  seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
  return a+(b-a)*seed/4294967296;
};

// Draw each species just once, including distant tree crowns assembled out of
// the very same boughs that make up the close trees.
let cachedAtlas;
export function foliageMap() {
  if (cachedAtlas) return cachedAtlas;
  const rand = rng(991), size=512;
  const atlas=document.createElement('canvas');
  atlas.width=atlas.height=size*4;
  const ctx=atlas.getContext('2d',{willReadFrequently:true});
  const pick = arr=>arr[Math.floor(rand(0,arr.length))];
  function tile(id,fn) {
    ctx.save(); ctx.translate((id%4)*size,(id>>2)*size);
    ctx.beginPath();ctx.rect(5,5,502,502);ctx.clip();
    fn(id);
    ctx.restore();
  }
  function line(x1,y1,x2,y2,width,color) {
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function ellipse(x,y,rx,ry,angle,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,TAU);ctx.fill();
  }
  function frond(x,y,dx,dy,w,bend,color){
    ctx.beginPath();ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+dx*.42+bend,y+dy*.57,x+dx,y+dy);
    ctx.quadraticCurveTo(x+dx*.38+bend-w,y+dy*.54,x-w*.45,y);
    ctx.fillStyle=color;ctx.fill();
  }
  const conifer=['#314530','#435538','#677342','#556839','#697a49','#859351','#435333','#475b3a'];
  function spray(x,y,a,l,s,bright) {
    const dx=l*cos(a),dy=l*sin(a);
    line(x,y,x+dx,y+dy,s*5,'#4e4b2d');
    for(let i=0;i<29;i++){
      const n=i/29, a2=a+(i%2?1:-1)*rand(.3,1.2);
      const nL=s*rand(12,28)*(1-.68*n);
      const px=x+n*dx,py=y+n*dy;
      line(px,py,px+nL*cos(a2),py+nL*sin(a2),rand(1.1,4.7)*s,
           conifer[Math.floor(rand(bright?2:0,bright?8:4))]);
    }
  }
  for(const id of [0,1]) tile(id,()=>{
    line(256,499,256,65,10,'#4f3c26');
    for(let i=0;i<23;i++){
      const sign=i%2?1:-1,t=i/23,y=485-t*383;
      const x=sign*(1-.65*t)*rand(121,222),up=rand(55,123);
      line(256,y,256+x,y-up,5,'#514327');
      for(let j=0;j<17;j++){
        const f=j/17;
        spray(256+x*f,y-up*f,-PI/2+sign*rand(-.25,1.1),rand(26,79)*(1-.4*t),.91,j>12 || i>17);
      }
    }
    for(let i=0;i<25;i++)spray(256,125,-PI/2+rand(-.75,.75),rand(65,107),.84,true);
  });
  const leaves=['#3d4d23','#455f28','#64722e','#637531','#7f903f','#8a9e3e','#99ac48','#b9be57'];
  function clump(cx,cy,r,shade) {
    for(let n=0;n<38;n++){
      const a=rand(0,TAU), rr=r*sqrt(rand()), lx=cos(a)*rr,ly=sin(a)*rr;
      const k=max(0,min(7,Math.floor(shade+rand(-2,2)-ly/r)));
      ellipse(cx+lx,cy+ly,rand(4,10),rand(2,7),rand(-1,1),leaves[k]);
    }
  }
  for(const id of [2,3,13])tile(id,()=>{
    for(let i=0;i<20;i++){
      const a=rand(0,TAU), r=sqrt(rand())*168;
      const x=256+cos(a)*r,y=241+sin(a)*r;
      line(256,476,x,y,rand(2,7),'#644c32');
    }
    for(let i=0;i<63;i++){
      const a=rand(0,TAU),r=sqrt(rand())*184;
      const x=256+cos(a)*r, y=239+sin(a)*r;
      clump(x,y,rand(32,58),rand(1,6)+1.5-y/140);
    }
    for(let i=0;i<10;i++)clump(rand(153,350),rand(89,300),rand(33,62),rand(4,6));
  });
  const source=document.createElement('canvas');
  source.width=2048;source.height=512;
  source.getContext('2d').drawImage(atlas,0,0);
  function stamp(id,x,y,w,h,ang){
    ctx.save();ctx.translate(x,y);ctx.rotate(ang);
    ctx.drawImage(source,(id%4)*512,(id>>2)*512,512,512,-w*.5,-h,w,h);ctx.restore();
  }
  for(const id of [4,5,6,7])tile(id,()=>{
    const pine=id<6;
    line(256,505,256,107,pine?10:14,'#5d503e');
    if(pine){
      const base=rand(320,408);
      for(let j=0;j<106;j++){
        const t=j/106, sign=j%2?1:-1;
        const L=(1-t*.85)*rand(135,221),y=base-t*(base-41);
        const a=sign*rand(1.25,2.1)-sign*t*.56;
        stamp(j%2,256,y,L*.52,L,a);
      }
      stamp(0,256,90,54,82,0);
    }else{
      for(let i=0;i<58;i++){
        const ang=rand(-1.3,1.3),dx=rand(-87,87), y=rand(180,317);
        line(256,413,256+dx,y,rand(2,7),'#4f4a38');
        const l=rand(106,201);
        stamp(2+i%2,256+dx,y,l*.9,l,ang);
      }
    }
  });
  for (const id of [8,9,10,11,12]) tile(id,()=>{
    const reed=id===11, fern=id===10, flower=id===12;
    const spread=id===8 || flower?174:67;
    const n=fern?14:reed?36:flower?43:104;
    for(let i=0;i<n;i++){
      const base=256+rand(-spread,spread);
      const x=rand(42,470),y=rand(40,317)+abs(x-256)*.36;
      const hue=rand(54,91),lum=rand(25,49);
      const color='hsl('+hue+',39%,'+lum+'%)';
      if(fern){
        const dx=x-base,dy=y-507;
        ctx.beginPath();ctx.moveTo(base,507);
        ctx.quadraticCurveTo(base+dx*.29,y-54,x,y);ctx.strokeStyle=color;ctx.lineWidth=4;ctx.stroke();
        for(let j=1;j<=23;j++){
          const t=j/24, it=1-t;
          const cx=base+dx*(.58*t*it+t*t),cy=y-dy*it*it-108*t*it;
          for(const d of [-1,1]){
            ellipse(cx+d*15*(1-t*t),cy-7,rand(13,30)*(1-t*.57),rand(3,8),-.54*d,color);
          }
        }
      } else {
        const g=ctx.createLinearGradient(base,505,x,y);
        g.addColorStop(0,'#383920');g.addColorStop(.7,color);
        g.addColorStop(1,'hsl('+hue+',42%,'+(lum+16)+'%)');
        frond(base,510,x-base,y-510,reed?18:rand(4,14),rand(-22,38),g);
      }
    }
    if(reed)for(let i=0;i<6;i++){
      const x=rand(129,392),y=rand(28,186),b=rand(206,306);
      line(b,510,x,y,5,'#92a04e');
      line(x+(b-x)*.04,y+18,x+(b-x)*.14,y+64,12,'#69411e');
    }
    if(flower)for(let i=0;i<13;i++){
      const x=rand(40,460),y=rand(40,337);
      line(256,500,x,y,4,'#74863a');
      const tint=pick(['#f8f6df','#ffe699','#f6e99c','#f3e7d8']);
      for(let i=0;i<6;i++)ellipse(x+cos(i)*9,y+sin(i)*10,10,5,i,tint);
      ellipse(x,y,6,6,0,'#f1bc2c');
    }
  });
  tile(14,()=>{
    ctx.fillStyle='#594635';ctx.fillRect(0,0,512,512);
    for(let r=237;r>2;r-=rand(4,10)){
      ellipse(256,259,r,r*rand(.96,1.04),0,'hsl(35,34%,'+rand(49,72)+'%)');
    }
    for(let i=0;i<9;i++){
      const a=rand(0,TAU),r=rand(50,224);
      line(256+236*cos(a),256+236*sin(a),256+r*cos(a),256+r*sin(a),rand(1,5),'#654d3c');
    }
  });
  tile(15,()=>{
    ctx.fillStyle='#645341';ctx.fillRect(0,0,512,512);
    for(let i=0;i<8100;i++){
      const x=rand(0,512),y=rand(-80,510);
      line(x,y,x+rand(-5,5),y+rand(1,82),rand(1,8),'hsl('+rand(21,40)+','+rand(8,33)+'%,'+rand(16,49)+'%)');
    }
  });
  // Keep the original atlas's seeded sequence for the bark, flowers and
  // side views. Reserve the third leaf variant for the tops of conifers.
  tile(13,()=>{
    ctx.clearRect(0,0,size,size);
    for(let i=0;i<64;i++){
      const length=(1-.76*i/64)*rand(183,257);
      stamp(i%2,256,256,length*rand(.55,.93),length,i*2.39996+rand(-.18,.18));
    }
  });
  const map=new THREE.CanvasTexture(atlas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=2;
  cachedAtlas=map; return map;
}

// One indexed geometry for each category. A branch carries an outward facing
// canopy normal, so its lit side doesn't change when viewed from behind.
export class Batch {
  constructor(detail=null){this.detail=detail}
  pos=[]; n=[]; colors=[]; tex=[]; indices=[]; wind=[];
  vertex(p,n,c,id,u,v,wind=0){
    this.pos.push(p.x,p.y,p.z);this.n.push(n.x,n.y,n.z);
    this.colors.push(c.r,c.g,c.b);
    this.tex.push(((id%4)+.012+.976*u)/4,1-((id>>2)+.988-.976*v)/4);
    this.wind.push(wind);
    return this.wind.length-1;
  }
  quad(a,b,c,d){this.indices.push(a,b,d,b,c,d);}
  card(id,center,side,rise,n,shade,wind) {
    const level=shade.clone().multiplyScalar(.48);
    const q=this.vertex(center.clone().sub(side),n,level,id,0,0,0);
    this.vertex(center.clone().add(side),n,level,id,1,0,0);
    this.vertex(center.clone().add(side).add(rise),n,shade,id,1,1,wind);
    this.vertex(center.clone().sub(side).add(rise),n,shade,id,0,1,wind);
    this.quad(q,q+1,q+2,q+3);
  }
  wood(p,q,ra,rb,tint,segments=7,cap=false) {
    const axis=q.clone().sub(p).normalize();
    const u=axis.clone().cross(abs(axis.y)>.9?V(0,0,1):V(0,1,0)).normalize();
    const v=axis.clone().cross(u);
    const shadow=tint.clone().multiplyScalar(.72);
    const center=cap?this.vertex(q,axis,col(0xffffff),14,.5,.5):null;
    this.detail?.push({first:this.wind.length,sides:segments,cap});
    let last,rim;
    for(let i=0;i<=segments;i++){
      const a=i/segments*TAU;
      const n=u.clone().multiplyScalar(cos(a)).addScaledVector(v,sin(a));
      const end=q.clone().addScaledVector(n,rb);
      const j=this.vertex(p.clone().addScaledVector(n,ra),n,shadow,15,i/segments,0);
      this.vertex(end,n,tint,15,i/segments,1);
      if (i)this.quad(last,j,j+1,last+1);
      last=j;
      if(cap){
        const next=this.vertex(end,axis,col(0xffffff),14,.5+.49*cos(a),.5+.49*sin(a));
        if(i)this.indices.push(center,rim,next);
        rim=next;
      }
    }
  }
  build(){
    const geo=new THREE.BufferGeometry();
    for(const [name,data,size] of [['position',this.pos,3],['normal',this.n,3],['uv',this.tex,2],['color',this.colors,3],['breeze',this.wind,1]]){
      geo.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
    }
    geo.setIndex(this.indices);
    return geo;
  }
}

// A broken disk of bank soil and tapering roots lies mostly below the
// original surface. Digging around the trunk or tipping it exposes both.
export function roots(batch,base,radius,random,stump=false) {
  const R=min(.89,.18+radius*2.35);
  const bark=col(0xdac0a0),earth=col(0x92623d),clay=col(0x684730);
  const center=batch.vertex(base.clone().add(V(0,-R*.77,0)),V(0,-1,0),clay,15,.5,.5);
  let first,previous;
  for(let i=0;i<=9;i++){
    const angle=i*TAU/9;
    let rim=first;
    if(i<9){
      const direction=rad(angle,1,-.38).normalize();
      const edge=base.clone().add(rad(angle,R*random(.68,1.05),-R*random(.14,.41)));
      const collar=base.clone().add(rad(angle,radius*.92,stump?.065:radius*.89));
      rim=batch.vertex(collar,rad(angle,.46,1),earth,15,.5,.94);
      batch.vertex(edge,direction,clay,15,.5+.44*cos(angle),.5+.44*sin(angle));
      if(i===0)first=rim;
      if(i%2===0){
        const start=collar.clone().add(V(0,stump?.03:radius*.42,0));
        const outer=edge.clone().add(V(0,R*.11,0));
        const tip=outer.clone().add(rad(angle+random(-.52,.52),R*random(.18,.62),-R*random(.23,.61)));
        batch.wood(start,outer,radius*.53,radius*.23,bark,4);
        batch.wood(outer,tip,radius*.26,.012,bark,3,true);
        if(i%4===0){
          const fork=outer.clone().add(rad(angle+.8,R*.43,-R*.18));
          batch.wood(outer,fork,radius*.16,.008,bark,3);
        }
      }
    }
    if(i){
      batch.quad(previous,rim,rim+1,previous+1);
      batch.indices.push(previous+1,rim+1,center);
    }
    previous=rim;
  }
}

// A ragged harvest boundary and a few sheltered islands. The same mask
// determines where the understory survived the logging equipment.
const saturate=x=>min(1,max(0,x));
function survivors(x,z,openCut) {
  const ridge=max((abs(x)+3*sin(z*.32)+1.4*cos(x*.61)-26)/13,
                  (abs(z)+3*sin(x*.28)-33)/10);
  const island=(u,v,a,b)=>1-((x-u)/a)**2-((z-v)/b)**2;
  const surviving=saturate(max(ridge,island(19,-13,4.7,6),island(-24,10,5,4),
    island(16,19,3.8,5.3),island(-13,-25,6,4),island(5,32,5,5)));
  // A second pass by the loggers has thinned the island edges, leaving
  // intact pockets of shelter, riverside forage and the distant forest.
  return openCut?saturate(surviving+.55*(surviving*.2-.25-.08*sin(.46*x+.3*z))):surviving;
}

export function forestCover(x,z,hydro=null) {
  const surviving=survivors(x,z,hydro?.openCut);
  if(!surviving||!hydro?.tributaries?.length)return surviving;
  return surviving*THREE.MathUtils.smoothstep(cutEdge(hydro,x,z),-1.6,2.4);
}

// Signed distance to the edge of a harvested swath. An old skid trail
// follows the gully, opening out into a wider landing around each spring.
function cutEdge(hydro,x,z){
  let distance=Infinity;
  for(const t of hydro.tributaries){
    if(abs(z-t.z)>14||x<t.x-14||x>4)continue;
    const ragged=.61*sin(x*.53+z*.37)+.33*cos(.96*x-.77*z)+.27*sin(1.63*x+.57*z);
    const shoulder=max(t.x-x,x-max(-8,t.mouthX-2),0);
    const track=hypot(shoulder,z-t.z)-6.7;
    const bank=hypot(shoulder,z-tributaryZ(t,x))-7.2;
    const clearing=hypot((x-t.x)*.95,z-t.z)-9.25;
    distance=min(distance,min(track,bank,clearing)+ragged);
  }
  return distance;
}

// Relocate survivors of the original stand in irregular clumps outside
// the cut. The seeded sequence and timber IDs elsewhere stay unchanged.
function clearHillsides(hydro,trunks,near,far){
  if(!hydro.tributaries?.length)return;
  const rand=rng(29735);
  for(const tree of trunks){
    const {a,b,cut,start,end,species}=tree;
    if(species==='forage'||cutEdge(hydro,a.x,a.z)>0)continue;
    let best=-Infinity,delta;
    for(let i=0;i<70;i++){
      const x=rand(-45,-11.8),z=Math.sign(a.z)*rand(17,extent-1);
      const gap=cutEdge(hydro,x,z);
      if(gap<.15||gap>8)continue;
      let separation=7;
      for(const other of trunks){
        const d=(other.a.x-x)**2+(other.a.z-z)**2;
        if(d<separation)separation=d;
      }
      const score=separation-.23*gap+.9*forestCover(x,z,hydro);
      if(score>best){
        best=score;
        delta=V(x,hydro.ground(x,z),z).sub(a);
      }
    }
    if(!delta)continue;
    const pos=(tree.close?near:far).pos;
    for(let j=start*3;j<end*3;j+=3){
      pos[j]+=delta.x;pos[j+1]+=delta.y;pos[j+2]+=delta.z;
    }
    a.add(delta);b.add(delta);cut.middle.add(delta);
  }
}

function makeTrees(hydro,nearParts,farParts) {
  const rand=rng(4043), near=new Batch(nearParts),far=new Batch(farParts);
  const rootRand=rng(5484),cutRand=rng(1857);
  const trunks=[],clearcut=[];
  // Two short, independently attached sections meet at biting height. The
  // upper half rides with the fallen tree, the lower one stays at its roots.
  function stem(batch,p,top,r,tip,bark){
    const at=y=>p.clone().lerp(top,(y+.23)/(top.y-p.y));
    const width=y=>r+(tip-r)*(y+.23)/(top.y-p.y);
    const upper=at(.45),middle=at(.3),lower=at(.15);
    const joint=batch.wind.length;
    batch.wood(upper,middle,width(.45),width(.3),bark,8);
    batch.wood(upper,top,width(.45),tip,bark,8);
    return ()=>{
      const base=batch.wind.length;
      batch.wood(lower,middle,width(.15),width(.3),bark,8);
      batch.wood(p,lower,r,width(.15),bark,8);
      return {joint,base,middle};
    };
  }
  function spruce(p,h,tone) {
    const bark=col(0xffead6,rand(.65,1.35));
    const radius=rand(.125,.184)*h, base=rand(.16,.41), n=70;
    const foot=stem(near,p,p.clone().add(V(0,h,0)),h*.015,.023,bark);
    const limbs=[], stubs=[];
    for(let i=0;i<8;i++){
      const origin=p.clone().add(V(0,rand(.06,base)*h,0));
      const tip=origin.clone().add(rad(i*2.39,rand(.41,1.35),rand(-.3,.5)));
      const stub=origin.clone().lerp(tip,.29);
      stubs.push([origin,stub,.052,.039,bark,3,true]);
      limbs.push(near.indices.length);
      near.wood(stub,tip,.039,.008,bark,3);
    }
    for(let i=0;i<n;i++){
      limbs.push(near.indices.length);
      const f=i/n, a=i*2.39996+rand(-.28,.28);
      const b=radius*(1.08-.94*f)*rand(.78,1.41);
      const y=h*(base+(.994-base)*f)+sin(.4*i)*.12;
      const upper=rad(a,b*.98,b*(rand(-.47,.31)+.53*f));
      const origin=p.clone().add(V(0,y,0));
      if(i%7===0){
        const r=h*.0032*(1-.63*f);
        stubs.push([origin,origin.clone().addScaledVector(upper,.21),r,r*.61,bark,3,true]);
      }
      const side=rad(a+PI/2,b*.66,b*.19*sin(i));
      const tint=tone.clone().multiplyScalar(rand(.76,1.24)*(.67+.85*f));
      const shaded=tint.clone().multiplyScalar(.42);
      let last;
      for(let j=-1;j<=1;j+=.5){
        const point=origin.clone().addScaledVector(side,j);
        const dir=rad(a+j*.8,.88,.68);
        const bend=(j*j*.32+abs(j)*.15)*b;
        point.y-=bend;
        const idx=near.vertex(point,dir,shaded,i%2,j*.5+.5,0);
        const tip=point.clone().addScaledVector(upper,1+.12*j*cos(i));
        tip.y+=sin(j*3+i*8)*.16*b;
        near.vertex(tip,dir,tint,i%2,j*.5+.5,1,.04);
        if(j>-1)near.quad(last,idx,idx+1,last+1);
        last=idx;
      }
    }
    for(let j=0;j<2;j++){
      near.card(j,p.clone().add(V(0,h-.84,0)),rad(j*PI/2,.32),V(0,1.14,0),V(0,1,0),tone,.06);
    }
    limbs.push(near.indices.length);
    for(const stub of stubs)near.wood(...stub);
    return {...foot(),limbs};
  }
  function alder(batch,p,h,tint){
    const bark=col(0xf1eddd,rand(.77,1.62));
    const top=p.clone().add(rad(rand(0,TAU),h*.08,h*.78));
    const foot=stem(batch,p,top,h*.019,h*.005,bark);
    // Keep the broken ends independent of the distal wood and its leaves.
    // Store index boundaries from the foot to the top of the crown.
    const limbs=[], stubs=[];
    for(let i=0;i<12;i++){
      const a=i*2.4, f=(i+.5)/12;
      const trunk=p.clone().lerp(top,.29+.63*f);
      const fork=trunk.clone().add(rad(a,h*rand(.12,.25)*(1-f*.52),h*rand(.12,.2)));
      const stub=trunk.clone().lerp(fork,.16+.05*sin(i*7.1));
      stubs.push([trunk,stub,h*.007,h*.0059,bark,4,true]);
      limbs.push(batch.indices.length);
      batch.wood(stub,fork,h*.0059,h*.001,bark,4);
      for(let j=0;j<5;j++){
        const r=a+rand(-1.3,1.3),size=h*rand(.12,.27);
        // Anchor the painted twig inside the fork. The gap between separate
        // leaves becomes especially visible as the neighbouring limbs vanish.
        const rise=rad(r,size*.37+rand(0,size*.38),(.88+rand(-.33,.18))*size);
        const origin=fork.clone().addScaledVector(rise,-.11);
        const side=rad(r+PI/2,size*.58,size*rand(-.24,.24));
        const c=tint.clone().multiplyScalar(rand(.68,1.1)*(.64+.58*f));
        batch.card(2+j%2,origin,side,rise,rad(r,.95,.55+f*.42),c,.06);
      }
    }
    limbs.push(batch.indices.length);
    for(const stub of stubs)batch.wood(...stub);
    return {...foot(),limbs};
  }
  // A low pyramidal whorl catches light from above and keeps the distant
  // crossed planes from showing through in the overhead survey view.
  function whorl(center,r,angle,tint,id,wind){
    const tip=far.vertex(center.clone().add(V(0,.27*r,0)),V(0,1,0),tint,id,.5,.5,wind);
    for(let i=0;i<4;i++){
      const a=angle+i*PI*.5;
      const p=center.clone().add(rad(a,1.414*r,(-.29+.17*cos(a))*r));
      const shade=tint.clone().multiplyScalar(.49+.13*sin(a));
      far.vertex(p,rad(a,.69,.72),shade,id,i===1||i===2?1:0,i>1?1:0,wind);
      far.indices.push(tip,tip+(i+1)%4+1,tip+i+1);
    }
  }
  function tree(x,z,h,pine,tint,close,species=pine?'pine':'alder',omit=false){
    const a=V(x,hydro.ground(x,z),z), b=a.clone().add(V(0,h,0));
    const origin=a.clone().add(V(0,-.23,0));
    const radius=h*(pine?.015:.019);
    const batch=close?near:far, start=batch.wind.length;
    let cut;
    if(close){
      // These young alders share the seeded crown and root streams with
      // the outer forest. Discard only their geometry, leaving later trees
      // in place and creating no timber bodies for the omitted stems.
      const target=omit?new Batch():batch;
      cut=pine?spruce(origin,h,tint):alder(target,origin,h,tint);
      roots(target,a,radius,rootRand);
      if(omit)return;
    }else{
      const foot=stem(far,origin,origin.clone().add(V(0,h*(pine?1:.78),0)),radius,h*.004,col(0xebe0cb));
      const canopy=a.clone().add(V(0,.54,0));
      const angle=rand(0,TAU);
      const limbs=[];
      // Interleave foliage bands on the two distant canopy planes. A stripped
      // tree still has a solid trunk visible from every viewing direction.
      const cards=[];
      for(let i=0;i<2;i++){
        const id=(pine?4:6)+(rand()<.5?1:0);
        cards.push({id,side:rad(angle+PI*i/2,(pine?.21:.35)*h)});
      }
      for(let j=0;j<=6;j++){
        const v=j/6, center=canopy.clone().add(V(0,(h-.54)*v,0));
        const shade=tint.clone().multiplyScalar(.48+.52*v);
        for(const card of cards){
          const n=V(-.4,.75,.19);
          const k=far.vertex(center.clone().sub(card.side),n,shade,card.id,0,v,.09*v);
          far.vertex(center.clone().add(card.side),n,shade,card.id,1,v,.09*v);
          if(j){
            limbs.push(far.indices.length);
            far.quad(card.last,card.last+1,k+1,k);
          }
          card.last=k;
        }
        // Share the index range with this height band so the top layers
        // vanish with their own limbs as a fallen tree is harvested.
        if(j>=3&&j<=5){
          const r=h*(pine?.191-.052*(j-3):j===4?.302:.225);
          const origin=center.clone().add(V(0,h*(.04*sin(angle+j*4)-(pine?.052:0)),0));
          whorl(origin,r,angle+j*2.4,shade,pine?13:2+j%2,.09*v);
        }
      }
      limbs.push(far.indices.length);
      cut={...foot(),limbs};
    }
    const stemLength=(pine?1:.78)*h+(origin.y-a.y);
    trunks.push({a,b,radius,species,stemLength,close,start,end:batch.wind.length,cut});
  }
  // Keep the flatter paths to the outer benches clear on the terraced
  // valley. Offset survivors after selection to retain the original IDs.
  const detours=hydro.terraced?{
    '-4,17':[-12.1,36.8],'-5,18':[-12.7,41],'-4,18':[-6.77,40.65],
    '-4,19':[-5.71,44.6],'-3,-19':[-9.62,-41]
  }:{};
  if(hydro.tributaries?.length)detours['-4,-11']=[-11.45,-25.5];
  // Stagger the edge of the harvest, with younger stands near the bank.
  for(let ix=-19;ix<=19;ix++)for(let iz=-19;iz<=19;iz++){
    const x=ix*2.3+rand(-1,1),z=iz*2.3+rand(-1,1);
    const edge=max(-20-x,x-11,-17-z,z-22);
    const d=abs(x-channel(z));
    if(edge<0 || d<3.1 || rand()<.19)continue;
    const pine=rand()<(.67-.17*sin(x*.32)*cos(z*.2)) && d>5;
    const h=(pine?rand(10.5,20.2):rand(7.7,14))*(edge<2?rand(.59,.98):1)*
      (x< -12 && z>1 && z<19 && x> -24?.69:1);
    // clearHillsides handles the spring cuts after generation.
    if(hydro.logged===true && cutRand()>.014+survivors(x,z,hydro.openCut)){
      if(d>3.7&&cutRand()<.26)clearcut.push([x,z,h*(pine?.015:.019)]);
      continue;
    }
    const tint=col(pine?0xd6f4f3:0xe5eddb,rand(.73,1.33));
    const at=detours[ix+','+iz];
    tree(at?at[0]:x,at?at[1]:z,h,pine,tint,edge<9 || (edge<20 && rand()<.21));
  }
  // Keep the machine's initial sightline clear. Append these after the old
  // stand so that the original forest retains its seeded layout and IDs.
  tree(-4.2,-6.8,6.2,false,col(0xdcedd5),true);
  if(hydro.openCut)clearcut.push([-11.55,5.5,.16]);
  else tree(-11.55,5.5,5.7,true,col(0xd6f4f3),true);
  tree(4,-7,6.8,false,col(0xf6efd1),true);
  // Young alders within carrying distance of several possible beaver sites.
  // Offsets are measured from the channel centre, including the meanders.
  // Keep the west track and the approach to the upper dam clear on the
  // terraced valley. Leave the old rows and their IDs intact for saved games.
  const forage=[
    hydro.terraced?[-9.5,-3.8,5.3]:[-12.5,-3.35,5.3],[-15,-3.68,5.1],[-12.5,3.83,5.2],[-14.5,3.75,5.45],
    [-10,-3.46,4.7],[-9.8,3.38,4.95],hydro.terraced?[-21,-3.48,5.72]:[-18.6,-3.48,5.72],[-19,3.19,4.6],
    [-23,-3.54,5.32],[-25,3.72,5.53],[-31,-3.29,4.79],[-30,3.47,5.46],
    [10.5,-3.49,4.73],[12,3.61,5.83],[15,-3.75,5.54],[17,3.41,4.62],
    [19.5,-3.37,5.07],[22,3.58,5.37],[25,-3.25,4.89],[27,3.42,5.68],
  ];
  for(const [z,d,h] of forage){
    if(hydro.logged===true && [-15,-10,-9.8,-19,15,19.5].includes(z))continue;
    // Thin the two tightest groups and open a sightline from the west track.
    const omit=hydro.loggingLayout===2&&[-14.5,-23,17].includes(z);
    tree(channel(z)+d,z,h,false,col(0xeff4cf,1+.11*sin(z)),true,'forage',omit);
  }
  // The added terrain is appended last. Even the original forage trees
  // remain addressable by their saved IDs and their old timber transforms.
  const outer=Math.floor((extent-.95)/2.3);
  for(let ix=-outer;ix<=outer;ix++)for(let iz=-outer;iz<=outer;iz++){
    if(max(abs(ix),abs(iz))<=19)continue;
    const x=ix*2.3+rand(-.92,.92),z=iz*2.3+rand(-.92,.92);
    const bank=abs(x-channel(z)),track=z<0?-7.5:-9.5;
    if(bank<3.45||abs(x-track)<2.06||rand()<.22)continue;
    const pine=bank>5.6&&rand()<.74;
    const h=(pine?rand(9.8,19.5):rand(7.7,13.2))*(.91+.14*sin(x*.32)*cos(z*.34));
    tree(x,z,h,pine,col(pine?0xd4e7e5:0xe6eccd,rand(.71,1.15)),bank<8.5&&rand()<.32);
  }
  clearHillsides(hydro,trunks,near,far);
  return [near.build(),far.build(),trunks,clearcut];
}

function cover(hydro) {
  const rand=rng(33586), plants=Array.from({length:6},()=>[]), stones=[], timber=[];
  function plant(id,x,z,h,w,shade=1,outer=false,pond=null){
    const color=col(rand()<.43?0xefffb5:0xffe6a3,rand(.7,1.31)*shade);
    plants[id-8].push({x,z,sx:w,sy:h,sz:w,angle:rand(0,TAU),color,offset:-.026,outer,pond});
  }
  const pad=(x,z)=>abs(x+6.85)<3.05&&abs(z)<2.33;
  for(let i=0;i<30400;i++){
    const x=rand(-31,31),z=rand(-31,31);
    const d=abs(x-channel(z));
    if(d<2.8 || pad(x,z))continue;
    const lush=.45+.21*cos(z*1.52-x*.86)+.17*sin(z*.79+x*.69)+.15*sin(z*2.9+x*3.1);
    const traffic=x<-3&&x>-14&&abs(z)<5;
    if(rand()>lush*1.4 || (traffic && rand()<.75))continue;
    const h=rand(.14,.46)*(.63+lush)*(traffic?.47:1);
    const id=rand();
    if(id<.049)plant(10,x,z,h*1.7,h*2.4);
    else if(id<.078)plant(12,x,z,h*1.53,h*1.8);
    else plant(id>.39?8:9,x,z,h,rand(1.7,2.4)*h);
  }
  for(let i=0;i<940;i++){
    const side=rand()<.5?-1:1;
    const z=rand(-41,41),x=channel(z)+side*rand(2,3.55);
    if(hydro.depth(x,z)>.14 || (abs(z)<3.4 && x<0))continue;
    if(sin(z*1.27+side*2)+cos(.49*z)+rand(-.6,.6)>.3){
      const h=rand(.5,1.17);
      plant(rand()<.19?11:9,x,z,h,h*rand(.49,.82));
    }
  }
  for(let i=0;i<2200;i++){
    const x=rand(-39,39),z=rand(-39,39);
    if(max(-x-15,x-8,-z-13,z-19)<0 || abs(x-channel(z))<2.89)continue;
    const h=rand(.41,1.86);
    plant(13,x,z,h,h*1.55,rand(.63,.98));
  }
  // Cobbles concentrate in little bars, with occasional mossy erratics.
  for(let i=0;i<4680;i++){
    const z=rand(-29,29),bar=sin(z*.69)*cos(z*2.3);
    const d=rand(1.25,3.8);
    const x=channel(z)+(rand()<.5?-1:1)*d;
    if(rand()>.74+bar*.5)continue;
    const boulder=i%69===0 && abs(z)>3.4;
    const r=boulder?rand(.27,.58):.026+.16*rand()**3;
    const color=col([0x968777,0x897f73,0x665f55,0x716b5c,0x5c5753][i%5],rand(.46,1.36));
    stones.push({x,z,sx:r*rand(1,1.7),sy:r*rand(.49,.96),sz:r,angle:rand(0,TAU),color,offset:-.12*r});
  }
  for(let i=0;i<38;i++){
    const x=rand(-20,11);
    let z=rand(-17,22);
    if(abs(x-channel(z))<4.2||hypot(x+6.85,z)<6.33)continue;
    const r=rand(.18,.39);
    if(timber.some(s=>hypot(s.x-x,s.z-z)<r+s.sx+.2))z-=1.5;
    timber.push({x,z,sx:r,sz:r,sy:rand(.27,.63),angle:rand(0,TAU),color:col(0xfff3e7,rand(.75,1.28)),offset:0});
  }
  // Mixed brush beneath the new outer trees, with open water at both ends.
  const rim=extent-.7;
  for(let i=0;i<rim*rim*3.4;i++){
    const x=rand(-rim,rim),z=rand(-rim,rim);
    if(max(abs(x),abs(z))<39||abs(x-channel(z))<2.8)continue;
    const h=rand(.18,.62),t=rand();
    if(t<.2)plant(13,x,z,h*2.7,h*3.8,.84,true);
    else plant(t<.33?10:t<.68?8:9,x,z,h,h*2.1,.94,true);
  }
  // The headwaters lie beyond the central meadow. Scatter dormant seed
  // along both banks so even a narrow hand-dug cut can flower locally.
  for(const spring of hydro.tributaries||[]){
    const from=spring.x-5.8,to=spring.mouthX+1.4;
    for(let i=0;i<(to-from)*85;i++){
      const x=rand(from,to),z=tributaryZ(spring,x)+rand(-5.3,5.3);
      const t=rand(),h=rand(.18,.48);
      if(t<.14)plant(12,x,z,h*1.35,h*1.67,1.14,true);
      else if(t<.21)plant(11,x,z,h*1.81,h*1.16,.95,true);
      else plant(t<.67?8:9,x,z,h,h*2.05,1,true);
    }
  }
  // A second flush of flowering herbs follows the pioneer trees. These
  // dormant sites require both a retained pond and damp soil at the root.
  for(const pond of hydro.tributaries||[])for(let i=0;i<510;i++){
    const x=pond.x+rand(-4.4,4.5),z=pond.z+rand(-4.6,4.6);
    const h=rand(.24,.56),id=rand()<.42?12:rand()<.6?10:9;
    plant(id,x,z,h,h*1.64,id===12?1.57:1.04,true,pond);
  }
  // Pale gravel left by the former stream traces its bends even before
  // water returns. Outside the bed, broken scree and straw collect in
  // pockets. The excavated face removes both through the terrain update.
  for(const t of hydro.tributaries||[]){
    const stoneColors=[0x806451,0xa18a6b,0x645949,0xb7a58d,0x887869];
    for(let i=0;i<109;i++){
      const bar=i<57;
      const x=rand(t.x+(bar?2.8:-6.6),t.mouthX);
      const z=tributaryZ(t,x)+(rand()<.5?-1:1)*(bar?rand(.62,1.58):rand(2,6.45));
      const count=bar?rand(4,13):rand(2,7);
      const outcrop=!bar&&abs(z-t.z)>4.92&&abs(x+9)>2&&rand()<.4;
      for(let j=0;j<count;j++){
        const u=x+rand(-.96,.96),v=z+rand(-.36,.36);
        if(t.spots.some(p=>hypot(u-p.x,v-p.z)<.87))continue;
        const r=(outcrop?.31:bar?.118:.147)*rand()**2+.031;
        const color=col(stoneColors[Math.floor(rand(0,5))],rand(.53,1.16));
        stones.push({x:u,z:v,sx:r*rand(1,1.65),sy:r*rand(.52,.96),sz:r,
          angle:rand(0,TAU),color,offset:-.19*r});
      }
      if(bar&&rand()<.67)continue;
      const clumps=rand(3,10);
      for(let j=0;j<clumps;j++){
        const u=x+rand(-1.06,1.06),v=z+rand(-.55,.55);
        if(hypot(u-t.x,v-t.z)<2.45||abs(v-tributaryZ(t,u))<1.12)continue;
        const id=rand()<.45?8:9,h=rand(.18,.53);
        plant(id,u,v,h,h*rand(1.7,2.4),1,true);
        plants[id-8].at(-1).dry=rand(.48,.93);
      }
    }
  }
  return {plants,stones,timber};
}

// Short lengths and parallel skidded stems left beside the working area.
// Each trunk is an ordinary loose timber body, including both saw cuts.
function loggingDebris(stumps,clearcut,logs,scatter,material,hydro) {
  const rand=rng(52167), chips=[],brush=[];
  logs.push(
    [-10.7,-3.3,-1.62,4.1,.24],[-11.35,-3.65,-1.57,3.54,.21],
    [-6.6,4.2,1.08,2.4,.175],[-5.87,4.36,1.19,2.13,.14],
    [6.68,1.04,2.10,4.39,.24],[6.83,4.0,.03,3.8,.2],[4.42,7.68,.105,4.77,.16],
    [10,-11,2.06,5.1,.18],[11.3,-10.65,2.14,4.9,.26],[13,1.3,-1.92,6.1,.24],
    [-16,-3.4,-.14,3.6,.18],[-18,13.3,-1.03,4.4,.22],
    [-10.8,11.9,-.85,3.7,.26],[5.3,-21,-1.35,5.9,.23]
  );
  const besideLog=(x,z,r)=>logs.some(([u,v,a,l,width])=>{
    const along=max(0,min(l,(x-u)*cos(a)+(z-v)*sin(a)));
    return hypot(x-u-along*cos(a),z-v-along*sin(a))<width+r+.25;
  });
  // Keep the machine, guide marks and most of the towpath clear.
  const close=[[-4.5,3.15,.32],[-8.75,4.4,.26],[-8.2,-4,.32],
    [-5.9,-5.5,.19],[-5.7,9.1,.35],[-13,3.7,.37],[3.61,-1.2,.29],
    [9.6,.12,.34],[7.3,6,.22],[-7.6,-11,.21],[-16,4.4,.3]];
  stumps=stumps.filter(s=>!besideLog(s.x,s.z,s.sx));
  for(const [x,z,r] of [...close,...clearcut]){
    if(besideLog(x,z,r)||stumps.some(s=>hypot(s.x-x,s.z-z)<1.9))continue;
    const radius=r*rand(1.03,1.23);
    stumps.push({x,z,sx:radius,sy:rand(.16,.42),color:col(0xffefd7,rand(.78,1.26))});
  }
  // Trimmings at the margins of the landings. The loose stems are
  // individually grabbable, set back from the two drivable shoulders.
  const hillRand=rng(88137);
  for(const t of hydro.tributaries||[]){
    // On the steep upper slopes keep the decks parallel to the contours.
    const deck=t.z<0?[[-2,-6.25,-.12],[-2,-6.75,-.12],[-7,-7.75,-.12]]:
      [[-3,-6.5,.12],[9,6.25,.12],[10,6.75,.12]];
    for(const [dx,dz,a] of deck)logs.push([t.x+dx,t.z+dz,a,3.67,.2]);
    // Keep an irregular fringe of sawn stumps, with bare tracks through
    // the middle. Do not bury a stump where the dam or pond is excavated.
    const crowded=(x,z,s)=>besideLog(x,z,s.sx)||
      stumps.some(q=>q!==s&&hypot(q.x-x,q.z-z)<1.36);
    function shoulder(s){
      for(let i=0;i<64;i++){
        const x=hillRand(t.x-7.4,-12),sign=hillRand()<.5?1:-1;
        const z=tributaryZ(t,x)+sign*hillRand(5.96,7.77);
        if(abs(z-t.z)<5.35||cutEdge(hydro,x,z)>-.32||crowded(x,z,s))continue;
        s.x=x;s.z=z;return true;
      }
      return false;
    }
    for(const s of stumps){
      if(s.x<t.x-8||s.x>t.mouthX||abs(s.z-t.z)>8)continue;
      if(abs(s.z-tributaryZ(t,s.x))<5.35||hypot(s.x-t.x,s.z-t.z)<6.2||besideLog(s.x,s.z,s.sx))shoulder(s);
    }
    for(let i=0;i<9;i++){
      const s={sx:hillRand(.21,.39),sy:hillRand(.18,.53),color:col(0xffefd7,hillRand(.84,1.28))};
      if(shoulder(s))stumps.push(s);
    }
    // Occasional low remnants at the foot of the cut and on the two
    // shoulders. Keep the pond, its outlet and the approach lanes open.
    for(let i=0;i<14;i++){
      const x=hillRand(t.x-6,t.mouthX-1),side=i%2?1:-1;
      const z=t.z+side*hillRand(4.96,5.86);
      const s={x,z,sx:hillRand(.16,.33),sy:hillRand(.17,.56),color:col(0xe5d9c9,hillRand(.8,1.15))};
      if(abs(x+9)<2.15||abs(z-tributaryZ(t,x))<3.6||crowded(x,z,s))continue;
      stumps.push(s);
    }
    for(let i=0;i<31;i++){
      const u=hillRand(t.x-6.3,t.mouthX-1),side=hillRand()<.5?1:-1;
      const v=tributaryZ(t,u)+side*hillRand(2.2,5.8);
      if(hypot(u-t.x,v-t.z)<3.7)continue;
      const piles=hillRand(1,4);
      for(let k=0;k<piles;k++){
        const x=u+hillRand(-.56,.56),z=v+hillRand(-.52,.52),size=hillRand(.42,1.22);
        if(t.spots.some(p=>hypot(x-p.x,z-p.z)<1.8))continue;
        brush.push({x,z,angle:hillRand(-1.4,1.4),sx:size,sy:.67*size,sz:.87*size,
          offset:.007,color:col(0xc0ad8e,hillRand(.64,1.53))});
      }
    }
  }
  for(const s of stumps){
    const a=rand(0,TAU),light=rand(.78,1.36);
    const near=abs(s.x)<18&&abs(s.z)<18||hydro.tributaries?.length&&cutEdge(hydro,s.x,s.z)<0;
    // Chips follow a fan thrown out by the saw, slash lies on the other side.
    const count=near?rand(22,51):rand(4,14);
    for(let i=0;i<count;i++){
      const angle=a+rand(-1.9,1.9);
      const d=s.sx*1.07+.15+rand()**2*1.1;
      const size=rand(.038,.145);
      chips.push({x:s.x+d*cos(angle),z:s.z+d*sin(angle),angle:rand(0,TAU),
        sx:size,sy:size,sz:size*rand(.26,.65),offset:.012,color:col(0xffe6bd,rand(.62,1.56)*light)});
    }
    const piles=near?rand(3,8):rand(1,4);
    for(let i=0;i<piles;i++){
      const angle=a+PI+rand(-.91,.91);
      const d=s.sx+rand(.4,2.2),size=rand(.42,1.35);
      brush.push({x:s.x+d*cos(angle),z:s.z+d*sin(angle),angle:-angle+rand(-1.4,1.4),
        sx:size,sy:size*rand(.45,1.33),sz:size*rand(.53,1.58),offset:.01,
        color:col(0xffe4c5,rand(.67,1.35)*light)});
    }
  }
  const chip=new Batch(),up=V(0,1,0),white=col(0xffffff);
  chip.vertex(V(-.51,0,-.26),up,white,14,.32,.49);
  chip.vertex(V(-.38,.05,.47),up,white,14,.49,.59);
  chip.vertex(V(.56,.14,.12),up,white,14,.66,.48);
  chip.vertex(V(.33,.015,-.37),up,white,14,.55,.37);
  chip.quad(0,1,2,3);
  scatter(chip.build(),material,chips,'Saw chips',false,true);
  return {stumps,brush};
}

// Append bank-side driftwood with its own seed. Existing slash indices
// and timber IDs must stay unchanged when a saved valley is reopened.
function bankBrush(sites,scatter,material,hydro){
  const rand=rng(31768);
  for(const z of [-32,-19,-9,-3.6,.6,12,23,36]){
    const side=z===-9||z===12||z===-32?1:-1;
    const x=channel(z)+side*rand(3.35,4.14),angle=rand(-1.5,1.5);
    for(let i=0;i<7;i++){
      const size=rand(.58,1.28);
      sites.push({x:x+rand(-.59,.59),z:z+rand(-.72,.72),angle:angle+rand(-1,1),
        sx:size,sy:.84*size,sz:size,offset:.01,color:col(0xdbc29a,rand(.71,1.3))});
    }
  }
  const twigs=new Batch(),white=col(0xffffff);
  const fork=V(.07,.08,0);
  twigs.wood(V(-.54,.01,.16),fork,.037,.026,white,5,true);
  twigs.wood(fork,V(.65,.02,.08),.026,.007,white,4);
  twigs.wood(fork,V(.44,.16,-.28),.018,.004,white,3);
  twigs.wood(V(.18,.1,-.09),V(.23,.18,-.34),.009,.003,white,3);
  twigs.wood(V(-.24,.043,.083),V(-.12,.18,.39),.015,.004,white,3);
  return scatter(twigs.build(),material,sites,hydro.logged?'Logging slash':'Fallen branches',true,true).place;
}

// Pack only visible growth into the draw.
// Stagger emergence within the damp patch, starting with grass. A few old
// bleached tufts persist on the cut, and green up as moisture returns.
function understory(hydro,sites,mesh,kind,rand) {
  const grasses=kind<2, reed=kind===3;
  const outside=rng(6001+kind);
  for(const s of sites){
    const shade=forestCover(s.x,s.z,hydro.openCut?hydro:null);
    const random=s.outer?outside:rand;
    s.persistent=random()<shade*.91+(hydro.openCut?.005:.012);
    s.straw=grasses&&!s.persistent&&random()<(hydro.openCut?.084:.115)?random(.32,.83):0;
    if(s.dry||hydro.tributaries?.length&&cutEdge(hydro,s.x,s.z)<0){s.persistent=false;s.straw=s.dry||0;}
    s.start=random(grasses?.025:.23,grasses?.57:.72);
    s.span=min(1-s.start,random(.26,.54));
    s.c=cos(s.angle);s.s=sin(s.angle);
  }
  // Most of a recovering clearing stays open. Use a separate deterministic
  // draw after site generation so existing trees and timber keep their IDs.
  const scrub=kind===5;
  if(scrub){
    const sprout=rng(84351);
    sites=sites.filter(s=>{
      if(s.persistent)return true;
      if(sprout()>.45)return false;
      s.start=sprout(.48,.8);
      s.span=min(1-s.start,sprout(.28,.5));
      return true;
    });
  }
  const matrix=mesh.instanceMatrix,color=mesh.instanceColor,owner=[];
  color.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled=false;
  return ()=>{
    let active=0,dirty=false;
    for(const s of sites){
      let recovery=hydro.recoveryAt?.(s.x,s.z)??0;
      if(s.pond)recovery=min(s.pond.bankGrowth||0,recovery*2.15);
      if(!s.persistent&&!s.straw&&recovery<=s.start)continue;
      const ground=hydro.ground(s.x,s.z), intact=abs(ground-s.y)<.13;
      const green=s.persistent&&intact?1:THREE.MathUtils.smoothstep(recovery,s.start,s.start+s.span);
      const depth=hydro.depth(s.x,s.z);
      if(scrub&&!s.persistent&&depth>.003)continue;
      const size=max(green,intact?s.straw:0)*(1-THREE.MathUtils.smoothstep(depth,reed?.16:.015,reed?.37:.11));
      if(size<.04)continue;
      const i=active++,j=i*16,a=matrix.array;
      if(owner[i]===s&&abs(size-s.lastSize)<.007&&abs(green-s.lastGreen)<.007&&abs(a[j+13]-ground-s.offset)<.005)continue;
      owner[i]=s;s.lastSize=size;s.lastGreen=green;
      a[j]=s.sx*s.c*size;a[j+2]=-s.sx*s.s*size;
      a[j+5]=s.sy*size;
      a[j+8]=s.sz*s.s*size;a[j+10]=s.sz*s.c*size;
      a[j+12]=s.x;a[j+13]=ground+s.offset;a[j+14]=s.z;
      const straw=s.straw?1-green:0;
      color.setXYZ(i,s.color.r*(1+1.31*straw),s.color.g*(1+.33*straw),s.color.b*(1+.48*straw));
      dirty=true;
    }
    mesh.count=active;
    if(dirty)matrix.needsUpdate=color.needsUpdate=true;
  };
}

// A separate transparent patch matches the four broadleaf atlas tiles.
// The existing canopy clips the clusters to its leaf silhouettes, keeping
// them attached through gusts, felling and progressive branch removal.
let springAtlas;
function blossoms(){
  if(springAtlas)return springAtlas;
  const canvas=document.createElement('canvas'),random=rng(52197);
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  function oval(x,y,w,h,angle,color){
    ctx.beginPath();ctx.ellipse(x,y,w,h,angle,0,TAU);ctx.fillStyle=color;ctx.fill();
  }
  for(let id=0;id<4;id++){
    const far=id>=2,catkins=id%2===0;
    ctx.save();ctx.translate(id%2*512,far?512:0);
    for(let i=0;i<(far?115:44);i++){
      const angle=random(0,TAU),r=sqrt(random())*(far?192:208);
      const x=256+cos(angle)*r,y=226+sin(angle)*r;
      const scale=random(.81,1.54)*(far?.59:1);
      const petals=random()<.47?'#ffbbb4':'#fffae7';
      for(let j=0;j<(catkins?5:7);j++){
        const a=j*2.4,d=random(1,21)*scale;
        const u=x+cos(a)*d,v=y+sin(a)*d;
        if(catkins){
          const tilt=random(-.46,.46);
          oval(u,v,4*scale,11*scale,tilt,'#d68b2a');
          oval(u-1,v-2,3*scale,9*scale,tilt,'#ffe29a');
        }else{
          for(let k=0;k<5;k++){
            const t=a+TAU*k/5;
            oval(u+4*scale*cos(t),v+4*scale*sin(t),4.6*scale,3.2*scale,t,petals);
          }
          oval(u,v,3*scale,3*scale,0,'#ffb32a');
        }
      }
    }
    ctx.restore();
  }
  springAtlas=new THREE.CanvasTexture(canvas);
  springAtlas.colorSpace=THREE.SRGBColorSpace;
  return springAtlas;
}

export function foliageMaterial(time, focus=null, climate=null, plantDistance=null,light=null) {
  const mat=new THREE.MeshLambertMaterial({
    map:foliageMap(),vertexColors:true,side:THREE.DoubleSide,alphaTest:.32
  });
  const tones=new THREE.Vector3();
  mat.shadowSide=THREE.DoubleSide;
  const fadeSamples={value:1};
  if(focus)mat.onBeforeRender=function(renderer){
    // Recompile only on a change of preset or available hardware coverage.
    // The single-sample reflection target always uses the binary fade.
    const coverage=focus.samples>1;
    if(this.alphaToCoverage!==coverage){
      this.alphaToCoverage=coverage;
      this.needsUpdate=true;
    }
    fadeSamples.value=coverage&&!renderer.getRenderTarget()?focus.samples:1;
  };
  mat.customProgramCacheKey=()=>`foliage-${!!focus}-${!!plantDistance}-${!!light}`;
  mat.onBeforeCompile=shader=>{
    if(light)shadeClouds(shader,light);
    shader.uniforms.bloom={get value(){return climate?.bloom||0}};
    shader.uniforms.springAtlas={value:blossoms()};
    shader.uniforms.seasonal={get value(){
      return tones.set(climate?.autumn||0,climate?.winter||0,climate?.snowCover||0);
    }};
    // The operator's cutaway must never open a hole in the reflected canopy.
    if(focus&&shader.outputColorSpace!==THREE.LinearSRGBColorSpace){
      // Dither only the intervening canopy when orbiting through the woods.
      shader.uniforms.focusDepth=focus;
      shader.vertexShader='varying vec3 viewPoint;\n'+shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nviewPoint=mvPosition.xyz;');
      shader.uniforms.fadeSamples=fadeSamples;
      shader.fragmentShader='uniform float focusDepth,fadeSamples; varying vec3 viewPoint;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
        // Keep the original atlas cutout. Only the camera fade uses coverage.
        if(diffuseColor.a<alphaTest)discard;
        diffuseColor.a=1.;
        float d=-viewPoint.z;
        // Wildlife is much smaller than the excavator. Clear an aperture up
        // to the animal itself, including low leaves and shoreline grasses.
        float hide=focusDepth<0.?
          (1.-smoothstep(-focusDepth-.12,-focusDepth+.04,d))*(1.-smoothstep(.30,.64,length(viewPoint.xy)/max(1.,d))):
          (1.-smoothstep(focusDepth-5.,focusDepth-1.6,d))*(1.-smoothstep(.38,.67,length(viewPoint.xy)/max(1.,d)));
        if(hide>=1.)discard;
        if(hide>0.){
          // A stable threshold shared by overlapping leaves keeps the view
          // open through several trees. No time input or repeating dot rows.
          vec3 q=fract(floor(gl_FragCoord.xyx)*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          float noise=fract((q.x+q.y)*q.z);
          #ifdef ALPHA_TO_COVERAGE
            float visible=floor((1.-hide)*fadeSamples+noise);
            if(visible<.5)discard;
            diffuseColor.a=visible/fadeSamples;
          #else
            if(hide>noise)discard;
          #endif
        }
      `);
    }
    if(plantDistance){
      // Each crossed plant consists of four vertices per card. Retain the
      // first silhouette at any distance, even in the overhead survey.
      shader.uniforms.plantDistance=plantDistance;
      shader.vertexShader='uniform float plantDistance;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
        #ifdef USE_INSTANCING
          if(plantDistance>0. && gl_VertexID>=4){
            float d=distance(instanceMatrix[3].xyz,cameraPosition);
            transformed*=1.-smoothstep(plantDistance,plantDistance+12.,d);
          }
        #endif
        #include <project_vertex>`);
    }
    // Derive species from the atlas tile. Only broadleaf crowns and
    // undergrowth turn amber. Bark and the evergreen needles stay distinct.
    shader.fragmentShader='uniform float bloom;uniform sampler2D springAtlas;uniform vec3 seasonal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 tile=floor(vec2(vMapUv.x,1.-vMapUv.y)*4.);
      float species=tile.x+4.*tile.y;
      bool broad=species==2.||species==3.||species==6.||species==7.;
      bool herb=species>=8.&&species<=12.;
      if(species<14.){
        float leaf=smoothstep(.0,.038,diffuseColor.g-diffuseColor.b);
        float warmth=clamp(diffuseColor.g*5.,0.,1.);
        if(broad&&bloom>.001){
          vec4 cluster=texture2D(springAtlas,(vMapUv-.5)*2.);
          // Preserve small blossom clusters as the mip levels blend.
          float petals=clamp(1.7*cluster.a-.044,0.,1.);
          diffuseColor.rgb=mix(diffuseColor.rgb,cluster.rgb*(.62+.58*warmth),bloom*petals*leaf);
        }
        if(broad||herb){
          vec3 amber=vec3(.53,.105+.22*warmth,.018)*(.28+warmth);
          diffuseColor.rgb=mix(diffuseColor.rgb,amber,seasonal.x*leaf*(herb?.48:.93));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.11,.08)*(.35+warmth),seasonal.y*.88);
          if(broad&&seasonal.y>.36&&warmth>.96-.60*seasonal.y)discard;
        }
        // Bands of powder sit on the outer tips, leaving shadow under
        // each bough. Low plants flatten into the deeper snow.
        float tip=smoothstep(.015,.33,warmth+.31*seasonal.z-.19);
        float loam=herb?.91:.84;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.77,.88)*(.54+.65*warmth),seasonal.z*tip*loam);
      }else if(seasonal.z>.0){
        float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
        float cap=smoothstep(.32,.85,up+.20*seasonal.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.84,.92),cap*seasonal.z*.95);
      }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
    light?.vegetation?.apply(shader);
  };
  return mat;
}

// Pale shavings accumulate around the bite as the beaver works. Their
// positions are deterministic so a saved, half-cut tree looks the same.
function makeShavings(a,radius,hydro,material) {
  const chips=new Batch(),random=rng(399+Math.round(a.x*38+a.z*251));
  for(let i=0;i<42;i++){
    const theta=random(0,TAU);
    const p=a.clone().add(rad(theta,radius+random(.025,.52)));
    p.y=hydro.ground(p.x,p.z)+random(.015,.039);
    const side=rad(random(0,TAU),random(.017,.046),random(-.012,.016));
    const width=V(-side.z,random(-.009,.013),side.x).multiplyScalar(.52);
    const color=col(0xffedbe,random(.9,1.52)),up=V(0,1,0);
    const j=chips.vertex(p.clone().sub(side),up,color,14,.32,.49);
    chips.vertex(p.clone().add(width),up,color,14,.49,.59);
    chips.vertex(p.clone().add(side),up,color,14,.66,.48);
    chips.vertex(p.clone().sub(width),up,color,14,.55,.37);
    chips.quad(j,j+1,j+2,j+3);
  }
  return new THREE.Mesh(chips.build(),material);
}

function gnaw(item,depth) {
  const {cut,geometry}=item;
  const {position,normal,uv,color}=geometry.attributes;
  const n=V(),p=V();
  // Cache only the two rings at the cut. The rest of the tree stays in
  // its original pose, including when a half-cut save is restored.
  item.rings??=[cut.joint,cut.base].map(first=>({
    first,
    points:position.array.slice(first*3,(first+18)*3),
    normals:normal.array.slice(first*3,(first+18)*3)
  }));
  for(const {first,points,normals} of item.rings){
    // wood() stores the two rings as nine alternating vertex pairs.
    for(let i=0;i<9;i++){
      const j=first+i*2,offset=i*6;
      const bite=depth*(1+.08*sin(i*PI*.75)*(1-depth));
      p.fromArray(points,offset+3).lerp(cut.middle,bite).toArray(position.array,j*3+3);
      n.fromArray(normals,offset);
      n.y+=(first===cut.base?1:-1)*bite*.81;
      n.normalize().toArray(normal.array,j*3);
      n.toArray(normal.array,j*3+3);
      // Sample exposed wood instead of the bark tile.
      uv.setXY(j,.55+i*.017,.12);
      uv.setXY(j+1,.55+i*.017,.157);
      const shade=1.3+.14*cos(i*3.1);
      color.setXYZ(j,shade,shade*.95,shade*.81);
      color.setXYZ(j+1,shade*.86,shade*.82,shade*.7);
    }
    for(const attr of [position,normal,uv,color]){
      attr.addUpdateRange(first*attr.itemSize,18*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
  item.chips.geometry.setDrawRange(0,Math.ceil(depth*42)*6);
  item.bite=depth;
}

// Fold consumed triangles onto one index so they cannot draw or cast shadows,
// even in wind. No vertices move and no timber or neighbouring tree changes.
function stripLimbs(item) {
  const {body,cut,geometry}=item;
  const fraction=body.snag?1:body.state==='rooted'?0:min(1,max(0,body.harvest||0));
  const limbs=cut.limbs, count=limbs.length-1;
  // Large trees can supply more bundles than their twelve main limbs. Leave
  // the final branch in place until the last bundle is collected.
  const removed=fraction===1?count:min(count-1,Math.round(count*fraction));
  const previous=item.removed||0;
  if(removed===previous)return;
  const index=geometry.index,first=limbs[0];
  // Only a tree that's actually been harvested needs a copy for restoration.
  item.crown??=index.array.slice(first,limbs[count]);
  const start=limbs[count-max(previous,removed)],end=limbs[count-min(previous,removed)];
  if(removed>previous)index.array.fill(index.array[first],start,end);
  else index.array.set(item.crown.subarray(start-first,end-first),start);
  index.addUpdateRange(start,end-start);
  index.needsUpdate=true;
  item.removed=removed;
}

// Bind the same bodies in the same order as the simulator and saved timber IDs.
function bindTimber(timberSim,hydro,material,add) {
  const bindings=[];
  function bind(kind,index,geometry,{a,b,radius,species,stemLength,start,end,cut}) {
    const body=timberSim.add({id:kind+index,kind,a:a.toArray(),b:b.toArray(),radius,species,stemLength});
    const axis=b.clone().sub(a).normalize();
    const version=!body.harvest&&body.a.equals(a)&&body.b.equals(b)?body.version:null;
    bindings.push({body,geometry,a,axis,start,end,version,cut,bite:0});
  }
  function finish(meshes,parts,range){
    const renderer=makeTimberRenderer(meshes,bindings.length);
    for(const material of new Set(meshes.map(m=>m.material)))distanceMaterial(material,range);
    for(const mesh of meshes){
      const items=bindings.filter(item=>item.geometry===mesh.geometry);
      sectionTimber(mesh,items,parts.get(mesh),range);
    }
    return function update(){
      for(let i=0;i<bindings.length;i++){
        const item=bindings[i],body=item.body;
        const bite=item.cut&&body.notch>0?(body.state==='rooted'?min(1,body.notch):1):0;
        if(body.version===item.version&&bite===item.bite)continue;
        item.version=body.version;
        if(!item.mobile&&(body.state!=='rooted'||bite||body.snag||body.harvest)){
          item.mobile=true;
          const shift=item.geometry.attributes.lodShift;
          shift.array.fill(0,item.start*3,item.end*3);
          shift.addUpdateRange(item.start*3,(item.end-item.start)*3);
          shift.needsUpdate=true;
        }
        if(item.cut)stripLimbs(item);
        if(bite!==item.bite){
          if(!item.chips){
            item.chips=makeShavings(item.a,body.radius,hydro,material);
            add(item.chips,'Beaver shavings',false);
          }
          gnaw(item,bite);
        }
        if(body.state!=='rooted')renderer.pose(item,i+1);
      }
      renderer.flush();
    };
  }
  return {bind,finish};
}

// A pair of pioneers stands over each headwater pond. Keep their meshes
// separate from the permanent forest so their crowns and trunks can grow.
function pioneerCrown(willow,height,seed){
  const b=new Batch(),random=rng(seed),bark=col(willow?0xd4cab6:0xffe6c6);
  b.wood(V(0,-.08,0),V(0,height,0),.095,.014,bark,8,true);
  roots(b,V(),.095,random);
  const limbs=[b.indices.length];
  for(let i=0;i<13;i++){
    const f=i/13,a=i*2.4+random(-.2,.2),span=random(.68,1.04)*(1-.66*f);
    const trunk=V(0,height*(.28+.61*f),0);
    const fork=trunk.clone().add(rad(a,span,span*random(.68,1.08)));
    b.wood(trunk,fork,.034-.018*f,.008,bark,5);
    for(let k=0;k<4;k++){
      const angle=a+random(-1.3,1.3),length=random(.59,1.02);
      const base=fork.clone().lerp(trunk,k*.14);
      const leaf=col(willow?0xc1ebc3:0xf4f5a1,random(.78,1.18)*(.72+.42*f));
      const droop=willow&&k<3;
      b.card(2+k%2,base,rad(angle+PI/2,length*.46),
        rad(angle,length*.53,length*(droop?-.87:.82)),rad(angle,.7,.72),leaf,willow?.099:.062);
    }
    limbs.push(b.indices.length);
  }
  const geo=b.build();
  geo.userData.limbs=limbs;
  return geo;
}

const germination=[.35,.62], fullHeight=.96;
// Evaluate the actual water surface. A graded shelf is preferable to a
// high cut, but a willow can reach through the wet gravel of a deeper rim.
function moistBank(hydro,x,z,established=false){
  if(hydro.depth(x,z)>.004)return 0;
  // Seeds need a dry margin. Once rooted on exposed ground, they can
  // still reach the water when the neighboring surface laps at that rim.
  const minRise=established?-.01:.035;
  let quality=0;
  const y=hydro.ground(x,z);
  for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
    const r2=k*k+j*j;
    if(!r2||r2>9)continue;
    const u=x+k*S,v=z+j*S,d=hydro.depth(u,v);
    if(d<.045)continue;
    const rise=y-hydro.ground(u,v)-d;
    if(rise>minRise&&rise<1.26)
      quality=max(quality,1-.53*abs(rise-.19)-.038*r2);
  }
  return quality;
}

function pioneerSite(hydro,timber,pond,slot){
  let best=0,site=null;
  const side=Math.sign(pond.z)*(slot?-1:1);
  for(let j=-9;j<=9;j++)for(let i=-9;i<=9;i++){
    const x=pond.x+i*S,z=pond.z+j*S;
    // Leave the outlet open and keep clear of the normal digging stance.
    if(i*i+j*j>90 || (i>0&&abs(j)<3) || (i>=4&&j*Math.sign(pond.z)<0))continue;
    const wet=moistBank(hydro,x,z);
    if(!wet)continue;
    const score=wet+.25*(hydro.recoveryAt?.(x,z)||0)+.17*side*Math.sign(j)-.027*abs(i);
    if(score<=best)continue;
    let occupied=false;
    for(const tree of timber.byId.values()){
      if(tree.state==='rooted'&&hypot(tree.a.x-x,tree.a.z-z)<(tree.kind==='stump'?.8:2.08)){
        occupied=true;break;
      }
    }
    if(!occupied){best=score;site={x,z,y:hydro.ground(x,z)};}
  }
  return site;
}

function makePioneers(hydro,timber,material,add,vegetation){
  const trees=new WeakMap(),up=V(0,1,0),direction=V(),retry=new WeakMap();
  function bind(p,index,n){
    const willow=p.slot===0,height=willow?3.77:3.26;
    const mesh=new THREE.Mesh(pioneerCrown(willow,height,4103+index*193+n*79),material);
    add(mesh,willow?'Spring willow':'Spring alder');
    vegetation?.bind(mesh);
    const t=timber.add({id:'spring'+index+'_'+n,kind:'tree',species:willow?'willow':'alder',
      a:[p.x,p.y,p.z],b:[p.x,p.y+height,p.z],radius:.095});
    // The foundation was sampled when the bank was first colonised. A
    // reload after a partial undercut must not reset that reference bed.
    t.sprouted=p.sprouted;
    p.foundation??=t.support.map(v=>v.y);
    t.support.forEach((v,i)=>{v.y=p.foundation[i];});
    const binding={t,mesh,height};
    trees.set(p,binding);
    return binding;
  }
  function sync(p,index,n,growth,pond){
    const {t,mesh,height}=trees.get(p)||bind(p,index,n);
    const rooted=t.state==='rooted'&&p.low==null;
    const ground=hydro.ground(p.x,p.z);
    if(rooted){
      const submerged=!hydro.woodland&&hydro.depth(p.x,p.z)>.1;
      if(ground<p.y-.16||submerged)
        timber.fell(t,V(pond.x-p.x,0,pond.z-p.z),submerged?'Flooded roots':'Undercut roots');
    }
    const alive=rooted&&t.state==='rooted';
    const wet=alive&&!t.snag&&pond.exposed&&moistBank(hydro,p.x,p.z,true)>0;
    if(wet)p.size=max(p.size,.12+.88*THREE.MathUtils.smoothstep(growth,p.start,max(fullHeight,p.start+.12)));
    if(!alive)p.low=min(p.low??1,growth);
    if(t.state==='rooted'){
      const length=height*p.size;
      if(t.length!==length){
        t.length=t.stemLength=length;
        t.radius=.095*p.size;t.b.y=t.a.y+length;
        t.yield=max(1,Math.round(length*1.52+t.radius*36));
        t.version++;
      }
    }
    mesh.position.copy(t.a);
    if(alive)mesh.position.y=ground;
    mesh.quaternion.setFromUnitVectors(up,direction.subVectors(t.b,t.a).normalize());
    mesh.scale.set(p.size*(t.woodScale||1),p.size,p.size*(t.woodScale||1));
    const limbs=mesh.geometry.userData.limbs;
    mesh.geometry.setDrawRange(0,limbs[Math.round((limbs.length-1)*(t.snag?0:1-t.harvest))]);
    if(wet){
      pond.treeCover+=.5*p.size*(1-saturate(t.loss+t.waterStress));
      pond.treeCount++;
    }
  }
  return ()=>{
    for(const [index,pond] of (hydro.tributaries||[]).entries()){
      const growth=pond.bankGrowth||0,sites=pond.pioneers??=[];
      pond.treeCount=pond.treeCover=0;
      const start=germination.slice();
      for(let n=0;n<sites.length;n++){
        const p=sites[n];
        sync(p,index,n,growth,pond);
        // A lost tree remains a moveable timber body. Its replacement
        // needs a fresh recovery period, not merely a high current level.
        start[p.slot]=p.low==null?Infinity:max(germination[p.slot],p.low+.3);
      }
      if(!pond.exposed||growth<min(...start)||timber.age<retry.get(pond))continue;
      for(let slot=0;slot<2;slot++){
        if(growth<start[slot])continue;
        const site=pioneerSite(hydro,timber,pond,slot);
        if(!site){retry.set(pond,timber.age+1);continue;}
        const p={...site,slot,start:start[slot],size:.12,sprouted:hydro.woodland?.elapsed??null};
        sites.push(p);
        sync(p,index,sites.length-1,growth,pond);
      }
    }
  };
}

export function makeForest(scene,hydro,timberSim,light=null) {
  const time={value:0}, wildlifeDepth={value:0}, material=foliageMaterial(time,wildlifeDepth,hydro.climate,null,light);
  const bodies=bindTimber(timberSim,hydro,material,add);
  // Sample the original bed even when loading a previously excavated valley.
  const original=Object.create(hydro);
  original.bed=hydro.original;
  const logged=hydro.logged===true, siteRand=rng(62149);
  if(logged&&hydro.initialWater)original.water=hydro.initialWater;
  const items=[],growing=[],herbs=[];
  const plantDistance={value:0},coverMaterial=foliageMaterial(time,wildlifeDepth,hydro.climate,plantDistance,light);
  const range={value:new THREE.Vector2(20,34)};
  let fullCover=false;
  function setGraphics(preset,samples=1){
    focus.samples=wildlifeDepth.samples=samples;
    plantDistance.value=preset.plantDistance;
    fullCover=preset.fullCover;
    range.value.fromArray(preset.woodRange);
    for(const {mesh,shadows} of herbs)mesh.castShadow=shadows&&preset.plantShadows;
  }
  function add(mesh,name,shadows=true){
    mesh.castShadow=shadows;
    mesh.receiveShadow=true;
    mesh.name=name;scene.add(mesh);
  }
  const nearParts=[],farParts=[],stumpParts=[];
  const [near,far,trunks,clearcut]=makeTrees(original,nearParts,farParts);
  trunks.forEach((tree,i)=>bodies.bind('tree',i,tree.close?near:far,tree));
  const focus={value:0},crowns=foliageMaterial(time,focus,hydro.climate,null,light);
  const fringe=new THREE.Mesh(near,crowns),woods=new THREE.Mesh(far,crowns);
  add(fringe,'Forest fringe');
  add(woods,'Distant woods',false);
  function scatter(geometry,mat,sites,name,shadows,slope=false,herb=null){
    const mesh=new THREE.InstancedMesh(geometry,mat,sites.length);
    const transform=new THREE.Object3D(),up=V(0,1,0),normal=V();
    function place(i,terrain){
      const s=sites[i];
      const afloat=s.motion?.wet;
      transform.position.set(s.x,afloat?s.y-.035*s.sy:s.y+s.offset,s.z);
      if(slope&&!afloat&&!s.held){
        const {x,z}=s;
        normal.set(terrain.ground(x-.2,z)-terrain.ground(x+.2,z),.4,
          terrain.ground(x,z-.2)-terrain.ground(x,z+.2)).normalize();
        transform.quaternion.setFromUnitVectors(up,normal);
        transform.rotateY(s.angle);
      }else transform.rotation.set(0,s.angle,0);
      transform.scale.set(s.sx,s.sy,s.sz);
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      if(terrain!==original)mesh.instanceMatrix.needsUpdate=true;
    }
    for(let i=0;i<sites.length;i++){
      const s=sites[i];
      s.y=original.ground(s.x,s.z);
      place(i,original);
      mesh.setColorAt(i,s.color);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if(herb!==null){
      herbs.push({mesh,shadows});
      light?.vegetation?.bind(mesh,herb===3);
    }
    if(logged&&herb!==null&&sites.length){
      const update=understory(hydro,sites,mesh,herb,siteRand);
      update();growing.push(update);
    }else items.push({sites,mesh,slope});
    add(mesh,name,shadows);
    return {place,mesh};
  }
  const {plants,stones,timber}=cover(logged?original:hydro);
  for(let i=0;i<6;i++){
    const batch=new Batch(), count=i<2?2:3;
    for(let k=0;k<count;k++){
      const a=k*PI/count;
      batch.card(i===5?2+k%2:i+8,V(),rad(a,.5),rad(a+PI/2,.13,1),rad(a+PI/2,.35,1),col(0xffffff),.078);
    }
    const geometry=batch.build();
    scatter(geometry,coverMaterial,plants[i],['Meadow','Grass','Ferns','Bulrushes','Flowers','Scrub'][i],i>=2,false,i);
  }
  const stone=new THREE.IcosahedronGeometry(1,0);
  const rockColor=[],pos=stone.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const c=.7+.21*y+.08*sin(x*3+y*2+z);
    rockColor.push(c,c,c*.97);
    pos.setXYZ(i,x+.14*cos(y*5+z),y*.9+.09*sin(z*7.2),z);
  }
  stone.setAttribute('color',new THREE.Float32BufferAttribute(rockColor,3));
  // Keep rounded, stream-worn normals on the irregular stone geometry.
  const rockMat=new THREE.MeshLambertMaterial({vertexColors:true});
  rockMat.onBeforeCompile=shader=>{
    shader.uniforms.cover={get value(){return hydro.climate?.snowCover||0}};
    shader.fragmentShader='uniform float cover;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.77,.86),cover*smoothstep(.12,.75,up+.19*cover));
    `);
  };
  const {place:setStone,mesh:gravel}=scatter(stone,rockMat,stones,'Gravel',true);
  hydro.boulders=makeBoulders(hydro,stones,pos);
  const rocks=sectionGravel(scene,gravel,stones,range);
  function placeStone(i,terrain){
    setStone(i,terrain);
    rocks.move(i);
    rocks.flush();
  }
  // Stumps and logs share the same rigid transformation path as standing
  // trees. Both remain visible if moved beyond their original patch.
  const decks=[[6,-6,.76,4.2,.19],[5.3,-5,.82,3.8,.21],[-15,-8,2.4,5.6,.25],[-14,9,1.3,4.8,.16],[6,9,1.07,5.2,.33],[-12,-14,.18,4.3,.19]];
  const debris=logged?loggingDebris(timber,clearcut,decks,scatter,material,original):null;
  const sites=debris?.brush??[];
  const place=bankBrush(sites,scatter,material,original);
  const brush=timberSim.brush=makeBrush(hydro,timberSim,sites,place);
  const stumpSites=debris?.stumps??timber;
  const stumpBatch=new Batch(stumpParts),rootRand=rng(8254);
  const stumps=stumpSites.map(({x,z,sx:radius,sy:height,color})=>{
    const a=V(x,original.ground(x,z),z),b=a.clone().add(V(0,height,0));
    const start=stumpBatch.wind.length;
    stumpBatch.wood(a.clone().add(V(0,-.13,0)),b,radius*1.18,radius*.92,color,14,true);
    if(logged){
      // Small splinters of the hinge wood on the far edge of the saw cut.
      const angle=rootRand(0,TAU),count=rootRand()<.68?rootRand(2,6):0;
      for(let j=0;j<count;j++){
        const base=b.clone().add(rad(angle+.18*j,radius*.78,-.01));
        stumpBatch.wood(base,base.clone().add(rad(angle,.02,rootRand(.04,.13))),
          radius*.097,.004,col(0xffe6ae,1.9),3);
      }
    }
    roots(stumpBatch,a,radius,rootRand,true);
    return {start,end:stumpBatch.wind.length,a,b,radius};
  });
  const stumpsMesh=new THREE.Mesh(stumpBatch.build(),material);
  stumpsMesh.frustumCulled=false;
  stumps.forEach((s,i)=>bodies.bind('stump',i,stumpsMesh.geometry,s));
  add(stumpsMesh,'Stumps');
  const logs=new Batch(),downed=[];
  // Loggers hauled away one stem from each double stack, plus one by
  // the lower bend. Keep skid sites clear of stumps even after pickup.
  const hauled=hydro.loggingLayout===2?new Set([7,9,12,14,21,25]):null;
  for(const [index,[x,z,a,l,r]] of decks.entries()){
    if(hauled?.has(index))continue;
    const start=logs.wind.length;
    const p=V(x,original.ground(x,z)+r*.53,z);
    const q=p.clone().add(rad(a,l));
    q.y=original.ground(q.x,q.z)+r*.58;
    const mid=p.clone().lerp(q,.5);
    logs.wood(mid,p,r,r*1.15,col(0xfff1de),11,true);
    logs.wood(mid,q,r,r*.81,col(0xfff2d3),11,true);
    const trimmed=logged&&downed.length>=6;
    for(let j=1;j<=4;j++){
      const t=p.clone().lerp(q,j/5);
      if(trimmed){
        const tip=t.clone().add(rad(a+PI/2*(j%2?1:-1),r*.86,r*(.64+.18*j)));
        logs.wood(t,tip,r*.29,r*.17,col(0xffe2b9),6,true);
      }else logs.wood(t,t.clone().add(rad(a+j*1.63,.37,.27+j*.04)),r*.3,.023,col(0xffffff),5);
    }
    downed.push({start,end:logs.wind.length,a:p,b:q,radius:r});
  }
  const wood=new THREE.Mesh(logs.build(),material);
  wood.frustumCulled=false;
  downed.forEach((s,i)=>bodies.bind('log',i,wood.geometry,s));
  add(wood,'Fallen logs');
  const parts=new Map([[fringe,nearParts],[woods,farParts],[stumpsMesh,stumpParts],[wood,[]]]);
  const updateTimber=bodies.finish([...parts.keys()],parts,range);
  light?.vegetation?.bind(fringe);
  light?.vegetation?.bind(woods);
  const syncSprings=makePioneers(hydro,timberSim,crowns,add,light?.vegetation);
  let last=-1,wide=false;
  return {wildlifeDepth,light,syncSprings,stones,placeStone,setGraphics,pushBrush:brush.pushBrush,brushState:brush.brushState,
    restoreBrush:brush.restoreBrush,update(t,distance=0,surveyHeight=0){
    focus.value=distance;
    wildlifeDepth.value=min(0,distance);
    time.value=t;
    updateTimber();
    // At overview scale each herb spans just a few pixels. Draw one fewer
    // crossed plane per plant, keeping every site, colour and growth update.
    const reduce=!fullCover&&surveyHeight>(wide?48:55);
    if(wide!==reduce){
      wide=reduce;
      for(const {mesh} of herbs){
        const g=mesh.geometry;
        g.setDrawRange(0,g.index.count-(wide?6:0));
      }
    }
    syncSprings();
    if(t-last<.18 && t>=last)return;
    last=t;
    for(const grow of growing)grow();
    for(const {sites,mesh,slope} of items){
      const attr=mesh.instanceMatrix,a=attr.array;
      let dirty=false;
      for(let i=0;i<sites.length;i++){
        const s=sites[i];
        if(s.motion||s.held||s.placed)continue;
        const ground=hydro.ground(s.x,s.z);
        const y=abs(s.y-ground)>(slope?.045:stoneTolerance)?ground-2.8:ground+s.offset;
        if(abs(a[i*16+13]-y)>.006){
          a[i*16+13]=y; dirty=true;
          if(mesh===gravel)rocks.move(i);
        }
      }
      if(dirty)attr.needsUpdate=true;
    }
    rocks.flush();
  }};
}
