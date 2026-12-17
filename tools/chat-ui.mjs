// Build an original TWUI layout against the WH3 v142 schema. All texture
// paths use existing game skins and our own portrait assets.
import {createHash} from 'node:crypto'

function guid(key){
 const h=createHash('sha256').update('crown-native-v1/'+key).digest('hex').toUpperCase()
 return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-A'+h.slice(17,20)+'-'+h.slice(20,32)
}
const ref=k=>'this="'+guid(k)+'" uniqueguid="'+guid(k)+'"'
export const chatPath='ui/templates/crown_chat.twui.xml'
// The game owns keyboard focus, text entry, hit testing and all rendering.
// Lua positions the same small pool of controls for the different scenes.
import {controls,pathFor} from './desk-art.mjs'
export const deskNodes=[]
export const deskButtons={}
const widgets=[]
function widget(name,w,h,options={}){
 deskNodes.push(name)
 widgets.push({id:'ccn_'+name,w,h,...options})
}
function label(name,w,h,size=12,align='Left',colour='F9ECD4'){
 widget(name,w,h,{size,align,colour})
}
const gold='FFDC94',blue='B9DDE8'
widget('deck',650,410,{file:pathFor('desk_emp'),click:true})
widget('watch',406,136,{file:pathFor('watch_emp'),click:true})
widget('rim',150,150,{file:pathFor('rim')})
widget('stats',438,42,{file:pathFor('stats')})
widget('quote',438,34,{file:pathFor('quote')})
for(let i=1;i<=3;i++){
 widget('rule'+i,438,4,{file:pathFor('rule')})
 label('stat'+i,139,38,12,'Center',blue)
 label('setting'+i,266,26,14,'Left',gold)
 label('help'+i,275,23)
}
for(const b of controls){
 const [normal,on]=b.textures
 deskButtons[b.name]=[normal,on]
 if(b.name.startsWith('topic_'))continue
 widget(b.name,b.w,b.h,{size:12,colour:'FFF2D6',align:'Center',click:true,file:pathFor(normal),inset:b.inset})
}
const portrait='ui/crown_council/emp/0.png'
widget('face',128,128,{file:portrait,click:true})
widget('seal',128,128,{file:pathFor('seal')})
widget('tiny',62,62,{file:portrait})
for(let i=1;i<=5;i++)widget('member'+i,40,40,{file:portrait,click:true})
widget('halo',48,48,{file:pathFor('halo')})
widget('speaking',48,48,{file:pathFor('speaking')})
label('place',68,32,12,'Center',gold)
label('watchTitle',166,32,14,'Left',gold)
label('watchStats',280,28,12,'Left',blue)
label('watchLine',282,26)
label('title',154,36,18,'Left',gold)
label('person',160,26,14,'Center',gold)
label('office',160,24,12,'Center',blue)
label('sender',436,34,14,'Left',gold)
label('ask1',418,26,12,'Left',blue)
label('ask2',418,26)
label('speaker',436,29,14,'Left',gold)
for(let i=1;i<=6;i++)label('line'+i,445,24)
label('progress',598,24,12,'Center',blue)
label('page',118,30,12,'Center',gold)
label('meta',425,26,12,'Left',blue)
label('rosterHeading',610,28,14,'Center',gold)
for(let i=1;i<=4;i++){
 widget('photo'+i,112,112,{file:portrait})
 label('name'+i,136,24,14,'Center',gold)
 label('role'+i,136,24,12,'Center')
 label('tag'+i,136,23,12,'Center',blue)
}
widget('input',416,40,{file:pathFor('inkwell'),click:true,input:true,size:12,colour:'FFF3D5',align:'Left'})
export function mountDesk(source){
 const nodes=JSON.stringify(deskNodes.join(' '))
 const buttons='{'+Object.entries(deskButtons).map(([name,[idle,on]])=>name+'={"'+idle+'","'+on+'"}').join(',')+'}'
 return source.replace('"" --[[native_nodes]]',nodes).replace('{} --[[native_buttons]]',buttons)
}
export function chatLayout(){
 const frame='crown_dialog'
 function node(id,attrs='',body=''){
   const state=guid(id+'/state')
   return '<'+id+' '+ref(id)+' id="'+id+'" tooltipslocalised="true" currentstate="'+state+'" defaultstate="'+state+'" '+attrs+'>'+body+'</'+id+'>'
 }
 function state(id,width,height,contents,interactive=false){
   return '<states><newstate '+ref(id+'/state')+' name="NewState" width="'+width+'" height="'+height+'"'+(interactive?' interactive="true"':'')+'>'+contents+'</newstate></states>'
 }
 const nodes=[
    node('root'),
    // No hit box here. In watch mode only the visible 406 x 136 panel intercepts clicks.
    node(frame,'priority="110"',state(frame,650,410,'')),
    ...widgets.map(r=>{
       const {id,w,h,colour,size,file,align,inset}=r
       const text=size?'<component_text text="" textvalign="Center" texthalign="'+align+'" textxoffset="'+(r.input?'10.00,10.00':(inset||0)+'.00,0.00')+'" texthbehaviour="Never split" font_m_size="'+size+'" font_m_colour="#'+colour+'FF" font_m_leading="2" fontcat_name="'+(size===12?'body_12':'header_'+size)+'"/>':''
       const props=r.input?'<callbackwithcontextlist><callback_with_context callback_id="TextInput"/></callbackwithcontextlist><userproperties><property name="use_long_validator" value=""/></userproperties>':''
       const images=file?'<componentimages><component_image '+ref(id+'/texture')+' imagepath="'+file+'"/></componentimages>':''
       const metrics=file?'<imagemetrics><image '+ref(id+'/img')+' componentimage="'+guid(id+'/texture')+'" width="'+w+'" height="'+h+'" offset="0.00,0.00"/></imagemetrics>':''
       return node(id,'priority="111" offset="0.00,0.00" visible="false"',props+images+state(id,w,h,metrics+text,r.click))
    })
 ]
 const children=widgets.map(r=>'<'+r.id+' this="'+guid(r.id)+'"/>').join('')
 return '<?xml version="1.0"?>\n<layout version="142" comment="Crown Council" precache_condition=""><hierarchy><root this="'+guid('root')+'"><'+frame+' this="'+guid(frame)+'">'+children+'</'+frame+'></root></hierarchy><components>'+nodes.join('\n')+'</components></layout>\n'
}

