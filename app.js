const $ = id => document.getElementById(id)
const LIMIT = 600
const STAGE_SIZE = 30
const guest = location.hash.slice(1)
const live = !!window.firebaseConfig
let room, uid, isAdmin = false, closed = false, connected = false
let photos = {}, busy = false, timer, stage = 'Инициализация'
const errorText = e => e?.code || e?.message || String(e || 'Неизвестная ошибка')

// Для каждой ступени рассчитываем координаты и физический размер шаров.
// Координаты относятся к исходному холсту ёлки 1100 × 1300.
function buildLayout(stage, previousDiameter = Infinity) {
  const capacity = stage * STAGE_SIZE
  const scale = .60 + .40 * (stage - 1) / (LIMIT / STAGE_SIZE - 1)
  const rows = Math.ceil((Math.sqrt(8 * capacity + 1) - 1) / 2)
  const triangle = rows * (rows + 1) / 2
  const pitchX = 880 / rows
  const pitchY = 900 / (rows - 1)
  const diameter = Math.min(.89 * Math.min(pitchX, pitchY), previousDiameter * .995 / scale)
  const physicalDiameter = diameter * scale
  const positions = []
  let placed = 0
  for (let row = 0; row < rows; row++) {
    // Распределение строго capacity мест с расширением к основанию.
    const target = Math.round(capacity * (row + 1) * (row + 2) / 2 / triangle)
    const count = target - placed
    placed = target
    for (let j = 0; j < count; j++) {
      positions.push([
        50 + ((j - (count - 1) / 2) * pitchX) / 1100 * 100,
        (235 + row * pitchY) / 1300 * 100
      ])
    }
  }
  // Одинаковая последовательность у всех клиентов, равномерное заполнение ёлки.
  let seed = 1207 + stage * 71
  for (let i = positions.length - 1; i > 0; i--) {
    seed = seed * 16807 % 2147483647
    const j = seed % (i + 1)
    ;[positions[i], positions[j]] = [positions[j], positions[i]]
  }
  return {capacity, scale, width: diameter / 1100 * 100, physicalDiameter, positions}
}

const layouts = []
for (let stage = 1; stage <= LIMIT / STAGE_SIZE; stage++) {
  layouts.push(buildLayout(stage, layouts.at(-1)?.physicalDiameter ?? Infinity))
}
const layoutFor = count => layouts[Math.max(0, Math.min(layouts.length - 1, Math.ceil(count / STAGE_SIZE) - 1))]
const photoImage = photo => typeof photo === 'string' ? photo : photo?.image
const validSlot = slot => typeof slot === 'string' && /^(0|[1-9][0-9]?|[1-5][0-9][0-9])$/.test(slot)
const hasOwnPhoto = () => live && !!uid && Object.hasOwn(photos, uid)

function message(s) {
  clearTimeout(timer)
  $('msg').textContent = s
  timer = setTimeout(() => $('msg').textContent = '', 6000)
}

function syncControls() {
  const count = Object.keys(photos).length
  const own = hasOwnPhoto()
  $('count').textContent = count + ' из ' + LIMIT + ' шаров'
  $('manage').hidden = !isAdmin
  $('clearBtn').hidden = !isAdmin
  $('myPhotoBtn').hidden = !connected || closed || !own
  $('myPhotoBtn').disabled = busy
  $('add').disabled = !connected || closed || busy || (!own && count >= LIMIT)
  $('add').textContent = own ? 'Заменить своё фото' : 'Сделать селфи'
  $('send').textContent = own ? 'Заменить фото на ёлке' : 'Отправить на ёлку'
  if (closed) {
    $('hint').textContent = 'Мероприятие завершено'
  } else if (connected && live && guest) {
    $('hint').textContent = own ? 'Ваш шар на ёлке. Его можно заменить или удалить.' : count >= LIMIT ? 'Ёлка заполнена' : 'Добавьте своё фото'
  }
}

function render(data) {
  photos = Object.fromEntries(Object.entries(data || {}).filter(([key, photo]) =>
    typeof photoImage(photo) === 'string' && (!live || validSlot(photo?.slot))
  ))
  const keys = Object.keys(photos).sort((a, b) => live
    ? Number(photos[a].slot) - Number(photos[b].slot)
    : a.localeCompare(b))
  const layout = layoutFor(keys.length)
  $('tree').style.setProperty('--tree-scale', String(layout.scale))
  const ballMap = new Map([...$('balls').children].map(el => [el.dataset.key, el]))
  for (const [key, el] of ballMap) if (!Object.hasOwn(photos, key)) {
    el.remove()
    ballMap.delete(key)
  }
  keys.slice(0, LIMIT).forEach((key, index) => {
    const source = photoImage(photos[key])
    let img = ballMap.get(key)
    if (!img) {
      img = new Image()
      img.alt = 'Фото гостя'
      img.className = 'ball'
      img.dataset.key = key
      img.src = source
      $('balls').append(img)
    } else if (img.getAttribute('src') !== source) {
      img.src = source
    }
    const [x, y] = layout.positions[index]
    Object.assign(img.style, {left: x + '%', top: y + '%', width: layout.width + '%'})
  })
  // Панель администратора строится только при открытии или изменении набора.
  if (isAdmin && $('panel').open) renderPanel()
  syncControls()
}

