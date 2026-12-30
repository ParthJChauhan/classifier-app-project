(() => {
  'use strict';

  const DB_NAME = 'AIClassifierEncryptedDB';
  const STORE_USERS = 'users';
  const STORE_RECORDS = 'records';
  const DOMAINS = {
    TECHNICAL: 'Technical & Infrastructure',
    ACCOUNTS: 'Accounts & Finance',
    FACILITY: 'Facility & Services',
    GRIEVANCE: 'Grievance & Escalation',
    ACADEMIC: 'Academic & Admissions'
  };
  const DOMAIN_COLORS = {
    [DOMAINS.TECHNICAL]: '#1a73e8',
    [DOMAINS.ACCOUNTS]: '#f9ab00',
    [DOMAINS.FACILITY]: '#1e8e3e',
    [DOMAINS.GRIEVANCE]: '#d93025',
    [DOMAINS.ACADEMIC]: '#8430ce'
  };
  const PRESETS = {
    exigency: 'EMERGENCY ACCIDENT: Chemical spill in Science Block room 104 requiring immediate medical dispatch! Also, payroll ledger has a $1,200 discrepancy before Friday audit. Routine question: When does the cafeteria open on Sundays?',
    payment: 'Payment Error 502 on TXN-998231. User charged $450.00 via Stripe checkout but order marked FAILED. Immediate refund requested.',
    cafeteria: 'Hostel Block B Cafeteria: Multiple residents reported food poisoning symptoms after dinner. Requesting urgent sanitation inspection.',
    academic: 'Office of Academic Dean: Student ID #2024-CS-084 requests urgent transcript verification before Friday graduation deadline.'
  };

  const state = {
    db: null,
    authMode: 'login',
    currentUser: null,
    isGuest: false,
    cryptoKey: null,
    activeTab: 'text',
    currentFile: null,
    currentImage: null,
    records: [],
    filterDomain: 'ALL',
    searchQuery: '',
    visibleLimit: 6,
    apiKey: ''
  };

  let activeDraftItem = null;
  let activeDraftMode = 'reply';
  const el = (id) => document.getElementById(id);

  function showToast(msg, type = 'info') {
    const t = document.createElement('div');
    t.className = `cyber-toast toast-${type}`;
    t.textContent = msg;
    el('toastContainer').appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // IndexedDB helpers
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_USERS)) db.createObjectStore(STORE_USERS, { keyPath: 'username' });
        if (!db.objectStoreNames.contains(STORE_RECORDS)) db.createObjectStore(STORE_RECORDS, { keyPath: 'username' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbGet(store, key) {
    return new Promise((resolve, reject) => {
      const req = state.db.transaction(store, 'readonly').objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbPut(store, value) {
    return new Promise((resolve, reject) => {
      const req = state.db.transaction(store, 'readwrite').objectStore(store).put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function dbDelete(store, key) {
    return new Promise((resolve, reject) => {
      const req = state.db.transaction(store, 'readwrite').objectStore(store).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  // Web Crypto (PBKDF2 + AES-256-GCM)
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

  async function deriveKey(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  }

  async function hashPassword(password, salt) {
    const key = await deriveKey(password, salt);
    const raw = await crypto.subtle.exportKey('raw', key);
    return toB64(raw);
  }

  async function saveUserRecords() {
    if (!state.currentUser || !state.cryptoKey) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = JSON.stringify({ records: state.records, apiKey: state.apiKey });
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.cryptoKey, enc.encode(payload));
    const encryptedRow = { username: state.currentUser, iv: toB64(iv), data: toB64(cipher) };
    await dbPut(STORE_RECORDS, encryptedRow);
    if (window.__firebaseCloud && window.__firebaseCloud.auth.currentUser) {
      const uid = window.__firebaseCloud.auth.currentUser.uid;
      await window.__firebaseCloud.setDoc(
        window.__firebaseCloud.doc(window.__firebaseCloud.db, 'users', uid, 'classifier', 'workspace'),
        encryptedRow
      );
    }
    el('settingsAccountStats').textContent = `${state.records.length} encrypted record(s) stored`;
  }

  async function loadUserRecords() {
    let row = null;
    if (window.__firebaseCloud && window.__firebaseCloud.auth.currentUser) {
      const uid = window.__firebaseCloud.auth.currentUser.uid;
      const snap = await window.__firebaseCloud.getDoc(
        window.__firebaseCloud.doc(window.__firebaseCloud.db, 'users', uid, 'classifier', 'workspace')
      );
      if (snap.exists()) row = snap.data();
    }
    if (!row) row = await dbGet(STORE_RECORDS, state.currentUser);
    if (!row) { state.records = []; state.apiKey = ''; return; }
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(row.iv) }, state.cryptoKey, fromB64(row.data));
    const parsed = JSON.parse(dec.decode(plain));
    state.records = Array.isArray(parsed.records) ? parsed.records : [];
    state.apiKey = parsed.apiKey || '';
    el('geminiApiKeyInput').value = state.apiKey;
    el('settingsAccountStats').textContent = `${state.records.length} encrypted record(s) stored`;
  }

  // Password Strength Meter
  function evaluatePassword(pwd) {
    const checks = {
      len: pwd.length >= 8,
      upper: /[A-Z]/.test(pwd),
      num: /[0-9]/.test(pwd),
      special: /[^A-Za-z0-9]/.test(pwd)
    };
    const score = Object.values(checks).filter(Boolean).length;
    return { checks, score };
  }

  function updatePasswordUI() {
    const pwd = el('authPassword').value;
    const { checks, score } = evaluatePassword(pwd);
    const map = [
      { pct: 0, color: '#d93025', label: 'Too Weak' },
      { pct: 25, color: '#d93025', label: 'Weak' },
      { pct: 50, color: '#f26a1b', label: 'Fair' },
      { pct: 75, color: '#e6b800', label: 'Good' },
      { pct: 100, color: '#1e8e3e', label: 'Strong' }
    ];
    const cfg = map[score];
    el('pwdStrengthFill').style.width = `${cfg.pct}%`;
    el('pwdStrengthFill').style.backgroundColor = cfg.color;
    el('pwdStrengthLabel').textContent = `Strength: ${cfg.label}`;
    el('pwdStrengthScore').textContent = `${score} / 4`;

    const toggleCrit = (id, met, text) => {
      const node = el(id);
      node.classList.toggle('met', met);
      node.textContent = `${met ? '●' : '○'} ${text}`;
    };
    toggleCrit('critLen', checks.len, '8+ characters');
    toggleCrit('critUpper', checks.upper, '1 uppercase (A-Z)');
    toggleCrit('critNum', checks.num, '1 number (0-9)');
    toggleCrit('critSpecial', checks.special, '1 special (!@#$...)');
  }

  function generateStrongPassword() {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const nums = '23456789';
    const spec = '!@#$%^&*_-+=';
    const all = upper + lower + nums + spec;
    const arr = [
      upper[Math.floor(Math.random() * upper.length)],
      nums[Math.floor(Math.random() * nums.length)],
      spec[Math.floor(Math.random() * spec.length)],
      lower[Math.floor(Math.random() * lower.length)]
    ];
    for (let i = 0; i < 8; i++) arr.push(all[Math.floor(Math.random() * all.length)]);
    return arr.sort(() => Math.random() - 0.5).join('');
  }

  function switchAuthMode(mode) {
    state.authMode = mode;
    const isReg = mode === 'register';
    el('authTabLogin').classList.toggle('active', !isReg);
    el('authTabRegister').classList.toggle('active', isReg);
    el('authTabGlider').style.transform = isReg ? 'translateX(100%)' : 'translateX(0%)';
    el('pwdStrengthWrap').classList.toggle('hidden', !isReg);
    el('btnSuggestPassword').classList.toggle('hidden', !isReg);
    el('confirmPwdField').classList.toggle('hidden', !isReg);
    el('authSubmitBtn').textContent = isReg ? 'Create Encrypted Account' : 'Sign In';
    el('authErrorBox').classList.add('hidden');
    if (isReg) updatePasswordUI();
  }

  el('authTabLogin').addEventListener('click', () => switchAuthMode('login'));
  el('authTabRegister').addEventListener('click', () => switchAuthMode('register'));
  el('authPassword').addEventListener('input', () => { if (state.authMode === 'register') updatePasswordUI(); });
  el('btnSuggestPassword').addEventListener('click', () => {
    const p = generateStrongPassword();
    el('authPassword').value = p;
    el('authConfirmPassword').value = p;
    el('authPassword').type = 'text';
    el('authConfirmPassword').type = 'text';
    updatePasswordUI();
    showToast('Strong password generated & filled', 'success');
  });
  el('btnToggleAuthPwd').addEventListener('click', () => {
    el('authPassword').type = el('authPassword').type === 'password' ? 'text' : 'password';
  });
  el('btnToggleConfirmPwd').addEventListener('click', () => {
    el('authConfirmPassword').type = el('authConfirmPassword').type === 'password' ? 'text' : 'password';
  });

  el('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = el('authUsername').value.trim().toLowerCase();
    const password = el('authPassword').value;
    const errBox = el('authErrorBox');
    errBox.classList.add('hidden');

    if (!username || username.length < 3 || /[<>]/.test(username)) {
      errBox.textContent = 'Enter a valid username or email (3+ chars, no < or >).';
      errBox.classList.remove('hidden');
      return;
    }

    try {
      if (window.__firebaseCloud) {
        if (state.authMode === 'register') {
          const { score } = evaluatePassword(password);
          if (score < 4) {
            errBox.textContent = 'Password must meet all 4 strength criteria.';
            errBox.classList.remove('hidden');
            return;
          }
          if (password !== el('authConfirmPassword').value) {
            errBox.textContent = 'Passwords do not match.';
            errBox.classList.remove('hidden');
            return;
          }
          const cred = await window.__firebaseCloud.createUserWithEmailAndPassword(
            window.__firebaseCloud.auth,
            username,
            password
          );
          const salt = enc.encode(cred.user.uid.slice(0, 16));
          state.currentUser = username;
          state.cryptoKey = await deriveKey(password, salt);
          state.records = [];
          await saveUserRecords();
        } else {
          const cred = await window.__firebaseCloud.signInWithEmailAndPassword(
            window.__firebaseCloud.auth,
            username,
            password
          );
          const salt = enc.encode(cred.user.uid.slice(0, 16));
          state.currentUser = username;
          state.cryptoKey = await deriveKey(password, salt);
          await loadUserRecords();
        }
      } else if (state.authMode === 'register') {
        const { score } = evaluatePassword(password);
        if (score < 4) {
          errBox.textContent = 'Password must meet all 4 strength criteria.';
          errBox.classList.remove('hidden');
          return;
        }
        if (password !== el('authConfirmPassword').value) {
          errBox.textContent = 'Passwords do not match.';
          errBox.classList.remove('hidden');
          return;
        }
        const existing = await dbGet(STORE_USERS, username);
        if (existing) {
          errBox.textContent = 'An account with this username already exists.';
          errBox.classList.remove('hidden');
          return;
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const hash = await hashPassword(password, salt);
        await dbPut(STORE_USERS, { username, salt: toB64(salt), hash });
        state.currentUser = username;
        state.cryptoKey = await deriveKey(password, salt);
        state.records = [];
        await saveUserRecords();
      } else {
        const user = await dbGet(STORE_USERS, username);
        if (!user) {
          errBox.textContent = 'Account not found. Switch to Create Account.';
          errBox.classList.remove('hidden');
          return;
        }
        const salt = fromB64(user.salt);
        const hash = await hashPassword(password, salt);
        if (hash !== user.hash) {
          errBox.textContent = 'Incorrect password.';
          errBox.classList.remove('hidden');
          return;
        }
        state.currentUser = username;
        state.cryptoKey = await deriveKey(password, salt);
        await loadUserRecords();
      }

      el('settingsAccountName').textContent = state.currentUser;
      state.isGuest = false;
      el('btnGuestLoginSettings').classList.add('hidden');
      el('btnLogout').classList.remove('hidden');
      el('accountActionsRow').classList.remove('hidden');
      el('authGate').classList.add('hidden');
      el('appShell').classList.remove('hidden');
      renderDashboard();
      positionTabGlider();
      showToast(`Signed in as ${state.currentUser}`, 'success');
    } catch (err) {
      errBox.textContent = `Security error: ${err.message}`;
      errBox.classList.remove('hidden');
    }
  });

  // Guest Mode
  function openAuthGateFromGuest(message) {
    el('settingsModalBackdrop').classList.add('hidden');
    el('appShell').classList.add('hidden');
    el('authGate').classList.remove('hidden');
    if (message) showToast(message, 'info');
  }

  const btnGuest = el('btnEnterGuestMode');
  if (btnGuest) {
    btnGuest.addEventListener('click', (e) => {
      e.preventDefault();
      state.isGuest = true;
      state.currentUser = null;
      state.cryptoKey = null;
      state.records = [];
      el('settingsAccountName').textContent = 'Guest Mode';
      el('settingsAccountStats').textContent = 'Sign in to categorise & save encrypted records';
      el('btnGuestLoginSettings').classList.remove('hidden');
      el('btnLogout').classList.add('hidden');
      el('accountActionsRow').classList.add('hidden');
      el('authGate').classList.add('hidden');
      el('appShell').classList.remove('hidden');
      renderDashboard();
      positionTabGlider();
      showToast('Exploring in Guest Mode', 'info');
    });
  }

  el('btnGuestLoginSettings').addEventListener('click', () => {
    openAuthGateFromGuest('Sign in or create an account to save your workspace');
  });

  // Logout & Export
  el('btnLogout').addEventListener('click', async () => {
    if (window.__firebaseCloud && window.__firebaseCloud.auth.currentUser) {
      await window.__firebaseCloud.signOut(window.__firebaseCloud.auth).catch(() => {});
    }
    state.currentUser = null;
    state.cryptoKey = null;
    state.records = [];
    state.apiKey = '';
    el('settingsModalBackdrop').classList.add('hidden');
    el('appShell').classList.add('hidden');
    el('authGate').classList.remove('hidden');
    el('authPassword').value = '';
    el('authConfirmPassword').value = '';
    showToast('Logged out safely', 'info');
  });

  el('btnExportMyData').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ user: state.currentUser, records: state.records }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `classifier_${state.currentUser}_backup.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported your encrypted workspace backup', 'success');
  });

  // Hold-to-action helper
  function bindHoldAction(button, durationMs, onComplete) {
    const fill = button.querySelector('.hold-progress-fill');
    let raf = null, start = 0, progress = 0, holding = false;

    function step(ts) {
      if (holding) {
        if (!start) start = ts;
        progress = Math.min(1, (ts - start) / durationMs);
        fill.style.width = `${progress * 100}%`;
        if (progress >= 1) {
          holding = false;
          progress = 0;
          fill.style.width = '0%';
          onComplete();
          return;
        }
        raf = requestAnimationFrame(step);
      } else {
        progress = Math.max(0, progress - 0.045);
        fill.style.width = `${progress * 100}%`;
        if (progress > 0) raf = requestAnimationFrame(step);
      }
    }

    const begin = () => { holding = true; start = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(step); };
    const cancel = () => { holding = false; };
    button.addEventListener('pointerdown', begin);
    button.addEventListener('pointerup', cancel);
    button.addEventListener('pointerleave', cancel);
    button.addEventListener('pointercancel', cancel);
  }

  bindHoldAction(el('btnHoldClearAll'), 1200, async () => {
    state.records = [];
    await saveUserRecords();
    renderDashboard();
    showToast('All classified records cleared', 'info');
  });

  bindHoldAction(el('btnHoldDeleteAccount'), 1500, async () => {
    if (!state.currentUser) return;
    if (window.__firebaseCloud && window.__firebaseCloud.auth.currentUser) {
      const uid = window.__firebaseCloud.auth.currentUser.uid;
      await window.__firebaseCloud.deleteDoc(
        window.__firebaseCloud.doc(window.__firebaseCloud.db, 'users', uid, 'classifier', 'workspace')
      ).catch(() => {});
    }
    await dbDelete(STORE_RECORDS, state.currentUser);
    await dbDelete(STORE_USERS, state.currentUser);
    el('btnLogout').click();
    showToast('Account permanently deleted', 'info');
  });

  // Gliding Input Tabs
  function positionTabGlider() {
    const active = document.querySelector('#inputTabBar .tab-pill.active');
    const glider = el('inputTabGlider');
    if (!active || !glider) return;
    glider.style.width = `${active.offsetWidth}px`;
    glider.style.transform = `translateX(${active.offsetLeft - 4}px)`;
  }

  document.querySelectorAll('#inputTabBar .tab-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      document.querySelectorAll('#inputTabBar .tab-pill').forEach(b => b.classList.toggle('active', b === btn));
      el('paneText').classList.toggle('active', state.activeTab === 'text');
      el('paneFile').classList.toggle('active', state.activeTab === 'file');
      el('paneImage').classList.toggle('active', state.activeTab === 'image');
      positionTabGlider();
    });
  });

  // Dropzones
  el('fileDropzone').addEventListener('click', () => el('fileInput').click());
  el('fileInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      state.currentFile = { name: f.name, text: r.result };
      el('filePreviewName').textContent = f.name;
      el('filePreview').classList.remove('hidden');
    };
    r.readAsText(f);
  });
  el('btnRemoveFile').addEventListener('click', () => { state.currentFile = null; el('fileInput').value = ''; el('filePreview').classList.add('hidden'); });

  el('imageDropzone').addEventListener('click', () => el('imageInput').click());
  el('imageInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      state.currentImage = { name: f.name, dataUrl: r.result };
      el('imagePreviewImg').src = r.result;
      el('imagePreviewName').textContent = f.name;
      el('imagePreview').classList.remove('hidden');
    };
    r.readAsDataURL(f);
  });
  el('btnRemoveImage').addEventListener('click', () => { state.currentImage = null; el('imageInput').value = ''; el('imagePreview').classList.add('hidden'); });

  document.querySelectorAll('.preset-chip').forEach(c => {
    c.addEventListener('click', () => {
      document.querySelector('#inputTabBar [data-tab="text"]').click();
      el('mainTextInput').value = PRESETS[c.dataset.preset] || '';
    });
  });

  // Classification Engine
  function classifySentence(text) {
    const l = text.toLowerCase();
    let category = DOMAINS.TECHNICAL;
    if (/payment|refund|ledger|payroll|txn|\$|billing/.test(l)) category = DOMAINS.ACCOUNTS;
    else if (/cafeteria|hostel|food|water|room|poisoning|sanitation/.test(l)) category = DOMAINS.FACILITY;
    else if (/harassment|ragging|complaint|intimidation/.test(l)) category = DOMAINS.GRIEVANCE;
    else if (/transcript|dean|student|graduation|exam|academic/.test(l)) category = DOMAINS.ACADEMIC;

    let urgency = 'Medium', weight = 2;
    if (/emergency|accident|critical|exigency|poisoning|immediate|502/.test(l)) { urgency = 'Critical'; weight = 4; }
    else if (/urgent|discrepancy|failed|deadline|high priority/.test(l)) { urgency = 'High'; weight = 3; }
    else if (/routine|whenever|sundays|minor/.test(l)) { urgency = 'Low'; weight = 1; }
    return { category, urgency, weight };
  }

  el('btnCategorise').addEventListener('click', async () => {
    if (state.isGuest || !state.currentUser) {
      openAuthGateFromGuest('Please sign in or create an account to categorise tickets');
      return;
    }
    let text = '', imageDataUrl = null, source = 'Text';
    if (state.activeTab === 'text') {
      text = el('mainTextInput').value.trim();
      if (!text) { showToast('Enter text or pick a preset first', 'error'); return; }
    } else if (state.activeTab === 'file') {
      if (!state.currentFile) { showToast('Upload a file first', 'error'); return; }
      text = state.currentFile.text;
      source = `File: ${state.currentFile.name}`;
    } else {
      if (!state.currentImage) { showToast('Upload an image first', 'error'); return; }
      text = el('imageNoteInput').value.trim() || `Scanned screenshot: ${state.currentImage.name}`;
      imageDataUrl = state.currentImage.dataUrl;
      source = `Image: ${state.currentImage.name}`;
    }

    const parts = text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 4);
    const newItems = parts.map(p => {
      const res = classifySentence(p);
      return {
        id: 'REC-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        text: p,
        category: res.category,
        urgency: res.urgency,
        weight: res.weight,
        source,
        imageDataUrl,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
    }).sort((a, b) => b.weight - a.weight);

    state.records.unshift(...newItems);
    await saveUserRecords();
    renderDashboard();
    showToast(`Classified & encrypted ${newItems.length} item(s)`, 'success');
  });

  // Interactive Pie / Donut Chart
  function renderDomainChart() {
    const card = el('domainChartCard');
    const total = state.records.length;
    if (total === 0) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');

    const counts = {};
    state.records.forEach(r => { counts[r.category] = (counts[r.category] || 0) + 1; });
    el('btnResetChartFilter').classList.toggle('hidden', state.filterDomain === 'ALL');
    el('donutCenterCount').textContent = state.filterDomain === 'ALL' ? total : (counts[state.filterDomain] || 0);
    el('donutCenterLabel').textContent = state.filterDomain === 'ALL' ? 'Total' : state.filterDomain.split('&')[0].trim();

    const radius = 64, circ = 2 * Math.PI * radius;
    let offset = 0;
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    el('domainDonutSvg').innerHTML = `<circle cx="90" cy="90" r="${radius}" fill="none" stroke="var(--border-light)" stroke-width="24"></circle>` +
      entries.map(([domain, count]) => {
        const len = (count / total) * circ;
        const dim = state.filterDomain !== 'ALL' && state.filterDomain !== domain ? 'dimmed' : '';
        const slice = `<circle class="donut-slice ${dim}" cx="90" cy="90" r="${radius}" fill="none" stroke="${DOMAIN_COLORS[domain] || '#1a73e8'}" stroke-width="24" stroke-dasharray="${len} ${circ}" stroke-dashoffset="${-offset}" data-domain="${escapeHtml(domain)}"><title>${escapeHtml(domain)}: ${count}</title></circle>`;
        offset += len;
        return slice;
      }).join('');

    el('domainChartLegend').innerHTML = entries.map(([domain, count]) => {
      const pct = Math.round((count / total) * 100);
      return `<button type="button" class="legend-item-btn ${state.filterDomain === domain ? 'active' : ''}" data-domain="${escapeHtml(domain)}">
        <span style="display:flex;align-items:center;gap:0.5rem;min-width:0;">
          <span class="legend-swatch" style="background:${DOMAIN_COLORS[domain] || '#1a73e8'};"></span>
          <span style="font-size:0.78rem;font-weight:600;color:var(--text-bright);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(domain)}</span>
        </span>
        <span style="font-family:var(--font-mono);font-size:0.74rem;color:var(--text-muted);"><strong>${count}</strong> (${pct}%)</span>
      </button>`;
    }).join('');

    const bindFilter = (selector) => {
      document.querySelectorAll(selector).forEach(node => {
        node.addEventListener('click', () => {
          const d = node.dataset.domain;
          state.filterDomain = state.filterDomain === d ? 'ALL' : d;
          el('categoryFilter').value = state.filterDomain;
          renderDashboard();
        });
      });
    };
    bindFilter('.donut-slice');
    bindFilter('.legend-item-btn');
  }

  function renderDashboard() {
    renderDomainChart();
    const filtered = state.records.filter(r => {
      const md = state.filterDomain === 'ALL' || r.category === state.filterDomain;
      const ms = !state.searchQuery || `${r.text} ${r.category} ${r.urgency}`.toLowerCase().includes(state.searchQuery.toLowerCase());
      return md && ms;
    });
    el('resultsCountTag').textContent = `${filtered.length} record(s)`;
    const list = el('resultsListContainer');
    list.innerHTML = '';

    if (filtered.length === 0) {
      list.innerHTML = `<div class="cyber-card" style="text-align:center;color:var(--text-muted);">No classified records yet. Add text, a file, or an image and click <strong>Categorise</strong>.</div>`;
      el('lazyLoadWrap').classList.add('hidden');
      return;
    }

    const slice = filtered.slice(0, state.visibleLimit);
    slice.forEach(item => {
      const card = document.createElement('article');
      card.className = `classified-card urgency-${item.urgency}`;
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;">
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <span class="badge">${escapeHtml(item.category)}</span>
            <span class="badge ${item.urgency === 'Critical' ? 'badge-red' : item.urgency === 'Low' ? 'badge-green' : ''}">${escapeHtml(item.urgency)}</span>
            <span style="font-size:0.74rem;color:var(--text-dim);font-family:var(--font-mono);">${escapeHtml(item.time)}</span>
          </div>
          <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn-cyber-outline btn-create-response" style="padding:0.25rem 0.7rem;font-size:0.72rem;">✉ Create Response</button>
            <button type="button" class="btn-danger-outline hold-action-btn" style="padding:0.25rem 0.7rem;font-size:0.72rem;">
              <span class="hold-progress-fill"></span>
              <span>Hold to Remove</span>
            </button>
          </div>
        </div>
        <div style="font-size:0.94rem;color:var(--text-bright);font-weight:500;">"${escapeHtml(item.text)}"</div>
        ${item.imageDataUrl ? `<div class="returned-image-wrap"><div class="returned-image-header">Returned Scanned Image • ${escapeHtml(item.source)}</div><img src="${item.imageDataUrl}" alt="Scanned"></div>` : ''}
      `;
      card.querySelector('.btn-create-response').addEventListener('click', () => openDraftModal(item));
      bindHoldAction(card.querySelector('.hold-action-btn'), 900, async () => {
        state.records = state.records.filter(x => x.id !== item.id);
        await saveUserRecords();
        renderDashboard();
        showToast('Record removed', 'info');
      });
      list.appendChild(card);
    });

    el('lazyLoadWrap').classList.toggle('hidden', filtered.length <= state.visibleLimit);
  }

  // Create Response / Auto-Draft Reply Modal Logic
  function buildOfflineDraft(item, mode) {
    const priorityTag = item.urgency.toUpperCase();
    if (mode === 'escalation') {
      return {
        subject: `[ESCALATION - ${priorityTag}] ${item.category} | Ticket ${item.id}`,
        body: `Dear ${item.category} Team,\n\nI am escalating ticket ${item.id} for priority review.\n\nStatement:\n"${item.text}"\n\nUrgency Level: ${priorityTag}\nLogged At: ${item.time}\n\nPlease acknowledge receipt and confirm the next steps.\n\nBest regards,\nSupport Routing Desk`
      };
    }
    return {
      subject: `Re: Your ${item.category} Request (Ticket ${item.id})`,
      body: `Hello,\n\nThank you for reaching out. We have logged your message under reference ID ${item.id}:\n\n"${item.text}"\n\nOur ${item.category} team has been notified and will respond as soon as possible.\n\nBest regards,\n${item.category} Support`
    };
  }

  async function populateDraft() {
    if (!activeDraftItem) return;
    el('btnDraftModeReply').classList.toggle('active', activeDraftMode === 'reply');
    el('btnDraftModeEscalation').classList.toggle('active', activeDraftMode === 'escalation');
    el('draftEngineBadge').textContent = state.apiKey ? 'Gemini Live' : 'Offline Template';
    const fallback = buildOfflineDraft(activeDraftItem, activeDraftMode);
    el('draftSubjectInput').value = fallback.subject;
    el('draftBodyTextarea').value = fallback.body;
  }

  function openDraftModal(item) {
    activeDraftItem = item;
    activeDraftMode = item.urgency === 'Critical' ? 'escalation' : 'reply';
    el('draftModalBackdrop').classList.remove('hidden');
    populateDraft();
  }

  el('btnCloseDraftModal').addEventListener('click', () => el('draftModalBackdrop').classList.add('hidden'));
  el('draftModalBackdrop').addEventListener('click', (e) => { if (e.target === el('draftModalBackdrop')) el('draftModalBackdrop').classList.add('hidden'); });
  el('btnDraftModeReply').addEventListener('click', () => { activeDraftMode = 'reply'; populateDraft(); });
  el('btnDraftModeEscalation').addEventListener('click', () => { activeDraftMode = 'escalation'; populateDraft(); });
  el('btnRegenerateDraft').addEventListener('click', populateDraft);
  el('btnOpenMailClient').addEventListener('click', () => {
    window.location.href = `mailto:?subject=${encodeURIComponent(el('draftSubjectInput').value)}&body=${encodeURIComponent(el('draftBodyTextarea').value)}`;
  });
  el('btnCopyFullDraft').addEventListener('click', () => {
    const fullText = `Subject: ${el('draftSubjectInput').value}\n\n${el('draftBodyTextarea').value}`;
    const ta = document.createElement('textarea');
    ta.value = fullText;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Response copied to clipboard', 'success');
  });

  el('btnLoadMore').addEventListener('click', () => { state.visibleLimit += 6; renderDashboard(); });
  el('categoryFilter').addEventListener('change', (e) => { state.filterDomain = e.target.value; renderDashboard(); });
  el('btnResetChartFilter').addEventListener('click', () => { state.filterDomain = 'ALL'; el('categoryFilter').value = 'ALL'; renderDashboard(); });

  // Expandable Search Bar
  el('btnSearchToggle').addEventListener('click', () => {
    const wrap = el('searchExpandWrap');
    wrap.classList.toggle('expanded');
    if (wrap.classList.contains('expanded')) el('searchFilterInput').focus();
  });
  el('searchFilterInput').addEventListener('input', (e) => { state.searchQuery = e.target.value.trim(); renderDashboard(); });

  // Settings Modal
  el('btnOpenSettings').addEventListener('click', () => el('settingsModalBackdrop').classList.remove('hidden'));
  el('btnCloseSettings').addEventListener('click', () => el('settingsModalBackdrop').classList.add('hidden'));
  el('btnCancelSettings').addEventListener('click', () => el('settingsModalBackdrop').classList.add('hidden'));
  el('btnSaveSettings').addEventListener('click', async () => {
    state.apiKey = el('geminiApiKeyInput').value.trim();
    await saveUserRecords();
    el('settingsModalBackdrop').classList.add('hidden');
    showToast('Preferences saved securely', 'success');
  });

  // Dark Mode with Squash & Stretch
  el('btnToggleDarkMode').addEventListener('click', (e) => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) {
      document.documentElement.removeAttribute('data-theme');
      e.currentTarget.textContent = '🌙 Dark Mode';
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      e.currentTarget.textContent = '☀️ Light Mode';
    }
    e.currentTarget.classList.remove('squash-active');
    void e.currentTarget.offsetWidth;
    e.currentTarget.classList.add('squash-active');
    renderDomainChart();
  });

  // Cursor Text Trail (Orbits in a circle after 1s idle, disabled on mobile/touch)
  let cursorTailEnabled = true;
  const isMobileOrTouch = window.matchMedia('(max-width: 768px), (hover: none) and (pointer: coarse)').matches;
  const tailLayer = (() => {
    if (isMobileOrTouch) return null;
    const tailText = 'AI CLASSIFIER';
    const layer = document.createElement('div');
    layer.className = 'cursor-tail-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    const nodes = [];
    let cursorX = -100, cursorY = -100, tx = -100, ty = -100;
    let active = false, isOrbiting = false, orbitAngle = 0, orbitBlend = 0, idleTimer = null;
    for (let i = 0; i < tailText.length; i++) {
      const span = document.createElement('span');
      span.className = 'cursor-tail-char';
      span.textContent = tailText[i] === ' ' ? '\u00A0' : tailText[i];
      layer.appendChild(span);
      nodes.push({ el: span, x: -100, y: -100 });
    }
    document.addEventListener('pointermove', (e) => {
      cursorX = e.clientX;
      cursorY = e.clientY;
      tx = e.clientX + 14;
      ty = e.clientY + 14;
      active = true;
      isOrbiting = false;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { isOrbiting = true; }, 1000);
    });
    document.addEventListener('pointerleave', () => {
      active = false;
      isOrbiting = false;
      clearTimeout(idleTimer);
    });
    (function tick() {
      orbitAngle += 0.035;
      orbitBlend += ((isOrbiting ? 1 : 0) - orbitBlend) * 0.08;
      let px = tx, py = ty;
      const radius = 32;
      const stepAngle = (Math.PI * 2) / nodes.length;
      const palette = ['#4285f4','#ea4335','#fbbc05','#34a853'];
      nodes.forEach((n, i) => {
        const tailTargetX = px + (i === 0 ? 0 : 10);
        const tailTargetY = py;
        const angle = orbitAngle + i * stepAngle;
        const orbitTargetX = cursorX + Math.cos(angle) * radius - 4;
        const orbitTargetY = cursorY + Math.sin(angle) * radius - 6;
        const desiredX = tailTargetX * (1 - orbitBlend) + orbitTargetX * orbitBlend;
        const desiredY = tailTargetY * (1 - orbitBlend) + orbitTargetY * orbitBlend;
        const ease = i === 0 ? 0.3 : 0.24;
        n.x += (desiredX - n.x) * ease;
        n.y += (desiredY - n.y) * ease;
        const scale = Math.max(0.55, 1 - i * 0.032) * (1 - orbitBlend) + 0.85 * orbitBlend;
        const opacity = (cursorTailEnabled && active) ? (Math.max(0.2, 0.9 - i * 0.05) * (1 - orbitBlend) + 0.9 * orbitBlend) : 0;
        const rotateDeg = orbitBlend > 0.05 ? ((angle + Math.PI / 2) * (180 / Math.PI)) * orbitBlend : 0;
        n.el.style.color = palette[i % palette.length];
        n.el.style.transform = `translate3d(${n.x}px, ${n.y}px, 0) scale(${scale.toFixed(3)}) rotate(${rotateDeg.toFixed(1)}deg)`;
        n.el.style.opacity = opacity.toFixed(2);
        px = n.x; py = n.y;
      });
      requestAnimationFrame(tick);
    })();
    return layer;
  })();

  const btnToggleCursorTail = el('btnToggleCursorTail');
  if (isMobileOrTouch) {
    btnToggleCursorTail.textContent = 'Disabled (Mobile)';
    btnToggleCursorTail.disabled = true;
  } else {
    btnToggleCursorTail.addEventListener('click', (e) => {
      cursorTailEnabled = !cursorTailEnabled;
      if (tailLayer) tailLayer.style.display = cursorTailEnabled ? '' : 'none';
      e.currentTarget.textContent = cursorTailEnabled ? '✨ On' : '🚫 Off';
      e.currentTarget.classList.remove('squash-active');
      void e.currentTarget.offsetWidth;
      e.currentTarget.classList.add('squash-active');
      showToast(`Cursor text trail turned ${cursorTailEnabled ? 'on' : 'off'}`, 'info');
    });
  }

  // Cursor-following button glow
  document.addEventListener('pointermove', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    btn.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
    btn.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
  });

  window.addEventListener('resize', positionTabGlider);
  openDB().then(db => { state.db = db; });
})();