// A reusable native strip for displaying runtime portraits. No personal
// textures are added to a distribution pack or installed into game data.
// A WH3 image repeated in one component shares its last opacity even with
// different metrics. Each 2px cell needs its own component, not just an ID.
export const stripPath='ui/templates/crown_strip.twui.xml'
export const inks=['#000000','#ffffff','#ff0000','#00ff00','#0000ff']
export function stripLayout(){
 const state=guid('cc_strip/state')
 const children=[],parts=[]
 for(let x=0;x<32;x++){
   const cell='ccn_cell_'+(x+1)
   const current=guid(cell+'/state')
   const textures=inks.map((_,i)=>'<component_image '+ref(cell+'/paint/'+i)+' imagepath="ui/crown_council/pigment/'+i+'.png"/>').join('')
   const layers=inks.map((_,i)=>'<image '+ref(cell+'/mark/'+i)+' componentimage="'+guid(cell+'/paint/'+i)+'" width="2" height="2" offset="0.00,0.00" canresizewidth="false" canresizeheight="false"/>').join('')
   children.push('<'+cell+' this="'+guid(cell)+'"/>')
   parts.push('<'+cell+' '+ref(cell)+' id="'+cell+'" priority="112" offset="'+(x*2)+'.00,0.00" currentstate="'+current+'" defaultstate="'+current+'">'+
     '<componentimages>'+textures+'</componentimages><states><newstate '+ref(cell+'/state')+' name="NewState" width="2" height="2"><imagemetrics>'+layers+'</imagemetrics></newstate></states></'+cell+'>')
 }
 return '<?xml version="1.0"?>\n<layout version="142" comment="Crown Council" precache_condition=""><hierarchy><root this="'+guid('scaffold')+'"><crown_strip this="'+guid('strip')+'">'+children.join('')+'</crown_strip></root></hierarchy><components>'+
   '<root '+ref('scaffold')+' id="root"/><crown_strip '+ref('strip')+' id="crown_strip" tooltipslocalised="true" currentstate="'+state+'" defaultstate="'+state+'" priority="111">'+
   '<states><newstate '+ref('cc_strip/state')+' name="NewState" width="64" height="2"/></states></crown_strip>'+parts.join('')+'</components></layout>\n'
}
