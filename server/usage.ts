import type {TokenUse} from '../shared/usage.ts'
// A stream can carry repeated cumulative snapshots. These are replacements,
// never deltas. No prompt, untrusted string, thread id or credential is retained.
function object(x:unknown):Record<string,unknown>{
 return typeof x==='object'&&x&&!Array.isArray(x)?x as Record<string,unknown>:{}
}
const valid=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=1_000_000_000
export function readUsage(x:unknown):TokenUse|undefined{
 const r=object(x),input=r.inputTokens??r.input_tokens??r.prompt_tokens,output=r.outputTokens??r.output_tokens??r.completion_tokens
 if(!valid(input)||!valid(output)||!input&&!output)return
 const total=r.totalTokens??r.total_tokens??(input+output)
 if(!valid(total)||total<input+output)return
 const cached=r.cachedInputTokens??r.cached_input_tokens??object(r.input_tokens_details??r.prompt_tokens_details).cached_tokens
 const reasoning=r.reasoningOutputTokens??r.reasoning_output_tokens??object(r.output_tokens_details??r.completion_tokens_details).reasoning_tokens
 const t:TokenUse={input,output,total}
 if(valid(cached)&&cached<=input)t.cached=cached
 if(valid(reasoning)&&reasoning<=output)t.reasoning=reasoning
 return t
}
