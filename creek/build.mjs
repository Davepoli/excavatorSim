import {execFileSync} from 'node:child_process'
import {readdirSync,readFileSync as file,writeFileSync,mkdirSync} from 'node:fs'

const text=p=>file(p,'utf8')
const url=(p,mime)=>'data:'+mime+';base64,'+file(p).toString('base64')
const js=execFileSync('node_modules/.bin/esbuild',['game.js','--minify','--bundle','--format=iife','--target=es2021','--legal-comments=none'],{encoding:'utf8'})
const css=text('style.css').replace(/url\('([^']+)'\)/g,(_,p)=>"url('"+url(p,'font/woff2')+"')")
const embedded={}
for (const name of ['brown_mud_02','forest_ground_04','grass_path_2','rocky_terrain_02']){
  for (const map of ['diff','nor_gl']){
    const p='assets/'+name+'_'+map+'.jpg'
    embedded[p]=url(p,'image/jpeg')
  }
}
for(const name of readdirSync('assets/audio').filter(n=>n.endsWith('.wav'))){
  const p='assets/audio/'+name
  embedded[p]=url(p,'audio/wav')
}
const licenses=['three','@fontsource/barlow-condensed','@fontsource-variable/inter'].map(p=>p+'\n'+text('node_modules/'+p+'/LICENSE')).join('\n\n')
const html=text('index.html')
  .replace(/<link rel="stylesheet".+>/,()=>'<style>'+css+'</style>')
  .replace(/<script type="importmap".*<\/script>/,'')
  .replace(/<script type="module".*<\/script>/,()=>'<script>window.embedded='+JSON.stringify(embedded)+';\n'+js.replaceAll('</script','<\\/script')+'</script>')
  .replace('</body>',()=>'<!--\n'+licenses.replaceAll('--','==')+'\nPoly Haven CC0 materials: '+Object.keys(embedded).filter(p=>p.includes('_diff')).map(p=>'https://polyhaven.com/a/'+p.slice(7,-9)).join(' ')+'\n-->\n</body>')
mkdirSync('../output/game',{recursive:true})
writeFileSync('../output/game/Blackpine Creek - Wildlife.html',html.replace(/[ \t]+$/gm,''))
console.log('Offline game built. '+(html.length/1e6).toFixed(1)+' MB')
