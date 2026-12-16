import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {testHost} from './host.mjs'
import assert from 'node:assert/strict'
const port=39656,h=await testHost({port})
const c=new Client({name:'test',version:'1'})
try{
 await c.connect(new StdioClientTransport({command:process.execPath,args:['server/mcp.ts'],env:{...process.env,PORT:''+port}}))
 assert.equal((await c.listTools()).tools.length,4)
 const call=async(name,args={})=>{
   const r=await c.callTool({name,arguments:args})
   if(r.isError)throw Error(r.content[0].text)
   return JSON.parse(r.content[0].text)
 }
 const campaign=(await call('council_archives')).selected
 const x=await call('council_brief',{campaign})
 const room=x.meetings.find(r=>r.mode==='council').id
 const before=await call('council_minutes',{campaign,room})
 assert.ok(before.messages.length)
 assert.ok(!JSON.stringify(x).includes('csrf'))
 const args={campaign,room,revision:x.revision,draft:{type:'reserve',owner:'coin',title:'MCP 政务卡',amount:800,detail:'测试',target:'',enable:true,units:[]}}
 assert.equal((await call('council_propose',args)).submitted,true)
 assert.equal((await h.state()).c.reserve,0)
 assert.equal((await h.state()).c.orders[0].status,'pending')
 await assert.rejects(call('council_propose',args))
 assert.ok(!('issue' in x))
 console.log('MCP brief, minutes and approval-only proposal OK')
}finally{await c.close();await h.close()}

