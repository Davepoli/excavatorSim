import {frontName} from './weather.js'

export function weatherIcon(c){
  if(c.active)return c.snow?'snowIcon':c.storm?'stormIcon':'showers'
  if(c.frost>.08)return 'snowIcon'
  if(c.thaw||c.surge>.56)return 'springIcon'
  if(c.cloud>.17)return 'cloudIcon'
  return 'sun'
}

function duration(seconds){
  const n=Math.max(1,Math.ceil(seconds))
  return n<60?n+'s':Math.floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s'
}

export function forecast(sim,rate){
  const c=sim.climate, next=c.front,fronts=c.forecast()
  const heavy=next.kind==='storm'||next.kind==='flood'
  const note=c.blizzard>0?'Blowing snow obscures the banks. Use V to inspect the ice under the snow.':
    c.frost>.08?'Use V to check ice thickness and cracks. Tracks can break through the sheet. Fast water stays open.':
    c.thaw?'Melting snow is feeding ponds and raising the creek. Keep a spillway open.':
    c.surge>.56?'High water is testing dam crests. Watch for fast spillways and scour.':
    c.condition==='Drought'?'Summer drought reduces creek supply. Press 9 to compare pond levels as water recedes.':
    heavy?'Wind can bring down vulnerable trees. Give rising water a safe route around dams.':
    c.condition==='Dry spell'?'Dry soil absorbs weak streams. Deeper pools and rooted banks hold water longer.':
    c.season==='Winter'?'Snow collects on the valley. It will melt into the creek and excavations in spring.':
    c.season==='Autumn'?'Leaves collect against submerged timber and slow leaks. Fast currents can flush them out.':
    'Rain collects in open cuts and ponds. Water soaking into the hillside reaches springs more slowly.'
  const time=s=>duration(s/rate)
  const rows=[
    ['Air temperature',Math.round(c.temperature)+' °C'],
    ['Next season',c.nextSeason+' in '+time(c.untilSeason)],
    ['Upstream inflow',sim.inflow.toFixed(2)+' m³/s'],
    ['Wind',(c.wind*44).toFixed(0)+' km/h'],
    ['Snow water equivalent',(c.pack*1000).toFixed(1)+' mm'],
    ['Leaf mats',c.seals.size?'Caught on timber':'None']
  ]
  if(c.season==='Summer'){
    if(!c.active)rows.push(['Drought intensity',Math.round(c.drought*100)+'%'])
    if(c.flowReduction>.005)rows.push(['Base flow lost to drought',Math.round(c.flowReduction*100)+'%'])
    const gap=c.active?fronts[1].start-next.start-next.duration:next.start-c.time
    if(gap>0)rows.push([c.active?'Dry break after rain':'Time until rain',time(gap)])
  }
  if(c.pack>0)rows.push(['Snow depth',Math.round(c.snowDepth*100)+' cm'])
  if(sim.iceActive)rows.push(['Ice cover',sim.iceArea.toFixed(1)+' m²'])
  if(sim.tributaries.length){
    // Outlet readings already include water counted at the springs.
    const outlets=sim.tributaries.filter(s=>s.connected)
    const flow=outlets.reduce((sum,s)=>sum+s.outflow,0)
    rows.splice(3,0,['Spring discharge',(sim.springRate*1000).toFixed(1)+' L/s'],
      ['Connected outlets ('+outlets.length+'/'+sim.tributaries.length+')',(flow*1000).toFixed(1)+' L/s'])
  }
  if(c.solar)rows.splice(1,0,[c.solar.name,c.solar.next+' in '+time(c.solar.until)])
  return '<section class="outlook"><div class="forecastHead"><span>Valley forecast</span><span>At '+rate+'× speed</span></div>'+
    fronts.map((front,i)=>{
      const active=!i&&c.active
      const mm=front.intensity*front.duration*2000/Math.PI
      const icon=front.kind==='snow'?'snowIcon':front.kind==='rain'||!front.kind?'showers':'stormIcon'
      return '<div class="front"><svg><use href="#'+icon+'"/></svg><strong>'+frontName(front)+
        '<small>'+mm.toFixed(1)+' mm'+(front.kind==='snow'?' water equivalent':' total')+'</small></strong><span>'+(active?'Now':'In '+time(front.start-c.time))+'</span><span>'+
        time(front.duration-(active?c.time-front.start:0))+(active?' left':' long')+'</span></div>'
    }).join('')+'</section><div class="records">'+rows.map(([name,value])=>
      '<div class="line"><strong>'+name+'</strong><span>'+value+'</span></div>').join('')+
    '</div><p>'+note+'</p><p class="weatherHint">'+c.season+' lasts '+time(c.seasonDuration)+
    ' at this speed. '+(c.time<c.longSummerFrom?'Longer summers begin next year. ':'')+
    'The valley pauses while this panel is open.</p>'
}
