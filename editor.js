const editor=(()=>{
 const el=id=>document.getElementById(id)
 const modal=el('photo'),video=el('camera'),canvas=el('crop'),zoom=el('zoom')
 const ctx=canvas.getContext('2d'),points=new Map()
 let source,stream,session=0,front=true,x=0,y=0,z=1
 const clamp=(n,m)=>Math.max(-m,Math.min(m,n))
 function stop(){
  session++
  stream?.getTracks().forEach(track=>track.stop())
  stream=null
  video.srcObject=null
  points.clear()
 }
 function view(mode,text=''){
  el('shoot').hidden=mode!=='camera'
  el('edit').hidden=mode!=='edit'
  el('retry').hidden=mode==='camera'
  el('retry').textContent=mode==='edit'?'Переснять':'Открыть камеру'
  el('native').hidden=mode!=='fallback'
  el('send').hidden=el('send').disabled=mode!=='edit'
  el('status').textContent=text
 }
 function ready(){
  stop();source=null;front=true
  ctx.clearRect(0,0,512,512)
  view('ready')
 }
 async function start(){
  stop()
  const token=session
  el('snap').disabled=true
  view('camera','Разрешите доступ к камере для селфи.')
  try{
   const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:front?'user':'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false})
   if(token!==session){next.getTracks().forEach(t=>t.stop());return}
   stream=next
   const track=stream.getVideoTracks()[0]
   front=(track.getSettings().facingMode|| (front?'user':'environment'))==='user'
   video.style.transform=front?'scaleX(-1)':'none'
   video.srcObject=next
   await video.play()
   if(token!==session)return
   el('snap').disabled=false
   el('status').textContent=''
  }catch{
   if(token!==session)return
   stop()
   view('fallback','Камера недоступна. Проверьте разрешение в браузере или выберите снимок из галереи.')
  }
 }
 function paint(){
  const scale=z/Math.min(source.width,source.height)
  const w=source.width*scale,h=source.height*scale
  x=clamp(x,(w-1)/2);y=clamp(y,(h-1)/2)
  ctx.drawImage(source,512*(.5+x-w/2),512*(.5+y-h/2),512*w,512*h)
  zoom.value=z
 }
 function reset(){x=y=0;z=1;paint()}
 function edit(image){
  stop();source=image;view('edit');reset();modal.scrollTop=0
 }
 el('snap').onclick=()=>{
  if(!video.videoWidth||!video.videoHeight)return
  const shot=document.createElement('canvas')
  shot.width=video.videoWidth;shot.height=video.videoHeight
  const c=shot.getContext('2d')
  if(front){c.translate(shot.width,0);c.scale(-1,1)}
  c.drawImage(video,0,0)
  edit(shot)
 }
 document.querySelectorAll('input[type=file]').forEach(input=>input.onchange=async()=>{
  const file=input.files[0];if(!file)return
  input.value=''
  stop();const token=session
  view('ready','Открываем фото…')
  const url=URL.createObjectURL(file)
  try{
   const im=new Image();im.src=url;await im.decode()
   if(token===session)edit(im)
  }catch{if(token===session)view('ready','Выберите другое фото в формате JPEG или PNG.')}
  finally{URL.revokeObjectURL(url)}
 })
 function move(value,from=[0,0],to=from){
  const next=Math.max(1,Math.min(5,value))
  x=to[0]+(x-from[0])*next/z
  y=to[1]+(y-from[1])*next/z
  z=next;paint()
 }
 function gesture(){
  const [a,b=a]=points.values()
  return {center:[(a[0]+b[0])/2,(a[1]+b[1])/2],distance:Math.hypot(a[0]-b[0],a[1]-b[1])}
 }
 function position(e){
  const r=canvas.getBoundingClientRect()
  return [(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5]
 }
 canvas.onpointerdown=e=>{
  if(points.size>=2)return
  canvas.setPointerCapture(e.pointerId)
  points.set(e.pointerId,position(e))
 }
 canvas.onpointermove=e=>{
  if(!points.has(e.pointerId))return
  const a=gesture()
  points.set(e.pointerId,position(e))
  const b=gesture()
  move(a.distance>.005?z*b.distance/a.distance:z,a.center,b.center)
 }
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>points.delete(e.pointerId)
 canvas.onwheel=e=>{e.preventDefault();move(z*Math.exp(-e.deltaY*.002),position(e))}
 zoom.oninput=()=>move(+zoom.value)
 el('less').onclick=()=>move(z-.25)
 el('more').onclick=()=>move(z+.25)
 el('reset').onclick=reset
 el('retry').onclick=start
 el('switch').onclick=()=>{front=!front;start()}
 modal.onclose=ready
 function pause(){
  if(!el('shoot').hidden){stop();view('ready','Камера остановлена.')}
 }
 window.addEventListener('pagehide',pause)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
 function result(){
  if(!source||el('edit').hidden)return null
  const out=document.createElement('canvas')
  out.width=out.height=256
  const c=out.getContext('2d')
  c.drawImage(canvas,0,0,256,256)
  c.globalCompositeOperation='destination-in'
  c.beginPath();c.arc(128,128,128,0,Math.PI*2);c.fill()
  return out.toDataURL('image/jpeg',.84)
 }
 return {start,ready,result}
})()
