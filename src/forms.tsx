import {Usage} from './usage'
import {projectUnits,quoteText} from '../shared/construction.ts'
import {useEffect,useState} from 'react'
import {Check,ChevronRight,FolderOpen,Upload,Plus,PlugZap,FileText,RefreshCw,Shield,Coins,MapPin,ChevronDown,UserRoundPlus,BookOpen,ImagePlus,Dices,Layers,Power,Settings2,LockKeyhole,ClipboardList,MessageCircle,Feather,UsersRound,FilePenLine,ChartLine,ArrowUp,ArrowDown} from 'lucide-react'
import {useC,PanelTitle,Field,Modal,Face,Submit,Empty,type Dialog} from './context'
import {FieldForm} from './command'
import {SightView} from './sight'
import {Journal,TrackViewer} from './journal'
import {RoleForm,Profile,Appoint,OfficeForm,Commission} from './people'
import Stock from './stock'
import {currency,balances} from '../shared/resources'
import {realm,artwork,regime,regimes,regimeHint,regimeNames,localNames,type Regime} from '../shared/realms'
import {type Status,type Room,type Order,type Role,type Draft,type SaveRow,type Depth,sourceNames,depths,activeRole,comma,culture,provinces,scopeName,types,seedDraft,impact,phaseLabel,engineAction,inBattle,localAction} from '../shared/model'
import {Organization,AppointmentSheet} from './organization'
const modLabels={companion:'仅伴侣 · 等待游戏',legacy:'旧版 · 自动加载',missing:'本地未安装',other:'包格式异常',enabled:'已启用',disabled:'已停用',unknown:'等待管理器确认'}
function modLabel(b:Status){
 if(b.mod==='companion'&&(b.live||b.menu))return '仅伴侣 · 已连接'
 return b.mod?modLabels[b.mod]:b.installed?'已安装':'未安装'
}
function modHelp(b:Status){
 if(b.live||b.menu)return '已收到本局游戏脚本的回应'
 if(!b.gameDir)return '请在安装器里选择战锤 3 的游戏目录'
 if(b.mod==='companion')return '当前仅安装了工坊伴侣。请从模组管理器启动配套游戏包，或在本机安装器切回本地版。'
 if(b.mod==='legacy')return '退出游戏后从安装器更新，改用可在模组管理器开关的版本'
 if(b.mod==='disabled'||b.mod==='unknown')return '在官方模组管理器勾选 Crown_council_v1.Pack 并从那里启动一次。未确认启用时，网页只提供离线功能'
 if(b.mod==='missing'||b.mod==='other')return '请安装本地模组。使用工坊版时，从管理器启动后会自动识别'
 if(b.canBoot)return '快速启动仅加载王冠议会。需要其他模组时请从管理器启动'
 return '启动带有王冠议会的单机游戏后会自动连接'
}
export function Dialogs({d}:{d:Dialog}){
 if(d.kind==='organization')return <Organization d={d}/>
 if(d.kind==='slate')return <AppointmentSheet id={d.key!}/>
 if(d.kind==='field')return <FieldForm request={d.request}/>
 if(d.kind==='sight')return <SightView full/>
 if(d.kind==='journal')return <Journal full/>
 if(d.kind==='track')return <TrackViewer key={d.kind}/>
 if(d.kind==='advance')return <Advance/>
 if(d.kind==='saves')return <Saves game={d.mode==='game'||d.mode==='resume'} resume={d.mode==='resume'}/>
 if(d.kind==='held')return <HeldMessages/>
 if(d.kind==='usage')return <Usage id={d.key!}/>
 if(d.kind==='model')return <Model/>
 if(d.kind==='bridge')return <Bridge/>
 if(d.kind==='policy')return <Policy/>
 if(d.kind==='room')return <RoomForm d={d}/>
 if(d.kind==='finance'||d.kind==='brief')return <Report finance={d.kind==='finance'}/>
 if(d.kind==='role')return <RoleForm d={d}/>
 if(d.kind==='profile')return <Profile a={d.role!}/>
 if(d.kind==='office')return <OfficeForm d={d}/>
 if(d.kind==='appoint')return <Appoint d={d}/>
 if(d.kind==='commission')return <Commission d={d}/>
 if(d.kind==='draft')return <DraftForm d={d}/>
 if(d.kind==='return'||d.kind==='outcome')return <Feedback d={d}/>
 return null
}
function HeldMessages(){
 const {c,outbox,notify,choose,open}=useC()
 return <Modal title="暂存消息" caption="这些追问尚未发出，只保留在本页。切回原会场后可以重新核对，刷新或关闭网页会清空暂存。">
  {outbox.held.map(item=>{
    const r=c.rooms.find(x=>x.id===item.room)
    const returnable=r&&c.depth!=='off'&&c.turn===item.turn&&r.stage!=='休会'&&r.members.length>0
    return <div className="box heldMessage" key={item.id}>
     <strong>{item.title}　{item.turn?'第 '+item.turn+' 回合':'本场'}</strong>
     <small>{item.discuss?'只讨论 · ':''}{item.recipients.length?'已点名 '+item.recipients.join('、'):r?.mode==='private'?'私聊':'按席次发言'}</small>
     <textarea readOnly aria-label="尚未发出的原文" rows={3} value={item.text} onFocus={e=>e.currentTarget.select()}/>
     <div className="line wrap">
      {returnable&&<button className="outline" onClick={()=>choose(r)}>回原会场</button>}
      <button onClick={async e=>{
        const area=e.currentTarget.closest('.heldMessage')?.querySelector('textarea')
        try{await navigator.clipboard.writeText(item.text);notify('原文已复制，请核对发言对象')}
        catch{area?.focus();area?.select();notify('已选中原文，可手动复制')}
      }}>复制原文</button><div className="grow"/>
      <button className="bare" onClick={()=>{outbox.remove(item.id);if(outbox.held.length===1)open(null)}}>撤回暂存</button>
     </div>
    </div>
  })}
 </Modal>
}
import {RealmSelect} from './realmSelect'
const resumeText={snapshot:'存档内容一致',bookmark:'本战役书签',similar:'仅派系与回合相同'}
const matched=(x:SaveRow)=>x.resume==='snapshot'||x.resume==='bookmark'
function Saves({game,resume}:{game:boolean,resume:boolean}){
 const {c,list,bridge,run,busy,notify,hasReview,csrf}=useC()
 const [tab,pick]=useState(game?'游戏存档':'议会档案'),[seq,refresh]=useState(0)
 const [entry]=useState(()=>({id:c.id,rev:c.rev,turn:c.turn}))
 const [files,set]=useState<SaveRow[]>([])
 const [query,search]=useState(''),[loading,mark]=useState(game),[attempted,markAttempt]=useState(false)
 const [confirm,select]=useState<{row:SaveRow,session:string}>()
 const [booting,waitForMenu]=useState<{id:string,end:number,csrf:string,book:string,rev:number}>()
 const [time,now]=useState(Date.now)
 useEffect(()=>{
   if(!booting)return
   const id=setInterval(()=>now(Date.now()),1000)
   return ()=>clearInterval(id)
 },[booting])
 useEffect(()=>{
   const request=new AbortController()
   mark(true)
   const seeking=resume&&tab==='游戏存档'
   fetch('/api/files'+(tab==='游戏存档'?'?preview=1'+(seeking?'&resume='+encodeURIComponent(entry.id):''):''),{signal:request.signal})
    .then(async r=>{
       if(!r.ok)throw Error()
       const rows:SaveRow[]=await r.json()
       if(request.signal.aborted)return
       set(rows)
       if(seeking&&!attempted){
          markAttempt(true)
          const hits=rows.filter(matched)
          if(hits.length===1&&hits[0].check&&!bridge.live&&(bridge.canBoot||bridge.menu?.ready)){
             select({row:hits[0],session:bridge.menu?.session||''})
          }
       }
    })
    .catch(()=>{if(!request.signal.aborted)notify('无法扫描存档目录')})
    .finally(()=>{if(!request.signal.aborted)mark(false)})
   return ()=>request.abort()
 },[seq,tab])
 const shown=files.filter(x=>[x.file,x.location,x.info?.name,x.info?.race,x.info?.map,x.info?.history,x.info?'第'+x.info.turn+'回合':''].join(' ').toLowerCase().replace(/\s/g,'').includes(query.toLowerCase().replace(/\s/g,'')))
 const l=bridge.live,menu=bridge.menu
 // The one-time continuation lives only inside this open confirmation.
 // Closing the dialog, changing campaigns or restarting the service cancels it.
 useEffect(()=>{
   if(!booting||!confirm||busy)return
   if(c.id!==booting.book||c.rev!==booting.rev||csrf!==booting.csrf||l||Date.now()>booting.end){
     waitForMenu(undefined);select(undefined)
     notify('未按预期进入主菜单，已取消后续读档。请检查游戏后重新选择。')
     return
   }
   if(!menu?.ready)return
   waitForMenu(undefined);select(undefined)
   run({op:'loadGame',key:confirm.row.key,file:confirm.row.file,fileCheck:confirm.row.check,session:menu.session,confirm:true,launch:booting.id},{close:true})
 },[booting,confirm,time,busy,c.id,c.rev,csrf,l,menu?.ready,menu?.session])
 if(booting&&confirm)return <Modal title="等待游戏主菜单" caption="已直接启动 Steam 版战锤 3。开场动画结束、主菜单就绪后，网页将核对并载入以下文件。">
   <div className="box"><strong>{confirm.row.file}</strong><p>等待主菜单 · 最多再等 {Math.max(0,Math.ceil((booting.end-time)/1000))} 秒</p>
   <small>请保持此窗口打开。关闭或取消只会停止后续读档，已经启动的游戏会保留。</small></div>
   <footer className="formBtns"><button onClick={()=>{waitForMenu(undefined);select(undefined)}}>取消后续读档</button></footer>
 </Modal>
 if(confirm){
   const {row:x,session}=confirm,cold=!session,valid=!l&&(!resume||entry.id===c.id&&entry.turn===c.turn&&entry.rev===c.rev)&&(cold?bridge.canBoot:menu?.ready&&menu.session===session)
   const start=async()=>{
     const result=await run({op:'bootGame',key:x.key,file:x.file,fileCheck:x.check,confirm:true})
     if(result?.launch){
       const at=Date.now()
       now(at);waitForMenu({id:result.launch,end:at+390000,csrf,book:c.id,rev:c.rev})
     }
   }
   return <Modal title={cold?'启动游戏并载入':'在游戏中载入'} caption={cold?'请保持 Steam 登录。网页将直接启动《战锤 3》，跳过启动器，待主菜单就绪后载入此档。':'从单机主菜单打开指定存档，等待实机核验。'}>
    <div className="box">{x.resume&&<small className={matched(x)?'notice':'warn'}>{resumeText[x.resume]} · {matched(x)?'以实际存档时间为准':'尚未核对分支'}</small>}<strong>{x.file}</strong>
    {x.info&&<p>第 {x.info.turn} 回合 · {x.info.name} · {x.info.race} · {x.info.map}{x.info.gold!=null?' · 国库 '+comma(x.info.gold):''}</p>}
    <small>{x.info?.history}　{new Date(x.modified).toLocaleString('zh-CN')}</small></div>
    <p>会切换到该存档的议会。只有实机标记和战役数据相符时才自动连接。旧指令和委任不会恢复。</p>
    {cold&&<p>快速启动本次仅加载「王冠议会」，不会改写模组清单。若该存档依赖其他模组，请取消并从模组管理器按原配置启动。</p>}
    {!valid&&!busy&&<p className="warn">游戏状态已变化，请返回列表重新选择。</p>}
    <footer className="formBtns"><button disabled={!!busy} onClick={()=>select(undefined)}>返回列表</button>
    <button className="gold" disabled={!!busy||!valid} onClick={()=>cold?start():run({op:'loadGame',key:x.key,file:x.file,fileCheck:x.check,session,confirm:true},{close:true})}>{busy?'正在核对文件…':cold?'确认启动并载入':'确认在游戏中载入'}</button></footer>
   </Modal>
 }
 return <Modal title="切换存档" caption={bridge.canBoot?'点击文件名查阅历史。要直接进入战役，在「游戏存档」中选「启动并载入」。':'点击文件名查阅历史。单机主菜单就绪时，可另选「载入游戏」。'} wide>
 <div className="box line wrap"><PlugZap/><div className="grow"><strong>{l?(l.kind==='campaign'?'已发现战役 · 第 '+l.turn+' 回合':'已发现单机遭遇战'):(menu?.ready?'主菜单已就绪':menu?'正在等待游戏':bridge.gameDir?'王冠议会 · '+modLabel(bridge):'尚未发现游戏')}</strong><small>{l?.faction||(menu?.ready?'请选择本地单人存档':modHelp(bridge))}</small></div>{(menu?.ready||bridge.canBoot)&&!l?<button className="gold" disabled={!!busy} onClick={()=>pick('游戏存档')}>{menu?.ready?'选择战役':'选档启动'}</button>:<button className="gold" disabled={!!busy||!l} onClick={()=>run({op:'attach'})}>连接当前实机</button>}</div>
 <div className="tabs line wrap">{['议会档案','游戏存档','手动建立'].map(t=><button className={tab===t?'chosen':''} key={t} onClick={()=>pick(t)}>{t}{t==='游戏存档'?' · '+files.length:''}</button>)}<a target="_blank" rel="noreferrer" className="atlasLink" href={'/atlas.html#'+realm(c.race).key}>种族图鉴 ↗</a></div>
 {hasReview&&tab==='议会档案'&&<div className="reviewLinks">
  <a className="bookLink" href="/review/" target="_blank" rel="noreferrer">伊泰恩 · 四回合实录 <span>只读复盘 ↗</span></a>
  <a className="bookLink trialLink" href="/review/field.html" target="_blank" rel="noreferrer">洛瑟恩 · 对话指挥 <span>实战日志 ↗</span></a>
  <a className="bookLink branchLink" href="/review/branches.html" target="_blank" rel="noreferrer">伊泰恩 · 读档与会谈 <span>分支对照 ↗</span></a>
  <a className="bookLink branchLink" href="/annals.html#union" target="_blank" rel="noreferrer">凤凰王庭 · 传奇领主 <span>合邦实录 ↗</span></a>
  <a className="bookLink" href="/embers.html" target="_blank" rel="noreferrer">万魔岩下 · 独眼战兽群 <span>随军营地 ↗</span></a>
  <a className="bookLink sallyLink" href="/lysean.html" target="_blank" rel="noreferrer">莱森之塔 · 突围战 <span>实战回看 ↗</span></a></div>}
 {tab==='议会档案'?<div className="fileList">{list.map(x=><button key={x.id} disabled={!!busy} className={'fileRow '+(x.id===c.id?'chosen':'')} onClick={()=>run({op:'choose',id:x.id})}>
 <img className="saveCover" alt="" loading="lazy" src={artwork(realm(x.race))}/><div><strong>{x.name} · {x.source==='encounter'?(x.date?new Date(x.date).toLocaleString('zh-CN',{hour12:false}):'实机记录'):'第 '+x.turn+' 回合'}</strong><small>{x.file?(x.source==='live'?'起始文件 · ':'')+x.file:x.race+' · '+x.map}{x.session&&' · 场次 '+x.session.slice(-6)}</small></div><div className="grow"/><span className="rank">{x.outcome?{win:'胜利',loss:'战败',draw:'平局'}[x.outcome]:x.ended?'已结算':sourceNames[x.source]}</span>{x.id===c.id?<Check/>:<ChevronRight/>}</button>)}</div>:tab==='游戏存档'?<>
 <div className="line wrap"><label className="likeBtn"><Upload/>选择 .save 文件<input type="file" hidden accept=".save,.save_multiplayer" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];if(f)run({op:'upload'},{url:'/api/import?name='+encodeURIComponent(f.name),raw:f})}}/></label><button onClick={()=>refresh(seq+1)}><RefreshCw/>重新扫描</button></div>
 <p>离线时可以查阅和议事。{bridge.canBoot?'保持 Steam 登录，选择「启动并载入」可直接进入单人战役。':menu?.ready?'点击「载入游戏」并确认后，才会让游戏打开所选文件。':'实机同步需要进入同一份单人战役。'}</p>
 <input className="saveFilter" type="search" aria-label="筛选游戏存档" placeholder="查找文件、派系、回合或战斗方式" value={query} onChange={e=>search(e.target.value)}/>
 {loading&&<small>{resume?'核对近期存档和本战役书签…':'读取近期存档摘要…'}</small>}
 {resume&&!loading&&<p className={files.some(matched)?'notice':'warn'}>{files.some(matched)?'找到 '+files.filter(matched).length+' 份相符的存档，已排在前面。请核对保存时间。':'近期存档中没有查到可确认的书签。请核对文件，同派系同回合也可能是另一条分支。'}</p>}
 <div className="fileList">{shown.map(x=><div className="saveLine" key={x.key}><button className="fileRow" disabled={!!busy} onClick={()=>run({op:'file',key:x.key})}><FileText/><div>{x.resume&&<small className={matched(x)?'notice':'warn'}>{resumeText[x.resume]}</small>}<strong>{x.file}</strong>
 {x.info&&<small className="saveInfo">第 {x.info.turn} 回合　{[x.info.name,x.info.race,x.info.map,x.info.season].filter(Boolean).join(' · ')}</small>}
 {x.info?.history&&<small className="saveHistory">{x.info.history}{x.info.gold!=null?'　国库 '+comma(x.info.gold):''}</small>}
 <small>{x.location} · {new Date(x.modified).toLocaleString('zh-CN')} · {(x.size/1048576).toFixed(1)} MB</small></div><div className="grow"/><ChevronRight/></button>
 {menu?.ready&&!l&&x.location==='本地'&&x.file.endsWith('.save')&&<button disabled={!!busy} onClick={()=>select({row:x,session:menu.session})}>载入游戏</button>}
 {bridge.canBoot&&!menu&&!l&&x.location==='本地'&&x.file.endsWith('.save')&&<button disabled={!!busy} onClick={()=>select({row:x,session:''})}>启动并载入</button>}
 {bridge.match&&c.source==='live'&&<button disabled={!!busy} onClick={()=>run({op:'supplement',key:x.key},{close:true})}>补充本场</button>}</div>)}</div>
 {!loading&&!shown.length&&<Empty>{files.length?'没有符合条件的存档。':'未找到本地存档，可以手动选择文件。'}</Empty>}</>:<form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);run({op:'manual',...Object.fromEntries(form),turn:Number(form.get('turn'))})}}>
 <RealmSelect initial={c.race}/>
 <div className="pair"><Field label="派系名称"><input name="name" required maxLength={80} placeholder="例如伊泰恩"/></Field><Field label="回合"><input name="turn" type="number" required defaultValue="1" min="1" max="99999"/></Field></div>
 <Field label="战役地图"><input name="map" required defaultValue="超凡帝国" maxLength={80}/></Field>
 <Submit>建立独立规划档案</Submit></form>}
 {busy&&<p>正在读取，请稍候…</p>}
 </Modal>
}
function Model(){
 const {settings,run,codexAuth,hasCodex,hasKey,hasCompat}=useC()
 const [p,set]=useState(settings),[clear,erase]=useState(false),[clearCompat,eraseCompat]=useState(false)
 const [key,input]=useState(''),[compat,token]=useState('')
 const options=[['codex','本机 Codex',codexAuth==='chatgpt'?'ChatGPT 已登录 · 使用当前额度':hasCodex?'请使用 ChatGPT 登录':'未发现 CLI'],['openai','OpenAI API',hasKey?'密钥已设置':'需要密钥'],['compatible','兼容 API',hasCompat?'密钥已设置':'Chat Completions'],['offline','本地规则','不联网 · 零用量']] as const
 return <Modal title="模型与绘图" caption="仅发言、AI 拟任和手动绘图会请求服务。批准政务卡时不再询问模型。" wide>
 <form onSubmit={e=>{e.preventDefault();run({op:'configure',prefs:p,key,compat,clear,clearCompat},{close:true})}}>
 <div className="options">{options.map(([v,n,sub])=><button type="button" key={v} className={p.provider===v?'chosen':''} onClick={()=>set({...p,provider:v})}><strong>{n}</strong><small>{sub}</small></button>)}</div>
 {p.provider==='codex'&&<Field label="Codex 模型" tip="留空沿用 CLI 的可用默认模型。调用采用临时只读会话，按当前账号额度结算。"><input placeholder="自动选择" value={p.model} onChange={e=>set({...p,model:e.target.value})}/></Field>}
 {p.provider==='offline'&&<p>使用本地规则解读预留金额、免税、任命、报告等短指令。自由对话与人物生成需要模型。</p>}
 {p.provider==='openai'&&<Field label="OpenAI 文本模型"><input value={p.apiModel} required onChange={e=>set({...p,apiModel:e.target.value})}/></Field>}
 <div className="pair">
 <Field label="绘图服务"><select value={p.imageHost} onChange={e=>set({...p,imageHost:e.target.value as typeof p.imageHost})}><option value="codex">Codex · 当前登录</option><option value="openai">OpenAI Images</option><option value="compatible">兼容 Images</option></select></Field>
 {p.imageHost==='codex'?<small>自动使用 Codex 内置绘图工具。不使用 API Key。</small>:<Field label="绘图模型"><input value={p.imageModel} onChange={e=>set({...p,imageModel:e.target.value})}/></Field>}</div>
 {(p.provider==='openai'||p.imageHost==='openai'||hasKey)&&<Field label="OpenAI API Key" tip="只向 api.openai.com 发送。留空保留当前设置。"><input type="password" autoComplete="new-password" value={key} placeholder={hasKey?'已设置，留空保留':'sk-…'} onChange={e=>input(e.target.value)}/>{hasKey&&<span className="line"><input type="checkbox" checked={clear} onChange={e=>erase(e.target.checked)}/>清除本机官方密钥</span>}</Field>}
 {(p.provider==='compatible'||p.imageHost==='compatible'||hasCompat)&&<div className="box">
 <Field label="兼容服务 Base URL" tip="须支持 /chat/completions，绘图另需 /images/generations 返回 b64_json。更换地址会清除旧密钥。"><input type="url" placeholder="https://example.com/v1" required={p.provider==='compatible'||p.imageHost==='compatible'} value={p.baseURL} onChange={e=>set({...p,baseURL:e.target.value,requestUsage:false})}/></Field>
 <div className="pair"><Field label="兼容文本模型"><input required={p.provider==='compatible'} value={p.compatModel} onChange={e=>set({...p,compatModel:e.target.value})}/></Field><Field label="独立密钥"><input value={compat} type="password" autoComplete="new-password" placeholder={hasCompat?'留空保留':'本地无密钥服务可留空'} onChange={e=>token(e.target.value)}/></Field></div>
 {p.provider==='compatible'&&<><label className="line"><input type="checkbox" checked={!!p.requestUsage} onChange={e=>set({...p,requestUsage:e.target.checked})}/>请求流式用量回执</label><small>需要兼容服务支持 stream_options.include_usage。若开启后请求失败，请关闭此项。</small></>}
 {hasCompat&&<label className="line"><input type="checkbox" checked={clearCompat} onChange={e=>eraseCompat(e.target.checked)}/>清除兼容服务密钥</label>}</div>}
 <small>密钥由本机 Windows 账户加密保存，重启后可继续使用。联网时会向所选服务发送本次会议所需的游戏摘要、人设及对话，绘图只发送人物描述。仅手动选用 API 时按该服务的价格收费。Codex 不会自动改用 API。</small>
 <Submit>保存配置</Submit></form></Modal>
}
function Bridge(){
 const {bridge:b,c,open}=useC()
 return <Modal title="游戏连接" caption="通过本机脚本交换数据，无需聚焦游戏窗口。">
 <div className="box"><div className="line"><i className={'dot '+(b.match?'good':'')}/><strong>{b.reason}</strong></div>
 {[['游戏目录',b.gameDir?'已找到':'未找到'],['本地模组 · 管理器',modLabel(b)],['当前游戏',b.live||b.menu?'议会已载入':'未收到脚本回应'],['当前页面',sourceNames[c.source]+' · '+c.name],['游戏心跳',b.live?(b.live.kind==='campaign'?'战役':'遭遇战')+' · '+b.live.seq:'无'],['会话核对',b.match?'一致':'未匹配']].map(([n,x])=><div className="record" key={n}>{n}<span>{x}</span></div>)}</div>
 <p>① {modHelp(b)}。更改模组开关后须重启游戏，个人议事档案会保留。</p>
 <p>② 已打开游戏时，连接当前实机或在主菜单选择「载入游戏」。单独点文件名不会让游戏读档。要换到另一场实机战役，请先在游戏内保存并返回主菜单。</p>
 <p>③ 点击政务卡的批准按钮后，只有标注“写入游戏”的动作会发送。“游戏已确认”表示游戏读回了实际状态。人员、保留金和规划保存在议会。</p>
 {c.warning&&<p className="warn">{c.warning}</p>}
 <div className="line wrap"><button onClick={()=>open({kind:'policy'})}>政务设置</button><button className="gold" onClick={()=>open({kind:'saves'})}>管理档案</button></div>
 </Modal>
}
function Policy(){
 const {c,run}=useC()
 const [depth,set]=useState(c.depth),[events,toggle]=useState(c.personaEvents)
 const [system,setSystem]=useState<Regime>(c.regime||'auto')
 const draft={...c,regime:system},mobile=regime(draft)==='mobile'
 const positions=(s:string)=>localNames(c.race,s,regime(draft)).join('、')
 const notes={off:'停止议事与发令，保留档案',central:'仅开中央会议，按需增设地方',province:mobile?'随军制不自动组建行省机构':'各省配'+positions('p:'),town:mobile?'仅按需为指定据点组班':'各省及每城增设'+positions('r:')}
 return <Modal title="议会设置" caption={c.name+' · 设置仅影响本战役'} wide>
 <form onSubmit={e=>{e.preventDefault();run({op:'policy',depth,regime:system,events,note:new FormData(e.currentTarget).get('note')},{close:true})}}>
 <label className="line">组织方式<select aria-label="组织方式" value={system} onChange={e=>setSystem(e.target.value as Regime)}>{regimes.map(k=><option key={k} value={k}>{regimeNames[k]}{k==='auto'?' · '+regimeNames[regime({...c,regime:'auto'})]:''}</option>)}</select></label>
 <p>{regimeHint(draft)}</p>
 <h3>建模范围</h3><div className="options">{(Object.keys(depths) as Depth[]).map(k=><button type="button" key={k} className={depth===k?'chosen':''} onClick={()=>set(k)}><strong>{depths[k]}</strong><small>{notes[k]}</small></button>)}</div>
 <p>本方共有 {provinces(c).length} 个行省、{c.towns.length} 座城镇。本地按需补齐空缺席位，不额外请求模型。调低档位时保留已任命的官员，可逐一调回人才库。只有受邀者会发言。</p>
 <label className="line"><input type="checkbox" checked={events} onChange={e=>toggle(e.target.checked)}/>失守剧情 · 允许城镇官员阵亡或失踪</label>
 <small>独立剧情模拟。失守时每名城镇官员有 10% 概率阵亡，20% 概率失踪，其他人冻结职权，不影响游戏角色。</small>
 <Field label="长期方针" tip={culture(c.race)}><textarea rows={4} name="note" defaultValue={c.note} maxLength={2000} placeholder="写下本战役的长期方针，提供给每一次会议与私聊。"/></Field>
 <Submit>应用设置</Submit>
 </form></Modal>
}