function renderPanel() {
  if (!isAdmin) return
  const fragment = document.createDocumentFragment()
  for (const key of Object.keys(photos)) {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', 'Удалить фото с ёлки')
    const thumb = new Image()
    thumb.src = photoImage(photos[key])
    thumb.alt = 'Фото гостя'
    button.append(thumb)
    button.onclick = () => removePhoto(key)
    fragment.append(button)
  }
  $('list').replaceChildren(fragment)
}

function save(data) {
  localStorage.setItem('treeDemo', JSON.stringify(data))
  render(data)
}

async function removePhoto(key, ask = true) {
  if (busy || !connected || closed || !Object.hasOwn(photos, key)) return
  if (live && !isAdmin && key !== uid) {
    message('Можно удалить только своё фото.')
    return
  }
  if (ask && !confirm('Удалить это фото с ёлки?')) return
  busy = true
  syncControls()
  try {
    if (live) {
      const current = (await room.child('participants/' + key).once('value')).val()
      if (current && validSlot(current.slot)) {
        await room.update({
          ['participants/' + key]: null,
          ['slots/' + current.slot]: null
        })
      }
    } else {
      const copy = {...photos}
      delete copy[key]
      save(copy)
    }
  } catch (e) {
    console.error(e)
    message('Не удалось удалить фото: ' + errorText(e))
  } finally {
    busy = false
    syncControls()
  }
}

$('myPhotoBtn').onclick = () => { if (hasOwnPhoto()) return removePhoto(uid) }

function openPhoto(useCamera = true) {
  if (!connected || closed || busy || $('add').disabled) return
  $('notice').textContent = live
    ? 'Фото будет видно на общем экране и по ссылке. Отправляйте только с согласия людей в кадре.'
    : 'Демо • фото останется в этом браузере.'
  $('photo').showModal()
  if (useCamera) editor.start()
  else editor.ready()
}

$('add').onclick = () => openPhoto(true)
$('manage').onclick = () => { if (isAdmin) { renderPanel(); $('panel').showModal() } }
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { message('Используйте полноэкранный режим браузера') }
}
document.onfullscreenchange = () => $('full').textContent = document.fullscreenElement ? 'Свернуть' : 'На весь экран'
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.parentElement.close())

async function publishPhoto(image) {
  if (image.length > 100000) throw Error('Файл слишком большой. Попробуйте другое фото.')
  // Один ключ участника на UID. При замене меняем только изображение.
  const participant = room.child('participants/' + uid)
  for (let attempt = 0; attempt < 8; attempt++) {
    const existing = (await participant.once('value')).val()
    if (existing && validSlot(existing.slot)) {
      await participant.child('image').set(image)
      return 'replaced'
    }
    // Индекс мест мал даже при 600 фото, не нужно скачивать весь архив снимков.
    const taken = (await room.child('slots').once('value')).val() || {}
    const free = Array.from({length: LIMIT}, (_, i) => String(i)).filter(slot => !taken[slot])
    if (!free.length) throw Error('Ёлка заполнена.')
    // Случайный выбор из первых свободных мест снижает столкновения при массовом входе.
    const slot = free[Math.floor(Math.random() * Math.min(20, free.length))]
    try {
      // Атомарная операция: снимок и место должны быть подтверждены вместе.
      await room.update({
        ['participants/' + uid]: {slot, image},
        ['slots/' + slot]: uid
      })
      return 'added'
    } catch (e) {
      // Повторяем только при подтверждённой гонке, иначе показываем причину ошибки.
      const occupant = (await room.child('slots/' + slot).once('value')).val()
      const mine = (await participant.once('value')).val()
      if (!occupant && !mine) throw e
    }
  }
  throw Error('Много одновременных загрузок. Попробуйте отправить фото ещё раз.')
}

$('send').onclick = async () => {
  if (busy || closed || !connected) return
  const jpeg = editor.result()
  if (!jpeg) return
  busy = true
  $('send').disabled = true
  syncControls()
  try {
    let result = 'added'
    if (live) result = await publishPhoto(jpeg)
    else {
      if (Object.keys(photos).length >= LIMIT) throw Error('Ёлка заполнена.')
      save({...photos, [crypto.randomUUID()]: jpeg})
    }
    $('photo').close()
    message(result === 'replaced' ? 'Фото на вашем шаре обновлено!' : 'Ваш шар на ёлке!')
  } catch (e) {
    console.error(e)
    $('notice').textContent = 'Не удалось отправить: ' + errorText(e)
  } finally {
    busy = false
    $('send').disabled = $('edit').hidden
    syncControls()
  }
}

