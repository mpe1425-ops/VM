const $=id=>document.getElementById(id)
const guest=location.hash.slice(1), live=!!window.firebaseConfig
let room,photos={},busy=false,timer,stage='Инициализация'
const errorText=e=>e?.code||e?.message||String(e||'Неизвестная ошибка')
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
   if(live){try{await room.child('photos/'+key).remove()}catch(e){message('Не удалось снять шар: '+errorText(e))}}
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
   if(localStorage.getItem('sent-'+room.key))throw Error('Вы уже отправили фото в эту комнату.')
   const free=order.filter(i=>!photos[i]);if(!free.length)throw Error('Ёлка заполнена.')
   const key=free[Math.floor(Math.random()*free.length)]
   await room.child('photos/'+key).set(jpeg)
   localStorage.setItem('sent-'+room.key,'1')
  }else{
   if(Object.keys(photos).length>=45)throw Error('Ёлка заполнена.')
   save({...photos,[Date.now()]:jpeg})
  }
  $('photo').close();message('Ваш шар на ёлке!')
 }catch(e){console.error(e);$('notice').textContent='Не удалось отправить: '+errorText(e)}
 finally{busy=false;$('send').disabled=$('edit').hidden}
}
$('clearBtn').onclick=async()=>{
 if(!confirm('Удалить все фотографии без возможности восстановления?'))return
 if(live){try{if(!room)throw Error('Нет подключения к комнате.');await room.remove();localStorage.removeItem('treeRoom');location.reload()}catch(e){message('Не удалось завершить вечер: '+errorText(e))}}
 else {save({});$('panel').close()}
}
function script(src){
 return new Promise((ok,fail)=>{
 const el=document.createElement('script')
 const timeout=setTimeout(()=>{el.remove();fail(new Error('Превышено время загрузки '+src))},20000)
 el.onload=()=>{clearTimeout(timeout);ok()}
 el.onerror=()=>{clearTimeout(timeout);fail(new Error('Не удалось загрузить '+src))}
 el.src=src;document.head.append(el)
 })
}
// Compat SDK: дождаться восстановления существующей анонимной сессии.
function waitForAuth(auth){
 return new Promise((resolve,reject)=>{
  let unsubscribe=()=>{}
  const timeout=setTimeout(()=>{
   unsubscribe()
   reject(new Error('Ожидание авторизации превысило 30 секунд.'))
  },30000)
  unsubscribe=auth.onAuthStateChanged(user=>{
   clearTimeout(timeout)
   unsubscribe()
   resolve(user)
  },error=>{
   clearTimeout(timeout)
   unsubscribe()
   reject(error)
  })
 })
}
async function start(){
 if(!live){
  stage='Деморежим'
  render(JSON.parse(localStorage.getItem('treeDemo')||'{}'))
  window.onstorage=e=>{if(e.key==='treeDemo')render(JSON.parse(e.newValue))}
  return
 }
 $('hint').textContent='Подключение…';$('add').disabled=true;$('manage').disabled=true
 stage='Загрузка Firebase SDK'
 const config=window.firebaseConfig
 if(!config?.apiKey||!config?.databaseURL||!config?.projectId)throw Error('Проверьте apiKey, databaseURL и projectId в config.js.')
 for(const lib of ['app','auth','database'])await script('https://www.gstatic.com/firebasejs/10.14.1/firebase-'+lib+'-compat.js')
 stage='Инициализация Firebase'
 firebase.initializeApp(config)
 stage='Авторизация'
 const auth=firebase.auth()
 const existingUser=await waitForAuth(auth)
 const uid=(existingUser||(await auth.signInAnonymously()).user).uid
 stage='Подключение к базе данных'
 $('hint').textContent='Авторизация пройдена. Подключаем базу…'
 let id=guest||localStorage.getItem('treeRoom')||crypto.randomUUID()
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Некорректная ссылка комнаты.')
 room=firebase.database().ref('rooms/'+id)
 if(!guest){
  const owner=await room.child('owner').once('value')
  if(!owner.exists())await room.child('owner').set(uid)
  else if(owner.val()!==uid)throw Error('Эта комната принадлежит другой сессии. Откройте сайт в браузере ведущего или в новом приватном окне.')
  $('manage').disabled=false
  localStorage.setItem('treeRoom',id)
  const url=location.href.split('#')[0]+'#'+id
  $('linkBtn').hidden=false
  $('linkBtn').onclick=async()=>{try{await navigator.clipboard.writeText(url);message('Ссылка скопирована')}catch{prompt('Ссылка гостя',url)}}
  $('hint').textContent='Сканируйте и добавьте фото'
  script('https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js').then(()=>new QRCode($('qr'),{text:url,width:384,height:384,correctLevel:QRCode.CorrectLevel.M})).catch(()=>$('hint').textContent='Отправьте гостям ссылку')
 }else{
  $('manage').hidden=true
  if(!(await room.child('owner').once('value')).exists()){$('hint').textContent='Вечер завершён';return}
  $('hint').textContent='Добавьте своё фото'
  openPhoto(false)
 }
 $('add').disabled=false
 room.child('photos').on('value',snap=>render(snap.val()),e=>{console.error(e);$('hint').textContent='Не удалось прочитать фото: '+errorText(e);$('add').disabled=true})
}
start().catch(error=>{
 console.error('GuestTree:',stage,error)
 $('hint').textContent='Ошибка ('+stage+'): '+errorText(error)
 $('add').disabled=true
})
