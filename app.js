// app.js | live-chat/app.js | browser ES6+ | Supabase Realtime

// ── Config — ganti ini ──
const SUPABASE_URL = 'https://wbuhjsstrpvpjvxbwoms.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndidWhqc3N0cnB2cGp2eGJ3b21zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3MTEyMjQsImV4cCI6MjExMTI4NzIyNH0.NxmeHYgT5pPw0wcZ0MGo2SxrqiGE9id98zZEgd1JOkc'
const HISTORY_LIMIT = 60   // pesan terakhir yang di-load saat join
// ────────────────────────

const { createClient } = supabase

const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// ── State ──
let username = null
let channel = null

// ── DOM refs ──
const statusDot    = document.getElementById('statusDot')
const statusText   = document.getElementById('statusText')
const messagesEl   = document.getElementById('messages')
const messagesInner = document.getElementById('messagesInner')
const loginPanel   = document.getElementById('loginPanel')
const inputPanel   = document.getElementById('inputPanel')
const usernameInput = document.getElementById('usernameInput')
const joinBtn      = document.getElementById('joinBtn')
const msgInput     = document.getElementById('msgInput')
const sendBtn      = document.getElementById('sendBtn')

// ── Toast ──
const toast = document.createElement('div')
toast.className = 'toast'
document.body.appendChild(toast)

function showToast(msg, duration = 3000) {
  toast.textContent = msg
  toast.classList.add('show')
  clearTimeout(toast._t)
  toast._t = setTimeout(() => toast.classList.remove('show'), duration)
}

// ── Status ──
function setStatus(state, label) {
  statusDot.className = 'status-dot ' + (state || '')
  statusText.textContent = label
}

// ── Helpers ──
function formatTime(ts) {
  const d = new Date(ts)
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

function escapeHTML(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function scrollToBottom(smooth = true) {
  messagesEl.scrollTo({
    top: messagesEl.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto'
  })
}

function isNearBottom() {
  const { scrollTop, scrollHeight, clientHeight } = messagesEl
  return scrollHeight - scrollTop - clientHeight < 120
}

// ── Render bubble ──
let lastGroup = null
let lastSender = null

function renderMessage(msg, prepend = false) {
  const isOwn = msg.username === username
  const senderKey = msg.username + (isOwn ? '-own' : '-other')
  const shouldGroup = !prepend && lastSender === senderKey

  if (!shouldGroup) {
    lastGroup = document.createElement('div')
    lastGroup.className = 'bubble-group ' + (isOwn ? 'own' : 'other')

    const meta = document.createElement('div')
    meta.className = 'bubble-meta'
    meta.textContent = isOwn ? 'Kamu' : escapeHTML(msg.username)
    lastGroup.appendChild(meta)

    if (prepend) {
      messagesInner.insertBefore(lastGroup, messagesInner.firstChild)
    } else {
      messagesInner.appendChild(lastGroup)
    }
  }

  const bubble = document.createElement('div')
  bubble.className = 'bubble'
  bubble.textContent = msg.content

  const timeEl = document.createElement('div')
  timeEl.className = 'bubble-time'
  timeEl.textContent = formatTime(msg.created_at)

  if (!shouldGroup || prepend) {
    lastGroup.appendChild(bubble)
    lastGroup.appendChild(timeEl)
  } else {
    // insert before last time element
    const lastTime = lastGroup.querySelector('.bubble-time:last-child')
    if (lastTime) lastGroup.removeChild(lastTime)
    lastGroup.appendChild(bubble)
    lastGroup.appendChild(timeEl)
  }

  if (!prepend) lastSender = senderKey
}

function renderSys(text) {
  const el = document.createElement('div')
  el.className = 'sys-msg'
  el.textContent = text
  messagesInner.appendChild(el)
  lastSender = null
  lastGroup = null
}

// ── Load history ──
async function loadHistory() {
  const { data, error } = await client
    .from('messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT)

  if (error) {
    console.error('History load error:', error)
    return
  }

  const sorted = data.reverse()
  for (const msg of sorted) {
    renderMessage(msg)
  }

  scrollToBottom(false)
}

// ── Send ──
async function sendMessage(content) {
  if (!content.trim()) return

  sendBtn.disabled = true

  const { error } = await client
    .from('messages')
    .insert({ username, content: content.trim() })

  sendBtn.disabled = false

  if (error) {
    console.error('Send error:', error)
    showToast('Gagal kirim pesan. Coba lagi.')
  }
}

// ── Join ──
async function join() {
  const name = usernameInput.value.trim()
  if (!name) {
    showToast('Masukin username dulu.')
    usernameInput.focus()
    return
  }

  username = name
  joinBtn.disabled = true
  setStatus('', 'Connecting...')

  await loadHistory()

  // ── Supabase Realtime channel ──
  channel = client
    .channel('live-chat-room')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => {
        const msg = payload.new
        const wasNear = isNearBottom()
        renderMessage(msg)
        if (wasNear) scrollToBottom()
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setStatus('connected', 'Live — ' + username)
        loginPanel.style.display = 'none'
        inputPanel.style.display = 'flex'
        msgInput.focus()
        renderSys(username + ' joined the chat')
        scrollToBottom()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setStatus('error', 'Disconnected')
        showToast('Koneksi putus. Refresh halaman.')
      } else if (status === 'CLOSED') {
        setStatus('', 'Offline')
      }
    })
}

// ── Events ──
joinBtn.addEventListener('click', join)

usernameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') join()
})

inputPanel.addEventListener('submit', (e) => {
  e.preventDefault()
  const content = msgInput.value
  msgInput.value = ''
  sendMessage(content)
})

msgInput.addEventListener('input', () => {
  sendBtn.disabled = !msgInput.value.trim()
})

// initial
sendBtn.disabled = true
setStatus('', 'Waiting...')
usernameInput.focus()