$('clearBtn').onclick = async () => {
  if (!isAdmin || busy || !connected || closed) return
  if (!confirm('Завершить мероприятие и удалить все фотографии? Восстановить их будет нельзя.')) return
  try {
    if (live) {
      // Сохраняем owner и closed. Старую ссылку нельзя повторно открыть для записи.
      await room.update({closed: true, participants: null, slots: null})
      localStorage.removeItem('treeRoomV4')
      location.reload()
    } else {
      save({})
      $('panel').close()
    }
  } catch (e) { message('Не удалось завершить вечер: ' + errorText(e)) }
}

function script(src) {
  return new Promise((ok, fail) => {
    const el = document.createElement('script')
    const timeout = setTimeout(() => { el.remove(); fail(Error('Превышено время загрузки ' + src)) }, 20000)
    el.onload = () => { clearTimeout(timeout); ok() }
    el.onerror = () => { clearTimeout(timeout); fail(Error('Не удалось загрузить ' + src)) }
    el.src = src
    document.head.append(el)
  })
}

function waitForAuth(auth) {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {}
    const timeout = setTimeout(() => { unsubscribe(); reject(Error('Ожидание авторизации превысило 30 секунд.')) }, 30000)
    unsubscribe = auth.onAuthStateChanged(user => {
      clearTimeout(timeout); unsubscribe(); resolve(user)
    }, error => {
      clearTimeout(timeout); unsubscribe(); reject(error)
    })
  })
}

async function start() {
  if (!live) {
    stage = 'Деморежим'
    isAdmin = true
    connected = true
    render(JSON.parse(localStorage.getItem('treeDemo') || '{}'))
    window.onstorage = e => { if (e.key === 'treeDemo') render(JSON.parse(e.newValue)) }
    return
  }
  $('hint').textContent = 'Подключение…'
  stage = 'Загрузка Firebase SDK'
  const config = window.firebaseConfig
  if (!config?.apiKey || !config?.databaseURL || !config?.projectId) throw Error('Проверьте apiKey, databaseURL и projectId в config.js.')
  for (const lib of ['app','auth','database']) await script('https://www.gstatic.com/firebasejs/10.14.1/firebase-' + lib + '-compat.js')
  stage = 'Инициализация Firebase'
  firebase.initializeApp(config)
  stage = 'Авторизация'
  const auth = firebase.auth()
  const existingUser = await waitForAuth(auth)
  uid = (existingUser || (await auth.signInAnonymously()).user).uid
  stage = 'Подключение к базе данных'
  $('hint').textContent = 'Авторизация пройдена. Подключаем базу…'
  let id = guest || localStorage.getItem('treeRoomV4') || crypto.randomUUID()
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Некорректная ссылка комнаты.')
  const base = firebase.database().ref('roomsV4')
  room = base.child(id)
  let owner = await room.child('owner').once('value')
  closed = (await room.child('closed').once('value')).val() === true
  if (!guest) {
    if (closed) {
      id = crypto.randomUUID()
      room = base.child(id)
      owner = await room.child('owner').once('value')
      closed = false
    }
    if (!owner.exists()) await room.child('owner').set(uid)
    else if (owner.val() !== uid) throw Error('Эта комната принадлежит другой сессии. Откройте сайт в браузере ведущего или в новом приватном окне.')
    isAdmin = true
    localStorage.setItem('treeRoomV4', id)
    const url = location.href.split('#')[0] + '#' + id
    $('linkBtn').hidden = false
    $('linkBtn').onclick = async () => {
      try { await navigator.clipboard.writeText(url); message('Ссылка скопирована') }
      catch { prompt('Ссылка гостя', url) }
    }
    $('hint').textContent = 'Сканируйте и добавьте фото'
    script('https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js')
      .then(() => new QRCode($('qr'), {text:url, width:384, height:384, correctLevel:QRCode.CorrectLevel.M}))
      .catch(() => { $('hint').textContent = 'Отправьте гостям ссылку' })
  } else if (!owner.exists() || closed) {
    closed = true
    syncControls()
    return
  }
  const initial = await room.child('participants').once('value')
  connected = true
  render(initial.val())
  room.child('participants').on('value', snap => render(snap.val()), e => {
    console.error(e)
    connected = false
    syncControls()
    $('hint').textContent = 'Не удалось прочитать фото: ' + errorText(e)
  })
  room.child('closed').on('value', snap => {
    closed = snap.val() === true
    if (closed && $('photo').open) $('photo').close()
    if (closed) $('linkBtn').hidden = true
    syncControls()
  })
  if (guest && !hasOwnPhoto() && !$('add').disabled) openPhoto(false)
}

start().catch(error => {
  console.error('GuestTree:', stage, error)
  $('hint').textContent = 'Ошибка (' + stage + '): ' + errorText(error)
  connected = false
  syncControls()
})
