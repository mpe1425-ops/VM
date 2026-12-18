const $=id=>document.getElementById(id)
const guest=location.hash.slice(1), live=!!window.firebaseConfig
let room,photos={},busy=false,timer
const slots=[]
for(let row=0;row<9;row++)
 for(let j=0;j<=row;j++) slots.push([50+(j-row/2)*9.65,18+row*9])
const order=slots.map((_,i)=>(i*17+24)%45)
function message(s){
 clearTimeout(timer);$('msg').textContent=s
 timer=setTimeout(()=>$('msg').textContent='',6000)
}
function render(data){
 const old=photos;photos=data||{}
 const keys=Object.keys(photos),n=keys.length
 $('count').textContent=n+' из 45 шаров'
 $('list').replaceChildren()
 for(const el of [...$('balls').children]) if(!photos[el.dataset.key])el.remove()
 keys.forEach((key,i)=>{
  let img=document.querySelector('[data-key="'+key+'"]')
  if(old[key]!==photos[key]&&img){img.remove();img=null}
  if(!img){
   img=new Image();img.src=photos[key];img.className='ball';img.dataset.key=key
   $('balls').append(img)
  }
  const [x,y]=slots[order[live?Number(key):i]]
  Object.assign(img.style,{left:x+'%',top:y+'%',width:'9.3%'})
  let thumb=new Image();thumb.src=photos[key];thumb.alt='Снять шар'
  thumb.onclick=async()=>{
   if(!confirm('Снять этот шар?'))return
   if(live)await room.child('photos/'+key).remove()
   else {let copy={...photos};delete copy[key];save(copy)}
  }
  $('list').append(thumb)
 })
}
function save(data){
 localStorage.setItem('treeDemo',JSON.stringify(data));render(data)
}
function openPhoto(useCamera=true){
 $('notice').textContent=live?'Фото будет видно на общем экране и по ссылке. Отправляйте только с согласия людей в кадре.':'Демо • фото останется в этом браузере.'
 $('photo').showModal()
 if(useCamera) editor.start()
 else editor.ready()
}
$('add').onclick=openPhoto
$('manage').onclick=()=>$('panel').showModal()
$('full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{message('Используйте полноэкранный режим браузера')}
}
document.onfullscreenchange=()=>$('full').textContent=document.fullscreenElement?'Свернуть':'На весь экран'
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.parentElement.close())
$('send').onclick=async()=>{
 if(busy)return
 const jpeg=editor.result()
 if(!jpeg)return
 busy=true;$('send').disabled=true
 try{
  if(live){
   if(localStorage.getItem('sent-'+room.key))throw Error()
   const free=order.filter(i=>!photos[i]);if(!free.length)throw Error()
   const key=free[Math.floor(Math.random()*free.length)]
   await room.child('photos/'+key).set(jpeg)
   localStorage.setItem('sent-'+room.key,'1')
  }else{
   if(Object.keys(photos).length>=45)throw Error()
   save({...photos,[Date.now()]:jpeg})
  }
  $('photo').close();message('Ваш шар на ёлке!')
 }catch{$('notice').textContent='Не удалось отправить. Проверьте сеть. Возможно, ёлка заполнена, вечер завершён или вы уже отправляли фото.'}
 finally{busy=false;$('send').disabled=$('edit').hidden}
}
$('clearBtn').onclick=async()=>{
 if(!confirm('Удалить все фотографии без возможности восстановления?'))return
 if(live){await room.remove();localStorage.removeItem('treeRoom');location.reload()}
 else {save({});$('panel').close()}
}
function script(src){
 return new Promise((ok,fail)=>{
 let el=document.createElement('script');el.onload=ok;el.onerror=fail;el.src=src;document.head.append(el)
 })
}
async function start(){
 if(!live){
  render(JSON.parse(localStorage.getItem('treeDemo')||'{}'))
  window.onstorage=e=>{if(e.key==='treeDemo')render(JSON.parse(e.newValue))}
  return
 }
 $('hint').textContent='Подключение…';$('add').disabled=true
 for(const lib of ['app','auth','database'])await script('https://www.gstatic.com/firebasejs/10.14.1/firebase-'+lib+'-compat.js')
 firebase.initializeApp(firebaseConfig)
 const auth=firebase.auth();await auth.authStateReady()
 const uid=(auth.currentUser||(await auth.signInAnonymously()).user).uid
 let id=guest||localStorage.getItem('treeRoom')||crypto.randomUUID()
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error()
 room=firebase.database().ref('rooms/'+id)
 if(!guest){
  if(!(await room.child('owner').get()).exists())await room.child('owner').set(uid)
  if((await room.child('owner').get()).val()!==uid)throw Error()
  localStorage.setItem('treeRoom',id)
  const url=location.href.split('#')[0]+'#'+id
  $('linkBtn').hidden=false
  $('linkBtn').onclick=async()=>{try{await navigator.clipboard.writeText(url);message('Ссылка скопирована')}catch{prompt('Ссылка гостя',url)}}
  $('hint').textContent='Сканируйте и добавьте фото'
  script('https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js').then(()=>new QRCode($('qr'),{text:url,width:384,height:384,correctLevel:QRCode.CorrectLevel.M})).catch(()=>$('hint').textContent='Отправьте гостям ссылку')
 }else{
  $('manage').hidden=true
  if(!(await room.child('owner').get()).exists()){$('hint').textContent='Вечер завершён';return}
  $('hint').textContent='Добавьте своё фото'
  openPhoto(false)
 }
 $('add').disabled=false
 room.child('photos').on('value',snap=>render(snap.val()),()=>message('Нет доступа к фото'))
}
start().catch(()=>{$('hint').textContent='Ошибка подключения. Проверьте config.js, сеть и правила Firebase.'})
