/**
 * app.js - Core state, REST API wrapper with CSRF, image compression, navigation, and Public Website views.
 */
window.App = (function () {
  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6.5 5.5 5.5 0 0 1 21.5 12C19 16.5 12 21 12 21z"/></svg>',
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    rupee: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12"/><path d="M6 9h12"/><path d="M6 14l8.5 7"/><path d="M6 14h4a5 5 0 0 0 0-10"/></svg>',
    ledger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
  };

  const state = {
    lang: localStorage.getItem('amgbk_lang') || 'en',
    mode: 'public',
    publicTab: 'home',
    adminTab: 'dashboard',
    publicData: null,
    csrfToken: '',
    adminUser: null,
    publicUploadedFile: null,
    lastPublicRef: null
  };

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtInr(amount) {
    const num = Number(amount) || 0;
    const neg = num < 0;
    const abs = Math.abs(num);
    const parts = abs.toFixed(2).split('.');
    let intPart = parts[0];
    const decPart = parts[1];
    if (intPart.length > 3) {
      const last3 = intPart.slice(-3);
      const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
      intPart = rest + ',' + last3;
    }
    const str = decPart === '00' ? intPart : intPart + '.' + decPart;
    return (neg ? '-₹' : '₹') + str;
  }

  function bi(obj, enKey, guKey) {
    if (!obj) return '';
    if (enKey && guKey) {
      return state.lang === 'gu' ? (obj[guKey] || obj[enKey] || '') : (obj[enKey] || obj[guKey] || '');
    }
    return state.lang === 'gu' ? (obj.gu || obj.en || '') : (obj.en || obj.gu || '');
  }

  function showLoading(show, text) {
    const el = document.getElementById('loading-overlay');
    const txt = document.getElementById('loading-text');
    if (txt && text) txt.textContent = text;
    el.classList.toggle('hidden', !show);
  }

  function toast(message, isError) {
    const box = document.getElementById('toast-container');
    const div = document.createElement('div');
    div.className = 'toast' + (isError ? ' error' : '');
    div.textContent = message;
    box.appendChild(div);
    setTimeout(function () { div.remove(); }, 3800);
  }

  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  async function api(url, options) {
    const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    if (opts.method && opts.method !== 'GET' && state.csrfToken) {
      opts.headers['X-CSRF-Token'] = state.csrfToken;
    }
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(function () { return {}; });
    if (resp.status === 401 && url.indexOf('/api/auth/login') === -1) {
      state.adminUser = null;
      if (state.mode === 'admin') render();
    }
    if (!resp.ok) {
      throw new Error((data.error || ('Request failed (' + resp.status + ')')).replace(/^(AUTH_REQUIRED|FORBIDDEN):\s*/, ''));
    }
    if (data && data.csrfToken) state.csrfToken = data.csrfToken;
    return data;
  }

  /**
   * Reads an uploaded file; automatically compresses & resizes large images client-side (max 1400px, JPEG 0.78)
   * so uploads stay fast and lightweight in Postgres.
   */
  function readFileAsPayload(file, allowedTypes) {
    return new Promise(function (resolve, reject) {
      if (!file) { resolve(null); return; }
      if (allowedTypes && allowedTypes.indexOf(file.type) === -1) {
        reject(new Error('Invalid file type: ' + (file.type || 'unknown')));
        return;
      }
      if (file.type === 'application/pdf') {
        if (file.size > 4 * 1024 * 1024) { reject(new Error('PDF exceeds 4 MB limit.')); return; }
        const r = new FileReader();
        r.onload = function () {
          const res = String(r.result || '');
          resolve({ name: file.name, mimeType: file.type, base64: res.split(',')[1] || '', dataUrl: res });
        };
        r.onerror = function () { reject(new Error('Could not read file.')); };
        r.readAsDataURL(file);
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const maxDim = 1400;
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
            else { w = Math.round(w * maxDim / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const b64 = dataUrl.split(',')[1] || '';
          resolve({ name: file.name.replace(/\.[^.]+$/, '.jpg'), mimeType: 'image/jpeg', base64: b64, dataUrl: dataUrl });
        };
        img.onerror = function () { reject(new Error('Invalid image file.')); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { reject(new Error('Could not read image.')); };
      reader.readAsDataURL(file);
    });
  }

  function setLang(lang) {
    state.lang = lang === 'gu' ? 'gu' : 'en';
    localStorage.setItem('amgbk_lang', state.lang);
    updateShellChrome();
    render();
  }

  function togglePortalMode() {
    state.mode = state.mode === 'public' ? 'admin' : 'public';
    updateShellChrome();
    render();
  }

  function navigatePublic(tab) {
    state.mode = 'public';
    state.publicTab = tab;
    updateShellChrome();
    render();
    window.scrollTo(0, 0);
  }

  function navigateAdmin(tab) {
    state.mode = 'admin';
    state.adminTab = tab;
    updateShellChrome();
    render();
    window.scrollTo(0, 0);
  }

  function updateShellChrome() {
    document.getElementById('lang-en').classList.toggle('active', state.lang === 'en');
    document.getElementById('lang-gu').classList.toggle('active', state.lang === 'gu');
    document.getElementById('sidebar-org-name').textContent = t('appName');
    document.getElementById('sidebar-org-sub').textContent = t('subtitle');
    document.getElementById('topbar-title').textContent = t('appName');
    document.getElementById('topbar-sub').textContent = state.mode === 'admin' ? t('adminPortal') : t('subtitle');

    const modeLabel = state.mode === 'admin' ? ('← ' + t('publicSite')) : t('adminPortal');
    document.getElementById('topbar-mode-btn').textContent = modeLabel;
    document.getElementById('sidebar-mode-btn').textContent = modeLabel;

    const publicNav = [
      { id: 'home', label: t('navHome'), icon: ICONS.home },
      { id: 'bhayu', label: t('navBhayu'), icon: ICONS.users },
      { id: 'announcements', label: t('navAnnouncements'), icon: ICONS.bell },
      { id: 'gallery', label: t('navGallery'), icon: ICONS.image },
      { id: 'contribute', label: t('navContribute'), icon: ICONS.heart }
    ];
    const adminNav = [
      { id: 'dashboard', label: t('navDashboard'), icon: ICONS.dashboard },
      { id: 'contributions', label: t('navContributions'), icon: ICONS.rupee },
      { id: 'ledger', label: t('navLedger'), icon: ICONS.ledger },
      { id: 'members', label: t('navMembers'), icon: ICONS.users },
      { id: 'reports', label: t('navReports'), icon: ICONS.chart },
      { id: 'settings', label: t('navMore'), icon: ICONS.settings }
    ];

    const items = state.mode === 'admin' ? adminNav : publicNav;
    const activeId = state.mode === 'admin' ? state.adminTab : state.publicTab;
    const clickFn = state.mode === 'admin' ? 'App.navigateAdmin' : 'App.navigatePublic';

    document.getElementById('sidebar-nav').innerHTML = items.map(function (item) {
      return '<button type="button" class="nav-item' + (item.id === activeId ? ' active' : '') +
        '" onclick="' + clickFn + '(\'' + item.id + '\')">' + item.icon + '<span>' + esc(item.label) + '</span></button>';
    }).join('');

    document.getElementById('bottom-nav').innerHTML = items.map(function (item) {
      return '<button type="button" class="bottom-nav-btn' + (item.id === activeId ? ' active' : '') +
        '" onclick="' + clickFn + '(\'' + item.id + '\')">' + item.icon + '<span>' + esc(item.label) + '</span></button>';
    }).join('');
  }

  async function loadPublicData(force) {
    if (state.publicData && !force) return state.publicData;
    const data = await api('/api/public/bootstrap');
    state.publicData = data;
    return data;
  }

  async function render() {
    if (state.mode === 'admin') {
      if (window.Admin) await window.Admin.render();
      return;
    }
    const container = document.getElementById('main-content');
    try {
      const data = await loadPublicData(false);
      if (state.publicTab === 'home') renderPublicHome(container, data);
      else if (state.publicTab === 'bhayu') await window.BhayuList.render(container);
      else if (state.publicTab === 'announcements') renderPublicAnnouncements(container, data);
      else if (state.publicTab === 'gallery') renderPublicGallery(container, data);
      else if (state.publicTab === 'contribute') renderPublicContribute(container, data);
    } catch (err) {
      container.innerHTML = '<div class="card"><p style="color:#B91C1C;font-weight:700;">' + esc(err.message) + '</p>' +
        '<button class="btn btn-primary" onclick="App.reloadPublic()">Retry</button></div>';
    }
  }

  async function reloadPublic() {
    state.publicData = null;
    await render();
  }

  function renderPublicHome(el, data) {
    const ev = data.eventInfo || {};
    const agg = data.aggregates || {};
    const eventTitle = bi(ev.event_title) || "Mataji's Mandvo 2026";
    const eventDesc = bi(ev.event_description);
    const eventDate = bi(ev.event_date);
    const eventVenue = bi(ev.event_venue);
    const upiId = bi(ev.upi_id);
    const upiName = bi(ev.upi_name);
    const bankDetails = bi(ev.bank_details);
    const contactName = bi(ev.contact_name);
    const contactPhone = bi(ev.contact_phone);
    const topAnnouncements = (data.announcements || []).slice(0, 2);

    el.innerHTML =
      (data.needsSetup
        ? '<div class="alert-gold"><div><strong>First-time setup pending:</strong> Create your SuperAdmin account now.</div><a class="btn btn-gold btn-sm" href="/setup">Open Setup</a></div>'
        : '') +
      '<section class="hero-card">' +
        '<div class="hero-eyebrow">✦ ' + esc(t('heroBadge')) + '</div>' +
        '<h2 class="hero-title">' + esc(eventTitle) + '</h2>' +
        '<p class="hero-desc">' + esc(eventDesc) + '</p>' +
        '<div class="hero-meta">' +
          '<div class="hero-meta-chip">📅 <strong>' + esc(t('eventDate')) + ':</strong> ' + esc(eventDate) + '</div>' +
          '<div class="hero-meta-chip">📍 <strong>' + esc(t('eventVenue')) + ':</strong> ' + esc(eventVenue) + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
          '<button class="btn btn-gold" onclick="App.navigatePublic(\'contribute\')">' + esc(t('registerContribution')) + '</button>' +
          '<button class="btn-outline-gold" onclick="App.navigatePublic(\'bhayu\')">' + esc(t('navBhayu')) + '</button>' +
          '<button class="btn-outline-gold" onclick="App.navigatePublic(\'gallery\')">' + esc(t('photoGallery')) + '</button>' +
        '</div>' +
      '</section>' +

      '<div class="section-heading">' +
        '<h2>' + esc(t('publicFinanceTitle')) + '</h2>' +
        '<span class="badge badge-neutral">🔒 ' + esc(t('verifiedCount')) + ': ' + esc(agg.verifiedContributions || 0) + '</span>' +
      '</div>' +
      '<p class="text-muted" style="margin:-6px 0 12px;">' + esc(t('publicFinanceNote')) + '</p>' +

      '<div class="kpi-grid cols-3">' +
        '<div class="kpi-card accent-green"><div class="kpi-label">' + esc(t('totalIncome')) + '</div><div class="kpi-val">' + esc(fmtInr(agg.totalIncome)) + '</div><div class="kpi-sub">' + esc(t('totalMembers')) + ': ' + esc(agg.totalMembers || 0) + '</div></div>' +
        '<div class="kpi-card accent-red"><div class="kpi-label">' + esc(t('totalExpenses')) + '</div><div class="kpi-val">' + esc(fmtInr(agg.totalExpense)) + '</div><div class="kpi-sub">' + esc(t('verifiedCount')) + '</div></div>' +
        '<div class="kpi-card accent-gold"><div class="kpi-label">' + esc(t('availableBalance')) + '</div><div class="kpi-val">' + esc(fmtInr(agg.availableBalance)) + '</div><div class="kpi-sub">INR</div></div>' +
      '</div>' +

      '<div class="two-col">' +
        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">' + esc(t('paymentInfoTitle')) + '</h3></div>' +
          '<div style="background:var(--green-50);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;">' +
            '<div class="text-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;">' + esc(t('upiIdLabel')) + '</div>' +
            '<div class="flex-between mt-2">' +
              '<div><strong style="font-size:14.5px;color:var(--green-900);">' + esc(upiId) + '</strong><div class="text-muted">' + esc(upiName) + '</div></div>' +
              '<button class="btn btn-outline btn-sm" onclick="App.copyText(\'' + esc(upiId).replace(/'/g, '') + '\')">' + esc(t('copyUpi')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="text-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;">' + esc(t('bankDetailsLabel')) + '</div>' +
          '<div style="margin-top:4px;white-space:pre-line;font-size:13px;">' + esc(bankDetails) + '</div>' +
          '<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);font-size:12.5px;">' +
            '<strong>' + esc(t('contactTitle')) + ':</strong> ' + esc(contactName) + ' • ' + esc(contactPhone) +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">' + esc(t('latestAnnouncements')) + '</h3><button class="btn btn-outline btn-sm" onclick="App.navigatePublic(\'announcements\')">' + esc(t('reviewAll')) + '</button></div>' +
          (topAnnouncements.length === 0
            ? '<div class="empty-state">' + esc(t('noAnnouncements')) + '</div>'
            : '<div class="item-list">' + topAnnouncements.map(function (a) {
                return '<div class="item-card"><div class="item-card-top"><div class="item-card-title">' + esc(bi(a, 'titleEn', 'titleGu')) + '</div>' +
                  (a.priority === 'High' ? '<span class="badge badge-high">Important</span>' : '<span class="badge badge-neutral">' + esc(a.publishDate) + '</span>') +
                  '</div><div class="item-card-meta">' + esc(bi(a, 'bodyEn', 'bodyGu')) + '</div></div>';
              }).join('') + '</div>') +
        '</div>' +
      '</div>';
  }

  function renderPublicAnnouncements(el, data) {
    const list = data.announcements || [];
    el.innerHTML =
      '<div class="section-heading"><h2>' + esc(t('latestAnnouncements')) + '</h2></div>' +
      (list.length === 0
        ? '<div class="card empty-state">' + esc(t('noAnnouncements')) + '</div>'
        : '<div class="item-list">' + list.map(function (a) {
            return '<div class="card" style="margin-bottom:0;"><div class="item-card-top"><div class="item-card-title" style="font-size:15px;">' + esc(bi(a, 'titleEn', 'titleGu')) + '</div>' +
              '<span class="badge ' + (a.priority === 'High' ? 'badge-high' : 'badge-neutral') + '">' + esc(a.publishDate || a.priority) + '</span></div>' +
              '<p style="margin:6px 0 0;color:var(--text-600);white-space:pre-line;">' + esc(bi(a, 'bodyEn', 'bodyGu')) + '</p></div>';
          }).join('') + '</div>');
  }

  function renderPublicGallery(el, data) {
    const list = data.gallery || [];
    el.innerHTML =
      '<div class="section-heading"><h2>' + esc(t('photoGallery')) + '</h2></div>' +
      (list.length === 0
        ? '<div class="card empty-state">' + esc(t('noPhotos')) + '</div>'
        : '<div class="gallery-grid">' + list.map(function (g, idx) {
            return '<div class="gallery-card" onclick="App.openGalleryPhoto(' + idx + ')">' +
              '<img src="' + esc(g.imageUrl) + '" alt="' + esc(bi(g, 'titleEn', 'titleGu')) + '" loading="lazy">' +
              '<div class="gallery-card-body"><div class="gallery-card-title">' + esc(bi(g, 'titleEn', 'titleGu')) + '</div><div class="gallery-card-cap">' + esc(bi(g, 'captionEn', 'captionGu')) + '</div></div></div>';
          }).join('') + '</div>');
  }

  function openGalleryPhoto(idx) {
    const g = state.publicData && state.publicData.gallery && state.publicData.gallery[idx];
    if (!g) return;
    openModal(bi(g, 'titleEn', 'titleGu'),
      '<img src="' + esc(g.imageUrl) + '" style="width:100%;border-radius:10px;max-height:65vh;object-fit:contain;background:#0B3D2E;">' +
      '<p class="mt-3 text-muted">' + esc(bi(g, 'captionEn', 'captionGu')) + '</p>');
  }

  function renderPublicContribute(el) {
    if (state.lastPublicRef) {
      el.innerHTML =
        '<div class="card" style="max-width:520px;margin:12px auto;text-align:center;padding:28px 20px;">' +
          '<div style="width:58px;height:58px;border-radius:50%;background:var(--success-bg);color:var(--success);display:inline-flex;align-items:center;justify-content:center;font-size:28px;margin-bottom:12px;">✓</div>' +
          '<h2 style="margin:0 0 8px;color:var(--green-900);">' + esc(t('submissionSuccess')) + '</h2>' +
          '<p class="text-muted">' + esc(t('submissionPendingNote')) + '</p>' +
          '<div style="background:var(--gold-100);border:1.5px solid var(--gold-500);border-radius:10px;padding:12px;margin:16px 0;">' +
            '<div class="text-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;">' + esc(t('referenceId')) + '</div>' +
            '<div style="font-size:18px;font-weight:800;color:var(--green-900);letter-spacing:0.5px;">' + esc(state.lastPublicRef) + '</div>' +
          '</div>' +
          '<button class="btn btn-primary" onclick="App.resetPublicForm()">' + esc(t('submitAnother')) + '</button>' +
        '</div>';
      return;
    }

    el.innerHTML =
      '<div class="card" style="max-width:640px;margin:0 auto;">' +
        '<h2 style="margin:0 0 4px;color:var(--green-900);font-size:18px;">' + esc(t('contribFormTitle')) + '</h2>' +
        '<p class="text-muted" style="margin:0 0 16px;">' + esc(t('contribFormSub')) + '</p>' +
        '<form id="public-contrib-form" onsubmit="App.handlePublicSubmit(event)">' +
          '<div class="form-grid cols-2">' +
            '<div class="form-group"><label>' + esc(t('memberName')) + ' *</label><input class="form-control" name="memberName" required minlength="2" maxlength="100"></div>' +
            '<div class="form-group"><label>' + esc(t('villageArea')) + ' *</label><input class="form-control" name="area" required minlength="2" maxlength="100"></div>' +
            '<div class="form-group"><label>' + esc(t('mobileNumber')) + ' *</label><input class="form-control" name="mobile" type="tel" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" required placeholder="98XXXXXXXX"></div>' +
            '<div class="form-group"><label>' + esc(t('amountInr')) + ' *</label><input class="form-control" name="amount" type="number" min="1" step="1" required placeholder="5001"></div>' +
            '<div class="form-group"><label>' + esc(t('paymentMode')) + ' *</label>' +
              '<select class="form-control" name="paymentMode" required><option value="UPI">UPI</option><option value="Bank Transfer">Bank Transfer</option><option value="Cash">Cash</option><option value="Cheque">Cheque</option></select></div>' +
            '<div class="form-group"><label>' + esc(t('transactionId')) + '</label><input class="form-control" name="transactionId" maxlength="80" placeholder="UTR / UPI Ref No."></div>' +
          '</div>' +
          '<div class="form-group mt-3"><label>' + esc(t('paymentScreenshot')) + '</label>' +
            '<div class="file-drop" onclick="document.getElementById(\'pub-screenshot\').click()">' +
              '<input type="file" id="pub-screenshot" accept="image/jpeg,image/png,image/webp" class="hidden" onchange="App.handlePublicFile(this)">' +
              '<div id="pub-file-label" class="text-muted">Tap to choose screenshot (JPG / PNG / WebP)</div>' +
              '<img id="pub-file-preview" class="file-preview hidden" alt="Preview">' +
            '</div></div>' +
          '<div class="form-group mt-3"><label>' + esc(t('remarks')) + '</label><textarea class="form-control" name="remarks" maxlength="250"></textarea></div>' +
          '<button type="submit" class="btn btn-primary full-width mt-3">' + esc(t('submitContribution')) + '</button>' +
        '</form>' +
      '</div>';
  }

  async function handlePublicFile(input) {
    try {
      const payload = await readFileAsPayload(input.files && input.files[0], ['image/jpeg', 'image/png', 'image/webp']);
      state.publicUploadedFile = payload;
      const lbl = document.getElementById('pub-file-label');
      const img = document.getElementById('pub-file-preview');
      if (payload) {
        lbl.textContent = payload.name + ' (compressed)';
        img.src = payload.dataUrl;
        img.classList.remove('hidden');
      } else {
        lbl.textContent = 'Tap to choose screenshot (JPG / PNG / WebP)';
        img.classList.add('hidden');
      }
    } catch (err) {
      input.value = '';
      state.publicUploadedFile = null;
      toast(err.message, true);
    }
  }

  async function handlePublicSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      memberName: String(fd.get('memberName') || '').trim(),
      area: String(fd.get('area') || '').trim(),
      mobile: String(fd.get('mobile') || '').trim(),
      amount: Number(fd.get('amount') || 0),
      paymentMode: String(fd.get('paymentMode') || 'UPI'),
      transactionId: String(fd.get('transactionId') || '').trim(),
      remarks: String(fd.get('remarks') || '').trim(),
      screenshot: state.publicUploadedFile ? { name: state.publicUploadedFile.name, mimeType: state.publicUploadedFile.mimeType, base64: state.publicUploadedFile.base64 } : null
    };
    showLoading(true, 'Submitting...');
    try {
      const res = await api('/api/public/contribute', { method: 'POST', body: payload });
      state.publicUploadedFile = null;
      state.lastPublicRef = res.referenceId;
      toast(t('submissionSuccess'));
      render();
    } catch (err) {
      toast(err.message, true);
    } finally {
      showLoading(false);
    }
  }

  function resetPublicForm() {
    state.lastPublicRef = null;
    state.publicUploadedFile = null;
    render();
  }

  function copyText(text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(t('copied')); });
    else toast(text);
  }

  async function init() {
    const root = document.getElementById('app');
    const initial = root ? root.getAttribute('data-initial-route') : 'public';
    state.mode = initial === 'admin' ? 'admin' : 'public';
    try {
      const me = await api('/api/auth/me');
      if (me && me.ok) state.adminUser = me.user;
    } catch (e) {}
    updateShellChrome();
    render();
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    ICONS: ICONS, state: state, esc: esc, fmtInr: fmtInr, bi: bi,
    showLoading: showLoading, toast: toast, openModal: openModal, closeModal: closeModal,
    api: api, readFileAsPayload: readFileAsPayload,
    setLang: setLang, togglePortalMode: togglePortalMode,
    navigatePublic: navigatePublic, navigateAdmin: navigateAdmin, reloadPublic: reloadPublic,
    openGalleryPhoto: openGalleryPhoto, handlePublicFile: handlePublicFile,
    handlePublicSubmit: handlePublicSubmit, resetPublicForm: resetPublicForm,
    copyText: copyText, render: render
  };
})();
