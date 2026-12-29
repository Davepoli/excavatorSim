import * as THREE from 'three';
import { channel } from './hydro.js';

const PI = Math.PI, TAU = PI*2;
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
  const map=new THREE.CanvasTexture(atlas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=2;
  cachedAtlas=map; return map;
}

// One indexed geometry for each category. A branch carries an outward facing
// canopy normal, so its lit side doesn't change when viewed from behind.
export class Batch {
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

function makeTrees(hydro) {
  const rand=rng(4043), near=new Batch(),far=new Batch();
  const trunks=[];
  function spruce(p,h,tone) {
    const bark=col(0xffead6,rand(.65,1.35));
    const radius=rand(.125,.184)*h, base=rand(.16,.41), n=70;
    near.wood(p,p.clone().add(V(0,h,0)),h*.015,.023,bark,8);
    for(let i=0;i<8;i++){
      const origin=p.clone().add(V(0,rand(.06,base)*h,0));
      near.wood(origin, origin.clone().add(rad(i*2.39,rand(.41,1.35),rand(-.3,.5))),.052,.008,bark,3);
    }
    for(let i=0;i<n;i++){
      const f=i/n, a=i*2.39996+rand(-.28,.28);
      const b=radius*(1.08-.94*f)*rand(.78,1.41);
      const y=h*(base+(.994-base)*f)+sin(.4*i)*.12;
      const upper=rad(a,b*.98,b*(rand(-.47,.31)+.53*f));
      const origin=p.clone().add(V(0,y,0));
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
  }
  function alder(p,h,tint){
    const bark=col(0xf1eddd,rand(.77,1.62));
    const top=p.clone().add(rad(rand(0,TAU),h*.08,h*.78));
    near.wood(p,top,h*.019,h*.005,bark,8);
    for(let i=0;i<12;i++){
      const a=i*2.4, f=(i+.5)/12;
      const trunk=p.clone().lerp(top,.29+.63*f);
      const fork=trunk.clone().add(rad(a,h*rand(.12,.25)*(1-f*.52),h*rand(.12,.2)));
      near.wood(trunk,fork,h*.007,h*.001,bark,4);
      for(let j=0;j<5;j++){
        const r=a+rand(-1.3,1.3),size=h*rand(.12,.27);
        const origin=fork.clone().add(rad(r,rand(0,size*.38),rand(-.33,.18)*size));
        const rise=rad(r,size*.37,size*.88);
        const side=rad(r+PI/2,size*.58,size*rand(-.24,.24));
        const c=tint.clone().multiplyScalar(rand(.68,1.1)*(.64+.58*f));
        near.card(2+j%2,origin,side,rise,rad(r,.95,.55+f*.42),c,.06);
      }
    }
  }
  // Stagger the edge of the harvest, with younger stands near the bank.
  for(let ix=-19;ix<=19;ix++)for(let iz=-19;iz<=19;iz++){
    const x=ix*2.3+rand(-1,1),z=iz*2.3+rand(-1,1);
    const edge=max(-20-x,x-11,-17-z,z-22);
    const d=abs(x-channel(z));
    if(edge<0 || d<3.1 || rand()<.19)continue;
    const origin=V(x,hydro.ground(x,z)-.23,z);
    const pine=rand()<(.67-.17*sin(x*.32)*cos(z*.2)) && d>5;
    const h=(pine?rand(10.5,20.2):rand(7.7,14))*(edge<2?rand(.59,.98):1)*
      (x< -12 && z>1 && z<19 && x> -24?.69:1);
    const tint=col(pine?0xd6f4f3:0xe5eddb,rand(.73,1.33));
    const close=edge<9 || (edge<20 && rand()<.21);
    const batch=close?near:far, start=batch.wind.length;
    if(close){
      if(pine)spruce(origin,h,tint);
      else alder(origin,h,tint);
    }else{
      const angle=rand(0,TAU);
      for(let i=0;i<2;i++){
        const id=(pine?4:6)+(rand()<.5?1:0);
        far.card(id,origin,rad(angle+PI*i/2,(pine?.21:.35)*h),V(0,h,0),V(-.4,.75,.19),tint,.09);
      }
    }
    trunks.push({x,z,radius:h*(pine?.015:.019),y:origin.y+.23,
      close,start,end:batch.wind.length,shift:0});
  }
  return [near.build(),far.build(),trunks];
}

function cover(hydro) {
  const rand=rng(33586), plants=Array.from({length:6},()=>[]), stones=[], timber=[];
  function plant(id,x,z,h,w,shade=1){
    const color=col(rand()<.43?0xefffb5:0xffe6a3,rand(.7,1.31)*shade);
    plants[id-8].push({x,z,sx:w,sy:h,sz:w,angle:rand(0,TAU),color,offset:-.026});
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
    const x=rand(-20,11),z=rand(-17,22);
    if(abs(x-channel(z))<4.2||hypot(x+6.85,z)<6.33)continue;
    const r=rand(.18,.39);
    timber.push({x,z,sx:r,sz:r,sy:rand(.27,.63),angle:rand(0,TAU),color:col(0xfff3e7,rand(.75,1.28)),offset:0});
  }
  return {plants,stones,timber};
}

export function foliageMaterial(time, focus=null) {
  const mat=new THREE.MeshLambertMaterial({
    map:foliageMap(),vertexColors:true,side:THREE.DoubleSide,alphaTest:.32
  });
  mat.shadowSide=THREE.DoubleSide;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.seconds=time;
    if(focus){
      // Dither only the intervening canopy when orbiting through the woods.
      shader.uniforms.focusDepth=focus;
      shader.vertexShader='varying vec3 viewPoint;\n'+shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nviewPoint=mvPosition.xyz;');
      shader.fragmentShader='uniform float focusDepth; varying vec3 viewPoint;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
        float d=-viewPoint.z;
        float hide=(1.-smoothstep(focusDepth-5.,focusDepth-1.6,d))*(1.-smoothstep(.38,.67,length(viewPoint.xy)/max(1.,d)));
        float dith=fract(dot(floor(gl_FragCoord.xy),vec2(.75487766,.56984029)));
        if(hide>dith)discard;
      `);
    }
    shader.vertexShader='uniform float seconds; attribute float breeze;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vec3 at = position;
      #ifdef USE_INSTANCING
        at = instanceMatrix[3].xyz;
      #endif
      float lean=sin(seconds*2.35+at.x*.9+at.z*.53)+.51*sin(seconds*3.25-at.z*.81);
      transformed.xz+=vec2(.65,.31)*lean*breeze;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  mat.customProgramCacheKey=()=>focus?"treeMask":"foliage";
  return mat;
}

export function makeForest(scene,hydro) {
  const time={value:0}, material=foliageMaterial(time);
  const items=[];
  function add(mesh,name,shadows=true){
    mesh.castShadow=shadows;
    mesh.receiveShadow=true;
    mesh.name=name;scene.add(mesh);
  }
  const [near,far,trunks]=makeTrees(hydro);
  const focus={value:0},crowns=foliageMaterial(time,focus);
  add(new THREE.Mesh(near,crowns),'Forest fringe');
  add(new THREE.Mesh(far,crowns),'Distant woods',false);
  function scatter(geometry,mat,sites,name,shadows){
    const mesh=new THREE.InstancedMesh(geometry,mat,sites.length);
    const transform=new THREE.Object3D();
    for(let i=0;i<sites.length;i++){
      const s=sites[i];
      s.y=hydro.ground(s.x,s.z);
      transform.position.set(s.x,s.y+s.offset,s.z);
      transform.rotation.y=s.angle;
      transform.scale.set(s.sx,s.sy,s.sz);
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,s.color);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    items.push({sites,mesh});add(mesh,name,shadows);
  }
  const {plants,stones,timber}=cover(hydro);
  for(let i=0;i<6;i++){
    const batch=new Batch(), count=i<2?2:3;
    for(let k=0;k<count;k++){
      const a=k*PI/count;
      batch.card(i+8,V(),rad(a,.5),rad(a+PI/2,.13,1),rad(a+PI/2,.35,1),col(0xffffff),.078);
    }
    scatter(batch.build(),material,plants[i],['Meadow','Grass','Ferns','Bulrushes','Flowers','Scrub'][i],i>=2);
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
  scatter(stone,rockMat,stones,'Gravel',true);
  const stump=new Batch();
  stump.wood(V(0,-.35,0),V(0,1,0),1.18,.92,col(0xffffff),14,true);
  for(let j=0;j<6;j++)stump.wood(V(0,.45,0),rad(j*1.04,2,-.18),.42,.21,col(0xffffff),5);
  scatter(stump.build(),material,timber,'Stumps',true);
  const logs=new Batch(),downed=[];
  for(const [x,z,a,l,r] of [[6,-6,.76,4.2,.19],[5.3,-5,.82,3.8,.21],[-15,-8,2.4,5.6,.25],[-14,9,1.3,4.8,.16],[6,9,1.07,5.2,.33],[-12,-14,.18,4.3,.19]]){
    const start=logs.wind.length;
    const p=V(x,hydro.ground(x,z)+r*.53,z);
    const q=p.clone().add(rad(a,l));
    q.y=hydro.ground(q.x,q.z)+r*.58;
    const mid=p.clone().lerp(q,.5);
    logs.wood(mid,p,r,r*1.15,col(0xfff1de),11,true);
    logs.wood(mid,q,r,r*.81,col(0xfff2d3),11,true);
    for(let j=1;j<=4;j++){
      const t=p.clone().lerp(q,j/5);
      logs.wood(t,t.clone().add(rad(a+j*1.63,.37,.27+j*.04)),r*.3,.023,col(0xffffff),5);
    }
    const supports=[p,mid,q].map(({x,z})=>({x,z,y:hydro.ground(x,z)}));
    downed.push({start,end:logs.wind.length,shift:0,supports});
  }
  const wood=logs.build();
  add(new THREE.Mesh(wood,material),'Fallen logs');
  function shiftGeometry(geometry,item,delta){
    if(abs(delta-item.shift)<.014)return;
    const pos=geometry.attributes.position;
    for(let i=item.start;i<item.end;i++)pos.array[3*i+1]+=delta-item.shift;
    pos.addUpdateRange(item.start*3,(item.end-item.start)*3);
    pos.needsUpdate=true;
    item.shift=delta;
  }
  function blocked(x,z){
    for(const tree of trunks){
      const dx=x-tree.x,dz=z-tree.z,r=tree.radius+1.33;
      if(dx*dx+dz*dz<r*r)return true;
    }
    return false;
  }
  let last=-1;
  return {blocked,update(t,distance=0){
    focus.value=distance;
    time.value=t;
    if(t-last<.18 && t>=last)return;
    last=t;
    // Keep roots in contact as a bank slumps. Downed logs rest on the
    // highest remaining support until the soil beneath them is excavated.
    for(const tree of trunks)
      shiftGeometry(tree.close?near:far,tree,hydro.ground(tree.x,tree.z)-tree.y);
    for(const log of downed)
      shiftGeometry(wood,log,max(...log.supports.map(s=>hydro.ground(s.x,s.z)-s.y)));
    for(const {sites,mesh} of items){
      const attr=mesh.instanceMatrix,a=attr.array;
      let dirty=false;
      for(let i=0;i<sites.length;i++){
        const s=sites[i], ground=hydro.ground(s.x,s.z);
        const y=abs(s.y-ground)>.13?ground-2.8:ground+s.offset;
        if(abs(a[i*16+13]-y)>.006){
          a[i*16+13]=y; dirty=true;
        }
      }
      if(dirty)attr.needsUpdate=true;
    }
  }};
}
