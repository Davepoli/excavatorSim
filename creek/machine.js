import * as T from 'three';
import { makeBucketContents } from './bucketContents.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const v = (x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const up = v(0,1,0), tau=Math.PI*2;
const gold=0xffb610, trim=0xe99105, dark=0x202327, black=0x11151a,
      iron=0x474748, silver=0x99a3a5, edge=0x6a6964, pin=0x777d7e;
const group=(parent,x=0,y=0,z=0)=>{
  const o=new T.Group();
  o.position.set(x,y,z);
  if(parent)parent.add(o);
  return o;
};

function geometryBuilder(){
  // Bake each rigid subassembly into one vertex-coloured mesh.
  const parts=[];
  function add(g,color){
    if(g.index)g=g.toNonIndexed();
    const p=g.attributes.position;
    const c=new T.Color(color);
    const colors=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++)c.toArray(colors,3*i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  function box(x,y,z,w,h,d,c,r=0,tilt=0){
    const g=r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d);
    if(tilt)g.rotateZ(tilt);
    add(g.translate(x,y,z),c);
  }
  function cyl(a,b,r,c,segments=12,r2=r){
    const A=v(...a),B=v(...b),dir=B.clone().sub(A),mid=A.lerp(B,.5);
    const g=new T.CylinderGeometry(r2,r,dir.length(),segments,1);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
    add(g.translate(mid.x,mid.y,mid.z),c);
  }
  function axle(x,y,z,r,d,c,n=18){cyl([x,y,z-d/2],[x,y,z+d/2],r,c,n)}
  function tube(path,r,c,n=14){
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(a=>v(...a))),n,r,6,false),c);
  }
  function poly(points,z,d,c,bevel=.012,flat=false){
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
    const g=new T.ExtrudeGeometry(shape,{depth:d-bevel*2,bevelEnabled:bevel>0,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel});
    g.translate(0,0,-d/2+bevel+z);
    if(flat)g.rotateX(Math.PI/2);
    add(g,c);
  }
  function bake(){
    const out=mergeGeometries(parts,false);
    parts.forEach(g=>g.dispose());
    parts.length=0;
    return out;
  }
  return {add,box,cyl,axle,tube,poly,bake};
}

function paint(){
  const m=new T.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.62});
  let seed=3330;
  const data=new Uint8Array(256*256);
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const noise=new T.DataTexture(data,256,256,T.RedFormat);
  noise.generateMipmaps=true;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.needsUpdate=true;
  // Object-space grain and paint wear remain attached to moving parts.
  m.onBeforeCompile=shader=>{
    shader.uniforms.machineWear={value:noise};
    shader.vertexShader='varying vec3 machineP;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      machineP = position;
      #ifdef USE_INSTANCING
      machineP.x+=float(gl_InstanceID)*.21;
      #endif
    `);
    shader.fragmentShader='uniform sampler2D machineWear; varying vec3 machineP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvWear=machineP.xy+machineP.z*vec2(-.83,.78);
      float film=texture2D(machineWear,uvWear*.024).r;
      float grit=texture2D(machineWear,uvWear*.102).r;
      float stipple=texture2D(machineWear,uvWear*.41).r;
      float dust=film*.24+grit*.29+stipple*.47;
      float painted=smoothstep(.22,.48,diffuseColor.r);
      float dirt=smoothstep(.43,.75,dust+grit*.084)*mix(.19,1.,smoothstep(.01,.061,diffuseColor.r));
      float chip=smoothstep(.75,.83,dust);
      diffuseColor.rgb*=1.+(dust-.5)*mix(1.02,.37,painted);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.073,.046,.026),dirt*mix(.52,.131,painted));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.121,.072,.041),chip*mix(.19,.78,painted));
    `);
  };
  return m;
}

// Screen-printed fleet markings. Small lettering is rasterised once at startup.
function makeMarks(compact){
  if(typeof document==='undefined')return ()=>{};
  const canv=document.createElement('canvas');
  canv.width=1024;canv.height=512;
  const g=canv.getContext('2d');
  if(!g)return ()=>{};
  g.fillStyle='#171b1e';
  g.fillRect(0,0,1024,512);
  g.fillStyle='#fbfbf4';g.font='900 260px Arial, sans-serif';g.textAlign='center';
  g.fillText('CAT',256,224,492);
  g.fillStyle='#ffb510';g.beginPath();g.moveTo(132,249);g.lineTo(256,164);g.lineTo(382,249);g.closePath();g.fill();
  g.fillStyle='#f9faf8';g.font='bold 165px Arial, sans-serif';g.fillText(compact?'308':'330F',768,185,470);
  g.fillStyle='#e84023';g.fillRect(535,211,451,16);
  g.fillStyle='#ffce20';g.fillRect(0,256,512,256);
  g.fillStyle='#191919';g.beginPath();g.moveTo(26,466);g.lineTo(109,297);g.lineTo(196,466);g.closePath();g.fill();
  g.fillStyle='#ffc81a';g.font='bold 110px Arial';g.fillText('!',111,448);
  g.fillStyle='#191919';for(let i=0;i<5;i++)g.fillRect(215,309+i*32,263-(i%3)*26,13);
  g.fillStyle='#182328';g.fillRect(512,256,512,256);
  g.fillStyle='#f0ab16';g.fillRect(512,256,512,36);
  for(let i=0;i<3;i++){
    const x=615+i*151;
    g.strokeStyle=i===0?'#62c598':'#c4dfec';g.lineWidth=12;
    g.beginPath();g.ellipse(x,384,57,38,0,Math.PI*.78,Math.PI*2.15);g.stroke();
    g.strokeStyle='#ffae18';g.lineWidth=6;
    g.beginPath();g.moveTo(x,384);g.lineTo(x-31+i*25,355);g.stroke();
    g.fillStyle='#93b8c2';g.fillRect(x-53,443,106,12);
  }
  const texture=new T.CanvasTexture(canv);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const mat=new T.MeshStandardMaterial({map:texture,roughness:.52});
  const grouped=new Map();
  return (parent,id=0,x=0,y=0,z=0,w=1,h=.5,ry=0,rz=0)=>{
    if(!parent){
      for(const [owner,parts] of grouped){
        const m=new T.Mesh(mergeGeometries(parts,false),mat);
        owner.add(m);
      }
      return;
    }
    const p=new T.PlaneGeometry(w,h),a=p.attributes.uv;
    for(let j=0;j<a.count;j++)a.setXY(j,(a.getX(j)*.985+.0075+id%2)/2,(a.getY(j)*.985+.0075+(id<2?1:0))/2);
    p.rotateY(ry);p.rotateZ(rz);p.translate(x,y,z);
    if(!grouped.has(parent))grouped.set(parent,[]);
    grouped.get(parent).push(p);
  };
}

