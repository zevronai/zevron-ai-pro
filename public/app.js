const $=id=>document.getElementById(id);
let token=localStorage.getItem('zevron_token'),mode='register',user=null,source=null,pendingEmail=null,pendingUsername=null,selectedGame=null;

const api=async(url,opts={})=>{
  const r=await fetch('/api'+url,{
    ...opts,
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(opts.headers||{})}
  });
  let j={};try{j=await r.json()}catch{}
  if(!r.ok)throw Error(j.error||'İşlem başarısız');
  return j;
};
function msg(id,t){$(id).textContent=t||''}
function safe(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

const GAMES = [
  { key:'valorant', name:'Valorant', icon:'https://cdn.simpleicons.org/valorant/FF4655', needsId:true, idLabel:'Riot ID (ör. Oyuncu#TR1)' },
  { key:'cs2', name:'CS2', icon:'https://cdn.simpleicons.org/counterstrike/FFFFFF', needsId:true, idLabel:'Steam ID / Steam profili' },
  { key:'lol', name:'League of Legends', icon:'https://cdn.simpleicons.org/leagueoflegends/C89B3C', needsId:true, idLabel:'Riot ID (ör. Oyuncu#TR1)' },
  { key:'minecraft', name:'Minecraft', icon:'https://cdn.simpleicons.org/minecraft/62B47A', needsId:false, idLabel:'Minecraft kullanıcı adı' },
  { key:'roblox', name:'Roblox', icon:'https://cdn.simpleicons.org/roblox/FFFFFF', needsId:false, idLabel:'Roblox kullanıcı adı' },
  { key:'fortnite', name:'Fortnite', icon:'https://cdn.simpleicons.org/fortnite/FFFFFF', needsId:false, idLabel:'Epic Games kullanıcı adı' },
  { key:'apex', name:'Apex Legends', icon:'https://cdn.simpleicons.org/apex/DA292A', needsId:false, idLabel:'EA kullanıcı adı' },
  { key:'gta', name:'GTA V', icon:'https://cdn.simpleicons.org/grandtheftauto/FFFFFF', needsId:false, idLabel:'Rockstar kullanıcı adı' }
];

function renderGameGrid(){
  const grid=$('game-grid');
  if(!grid) return;
  grid.innerHTML=GAMES.map(g=>`
    <div class="game-card ${selectedGame&&selectedGame.key===g.key?'selected':''}" data-key="${g.key}">
      <img src="${g.icon}" alt="${safe(g.name)}" onerror="this.style.display='none'">
      <span>${safe(g.name)}</span>
    </div>
  `).join('');
  grid.querySelectorAll('.game-card').forEach(card=>{
    card.onclick=()=>{
      const g=GAMES.find(x=>x.key===card.dataset.key);
      selectedGame=g;
      renderGameGrid();
      if($('player-wrap')&&$('player-wrap').firstChild) $('player-wrap').firstChild.textContent=g.idLabel;
      $('player-id').placeholder=g.needsId?'Örn. Oyuncu#TR1':'Kullanıcı adını yaz';
    };
  });
}
renderGameGrid();

function renderAuth(){
  $('auth').hidden=!!user;
  $('app').hidden=!user;
  if(user){
    $('who').textContent=user.username+' · '+user.email;
    loadData();
    connectEvents();
  }
}

async function loadData(){
  try{
    const [a,m]=await Promise.all([api('/appointments'),api('/messages')]);
    $('appointments').innerHTML=a.length?a.map(x=>`
      <article class="appointment">
        <b>${safe(x.game)}</b>
        <span class="status ${x.status}">${x.status==='pending'?'Bekliyor':x.status==='approved'?'Onaylandı':'Reddedildi'}</span>
        <p>${safe(x.requested_text)}</p>
        <small>${x.start_at?new Date(x.start_at).toLocaleString():'Saat netleştirilmedi'}</small>
        ${x.admin_reply?`<p>${safe(x.admin_reply)}</p>`:''}
      </article>
    `).join(''):'Henüz randevu yok. İlk oyun davetini gönder.';
    $('messages').innerHTML=m.map(x=>`
      <div class="bubble ${x.sender==='zevron'?'admin':''}">
        <b>${x.sender==='zevron'?'Zevron AI':'Sen'}</b>
        <p>${safe(x.body)}</p>
        <small>${new Date(x.created_at+'Z').toLocaleString()}</small>
      </div>
    `).join('');
  }catch(e){msg('chat-msg',e.message)}
}

function connectEvents(){
  if(source)source.close();
  fetch('/api/events-token',{method:'POST',headers:{Authorization:'Bearer '+token}})
    .then(r=>r.json())
    .then(({eventToken})=>{
      source=new EventSource('/api/events?token='+encodeURIComponent(eventToken));
      source.addEventListener('appointment_update',loadData);
      source.addEventListener('message',e=>{loadData();});
      source.onerror=()=>{source.close();setTimeout(()=>{if(user)connectEvents()},1000)};
    }).catch(()=>{});
}

document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{
  mode=b.dataset.mode;
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));
  $('username-wrap').hidden=mode==='login';
  $('discord-wrap').hidden=mode==='login';
  $('avatar-wrap').hidden=mode==='login';
  $('auth-submit').textContent=mode==='login'?'Giriş yap':'Hesap oluştur';
  msg('auth-msg','');
});

