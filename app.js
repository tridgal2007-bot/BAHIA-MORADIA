(() => {
  'use strict';

  const app = document.getElementById('app');
  const cfg = window.MORADIA_CONFIG || {};
  const configured = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && !cfg.supabaseUrl.includes('SEU-PROJETO') && !cfg.supabaseAnonKey.includes('SUA_CHAVE'));
  const client = configured && window.supabase?.createClient
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        realtime: { params: { eventsPerSecond: 10 } }
      }) : null;
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const dateTime = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const dateShort = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  const noPropertyPhoto = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"%3E%3Crect width="1200" height="800" fill="%23edf1e9"/%3E%3Cpath d="M430 430 600 285l170 145v145H430z" fill="none" stroke="%2394a58f" stroke-width="18" stroke-linejoin="round"/%3E%3Cpath d="M555 575v-105h90v105" fill="none" stroke="%2394a58f" stroke-width="15"/%3E%3Ctext x="600" y="690" text-anchor="middle" font-family="Arial" font-size="30" fill="%237b8d78"%3EFoto n%C3%A3o adicionada%3C/text%3E%3C/svg%3E';
  const avatarFallback = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"%3E%3Crect width="160" height="160" rx="32" fill="%23e9eee5"/%3E%3Ccircle cx="80" cy="58" r="27" fill="%23a7b5a1"/%3E%3Cpath d="M29 145c4-30 24-46 51-46s47 16 51 46" fill="%23a7b5a1"/%3E%3C/svg%3E';


  const DEFAULT_PREFERENCES = { theme: 'light', density: 'comfortable', reducedMotion: false, desktopNotifications: false };
  function readPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem('moradia_preferences_v1') || '{}');
      return {
        theme: ['light', 'dark', 'system'].includes(saved.theme) ? saved.theme : DEFAULT_PREFERENCES.theme,
        density: ['comfortable', 'compact'].includes(saved.density) ? saved.density : DEFAULT_PREFERENCES.density,
        reducedMotion: Boolean(saved.reducedMotion),
        desktopNotifications: Boolean(saved.desktopNotifications)
      };
    } catch { return { ...DEFAULT_PREFERENCES }; }
  }
  function applyPreferences() {
    const prefs = state.preferences;
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;
    document.documentElement.dataset.density = prefs.density;
    document.documentElement.dataset.motion = prefs.reducedMotion ? 'reduced' : 'full';
  }
  function persistPreferences() {
    try { localStorage.setItem('moradia_preferences_v1', JSON.stringify(state.preferences)); } catch { /* preferência local opcional */ }
    applyPreferences();
  }

  const state = {
    user: null, profile: null, properties: [], profiles: {}, favorites: new Set(),
    conversations: [], messages: [], currentChannel: null, currentConversation: null,
    notifications: [], unreadCount: 0, notificationChannel: null,
    reportTarget: null,
    filters: {}, pendingImages: [], loading: false, authMode: 'login',
    removedExistingPhotos: new Set(), removedNewFiles: new Set(), dataError: null,
    preferences: readPreferences()
  };
  applyPreferences();

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtMoney = value => money.format(Number(value || 0));
  const fmtPeriod = type => type === 'rent' ? '<small>/ mês</small>' : '<small>preço total</small>';
  const fmtLocation = p => [p.neighborhood, p.city, p.state].filter(Boolean).join(' · ');
  const fmtType = type => ({ house: 'Casa', apartment: 'Apartamento', studio: 'Studio', land: 'Terreno', commercial: 'Comercial', farm: 'Sítio / Fazenda', room: 'Quarto', penthouse: 'Cobertura', other: 'Outro' }[type] || (type || 'Imóvel').replace(/^\w/, x => x.toUpperCase()));
  const fmtTransaction = type => type === 'rent' ? 'Para alugar' : 'À venda';
  const fmtStatus = status => ({ active: 'Disponível', reserved: 'Reservado', sold: 'Vendido', rented: 'Alugado', inactive: 'Pausado' }[status] || status);
  const PUBLIC_STATUSES = ['active', 'reserved', 'sold', 'rented'];
  const isPublicStatus = status => PUBLIC_STATUSES.includes(status);
  const canInteractWithProperty = property => property?.status === 'active';
  const statusOptions = property => [
    ['active', 'Disponível'], ['reserved', 'Reservado'],
    [property?.transaction_type === 'rent' ? 'rented' : 'sold', property?.transaction_type === 'rent' ? 'Alugado' : 'Vendido'],
    ['inactive', 'Pausado']
  ];
  const PROFANITY_WORDS = ['arrombado','arrombada','babaca','bosta','buceta','cagada','cagar','caralho','corno','corna','cuzao','cuzinho','fdp','foda','foder','fodeu','fodido','fodida','fudido','fudida','pqp','vsf','vtnc','cacete','caceta','merda','merdinha','piranha','porra','puta','puto','vagabundo','vagabunda','idiota','imbecil','otario','otaria','desgraca','desgracado','desgracada','escroto','escrota','retardado','retardada','viado','viadinho','filhadaputa','filhodaputa','vaitomarnocu','tomarnocu','vaisefoder','vaiseferrar','putaquepariu'];
  function normalizedMessage(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2').replace(/[013457@$]/g, c => ({'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s'}[c]));
  }
  function containsProfanity(value) {
    const text = normalizedMessage(value);
    return PROFANITY_WORDS.some(word => {
      const spacedLetters = word.split('').join('[^a-z0-9]*');
      return new RegExp(`(^|[^a-z0-9])${spacedLetters}([^a-z0-9]|$)`, 'i').test(text);
    });
  }
  const photo = (property, index = 0) => property.images?.[index] || property.images?.[0] || noPropertyPhoto;
  const ownerOf = property => state.profiles[property.owner_id] || { id: property.owner_id, full_name: 'Perfil do anunciante', avatar_url: avatarFallback, city: property.city, state: property.state };
  const isLoggedIn = () => Boolean(state.user);
  const icon = (name, size = 18) => {
    const paths = {
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>', pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>', bed: '<path d="M2 4v16M2 8h20v12M2 17h20M7 8v4h6V8"/><path d="M13 12h9"/>', bath: '<path d="M9 6 7.5 4.5a2.1 2.1 0 0 0-3 3L6 9"/><path d="M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-3Z"/><path d="M7 20v2m10-2v2"/>', car: '<path d="m5 11 1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11"/><path d="M3 11h18v8H3z"/><path d="M6 19v2m12-2v2M6 15h.01M18 15h.01"/>', area: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v4m4-4v2m4-2v4m4-4v2M3 8h4M3 12h2m-2 4h4m-4 4h2"/>', chat: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>', plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>', close: '<path d="m18 6-12 12M6 6l12 12"/>', check: '<path d="m5 12 4 4L19 6"/>', camera: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-4-4Z"/><circle cx="12" cy="13" r="3"/><path d="M14 4v4h4"/>', logout: '<path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>', trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m4 4v7m6-7v7"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>' , settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a7.8 7.8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a7.8 7.8 0 0 1-1.8-1l-1.7.7-1.4-2.4 1.4-1.1a7.5 7.5 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a7.8 7.8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a7.8 7.8 0 0 1 1.8 1l1.7-.7 1.4 2.4-1.4 1.1a7.5 7.5 0 0 1 0 2Z"/>', bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>', shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>', home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1Z"/>', filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>', calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 5.2 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.7l.5 2.7a2 2 0 0 1-.6 1.9L8.1 11a16 16 0 0 0 4.9 4.9l1.7-1.9a2 2 0 0 1 1.9-.6l2.7.5a2 2 0 0 1 1.7 2Z"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'
    };
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.home}</svg>`;
  };

  function connectionNotice() {
    return 'Configure a URL e a chave pública do seu projeto no arquivo config.js para carregar os dados reais do Supabase.';
  }
  function toast(message, type = '') {
    let stack = document.querySelector('.toast-stack');
    if (!stack) { stack = document.createElement('div'); stack.className = 'toast-stack'; document.body.appendChild(stack); }
    const item = document.createElement('div'); item.className = `toast ${type}`; item.textContent = message; stack.appendChild(item);
    setTimeout(() => item.remove(), 3600);
  }
  function go(path) { location.hash = path.startsWith('#') ? path : `#${path}`; }
  function routeInfo() {
    const raw = (location.hash || '#home').slice(1);
    const [path, query = ''] = raw.split('?');
    return { path: path || 'home', params: new URLSearchParams(query), parts: (path || 'home').split('/') };
  }
  function statusClass(status) { return `status-${status || 'active'}`; }

  async function loadInitialData() {
    // Limpa os registros locais legados; anúncios só podem vir do Supabase.
    try {
      localStorage.removeItem('moradia_demo_v2');
      localStorage.removeItem('moradia_demo_session');
    } catch { /* armazenamento indisponível: segue sem dados locais */ }

    state.properties = [];
    state.profiles = {};
    state.favorites = new Set();
    state.conversations = [];
    state.messages = [];

    if (!client) {
      state.dataError = connectionNotice();
      return;
    }

    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      state.user = sessionData?.session?.user || null;
      if (state.user) await loadOwnProfile();
      await loadProperties();
      if (state.user) {
        await loadFavorites();
        await loadConversations();
        await loadNotifications();
        subscribeNotifications();
      }
    } catch (error) {
      console.error('[Moradia] Falha ao inicializar:', error);
      state.dataError = error.message || 'Não foi possível conectar ao Supabase.';
    }
  }

  async function loadProperties() {
    if (!client) {
      state.properties = [];
      state.profiles = {};
      return;
    }
    try {
      const { data, error } = await client.from('properties').select('*').order('created_at', { ascending: false }).limit(120);
      if (error) throw error;
      state.properties = data || [];
      const ids = [...new Set(state.properties.map(p => p.owner_id).filter(Boolean))];
      state.profiles = {};
      if (ids.length) {
        const { data: people, error: pErr } = await client.from('profiles').select('id,full_name,avatar_url,phone,whatsapp,bio,city,state').in('id', ids);
        if (pErr) throw pErr;
        (people || []).forEach(profile => { state.profiles[profile.id] = profile; });
      }
      if (state.profile?.id) state.profiles[state.profile.id] = state.profile;
      state.dataError = null;
    } catch (error) {
      console.error(error);
      state.properties = [];
      state.dataError = error.message || 'Não foi possível carregar os imóveis. Verifique as tabelas e políticas RLS do Supabase.';
      toast(`Não foi possível carregar os imóveis: ${state.dataError}`, 'error');
    }
  }
  async function loadOwnProfile() {
    if (!client || !state.user) return;
    const { data, error } = await client.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
    if (error) { console.warn(error); return; }
    state.profile = data || { id: state.user.id, full_name: state.user.user_metadata?.full_name || 'Meu perfil' };
    state.profiles[state.user.id] = state.profile;
  }
  async function loadFavorites() {
    if (!client || !state.user) return;
    const { data, error } = await client.from('favorites').select('property_id').eq('user_id', state.user.id);
    if (error) { console.warn(error); return; }
    state.favorites = new Set((data || []).map(x => x.property_id));
  }
  async function loadNotifications() {
    if (!client || !state.user) { state.notifications = []; state.unreadCount = 0; return; }
    const [listResult, countResult] = await Promise.all([
      client.from('notifications').select('id,user_id,conversation_id,message_id,created_at,read_at')
        .eq('user_id', state.user.id).order('created_at', { ascending: false }).limit(100),
      client.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', state.user.id).is('read_at', null)
    ]);
    if (listResult.error || countResult.error) {
      console.warn('[Moradia] Notificações indisponíveis:', listResult.error?.message || countResult.error?.message);
      return;
    }
    state.notifications = listResult.data || [];
    state.unreadCount = countResult.count ?? state.notifications.filter(n => !n.read_at).length;
  }
  async function markConversationNotificationsRead(conversationId) {
    if (!client || !state.user || !conversationId) return;
    const { error } = await client.from('notifications').update({ read_at: new Date().toISOString() })
      .eq('user_id', state.user.id).eq('conversation_id', conversationId).is('read_at', null);
    if (error) console.warn('[Moradia] Não foi possível marcar notificações como lidas:', error.message);
    await loadNotifications();
  }
  function showDesktopNotification(notification) {
    if (!state.preferences.desktopNotifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const conversation = state.conversations.find(c => c.id === notification.conversation_id);
    if (!conversation) return;
    const otherId = conversation.buyer_id === state.user.id ? conversation.owner_id : conversation.buyer_id;
    const other = state.profiles[otherId] || {};
    const property = state.properties.find(p => p.id === conversation.property_id);
    const desktop = new Notification('Nova mensagem na Moradia', {
      body: `${other.full_name || 'Você recebeu uma mensagem'} · ${property?.title || 'Conversa sobre imóvel'}`,
      tag: `moradia-${conversation.id}`
    });
    desktop.onclick = () => { window.focus(); go(`messages/${encodeURIComponent(conversation.id)}`); };
  }
  function subscribeNotifications() {
    if (!client || !state.user) return;
    if (state.notificationChannel) client.removeChannel(state.notificationChannel);
    state.notificationChannel = client.channel(`moradia-notifications-${state.user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${state.user.id}` }, async payload => {
        await loadNotifications();
        await loadConversations();
        if (state.currentConversation === payload.new.conversation_id) {
          await markConversationNotificationsRead(payload.new.conversation_id);
        } else {
          toast('Você recebeu uma nova mensagem.', 'success');
          showDesktopNotification(payload.new);
        }
        render();
      }).subscribe();
  }

  async function refresh() {
    await loadProperties();
    if (state.user && client) { await loadFavorites(); await loadNotifications(); }
    render();
  }

  function header() {
    const route = routeInfo().path;
    if (route === 'auth') return '';
    const nav = [ ['home','Início'], ['explore','Explorar imóveis'], ['publish','Anunciar imóvel'] ];
    const avatar = state.profile?.avatar_url || state.user?.user_metadata?.avatar_url || avatarFallback;
    return `
      <header class="topbar"><div class="topbar-inner">
        <a class="brand" href="#home" aria-label="Moradia início"><img class="brand-image" src="./logo/moradia.svg" alt="Moradia — seu lugar no mundo"></a>
        <nav class="main-nav" aria-label="Navegação principal">${nav.map(([path,label]) => `<a class="nav-link ${route === path ? 'active' : ''}" href="#${path}">${label}</a>`).join('')}</nav>
        <div class="top-actions">
          ${isLoggedIn() ? `<a class="icon-btn" href="#favorites" title="Favoritos" aria-label="Favoritos">${icon('heart')}</a><a class="icon-btn notification-bell" href="#messages" title="Mensagens e notificações" aria-label="Mensagens, ${state.unreadCount} não lidas">${icon('bell')}${state.unreadCount ? `<span class="notification-count">${state.unreadCount > 99 ? '99+' : state.unreadCount}</span>` : ''}</a><a class="avatar-button" href="#dashboard"><img class="user-avatar" src="${esc(avatar)}" onerror="this.src='${avatarFallback}'"><span>${esc((state.profile?.full_name || state.user?.email || 'Minha conta').split(' ')[0])}</span></a>` : `<a class="btn btn-ghost desktop-action" href="#auth">Entrar</a><a class="btn btn-primary btn-sm desktop-action" href="#auth">Criar conta</a>`}<a class="icon-btn settings-shortcut ${route === 'settings' ? 'active' : ''}" href="#settings" title="Configurações" aria-label="Configurações">${icon('settings')}</a>
        </div>
      </div></header>${!client?'<div class="connection-banner"><span>◉</span> Visualização local sem conexão — configure o arquivo <strong>config.js</strong> para carregar imóveis reais e habilitar login, anúncios e mensagens.</div>':(state.dataError?`<div class="connection-banner connection-error"><span>!</span> Não foi possível carregar os dados do Supabase: ${esc(state.dataError)}</div>`:'')}`;
  }

  function bottomNavigation() {
    const { path, parts } = routeInfo();
    if (path === 'auth') return '';
    const profileActive = ['dashboard','settings'].includes(path) || parts[0] === 'profile';
    const accountHref = isLoggedIn() ? '#dashboard' : '#auth';
    const unread = state.unreadCount ? `<span class="bottom-nav-badge">${state.unreadCount > 99 ? '99+' : state.unreadCount}</span>` : '';
    const item = (href, name, label, active, extra = '') => `<a class="bottom-nav-item ${active ? 'active' : ''} ${extra}" href="${href}" ${active ? 'aria-current="page"' : ''}>${icon(name,20)}<span>${label}</span></a>`;
    return `<nav class="mobile-bottom-nav" aria-label="Navegação principal">
      ${item('#explore','search','Explorar',path==='explore')}
      ${item('#favorites','heart','Salvos',path==='favorites')}
      ${item('#home','home','Início',path==='home', 'bottom-nav-home')}
      <a class="bottom-nav-item ${path==='messages'?'active':''}" href="#messages" ${path==='messages'?'aria-current="page"':''}>${icon('chat',20)}<span>Mensagens</span>${unread}</a>
      ${item(accountHref,'user',isLoggedIn()?'Conta':'Entrar',profileActive || (!isLoggedIn()&&path==='auth'))}
    </nav>`;
  }
  function footer() {
    return `<footer class="footer"><div class="container"><div class="footer-grid">
      <div><a class="brand footer-brand" href="#home"><img class="brand-image" src="./logo/moradia-invertida.svg" alt="Moradia — seu lugar no mundo"></a><p>Mais do que encontrar um imóvel, encontrar um lugar para chamar de seu. Descubra, anuncie e converse com tranquilidade.</p></div>
      <div><h4>Explorar</h4><a href="#explore">Comprar imóvel</a><a href="#explore?transaction=rent">Alugar imóvel</a><a href="#explore?type=apartment">Apartamentos</a><a href="#explore?type=house">Casas</a></div>
      <div><h4>Para anunciar</h4><a href="#publish">Publicar imóvel</a><a href="#dashboard">Gerenciar anúncios</a><a href="#auth">Criar perfil</a></div>
      <div><h4>Sua conta</h4><a href="#favorites">Favoritos</a><a href="#messages">Mensagens</a><a href="#settings">Configurações</a><a href="#dashboard">Meu perfil</a></div>
    </div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Moradia. Todos os direitos reservados.</span><span>Feito para aproximar pessoas e bons lugares.</span></div></div></footer>`;
  }
  function propertyCard(p) {
    const owner = ownerOf(p); const favorite = state.favorites.has(p.id);
    const first = photo(p);
    return `<article class="property-card">
      <a href="#property/${encodeURIComponent(p.id)}" aria-label="Ver ${esc(p.title)}">
        <div class="card-image-wrap"><img class="card-image" src="${esc(first)}" alt="${esc(p.title)}" loading="lazy" onerror="this.src='${noPropertyPhoto}'"><div class="card-image-overlay"></div>
          <div class="card-topline"><span class="badge ${p.transaction_type === 'rent' ? 'badge-orange' : 'badge-lime'}">${fmtTransaction(p.transaction_type)}</span><span class="status-pill ${statusClass(p.status)}">${fmtStatus(p.status)}</span></div>
        </div>
      </a>
      <button class="card-heart ${favorite ? 'is-favorite' : ''} ${canInteractWithProperty(p) || favorite ? '' : 'is-disabled'}" style="position:absolute;right:14px;top:14px" ${canInteractWithProperty(p) || favorite ? `data-action="favorite" data-id="${esc(p.id)}" title="${favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}"` : 'disabled title="Este imóvel não aceita novas interações"'} aria-label="${favorite ? 'Remover dos favoritos' : canInteractWithProperty(p) ? 'Adicionar aos favoritos' : 'Imóvel indisponível'}">${favorite ? '♥' : canInteractWithProperty(p) ? '♡' : '🔒'}</button>
      <div class="card-body"><div class="card-meta"><span>${esc(fmtType(p.property_type))}</span><span>•</span><span>${p.area_m2 ? `${Number(p.area_m2)} m²` : 'Área não informada'}</span></div>
        <a href="#property/${encodeURIComponent(p.id)}"><h3 class="card-title">${esc(p.title)}</h3></a><div class="card-location">${icon('pin',13)} ${esc(fmtLocation(p))}</div>
        <div class="card-price-row"><div class="card-price">${fmtMoney(p.price)} <span class="card-period">${p.transaction_type === 'rent' ? '/ mês' : ''}</span></div><a class="text-link" href="#property/${encodeURIComponent(p.id)}">Ver imóvel ${icon('arrow',13)}</a></div>
        <div class="card-facts">${p.bedrooms ? `<span>${icon('bed',13)} ${p.bedrooms} quartos</span>` : ''}${p.bathrooms ? `<span>${icon('bath',13)} ${p.bathrooms} banh.</span>` : ''}${p.parking_spaces ? `<span>${icon('car',13)} ${p.parking_spaces} vagas</span>` : ''}</div>
        <a class="card-owner" href="#profile/${encodeURIComponent(owner.id)}"><img src="${esc(owner.avatar_url || avatarFallback)}" onerror="this.src='${avatarFallback}'" alt=""><span>Publicado por <strong>${esc(owner.full_name || 'Anunciante')}</strong></span></a>
      </div></article>`;
  }
  function homePage() {
    const recent = state.properties.filter(p => p.status === 'active').slice(0, 3);
    const rentals = state.properties.filter(p => p.status === 'active' && p.transaction_type === 'rent').slice(0, 3);
    return `<main class="page"><div class="container">
      <section class="hero"><div class="hero-copy"><div class="hero-kicker"><span></span> Encontre um lugar que combine com você</div><h1>Seu próximo capítulo começa <em>aqui.</em></h1><p>Casas, apartamentos e espaços especiais para comprar ou alugar. Descubra possibilidades e converse diretamente com quem anuncia.</p><div class="hero-actions"><a class="btn btn-lime" href="#explore">Explorar imóveis ${icon('arrow',16)}</a><a class="btn btn-outline" style="background:#ffffff12;border-color:#ffffff30;color:white" href="#publish">Quero anunciar ${icon('plus',16)}</a></div><div class="hero-note"><span class="hero-note-symbol">✦</span><span><strong>Boas conversas.</strong> Negócios diretamente entre pessoas.</span></div></div>
        <div class="hero-art" aria-label="Ilustração tridimensional de uma casa"><div class="hero-orbit"></div><div class="hero-visual" id="hero-visual"><div class="scene-glow"></div><div class="house-scene"><div class="house-ground"></div><div class="house-main"><div class="house-front"></div><div class="house-side"></div><div class="house-roof"></div><div class="house-roof-side"></div><div class="house-window"></div><div class="house-door"></div><div class="house-side-window"></div></div><div class="scene-tree"></div></div><div class="floating-stat one"><span class="stat-icon">⌂</span><div><strong>Seu novo lar</strong><small>Está mais perto do que parece</small></div></div><div class="floating-stat two"><span class="stat-icon">✦</span><div><strong>${state.properties.length} imóveis cadastrados</strong><small>Somente anúncios reais do catálogo</small></div></div></div></div>
      </section>
      <form class="quick-search" data-form="quick-search"><div class="search-field"><label>Onde você quer morar?</label><input name="location" placeholder="Cidade, bairro ou região"></div><div class="search-field"><label>O que procura?</label><select name="transaction"><option value="">Comprar ou alugar</option><option value="sale">Comprar</option><option value="rent">Alugar</option></select></div><div class="search-field"><label>Tipo de imóvel</label><select name="type"><option value="">Todos os tipos</option><option value="house">Casa</option><option value="apartment">Apartamento</option><option value="land">Terreno</option><option value="commercial">Comercial</option><option value="studio">Studio</option></select></div><button class="btn btn-primary" type="submit">${icon('search',17)} Buscar imóveis</button></form>
      <div class="trust-row"><div class="trust-item"><div class="trust-icon">⌂</div><div><strong>${state.properties.length}</strong><span>imóveis no catálogo</span></div></div><div class="trust-item"><div class="trust-icon">♡</div><div><strong>Do seu jeito</strong><span>Venda ou aluguel</span></div></div><div class="trust-item"><div class="trust-icon">◉</div><div><strong>Direto com dono</strong><span>Contato sem complicação</span></div></div><div class="trust-item"><div class="trust-icon">✦</div><div><strong>Mais conexão</strong><span>Converse pelo chat</span></div></div></div>
      <section class="section"><div class="section-head"><div><div class="eyebrow">Escolhas que inspiram</div><h2 class="section-title">Imóveis em destaque</h2><p class="section-subtitle">Lugares que merecem estar na sua lista.</p></div><a class="text-link" href="#explore">Ver todos ${icon('arrow',14)}</a></div>${recent.length ? `<div class="property-grid">${recent.map(propertyCard).join('')}</div>` : emptyState('Ainda não há imóveis publicados','Seja o primeiro a anunciar um espaço na Moradia.','Anunciar imóvel','publish')}</section>
      <section class="section"><div class="promo-banner"><div class="promo-banner-copy"><div class="eyebrow">Tem um imóvel?</div><h3>Seu próximo bom negócio começa com um anúncio.</h3><p>Apresente os detalhes, publique suas fotos e fale com interessados.</p></div><a href="#publish" class="btn btn-primary">Anunciar meu imóvel ${icon('arrow',15)}</a></div></section>
      ${rentals.length ? `<section class="section"><div class="section-head"><div><div class="eyebrow">Encontre seu novo endereço</div><h2 class="section-title">Para alugar</h2><p class="section-subtitle">Espaços para viver o próximo momento.</p></div><a href="#explore?transaction=rent" class="text-link">Ver aluguéis ${icon('arrow',14)}</a></div><div class="property-grid">${rentals.map(propertyCard).join('')}</div></section>` : ''}
    </div></main>`;
  }
  function emptyState(title, description, label, path) {
    return `<div class="empty-state"><div class="empty-icon">⌂</div><h3>${esc(title)}</h3><p>${esc(description)}</p>${label ? `<a class="btn btn-primary" href="#${path}">${esc(label)} ${icon('arrow',14)}</a>` : ''}</div>`;
  }
  function explorePage(params) {
    const f = { location: params.get('location') || '', transaction: params.get('transaction') || '', type: params.get('type') || '', min: '', max: '', bedrooms: '' };
    let list = state.properties.filter(p => isPublicStatus(p.status));
    if (f.location) list = list.filter(p => `${p.title} ${p.neighborhood} ${p.city} ${p.state} ${p.address}`.toLowerCase().includes(f.location.toLowerCase()));
    if (f.transaction) list = list.filter(p => p.transaction_type === f.transaction);
    if (f.type) list = list.filter(p => p.property_type === f.type);
    if (state.filters.min) list = list.filter(p => Number(p.price) >= Number(state.filters.min));
    if (state.filters.max) list = list.filter(p => Number(p.price) <= Number(state.filters.max));
    if (state.filters.bedrooms) list = list.filter(p => Number(p.bedrooms) >= Number(state.filters.bedrooms));
    const current = state.filters;
    return `<main class="page"><div class="container"><div class="page-heading"><div><div class="eyebrow">Descubra possibilidades</div><h1>Explore imóveis</h1><p>Encontre um espaço que faça sentido para o seu momento.</p></div><a href="#publish" class="btn btn-primary">${icon('plus',16)} Anunciar imóvel</a></div>
      <form class="filter-panel" data-form="filters"><div class="field"><label>Localização ou palavra-chave</label><input name="location" value="${esc(f.location)}" placeholder="Ex.: Pituba, Salvador"></div><div class="field"><label>Modalidade</label><select name="transaction"><option value="">Todas</option><option value="sale" ${f.transaction==='sale'?'selected':''}>Comprar</option><option value="rent" ${f.transaction==='rent'?'selected':''}>Alugar</option></select></div><div class="field"><label>Tipo</label><select name="type"><option value="">Todos</option>${['house','apartment','studio','land','commercial','farm','room','penthouse','other'].map(t=>`<option value="${t}" ${f.type===t?'selected':''}>${fmtType(t)}</option>`).join('')}</select></div><div class="field"><label>Preço mínimo (R$)</label><input name="min" type="number" min="0" value="${esc(current.min||'')}" placeholder="0"></div><div class="field"><label>Preço máximo (R$)</label><input name="max" type="number" min="0" value="${esc(current.max||'')}" placeholder="Sem limite"></div><button class="btn btn-primary" type="submit">${icon('filter',15)} Filtrar</button><div class="field"><label>Quartos a partir de</label><select name="bedrooms"><option value="">Qualquer</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${current.bedrooms==n?'selected':''}>${n}+</option>`).join('')}</select></div><button type="button" class="btn btn-ghost btn-sm" data-action="clear-filters">Limpar filtros</button></form>
      <div class="section-head" style="margin-bottom:17px"><div><strong style="font:800 17px var(--display)">${list.length} ${list.length===1?'imóvel encontrado':'imóveis encontrados'}</strong><p class="section-subtitle" style="margin-top:4px">Anúncios disponíveis e encerrados para consulta. Somente imóveis disponíveis aceitam contato.</p></div><span class="badge">Atualizado agora</span></div>
      ${list.length ? `<div class="property-grid">${list.map(propertyCard).join('')}</div>` : emptyState(state.properties.length ? 'Nenhum imóvel encontrado' : 'Ainda não há imóveis publicados', state.properties.length ? 'Tente mudar a localização ou remover alguns filtros.' : 'Os imóveis adicionados ao Supabase aparecerão aqui assim que forem publicados.')}
    </div></main>`;
  }
  function detailPage(id) {
    const p = state.properties.find(x => String(x.id) === String(id));
    if (!p) return `<main class="page"><div class="container">${emptyState('Este imóvel não está disponível','Talvez o anúncio tenha sido removido ou o endereço esteja incorreto.','Voltar para explorar','explore')}</div></main>`;
    const owner = ownerOf(p); const imagesList = p.images?.length ? p.images : [noPropertyPhoto];
    const features = p.features || [];
    const canManage = state.user && p.owner_id === state.user.id;
    const canInteract = canInteractWithProperty(p);
    const mapUrl = p.latitude && p.longitude ? `https://www.openstreetmap.org/export/embed.html?bbox=${Number(p.longitude)-.012}%2C${Number(p.latitude)-.009}%2C${Number(p.longitude)+.012}%2C${Number(p.latitude)+.009}&layer=mapnik&marker=${p.latitude}%2C${p.longitude}` : '';
    return `<main class="page"><div class="container"><div class="tiny muted" style="margin-bottom:18px"><a href="#explore">Explorar imóveis</a> / ${esc(fmtType(p.property_type))} / ${esc(p.city)}</div>
      <div class="detail-gallery">${imagesList.slice(0,4).map((src,i)=>`<img class="gallery-img" src="${esc(src)}" alt="Foto ${i+1} de ${esc(p.title)}" onerror="this.src='${noPropertyPhoto}'" data-action="view-image" data-src="${esc(src)}">`).join('')}${imagesList.length>4?`<div class="gallery-more"><img class="gallery-img" src="${esc(imagesList[4])}" alt="Mais fotos"><span>+${imagesList.length-4} fotos</span></div>`:''}</div>
      <div class="detail-layout"><section><div class="detail-title-row"><div><span class="badge ${p.transaction_type==='rent'?'badge-orange':'badge-lime'}">${fmtTransaction(p.transaction_type)} · ${esc(fmtType(p.property_type))}</span> <span class="status-pill ${statusClass(p.status)}">${fmtStatus(p.status)}</span><h1>${esc(p.title)}</h1><div class="detail-location">${icon('pin',14)} ${esc([p.address,p.neighborhood,p.city,p.state].filter(Boolean).join(', '))}</div></div><div class="detail-price">${fmtMoney(p.price)}${fmtPeriod(p.transaction_type)}</div></div>
        <div class="facts-strip"><div class="fact-box"><span>Área útil</span><strong>${p.area_m2 ? `${p.area_m2} m²` : '—'}</strong></div><div class="fact-box"><span>Quartos</span><strong>${p.bedrooms || 0}</strong></div><div class="fact-box"><span>Banheiros</span><strong>${p.bathrooms || 0}</strong></div><div class="fact-box"><span>Vagas</span><strong>${p.parking_spaces || 0}</strong></div></div>
        <section class="section" style="margin-top:28px"><div class="eyebrow">Sobre o imóvel</div><h3 class="panel-title" style="font-size:20px;margin:8px 0 13px">Um pouco mais sobre este espaço</h3><p class="detail-description">${esc(p.description)}</p></section>
        <section class="section" style="margin-top:30px"><div class="eyebrow">Detalhes</div><h3 class="panel-title" style="font-size:20px;margin:8px 0 17px">O que este imóvel oferece</h3><div class="feature-list">${[...features, p.furnished?'Mobiliado':null, p.pets_allowed?'Aceita pets':null, p.accepts_financing?'Aceita financiamento':null, p.accepts_trade?'Aceita permuta':null].filter(Boolean).map(x=>`<div class="feature-item">${esc(x)}</div>`).join('') || '<span class="muted tiny">O anunciante não adicionou diferenciais.</span>'}</div></section>
        <section class="section" style="margin-top:30px"><div class="eyebrow">Localização</div><h3 class="panel-title" style="font-size:20px;margin:8px 0 15px">Onde fica</h3>${mapUrl ? `<iframe class="map-frame" loading="lazy" src="${mapUrl}" title="Mapa da localização do imóvel"></iframe><a class="text-link" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=16/${p.latitude}/${p.longitude}">Abrir mapa em tela cheia ${icon('arrow',13)}</a>` : `<div class="map-placeholder">${icon('pin',22)}<p>${esc([p.neighborhood,p.city,p.state].filter(Boolean).join(' · '))}</p><span>O anunciante ainda não informou as coordenadas exatas do imóvel.</span></div>`}</section>
      </section><aside class="contact-card"><div class="eyebrow">${canManage?'Seu anúncio':'Converse com o anunciante'}</div><div class="contact-price">${fmtMoney(p.price)}${p.transaction_type==='rent'?'<small> / mês</small>':''}</div><div class="tiny muted" style="margin-top:4px">${p.condo_fee?`Condomínio ${fmtMoney(p.condo_fee)} · `:''}${p.iptu?`IPTU ${fmtMoney(p.iptu)}`:''}</div>
        <div class="owner-mini"><img src="${esc(owner.avatar_url||avatarFallback)}" onerror="this.src='${avatarFallback}'"><div><strong>${esc(owner.full_name||'Anunciante')}</strong><span>Anunciante na Moradia</span><a class="text-link" style="font-size:10px;margin-top:6px" href="#profile/${encodeURIComponent(owner.id)}">Ver perfil ${icon('arrow',11)}</a></div></div>
        ${canManage?`<a class="btn btn-primary btn-block" href="#publish?id=${encodeURIComponent(p.id)}">${icon('edit',15)} Editar anúncio</a><a class="btn btn-outline btn-block" href="#dashboard" style="margin-top:8px">Gerenciar meus imóveis</a>`:canInteract?`<button class="btn btn-primary btn-block" data-action="start-chat" data-id="${esc(p.id)}">${icon('chat',16)} Chamar no chat</button>${owner.whatsapp?`<a class="btn btn-outline btn-block" target="_blank" rel="noopener" href="https://wa.me/${String(owner.whatsapp).replace(/\D/g,'')}" style="margin-top:9px">Conversar pelo WhatsApp</a>`:''}${owner.phone?`<a class="btn btn-ghost btn-block" href="tel:${esc(owner.phone)}" style="margin-top:5px">${icon('phone',14)} ${esc(owner.phone)}</a>`:''}<button class="btn btn-outline btn-block" style="margin-top:9px" data-action="favorite" data-id="${esc(p.id)}">${state.favorites.has(p.id)?'♥ Salvo nos favoritos':'♡ Salvar nos favoritos'}</button>`:`<div class="unavailable-notice"><strong>${esc(fmtStatus(p.status))}</strong><span>Este imóvel não está disponível para contato, favoritos ou novas conversas.</span></div>`}
        ${!canManage ? `<button class="btn btn-ghost btn-block report-link" style="margin-top:10px" data-action="report-user" data-user-id="${esc(owner.id)}" data-property-id="${esc(p.id)}">${icon('shield',14)} Denunciar anunciante</button>` : ''}
        <div class="divider"></div><div class="tiny muted" style="display:flex;align-items:center;gap:7px">${icon('shield',14)} Converse com segurança e denuncie comportamentos inadequados.</div>
      </aside></div></div></main>`;
  }
  function profilePage(id) {
    const owner = state.profiles[id] || (state.profile?.id === id ? state.profile : null);
    const list = state.properties.filter(p => p.owner_id === id && isPublicStatus(p.status));
    const hasAvailableListing = list.some(p => p.status === 'active');
    if (!owner) return `<main class="page"><div class="container">${emptyState('Perfil não encontrado','Este anunciante ainda não tem um perfil público disponível.','Explorar imóveis','explore')}</div></main>`;
    return `<main class="page"><div class="container"><section class="profile-hero"><img class="profile-large-avatar" src="${esc(owner.avatar_url||avatarFallback)}" onerror="this.src='${avatarFallback}'"><div class="profile-hero-copy"><div class="eyebrow" style="color:#c1d0c4">Perfil do anunciante</div><h1>${esc(owner.full_name)}</h1><p>${esc([owner.city,owner.state].filter(Boolean).join(' · ') || 'Na Moradia')}</p><div class="profile-stats"><div><strong>${list.length}</strong><span>imóveis publicados</span></div><div><strong>Moradia</strong><span>anunciante</span></div></div></div>${state.user?.id===id?'<a class="btn btn-lime" href="#dashboard">Editar perfil</a>':''}</section>
      <div class="split-layout" style="margin-top:25px"><section><div class="section-head"><div><div class="eyebrow">Anúncios publicados</div><h2 class="section-title" style="font-size:25px">Imóveis deste anunciante</h2></div></div>${list.length?`<div class="property-grid">${list.map(propertyCard).join('')}</div>`:emptyState('Nenhum imóvel disponível','Este anunciante ainda não tem imóveis ativos.')}</section><aside class="panel"><h3 class="panel-title">Sobre ${esc(owner.full_name.split(' ')[0])}</h3><p class="detail-description">${esc(owner.bio||'Este anunciante ainda não adicionou uma apresentação.')}</p>${state.user?.id !== id ? `<button class="btn btn-ghost btn-block report-link" style="margin-top:12px" data-action="report-user" data-user-id="${esc(id)}">${icon('shield',14)} Denunciar este perfil</button>` : ''}${hasAvailableListing && owner.phone?`<div class="divider"></div><div class="tiny muted">Telefone</div><strong style="font-size:13px">${esc(owner.phone)}</strong>`:''}${hasAvailableListing && owner.whatsapp?`<a class="btn btn-outline btn-block" style="margin-top:15px" target="_blank" rel="noopener" href="https://wa.me/${String(owner.whatsapp).replace(/\D/g,'')}">Conversar pelo WhatsApp</a>`:''}${!hasAvailableListing?`<div class="notice" style="margin-top:15px">Este anunciante não possui imóveis disponíveis para contato no momento.</div>`:''}</aside></div></div></main>`;
  }
  function dashboardPage() {
    if (!client) return `<main class="page"><div class="container">${emptyState('Conecte o Supabase para acessar sua conta',connectionNotice(),'Configurar conexão','auth')}</div></main>`;
    if (!isLoggedIn()) return authRequired('Entre para acessar seu painel e gerenciar seus anúncios.');
    const list = state.properties.filter(p => p.owner_id === state.user.id);
    const active = list.filter(p => p.status === 'active').length;
    const rented = list.filter(p => p.status === 'rented' || p.status === 'sold').length;
    return `<main class="page"><div class="container"><div class="page-heading"><div><div class="eyebrow">Área do anunciante</div><h1>Meu espaço</h1><p>Cuide dos seus anúncios e mantenha seu perfil atualizado.</p></div><a class="btn btn-primary" href="#publish">${icon('plus',16)} Novo anúncio</a></div>
      <div class="dashboard-stat-grid"><div class="dashboard-stat"><span>Total de anúncios</span><strong>${list.length}</strong><em>Seu catálogo</em></div><div class="dashboard-stat"><span>Publicados</span><strong>${active}</strong><em>Visíveis para todos</em></div><div class="dashboard-stat"><span>Finalizados</span><strong>${rented}</strong><em>Vendidos ou alugados</em></div><div class="dashboard-stat"><span>Conversas</span><strong>${state.conversations.length}</strong><em>Interessados em contato</em></div></div>
      <div class="split-layout"><section><div class="section-head"><div><div class="eyebrow">Seu catálogo</div><h2 class="section-title" style="font-size:24px">Meus imóveis</h2></div></div>${list.length?list.map(p=>`<div class="listing-row"><img src="${esc(photo(p))}" onerror="this.src='${noPropertyPhoto}'"><div><h4>${esc(p.title)}</h4><p>${esc(fmtLocation(p))} · ${fmtMoney(p.price)} ${p.transaction_type==='rent'?'/ mês':''}</p><span class="status-pill ${statusClass(p.status)}">${fmtStatus(p.status)}</span></div><div class="listing-actions"><a class="btn btn-outline btn-sm" href="#property/${encodeURIComponent(p.id)}">Ver</a><a class="btn btn-outline btn-sm" href="#publish?id=${encodeURIComponent(p.id)}">${icon('edit',13)} Editar</a><label class="status-select-wrap"><span>Status</span><select class="status-select" data-status-select data-id="${esc(p.id)}" aria-label="Alterar status de ${esc(p.title)}">${statusOptions(p).map(([v,l])=>`<option value="${v}" ${p.status===v?'selected':''}>${l}</option>`).join('')}</select></label><button class="btn btn-danger btn-sm" data-action="delete-property" data-id="${esc(p.id)}" title="Excluir">${icon('trash',13)}</button></div></div>`).join(''):emptyState('Você ainda não publicou imóveis','Crie seu primeiro anúncio e comece a receber mensagens.','Publicar imóvel','publish')}</section>
      <aside><div class="panel"><h3 class="panel-title">Meu perfil público</h3><div class="owner-mini" style="border:0;padding:0;margin:0 0 15px"><img src="${esc(state.profile?.avatar_url||avatarFallback)}"><div><strong>${esc(state.profile?.full_name||'Meu perfil')}</strong><span>Seu perfil de anunciante</span></div></div><p class="tiny muted">Adicione uma apresentação, telefone e WhatsApp para que interessados possam conhecer você.</p><button class="btn btn-outline btn-block" data-action="edit-profile">${icon('edit',14)} Editar perfil</button><a class="btn btn-ghost btn-block" href="#profile/${encodeURIComponent(state.user.id)}">Ver perfil público</a><div class="divider"></div><a class="text-link" href="#settings">${icon('settings',14)} Configurações</a></div><button class="btn btn-ghost btn-block" style="margin-top:12px" data-action="logout">${icon('logout',14)} Sair da conta</button></aside>
      </div></div></main>`;
  }
  function authRequired(message) { return `<main class="page"><div class="container">${emptyState('Entre na sua conta',message,'Entrar ou criar conta','auth')}</div></main>`; }
  function authPage() {
    const isLogin = state.authMode === 'login';
    return `<main class="page auth-page"><div class="container auth-container"><div class="auth-wrap">
      <section class="auth-art">
        <a class="auth-back-link" href="#home">${icon('arrow',14)} Voltar para a Moradia</a>
        <div class="auth-art-brand"><img src="./logo/moradia-invertida.svg" alt="Moradia"></div>
        <div class="auth-art-content"><span class="auth-art-kicker"><i></i> UM LUGAR PARA COMEÇAR</span><h2>Seu próximo capítulo merece um <em>bom endereço.</em></h2><p>Encontre espaços para viver novas histórias, anuncie seu imóvel e converse com pessoas de forma simples e segura.</p></div>
        <div class="auth-art-scene" aria-hidden="true"><div class="auth-scene-halo"></div><div class="auth-scene-ground"></div><div class="auth-scene-house"><div class="auth-house-roof"></div><div class="auth-house-front"><i></i><i></i><b></b></div><div class="auth-house-side"></div></div><div class="auth-scene-tree tree-a"></div><div class="auth-scene-tree tree-b"></div><div class="auth-scene-stone"></div></div>
        <div class="auth-art-footer"><span>DESCOBRIR <b>·</b> CONECTAR <b>·</b> PERTENCER</span><span>Uma jornada começa em casa.</span></div>
      </section>
      <section class="auth-form-side"><div class="auth-form-kicker">${isLogin?'BEM-VINDO DE VOLTA':'É BOM TER VOCÊ AQUI'}</div><h1>${isLogin?'Entre no seu espaço.':'Crie sua conta.'}</h1><p>${isLogin?'Acesse seus imóveis, conversas e favoritos.':'Comece a descobrir lugares e publicar seus imóveis.'}</p>
        <form data-form="auth" class="auth-form">
          <div class="field auth-name-field ${isLogin?'hidden':''}"><label for="auth-name">Nome completo</label><input id="auth-name" name="name" autocomplete="name" placeholder="Como podemos chamar você?" ${isLogin?'':'required'}></div>
          <div class="field"><label for="auth-email">E-mail</label><div class="auth-input-wrap"><span class="auth-input-icon">${icon('mail',17)}</span><input id="auth-email" name="email" type="email" required autocomplete="email" placeholder="voce@email.com"></div></div>
          <div class="field"><label for="auth-password">Senha</label><div class="auth-input-wrap auth-password-wrap"><span class="auth-input-icon">${icon('shield',17)}</span><input id="auth-password" name="password" type="password" minlength="6" required autocomplete="${isLogin?'current-password':'new-password'}" placeholder="${isLogin?'Digite sua senha':'Crie uma senha segura'}"><button type="button" class="auth-password-toggle" data-action="toggle-password" aria-label="Mostrar senha">Mostrar</button></div><small class="auth-field-hint">${isLogin?'Sua senha é protegida e nunca aparece no seu perfil.':'Use pelo menos 6 caracteres.'}</small></div>
          <button class="btn btn-primary btn-block auth-submit" type="submit">${isLogin?'Entrar na minha conta':'Criar minha conta'} ${icon('arrow',16)}</button>
        </form>
        <div class="auth-switch">${isLogin?'Ainda não tem uma conta?':'Já tem uma conta?'} <button data-action="switch-auth">${isLogin?'Criar conta grátis':'Fazer login'}</button></div>
        <div class="auth-secure-note">${icon('shield',14)} Seus dados e conversas ficam protegidos.</div>
        ${!client?`<div class="notice warning auth-connection-notice">${esc(connectionNotice())}</div>`:''}
      </section>
    </div><div class="auth-legal">Ao continuar, você concorda em usar a Moradia com respeito e responsabilidade.</div></div></main>`;
  }
  function publishPage(id) {
    if (!client) return `<main class="page"><div class="container">${emptyState('Publicação ainda não conectada',connectionNotice(),'Ir para login','auth')}</div></main>`;
    if (!isLoggedIn()) return authRequired('Crie sua conta ou entre para publicar e gerenciar seus imóveis.');
    const p = id ? state.properties.find(x => String(x.id)===String(id) && x.owner_id===state.user.id) : null;
    const existingPhotos = p?.images || [];
    return `<main class="page"><div class="container" style="max-width:970px"><div class="page-heading"><div><div class="eyebrow">${p?'Atualizar anúncio':'Dê visibilidade ao seu imóvel'}</div><h1>${p?'Editar imóvel':'Anuncie seu imóvel'}</h1><p>Conte os detalhes do espaço. Quanto mais informações, melhor.</p></div><a class="btn btn-outline" href="#dashboard">Voltar ao painel</a></div>
      <form data-form="property" data-id="${p?esc(p.id):''}">
        <section class="form-section"><h3>Informações principais</h3><p>Comece pelo essencial para apresentar o imóvel.</p><div class="form-grid"><div class="field span-2"><label>Título do anúncio *</label><input name="title" required maxlength="100" value="${esc(p?.title||'')}" placeholder="Ex.: Casa ampla com jardim e piscina"></div><div class="field"><label>O que deseja fazer? *</label><select name="transaction_type" id="property-transaction-select"><option value="sale" ${p?.transaction_type==='sale'?'selected':''}>Vender</option><option value="rent" ${p?.transaction_type==='rent'?'selected':''}>Alugar</option></select></div><div class="field"><label>Tipo de imóvel *</label><select name="property_type" id="property-type-select">${[['house','Casa'],['apartment','Apartamento'],['studio','Studio'],['land','Terreno'],['commercial','Sala / espaço comercial'],['farm','Sítio / fazenda'],['room','Quarto'],['penthouse','Cobertura'],['other','Outro tipo']].map(([v,l])=>`<option value="${v}" ${(p?.property_type===v || (p?.property_type && !['house','apartment','studio','land','commercial','farm','room','penthouse'].includes(p.property_type) && v==='other'))?'selected':''}>${l}</option>`).join('')}</select><input id="custom-property-type" name="custom_property_type" style="margin-top:8px;${p?.property_type && !['house','apartment','studio','land','commercial','farm','room','penthouse'].includes(p.property_type)?'':'display:none'}" value="${esc(p?.property_type && !['house','apartment','studio','land','commercial','farm','room','penthouse'].includes(p.property_type)?p.property_type:'')}" placeholder="Digite o tipo de imóvel"></div><div class="field"><label>Preço (R$) *</label><input name="price" type="number" min="0" step="0.01" required value="${esc(p?.price??'')}" placeholder="Ex.: 450000"></div><div class="field"><label>Condomínio mensal (R$)</label><input name="condo_fee" type="number" min="0" step="0.01" value="${esc(p?.condo_fee??'')}" placeholder="0"></div><div class="field"><label>IPTU (R$)</label><input name="iptu" type="number" min="0" step="0.01" value="${esc(p?.iptu??'')}" placeholder="0"></div><div class="field"><label>Status do anúncio</label><select name="status" id="property-status-select">${statusOptions(p || { transaction_type: 'sale' }).map(([v,l])=>`<option value="${v}" ${p?.status===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="field span-2"><label>Descrição completa *</label><textarea name="description" required maxlength="6000" placeholder="Descreva os ambientes, acabamentos, diferenciais e o que torna este imóvel especial...">${esc(p?.description||'')}</textarea></div></div></section>
        <section class="form-section"><h3>Localização</h3><p>Informe onde está o imóvel para ajudar as pessoas a encontrá-lo.</p><div class="form-grid"><div class="field span-2"><label>Endereço</label><input name="address" value="${esc(p?.address||'')}" placeholder="Rua, número e complemento"></div><div class="field"><label>Bairro</label><input name="neighborhood" value="${esc(p?.neighborhood||'')}" placeholder="Bairro"></div><div class="field"><label>CEP</label><input name="postal_code" value="${esc(p?.postal_code||'')}" placeholder="00000-000"></div><div class="field"><label>Cidade *</label><input name="city" required value="${esc(p?.city||state.profile?.city||'')}" placeholder="Cidade"></div><div class="field"><label>Estado (UF) *</label><input name="state" required maxlength="2" value="${esc(p?.state||state.profile?.state||'')}" placeholder="BA"></div><div class="field"><label>Latitude (opcional)</label><input name="latitude" type="number" step="any" value="${esc(p?.latitude??'')}" placeholder="-12.9714"></div><div class="field"><label>Longitude (opcional)</label><input name="longitude" type="number" step="any" value="${esc(p?.longitude??'')}" placeholder="-38.5014"></div><div class="field span-2"><small>As coordenadas podem ser copiadas do Google Maps. Elas permitem exibir o ponto exato no mapa.</small></div></div></section>
        <section class="form-section"><h3>Características do imóvel</h3><p>Preencha o que se aplica. Campos sem informação podem ficar em branco.</p><div class="form-grid"><div class="field"><label>Quartos</label><input name="bedrooms" type="number" min="0" value="${esc(p?.bedrooms??0)}"></div><div class="field"><label>Banheiros</label><input name="bathrooms" type="number" min="0" value="${esc(p?.bathrooms??0)}"></div><div class="field"><label>Vagas de garagem</label><input name="parking_spaces" type="number" min="0" value="${esc(p?.parking_spaces??0)}"></div><div class="field"><label>Área útil (m²)</label><input name="area_m2" type="number" min="0" step="0.01" value="${esc(p?.area_m2??'')}"></div><div class="field"><label>Área total (m²)</label><input name="total_area_m2" type="number" min="0" step="0.01" value="${esc(p?.total_area_m2??'')}"></div><div class="field span-2"><label>Diferenciais (separe por vírgula)</label><input name="features" value="${esc((p?.features||[]).join(', '))}" placeholder="Piscina, varanda gourmet, energia solar..."></div><div class="field span-2"><div class="check-row">${[['furnished','Mobiliado',p?.furnished],['pets_allowed','Aceita pets',p?.pets_allowed],['accepts_financing','Aceita financiamento',p?.accepts_financing],['accepts_trade','Aceita permuta',p?.accepts_trade]].map(([n,l,v])=>`<label class="check-option"><input type="checkbox" name="${n}" ${v?'checked':''}> ${l}</label>`).join('')}</div></div></div></section>
        <section class="form-section"><h3>Fotos do imóvel</h3><p>Adicione até 12 imagens. JPG, PNG ou WebP. A primeira foto será a capa.</p><label class="image-upload" for="property-images"><div class="upload-icon">${icon('camera',27)}</div><strong>Escolher fotos do imóvel</strong><span>Clique para selecionar uma ou mais imagens</span><input id="property-images" name="images" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden></label><div class="preview-list" id="photo-previews">${existingPhotos.map((src,i)=>`<div class="preview-thumb"><img src="${esc(src)}"><button type="button" data-action="remove-photo" data-url="${esc(src)}" aria-label="Remover foto">×</button></div>`).join('')}</div><div class="tiny muted" style="margin-top:10px">${existingPhotos.length} foto(s) cadastrada(s). Você pode adicionar novas fotos.</div></section>
        <div class="notice">Ao publicar, você confirma que tem autorização para anunciar este imóvel e que as informações fornecidas são verdadeiras.</div><div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px"><a href="#dashboard" class="btn btn-outline">Cancelar</a><button class="btn btn-primary" type="submit">${p?'Salvar alterações':'Publicar imóvel'} ${icon('arrow',15)}</button></div>
      </form></div></main>`;
  }
  function settingsPage() {
    const prefs = state.preferences;
    const permission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    const themeLabel = { light: 'Claro', dark: 'Noturno', system: 'Automático' }[prefs.theme];
    return `<main class="page settings-page"><div class="container"><div class="settings-hero"><div><div class="eyebrow">Sua experiência, do seu jeito</div><h1>Configurações</h1><p>Ajuste a aparência e os avisos da Moradia para deixar tudo confortável, organizado e no seu ritmo.</p></div><div class="settings-hero-mark">${icon('settings',34)}</div></div>
      <div class="settings-layout"><aside class="settings-side"><span class="settings-side-label">Preferências</span><a class="settings-side-link active" href="#settings">${icon('settings',16)} Aparência e experiência</a><a class="settings-side-link" href="#messages">${icon('bell',16)} Mensagens e notificações</a>${isLoggedIn()?`<a class="settings-side-link" href="#dashboard">${icon('user',16)} Minha conta</a>`:`<a class="settings-side-link" href="#auth">${icon('user',16)} Entrar ou criar conta</a>`}<div class="settings-side-note"><span class="settings-note-icon">✦</span><strong>Feita para você</strong><p>Suas preferências visuais ficam salvas neste dispositivo e não alteram seus anúncios.</p></div></aside>
      <section class="settings-content"><div class="settings-section-head"><div><span class="eyebrow">Interface</span><h2>Aparência</h2><p>Escolha como a Moradia aparece para você.</p></div><span class="settings-status">${icon('check',13)} Preferências locais</span></div>
        <div class="settings-card"><div class="settings-card-copy"><div class="settings-icon">◐</div><div><h3>Tema da interface</h3><p>Alterne entre a versão clara, noturna ou acompanhe seu dispositivo.</p></div></div><div class="theme-options"><button class="theme-choice ${prefs.theme==='light'?'selected':''}" data-action="set-theme" data-value="light" aria-pressed="${prefs.theme==='light'}"><span class="theme-preview theme-preview-light"><i></i><i></i><i></i></span><strong>Claro</strong><small>Areia e verde</small></button><button class="theme-choice ${prefs.theme==='dark'?'selected':''}" data-action="set-theme" data-value="dark" aria-pressed="${prefs.theme==='dark'}"><span class="theme-preview theme-preview-dark"><i></i><i></i><i></i></span><strong>Noturno</strong><small>Grafite e esmeralda</small></button><button class="theme-choice ${prefs.theme==='system'?'selected':''}" data-action="set-theme" data-value="system" aria-pressed="${prefs.theme==='system'}"><span class="theme-preview theme-preview-system"><i></i><i></i><i></i></span><strong>Automático</strong><small>Seguir dispositivo</small></button></div></div>
        <div class="settings-card"><div class="settings-card-copy"><div class="settings-icon">▤</div><div><h3>Densidade do conteúdo</h3><p>Defina o espaço entre cartões e informações.</p></div></div><div class="segmented-choice"><button class="${prefs.density==='comfortable'?'selected':''}" data-action="set-density" data-value="comfortable" aria-pressed="${prefs.density==='comfortable'}">Confortável</button><button class="${prefs.density==='compact'?'selected':''}" data-action="set-density" data-value="compact" aria-pressed="${prefs.density==='compact'}">Compacta</button></div></div>
        <div class="settings-card"><div class="settings-card-copy"><div class="settings-icon">✧</div><div><h3>Animações suaves</h3><p>Reduza movimentos e transições para uma navegação mais discreta.</p></div></div><button class="switch-control ${prefs.reducedMotion?'on':''}" data-action="toggle-motion" role="switch" aria-checked="${prefs.reducedMotion}" aria-label="Reduzir animações"><span></span><strong>${prefs.reducedMotion?'Reduzidas':'Ativadas'}</strong></button></div>
        <div class="settings-section-head settings-notification-head"><div><span class="eyebrow">Avisos</span><h2>Notificações</h2><p>Saiba quando alguém responder suas mensagens.</p></div></div>
        <div class="settings-card"><div class="settings-card-copy"><div class="settings-icon">${icon('bell',20)}</div><div><h3>Notificações no computador</h3><p>${permission==='unsupported'?'Este navegador não oferece notificações de sistema.':permission==='denied'?'A permissão foi bloqueada nas configurações do navegador.':'Receba um aviso do navegador quando uma nova mensagem chegar com a Moradia aberta.'}</p></div></div><button class="btn ${prefs.desktopNotifications && permission==='granted'?'btn-outline':'btn-primary'} btn-sm" data-action="enable-browser-notifications" ${permission==='unsupported'?'disabled':''}>${prefs.desktopNotifications && permission==='granted'?'Ativadas':'Ativar avisos'}</button></div>
        <div class="settings-footer"><div><strong>Personalização salva automaticamente</strong><p>As escolhas desta página ficam somente neste navegador.</p></div><button class="btn btn-ghost btn-sm" data-action="reset-preferences">Restaurar padrão</button></div>
      </section></div></div></main>`;
  }

  function favoritesPage() {
    if (!client) return `<main class="page"><div class="container">${emptyState('Favoritos disponíveis após a conexão',connectionNotice())}</div></main>`;
    if (!isLoggedIn()) return authRequired('Entre para guardar seus imóveis preferidos.');
    const list = state.properties.filter(p => state.favorites.has(p.id));
    return `<main class="page"><div class="container"><div class="page-heading"><div><div class="eyebrow">Sua lista pessoal</div><h1>Imóveis favoritos</h1><p>Os lugares que você quer manter por perto.</p></div><a class="btn btn-outline" href="#explore">Explorar mais ${icon('arrow',14)}</a></div>${list.length?`<div class="property-grid">${list.map(propertyCard).join('')}</div>`:emptyState('Sua lista ainda está vazia','Toque no coração de um imóvel para guardar aqui.','Explorar imóveis','explore')}</div></main>`;
  }
  async function loadConversations() {
    if (!isLoggedIn()) return;
    if (!client) { state.conversations = []; return; }
    const id = state.user.id;
    const { data, error } = await client.from('conversations').select('*').or(`buyer_id.eq.${id},owner_id.eq.${id}`).order('last_message_at', { ascending: false });
    if (error) { console.error(error); toast('Não foi possível carregar suas conversas.', 'error'); return; }
    state.conversations = data || [];
    const propertyIds = [...new Set(state.conversations.map(c => c.property_id))];
    const userIds = [...new Set(state.conversations.flatMap(c => [c.buyer_id,c.owner_id]))];
    if (propertyIds.length) {
      const { data: props } = await client.from('properties').select('*').in('id', propertyIds);
      (props||[]).forEach(p => { if (!state.properties.some(x=>x.id===p.id)) state.properties.push(p); });
    }
    if (userIds.length) {
      const { data: people } = await client.from('profiles').select('id,full_name,avatar_url,phone,whatsapp,bio,city,state').in('id', userIds);
      (people||[]).forEach(p => state.profiles[p.id] = p);
    }
  }
  async function loadMessages(conversationId) {
    state.currentConversation = conversationId;
    if (!client) { state.messages = []; return; }
    const { data, error } = await client.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true });
    if (error) { console.error(error); toast('Não foi possível abrir as mensagens.', 'error'); return; }
    state.messages = data || [];
    await markConversationNotificationsRead(conversationId);
    if (state.currentChannel) { client.removeChannel(state.currentChannel); state.currentChannel = null; }
    state.currentChannel = client.channel(`moradia-chat-${conversationId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, payload => {
      if (!state.messages.some(m=>m.id===payload.new.id)) { state.messages.push(payload.new); render(); scrollChatToBottom(); }
    }).subscribe();
  }
  function messagesPage(conversationId) {
    if (!client) return `<main class="page"><div class="container">${emptyState('Chat disponível após a conexão',connectionNotice())}</div></main>`;
    if (!isLoggedIn()) return authRequired('Entre para conversar com proprietários e interessados.');
    const current = state.conversations.find(c => c.id === conversationId);
    const property = current ? state.properties.find(p => p.id === current.property_id) : null;
    const otherId = current ? (current.buyer_id === state.user.id ? current.owner_id : current.buyer_id) : null;
    const other = otherId ? (state.profiles[otherId] || { full_name: 'Anunciante', avatar_url: avatarFallback }) : null;
    const list = state.conversations.map(c => {
      const prop = state.properties.find(p => p.id === c.property_id); const personId = c.buyer_id === state.user.id ? c.owner_id : c.buyer_id; const person = state.profiles[personId] || {};
      const unread = state.notifications.filter(n => n.conversation_id === c.id && !n.read_at).length;
      return `<a class="conversation-item ${c.id===conversationId?'active':''}" href="#messages/${encodeURIComponent(c.id)}"><img src="${esc(person.avatar_url||avatarFallback)}"><div style="min-width:0;flex:1"><strong>${esc(person.full_name||'Contato')}</strong><small>${esc(prop?.title||'Imóvel')} · ${dateTime.format(new Date(c.last_message_at||c.created_at))}</small></div>${unread?`<span class="conversation-unread">${unread>99?'99+':unread}</span>`:''}</a>`;
    }).join('');
    return `<main class="page"><div class="container"><div class="page-heading"><div><div class="eyebrow">Conexões e negociações</div><h1>Mensagens</h1><p>Converse diretamente sobre cada imóvel.</p></div>${typeof Notification === 'undefined' ? `<span class="badge">Avisos dentro do site</span>` : Notification.permission !== 'granted' ? `<button class="btn btn-outline" data-action="enable-browser-notifications">${icon('bell',15)} Ativar notificações</button>` : `<span class="badge badge-lime">Notificações ativadas</span>`}</div><div class="messages-layout"><aside class="conversation-list"><div class="conversation-list-head"><h3>Conversas</h3><span class="tiny muted">${state.conversations.length} conversa(s)</span></div>${list || '<div class="empty-state" style="border:0;padding:35px 15px"><div class="empty-icon">✉</div><h3>Nenhuma conversa</h3><p>Quando chamar um anunciante, sua conversa aparecerá aqui.</p></div>'}</aside>
      <section class="chat-panel">${current?`<div class="chat-head"><img src="${esc(other?.avatar_url||avatarFallback)}"><div><strong>${esc(other?.full_name||'Contato')}</strong><span>Conversa sobre um imóvel</span></div><a class="chat-property" href="#property/${encodeURIComponent(property?.id||'')}">${esc(property?.title||'Ver imóvel')} ↗</a><button class="btn btn-ghost btn-sm report-link" data-action="report-user" data-user-id="${esc(otherId)}" data-property-id="${esc(property?.id||'')}" title="Denunciar usuário">${icon('shield',14)} Denunciar</button></div><div class="chat-messages" id="chat-messages">${state.messages.map(m=>`<div class="message-bubble ${m.sender_id===state.user.id?'mine':''}">${esc(m.body)}<span class="message-time">${dateTime.format(new Date(m.created_at))}</span></div>`).join('') || '<div class="tiny muted" style="text-align:center;margin:auto">Esta conversa começou agora. Envie uma mensagem para iniciar.</div>'}</div>${canInteractWithProperty(property) ? `<form class="chat-compose" data-form="message" data-conversation="${esc(conversationId)}"><input name="body" maxlength="5000" required placeholder="Escreva com respeito. Palavrões e xingamentos são bloqueados." autocomplete="off"><button class="btn btn-primary btn-sm" type="submit">Enviar ${icon('arrow',14)}</button></form><div class="chat-safety-note">${icon('shield',13)} Mensagens ofensivas são bloqueadas automaticamente.</div>` : `<div class="unavailable-notice chat-unavailable"><strong>${esc(fmtStatus(property?.status || 'inactive'))}</strong><span>O imóvel não está mais disponível. O envio de novas mensagens está desativado.</span></div>`}`:`<div class="empty-state" style="border:0;height:100%;display:flex;flex-direction:column;justify-content:center"><div class="empty-icon">${icon('chat',32)}</div><h3>Escolha uma conversa</h3><p>Selecione uma conversa para visualizar as mensagens.</p><a href="#explore" class="text-link">Encontrar imóveis ${icon('arrow',13)}</a></div>`}</section>
      </div></div></main>`;
  }
  function profileEditModal() {
    const p = state.profile || {};
    return `<div class="modal-backdrop"><div class="modal"><div class="modal-head"><h3>Editar meu perfil</h3><button class="modal-close" data-action="close-modal">×</button></div><form data-form="profile"><div class="field" style="margin-bottom:12px"><label>Nome completo</label><input name="full_name" required value="${esc(p.full_name||'')}"></div><div class="field" style="margin-bottom:12px"><label>URL da foto de perfil (opcional)</label><input name="avatar_url" type="url" value="${esc(p.avatar_url||'')}" placeholder="https://..."></div><div class="field" style="margin-bottom:12px"><label>Ou enviar uma foto</label><input name="avatar_file" type="file" accept="image/jpeg,image/png,image/webp"></div><div class="field" style="margin-bottom:12px"><label>Telefone</label><input name="phone" value="${esc(p.phone||'')}" placeholder="(00) 00000-0000"></div><div class="field" style="margin-bottom:12px"><label>WhatsApp com DDI e DDD</label><input name="whatsapp" value="${esc(p.whatsapp||'')}" placeholder="5571999999999"></div><div class="field" style="margin-bottom:12px"><label>Cidade</label><input name="city" value="${esc(p.city||'')}"></div><div class="field" style="margin-bottom:12px"><label>Estado</label><input name="state" maxlength="2" value="${esc(p.state||'')}"></div><div class="field" style="margin-bottom:18px"><label>Sobre você</label><textarea name="bio" maxlength="1000" placeholder="Conte um pouco sobre você...">${esc(p.bio||'')}</textarea></div><button class="btn btn-primary btn-block" type="submit">Salvar perfil</button></form></div></div>`;
  }

  function reportModal() {
    const target = state.reportTarget;
    if (!target) return '';
    return `<div class="modal-backdrop"><div class="modal report-modal"><div class="modal-head"><h3>Denunciar usuário</h3><button class="modal-close" data-action="close-report" aria-label="Fechar">×</button></div><p class="tiny muted" style="margin:-6px 0 17px">A denúncia será enviada diretamente ao suporte da Moradia. Use este canal para relatar comportamentos reais.</p><form data-form="report" data-reported-user="${esc(target.userId)}" data-property-id="${esc(target.propertyId||'')}"><div class="field" style="margin-bottom:13px"><label>Motivo da denúncia *</label><select name="reason" required><option value="">Selecione um motivo</option><option>Suspeita de golpe ou fraude</option><option>Anúncio falso ou informações enganosas</option><option>Ofensas, assédio ou ameaças</option><option>Spam ou comportamento abusivo</option><option>Outro motivo</option></select></div><div class="field" style="margin-bottom:17px"><label>Conte o que aconteceu *</label><textarea name="details" required minlength="10" maxlength="2000" rows="5" placeholder="Descreva a situação com detalhes (10 a 2000 caracteres)."></textarea></div><div class="notice warning" style="margin-bottom:15px">Denúncias falsas ou abusivas podem prejudicar outras pessoas. Envie apenas informações verdadeiras.</div><button class="btn btn-primary btn-block" type="submit">${icon('shield',15)} Enviar denúncia ao suporte</button></form></div></div>`;
  }

  function render() {
    const { path, parts, params } = routeInfo();
    let content = '';
    if (path === 'home') content = homePage();
    else if (path === 'explore') content = explorePage(params);
    else if (parts[0] === 'property') content = detailPage(parts[1]);
    else if (parts[0] === 'profile') content = profilePage(parts[1]);
    else if (path === 'dashboard') content = dashboardPage();
    else if (path === 'publish') content = publishPage(params.get('id'));
    else if (path === 'favorites') content = favoritesPage();
    else if (path === 'settings') content = settingsPage();
    else if (parts[0] === 'messages') content = messagesPage(parts[1]);
    else if (path === 'auth') content = authPage();
    else content = homePage();
    app.innerHTML = `${header()}${content}${path === 'auth' ? '' : footer()}${bottomNavigation()}${state.showProfileModal?profileEditModal():''}${state.reportTarget?reportModal():''}<div class="toast-stack"></div>`;
    if (path === 'messages' && parts[1]) scrollChatToBottom();
    if (path === 'home') bindHeroParallax();
  }
  function scrollChatToBottom() { requestAnimationFrame(()=>{ const el=document.getElementById('chat-messages'); if(el) el.scrollTop=el.scrollHeight; }); }
  function bindHeroParallax() {
    const hero = document.getElementById('hero-visual'); if (!hero || window.matchMedia('(max-width:760px)').matches) return;
    const section = hero.closest('.hero-art'); if (!section) return;
    section.onmousemove = event => { const r=section.getBoundingClientRect(); const x=(event.clientX-r.left)/r.width-.5; const y=(event.clientY-r.top)/r.height-.5; hero.style.transform=`rotateY(${-12+x*8}deg) rotateX(${4-y*7}deg) translateY(${-y*3}px)`; };
    section.onmouseleave = () => hero.style.transform='rotateY(-12deg) rotateX(4deg)';
  }

  async function toggleFavorite(id) {
    if (!isLoggedIn()) { toast('Entre na sua conta para salvar favoritos.', 'error'); go('auth'); return; }
    const property = state.properties.find(p => String(p.id) === String(id));
    const exists = state.favorites.has(id);
    if (!canInteractWithProperty(property) && !exists) { toast('Este imóvel não está disponível para novos favoritos ou outras interações.', 'error'); return; }
    if (client) {
      const result = exists ? await client.from('favorites').delete().eq('user_id',state.user.id).eq('property_id',id) : await client.from('favorites').insert({user_id:state.user.id,property_id:id});
      if (result.error) { toast(`Não foi possível atualizar favoritos: ${result.error.message}`, 'error'); return; }
    } else {
      toast(connectionNotice(), 'error');
      return;
    }
    exists ? state.favorites.delete(id) : state.favorites.add(id);
    render();
    toast(exists?'Imóvel removido dos favoritos.':'Imóvel salvo nos favoritos.','success');
  }
  async function startChat(propertyId) {
    if (!isLoggedIn()) { toast('Entre na sua conta para chamar o anunciante.'); go('auth'); return; }
    const p = state.properties.find(x=>String(x.id)===String(propertyId));
    if (!p) return;
    if (!canInteractWithProperty(p)) { toast('Este imóvel não está disponível para novas conversas.', 'error'); return; }
    if (p.owner_id === state.user.id) { toast('Este anúncio é seu.'); return; }
    if (!client) { toast(connectionNotice(), 'error'); return; }
    let { data: c, error } = await client.from('conversations').select('*').eq('property_id',p.id).eq('buyer_id',state.user.id).eq('owner_id',p.owner_id).maybeSingle();
    if (error) { toast(error.message,'error'); return; }
    if (!c) {
      const created = await client.from('conversations').insert({property_id:p.id,buyer_id:state.user.id,owner_id:p.owner_id}).select('*').single();
      if (created.error) { toast(`Não foi possível abrir conversa: ${created.error.message}`,'error'); return; }
      c=created.data;
    }
    await loadConversations(); await loadMessages(c.id); go(`messages/${encodeURIComponent(c.id)}`); render();
  }
  async function saveMessage(form) {
    const conversationId=form.dataset.conversation; const body=String(new FormData(form).get('body')||'').trim(); if(!body) return;
    if (containsProfanity(body)) { toast('Sua mensagem contém palavrões ou xingamentos. Reescreva com respeito.', 'error'); return; }
    const conversation = state.conversations.find(c => c.id === conversationId);
    const property = conversation ? state.properties.find(p => p.id === conversation.property_id) : null;
    if (!canInteractWithProperty(property)) { toast('Este imóvel não está disponível para novas mensagens.', 'error'); return; }
    if (!client) { toast(connectionNotice(), 'error'); return; }
    const { error } = await client.from('messages').insert({conversation_id:conversationId,sender_id:state.user.id,body});
    if (error) { const message = error.message || ''; toast(message.includes('palavrões') ? 'Sua mensagem contém palavrões ou xingamentos. Reescreva com respeito.' : message.includes('não está disponível') ? 'Este imóvel não está disponível para novas mensagens.' : `Mensagem não enviada: ${message}`, 'error'); return; }
    form.reset();
    const { data } = await client.from('messages').select('*').eq('conversation_id',conversationId).order('created_at',{ascending:true}); state.messages=data||[]; await loadConversations(); render();
  }
  async function changePropertyStatus(id, choice, selectElement) {
    const property=state.properties.find(x=>String(x.id)===String(id)); if(!property)return;
    const allowed=statusOptions(property).map(([value])=>value);
    if(!allowed.includes(choice)){toast('Selecione um status válido para este tipo de anúncio.','error');if(selectElement)selectElement.value=property.status;return;}
    if(!client){toast(connectionNotice(),'error');if(selectElement)selectElement.value=property.status;return;}
    if(selectElement)selectElement.disabled=true;
    const {error}=await client.from('properties').update({status:choice}).eq('id',id);
    if(error){toast(`Não foi possível alterar o status: ${error.message}`,'error');if(selectElement){selectElement.value=property.status;selectElement.disabled=false;}return;}
    await refresh();toast(`Status atualizado: ${fmtStatus(choice)}. ${choice==='active'?'As interações foram liberadas.':'Novas interações foram desativadas.'}`,'success');
  }

  async function submitReport(form) {
    if(!client || !state.user){toast('Entre na sua conta para denunciar um usuário.','error');return;}
    const fd=new FormData(form);
    const payload={reportedUserId:form.dataset.reportedUser,propertyId:form.dataset.propertyId||null,reason:String(fd.get('reason')||''),details:String(fd.get('details')||'').trim()};
    if(payload.details.length<10){toast('Descreva o ocorrido com pelo menos 10 caracteres.','error');return;}
    const button=form.querySelector('button[type="submit"]');
    if(button){button.disabled=true;button.textContent='Enviando denúncia...';}
    const {data,error}=await client.functions.invoke('report-user',{body:payload});
    if(error || !data?.ok){let detail=data?.error || error?.message || 'Falha inesperada';try{if(error?.context?.json){const responseBody=await error.context.json();detail=responseBody?.error||detail;}}catch{/* mantém a mensagem original */}toast(`Não foi possível enviar a denúncia: ${detail}`,'error');if(button){button.disabled=false;button.textContent='Enviar denúncia ao suporte';}return;}
    state.reportTarget=null;render();toast('Denúncia enviada diretamente ao suporte. Obrigado por ajudar a manter a Moradia segura.','success');
  }
  async function deleteProperty(id) {
    if(!confirm('Tem certeza de que deseja excluir este anúncio? Esta ação não poderá ser desfeita.')) return;
    if(!client){toast(connectionNotice(),'error');return;}
    const {error}=await client.from('properties').delete().eq('id',id);if(error){toast(error.message,'error');return;}
    await refresh();toast('Anúncio excluído.','success');
  }
  async function saveProfile(form) {
    if(!client || !state.user){toast(connectionNotice(),'error');return;}
    const fd=new FormData(form);const avatarFile=fd.get('avatar_file');
    const data={full_name:String(fd.get('full_name')||'').trim(),avatar_url:String(fd.get('avatar_url')||'').trim()||state.profile?.avatar_url||null,phone:String(fd.get('phone')||'').trim()||null,whatsapp:String(fd.get('whatsapp')||'').trim()||null,city:String(fd.get('city')||'').trim()||null,state:String(fd.get('state')||'').trim().toUpperCase()||null,bio:String(fd.get('bio')||'').trim()||null};
    if(avatarFile instanceof File&&avatarFile.size>0){
      if(avatarFile.size>5*1024*1024){toast('A foto de perfil deve ter no máximo 5 MB.','error');return;}
      const ext=(avatarFile.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${state.user.id}/avatar-${Date.now()}.${ext}`;const {error}=await client.storage.from('avatars').upload(path,avatarFile,{cacheControl:'3600',upsert:false,contentType:avatarFile.type});if(error){toast(`Não foi possível enviar a foto: ${error.message}`,'error');return;}data.avatar_url=client.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    }
    const {error}=await client.from('profiles').update(data).eq('id',state.user.id);if(error){toast(error.message,'error');return;}
    state.profile={...(state.profile||{}),...data,id:state.user.id};state.profiles[state.user.id]=state.profile;
    state.showProfileModal=false;render();toast('Perfil atualizado.','success');
  }
  async function saveProperty(form) {
    if(!client || !state.user){toast(connectionNotice(),'error');return;}
    const fd=new FormData(form); const editId=form.dataset.id || null; const old=editId?state.properties.find(p=>String(p.id)===String(editId)):null;
    const selectedType=String(fd.get('property_type')||'other'); const customType=String(fd.get('custom_property_type')||'').trim(); const payload={owner_id:state.user.id,title:String(fd.get('title')||'').trim(),description:String(fd.get('description')||'').trim(),transaction_type:fd.get('transaction_type'),property_type:selectedType==='other'?(customType||'other'):selectedType,price:Number(fd.get('price')),condo_fee:toNullableNumber(fd.get('condo_fee')),iptu:toNullableNumber(fd.get('iptu')),currency:'BRL',status:fd.get('status')||'active',address:String(fd.get('address')||'').trim()||null,neighborhood:String(fd.get('neighborhood')||'').trim()||null,city:String(fd.get('city')||'').trim(),state:String(fd.get('state')||'').trim().toUpperCase(),postal_code:String(fd.get('postal_code')||'').trim()||null,latitude:toNullableNumber(fd.get('latitude')),longitude:toNullableNumber(fd.get('longitude')),bedrooms:Number(fd.get('bedrooms')||0),bathrooms:Number(fd.get('bathrooms')||0),parking_spaces:Number(fd.get('parking_spaces')||0),area_m2:toNullableNumber(fd.get('area_m2')),total_area_m2:toNullableNumber(fd.get('total_area_m2')),furnished:fd.has('furnished'),pets_allowed:fd.has('pets_allowed'),accepts_financing:fd.has('accepts_financing'),accepts_trade:fd.has('accepts_trade'),features:String(fd.get('features')||'').split(',').map(s=>s.trim()).filter(Boolean).slice(0,40),images:(old?.images||[]).filter(url=>!state.removedExistingPhotos.has(url))};
    if(!payload.title||!payload.description||!payload.city||!payload.state||!Number.isFinite(payload.price)||payload.price<0){toast('Revise os campos obrigatórios.','error');return;}
    const files=[...(fd.getAll('images')||[])].filter(f=>f instanceof File&&f.size>0&&!state.removedNewFiles.has(`${f.name}|${f.size}|${f.lastModified}`));
    if(files.some(f=>f.size>10*1024*1024)){toast('Cada foto deve ter no máximo 10 MB.','error');return;}
    if(payload.images.length+files.length>12){toast('O limite é de 12 fotos por imóvel.','error');return;}
    const submit=form.querySelector('button[type="submit"]');if(submit){submit.disabled=true;submit.textContent='Salvando...';}
    try {
      if(client){
        let propertyId=editId;
        if(editId){const {error}=await client.from('properties').update(payload).eq('id',editId);if(error)throw error;}
        else {const {data,error}=await client.from('properties').insert(payload).select('id').single();if(error)throw error;propertyId=data.id;}
        if(files.length){for(const file of files){const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${state.user.id}/${propertyId}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`;const {error}=await client.storage.from('property-images').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(error)throw error;const {data}=client.storage.from('property-images').getPublicUrl(path);payload.images.push(data.publicUrl);}}
        if(files.length){const {error}=await client.from('properties').update({images:payload.images}).eq('id',propertyId);if(error)throw error;}
      }
      toast(editId?'Anúncio atualizado com sucesso.':'Imóvel publicado com sucesso!','success');state.pendingImages=[];state.removedExistingPhotos.clear();state.removedNewFiles.clear();await refresh();go('dashboard');
    }catch(error){console.error(error);toast(`Não foi possível salvar: ${error.message||'erro inesperado'}`,'error');if(submit){submit.disabled=false;submit.textContent=editId?'Salvar alterações':'Publicar imóvel';}}
  }
  function toNullableNumber(v){return v===null||v===undefined||String(v).trim()===''?null:Number(v);}
  function authErrorMessage(error){const msg=error?.message||'Não foi possível autenticar.';return msg.includes('Invalid login credentials')?'E-mail ou senha incorretos.':msg.includes('User already registered')?'Este e-mail já está cadastrado.':msg;}
  async function submitAuth(form){const fd=new FormData(form);const email=String(fd.get('email')||'').trim();const password=String(fd.get('password')||'');if(!client){toast(connectionNotice(),'error');return;}
    const button=form.querySelector('button[type="submit"]');if(button){button.disabled=true;button.textContent='Aguarde...';}
    try{
      if(state.authMode==='login'){
        const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw error;state.user=data.user;await loadOwnProfile();await loadProperties();await loadFavorites();await loadConversations();await loadNotifications();subscribeNotifications();toast('Login realizado. Bem-vindo à Moradia!','success');go('dashboard');
      }else{
        const name=String(fd.get('name')||'').trim();if(!name)throw new Error('Informe seu nome.');const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name:name}}});if(error)throw error;
        if(data.session){state.user=data.user;await loadOwnProfile();await loadProperties();await loadConversations();await loadNotifications();subscribeNotifications();toast('Conta criada com sucesso!','success');go('dashboard');}
        else{toast('Conta criada! Verifique seu e-mail para confirmar o cadastro.','success');state.authMode='login';render();}
      }
    }catch(error){toast(authErrorMessage(error),'error');if(button){button.disabled=false;button.textContent=state.authMode==='login'?'Entrar na minha conta':'Criar minha conta';}}
  }
  async function logout(){if(client){if(state.notificationChannel)client.removeChannel(state.notificationChannel);if(state.currentChannel)client.removeChannel(state.currentChannel);await client.auth.signOut();}state.user=null;state.profile=null;state.favorites=new Set();state.conversations=[];state.notifications=[];state.unreadCount=0;state.notificationChannel=null;state.currentChannel=null;state.currentConversation=null;state.showProfileModal=false;state.reportTarget=null;toast('Você saiu da sua conta.');go('home');render();}

  app.addEventListener('click', async event => {
    if(event.target.classList?.contains('modal-backdrop')&&state.showProfileModal){state.showProfileModal=false;render();return;}
    if(event.target.classList?.contains('modal-backdrop')&&state.reportTarget){state.reportTarget=null;render();return;}
    const target=event.target.closest('[data-action]');if(!target)return;
    const action=target.dataset.action;const id=target.dataset.id;
    if(action==='favorite'){event.preventDefault();await toggleFavorite(id);}
    else if(action==='start-chat'){event.preventDefault();await startChat(id);}
    else if(action==='toggle-password'){const input=document.getElementById('auth-password');if(input){const reveal=input.type==='password';input.type=reveal?'text':'password';target.textContent=reveal?'Ocultar':'Mostrar';target.setAttribute('aria-label',reveal?'Ocultar senha':'Mostrar senha');}}
    else if(action==='switch-auth'){state.authMode=state.authMode==='login'?'signup':'login';render();}
    else if(action==='logout'){await logout();}
    else if(action==='report-user'){event.preventDefault();const userId=target.dataset.userId;if(!isLoggedIn()){toast('Entre na sua conta para denunciar um usuário.','error');go('auth');return;}if(userId===state.user.id){toast('Você não pode denunciar sua própria conta.','error');return;}state.reportTarget={userId,propertyId:target.dataset.propertyId||null};render();}
    else if(action==='close-report'){state.reportTarget=null;render();}
    else if(action==='set-theme'){state.preferences.theme=target.dataset.value;persistPreferences();render();toast(`Tema ${({light:'claro',dark:'noturno',system:'automático'})[state.preferences.theme]} aplicado.`,'success');}
    else if(action==='set-density'){state.preferences.density=target.dataset.value;persistPreferences();render();toast('Espaçamento atualizado.','success');}
    else if(action==='toggle-motion'){state.preferences.reducedMotion=!state.preferences.reducedMotion;persistPreferences();render();toast(state.preferences.reducedMotion?'Animações reduzidas.':'Animações ativadas.','success');}
    else if(action==='reset-preferences'){state.preferences={...DEFAULT_PREFERENCES};persistPreferences();render();toast('Preferências restauradas.','success');}
    else if(action==='enable-browser-notifications'){if(typeof Notification==='undefined'){toast('Este navegador não oferece notificações de sistema.','error');return;}const permission=await Notification.requestPermission();state.preferences.desktopNotifications=permission==='granted';persistPreferences();toast(permission==='granted'?'Notificações ativadas neste navegador.':permission==='denied'?'Permissão negada pelo navegador.':'Permissão não concedida.',permission==='granted'?'success':'error');render();}
    else if(action==='delete-property'){await deleteProperty(id);}
    else if(action==='edit-profile'){state.showProfileModal=true;render();}
    else if(action==='close-modal'){state.showProfileModal=false;render();}
    else if(action==='clear-filters'){state.filters={};go('explore');render();}
    else if(action==='remove-photo'){if(target.dataset.url)state.removedExistingPhotos.add(target.dataset.url);target.closest('.preview-thumb')?.remove();toast('Foto removida da seleção.');}
    else if(action==='remove-new-photo'){if(target.dataset.key)state.removedNewFiles.add(target.dataset.key);target.closest('.preview-thumb')?.remove();toast('Foto removida da seleção.');}
    else if(action==='view-image'){const src=target.dataset.src;if(src){const overlay=document.createElement('div');overlay.className='modal-backdrop';overlay.innerHTML=`<div class="modal" style="width:min(100%,1000px);padding:8px;background:#101a15"><button class="modal-close" style="position:absolute;right:24px;top:24px;z-index:2" data-action="close-image">×</button><img src="${esc(src)}" style="width:100%;max-height:80vh;object-fit:contain;border-radius:13px"></div>`;document.body.appendChild(overlay);overlay.addEventListener('click',()=>overlay.remove());}}
    else if(action==='close-image'){target.closest('.modal-backdrop')?.remove();}
  });
  app.addEventListener('submit', async event => {
    const form=event.target.closest('form[data-form]');if(!form)return;event.preventDefault();const type=form.dataset.form;
    if(type==='quick-search'){const fd=new FormData(form);const q=new URLSearchParams();for(const key of ['location','transaction','type'])if(fd.get(key))q.set(key,fd.get(key));go(`explore?${q.toString()}`);}
    else if(type==='filters'){const fd=new FormData(form);state.filters={min:fd.get('min'),max:fd.get('max'),bedrooms:fd.get('bedrooms')};const q=new URLSearchParams();if(fd.get('location'))q.set('location',fd.get('location'));if(fd.get('transaction'))q.set('transaction',fd.get('transaction'));if(fd.get('type'))q.set('type',fd.get('type'));go(`explore?${q.toString()}`);render();}
    else if(type==='auth')await submitAuth(form);
    else if(type==='property')await saveProperty(form);
    else if(type==='profile')await saveProfile(form);
    else if(type==='message')await saveMessage(form);
    else if(type==='report')await submitReport(form);
  });
  app.addEventListener('change', event => {
    if(event.target.matches('[data-status-select]')) { changePropertyStatus(event.target.dataset.id,event.target.value,event.target); return; }
    if(event.target.id==='property-transaction-select'){
      const statusSelect=document.getElementById('property-status-select');
      if(statusSelect){const current=statusSelect.value;const options=statusOptions({transaction_type:event.target.value});statusSelect.innerHTML=options.map(([v,l])=>`<option value="${v}">${l}</option>`).join('');statusSelect.value=options.some(([v])=>v===current)?current:'active';}
    }
    if(event.target.id==='property-images'){
      const files=[...event.target.files||[]];const preview=document.getElementById('photo-previews');if(!preview)return;
      files.forEach(file=>{if(!file.type.startsWith('image/'))return;const key=`${file.name}|${file.size}|${file.lastModified}`;if(state.removedNewFiles.has(key))state.removedNewFiles.delete(key);const reader=new FileReader();reader.onload=()=>{const item=document.createElement('div');item.className='preview-thumb';item.innerHTML=`<img src="${reader.result}"><span style="position:absolute;bottom:0;left:0;right:0;background:#142d25bb;color:white;font-size:8px;padding:3px;text-align:center">Nova foto</span><button type="button" data-action="remove-new-photo" data-key="${esc(key)}" aria-label="Remover nova foto">×</button>`;preview.appendChild(item);};reader.readAsDataURL(file);});
    }
    if(event.target.id==='property-type-select'){const custom=document.getElementById('custom-property-type');if(custom){custom.style.display=event.target.value==='other'?'block':'none';if(event.target.value!=='other')custom.value='';}}
  });

  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (state.preferences.theme === 'system') applyPreferences();
  });

  window.addEventListener('hashchange', async () => {
    const {parts}=routeInfo();
    if(parts[0]==='messages'){
      if(parts[1])await loadMessages(decodeURIComponent(parts[1]));else {await loadConversations();state.currentConversation=null;state.messages=[];}
    }
    render();
  });
  if(client){
    client.auth.onAuthStateChange(async (_event,session)=>{
      const next=session?.user||null;
      if((next?.id||null)!==(state.user?.id||null)){
        setTimeout(async()=>{
          state.user=next;
          if(next){await loadOwnProfile();await loadFavorites();await loadProperties();await loadConversations();await loadNotifications();subscribeNotifications();}
          else{state.profile=null;state.favorites=new Set();state.notifications=[];state.unreadCount=0;if(state.notificationChannel){client.removeChannel(state.notificationChannel);state.notificationChannel=null;}}
          render();
        },0);
      }
    });
  }

  (async function boot(){
    await loadInitialData();
    const {parts}=routeInfo();if(parts[0]==='messages'){await loadConversations();if(parts[1])await loadMessages(decodeURIComponent(parts[1]));}
    render();
    if(!client)console.info('[Moradia] Sem conexão: exibindo somente a interface, sem anúncios fictícios. Configure config.js para carregar dados do Supabase.');
    else console.info('[Moradia] Conexão Supabase configurada.');
  })();
})();
