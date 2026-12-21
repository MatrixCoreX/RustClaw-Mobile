// The latest successful receipt can stay on screen during a retry or after a stop.
export function pulsePhase(d,now=Date.now()/1000){
  if(!d.active)return 'idle'
  if(!d.time || d.time>now+30 || now>=(d.next || d.time+302)+30 || d.confirmed===false)return 'pending'
  return d.eligible?'active':'pending'
}

// Match the desktop NNI board. Stable offsets keep tiles in motion between status polls.
export function createBoard(board){
  for(let i=1;i<=32;i++){
    const random=salt=>{
      const value=Math.sin(i*(salt+12.9898))*43758.5453
      return value-Math.floor(value)
    }
    const tile=board.ownerDocument.createElement('i')
    tile.style.animationDelay=-random(1)*2.8+'s'
    tile.style.animationDuration=1.1+random(2)*1.9+'s'
    tile.style.opacity=.55+random(3)*.25
    board.append(tile)
  }
}
