import fs from 'node:fs'
import path from 'node:path'
import {build} from 'vite'
import react from '@vitejs/plugin-react'
import {portraitCount} from '../shared/local-portraits.ts'
import {sheets,artwork} from '../shared/realms.ts'
const root=path.resolve(import.meta.dirname,'..')
const buildDir=path.join(root,'dist'),artifacts=path.join(root,'artifacts')
fs.mkdirSync(buildDir,{recursive:true});fs.mkdirSync(artifacts,{recursive:true})
async function render(entry,title,target,art,vars={}){
const bundle=await build({root,configFile:false,plugins:[react()],publicDir:false,logLevel:'warn',
 define:{'process.env.NODE_ENV':'"production"',...vars},
 build:{write:false,minify:true,target:'es2022',lib:{entry:path.join(root,'src/'+entry+'.tsx'),name:'Gallery',formats:['iife']}}})
const files=[bundle].flat().flatMap(b=>b.output)
const css=files.find(o=>o.type==='asset'&&o.fileName.endsWith('.css'))?.source
const js=files.find(o=>o.type==='chunk'&&o.isEntry)?.code
if(!js||!css)throw Error('图鉴构建未生成完整的 JS 和 CSS 文件')
const start='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><link rel="icon" href="data:,">'
const body='</head><body><div id="root"></div>'
const end='</body></html>'
const online=start+'<link rel="stylesheet" href="/'+entry+'.css">'+body+'<script src="/'+entry+'.js"></script>'+end
const offline=start+'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><style>'+css+'</style>'+body+
 '<script>window.councilGallery='+JSON.stringify(art)+';</script><script>'+js.replace(/<\/script/ig,'<\\/script')+'</script>'+end
fs.writeFileSync(path.join(buildDir,entry+'.css'),css)
fs.writeFileSync(path.join(buildDir,entry+'.js'),js)
fs.writeFileSync(path.join(buildDir,entry+'.html'),online)
fs.writeFileSync(path.join(artifacts,target+'.html'),offline)
console.log(target+'已生成，'+Object.keys(art).length+' 张图。')
}
const art={}
for(const s of sheets)for(const i of ['cover',...Array.from({length:portraitCount(s.key)},(_,i)=>i)]){
 const url=artwork(s,i)
 art[url]='data:image/webp;base64,'+fs.readFileSync(path.join(root,'public',url)).toString('base64')
}
await render('atlas','万族议事图鉴','万族议事图鉴',art)
// Only developer builds with private evidence explicitly available include these retrospective pages.
if(!process.argv.includes('--public')&&['莱森之塔','合邦议事','野兽人'].every(x=>fs.existsSync(path.join(root,'docs/验收',x,'record.json')))){
const data=JSON.parse(fs.readFileSync(path.join(root,'docs/验收/莱森之塔/record.json'),'utf8'))
const sallyArt=new Set(['cover',...Object.values(data.actors).map(a=>a.avatar)].map(x=>'/art/realms/hef/'+x+'.webp'))
for(const name of sallyArt)if(!art[name])throw Error('实录缺少人物像 '+name)
await render('lysean','莱森之塔突围战 · 凤凰王庭战记','莱森之塔实录',
 Object.fromEntries(Object.entries(art).filter(([url])=>sallyArt.has(url))),
 {__SALLY__:JSON.stringify(data)})

const annals=JSON.parse(fs.readFileSync(path.join(root,'docs/验收/合邦议事/record.json'),'utf8'))
const portraits=new Set(['cover',...annals.sessions.flatMap(x=>x.lines.map(a=>a.portrait).filter(Number.isInteger))].map(p=>'/art/realms/hef/'+p+'.webp'))
for(const file of portraits)if(!art[file])throw Error('合邦实录缺少人物像 '+file)
await render('annals','从莱森之塔到伊瑞斯 · 凤凰王庭公开议事录','凤凰王庭合邦实录',
 Object.fromEntries(Object.entries(art).filter(([url])=>portraits.has(url))),
 {__ANNALS__:JSON.stringify(annals)})
const embers=JSON.parse(fs.readFileSync(path.join(root,'docs/验收/野兽人/record.json'),'utf8'))
const wilds=new Set(['cover',...[embers.agenda,embers.meeting,embers.memory].filter(Boolean).flatMap(x=>x.entries.map(a=>a.portrait).filter(Number.isInteger))].map(p=>'/art/realms/bst/'+p+'.webp'))
for(const file of wilds)if(!art[file])throw Error('兽群实录缺少人物像 '+file)
await render('embers','万魔岩下 · 独眼战兽群实录','万魔岩议事实录',
 Object.fromEntries(Object.entries(art).filter(([url])=>wilds.has(url))),
 {__EMBERS__:JSON.stringify(embers)})
}
