export const contract = '0x6a156bb17046cb941b79ac7691b242163f98a472'
export const endpoints = ['https://mainnet.base.org', 'https://base.publicnode.com']
export const statuses = ['None','Open','Assigned','Submitted','Disputed','Accepted','Refunded','Resolved','Cancelled']

function words(hex) {
  if (!/^0x([a-f0-9]{64})+$/i.test(hex)) throw Error('Invalid contract result')
  return hex.slice(2).match(/.{64}/g)
}
const number = word => BigInt('0x'+word)
function version(hex) {
  const [offset,size,...data] = words(hex)
  if (number(offset)!==32n || number(size)>BigInt(data.length*32)) throw Error('Invalid version')
  const bytes = data.join('').slice(0,Number(number(size))*2)
  return new TextDecoder().decode(Uint8Array.from(bytes.match(/../g) || [], v=>parseInt(v,16)))
}
export function decodeTask(id, hex) {
  const fields = words(hex)
  if (fields.length !== 11) throw Error('Unexpected task layout')
  const address = i => '0x'+fields[i].slice(24)
  const status = number(fields[7])
  return {id, poster:address(0), worker:address(1), amount:number(fields[2]),
    postedAt:Number(number(fields[4])), deadline:Number(number(fields[3])), status:statuses[Number(status)] ?? 'Unknown '+status,
    specHash:'0x'+fields[8]}
}
export function usdc(amount) {
  const digits = amount.toString().padStart(7,'0')
  return digits.slice(0,-6)+'.'+digits.slice(-6).replace(/0{1,4}$/, '')
}
async function batch(url, calls, send) {
  const response = await send(url, {
    method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(12000),
    body:JSON.stringify(calls.map(([method,params=[]],id)=>({jsonrpc:'2.0',id,method,params})))
  })
  if (!response.ok) throw Error('HTTP '+response.status)
  const replies = await response.json()
  if (!Array.isArray(replies) || replies.length!==calls.length) throw Error('Incomplete RPC batch')
  const byId = new Map(replies.map(r=>[r.id,r]))
  return calls.map((_,id)=>{
    const r=byId.get(id)
    if (r?.error || !/^0x[0-9a-f]+$/i.test(r?.result)) throw Error('RPC read failed')
    return r.result
  })
}
export async function snapshot(url,send=fetch,height) {
  const [chain,tip] = await batch(url,[['eth_chainId'],['eth_blockNumber']],send)
  if (BigInt(chain)!==8453n) throw Error('Expected Base mainnet')
  const block=height===undefined?tip:'0x'+BigInt(height).toString(16)
  if(BigInt(block)>BigInt(tip)) throw Error('Second provider has not reached this block yet')
  const read = data => ['eth_call',[{to:contract,data},block]]
  const [v,next] = await batch(url,[read('0xffa1ad74'), read('0xfdc3d8d7')],send)
  const count=BigInt(next)-1n
  if (count<0n || count>10000n) throw Error('Task count outside supported range')
  const tasks=[]
  for(let end=Number(count);end>0;end-=25) {
    const ids=Array.from({length:Math.min(25,end)},(_,i)=>end-i)
    const results=await batch(url,ids.map(id=>read('0x1d65e77e'+id.toString(16).padStart(64,'0'))),send)
    results.forEach((hex,i)=>tasks.push(decodeTask(ids[i],hex)))
  }
  return {tasks,version:version(v),block:BigInt(block).toString(),host:new URL(url).hostname}
}
// Compare the rendered contract data, excluding optional explorer URLs.
export async function compare(first,send=fetch) {
  const url=endpoints.find(endpoint=>new URL(endpoint).hostname!==first.host)
  const second=await snapshot(url,send,first.block)
  const keys=['id','poster','worker','amount','postedAt','deadline','status','specHash']
  const differing=[]
  if(second.version!==first.version) differing.push('contract version')
  if(second.tasks.length!==first.tasks.length) differing.push('task count')
  const byId=new Map(second.tasks.map(row=>[row.id,row]))
  for(const row of first.tasks) {
    const other=byId.get(row.id)
    if(!other || keys.some(key=>other[key]!==row[key])) differing.push('#'+row.id)
  }
  return {host:second.host,differing}
}

export async function load(primary,send=fetch) {
  const url=new URL(primary)
  if(url.protocol!=='https:' || url.username || url.password) throw Error('Use a public HTTPS RPC URL')
  const failures=[]
  for(const endpoint of new Set([url.href,...endpoints.map(x=>new URL(x).href)])) {
    try {return await snapshot(endpoint,send)}
    catch(error) {failures.push(new URL(endpoint).hostname+' ('+error.message+')')}
  }
  throw Error('Reads failed. Retry in a minute. '+failures.join(', '))
}

// Base produces five blocks per second for this deployment. Verify both
// indexed topics before using a transaction. A future cadence change or
// unsupported log lookup simply leaves the BaseScan contract link in place.
const topic='0x07de8ee6900cae3cc430b65d983b76e725019e9352ace666ad09cfbafe5c0c96'
export async function postings(tasks,send=fetch) {
  const calls=tasks.slice(0,25).map(({id,postedAt})=>{
    const estimate=66472371+(postedAt-1796484849)*5
    return {jsonrpc:'2.0',id,method:'eth_getLogs',params:[{
      address:contract,fromBlock:'0x'+(estimate-5).toString(16),toBlock:'0x'+(estimate+5).toString(16),
      topics:[topic,'0x'+id.toString(16).padStart(64,'0')]
    }]}
  })
  const found=new Map()
  if(!calls.length) return found
  const r=await send(endpoints[1],{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(6000),body:JSON.stringify(calls)})
  if(!r.ok) return found
  const replies=await r.json()
  for(const call of calls) {
    const log=replies.find(item=>item.id===call.id)?.result?.[0]
    if(log?.address?.toLowerCase()===contract && log.topics?.[0]===topic &&
      log.topics[1]===call.params[0].topics[1] && /^0x[a-f0-9]{64}$/i.test(log.transactionHash))
      found.set(call.id,log.transactionHash)
  }
  return found
}
