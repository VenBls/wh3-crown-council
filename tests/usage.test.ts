import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readUsage} from '../server/usage.ts'
import {roomUsage,type ModelCall} from '../shared/usage.ts'
import type {Room} from '../shared/model.ts'

test('用量回执兼容 Codex 的两条通道、Responses 与 Chat Completions，不重复叠加子项',()=>{
 const expected={input:750,output:150,total:900,cached:400,reasoning:50}
 assert.deepEqual(readUsage({inputTokens:750,outputTokens:150,cachedInputTokens:400,reasoningOutputTokens:50,totalTokens:900}),expected)
 assert.deepEqual(readUsage({input_tokens:750,output_tokens:150,cached_input_tokens:400,reasoning_output_tokens:50}),expected)
 assert.deepEqual(readUsage({input_tokens:750,output_tokens:150,input_tokens_details:{cached_tokens:400},output_tokens_details:{reasoning_tokens:50},total_tokens:900}),expected)
 assert.deepEqual(readUsage({prompt_tokens:750,completion_tokens:150,prompt_tokens_details:{cached_tokens:400},completion_tokens_details:{reasoning_tokens:50},total_tokens:900}),expected)
})

test('零值占位、缺失、非法用量保留未知状态，原文和额外字段永不入账',()=>{
 for(const x of [null,[],true,undefined,{},'x',{input_tokens:10},{input_tokens:'8',output_tokens:2},{inputTokens:0,outputTokens:0},{input_tokens:9e10,output_tokens:3},{input_tokens:10,output_tokens:-2},{input_tokens:9.5,output_tokens:0},{inputTokens:9,outputTokens:10,totalTokens:12}]){
   assert.equal(readUsage(x),undefined)
 }
 assert.deepEqual(readUsage({input_tokens:9,output_tokens:0,cached_input_tokens:10,reasoning_output_tokens:5,extra:'sensitive'}),{input:9,output:0,total:9})
})

test('合写、补答和逐席辩论按请求记账，可分回合，旧消息和其他会场不混入',()=>{
 const first:ModelCall={kind:'joint',channel:'codex',seats:3,ms:7000,tokens:{input:450,output:150,total:600,cached:50}}
 const repair:ModelCall={kind:'repair',channel:'codex',seats:1,ms:2000,tokens:{input:20,output:10,total:30,reasoning:5}}
 const other:ModelCall={kind:'seat',channel:'compatible',seats:1,ms:900}
 const rooms=[{messages:[{turn:2,name:'史官'},{turn:3,name:'甲',calls:[first,repair]},{turn:3,name:'乙'},{turn:4,name:'甲',calls:[other]}]},{messages:[{turn:3,calls:[first]}]}] as Room[]
 const all=roomUsage(rooms[0])
 assert.equal(all.calls.length,3)
 assert.equal(all.reported,2);assert.equal(all.missing,1)
 assert.equal(all.total,630);assert.equal(all.input,470);assert.equal(all.output,160)
 assert.equal(all.cached,50);assert.equal(all.reasoning,5)
 assert.equal(roomUsage(rooms[0],4).reported,0)
 assert.equal(roomUsage(rooms[0],4).cached,undefined)
 assert.equal(roomUsage(rooms[0],3).missing,0)
 assert.equal(roomUsage(rooms[0],3).calls[0].by,'甲')
 assert.equal(roomUsage(rooms[1]).total,600)
 assert.equal(roomUsage(rooms[1],4).calls.length,0)
})