$('auth-form').onsubmit=async e=>{
  e.preventDefault();
  try{
    const body={username:$('username').value,email:$('email').value,password:$('password').value,discordId:$('discord').value,avatar:$('avatar').value};
    const r=await api(mode==='register'?'/auth/register':'/auth/login',{method:'POST',body:JSON.stringify(body)});
    if(mode==='register' && r.requiresVerification){
      pendingEmail=r.email;
      pendingUsername=r.username;
      $('auth').hidden=true;
      $('verify-wrap').hidden=false;
      $('verify-username').value=r.username;
      msg('verify-msg','Kod e-postana gönderildi.');
      return;
    }
    if(mode==='login' && r.requiresVerification){
      pendingEmail=r.email;
      pendingUsername=r.username;
      $('auth').hidden=true;
      $('verify-wrap').hidden=false;
      $('verify-username').value=r.username;
      msg('verify-msg','E-posta doğrulanmadı. Kod e-postana gönderildi.');
      return;
    }
    token=r.token;user=r.user;localStorage.setItem('zevron_token',token);renderAuth();
  }catch(e){msg('auth-msg',e.message)}
};

$('verify-form').onsubmit=async e=>{
  e.preventDefault();
  try{
    const r=await api('/auth/verify-email',{method:'POST',body:JSON.stringify({
      email:pendingEmail,
      username:$('verify-username').value,
      code:$('verify-code').value
    })});
    token=r.token;user=r.user;localStorage.setItem('zevron_token',token);
    $('verify-wrap').hidden=true;
    renderAuth();
  }catch(e){msg('verify-msg',e.message)}
};

$('resend-code').onclick=async ()=>{
  try{
    await api('/auth/resend-code',{method:'POST',body:JSON.stringify({
      email:pendingEmail,
      username:$('verify-username').value
    })});
    msg('verify-msg','Yeni kod gönderildi. Eski kodlar geçersiz.');
  }catch(e){msg('verify-msg',e.message)}
};

$('booking-form').onsubmit=async e=>{
  e.preventDefault();
  if(!selectedGame) return msg('booking-msg','Lütfen bir oyun seç.');
  try{
    const body={
      game:selectedGame.name,
      player_id:$('player-id').value,
      start_at:new Date($('start-at').value).toISOString(),
      note:$('note').value
    };
    await api('/appointments/book',{method:'POST',body:JSON.stringify(body)});
    msg('booking-msg','Davet gönderildi. Zevron yanıt verdiğinde burada göreceksin.');
    $('booking-form').reset();
    loadData();
  }catch(e){msg('booking-msg',e.message)}
};

$('chat-form').onsubmit=async e=>{
  e.preventDefault();
  const b=$('chat-text');
  try{
    const r=await api('/chat',{method:'POST',body:JSON.stringify({message:b.value})});
    msg('chat-msg',r.reply);b.value='';loadData();
  }catch(e){msg('chat-msg',e.message)}
};

$('logout').onclick=()=>{
  localStorage.removeItem('zevron_token');
  token=null;user=null;
  if(source)source.close();
  renderAuth();
};
$('google').onclick=()=>location.href='/api/auth/google';
$('theme').onclick=()=>{document.body.classList.toggle('light');localStorage.setItem('zevron_theme',document.body.classList.contains('light')?'light':'dark')};
$('lang').onclick=()=>alert('Türkçe / English: temel arayüz Türkçe. İngilizce metinler bir sonraki sürümde çevrilebilir.');
if(localStorage.getItem('zevron_theme')==='light')document.body.classList.add('light');

const p=new URLSearchParams(location.search);
if(p.has('oauth_token')){
  token=p.get('oauth_token');
  localStorage.setItem('zevron_token',token);
  history.replaceState({},'', '/');
  api('/me').then(u=>{user=u;renderAuth()}).catch(()=>{token=null;localStorage.removeItem('zevron_token')});
}
if(token)api('/me').then(u=>{user=u;renderAuth()}).catch(()=>{localStorage.removeItem('zevron_token');token=null;renderAuth()});
else renderAuth();

if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
fetch('/api/health').then(r=>r.json()).then(s=>{
  msg('oauth-note', s.googleOAuth?'Google OAuth hazır':'Google OAuth anahtarı henüz tanımlanmadı, lütfen aşağıdaki formdan giriş yapın.');
}).catch(()=>{});
