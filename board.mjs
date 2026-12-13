import {contract,endpoints,statuses,load,usdc,postings,compare} from './data.mjs'
const byId=id=>document.getElementById(id)
const filter=byId('filter'), rpc=byId('rpc'), list=byId('list')
const explorer='https://basescan.org/address/'+contract
byId('contract').href=explorer
byId('contract').textContent=contract
rpc.value=endpoints[0]
let tasks=[]
let busy=false
let current
const check=byId('compare'), comparison=byId('comparison')
check.onclick=async()=>{
  const source=current
  if(!source || check.disabled) return
  check.disabled=true
  comparison.textContent='Comparing contract data at block '+source.block+'…'
  try {
    const {host,differing}=await compare(source)
    if(current!==source) return
    comparison.textContent=differing.length
      ? 'Mismatch with '+host+' at block '+source.block+': '+differing.slice(0,5).join(', ')+(differing.length>5?'…':'')
      : 'Task data agrees with '+host+' at block '+source.block+'.'
  } catch(error) {
    if(current===source) comparison.textContent='Comparison unavailable. '+error.message
  } finally {
    if(current===source) check.disabled=false
  }
}
function node(tag,text) {
  const n=document.createElement(tag)
  n.textContent=text
  return n
}
function deadline(seconds) {
  const date=new Date(seconds*1000)
  if(!Number.isFinite(date.valueOf())) return 'Outside supported date range'
  const diff=seconds-Date.now()/1000
  const [unit,size]=[['day',86400],['hour',3600],['minute',60],['second',1]].find(([,n])=>Math.abs(diff)>=n || n===1)
  const relative=new Intl.RelativeTimeFormat('en').format(Math.round(diff/size),unit)
  return date.toISOString().slice(0,19).replace('T',' ')+' UTC · '+relative
}
function render() {
  const rows=tasks.filter(t=>!filter.value || t.status===filter.value)
  byId('count').textContent=rows.length+' of '+tasks.length+' tasks'
  list.replaceChildren()
  for(const t of rows) {
    const card=node('article','')
    if(t.status==='Open') card.className='open'
    const row=node('div','')
    row.className='row'
    const link=node('a','Task #'+t.id+' ↗')
    link.href=t.tx?'https://basescan.org/tx/'+t.tx:explorer+'#readContract'
    link.title=t.tx?'View posting transaction on BaseScan':'Open BaseScan and enter '+t.id+' in getTask'
    const pill=node('span',t.status)
    pill.className='pill'
    row.append(link,pill,node('strong',usdc(t.amount)+' USDC'))
    const dl=node('dl','')
    for(const [label,value] of [['Poster',t.poster],['Worker',/^0x0+$/.test(t.worker)?'Unassigned':t.worker],['Specification hash',t.specHash]]) {
      const pair=node('div','')
      pair.append(node('dt',label),node('dd',value))
      dl.append(pair)
    }
    card.append(row,node('p','Deadline · '+deadline(t.deadline)),dl)
    list.append(card)
  }
  if(!rows.length) list.append(node('p','No tasks match this view.'))
}
async function refresh() {
  if(busy) return
  busy=true
  current=undefined
  check.disabled=true
  comparison.textContent=''
  byId('refresh').disabled=true
  const message=byId('network')
  message.textContent='Reading Base…'
  try {
    const result=await load(rpc.value)
    current=result
    check.disabled=false
    comparison.textContent='Check these results against a second RPC provider.'
    tasks=result.tasks
    byId('version').textContent=result.version
    message.textContent='Block '+result.block+' · '+result.host+' · '+new Date().toUTCString()
    const selected=filter.value
    filter.replaceChildren(new Option('All statuses',''))
    for(const status of new Set([...statuses,...tasks.map(t=>t.status)]))
      filter.add(new Option(status,status,false,status===selected))
    render()
    const rows=tasks
    postings(rows).then(hashes=>{
      if(rows!==tasks || !hashes.size) return
      for(const t of rows) t.tx=hashes.get(t.id)
      render()
    }).catch(()=>{ /* The board remains useful without historical logs. */ })
  } catch(e) {
    message.textContent=(tasks.length?'Showing previous snapshot. ':'')+e.message
  } finally {
    byId('refresh').disabled=false
    busy=false
  }
}
filter.onchange=render
byId('refresh').onclick=refresh
document.querySelector('form').onsubmit=e=>{e.preventDefault();refresh()}
refresh()
