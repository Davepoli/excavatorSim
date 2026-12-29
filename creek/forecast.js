import {frontNames,seasonSeconds} from './weather.js'

export function weatherIcon(c){
  if(c.active)return c.snow?'snowIcon':c.storm?'stormIcon':'showers'
  if(c.thaw||c.surge>.56)return 'springIcon'
  if(c.cloud>.17)return 'cloudIcon'
  return 'sun'
}

function duration(seconds){
  const n=Math.max(1,Math.ceil(seconds))
  return n<60?n+'s':Math.floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s'
}

export function forecast(sim,rate){
  const c=sim.climate, next=c.front
  const heavy=next.kind==='storm'||next.kind==='flood'
  const note=c.thaw?'Melting snow is feeding ponds and raising the creek. Keep a spillway open.':
    c.surge>.56?'High water is testing dam crests. Watch for fast spillways and scour.':
    heavy?'Wind can bring down vulnerable trees. Give rising water a safe route around dams.':
    c.drought>.2?'Dry soil absorbs weak streams. Deeper pools and rooted banks hold water longer.':
    c.season==='Winter'?'Snow collects on the valley. It will melt into the creek and excavations in spring.':
    c.season==='Autumn'?'Leaves collect against submerged timber and slow leaks. Fast currents can flush them out.':
    'Rain collects in open cuts and ponds. Water soaking into the hillside reaches springs more slowly.'
  const time=s=>duration(s/rate)
  const rows=[
    ['Next season',c.nextSeason+' in '+time(c.untilSeason)],
    ['Creek inflow',sim.inflow.toFixed(2)+' m³/s'],
    ['Wind',(c.wind*44).toFixed(0)+' km/h'],
    ['Snow water equivalent',(c.pack*1000).toFixed(1)+' mm'],
    ['Leaf mats',c.seals.size?'Caught on timber':'None']
  ]
  if(sim.tributaries.length)rows.splice(2,0,['Spring flow',(sim.springRate*1000).toFixed(1)+' L/s'])
  return '<section class="outlook"><div class="forecastHead"><span>Valley forecast</span><span>At '+rate+'× speed</span></div>'+
    c.forecast().map((front,i)=>{
      const active=!i&&c.active
      const icon=front.kind==='snow'?'snowIcon':front.kind==='rain'||!front.kind?'showers':'stormIcon'
      return '<div class="front"><svg><use href="#'+icon+'"/></svg><strong>'+frontNames[front.kind||'rain']+
        '</strong><span>'+(active?'Now':'In '+time(front.start-c.time))+'</span><span>'+
        time(front.duration-(active?c.time-front.start:0))+(active?' left':' long')+'</span></div>'
    }).join('')+'</section><div class="records">'+rows.map(([name,value])=>
      '<div class="line"><strong>'+name+'</strong><span>'+value+'</span></div>').join('')+
    '</div><p>'+note+'</p><p class="weatherHint">Each season lasts '+time(seasonSeconds)+
    ' at this speed. Times show active play. The valley pauses while this panel is open.</p>'
}
