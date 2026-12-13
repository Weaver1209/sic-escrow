import assert from 'node:assert/strict'
import {snapshot,load,endpoints,usdc,decodeTask,postings,compare} from './data.mjs'
const word=n=>n.toString(16).padStart(64,'0')
const task=(id,status=5)=>'0x'+[1,2,id,1000,500,0,50,status,3,4,0].map(word).join('')
assert.deepEqual([0,1,100000,123456,1000000,14925000].map(x=>usdc(BigInt(x))),['0.00','0.000001','0.10','0.123456','1.00','14.925'])
assert.equal(decodeTask(1,task(2,1)).status,'Open')
assert.equal(decodeTask(1,task(2,9)).status,'Unknown 9')
assert.throws(()=>decodeTask(1,'0x01'))
let sizes=[]
const send=async(url,options)=>{
  const calls=JSON.parse(options.body)
  sizes.push(calls.length)
  const replies=calls.map(({id,method,params})=>{
    if(method==='eth_chainId') return {id,result:'0x2105'}
    if(method==='eth_blockNumber') return {id,result:'0xcafe'}
    assert.equal(method,'eth_call')
    assert.equal(params[1],'0xcafe')
    const {data}=params[0]
    if(data==='0xffa1ad74') return {id,result:'0x'+word(32)+word(1)+'41'.padEnd(64,'0')}
    if(data==='0xfdc3d8d7') return {id,result:'0x'+word(27)}
    assert.match(data,/^0x1d65e77e[0-9a-f]{64}$/)
    return {id,result:task(parseInt(data.slice(10),16))}
  })
  return Response.json(replies.reverse())
}
const result=await load('https://down.invalid',(url,options)=>url.includes('down.invalid')?new Response('',{status:429}):send(url,options))
assert.deepEqual(sizes,[2,2,25,1])
assert.equal(result.version,'A')
assert.equal(result.tasks.length,26)
assert(result.tasks.every((t,i)=>t.id===26-i && t.amount===BigInt(t.id) && t.status==='Accepted'))
await assert.rejects(snapshot(endpoints[0],async()=>Response.json([{id:0,result:'0x1'},{id:1,result:'0x2'}])),/Expected Base/)
await assert.rejects(snapshot(endpoints[0],async()=>Response.json([])),/Incomplete/)
await assert.rejects(load('http://example.org',send),/HTTPS/)
assert.equal((await postings([],send)).size,0)
const newer=async(url,options)=>{
  assert.equal(new URL(url).hostname,'base.publicnode.com')
  const replies=await (await send(url,options)).json()
  // The second node is ahead, but the mock rejects calls not pinned to 0xcafe.
  if(JSON.parse(options.body)[0].method==='eth_chainId') replies[0].result='0xcaff'
  return Response.json(replies)
}
result.tasks[0].tx='optional explorer link'
assert.deepEqual((await compare(result,newer)).differing,[])
result.tasks[1].amount++
assert.deepEqual((await compare(result,newer)).differing,['#25'])
await assert.rejects(compare({...result,block:'65535'},send),/not reached/)
await assert.rejects(compare(result,async()=>new Response('',{status:429})),/429/)
console.log('Offline checks passed')
if(process.argv.includes('--live')){
  const a=await snapshot(endpoints[0])
  const b=await snapshot(endpoints[1])
  assert.deepEqual((await compare(b)).differing,[])
  const hashes=await postings(b.tasks)
  for(let id=1;id<=4;id++) {
    const row=a.tasks.find(t=>t.id===id)
    assert(row)
    assert.deepEqual(row,b.tasks.find(t=>t.id===id))
    assert.equal(row.status,'Accepted')
    assert(hashes.has(id))
  }
  console.log(a.block,b.block,a.version,hashes.size,'posting links')
}
