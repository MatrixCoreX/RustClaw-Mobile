// Old records only had a role. Assign stable IDs before deleting anything so
// an orphaned answer can never become the reply to a neighbouring question.
export function markTurns(items){
  let id=items.reduce((n,m)=>Number.isSafeInteger(m.turn)?Math.max(n,m.turn):n,0)
  for(let i=0;i<items.length;i++){
    const m=items[i]
    if(Number.isSafeInteger(m.turn))continue
    m.turn=++id
    const next=items[i+1]
    if(m.role==='user' && next?.role==='assistant' && !Number.isSafeInteger(next.turn))next.turn=id
  }
  return items
}

export function modelHistory(items){
  const messages=[]
  for(let i=0;i<items.length-1;i++){
    const a=items[i],b=items[i+1]
    if(a.local||b.local||a.role!=='user'||b.role!=='assistant'||a.turn!==b.turn)continue
    messages.push({role:a.role,content:a.content},{role:b.role,content:b.content})
  }
  return messages.slice(-16)
}

export function withoutMessage(items,item,both){
  return items.filter(m=>m!==item && (!both || m.turn!==item.turn))
}