function RoomForm({d}:{d:Dialog}){
 const {c,run}=useC()
 const r=d.room
 const battle=r?r.mode==='battle':d.mode==='battle'
 const people=c.roles.filter(a=>activeRole(c,a)&&a.kind===(battle?'battle':'strategy'))
 const [members,set]=useState((r?.members||d.members)?.filter(k=>people.some(a=>a.id===k))||people.slice(0,3).map(a=>a.id))
 const [q,search]=useState('')
 const move=(i:number,by:number)=>{const next=[...members];next.splice(i+by,0,next.splice(i,1)[0]);set(next)}
 return <Modal title={r?'调整议题与席次':battle?'召集战术会议':'召集专题会议'} caption="按所选顺序发言。最多 40 人，可在会议中另行点名。" wide>
 <form onSubmit={e=>{e.preventDefault();run({op:r?'agenda':'council',room:r?.id,mode:battle?'battle':'team',members,...Object.fromEntries(new FormData(e.currentTarget))},{close:true})}}>
 <Field label="会议名称"><input required maxLength={80} name="title" defaultValue={r?.title||d.title||(battle?'战术会议':'专题会议')}/></Field>
 <Field label="本次议题"><input required maxLength={80} name="topic" defaultValue={r?.topic||d.topic} placeholder="例如，洛瑟恩建设优先级"/></Field>
 <div className="line wrap"><h3>出席人员 · {members.length}</h3><div className="grow"/><button type="button" onClick={()=>set([])}>清空</button><label className="search"><input placeholder="搜索姓名或职务" value={q} onChange={e=>search(e.target.value)}/></label></div>
 <div className="memberList">{[...members.map(k=>people.find(a=>a.id===k)!),...people.filter(a=>!members.includes(a.id))].filter(a=>a&&(a.name+a.title).includes(q)).map(a=>{
 const i=members.indexOf(a.id)
 return <div className="line" key={a.id}><label className="line grow"><input type="checkbox" checked={i>=0} onChange={()=>set(i>=0?members.filter(k=>k!==a.id):[...members,a.id])}/><Face a={a} size={36}/>{a.name}<small>{a.title}</small></label>
 {i>=0&&<><b>{i+1}</b><button type="button" title="上移" className="icon" disabled={!i} onClick={()=>move(i,-1)}><ArrowUp/></button><button type="button" title="下移" className="icon" disabled={i===members.length-1} onClick={()=>move(i,1)}><ArrowDown/></button></>}</div>
 })}</div>
 <Submit disabled={!members.length||members.length>40}>{r?'确认调整':'召集会议'}</Submit></form></Modal>
}
import {departmentAccount} from '../shared/accounts'
import {digestTurn} from '../shared/brief'
function Report({finance}:{finance:boolean}){
 const {c,open,nav}=useC()
 const latest=c.ledger.at(-1),prev=c.ledger.at(-2)
 const mobile=regime(c)==='mobile',resourceLog=c.ledger.some(l=>balances(l).length)
 const delta=latest?.gold!=null&&prev?.gold!=null?latest.gold-prev.gold:null
 const waiting=c.orders.filter(x=>x.turn===c.turn&&x.status==='pending')
 const gov=c.roles.find(x=>activeRole(c,x)&&x.duty==='内政')
 const go=()=>{open(null);nav('议事录')}
 return <Modal title={finance?'财政报表':'第 '+c.turn+' 回合简报'} caption={c.name+' · '+sourceNames[c.source]+' · '+(latest?new Date(latest.at).toLocaleString('zh-CN'):'本回合')} wide>
 <div className="box"><div className="metrics">
 {[[currency(c.race),c.gold],['预计净收入',c.income],['议会保留金',c.reserve],['可议预算',c.gold==null?null:Math.max(0,c.gold-c.reserve)]].map(([n,v])=><div key={n as string}><small>{n}</small><strong>{comma(v as number|null)}</strong></div>)}</div>
 <Stock c={c} detail/>
 <small>{gov?.title||'财政负责人'} · {gov?.name||'暂缺'}　{delta!=null?'较上次记录 '+(delta>0?'+':'')+comma(delta):'尚无跨回合对照'}</small></div>
 {finance?<><h3>历回合账本</h3>
 <div className="table"><table><thead><tr>{['回合',currency(c.race),'预计净收入','预留',mobile?'据点':'城镇',...(resourceLog?['派系专属资源']:[])].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {c.ledger.slice().reverse().map(x=><tr key={x.turn}><td>{x.turn}</td><td>{comma(x.gold)}</td><td>{comma(x.income)}</td><td>{comma(x.reserve)}</td><td>{x.count}</td>{resourceLog&&<td>{balances(x).map(z=>z.name+' '+comma(z.value)).join(' · ')||'—'}</td>}</tr>)}</tbody></table></div>
 <small>每回合保留最近一次观测。国库变化包含本期收支和一次性支出，不能等同于预计净收入。预留不会锁定游戏资金。</small>
 {mobile?<><h3>随军营地与据点</h3>
 {c.armies.filter(a=>a.staff?.horde).map(a=><div className="record" key={a.key}><strong>{a.staff?.name||a.name}</strong>
 <span>{a.staff?.camp?.buildings.join('、')||'营地待核实'}　维护费 {comma(a.staff?.upkeep??null)}</span></div>)}
 {!c.towns.length&&<small>尚无固定据点。营地随军团移动，发展点归各自的营地。</small>}</>:<h3>地方与税制</h3>}
 {c.towns.map(t=><div className="record" key={t.key}><strong>{t.name} · {t.province||'行省未知'}</strong><span>{t.exempt==null?'税制未核实':t.exempt?'免税':'征税'}　城镇收入 {comma(t.wealth??null)}</span></div>)}
 <h3>本回合部门建设预算</h3>
 <small>额度是审批上限。未限额部门仍受国库和保留金约束。游戏里你手动下达的指令不计入部门。</small>
 {c.offices.map(d=>{
   const a=departmentAccount(c,d)
   return <div className="record" key={d.id}><strong>{d.name}</strong><span>已支 {comma(a.spent)}{a.committed>0?'　待核实 '+comma(a.committed):''}　{a.cap==null?'未设上限':'可批 '+comma(a.remaining)+' / '+comma(a.cap)}</span></div>
 })}</>:<>
 <h3>一页要务</h3>
 <p>{mobile?'固定据点 '+c.towns.length+' 处，随军营地 '+c.armies.filter(a=>a.staff?.horde).length+' 处。':'辖区有 '+provinces(c).length+' 个行省、'+c.towns.length+' 座城镇。'}{c.armyCount!=null?'现有 '+c.armyCount+' 支军队。':''}{c.gold!=null&&c.gold<c.reserve?'国库已低于保留金。':''}{(c.income||0)<0?'预计本回合出现赤字。':''}</p>
 {digestTurn(c).map(x=><p key={x.kind}><strong>{x.kind}</strong>　{x.body}</p>)}
 {c.news.filter(x=>!x.includes('自动结算')&&!x.includes('实时战斗')&&!x.includes('游戏战报')).slice(-3).map((s,i)=><p key={i}>◇ {s}</p>)}
 <h3>请裁决 · {waiting.length}</h3>
 {waiting.slice(0,5).map(x=><div className="record" key={x.id}><strong>{c.roles.find(a=>a.id===x.owner)?.name}</strong><span>{impact(c,x)}</span></div>)}
 {waiting.length>5&&<p>另有 {waiting.length-5} 项</p>}
 <h3>回执与异常</h3>
 {c.orders.filter(x=>x.turn===c.turn&&x.result).slice(0,4).map(x=><p key={x.id}>{x.title} · {x.result}</p>)}
 {!c.orders.some(x=>x.turn===c.turn&&x.result)&&<small>暂无办理结果</small>}
 {c.relations?.length?<details><summary>已接触势力 · 外交关系 {c.relations.length}</summary>{c.relations.map((x,i)=><div key={i} className="record">{x.a} · {x.b}<span>{x.state==='war'?'战争':'盟友'}</span></div>)}</details>:null}
 </>}
 <div className="formBtns"><button onClick={()=>open({kind:finance?'brief':'finance'})}>{finance?'回合简报':'财政报表'}</button><button className="gold" onClick={go}>查看全部政务卡</button></div>
 </Modal>
}
function Feedback({d}:{d:Dialog}){
 const {run}=useC()
 const o=d.order
 return <Modal title={o?'批示并退回':'记录一场胜负'} caption={o?.title||'手动通报只影响议会人物与简报，不改动游戏。'}>
 <form onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget);run(o?{op:'return',order:o.id,note:v.get('note')}:{op:'outcome',win:v.get('win')==='1',text:v.get('note')},{close:true})}}>
 {!o&&<Field label="战斗结果"><select name="win"><option value="1">胜利</option><option value="0">失利</option></select></Field>}
 <Field label={o?'修改意见':'战报摘要'}><textarea name="note" required autoFocus rows={4} maxLength={o?600:80} placeholder={o?'例如，保留金改成 1,500，再报给我。':'例如，守住了洛瑟恩。'}/></Field>
 <Submit>{o?'退回承办人':'记入战报'}</Submit></form></Modal>
}

