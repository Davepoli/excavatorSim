import {N,S,sample} from './hydro.js'
import {forestCover} from './forest.js'

const mid=(N-1)/2
const {abs,min,max,ceil,floor}=Math
const unit=x=>max(0,min(1,x))

// Fraction of a bank held by vegetation. The solver can read this directly
// at any face without searching the timber set on each water substep.
export function makeBankCover(sim,timber){
  const {bed,original,initialWater,water,rutDepth}=sim
  const cover=new Float32Array(bed.length),sod=new Float32Array(bed.length)
  // Match the rendered logging cut, including the two bare spring tracks.
  // Classic has grass across the valley, except in the original creek.
  for(let j=0,i=0;j<N;j++)for(let k=0;k<N;k++,i++){
    const stand=sim.logged?forestCover((k-mid)*S,(j-mid)*S,sim):1
    sod[i]=.56*stand*unit(1-initialWater[i]/.12)
  }

  function update(){
    const green=sim.recovery
    for(let i=0;i<cover.length;i++){
      // Shallow scour can expose roots before it tears out the turf.
      // Recovery tracks new growth on the *current* bed, even on old cuts.
      const intact=unit((.16-abs(bed[i]-original[i]))/.12)
      const grass=max(sod[i]*intact,green ? .65*unit(green[i]) : 0)
      const tread=unit(1-5*rutDepth[i])
      cover[i]=grass*tread*unit((.45-water[i])/.3)
    }
    if(!timber)return
    for(const t of timber.byId.values()){
      if(t.kind!=='tree'||t.state!=='rooted'||t.snag)continue
      const size=unit(t.radius/.14)
      const strength=.9*size*(t.vigor??1)*unit(1-t.loss)*unit(1-t.waterStress)
      if(!strength)continue
      const {x,y,z}=t.a
      // A sapling may have taken root on excavated ground. Compare scour
      // to the level at planting, following the original hillside slope.
      const base=y-sample(original,x,z)
      const reach=t.rootRadius*(.85+.65*size+(sim.woodland?.16*size:0)),inv=1/(reach*reach)
      const left=max(0,ceil(mid+(x-reach)/S)),right=min(N-1,floor(mid+(x+reach)/S))
      const top=max(0,ceil(mid+(z-reach)/S)),bottom=min(N-1,floor(mid+(z+reach)/S))
      for(let j=top;j<=bottom;j++){
        const dz=(j-mid)*S-z
        for(let k=left;k<=right;k++){
          const dx=(k-mid)*S-x,i=j*N+k
          const spread=1-(dx*dx+dz*dz)*inv
          if(spread<=0)continue
          const rooted=unit((.46-abs(bed[i]-original[i]-base))/.36)
          // Overlapping root plates reinforce only the remaining bare soil.
          cover[i]+=(1-cover[i])*strength*rooted*spread
        }
      }
    }
  }
  update()
  return {cover,update}
}
