const {Resvg}=require('@resvg/resvg-js')
const fs=require('node:fs')
for (const [name,sizes] of Object.entries({finelo:[1170],'finelo-escuro':[1170],simbolo:[800],icone:[1024,512,192,48,32],previa:[840]})){
 const src=fs.readFileSync('elo/'+name+'.svg')
 for(const value of sizes)fs.writeFileSync('elo/'+name+'-'+value+'.png',new Resvg(src,{fitTo:{mode:'width',value}}).render().asPng())
}