export function makeMachine(compact=false){
  const root=group(), house=group(root), boom=group(house,.9,1.85,-.35),
        stick=group(boom,5.95,0), bucket=group(stick,3.15,0),tip=group(bucket,1.55,0);
  // The boom chain is modelled in its own coordinates. Scale it once, at
  // the carrier, so every articulated pin and the real cutting edge agree.
  const scale=compact?.635:1;
  root.scale.setScalar(scale);
  if(compact)bucket.scale.z=.85;
  root.name=compact?'308 compact crawler':'330F crawler';
  boom.rotation.z=.65;stick.rotation.z=-1.85;bucket.rotation.z=-.7;
  const mark=makeMarks(compact),enamel=paint();
  const {add,box,cyl,axle,tube,poly,bake}=geometryBuilder();
  function commit(node,material=enamel){
    const obj=new T.Mesh(bake(),material);
    obj.castShadow=obj.receiveShadow=true;
    node.add(obj);
    return obj;
  }
  // Chain paths are stadium curves parametrised in metres. The shoes move
  // independently on either side under differential steering.
  const rTrack=.485, halfTrack=1.86, trackZ=compact?1.422:1.245, trackY=.552;
  const circumference=4*halfTrack+tau*rTrack, count=compact?46:54, gap=circumference/count;
  const chassis=0x303033, tyre=0x292827;
  box(0,.69,0,2.4,.51,2.0,chassis,.05);
  for(const s of [-1,1]){
    const z=trackZ*s;
    for(const x of [-1.1,1.1])box(x,.62,s*.81,1.06,.39,1.06,chassis,.02);
    poly([[-1.88,.5],[-1.72,.69],[-1.34,.775],[1.24,.775],[1.85,.56],[1.65,.35],[-1.5,.35]],z,.32,chassis);
    box(0,.42,z,3.04,.23,.36,dark,.018);
    box(0,.614,z+.188*s,2.95,.117,.05,iron);
    for(let i=-3;i<=3;i++){
      const x=i*.413;
      axle(x,.293,z,.197,.409,tyre);
      axle(x,.293,z+s*.213,.12,.038,iron);
      axle(x,.293,z+s*.24,.069,.021,dark,8);
      box(x,.481,z+s*.22,.144,.127,.067,iron);
    }
    for(const x of [-.93,.93])axle(x,.862,z,.138,.18,iron);
    for(const side of [-1,1]){
      const x=halfTrack*side;
      axle(x,trackY,z,.425,.32,tyre,32);
      axle(x,trackY,z,.379,.39,iron,32);
      axle(x,trackY,z+s*.198,.337,.035,chassis,28);
      axle(x,trackY,z+s*.22,side<0?.29:.193,.07,edge,24);
      axle(x,trackY,z+s*.26,side<0?.24:.127,.07,iron,24);
      axle(x,trackY,z+s*.30,.081,.013,dark,12);
      for(let j=0;j<10;j++){
        const a=tau*j/10,rad=side<0?.209:.161;
        axle(x+Math.cos(a)*rad,trackY+Math.sin(a)*rad,z+.302*s,.018,.024,pin,6);
      }
    }
    for(const x of [-1.16,0,1.16]){
      box(x,.83,z,.275,.066,.36,edge);
      box(x,.755,z,.193,.18,.31,dark);
    }
  }
  cyl([0,.916,0],[0,1.076,0],.981,iron,48);
  cyl([0,1.05,0],[0,1.145,0],1.037,dark,48);
  cyl([0,1.104,0],[0,1.19,0],1.045,edge,48);
  if(compact){
    // Chassis clevises for both blade arms and the central lift cylinder.
    for(const s of [-1,1]){
      poly([[.361,.699],[.398,.443],[.62,.347],[.787,.46],[.838,.693]],s*.682,.07,iron);
      poly([[.924,.659],[1.142,.671],[1.26,.873],[1.171,1.002],[.925,.961]],s*.175,.065,iron);
    }
  }
  commit(root);

  function makeBlade(){
    const px=.616,py=.489,arm=group(root,px,py);
    arm.name='Blade lift arms';
    const edgeX=3.012,edgeY=.194,halfWidth=1.842;
    const pinX=2.579,pinY=.671;
    // The replaceable steel strip ends in a sharp full-width cutting
    // edge. Its two lower vertices are also the soil-contact markers.
    const face=[[2.86,1.075],[2.77,.742],[2.791,.533],[2.952,.316]];
    poly([[2.81,.32],[2.685,.51],[2.66,.745],[2.75,1.075],...face],0,3.65,gold,.021);
    box(2.751,1.076,0,.172,.074,3.69,trim,.012);
    poly([[2.748,.428],[2.872,.428],[edgeX,edgeY],[2.89,.23]],0,2*halfWidth,0x64645f,0);
    box(2.604,.703,0,.17,.19,3.47,trim,.023);
    for(let i=-6;i<=6;i++)cyl([2.911,.32,i*.271],[2.966,.353,i*.271],.032,pin,6);
    for(const s of [-1,1]){
      const z=s*.826;
      poly([[.43,.49],[.68,.64],[2.27,.64],[2.62,.75],[2.731,.44],[2.47,.424],[.65,.376]],z,.206,dark);
      poly([[2.285,.52],[2.55,.94],[2.72,.996],[2.648,.484]],z,.14,gold);
      axle(px,py,z,.139,.32,iron);axle(px,py,z,.073,.36,pin);
      axle(2.51,.588,z,.124,.31,trim);axle(2.51,.588,z,.065,.336,pin);
      poly([[2.798,.38],[2.419,.595],[2.665,1.02],[2.782,1.036]],s*1.78,.07,gold);
      box(2.812,1.112,s*1.709,.07,.07,.13,0xe85216,.009);
      poly([[2.443,.651],[2.525,.811],[2.704,.84],[2.71,.507],[2.525,.55]],s*.121,.063,gold);
    }
    axle(pinX,pinY,0,.104,.298,iron);
    axle(pinX,pinY,0,.066,.345,pin);
    commit(arm).geometry.translate(-px,-py,0);
    const lift=ram(root,1.101,.873,0,1.03,.118,true);
    const dx=edgeX-px,dy=edgeY-py,radius=Math.hypot(dx,dy),neutral=Math.atan2(dy,dx);
    const left=group(arm,dx,dy,-halfWidth),right=group(arm,dx,dy,halfWidth);
    function setHeight(height){
      // Invert the circular arc of the edge in the carrier's ground plane.
      const y=T.MathUtils.clamp(height,-.16,.25)/scale;
      const angle=Math.asin((y-py)/radius)-neutral;
      const c=Math.cos(angle),s=Math.sin(angle);
      arm.rotation.z=angle;
      lift(px+(pinX-px)*c-(pinY-py)*s,py+(pinX-px)*s+(pinY-py)*c);
    }
    setHeight(.24);
    // Front profile in the moving arms' coordinates, down to the steel lip.
    const profile=[...face,[edgeX,edgeY]].map(([x,y])=>v(x-px,y-py,0));
    return {left,right,profile,setHeight,width:2*halfWidth*scale};
  }

  if(compact){
    // Continuous rubber belts with moulded, staggered traction blocks.
    box(0,-.016,0,gap*1.04,.082,.668,0x202126);
    for(const side of [-1,1]){
      box(side*.039,.043,side*.174,.108,.073,.286,0x353639,.009);
      box(side*.082,.033,side*.053,.065,.061,.113,0x303134,.009);
      box(0,-.07,side*.182,.119,.067,.083,iron);
    }
  }else{
    box(0,0,0,gap*.942,.072,.655,0x514b44);
    for(let i=-1;i<=1;i++)box(i*.066,.043,0,.027,.039,.65,i?0x665f55:0x797065);
    for(const z of [-.17,.17]){
      box(0,-.055,z,gap*.96,.094,.084,0x3e3934);
      axle(gap/2,-.051,z,.048,.118,0x564f45,8);
    }
  }
  const shoes=new T.InstancedMesh(bake(),enamel,2*count);
  shoes.name=compact?'Rubber tracks':'Steel tracks';
  shoes.castShadow=shoes.receiveShadow=true;
  shoes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(shoes);
  const mat4=new T.Matrix4();
  function tracks(travel,turn){
    for(let n=0;n<2*count;n++){
      const side=n<count?1:-1,z=side*trackZ;
      let d=T.MathUtils.euclideanModulo(n*gap+travel/scale+turn*z,circumference);
      let x,y,beta;
      if(d<2*halfTrack){
        x=d-halfTrack;y=rTrack;beta=0;
      }else if(d<2*halfTrack+Math.PI*rTrack){
        beta=(2*halfTrack-d)/rTrack;
        x=halfTrack-rTrack*Math.sin(beta);y=rTrack*Math.cos(beta);
      }else if(d<4*halfTrack+Math.PI*rTrack){
        beta=-Math.PI;x=3*halfTrack+Math.PI*rTrack-d;y=-rTrack;
      }else{
        beta=(circumference-d)/rTrack;
        x=-halfTrack-rTrack*Math.sin(beta);y=rTrack*Math.cos(beta);
      }
      mat4.makeRotationZ(beta).setPosition(x,trackY+y,z);
      shoes.setMatrixAt(n,mat4);
    }
    shoes.instanceMatrix.needsUpdate=true;
  }
  // Rotating deck and rear counterweight.
  function deck(points,height,thickness,color,bevel=.012){
    poly(points,-height,thickness,color,bevel,true);
  }
  if(compact){
    // Short tail, wrap-around ballast, side service doors and a low
    // transverse engine pack. The full-height cab overhangs its left side.
    const plan=[[-2.15,-.57],[-1.88,-1.18],[-1.2,-1.6],[1.566,-1.6],
      [1.971,-1.22],[1.971,1.43],[1.71,1.664],[-1.08,1.664],[-1.83,1.19],[-2.15,.59]];
    deck(plan,1.325,.31,dark,.027);
    deck(plan,1.48,.078,trim);
    const ballast=[[-2.145,-.6],[-1.89,-1.18],[-1.284,-1.62],[-.275,-1.62],
      [-.275,1.68],[-1.124,1.68],[-1.816,1.234],[-2.145,.59]];
    deck(ballast,1.946,1.03,gold,.058);
    deck(ballast,1.568,.194,trim,.038);
    deck(ballast,2.4,.175,black,.038);
    const hood=[[-2.041,-.55],[-1.774,-1.096],[-1.161,-1.558],[-.3,-1.558],
      [-.3,1.625],[-1.13,1.625],[-1.762,1.154],[-2.041,.58]];
    deck(hood,2.55,.18,gold,.045);
    box(-2.194,2.071,0,.052,.596,1.155,black,.024);
    mark(house,0,-2.224,2.071,0,1.097,.54,-Math.PI/2);
    for(const s of [-1,1]){
      const z=s>0?1.739:-1.679;
      box(-.694,2.082,z,.775,.535,.026,dark,.012);
      mark(house,1,-.694,2.08,z+s*.018,.729,.349,s<0?Math.PI:0);
      box(-.703,1.724,z,.235,.047,.05,iron,.01);
      box(-2.207,1.661,s*.475,.036,.138,.169,black,.009);
      box(-2.229,1.68,s*.475,.027,.077,.131,0xe9311a,.007);
      for(let j=0;j<6;j++){
        const slat=new T.BoxGeometry(.046,.45,.026);
        slat.rotateY(-s*.565);
        slat.translate(-1.68+j*.079,2.07,s*((s>0?1.402:1.393)+j*.051));
        add(slat,iron);
      }
    }
    box(-1.073,2.653,0,1.052,.098,2.03,black,.047);
    for(let i=0;i<12;i++)box(-1.529+i*.081,2.71,0,.038,.018,1.879,iron);
    cyl([-1.17,2.626,-1.267],[-1.17,2.852,-1.267],.152,dark);
    tube([[-1.17,2.79,-1.267],[-1.17,2.966,-1.267],[-1.244,3.027,-1.267],[-1.398,3.046,-1.267]],.078,black);
    box(.722,1.948,-1.146,1.943,.891,.922,gold,.09);
    box(.722,2.403,-1.146,1.875,.082,.85,iron,.019);
    box(.348,1.994,-1.613,1.008,.582,.042,dark,.012);
    mark(house,0,.348,1.98,-1.636,.95,.45,Math.PI);
    for(let i=0;i<7;i++)box(1.285,1.751+i*.081,-1.607,.567,.039,.037,black,.008);
    box(1.708,2.154,-1.281,.097,.238,.347,dark,.024);
    box(1.761,2.154,-1.281,.033,.164,.277,0xffefd5,.013);
    tube([[-.072,2.33,-1.486],[-.072,2.831,-1.486],[.014,2.927,-1.486],
      [.891,2.927,-1.486],[.963,2.831,-1.486],[.963,2.379,-1.486]],.032,dark);
    box(.49,1.564,-.02,1.622,.171,1.424,trim,.014);
    mark(house,2,1.68,1.763,-1.29,.214,.102,Math.PI/2);
    commit(house);
  }else{
    const plan=[[-2.97,-.84],[-2.75,-1.23],[-2.4,-1.435],[1.87,-1.435],[2,-1.29],[2,1.30],[1.87,1.435],[-2.4,1.435],[-2.75,1.23],[-2.97,.84]];
    deck(plan,1.32,.30,dark,.026);
    deck(plan,1.468,.093,trim);
    const rear=[[-1.88,-1.453],[-2.39,-1.453],[-2.61,-1.405],[-2.81,-1.298],[-2.98,-1.06],[-3.063,-.76],[-3.063,.76],[-2.98,1.06],[-2.81,1.298],[-2.61,1.405],[-2.39,1.453],[-1.88,1.453]];
    deck(rear,1.91,1.18,gold,.045);
    deck(rear,1.45,.12,black,.052);
    deck(rear,2.526,.12,iron,.039);
    box(-3.115,2.08,0,.033,.60,1.21,dark,.012);
    mark(house,0,-3.134,2.08,0,1.16,.581,-Math.PI/2);
    for(const s of [-1,1]){
      box(-3.105,1.64,.563*s,.049,.112,.233,black,.013);
      box(-3.134,1.645,.563*s,.016,.077,.19,0xe6391c,.005);
      mark(house,2,-2.337,1.67,s*1.508,.197,.09,s>0?0:Math.PI);
    }
    box(-.867,1.982,0,2.1,1.046,2.818,dark,.05);
    box(-.975,2.526,-.029,1.911,.158,2.767,gold,.045);
    box(-1.22,2.636,-.293,1.298,.162,1.716,iron,.056);
    box(-1.22,2.72,-.23,1.211,.06,1.357,dark,.023);
    for(let i=0;i<17;i++)box(-1.74+i*.065,2.756,-.234,.032,.019,1.279,iron);
    for(const s of [-1,1]){
      const z=1.417*s;
      box(-1.41,1.98,z,.947,1.035,.069,gold,.031);
      box(-.426,1.98,z,.981,1.035,.069,gold,.031);
      box(-.431,2.15,1.462*s,.933,.551,.028,dark,.012);
      for(let i=0;i<8;i++)box(-.43,1.937+i*.063,1.479*s,.826,.027,.021,edge);
      box(-1.401,2.15,1.457*s,.923,.551,.039,dark,.003);
      mark(house,1,-1.401,2.15,1.481*s,.89,.41,s>0?0:Math.PI);
      for(const x of [-1.742,-.109]){
        box(x,1.715,1.457*s,.12,.143,.029,dark,.013);
        box(x,1.739,1.477*s,.072,.022,.026,silver);
      }
      for(const x of [-1.038,-.817])for(const y of [1.667,2.41])axle(x,y,1.458*s,.023,.036,iron,8);
    }
    box(1.001,1.925,-1.033,1.803,.906,.781,gold,.042);
    box(1.001,2.371,-1.033,1.791,.072,.725,dark,.02);
    for(let j=0;j<7;j++)box(1.001,2.413,-1.295+.084*j,1.71,.018,.021,iron);
    box(1.49,1.909,-1.43,.611,.68,.039,trim,.014);
    for(let j=0;j<6;j++)box(1.49,2.113-.085*j,-1.454,.5,.031,.023,black);
    box(.547,1.968,-1.424,.873,.413,.041,black,.008);
    mark(house,0,.547,1.968,-1.454,.838,.397,Math.PI);
    // High-pressure pump, intake and exhaust.
    cyl([-1.74,2.595,-1.119],[-1.74,2.86,-1.119],.148,dark,16);
    cyl([-1.74,2.85,-1.119],[-1.74,3.051,-1.119],.089,iron,16);
    tube([[-1.74,2.89,-1.119],[-1.74,3.103,-1.119],[-1.815,3.211,-1.119],[-1.991,3.23,-1.119]],.094,dark,9);
    cyl([-1.996,3.23,-1.119],[-1.975,3.229,-1.119],.073,0x080908);
    cyl([-.69,2.531,.812],[-.69,2.944,.812],.123,black);
    cyl([-.69,2.9,.812],[-.69,2.976,.812],.19,iron,18,.152);
    cyl([-1.636,2.546,.91],[-1.636,2.662,.91],.159,gold,16);
    for(const x of [-1.73,-.84]){
      tube([[x,2.54,1.187],[x,2.72,1.187],[x+.053,2.763,1.187],[x+.279,2.763,1.187],[x+.33,2.72,1.187],[x+.33,2.54,1.187]],.02,dark);
    }
    tube([[-.536,2.411,-1.348],[-.536,3.029,-1.348],[-.446,3.151,-1.348],[.48,3.151,-1.348],[.62,3.015,-1.348],[.62,2.379,-1.348]],.026,dark,18);
    cyl([-.526,2.82,-1.348],[.62,2.82,-1.348],.019,dark,8);
  }
  const cabin=compact?group(house,-.31,-.625,-.015):house;
  if(compact)cabin.scale.set(1.15,1.36,1.19);
  const cabEye=v(1.094,2.8,.89);
  if(compact)cabEye.multiply(cabin.scale).add(cabin.position);
  // Cab sill, reinforced frame, monitor and adjustable seat.
  box(1.018,1.538,.901,1.917,.201,1.129,dark,.035);
  box(.999,1.528,1.47,1.841,.1,.036,gold);
  box(.969,1.372,1.56,1.825,.099,.302,iron,.023);
  for(let i=0;i<22;i++)box(.166+.076*i,1.423,1.561,.024,.021,.235,edge);
  const cabFrame=[[.103,1.594],[.103,3.119],[.199,3.319],[.398,3.36],[1.63,3.36],[1.942,2.283],[1.974,1.597]];
  poly([[.096,1.563],[.096,3.149],[.207,3.326],[.36,3.35],[.37,1.556]],.891,1.078,dark);
  poly([[.21,3.279],[.424,3.365],[1.642,3.365],[1.682,3.261]],.88,1.084,black,.016);
  box(.99,3.383,.888,1.408,.05,1.061,iron,.024);
  box(1.08,3.419,.869,.872,.034,.72,black,.014);
  box(1.08,3.439,.869,.779,.018,.614,0x294654);
  for(const z of [.363,1.417]){
    for(let i=0;i<cabFrame.length-1;i++)cyl([...cabFrame[i],z],[...cabFrame[i+1],z],.052,dark,8);
    box(.802,2.449,z,.056,1.685,.076,black);
    box(.433,2.449,z,.051,1.685,.067,black);
    box(.971,2.143,z,1.897,.059,.059,dark);
    box(.86,1.87,z,1.683,.045,.066,dark);
    box(.623,1.72,z,.571,.214,.057,black,.018);
  }
  for(const y of [1.6,2.135,3.301])axle(y<2.8?1.967:1.647,y,.889,y===2.135?.023:.038,1.05,dark,8);
  box(1.126,1.753,.839,.642,.278,.556,black,.068);
  box(1.102,1.907,.898,.636,.161,.625,iron,.071);
  box(.817,2.211,.898,.142,.688,.622,0x394147,.061,.14);
  box(.787,2.625,.898,.137,.239,.373,0x485258,.054);
  for(const z of [.565,1.194]){
    box(1.123,1.973,z,.63,.24,.14,dark,.046);
    box(1.024,2.122,z,.357,.103,.155,iron,.042);
    cyl([1.326,2.047,z],[1.357,2.291,z],.024,black);
    box(1.364,2.311,z,.072,.134,.078,dark,.03,-.179);
    cyl([1.63,1.61,z],[1.577,1.921,z],.023,iron);
  }
  box(1.715,2.236,.539,.095,.271,.237,dark,.015,-.17);
  box(1.664,2.237,.539,.016,.194,.181,0x14252a,0,-.17);
  mark(cabin,3,1.654,2.237,.539,.178,.13,-Math.PI/2,-.17);
  tube([[.878,2.187,1.459],[.878,2.187,1.509],[1.021,2.187,1.509],[1.021,2.187,1.459]],.018,black,8);
  tube([[1.708,2.037,1.473],[1.708,2.037,1.573],[1.738,1.65,1.573],[1.738,1.65,1.462]],.024,dark);
  cyl([1.971,2.164,1.187],[1.767,2.947,1.30],.009,black,6);
  cyl([1.856,2.634,1.30],[1.678,3.239,1.30],.011,dark,6);
  tube([[.35,3.293,1.426],[.35,3.24,1.677],[.43,3.028,1.763]],.024,dark);
  box(.429,2.997,1.762,.077,.391,.211,black,.037);
  box(.472,2.997,1.762,.021,.344,.172,0xa1adad,.009);
  for(const z of compact?[.492,1.264]:[.492,1.264,-1.231]){
    const y=z>0?3.356:1.703,x=z>0?1.691:1.931;
    box(x,y,z,.139,.128,.194,dark,.025);
    box(x+.067,y,z,.026,.097,.159,0xefe9ce,.009);
  }
  cyl([.363,3.365,.539],[.363,3.48,.539],.077,dark);
  cyl([.363,3.459,.539],[.363,3.599,.539],.068,0xff7900,16,.053);
  cyl([.247,3.34,1.172],[.149,3.978,1.176],.009,black,6,.004);

  if(compact){
    box(.996,3.423,.887,1.523,.084,1.146,gold,.028);
    for(const z of [.584,1.174]){
      box(1.702,3.391,z,.122,.109,.203,black,.014);
      box(1.765,3.391,z,.014,.077,.173,0xe6f8ff);
    }
    tube([[.472,2.844,1.474],[.493,2.844,1.515],[.602,2.844,1.515],[.602,2.844,1.474]],.019,gold);
    commit(cabin);
  }
  // Structural cheeks bolted to the slew ring.
  for(const z of [-.643,-.06]){
    poly([[-.036,1.449],[.008,1.747],[.78,2.053],[.997,2.021],[1.584,1.642],[1.56,1.456]],z,.093,gold);
    axle(.9,1.85,z,.163,.178,trim);
    axle(.9,1.85,z,.107,.194,dark);
    axle(.9,1.85,z,.087,.211,pin);
  }
  commit(house);

  for(const z of [.362,1.418]){
    poly([[.349,1.621],[.349,3.286],[1.615,3.286],[1.915,2.265],[1.94,1.621]],z,.014,0x527581,0);
  }
  box(1.947,1.932,.889,.014,.67,1.037,0x658893);
  box(1.798,2.782,.889,.015,1.074,1.036,0x658893,0,.278);
  const glass=commit(cabin,new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.48,metalness:.25,roughness:.16,depthWrite:false}));
  glass.castShadow=false;
  glass.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 ray=normalize(vViewPosition);
      vec3 reflected=inverseTransformDirection(reflect(-ray,normal),viewMatrix);
      float grazing=pow(1.-clamp(dot(ray,normal),0.,1.),3.);
      float outside=smoothstep(1.25,2.2,length(vViewPosition));
      outgoingLight+=vec3(.26,.41,.52)*smoothstep(-.075,.59,reflected.y)*(.63+grazing);
      diffuseColor.a=mix(.055,.48+.32*grazing,outside);
      #include <opaque_fragment>
    `);
  };
  // Fabricated boom, flanges and hydraulic hard lines.
  function bearing(x,y,outer,width){
    axle(x,y,0,outer,width,trim,22);
    axle(x,y,0,outer*.73,width+.026,iron,22);
    axle(x,y,0,outer*.52,width+.047,pin,18);
    axle(x,y,0,outer*.27,width+.057,dark,8);
  }
  const mainArm=[[-.158,-.03],[-.098,.124],[.244,.388],[1.83,1.25],[2.217,1.333],[2.538,1.287],
    [5.669,.292],[6.02,.148],[6.098,.01],[6.022,-.131],[5.827,-.163],[4.997,-.034],[2.526,.535],[2.132,.526],[.376,-.092],[.038,-.163]];
  poly(mainArm,0,.465,gold,.021);
  for(const s of [-1,1]){
    poly([[.032,-.122],[.275,-.059],[2.108,.557],[2.532,.571],[5.414,-.071],[5.672,-.105],[2.58,.613],[2.12,.599]],.243*s,.021,trim,0);
    poly([[2.019,.551],[2.214,.865],[2.574,.889],[2.795,.617],[2.595,.462],[2.302,.44]],.25*s,.045,trim);
    poly([[5.225,.38],[5.878,.117],[6.021,.028],[5.931,-.119],[5.439,-.063]],.251*s,.056,gold);
    mark(boom,0,3.825,.572,.257*s,1.006,.488,s>0?0:Math.PI,-.269);
    mark(boom,2,1.015,.484,.257*s,.297,.148,s>0?0:Math.PI,.41);
    for(let i=0;i<2;i++){
      const z=s*(.158+i*.06);
      tube([[.216,.348,z],[1.815,1.318+i*.054,z],[2.2,1.435+i*.054,z],[2.67,1.343+i*.054,z],[5.32,.499+i*.056,z],[5.721,.401+i*.07,z]],.022,black,27);
      for(const x of [3.126,4.572,5.165])box(x,1.215-(x-3.126)*.317,z,.041,.19,.075,iron,0,-.309);
    }
    tube([[.2,.102,.256*s],[.656,.328,.316*s],[1.78,.976,.304*s],[2.217,1.05,.293*s],[2.746,.959,.267*s],[3.145,.842,.267*s]],.02,trim,19);
  }
  poly([[2.05,1.186],[2.102,1.501],[2.395,1.523],[2.53,1.203]],0,.269,gold);
  bearing(2.278,1.435,.13,.376);
  bearing(2.382,.608,.18,.941);
  bearing(5.95,0,.194,.62);
  commit(boom);

  const dipper=[[-.842,.238],[-.693,.393],[-.41,.4],[.59,.335],[1.11,.201],[2.907,.136],[3.21,.121],[3.289,.002],[3.21,-.123],[2.975,-.136],[.997,-.205],[.102,-.333],[-.157,-.291],[-.791,.051]];
  poly(dipper,0,.334,gold,.018);
  bearing(-.704,.233,.136,.413);
  bearing(.435,.371,.122,.43);
  bearing(2.594,.082,.125,.506);
  bearing(3.15,0,.161,.614);
  for(const s of [-1,1]){
    const z=.18*s;
    poly([[.198,-.29],[1.05,-.156],[2.79,-.117],[2.89,-.075],[1.041,-.119],[.323,-.237]],z,.017,trim,0);
    tube([[-.59,.033,z],[-.26,-.184,z],[.475,-.15,z],[1.647,-.063,z],[2.32,-.017,z]],.019,iron);
    for(const x of [.528,1.495,2.087])box(x,-.139+.067*(x-.5),s*.198,.063,.078,.042,dark);
    mark(stick,2,1.701,.075,.19*s,.231,.108,s>0?0:Math.PI);
  }
  commit(stick);

  // The bucket is hollow: continuous rolled back plate, two side plates,
  // wear strips, reinforcement ribs and replaceable teeth.
  const bowl=[[-.094,.139],[-.246,.561],[-.229,.849],[-.095,1.067],[.129,1.165],[.431,1.165],[.682,1.077],[.893,.849],[1.272,.104],[1.304,-.007]];
  const ironBucket=0x594e40;
  const inner=bowl.map(([x,y])=>[.5+(x-.5)*.903,.116+(y-.116)*.922]);
  poly(bowl.concat(inner.slice().reverse()),0,1.367,ironBucket,.004);
  for(const s of [-1,1]){
    poly(bowl,s*.665,.068,0x645849,.009);
    poly([[.095,.148],[.357,.204],[1.113,.069],[1.346,-.04],[1.313,-.12],[.443,-.003]],s*.699,.061,0x827561,.005);
    poly([[-.253,.562],[-.205,.891],[.075,1.103],[.486,1.128],[.665,.993],[.062,.951]],s*.703,.049,ironBucket,.006);
    for(let j=0;j<4;j++)axle(.41+.233*j,.093-.04*j,.739*s,.033,.026,pin,6);
    poly([[-.211,.564],[-.241,.109],[-.132,-.108],[.133,-.122],[.244,.219],[.053,.52]],s*.239,.088,iron);
  }
  bearing(-.105,.443,.125,.639);
  axle(0,0,0,.084,.646,iron);
  const toothCount=compact?4:5;
  // Loose timber follows the same curved shell and tooth layout as the mesh.
  bucket.userData.shell={bowl,inner,toothCount};
  for(let j=0;j<toothCount;j++){
    const z=(j/(toothCount-1)-.5)*1.18;
    poly([[1.101,.283],[1.231,-.045],[1.52,-.035],[1.55,.026],[1.326,.115],[1.207,.26]],z,.143,0x948979,.012);
    poly([[.193,1.146],[.482,1.142],[.69,1.037],[.899,.804],[1.144,.384],[.94,.859],[.714,1.107],[.469,1.195],[.215,1.185]],z,.091,edge,0);
  }
  commit(bucket).name=compact?'Four-tooth trench bucket':'Five-tooth earth bucket';
  const updateContents=makeBucketContents(bucket,inner,scale);
  mark();
  // Cylinders share their parent's XY frame. Local coordinates avoid
  // world-matrix updates and keep the eyelets pinned on uneven terrain.
  const chrome=new T.MeshStandardMaterial({color:0xc5cbd0,metalness:.28,roughness:.16});
  const barMat=new T.CylinderGeometry(1,1,1,14).translate(0,.5,0);
  function ram(node,x,y,z,len,r,bladeLift=false){
    const mount=group(node,x,y,z);
    cyl([0,0,0],[0,len,0],r,gold,16);
    for(const t of [.032,.91,.966])cyl([0,t*len,0],[0,t*len+.046,0],r*1.092,t>.95?iron:trim,16);
    axle(0,0,0,r*1.31,r*2.7,trim);
    axle(0,0,0,r*.798,r*2.9,pin);
    cyl([r,.135,0],[r,len-.108,0],.014,iron,6);
    box(r,len-.155,0,.052,.086,.055,iron);
    if(bladeLift){
      mount.name='Blade lift cylinder';
      for(const side of [-.043,.043]){
        tube([[0,.062,side],[-.12,.167,side],[-.176,.352,side],
          [-.165,.722,side],[-.094,.836,side]],.022,black);
        cyl([-.092,.83,side],[-.14,.83,side],.034,pin,6);
      }
    }
    commit(mount);
    const piston=new T.Mesh(barMat,chrome);
    piston.scale.set(r*.617,1,r*.617);
    mount.add(piston);
    function extend(ex,ey){
      const dx=ex-x,dy=ey-y,L=Math.hypot(dx,dy);
      mount.rotation.z=Math.atan2(-dx,dy);
      mount.scale.y=Math.min(1,L/(len+.114));
      piston.scale.y=L/mount.scale.y;
    }
    extend.mount=mount;
    return extend;
  }
  const blade=compact?makeBlade():null;
  const mainRams=[];
  for(const s of [-1,1])mainRams.push(ram(house,1.396,1.602,-.35+.363*s,1.809,.116));
  const dipRam=ram(boom,2.278,1.435,0,2.22,.105),curlRam=ram(stick,.435,.371,0,1.686,.086);

  // The two tines share the bucket pin. A separate cylinder drives
  // their link on the underside of the dipper.
  const thumb=group(stick,3.15,0),jack=ram(stick,1.38,-.275,0,1.04,.076);
  jack.mount.name='Thumb cylinder';
  thumb.name='Hydraulic thumb';
  for(const z of [-.345,.345]){
    poly([[-.09,.07],[-.06,-.12],[.71,-.345],[1.18,-.316],[1.49,-.125],
      [1.525,.009],[1.36,-.045],[1.31,-.118],[1.22,-.094],[1.13,-.178],
      [1.03,-.129],[.94,-.195],[.79,-.156],[.64,-.187],[.19,.052]],z,.108,iron,.009);
    // Yellow cheeks leave the dark, serrated gripping edges exposed.
    const side=Math.sign(z);
    poly([[-.082,.054],[-.105,-.095],[.66,-.369],[1.16,-.334],[1.39,-.192],
      [1.32,-.152],[1.12,-.221],[.766,-.212],[.18,.042]],z,.14,gold,.013);
    poly([[.22,-.062],[.71,-.277],[1.08,-.274],[.71,-.302]],
      z+side*.074,.012,trim,.002);
    axle(0,0,z,.128,.16,dark);
    axle(0,0,z,.081,.184,pin);
    for(const x of [.78,1.09])axle(x,-.272,z,.029,.16,edge,8);
    poly([[.43,-.21],[.64,-.48],[.79,-.47],[.85,-.211]],z*.33,.064,gold);
  }
  axle(.72,-.39,0,.068,.36,pin);
  axle(.84,-.237,0,.076,.67,edge);
  axle(1.19,-.215,0,.044,.67,iron);
  commit(thumb);
  function setThumb(fraction,deployed){
    // Leave the attachment fitted when digging. The stowed tines lie
    // alongside the stick, clear of the bucket even at maximum curl.
    const closed=bucket.rotation.z-.02,park=-2.46;
    const open=Math.max(park,closed-1.16);
    const angle=thumb.rotation.z=deployed?open+(closed-open)*fraction:park;
    jack(3.15+.72*Math.cos(angle)+.39*Math.sin(angle),.72*Math.sin(angle)-.39*Math.cos(angle));
  }
  setThumb(0,false);

  // The bucket bell crank forms a four-bar link. Its moving pin is the
  // intersection of two circles in the dipper frame.
  const armPinX=2.594,armPinY=.082;
  const rocker=group(stick,armPinX,armPinY),link=group(stick);
  for(const s of [-1,1]){
    box(.308,0,.232*s,.616,.148,.063,gold,.024);
    axle(.616,0,.232*s,.11,.094,trim);
  }
  bearing(.616,0,.083,.583);
  commit(rocker);
  box(.305,0,0,.61,.157,.268,iron,.043);
  commit(link);
  function updateHydraulics(){
    const a=boom.rotation.z,b=stick.rotation.z,c=bucket.rotation.z;
    const ex=.9+2.382*Math.cos(a)-.608*Math.sin(a),ey=1.85+2.382*Math.sin(a)+.608*Math.cos(a);
    for(const fn of mainRams)fn(ex,ey);
    dipRam(5.95-.704*Math.cos(b)-.233*Math.sin(b),-.704*Math.sin(b)+.233*Math.cos(b));
    const dx=3.15-.105*Math.cos(c)-.443*Math.sin(c)-armPinX;
    const dy=-.105*Math.sin(c)+.443*Math.cos(c)-armPinY;
    const dist=Math.hypot(dx,dy), h=Math.sqrt(Math.max(0,.616*.616-dist*dist*.25));
    const cx=dx*.5-dy*h/dist,cy=dy*.5+dx*h/dist;
    rocker.rotation.z=Math.atan2(cy,cx);
    link.position.set(armPinX+cx,armPinY+cy,0);
    link.rotation.z=Math.atan2(dy-cy,dx-cx);
    link.scale.x=Math.hypot(dy-cy,dx-cx)/.61;
    curlRam(armPinX+cx,armPinY+cy);
  }

  // Flexible lines follow the stick and boom. Each has an analytic cubic
  // centreline with a circular cross section, updated in-place on motion.
  const rubber=new T.MeshStandardMaterial({color:0x151719,roughness:.57});
  const hoses=[];
  function hose(node,x0,y0,x1,y1,pivotX,pivotY,endX,endY,z,r,child,side){
    const steps=18,sides=6,geo=new T.BufferGeometry();
    const points=new T.BufferAttribute(new Float32Array((steps+1)*sides*3),3);
    const normals=new T.BufferAttribute(new Float32Array((steps+1)*sides*3),3);
    const idx=[];
    for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides;
      idx.push(a,b,a+sides,b,b+sides,a+sides);
    }
    geo.setIndex(idx);geo.setAttribute('position',points);geo.setAttribute('normal',normals);
    const flow=new T.Mesh(geo,rubber);flow.frustumCulled=false;node.add(flow);
    hoses.push(()=>{
      const a=child.rotation.z;
      const ex=pivotX+endX*Math.cos(a)-endY*Math.sin(a);
      const ey=pivotY+endX*Math.sin(a)+endY*Math.cos(a);
      const kx=ex-.387*Math.cos(a)-side*.285*Math.sin(a);
      const ky=ey-.387*Math.sin(a)+side*.285*Math.cos(a);
      for(let i=0;i<=steps;i++){
        const t=i/steps,u=1-t;
        const x=u*u*u*x0+3*t*u*u*x1+3*t*t*u*kx+t*t*t*ex;
        const y=u*u*u*y0+3*t*u*u*y1+3*t*t*u*ky+t*t*t*ey;
        const dx=u*u*(x1-x0)+2*u*t*(kx-x1)+t*t*(ex-kx);
        const dy=u*u*(y1-y0)+2*u*t*(ky-y1)+t*t*(ey-ky);
        const inv=1/Math.max(.00001,Math.hypot(dx,dy));
        for(let j=0;j<sides;j++){
          const cos=Math.cos(tau*j/sides),nx=-dy*inv*cos,ny=dx*inv*cos,nz=Math.sin(tau*j/sides),n=i*sides+j;
          points.setXYZ(n,x+nx*r,y+ny*r,z+nz*r);
          normals.setXYZ(n,nx,ny,nz);
        }
      }
      points.needsUpdate=normals.needsUpdate=true;
    });
  }
  for(const s of [-1,1]){
    hose(boom,5.695,.373,6.525,.275,5.95,0,.39,.272,.168*s,.036,stick,1);
    hose(house,.146,2.32,.235,2.965,.9,1.85,.442,.505,-.35+.17*s,.044,boom,1);
  }
  let prevTravel,prevTurn,prevBoom,prevStick;
  function update(load=0,travel=0,turn=0,water=0,soilMoisture=0,dt=0,soilColor){
    if(prevTravel!==travel||prevTurn!==turn){
      tracks(travel,turn);
      prevTravel=travel;prevTurn=turn;
    }
    if(prevBoom!==boom.rotation.z||prevStick!==stick.rotation.z){
      for(const refresh of hoses)refresh();
      prevBoom=boom.rotation.z;prevStick=stick.rotation.z;
    }
    updateHydraulics();
    updateContents(load,water,soilMoisture,dt,soilColor);
  }
  update();
  const machine={root,house,boom,stick,bucket,tip,setThumb,update,scale,cabEye,trackOffset:trackZ*scale,
    roof:cabin,setRainFilm(value){enamel.roughness=.62-.31*value}};
  if(blade)machine.blade=blade;
  return machine;
}