import {edictDetail} from '../shared/edicts'
function DraftForm({d}:{d:Dialog}){
 const {c,run,active}=useC()
 const r=d.room||active!
 const kind=r?.mode==='battle'||r?.mode==='private'&&c.roles.find(x=>x.id===r.members[0])?.kind==='battle'?'battle':'strategy'
 const people=c.roles.filter(a=>activeRole(c,a)&&a.kind===kind&&(r?.mode!=='private'||r.members.includes(a.id)))
 const [v,set]=useState<Draft>(d.draft||seedDraft(kind==='battle'?'group':'plan',people.find(a=>r?.members.includes(a.id))?.id||people[0]?.id||'',''))
 const patch=(p:Partial<Draft>)=>set({...v,...p})
 const typesList:(keyof typeof types)[]=kind==='battle'?['group','guard','hire','report','plan']:['plan','reserve','tax','staff','hire','report']
 if(kind==='strategy'&&c.source==='demo')typesList.push('invest')
 if(kind==='strategy'&&c.source==='live'){
   if(c.armies.some(a=>a.character&&a.movement)){
     typesList.push('march')
     if(c.hostiles?.length)typesList.push('assault')
     if(c.targets?.length)typesList.push('siege')
   }
   if(c.research?.available.length)typesList.push('research')
 }
 const dispatch=['march','assault','siege'].includes(v.type)
 const eligible=(type:Draft['type'])=>people.filter(a=>type==='research'?a.duty==='科技':
   !['march','assault','siege'].includes(type)||a.duty==='军事'||a.duty==='将军'&&c.commissions.some(q=>q.until==null&&q.who===a.id))
 const changeType=(type:Draft['type'])=>{
    const opts=eligible(type)
    set(seedDraft(type,opts.find(a=>a.id===v.owner)?.id||opts[0]?.id||'',type==='staff'?'市长':types[type]))
 }
 if(kind==='strategy'&&c.towns.some(x=>x.managed!==undefined))typesList.push('manage')
 if(kind==='strategy'&&c.towns.some(x=>x.projects?.length))typesList.push('build')
 if(kind==='strategy'&&c.towns.some(x=>x.edicts?.length))typesList.push('edict')
 if(kind==='battle'&&c.units.some(x=>x.leased!==undefined))typesList.push('delegate')
 if(kind==='battle'&&(c.battle?.version||0)>=4&&c.battle?.phase==='conflict')typesList.push('move','patrol','engage')
 const town=localAction(v.type),tactical=inBattle(v.type)
 const city=c.towns.find(x=>x.key===v.target)
 const edict=v.type==='edict'?city?.edicts?.find(x=>x.key===v.units[0]):undefined
 const provincesWithEdicts=c.towns.filter(x=>x.full&&!x.snapshot&&x.edicts?.length)
 const targets=v.type==='edict'?provincesWithEdicts.filter(t=>t===city||
    (t.province!==city?.province&&t===(provincesWithEdicts.find(x=>x.major&&x.province===t.province)||provincesWithEdicts.find(x=>x.province===t.province)))):c.towns
 const units=c.units.filter(x=>v.type==='delegate'&&!v.enable?x.leased:x.active!==false)
 const attached=r?.turn===c.turn&&r.stage!=='休会'||r?.mode==='private'
 return <Modal title={d.order?'修改后重新呈报':'拟政务卡'} caption={r?.title+' · 提交后需另行批准。动作以本卡指定内容为准。'} wide>
 <form onSubmit={e=>{e.preventDefault();run({op:'draft',draft:v,room:r?.id,revisionOf:d.order?.id},{close:true})}}>
 {d.order&&<p>主席批示 · {d.order.comment}</p>}
 <div className="pair"><Field label="办理事项"><select value={v.type} onChange={e=>changeType(e.target.value as Draft['type'])}>{!typesList.includes(v.type)&&<option value={v.type} disabled>原选项已失效</option>}{typesList.map(t=><option value={t} key={t}>{types[t]}</option>)}</select></Field>
 <Field label="承办人"><select required value={v.owner} onChange={e=>patch({owner:e.target.value,...(dispatch?{units:[]}: {})})}><option value="">请选择</option>{eligible(v.type).map(a=><option value={a.id} key={a.id}>{a.name} · {a.title}</option>)}</select></Field></div>
 {dispatch&&<Field label="本方军团"><select value={v.units[0]||''} required onChange={e=>patch({units:[e.target.value]})}><option value="">请选择军团</option>{c.armies.filter(a=>a.character&&!!a.movement&&(c.roles.find(x=>x.id===v.owner)?.duty==='军事'||c.commissions.some(x=>x.until==null&&x.key===a.key&&x.who===v.owner))).map(a=><option value={a.key} key={a.key}>{a.name} · {a.general} · 行动力 {Math.round(a.movement!)}%</option>)}</select></Field>}
 {v.type==='march'&&<Field label="大地图目的地（X, Y）"><input required value={v.target} placeholder="例如 242, 520" onChange={e=>patch({target:e.target.value.replace('，',',').replaceAll(' ','')})}/></Field>}
 {v.type==='assault'&&<Field label="可见敌军"><select required value={v.target} onChange={e=>patch({target:e.target.value})}><option value="">请选择</option>{c.hostiles?.map(x=><option key={x.key} value={x.key}>{x.name} #{x.key} · ({x.x}, {x.y})</option>)}</select></Field>}
 {v.type==='siege'&&<Field label="可见交战城镇"><select required value={v.target} onChange={e=>patch({target:e.target.value})}><option value="">请选择</option>{c.targets?.map(x=><option key={x.key} value={x.key}>{x.name} · {x.faction} · ({x.x}, {x.y})</option>)}</select></Field>}
 {v.type==='research'&&<Field label="当前可研究项目"><select required value={v.target} onChange={e=>{const x=c.research?.available.find(t=>t.key===e.target.value);patch({target:x?.key||'',units:x?[String(x.turns)]:[],title:x?.name||''})}}><option value="">请选择科技</option>{c.research?.available.map(x=><option key={x.key} value={x.key}>{x.name} · {x.turns} 回合</option>)}</select></Field>}
 <Field label={['hire','staff'].includes(v.type)?'拟任职务':'案名'}><input required maxLength={80} readOnly={v.type==='edict'} value={v.type==='edict'?(city&&edict?city.province+' · '+edict.name:'选择行省与戒律后生成'):v.title} onChange={e=>patch({title:e.target.value})}/></Field>
 {town&&<Field label={v.type==='edict'?'完整控制的行省 · 点击后选中的城镇':['invest','build'].includes(v.type)?'城镇':'所辖城镇 · 税令与自动建设按行省生效'}><select value={v.target} required onChange={e=>{const t=c.towns.find(x=>x.key===e.target.value);patch({target:e.target.value,units:[],enable:v.type==='manage'?!t?.managed:!t?.exempt})}}><option value="">请选择</option>{targets.map(t=><option key={t.key} value={t.key}>{v.type==='edict'?t.province+' · '+t.name:t.name+' · '+t.province} {v.type==='tax'?(t.exempt==null?'税制未知':t.exempt?'免税中':'征税中'):''}</option>)}</select></Field>}
 {v.type==='build'&&<Field label="已核实的可建项目"><select required value={v.units.length?v.units[0]+':'+v.units[1]:''} onChange={e=>{const x=city?.projects?.find(p=>p.key+':'+p.slot===e.target.value);if(x)patch({amount:x.cost,units:projectUnits(x),title:x.name})}}><option value="">请选择</option>{city?.projects?.map(x=><option value={x.key+':'+x.slot} key={x.key+':'+x.slot}>{x.name} · {x.slot+1} 槽 · {quoteText(x)}</option>)}</select></Field>}
 {v.type==='edict'&&<Field label="行省戒律"><select required value={v.units[0]||''} onChange={e=>patch({units:[e.target.value],title:city?.edicts?.find(x=>x.key===e.target.value)?.name||'戒律'})}><option value="">请选择</option>{city?.edicts?.map(x=><option key={x.key} value={x.key} disabled={x.key===city.selectedEdictKey||x.key===city.edictKey}>{x.name}{x.key===city.edictKey?' · 生效中':x.key===city.selectedEdictKey?' · 已选':''}</option>)}</select></Field>}
 {['tax','guard','delegate','manage'].includes(v.type)&&<Field label="执行动作"><select value={v.enable?'1':'0'} onChange={e=>patch({enable:e.target.value==='1'})}><option value="1">{v.type==='tax'?'行省免税':v.type==='delegate'?'约 45 秒守点':'开启'}</option><option value="0">{v.type==='tax'?'恢复征税':v.type==='delegate'?'立即收回':'关闭'}</option></select></Field>}
 {['reserve','invest'].includes(v.type)&&<Field label="金币数"><input type="number" min={v.type==='reserve'?0:1} required max={999999999} value={v.amount} onChange={e=>patch({amount:+e.target.value})}/></Field>}
 {v.type==='hire'&&<Field label="下属姓名"><input required maxLength={80} value={v.target} onChange={e=>patch({target:e.target.value})}/></Field>}
 {v.type==='staff'&&<Field label="任职机构或辖区"><select value={v.target} required onChange={e=>patch({target:e.target.value})}>
 <option value="">请选择</option>{c.offices.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}{[...provinces(c).map(p=>'p:'+p),...c.towns.map(t=>'r:'+t.key)].map(k=><option value={k} key={k}>{scopeName(c,k)} · 地方岗位</option>)}</select></Field>}
 {v.type==='engage'&&<Field label="可见敌军" tip="审批时将重新检查目标可见性。"><select required value={v.target} onChange={e=>patch({target:e.target.value})}><option value="">选择接敌对象</option>{c.battle?.enemies?.filter(e=>e.valid).map(e=><option key={e.key} value={e.key}>#{e.key} {e.name} · {e.men} 人 ({e.x}, {e.z})</option>)}</select></Field>}
 {['move','patrol'].includes(v.type)&&<Field label={v.type==='move'?'目的地 X, Z':'巡逻两点 X1, Z1, X2, Z2'} tip="使用地图整数坐标。两处巡逻点至少相距 50，执行前复核可达性。"><input required value={v.target} placeholder={v.type==='move'?'例如 -120,30':'例如 -120,30,-100,110'} onChange={e=>patch({target:e.target.value.replace(/[，、]/g,',').replace(/\s/g,'')})}/></Field>}
 {tactical&&<><div className="line"><h3>指定部队 · {v.units.length}</h3><button type="button" onClick={()=>patch({units:[]})}>清空</button></div>
 <div className="unitGrid">{units.map(u=><label key={u.key} className="line"><input type="checkbox" checked={v.units.includes(u.key)} onChange={e=>patch({units:e.target.checked?[...v.units,u.key]:v.units.filter(k=>k!==u.key)})}/>#{u.key} {u.name}</label>)}</div>
 {!units.length&&<small>请先连接本场单机遭遇战。</small>}</>}
 {v.type==='edict'?<div className="box"><small>戒律与范围 · 采用实机数据</small>
   <p style={{whiteSpace:'pre-line'}}>{city&&edict?edictDetail(city,edict):'选择行省和一条可用戒律。'}</p></div>:<Field label={v.type==='staff'?'候选人姓名 · 留空由组织部在提交时提名':v.type==='hire'?'岗位职责':'理由与执行说明'}>
 <textarea rows={v.type==='staff'?1:3} maxLength={v.type==='staff'?80:1200} value={v.detail} onChange={e=>patch({detail:e.target.value})}/></Field>}
 {v.type!=='staff'&&<div className="box"><small>{c.source==='demo'?'演示推演':(engineAction(v.type)?'批准后写入本场游戏':'议会事务 · 不修改游戏')}</small>{impact(c,v)}</div>}
 {!attached&&<p className="warn">会议已休会，请先复会或另开会议。</p>}
 <Submit disabled={!attached||v.type==='edict'&&(!edict||edict.key===city?.selectedEdictKey||edict.key===city?.edictKey)||!typesList.includes(v.type)||!eligible(v.type).some(a=>a.id===v.owner)||(dispatch||tactical)&&!v.units.length}>提交审批</Submit></form></Modal>
}

function Advance(){
 const {c,bridge,open,run,busy}=useC()
 const [noted,check]=useState(false)
 const [initial]=useState(()=>({turn:c.turn,session:bridge.live?.session,control:JSON.stringify(bridge.live?.control)}))
 const l=bridge.live,t=l?.control
 const real=c.source!=='demo'&&c.source!=='manual'
 const pending=c.orders.filter(x=>x.turn===c.turn&&['pending','passed'].includes(x.status))
 const remaining=pending.length>0||t?.state==='warn'&&real
 const blocked=real&&(!bridge.match||!l||!l.active||l.turn!==c.turn||!t||t.state==='blocked'||l.session!==initial.session||JSON.stringify(t)!==initial.control)
 const ok=!blocked&&(!remaining||noted)&&!busy
 return <Modal title={real?'结束游戏回合':'推进本地回合'} caption={c.name+' · 第 '+c.turn+' 回合'}>
 <div className="box"><h3>{real?(bridge.match?'连接当前战役':'实机未匹配'):'本地议会'}</h3>
 <p>{real?'确认后立即向游戏发出一次结束回合请求。游戏会处理电脑势力的行动，等待下次我方回合后自动更新并召集会议。':'按当前议会档案推进一轮，不会向游戏发送指令。'}</p>
 {real&&<small className={blocked?'warn':'notice'}>{!bridge.match||!l?.active?bridge.reason:!t?'当前游戏脚本未报告回合控制，请在安装新版后重启游戏。':blocked?'游戏有强制事项或待办已变化，请先处理后重新打开窗口。':t.state==='warn'?'游戏有 '+t.count+' 个可略过的提示。':'游戏允许结束回合。'} {t?.title||''}</small>}</div>
 {!!pending.length&&<><h3>尚有 {pending.length} 份政务卡未办结</h3>{pending.slice(0,4).map(o=><div className="record" key={o.id}>{o.title}</div>)}</>}
 {remaining&&!blocked&&<label className="line warn"><input type="checkbox" checked={noted} onChange={e=>check(e.target.checked)}/>我已核对未结事项，同意略过提示并让未办决议过期</label>}
 <div className="formBtns"><button onClick={()=>open(null)}>取消</button><button disabled={!ok} className="gold" onClick={()=>run(real?{op:'endTurn',turn:initial.turn,session:initial.session,confirm:true,noted,target:t&&[t.state,t.count,t.notification].join(',')}:{op:'turn'},{close:true})}>{real?'确认结束游戏回合':'确认推进'}</button></div></Modal>
}
