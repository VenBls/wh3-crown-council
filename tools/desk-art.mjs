// Original linework for the in-game council. All art is rendered at pack time.
// Each file has a known size and name in both local and Workshop builds.
import {sheets} from '../shared/realms.ts'
const brass='#daba7d',gold='#f8e2a6'
const assets=new Map()
export const pathFor=id=>'ui/crown_council/desk/'+id+'.png'
function art(id,w,h,markup){
 if(!assets.has(id))assets.set(id,{path:pathFor(id),w,h,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${markup}</svg>`})
 return id
}
const shape=(w,h,n=1,bevel=8)=>`M${n+bevel} ${n} H${w-n-bevel} L${w-n} ${n+bevel} V${h-n-bevel} L${w-n-bevel} ${h-n} H${n+bevel} L${n} ${h-n-bevel} V${n+bevel} Z`
const grad=(key,a,b,opacity=1)=>`<linearGradient id="${key}" x2="0%" y2="100%"><stop stop-color="${a}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
const line=(d,c=brass,opacity=1,weight=1)=>`<path d="${d}" stroke="${c}" stroke-width="${weight}" opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
const jewel=(x,y,r,c=brass)=>`<path d="M${x-r} ${y}l${r} -${r} ${r} ${r} -${r} ${r}Z" fill="${c}"/>`
function corners(w,h,length){
 return [[0,0,1,1],[w,0,-1,1],[w,h,-1,-1],[0,h,1,-1]].map(([x,y,i,j])=>
 `<g transform="translate(${x},${y}) scale(${i},${j})">${line('M4 '+length+'V14L14 4H'+length,gold,.82,1.5)}${line('M7 25L7 17 17 7H25M6 24L10 20M24 6L20 10',brass,.8)}${jewel(9,9,3,gold)}</g>`).join('')
}
const icons={
 crown:'M2 6l6 5 4-8 4 8 6-5-3 11H5ZM6 20h12M11 13l1-2 1 2-1 2Z',
 speak:'M4 4h16a2 2 0 012 2v9a2 2 0 01-2 2h-8l-6 4v-4H4a2 2 0 01-2-2V6a2 2 0 012-2ZM7 9h10m-10 4h6',
 book:'M12 20V6Q7 2 2 4v14q5-2 10 2 5-4 10-2V4q-5-2-10 2',
 shield:'M3 4L12 2 21 4V10Q21 17 12 22Q3 17 3 10ZM12 6v11m-4-8h8',
 swords:'M3 3l4 1 12 13-2 2L4 7Zm18 0l-4 1-3 3m-7 7-3 3 3 3 3-3m6-7 4-4Zm-4 17 4-4M3 21l2-2m14 0 2 2M3 15l6 6m6 0 6-6',
 star:'M12 1l2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5ZM5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
 arrow:'M2 19Q7 9 19 7M7 11l1-7 14 2-6 12-5-4',
 coins:'M3 7a9 4 0 1 0 18 0 9 4 0 1 0-18 0M3 7v10a9 4 0 0 0 18 0V7M3 12a9 4 0 0 0 18 0',
 flag:'M5 22V3m0 1 13 2-3 4 3 5-13-2',
 bolt:'M14 2 4 14h7l-1 8L20 10h-7Z',
 eye:'M1 12q11-16 22 0-11 16-22 0Zm7 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
 people:'M8 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM1 20q0-7 7-7t7 7M15 5a3 3 0 1 1 0 6m2 3q5 0 5 5',
 quill:'M2 22 17 7M6 18Q6 9 16 4l6-2-1 6-4 2h3l-5 5-9 3Z',
 watch:'M2 5h20v14H2Zm9 7h8v4h-8Z',
 scroll:'M4 8V5q0-2 2-2h13q2 0 2 2v3h-4M6 3q2 0 2 2v12q0 4-3 4t-3-4h6M5 21h10q2 0 2-4V5q0-2 2-2M11 8h3m-3 4h3',
 sliders:'M3 5h3m4 0h11M3 12h12m4 0h2M3 19h5m4 0h9M6 3h4v4H6Zm9 7h4v4h-4ZM8 17h4v4H8Z',
 castle:'M3 3v5h4V3h3v5h4V3h3v5h4V3M5 8v12h14V8M9 20v-5a3 3 0 0 1 6 0v5',
 globe:'M12 2a10 10 0 1 0 .1 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
 close:'M5 5l14 14M5 19 19 5',back:'M20 12H4l6-6m-6 6 6 6',more:'M4 10v4m8-4v4m8-4v4',plus:'M12 4v16M4 12h16',
 mail:'M2 5h20v14H2ZM2 6l10 8L22 6'
}
const icon=(name,x,y,size,c=gold)=>`<g transform="translate(${x},${y}) scale(${size/24})">${line(icons[name],c,1,1.7)}</g>`
function board(key,hue,accent,small){
 const w=small?406:650,h=small?136:410
 const band=small?45:58
 return art((small?'watch_':'desk_')+key,w,h,
 `<defs>
 ${grad('bg','#18202a','#0b0e14')}
 ${grad('edge',accent,'#865a30')}
 <radialGradient id="glow" cx="0%" cy="0%" r="100%"><stop stop-color="${hue}" stop-opacity=".92"/><stop offset="1" stop-color="${hue}" stop-opacity="0"/></radialGradient>
 <pattern id="scale" width="28" height="18" patternUnits="userSpaceOnUse">${line('M0 9 14 0 28 9 14 18Z',gold,.052)}${jewel(14,9,1.4,'#ffffff0d')}</pattern>
 </defs>
 <path d="${shape(w,h,0,12)}" fill="#060709"/>
 <path d="${shape(w,h,3,10)}" fill="url(#bg)" stroke="url(#edge)" stroke-width="1.6"/>
 <path d="${shape(w,h,5,9)}" fill="url(#glow)" opacity=".67"/>
 <path d="${shape(w,h,7,8)}" stroke="${accent}" stroke-opacity=".27" fill="none"/>
 <rect x="14" y="8" width="${w-28}" height="${band-8}" fill="url(#scale)"/>
 ${corners(w,h,54)}
 ${line('M20 '+band+'H'+(w-20),accent,.5)}${jewel(20,band,2,accent)}${jewel(w-20,band,2,accent)}
 ${small?'':line('M21 319H629',accent,.28)+jewel(325,319,3,accent)}
 ${small?'':icon('crown',26,19,28,accent)}
 `)
}
for(const s of sheets){board(s.key,s.hue,s.accent,false);board(s.key,s.hue,s.accent,true)}
art('rim',150,150,
 `<defs>${grad('edge','#f8dda0','#98653a')}</defs>
 <path d="${shape(150,150,3,10)}" fill="#121311" stroke="url(#edge)" stroke-width="2"/>
 ${line('M9 9h132v132H9Z',brass,.8)}${corners(150,150,38)}
 ${[0,90,180,270].map(n=>`<g transform="rotate(${n} 75 75)">${line('M45 4 75 8 105 4',brass,.9)}${jewel(75,5,4,gold)}</g>`).join('')}`)
art('rule',438,4,line('M1 2H436',brass,.4)+jewel(3,2,2)+jewel(435,2,2))
art('halo',48,48,line('M1 1h46v46H1Z',gold,1,2)+line('M3 3h42v42H3Z',brass,.95))
art('speaking',48,48,line('M1 1h46v46H1Z','#75d7e9',1,2))
art('seal',128,128,
 `<defs>${grad('field','#253b49','#0d141f')}${grad('foil',gold,'#82512c')}</defs>
 <rect width="128" height="128" fill="url(#field)"/>
 <circle cx="64" cy="64" r="54" fill="#14222c" stroke="url(#foil)" stroke-width="2"/>
 <circle cx="64" cy="64" r="45" fill="none" stroke="${brass}" stroke-opacity=".6"/>
 ${Array.from({length:24},(_,i)=>'<g transform="rotate('+15*i+' 64 64)">'+jewel(64,14,i%3?1.2:3,i%3?brass:gold)+'</g>').join('')}
 ${icon('crown',32,30,64)}${jewel(64,93,4,gold)}`)
art('stats',438,42,`<path d="${shape(438,42,0,6)}" fill="#050e16" opacity=".53"/>${line('M146 9V33M292 9V33',brass,.44)}${jewel(9,21,2)}${jewel(429,21,2)}`)
art('quote',438,34,`<defs><linearGradient id="q"><stop stop-color="${gold}" stop-opacity=".09"/><stop offset="1" stop-color="${brass}" stop-opacity=".01"/></linearGradient></defs><rect width="438" height="34" fill="url(#q)"/>${line('M1 2V32',brass,.93,2)}`)
art('inkwell',416,40,`<path d="${shape(416,40,1,5)}" fill="#050a0f" stroke="#957845"/>${line('M10 3H406','#fff',.09)}`)
// TWUI swaps a single metric on hover. Widths are fixed so icon linework
// remains crisp at the default interface scale, including the small monitor.
const actions=[]
function button(ids,w,h=34,variant='quiet',pictogram){
 for(const name of ids.split(' ')){
    const textures=[]
    for(const hover of [false,true]){
       const light=variant==='primary'||hover,flat=variant==='link'&&!hover
       const edge=hover?'#ffe2a5':variant==='primary'?'#deb875':variant==='danger'?'#e18669':'#bea36c'
       const fill=hover?['#815632','#593720']:variant==='primary'?['#975631','#693317']:variant==='danger'?['#6b2b23','#301717']:variant==='tile'?['#2a343e','#19232d']:['#2b323b','#17202b']
       const id=[variant,w,h,pictogram||'blank',hover?'on':'idle'].join('_')
       const style=flat?'':`<defs>${grad('g',...fill)}</defs><path d="${shape(w,h,1,5)}" fill="url(#g)" stroke="${edge}" stroke-opacity="${light?.98:.54}"/>${line('M7 3H'+(w-7),'#ffedcc',light?.35:.1)}`
       const single=variant==='icon'||name==='hide'
       const size=single?18:variant==='tile'?22:16
       const symbol=pictogram?icon(pictogram,single?(w-size)/2:variant==='tile'?16:6,(h-size)/2,size,hover?'#ffffff':gold):''
       textures.push(art(id,w,h,style+symbol))
    }
    actions.push({name,w,h,textures,inset:pictogram&&variant!=='icon'&&name!=='hide'?(variant==='tile'?32:18):0})
 }
}
button('hide',34,32,'link','close')
button('slim chat roster hall menu switch',66,32,'link')
button('recall',66,32,'danger')
button('restore',86,32,'primary')
button('mode',128,32,'quiet')
button('send',78,40,'primary')
button('tools',38,40,'icon','plus')
button('paste',56,40)
button('clear erase topic read',94)
button('older newer',38,32)
button('rotate',42,42,'icon','more')
button('civil',136,36)
button('order',96,34,'primary')
button('prev next',78)
button('one',136,36,'primary')
button('two three aside',136,36)
button('back',108,34,'quiet','back')
button('portrait card',108)
button('setup',202,50,'tile','sliders')
button('orders',202,50,'tile','scroll')
button('archive',202,50,'tile','book')
button('advisor',202,50,'tile','quill')
button('web',202,50,'tile','globe')
button('prompts',202,50,'tile','speak')
button('quick1',202,50,'tile','eye')
button('quick2',202,50,'tile','shield')
button('quick3',202,50,'tile','star')
button('quick4',202,50,'tile','flag')
// With the same hit area each topic can change its symbol to suit a role.
for(const symbol of ['coins','castle','swords','arrow','people','bolt','mail','book','star','flag','eye','shield','quill','globe','speak','scroll']){
 button('topic_'+symbol,202,50,'tile',symbol)
}
button('follow1',124,34,'quiet')
button('follow2',124,34,'quiet')
button('seat1 seat2 seat3 seat4',140,207,'tile')
button('rules model',142,36)
button('focus',98,34,'primary')
export const controls=actions
export const deskAssets=[...assets.values()]
