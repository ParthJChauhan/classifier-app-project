/**
 * AI INFO CLASSIFIER — Core Application Engine
 * Supports Multi-Modal Inputs (Raw Text, Files, Screenshots),
 * Unconstrained Multi-Sentence Information Decomposition (Any number of sentences),
 * Automatic Recognition of Exigency, Emergency/Crisis, Immediacy, Gravity, Priority & Haste,
 * "Most Important" Urgent Flagging & Urgency-Based Sorting (Critical -> High -> Medium -> Low),
 * Optional Gemini LLM Live Inference, Dashboard Filtering, and Batch Exporting.
 */

(() => {
  'use strict';

  // =========================================================================
  // CONSTANTS & DEFINITIONS
  // =========================================================================
  const DOMAINS = {
    TECHNICAL: 'Technical & Infrastructure',
    ACCOUNTS: 'Accounts & Finance',
    FACILITY: 'Facility & Services',
    GRIEVANCE: 'Grievance & Escalation',
    ACADEMIC: 'Academic & Admissions'
  };

  const DOMAIN_THEMES = {
    [DOMAINS.TECHNICAL]: { tagClass: 'tag-tech', accentClass: 'accent-tech', color: '#00f0ff' },
    [DOMAINS.ACCOUNTS]: { tagClass: 'tag-finance', accentClass: 'accent-finance', color: '#ffb800' },
    [DOMAINS.FACILITY]: { tagClass: 'tag-facility', accentClass: 'accent-facility', color: '#38bdf8' },
    [DOMAINS.GRIEVANCE]: { tagClass: 'tag-grievance', accentClass: 'accent-grievance', color: '#ff3366' },
    [DOMAINS.ACADEMIC]: { tagClass: 'tag-academic', accentClass: 'accent-academic', color: '#a855f7' }
  };

  const URGENCY_WEIGHTS = {
    'Critical': 4,
    'High': 3,
    'Medium': 2,
    'Low': 1
  };

  // EXIGENCY & HIGH IMPORTANCE VOCABULARY DIMENSIONS
  const EXIGENCY_DIMENSIONS = [
    {
      category: 'Emergency / Crisis',
      definition: 'A sudden, serious situation requiring immediate action',
      regex: /\b(?:emergency|crisis|accident|accidents|casualty|casualties|injury|injuries|burn|poisoning|disaster|hazard|hazardous|danger|catastrophe|collapse|outage|fire)\b/gi,
      severity: 'CRITICAL',
      weight: 5
    },
    {
      category: 'Exigency',
      definition: 'An urgent need or demand',
      regex: /\b(?:exigency|exigent|exigencies|urgent need|urgent demand|pressing need|dire need|pressing urgency|urgent|urgently)\b/gi,
      severity: 'CRITICAL',
      weight: 5
    },
    {
      category: 'Immediacy',
      definition: 'The quality of requiring direct, prompt attention',
      regex: /\b(?:immediate|immediately|immediacy|asap|stat|instant|instantly|prompt attention|direct attention|at once|without delay|right now)\b/gi,
      severity: 'CRITICAL',
      weight: 5
    },
    {
      category: 'Gravity / Seriousness',
      definition: 'High importance or severe weight',
      regex: /\b(?:gravity|seriousness|serious|severe|severely|critical|critically|fatal|life-threatening|acute|severe weight|high importance)\b/gi,
      severity: 'CRITICAL',
      weight: 5
    },
    {
      category: 'Priority / Precedence',
      definition: 'Something that comes first in importance or time',
      regex: /\b(?:top priority|highest priority|p1|precedence|takes precedence|first importance|overriding priority|urgent priority|utmost priority)\b/gi,
      severity: 'CRITICAL',
      weight: 5
    },
    {
      category: 'Haste / Rush',
      definition: 'Quickness or speed in acting',
      regex: /\b(?:haste|in haste|with haste|rush|rushed|speedy|rapid|quick|quickly|quickness|fast-track)\b/gi,
      severity: 'HIGH',
      weight: 3
    },
    {
      category: 'Imperative / Necessity',
      definition: 'Something essential or unavoidable',
      regex: /\b(?:imperative|necessity|essential|unavoidable|mandatory|crucial|vital|compulsory)\b/gi,
      severity: 'HIGH',
      weight: 3
    }
  ];

  const PRESETS = {
    exigency_multi: {
      text: "1. EMERGENCY ACCIDENT: Serious laboratory chemical spill and fire in Science Block room 104 with burn hazard requiring immediate medical dispatch stat!\n2. CRITICAL EXIGENCY: Main authentication server crashed, lockouts affecting all users, urgent fix needed ASAP with utmost haste!\n3. High Priority: The payroll ledger has a $1,200 discrepancy that takes precedence before Friday audit.\n4. Essential necessity: Need prerequisite transcript clearance for graduation.\n5. Quick routine question: When does the cafeteria open on Sundays?",
      label: "🚨 Exigency & 5-Sentence Stream"
    },
    multi_split: {
      text: "CRITICAL ALERT: Core payment gateway is throwing HTTP 502 Bad Gateway and customer transactions are failing immediately! On a minor note, whenever convenient next month, could the maintenance crew check the water fountain filter on the 3rd floor?",
      label: "⚡ Multi-Urgency (2 Sentences)"
    },
    payment: {
      text: "Payment Error 502 on transaction TXN-998231. User charged $450.00 via Stripe checkout but order status marked FAILED. User is demanding an immediate refund or ledger reconciliation. Error log: HTTP 502 Bad Gateway from payment-gateway.prod.internal at 09:42 UTC.",
      label: "Payment Error 502"
    },
    cafeteria: {
      text: "Urgent notice regarding Hostel Block B Cafeteria: Multiple residents reported severe food poisoning symptoms after dinner yesterday. The drinking water dispensers on floors 2 and 3 have visible sedimentation and foul odor. Requesting emergency sanitation inspection, water filter replacement, and caterer contract review.",
      label: "Hostel Cafeteria Feedback"
    },
    academic: {
      text: "Office of the Academic Dean: Student ID #2024-CS-084 has submitted an urgent grievance regarding transcript verification and prerequisite course waiver for Advanced Distributed Systems (CS-504). Graduation audit deadline is this Friday at 5:00 PM. Requires expedited HoD countersign.",
      label: "Urgent Faculty Query"
    },
    infrastructure: {
      text: "CRITICAL ALERT: Data Center West redundant fiber line severed during utility trenching at 04:15 AM. Network latency spiked to 450ms across campus WiFi subnets 10.14.0.0/16. Core switch failover partially degraded. On-call SRE dispatched for emergency optical splice.",
      label: "Data Center Fiber Cut"
    },
    grievance: {
      text: "Confidential Complaint - Student Redressal & Anti-Harassment Cell: Formal report filed regarding verbal intimidation and unauthorized hostel room inspections in Block D on November 19. Complainant requests strict anonymity and immediate suspension of unauthorized staff pending inquiry committee hearing.",
      label: "Ragging & Harassment Notice"
    }
  };

  // =========================================================================
  // APPLICATION STATE
  // =========================================================================
  const state = {
    activeTab: 'text',
    currentFile: null,
    currentImage: null,
    records: [],
    filterDomain: 'ALL',
    filterUrgency: 'ALL',
    sortOrder: 'urgency-desc',
    searchQuery: '',
    isScanning: false,
    config: {
      apiKey: localStorage.getItem('aic_gemini_key') || '',
      model: localStorage.getItem('aic_gemini_model') || 'gemini-2.5-flash'
    }
  };

  // =========================================================================
  // DOM REFERENCES
  // =========================================================================
  const elements = {
    agentBadge: document.getElementById('agentBadge'),
    agentBadgeText: document.getElementById('agentBadgeText'),
    statProcessedCount: document.getElementById('statProcessedCount'),
    statSortMode: document.getElementById('statSortMode'),
    statEscalationsCount: document.getElementById('statEscalationsCount'),
    keyActiveIndicator: document.getElementById('keyActiveIndicator'),
    btnOpenSettings: document.getElementById('btnOpenSettings'),

    tabBtnText: document.getElementById('tabBtnText'),
    tabBtnFile: document.getElementById('tabBtnFile'),
    tabBtnImage: document.getElementById('tabBtnImage'),
    paneText: document.getElementById('paneText'),
    paneFile: document.getElementById('paneFile'),
    paneImage: document.getElementById('paneImage'),

    mainTextInput: document.getElementById('mainTextInput'),
    charCount: document.getElementById('charCount'),
    btnPasteClipboard: document.getElementById('btnPasteClipboard'),
    btnClearText: document.getElementById('btnClearText'),

    fileDropzone: document.getElementById('fileDropzone'),
    fileInput: document.getElementById('fileInput'),
    filePreviewCard: document.getElementById('filePreviewCard'),
    previewFileName: document.getElementById('previewFileName'),
    previewFileSize: document.getElementById('previewFileSize'),
    previewFileSnippet: document.getElementById('previewFileSnippet'),
    btnRemoveFile: document.getElementById('btnRemoveFile'),

    imageDropzone: document.getElementById('imageDropzone'),
    imageInput: document.getElementById('imageInput'),
    imagePreviewCard: document.getElementById('imagePreviewCard'),
    imagePreviewImg: document.getElementById('imagePreviewImg'),
    previewImageName: document.getElementById('previewImageName'),
    previewImageDimensions: document.getElementById('previewImageDimensions'),
    imageAnnotationInput: document.getElementById('imageAnnotationInput'),
    btnRemoveImage: document.getElementById('btnRemoveImage'),

    presetChips: document.querySelectorAll('.preset-chip'),
    btnCategorise: document.getElementById('btnCategorise'),
    scanLoader: document.getElementById('scanLoader'),
    scannerStepTitle: document.getElementById('scannerStepTitle'),
    scannerStepSub: document.getElementById('scannerStepSub'),
    scannerProgressVal: document.getElementById('scannerProgressVal'),

    outputSection: document.getElementById('outputSection'),
    resultsCountTag: document.getElementById('resultsCountTag'),
    searchFilterInput: document.getElementById('searchFilterInput'),
    categoryFilter: document.getElementById('categoryFilter'),
    urgencyFilter: document.getElementById('urgencyFilter'),
    sortOrderSelect: document.getElementById('sortOrderSelect'),
    btnExportCSV: document.getElementById('btnExportCSV'),
    btnExportJSON: document.getElementById('btnExportJSON'),
    btnClearHistory: document.getElementById('btnClearHistory'),
    resultsListContainer: document.getElementById('resultsListContainer'),
    emptyStateCard: document.getElementById('emptyStateCard'),

    settingsModalBackdrop: document.getElementById('settingsModalBackdrop'),
    btnCloseSettings: document.getElementById('btnCloseSettings'),
    btnCancelSettings: document.getElementById('btnCancelSettings'),
    btnSaveSettings: document.getElementById('btnSaveSettings'),
    btnTestApiKey: document.getElementById('btnTestApiKey'),
    geminiApiKeyInput: document.getElementById('geminiApiKeyInput'),
    geminiModelSelect: document.getElementById('geminiModelSelect'),
    btnToggleApiKeyVisibility: document.getElementById('btnToggleApiKeyVisibility'),

    toastContainer: document.getElementById('toastContainer')
  };

  // =========================================================================
  // TOAST NOTIFICATION UTILITY
  // =========================================================================
  function showToast(message, type = 'info', duration = 3500) {
    const toast = document.createElement('div');
    toast.className = `cyber-toast toast-${type}`;

    let iconSvg = '';
    if (type === 'success') {
      iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color: var(--neon-green); flex-shrink: 0;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    } else if (type === 'error') {
      iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color: var(--neon-red); flex-shrink: 0;"><circle cx="12" cy="10" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
    } else {
      iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color: var(--neon-cyan); flex-shrink: 0;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }

    toast.innerHTML = `
      ${iconSvg}
      <span class="toast-text">${escapeHtml(message)}</span>
    `;

    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(50px)';
      setTimeout(() => toast.remove(), 250);
    }, duration);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // =========================================================================
  // TAB SWITCHING
  // =========================================================================
  function switchTab(targetTab) {
    state.activeTab = targetTab;

    [elements.tabBtnText, elements.tabBtnFile, elements.tabBtnImage].forEach(btn => {
      const match = btn.dataset.tab === targetTab;
      btn.classList.toggle('active', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
    });

    elements.paneText.classList.toggle('active', targetTab === 'text');
    elements.paneFile.classList.toggle('active', targetTab === 'file');
    elements.paneImage.classList.toggle('active', targetTab === 'image');
  }

  // =========================================================================
  // TEXTAREA HANDLERS & CHAR COUNT
  // =========================================================================
  function updateTextStats() {
    const text = elements.mainTextInput.value;
    const chars = text.length;
    const tokensEst = Math.ceil(chars / 4);
    elements.charCount.textContent = `${chars.toLocaleString()} characters • ~${tokensEst.toLocaleString()} tokens`;
  }

  elements.mainTextInput.addEventListener('input', updateTextStats);

  elements.btnClearText.addEventListener('click', () => {
    elements.mainTextInput.value = '';
    updateTextStats();
    elements.mainTextInput.focus();
  });

  elements.btnPasteClipboard.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        elements.mainTextInput.value = text;
        updateTextStats();
        showToast('Pasted text from clipboard', 'info');
      } else {
        showToast('Clipboard is empty', 'info');
      }
    } catch {
      showToast('Clipboard permission required or unavailable', 'error');
    }
  });

  // =========================================================================
  // FILE DROPZONE & READER
  // =========================================================================
  function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function handleFileSelection(file) {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const textContent = e.target.result;
      state.currentFile = {
        name: file.name,
        size: file.size,
        type: file.type || 'text/plain',
        textContent: textContent
      };

      elements.previewFileName.textContent = file.name;
      elements.previewFileSize.textContent = `${formatBytes(file.size)} • ${file.type || 'Text/Data'}`;
      elements.previewFileSnippet.textContent = textContent.slice(0, 160).replace(/\s+/g, ' ') + (textContent.length > 160 ? '...' : '');

      elements.fileDropzone.classList.add('hidden');
      elements.filePreviewCard.classList.remove('hidden');
      showToast(`Loaded file: ${file.name}`, 'success');
    };

    reader.onerror = () => {
      showToast('Failed to read file content', 'error');
    };

    reader.readAsText(file);
  }

  elements.fileDropzone.addEventListener('click', () => elements.fileInput.click());
  elements.fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFileSelection(e.target.files[0]);
  });

  ['dragenter', 'dragover'].forEach(eventName => {
    elements.fileDropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      elements.fileDropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    elements.fileDropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      elements.fileDropzone.classList.remove('drag-over');
    });
  });

  elements.fileDropzone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files.length) handleFileSelection(files[0]);
  });

  elements.btnRemoveFile.addEventListener('click', () => {
    state.currentFile = null;
    elements.fileInput.value = '';
    elements.filePreviewCard.classList.add('hidden');
    elements.fileDropzone.classList.remove('hidden');
    showToast('File removed', 'info');
  });

  // =========================================================================
  // IMAGE / SCREENSHOT DROPZONE & PREVIEW
  // =========================================================================
  function handleImageSelection(file) {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (.png, .jpg, .webp)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const base64Data = dataUrl.split(',')[1];

      const img = new Image();
      img.onload = () => {
        state.currentImage = {
          name: file.name,
          size: file.size,
          type: file.type,
          dataUrl: dataUrl,
          base64: base64Data,
          width: img.width,
          height: img.height
        };

        elements.imagePreviewImg.src = dataUrl;
        elements.previewImageName.textContent = file.name;
        elements.previewImageDimensions.textContent = `${img.width}x${img.height} • ${formatBytes(file.size)}`;

        elements.imageDropzone.classList.add('hidden');
        elements.imagePreviewCard.classList.remove('hidden');
        showToast(`Screenshot ready: ${file.name}`, 'success');
      };
      img.src = dataUrl;
    };

    reader.onerror = () => {
      showToast('Failed to load image preview', 'error');
    };

    reader.readAsDataURL(file);
  }

  elements.imageDropzone.addEventListener('click', () => elements.imageInput.click());
  elements.imageInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleImageSelection(e.target.files[0]);
  });

  ['dragenter', 'dragover'].forEach(eventName => {
    elements.imageDropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      elements.imageDropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    elements.imageDropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      elements.imageDropzone.classList.remove('drag-over');
    });
  });

  elements.imageDropzone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files.length) handleImageSelection(files[0]);
  });

  elements.btnRemoveImage.addEventListener('click', () => {
    state.currentImage = null;
    elements.imageInput.value = '';
    elements.imagePreviewImg.src = '';
    elements.imagePreviewCard.classList.add('hidden');
    elements.imageDropzone.classList.remove('hidden');
    showToast('Image removed', 'info');
  });

  // =========================================================================
  // PRESET CHIPS HANDLER
  // =========================================================================
  elements.presetChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const presetKey = chip.dataset.preset;
      const preset = PRESETS[presetKey];
      if (!preset) return;

      switchTab('text');
      elements.mainTextInput.value = preset.text;
      updateTextStats();
      showToast(`Applied Preset: "${preset.label}"`, 'info');
      elements.mainTextInput.focus();
    });
  });

  elements.tabBtnText.addEventListener('click', () => switchTab('text'));
  elements.tabBtnFile.addEventListener('click', () => switchTab('file'));
  elements.tabBtnImage.addEventListener('click', () => switchTab('image'));

  // =========================================================================
  // UNCONSTRAINED MULTI-STATEMENT DECOMPOSITION ENGINE
  // Breaks ANY number of sentences (2, 3, 5, 10+) into separate units
  // =========================================================================
  function decomposeInputIntoStatements(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];

    const text = rawText.trim();
    if (!text) return [];

    const abbrevs = [
      'e.g.', 'i.e.', 'etc.', 'vs.', 'Dr.', 'Prof.', 'Mr.', 'Mrs.', 'Ms.', 'Sr.', 'Jr.', 'ID #', 'No.', 'CS-', 'HTTP 502'
    ];
    let protectedText = text;
    abbrevs.forEach((abbr, idx) => {
      const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      protectedText = protectedText.replace(new RegExp(escaped, 'gi'), `__ABBR_${idx}__`);
    });

    protectedText = protectedText.replace(/(\d+)\.(\d+)/g, '$1__DEC__$2');

    const rawChunks = protectedText.split(/(?:[\r\n]+|(?<=[.!?])\s+|;\s*(?=[A-Z0-9]))/);

    const statements = [];
    for (let chunk of rawChunks) {
      if (!chunk) continue;

      chunk = chunk.replace(/__DEC__/g, '.');
      abbrevs.forEach((abbr, idx) => {
        chunk = chunk.replace(new RegExp(`__ABBR_${idx}__`, 'g'), abbr);
      });

      const cleaned = chunk.replace(/^(?:[\d]+[\.\)]|\-|\*|•)\s+/, '').trim();
      if (cleaned.length > 5) {
        statements.push(cleaned);
      }
    }

    if (statements.length <= 1) {
      const conjSplitRegex = /(?<=[.!?;])\s*(?=(?:Also|Additionally|Furthermore|On a minor note|On another note|By the way|Meanwhile|In addition)\b)/i;
      const conjParts = text.split(conjSplitRegex).map(s => s.trim()).filter(s => s.length > 8);
      if (conjParts.length > 1) {
        return conjParts;
      }
    }

    return statements.length > 0 ? statements : [text];
  }

  // =========================================================================
  // EXIGENCY & URGENCY DIMENSION DETECTOR
  // Recognizes: Exigency, Emergency/Crisis, Immediacy, Gravity, Priority, Haste, Imperative
  // =========================================================================
  function detectExigencyDimensions(text) {
    const matches = [];
    const textLower = text.toLowerCase();

    for (const dim of EXIGENCY_DIMENSIONS) {
      const foundWords = textLower.match(dim.regex);
      if (foundWords) {
        const uniqueWords = [...new Set(foundWords.map(w => w.trim()))];
        matches.push({
          category: dim.category,
          definition: dim.definition,
          severity: dim.severity,
          weight: dim.weight,
          words: uniqueWords
        });
      }
    }
    return matches;
  }

  // =========================================================================
  // HEURISTIC OFFLINE CLASSIFICATION ENGINE (ZERO-CRASH INTELLIGENCE)
  // =========================================================================
  function runHeuristicClassifier(rawText, sourceMode = 'Text') {
    const textLower = (rawText || '').toLowerCase();

    let scores = {
      [DOMAINS.TECHNICAL]: 0,
      [DOMAINS.ACCOUNTS]: 0,
      [DOMAINS.FACILITY]: 0,
      [DOMAINS.GRIEVANCE]: 0,
      [DOMAINS.ACADEMIC]: 0
    };

    const patterns = {
      [DOMAINS.TECHNICAL]: [
        /\b(?:502|500|503|504|404|403|400)\b/g,
        /\b(?:error|exception|stack trace|timeout|gateway|failover|latency|spike)\b/g,
        /\b(?:server|database|query|api|endpoint|dns|ssl|subnet|ip|wifi|switch|router|fiber|optic|datacenter|data center|sre|devops)\b/g,
        /\b(?:kernel|panic|segfault|crash|deployment|pipeline|git|patch|bug|lockout|authentication)\b/g
      ],
      [DOMAINS.ACCOUNTS]: [
        /\b(?:\$|usd|inr|eur|gbp|cad|aud)\s*\d+/g,
        /\b(?:payment|refund|charge|charged|billing|invoice|receipt|fee|ledger|reconciliation|stripe|razorpay|paypal|checkout|transaction|txn-\w+)\b/g,
        /\b(?:financial|deposit|balance|overdrawn|penalty|fine|remittance|dispute|payroll)\b/g
      ],
      [DOMAINS.FACILITY]: [
        /\b(?:cafeteria|mess|canteen|food|caterer|meal|dinner|lunch|breakfast|poisoning|sedimentation|cooler|filter|fountain|tap|light|bulb|hallway)\b/g,
        /\b(?:hostel|dorm|dormitory|room|bed|block [a-z]|dispenser|drinking water|plumbing|leak|toilet|washroom)\b/g,
        /\b(?:ac|air conditioning|hvac|fan|electricity|light bulb|pest|cleaning|sanitation|hygiene|repairs|carpentry|maintenance crew|chemical spill|burn hazard|lab\s*\d*)\b/g
      ],
      [DOMAINS.GRIEVANCE]: [
        /\b(?:harassment|ragging|intimidation|verbal|threat|assault|bully|bullying|discrimination|abusive|hostile)\b/g,
        /\b(?:complaint|redressal|grievance|inquiry|investigation|cell|disciplinary|unauthorized|misconduct|violation)\b/g,
        /\b(?:anonymity|confidential|whistleblower|report|victim|formal report)\b/g
      ],
      [DOMAINS.ACADEMIC]: [
        /\b(?:transcript|degree|diploma|graduation|audit|semester|prerequisite|waiver|syllabus|hod|dean|faculty|professor)\b/g,
        /\b(?:student id|enrollment|admissions|course|gpa|cgpa|credits|grade|exam|examination|hall ticket|attendance)\b/g,
        /\b(?:registration|curriculum|thesis|dissertation|academic affairs|clearance)\b/g
      ]
    };

    Object.keys(patterns).forEach(domain => {
      patterns[domain].forEach(regex => {
        const matches = textLower.match(regex);
        if (matches) {
          scores[domain] += matches.length * 3;
        }
      });
    });

    let topDomain = DOMAINS.TECHNICAL;
    let maxScore = -1;
    Object.entries(scores).forEach(([domain, score]) => {
      if (score > maxScore) {
        maxScore = score;
        topDomain = domain;
      }
    });

    if (maxScore === 0) {
      if (textLower.includes('money') || textLower.includes('pay') || textLower.includes('dollar') || textLower.includes('cost') || textLower.includes('fee')) {
        topDomain = DOMAINS.ACCOUNTS;
      } else if (textLower.includes('study') || textLower.includes('class') || textLower.includes('college') || textLower.includes('school') || textLower.includes('transcript')) {
        topDomain = DOMAINS.ACADEMIC;
      } else if (textLower.includes('clean') || textLower.includes('water') || textLower.includes('room') || textLower.includes('bed') || textLower.includes('light') || textLower.includes('filter') || textLower.includes('cafeteria')) {
        topDomain = DOMAINS.FACILITY;
      } else if (textLower.includes('bad') || textLower.includes('angry') || textLower.includes('action against')) {
        topDomain = DOMAINS.GRIEVANCE;
      } else {
        topDomain = DOMAINS.TECHNICAL;
      }
    }

    const exigencyMatches = detectExigencyDimensions(rawText);
    const hasCriticalExigency = exigencyMatches.some(m => m.severity === 'CRITICAL');
    const isMostImportant = hasCriticalExigency || /\b(?:urgent|accident|asap)\b/i.test(rawText);

    let urgency = 'Medium';
    let urgencyWeight = 2;

    if (isMostImportant) {
      urgency = 'Critical';
      urgencyWeight = 5;
    } else if (/\b(?:critical|emergency|immediately|poisoning|harassment|ragging|outage|severed|freeze|fatal|crashing)\b/i.test(rawText)) {
      urgency = 'Critical';
      urgencyWeight = 4;
    } else if (/\b(?:high priority|precedence|dispute|warning|failed|timeout|deadline|haste|rush|vital|crucial|essential)\b/i.test(rawText)) {
      urgency = 'High';
      urgencyWeight = 3;
    } else if (/\b(?:whenever convenient|minor note|by the way|whenever possible|routine|inquiry|routine question|next month|low priority|status)\b/i.test(rawText)) {
      urgency = 'Low';
      urgencyWeight = 1;
    }

    let sentiment = 'Neutral';
    if (/\b(?:furious|unacceptable|intimidation|harassment|poisoning|worst|severe|disgusted|accident|injury|burn)\b/i.test(rawText)) {
      sentiment = 'Angry / Distressed';
    } else if (/\b(?:failed|demanding|frustrated|error|broken|stuck|timeout|dispute|crash)\b/i.test(rawText)) {
      sentiment = 'Frustrated';
    } else if (/\b(?:please|kindly|requesting|query|waiver|verify|transcription|guidance|whenever convenient|routine question)\b/i.test(rawText)) {
      sentiment = 'Inquisitive';
    } else if (/\b(?:thank|resolved|appreciate|fixed)\b/i.test(rawText)) {
      sentiment = 'Appreciative';
    }

    const entities = [];

    exigencyMatches.forEach(em => {
      entities.push({
        type: 'Exigency Trigger',
        val: `${em.category}: "${em.words.join(', ')}"`
      });
    });

    const currencyMatches = rawText.match(/(?:\$|USD|INR|EUR)\s*[\d,.]+(?:\.\d{2})?/gi);
    if (currencyMatches) {
      currencyMatches.slice(0, 2).forEach(c => entities.push({ type: 'Currency', val: c.trim() }));
    }

    const errorMatches = rawText.match(/\b(?:HTTP\s*\d{3}|error\s*\d{3}|502 Bad Gateway|ERR_[A-Z_]+)\b/gi);
    if (errorMatches) {
      errorMatches.slice(0, 2).forEach(e => entities.push({ type: 'ErrorCode', val: e.trim() }));
    }

    const idMatches = rawText.match(/\b(?:TXN-[\w\d]+|ID\s*#?[\w\d-]+|#[\d]{4,8}|Block\s+[A-Z]|room\s+\d+|CS-\d{3}|floor\s+\d)\b/gi);
    if (idMatches) {
      idMatches.slice(0, 3).forEach(id => entities.push({ type: 'Identifier', val: id.trim() }));
    }

    const dateMatches = rawText.match(/\b(?:\d{1,2}:\d{2}\s*(?:AM|PM|UTC)?|Friday\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:AM|PM)?|Nov(?:ember)?\s+\d{1,2}|next month|Sundays?)\b/gi);
    if (dateMatches) {
      dateMatches.slice(0, 2).forEach(d => entities.push({ type: 'Timestamp', val: d.trim() }));
    }

    if (entities.length === 0) {
      entities.push({ type: 'Domain', val: topDomain.split('&')[0].trim() });
      entities.push({ type: 'Source', val: sourceMode.split(':')[0] });
    }

    let actionPlan = "";
    if (isMostImportant) {
      actionPlan = `🚨 FLAGGED AS MOST IMPORTANT: Critical exigency / crisis triggers detected. Fast-tracked for immediate incident dispatch to emergency responders and on-call lead.`;
    } else {
      switch (topDomain) {
        case DOMAINS.TECHNICAL:
          actionPlan = urgency === 'Critical'
            ? "Routed to L2 Network & Infrastructure Engineering with P1 escalation flag. Automated notification dispatched to on-call SRE."
            : "Routed to IT Systems & DevOps ticket queue. Ticket priority assigned to triage backlog.";
          break;
        case DOMAINS.ACCOUNTS:
          actionPlan = urgency === 'High'
            ? "Dispatched to Accounts Payable & Dispute Reconciliation desk. Ledger verification and audit reconciliation initiated."
            : "Routed to Financial Services helpdesk for routine billing balance review.";
          break;
        case DOMAINS.FACILITY:
          actionPlan = urgency === 'Low'
            ? "Logged into Campus Facilities routine maintenance backlog for scheduled service visit."
            : "Dispatched to Campus Facilities & Maintenance Supervisor for immediate on-site inspection and remedial action.";
          break;
        case DOMAINS.GRIEVANCE:
          actionPlan = "Securely routed to Institutional Anti-Harassment & Grievance Redressal Committee under confidential tier-1 protocol.";
          break;
        case DOMAINS.ACADEMIC:
          actionPlan = "Routed to Office of Academic Affairs & Dean of Students. Placed in priority verification queue for faculty countersignature.";
          break;
        default:
          actionPlan = "Routed to Central Institutional Helpdesk for manual review and department dispatch.";
      }
    }

    return {
      category: topDomain,
      urgency: urgency,
      urgencyWeight: urgencyWeight,
      isMostImportant: isMostImportant,
      exigencyMatches: exigencyMatches,
      sentiment: sentiment,
      entities: entities,
      actionPlan: actionPlan
    };
  }

  // =========================================================================
  // GEMINI LIVE LLM INFERENCE ENGINE (OPTIONAL VIA USER API KEY)
  // =========================================================================
  async function callGeminiClassifier(inputPayload) {
    const { text, imageBase64, imageType, sourceMode } = inputPayload;
    const apiKey = state.config.apiKey.trim();
    const model = state.config.model || 'gemini-2.5-flash';

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const systemInstruction = `
You are the AI Classifier Agent for an institutional ticketing & data routing system.
You MUST decompose the input into ALL distinct statements/sentences without any limit (can be 2, 3, 5, 8, 10 or more sentences).
Recognize Exigency, Emergency/Crisis, Immediacy, Gravity, Priority, Haste, and Imperative triggers (e.g. urgent, accident, asap, quick, emergency, crisis, severe).
Flag the most serious items as isMostImportant: true and Urgency: "Critical".

For each statement, classify into EXACTLY ONE of these 5 categories:
1. "Technical & Infrastructure"
2. "Accounts & Finance"
3. "Facility & Services"
4. "Grievance & Escalation"
5. "Academic & Admissions"

You MUST output ONLY a valid JSON object with this exact schema (no markdown formatting, no backticks, raw JSON only):
{
  "items": [
    {
      "segmentText": "The exact sentence or statement extracted",
      "category": "One of the 5 categories above",
      "urgency": "Critical" | "High" | "Medium" | "Low",
      "isMostImportant": true | false,
      "sentiment": "Frustrated" | "Neutral" | "Inquisitive" | "Angry" | "Distressed" | "Appreciative",
      "entities": [
        {"type": "ErrorCode|Currency|Identifier|Timestamp|Exigency Trigger|Keyword", "val": "string"}
      ],
      "actionPlan": "1-2 sentences of professional institutional routing recommendation"
    }
  ]
}
IMPORTANT: Sort the items array in descending order of urgency: Most Important / Critical first, then High, then Medium, then Low!
`;

    const parts = [];

    if (imageBase64 && imageType) {
      parts.push({
        inline_data: {
          mime_type: imageType,
          data: imageBase64
        }
      });
      parts.push({
        text: `Analyze this screenshot/document image. Perform OCR to read text, understand error codes/context, and decompose into all individual sentences sorted by urgency. Additional context note: ${text || 'None provided'}`
      });
    } else {
      parts.push({
        text: `Classify and sort all sentences by urgency in the following ticket/log text:\n\n"""\n${text}\n"""`
      });
    }

    const requestBody = {
      contents: [
        {
          role: "user",
          parts: parts
        }
      ],
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    };

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const msg = errData?.error?.message || `HTTP ${response.status} from Gemini API`;
      throw new Error(msg);
    }

    const data = await response.json();
    const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidate) throw new Error("Empty response from Gemini API");

    const cleanJsonStr = candidate.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleanJsonStr);

    const validCategories = Object.values(DOMAINS);
    let items = Array.isArray(parsed.items) ? parsed.items : [parsed];

    return items.map(item => {
      if (!validCategories.includes(item.category)) {
        item.category = validCategories.find(c => c.toLowerCase().includes((item.category || '').toLowerCase())) || DOMAINS.TECHNICAL;
      }
      item.urgencyWeight = item.isMostImportant ? 5 : (URGENCY_WEIGHTS[item.urgency] || 2);
      return item;
    });
  }

  // =========================================================================
  // CORE "CATEGORISE" ACTION CONTROLLER
  // Decomposes unlimited sentences & sorts them by urgency level
  // =========================================================================
  async function handleCategorise() {
    if (state.isScanning) return;

    let rawContent = "";
    let sourceMode = "Text";
    let imagePayload = null;

    if (state.activeTab === 'text') {
      rawContent = elements.mainTextInput.value.trim();
      sourceMode = "Raw Text";
      if (!rawContent) {
        showToast("Please enter or paste text, or select a preset chip above.", "error");
        elements.mainTextInput.focus();
        return;
      }
    } else if (state.activeTab === 'file') {
      if (!state.currentFile) {
        showToast("Please upload or drag a file first (.txt, .csv, .log).", "error");
        return;
      }
      rawContent = state.currentFile.textContent;
      sourceMode = `File: ${state.currentFile.name}`;
      if (!rawContent.trim()) {
        showToast("Uploaded file is empty.", "error");
        return;
      }
    } else if (state.activeTab === 'image') {
      if (!state.currentImage) {
        showToast("Please drop or upload an image screenshot first.", "error");
        return;
      }
      const userNote = elements.imageAnnotationInput.value.trim();
      rawContent = userNote ? `[Image: ${state.currentImage.name}] Note: ${userNote}` : `[Image Screenshot: ${state.currentImage.name}]`;
      sourceMode = `Image: ${state.currentImage.name}`;
      imagePayload = state.currentImage;
    }

    setScanningState(true);

    try {
      updateScannerStep("DECOMPOSING MULTI-SENTENCE STREAM...", "Parsing all clauses without limits", "25%");
      await new Promise(r => setTimeout(r, 220));

      updateScannerStep("SCANNING EXIGENCY & CRISIS VECTORS...", "Detecting urgency, accidents & immediacy", "60%");
      await new Promise(r => setTimeout(r, 200));

      let classifiedItems = [];
      let usedGemini = false;

      if (state.config.apiKey.trim()) {
        try {
          updateScannerStep("QUERYING GEMINI LLM...", `Routing via ${state.config.model}`, "85%");
          const geminiResults = await callGeminiClassifier({
            text: rawContent,
            imageBase64: imagePayload?.base64,
            imageType: imagePayload?.type,
            sourceMode: sourceMode
          });

          classifiedItems = geminiResults.map(res => ({
            segmentFocus: res.segmentText || rawContent,
            category: res.category,
            urgency: res.urgency || 'Medium',
            urgencyWeight: res.urgencyWeight || 2,
            isMostImportant: Boolean(res.isMostImportant),
            sentiment: res.sentiment || 'Neutral',
            entities: Array.isArray(res.entities) ? res.entities : [],
            actionPlan: res.actionPlan
          }));

          usedGemini = true;
        } catch (apiErr) {
          console.warn("Gemini Live Inference error, falling back to local heuristics engine:", apiErr);
          showToast(`Gemini API: ${apiErr.message}. Switched to offline neural engine.`, "error");
        }
      }

      if (classifiedItems.length === 0) {
        const statements = decomposeInputIntoStatements(rawContent);

        classifiedItems = statements.map(stmt => {
          const res = runHeuristicClassifier(stmt, sourceMode);
          return {
            segmentFocus: stmt,
            category: res.category,
            urgency: res.urgency,
            urgencyWeight: res.urgencyWeight,
            isMostImportant: res.isMostImportant,
            sentiment: res.sentiment,
            entities: res.entities,
            actionPlan: res.actionPlan
          };
        });
      }

      classifiedItems.sort((a, b) => b.urgencyWeight - a.urgencyWeight);

      updateScannerStep("FINALIZING PRIORITY QUEUES...", "Elevating Most Important items to P1", "100%");
      await new Promise(r => setTimeout(r, 160));

      const totalSegments = classifiedItems.length;
      const isMultiSegment = totalSegments > 1;

      const newRecords = classifiedItems.map((item, index) => {
        const priorityRank = index + 1;
        const recordId = 'REC-' + Math.random().toString(36).substr(2, 9).toUpperCase();

        return {
          id: recordId,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          sourceMode: sourceMode,
          segmentFocus: item.segmentFocus,
          parentSnippet: rawContent.slice(0, 160) + (rawContent.length > 160 ? '...' : ''),
          fullText: rawContent,
          isMultiSegment: isMultiSegment,
          totalSegments: totalSegments,
          priorityRank: priorityRank,
          category: item.category,
          urgency: item.urgency,
          urgencyWeight: item.urgencyWeight,
          isMostImportant: item.isMostImportant,
          sentiment: item.sentiment,
          entities: item.entities,
          actionPlan: item.actionPlan,
          usedGemini: usedGemini,
          rawPayload: {
            ticket_id: recordId,
            priority_rank: priorityRank,
            is_most_important: item.isMostImportant,
            urgency_level: item.urgency,
            assigned_domain: item.category,
            detected_sentiment: item.sentiment,
            statement_focus: item.segmentFocus,
            multi_segment_input: isMultiSegment,
            total_segments_sorted: totalSegments,
            entities_extracted: item.entities,
            automated_action_plan: item.actionPlan,
            timestamp_iso: new Date().toISOString(),
            inference_engine: usedGemini ? `Google Gemini (${state.config.model})` : 'Neural Heuristics v2.4 (Exigency & Multi-Sentence Sorter)'
          }
        };
      });

      state.records.unshift(...newRecords);
      renderDashboard();
      updateStats();

      const mostImportantCount = newRecords.filter(r => r.isMostImportant).length;
      if (isMultiSegment) {
        const alertNote = mostImportantCount > 0 ? ` [${mostImportantCount} FLAGGED MOST IMPORTANT]` : '';
        showToast(
          `Decomposed & sorted ${totalSegments} sentences${alertNote}: Priority #1 [${newRecords[0].category}] (${newRecords[0].urgency})`,
          'success',
          4500
        );
      } else {
        const alertNote = newRecords[0].isMostImportant ? ' [FLAGGED MOST IMPORTANT]' : '';
        showToast(`Categorised: [${newRecords[0].category}] • Urgency: ${newRecords[0].urgency}${alertNote}`, 'success');
      }

      elements.outputSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (err) {
      console.error(err);
      showToast(`Classification Error: ${err.message}`, 'error');
    } finally {
      setScanningState(false);
    }
  }

  function setScanningState(isScanning) {
    state.isScanning = isScanning;
    elements.btnCategorise.disabled = isScanning;

    if (isScanning) {
      elements.scanLoader.classList.remove('hidden');
      elements.agentBadge.classList.add('badge-busy');
      elements.agentBadgeText.innerHTML = `AI Classifier Agent <strong class="neon-status">[Analyzing Exigency & Sorting...]</strong>`;
    } else {
      elements.scanLoader.classList.add('hidden');
      elements.agentBadge.classList.remove('badge-busy');
      const liveStr = state.config.apiKey.trim() ? '[Gemini Live Ready]' : '[Ready]';
      elements.agentBadgeText.innerHTML = `AI Classifier Agent <strong class="neon-status">${liveStr}</strong>`;
    }
  }

  function updateScannerStep(title, sub, pct) {
    elements.scannerStepTitle.textContent = title;
    elements.scannerStepSub.textContent = sub;
    elements.scannerProgressVal.textContent = pct;
  }

  // =========================================================================
  // DASHBOARD RENDERING & FILTERING
  // =========================================================================
  function renderDashboard() {
    let filtered = state.records.filter(item => {
      const matchDomain = state.filterDomain === 'ALL' || item.category === state.filterDomain;
      
      let matchUrgency = true;
      if (state.filterUrgency === 'MOST_IMPORTANT') {
        matchUrgency = Boolean(item.isMostImportant);
      } else if (state.filterUrgency !== 'ALL') {
        matchUrgency = item.urgency.toLowerCase() === state.filterUrgency.toLowerCase();
      }
      
      let matchSearch = true;
      if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase();
        const entityStr = item.entities.map(e => typeof e === 'object' ? `${e.type} ${e.val}` : String(e)).join(' ').toLowerCase();
        const textStr = `${item.segmentFocus} ${item.fullText} ${item.category} ${item.actionPlan} ${item.sentiment}`.toLowerCase();
        matchSearch = textStr.includes(q) || entityStr.includes(q);
      }

      return matchDomain && matchUrgency && matchSearch;
    });

    if (state.sortOrder === 'urgency-desc') {
      filtered.sort((a, b) => (b.urgencyWeight || 2) - (a.urgencyWeight || 2));
    } else if (state.sortOrder === 'urgency-asc') {
      filtered.sort((a, b) => (a.urgencyWeight || 2) - (b.urgencyWeight || 2));
    } else if (state.sortOrder === 'domain') {
      filtered.sort((a, b) => a.category.localeCompare(b.category));
    }

    elements.resultsCountTag.textContent = `${filtered.length} of ${state.records.length} items`;

    if (filtered.length === 0) {
      elements.emptyStateCard.classList.remove('hidden');
      if (state.records.length > 0) {
        elements.emptyStateCard.querySelector('.empty-title').textContent = 'No Matching Records Found';
        elements.emptyStateCard.querySelector('.empty-desc').textContent = 'Adjust your search query or domain/urgency filters to view existing classified records.';
      } else {
        elements.emptyStateCard.querySelector('.empty-title').textContent = 'Awaiting Multi-Modal Input';
        elements.emptyStateCard.querySelector('.empty-desc').innerHTML = 'Type or paste a ticket, upload a document or screenshot, or click one of the quick presets above and press <strong class="neon-text-green">"Categorise"</strong> to trigger the classification neural agent.';
      }
      elements.resultsListContainer.innerHTML = '';
      elements.resultsListContainer.appendChild(elements.emptyStateCard);
      return;
    }

    elements.emptyStateCard.classList.add('hidden');
    elements.resultsListContainer.innerHTML = '';

    filtered.forEach(item => {
      const cardEl = createClassifiedCardElement(item);
      elements.resultsListContainer.appendChild(cardEl);
    });
  }

  function createClassifiedCardElement(item) {
    const theme = DOMAIN_THEMES[item.category] || DOMAIN_THEMES[DOMAINS.TECHNICAL];

    let rankBadgeClass = 'rank-badge-medium';
    let rankIcon = '■';
    let rankText = `Priority #${item.priorityRank} • ${item.urgency}`;

    if (item.isMostImportant) {
      rankBadgeClass = 'rank-badge-critical';
      rankIcon = '🚨';
      rankText = `Priority #${item.priorityRank} • MOST IMPORTANT`;
    } else if (item.urgency === 'Critical') {
      rankBadgeClass = 'rank-badge-critical';
      rankIcon = '⚡';
    } else if (item.urgency === 'High') {
      rankBadgeClass = 'rank-badge-high';
      rankIcon = '▲';
    } else if (item.urgency === 'Low') {
      rankBadgeClass = 'rank-badge-low';
      rankIcon = '▼';
    }

    let urgencyClass = 'urgency-medium';
    if (item.urgency === 'Critical') urgencyClass = 'urgency-critical';
    else if (item.urgency === 'High') urgencyClass = 'urgency-high';
    else if (item.urgency === 'Low') urgencyClass = 'urgency-low';

    const card = document.createElement('article');
    card.className = item.isMostImportant ? 'classified-card card-most-important' : 'classified-card';
    card.dataset.id = item.id;

    const entitiesHtml = item.entities.map(e => {
      const val = typeof e === 'object' ? e.val : e;
      const type = typeof e === 'object' ? e.type : 'Entity';
      const isExigency = type === 'Exigency Trigger';
      const pillClass = isExigency ? 'exigency-trigger-chip' : 'entity-pill';

      return `
        <span class="${pillClass}" title="Extracted ${escapeHtml(type)}">
          <span class="entity-type">${escapeHtml(type)}:</span>
          <strong>${escapeHtml(val)}</strong>
        </span>
      `;
    }).join('');

    const jsonString = JSON.stringify(item.rawPayload, null, 2);

    card.innerHTML = `
      <div class="card-accent-border ${theme.accentClass}"></div>

      ${item.isMostImportant ? `
        <div class="most-important-flag-banner">
          <span class="pulse-alert-dot"></span>
          <span>🚨 FLAGGED AS MOST IMPORTANT &bull; CRITICAL EXIGENCY / CRISIS DETECTED</span>
        </div>
      ` : ''}

      <!-- Item Card Header -->
      <div class="item-card-header">
        <div class="header-left-cluster">
          <div class="assigned-category-badge ${theme.tagClass}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            </svg>
            <span>[${escapeHtml(item.category)}]</span>
          </div>

          <span class="source-mode-badge">${escapeHtml(item.sourceMode)}</span>
          <span class="timestamp-badge">${escapeHtml(item.timestamp)}</span>
          ${item.usedGemini ? '<span class="version-tag" style="background: rgba(0, 255, 102, 0.1); color: var(--neon-green); border-color: rgba(0, 255, 102, 0.3);">Gemini Live</span>' : ''}
        </div>

        <div class="priority-rank-box">
          <div class="priority-rank-badge ${rankBadgeClass}">
            <span class="rank-icon">${rankIcon}</span>
            <span>${escapeHtml(rankText)}</span>
          </div>
          ${item.isMultiSegment ? `<span class="segment-pill-tag">Issue ${item.priorityRank} of ${item.totalSegments}</span>` : ''}
        </div>
      </div>

      <!-- Statement Focus Box -->
      <div class="statement-focus-box">
        <div class="statement-label">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>Classified Statement Focus:</span>
        </div>
        <div class="statement-text">"${escapeHtml(item.segmentFocus)}"</div>
        ${item.isMultiSegment ? `<div class="parent-context-snippet">Decomposed from multi-statement ticket: "${escapeHtml(item.parentSnippet)}"</div>` : ''}
      </div>

      <!-- Sentiment & Urgency Badges -->
      <div class="meta-badges-row">
        <div class="urgency-badge ${urgencyClass}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
          <span>Urgency: ${escapeHtml(item.urgency)}</span>
        </div>

        <div class="sentiment-badge">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M8 14s1.5 2 4 2 4-2 4-2"></path>
            <line x1="9" y1="9" x2="9.01" y2="9"></line>
            <line x1="15" y1="9" x2="15.01" y2="9"></line>
          </svg>
          <span>Sentiment: ${escapeHtml(item.sentiment)}</span>
        </div>

        ${item.isMostImportant ? `<span class="version-tag" style="background: rgba(255, 51, 102, 0.15); color: var(--neon-red); border-color: rgba(255, 51, 102, 0.4);">High Exigency Flag</span>` : ''}
      </div>

      <!-- Key Entities & Exigency Triggers Extracted -->
      <div class="entities-section">
        <div class="entities-label">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
          <span>Extracted Entities & Exigency Triggers:</span>
        </div>
        <div class="entity-chips-flow">
          ${entitiesHtml || '<span class="entity-pill" style="color: var(--text-dim)">None detected</span>'}
        </div>
      </div>

      <!-- Auto Action Plan -->
      <div class="action-plan-box">
        <div class="action-plan-header">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
          </svg>
          <span>Auto Action Plan & Department Routing:</span>
        </div>
        <div class="action-plan-text">${escapeHtml(item.actionPlan)}</div>
      </div>

      <!-- Raw JSON Toggle -->
      <div class="json-toggle-wrap">
        <button type="button" class="btn-toggle-json">
          <svg class="json-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
          <span>View Raw JSON Payload</span>
        </button>

        <div class="json-collapsible-content">
          <div class="json-header-bar">
            <span class="json-schema-tag">SCHEMA: CLASSIFIER_INFERENCE_V2</span>
            <button type="button" class="btn-copy-json" title="Copy raw JSON">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              Copy JSON
            </button>
          </div>
          <pre class="json-code-block"><code>${escapeHtml(jsonString)}</code></pre>
        </div>
      </div>

      <!-- Card Bottom Actions -->
      <div class="card-bottom-actions">
        <button type="button" class="btn-card-action btn-copy-plan" title="Copy action plan to clipboard">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          Copy Plan
        </button>
        <button type="button" class="btn-card-action btn-delete" title="Delete record">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          Remove
        </button>
      </div>
    `;

    const btnToggleJson = card.querySelector('.btn-toggle-json');
    const jsonContent = card.querySelector('.json-collapsible-content');
    btnToggleJson.addEventListener('click', () => {
      const isOpening = !jsonContent.classList.contains('open');
      jsonContent.classList.toggle('open', isOpening);
      btnToggleJson.classList.toggle('expanded', isOpening);
      btnToggleJson.querySelector('span').textContent = isOpening ? 'Hide Raw JSON Payload' : 'View Raw JSON Payload';
    });

    const btnCopyJson = card.querySelector('.btn-copy-json');
    btnCopyJson.addEventListener('click', () => {
      navigator.clipboard.writeText(jsonString).then(() => {
        showToast('JSON payload copied to clipboard', 'info');
      });
    });

    const btnCopyPlan = card.querySelector('.btn-copy-plan');
    btnCopyPlan.addEventListener('click', () => {
      navigator.clipboard.writeText(item.actionPlan).then(() => {
        showToast('Action Plan copied to clipboard', 'info');
      });
    });

    const btnDelete = card.querySelector('.btn-delete');
    btnDelete.addEventListener('click', () => {
      state.records = state.records.filter(r => r.id !== item.id);
      renderDashboard();
      updateStats();
      showToast('Record removed', 'info');
    });

    return card;
  }

  // =========================================================================
  // STATS COUNTERS
  // =========================================================================
  function updateStats() {
    const total = state.records.length;
    elements.statProcessedCount.textContent = total;

    if (total === 0) {
      elements.statSortMode.textContent = 'Active (P1→P4)';
      elements.statEscalationsCount.textContent = '0';
      return;
    }

    const mostImportantCount = state.records.filter(r => r.isMostImportant).length;
    elements.statSortMode.textContent = mostImportantCount > 0 ? `${mostImportantCount} Most Important` : 'P1→P4 (Urgent)';

    const escalations = state.records.filter(r => r.urgency === 'Critical' || r.urgency === 'High' || r.isMostImportant).length;
    elements.statEscalationsCount.textContent = escalations;
  }

  // =========================================================================
  // FILTERING & SEARCH EVENTS
  // =========================================================================
  elements.categoryFilter.addEventListener('change', (e) => {
    state.filterDomain = e.target.value;
    renderDashboard();
  });

  elements.urgencyFilter.addEventListener('change', (e) => {
    state.filterUrgency = e.target.value;
    renderDashboard();
  });

  elements.sortOrderSelect.addEventListener('change', (e) => {
    state.sortOrder = e.target.value;
    renderDashboard();
    updateStats();
  });

  elements.searchFilterInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim();
    renderDashboard();
  });

  elements.btnClearHistory.addEventListener('click', () => {
    if (state.records.length === 0) return;
    if (confirm('Clear all classified records from the dashboard?')) {
      state.records = [];
      renderDashboard();
      updateStats();
      showToast('Dashboard cleared', 'info');
    }
  });

  // =========================================================================
  // EXPORT (CSV & JSON)
  // =========================================================================
  function downloadFile(content, fileName, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  elements.btnExportCSV.addEventListener('click', () => {
    if (state.records.length === 0) {
      showToast('No records available to export', 'error');
      return;
    }

    const headers = ['ID', 'Priority_Rank', 'Most_Important_Flag', 'Urgency', 'Domain', 'Sentiment', 'Statement_Focus', 'Entities_and_Exigency_Triggers', 'Action_Plan', 'Source', 'Timestamp'];
    const rows = state.records.map(r => {
      const entityStr = r.entities.map(e => typeof e === 'object' ? `${e.type}:${e.val}` : e).join('; ');
      return [
        r.id,
        r.priorityRank,
        r.isMostImportant ? 'YES' : 'NO',
        r.urgency,
        `"${(r.category || '').replace(/"/g, '""')}"`,
        r.sentiment,
        `"${(r.segmentFocus || '').replace(/"/g, '""')}"`,
        `"${entityStr.replace(/"/g, '""')}"`,
        `"${(r.actionPlan || '').replace(/"/g, '""')}"`,
        `"${(r.sourceMode || '').replace(/"/g, '""')}"`,
        r.timestamp
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const filename = `AI_Classification_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    downloadFile(csvContent, filename, 'text/csv;charset=utf-8;');
    showToast(`Exported ${state.records.length} records to CSV`, 'success');
  });

  elements.btnExportJSON.addEventListener('click', () => {
    if (state.records.length === 0) {
      showToast('No records available to export', 'error');
      return;
    }

    const exportPayload = {
      exported_at: new Date().toISOString(),
      system: "AI Info Classifier v2.4 (Exigency Recognized & Unlimited Multi-Sentence Sorter)",
      total_records: state.records.length,
      records: state.records.map(r => r.rawPayload)
    };

    const jsonContent = JSON.stringify(exportPayload, null, 2);
    const filename = `AI_Classification_Export_${new Date().toISOString().slice(0, 10)}.json`;
    downloadFile(jsonContent, filename, 'application/json');
    showToast(`Exported ${state.records.length} records to JSON`, 'success');
  });

  // =========================================================================
  // SETTINGS MODAL & GEMINI CONFIG
  // =========================================================================
  function updateKeyIndicator() {
    const hasKey = Boolean(state.config.apiKey.trim());
    elements.keyActiveIndicator.classList.toggle('active', hasKey);
    const liveStr = hasKey ? '[Gemini Live Ready]' : '[Ready]';
    elements.agentBadgeText.innerHTML = `AI Classifier Agent <strong class="neon-status">${liveStr}</strong>`;
  }

  elements.btnOpenSettings.addEventListener('click', () => {
    elements.geminiApiKeyInput.value = state.config.apiKey;
    elements.geminiModelSelect.value = state.config.model;
    elements.settingsModalBackdrop.classList.remove('hidden');
  });

  elements.btnCloseSettings.addEventListener('click', () => {
    elements.settingsModalBackdrop.classList.add('hidden');
  });

  elements.btnCancelSettings.addEventListener('click', () => {
    elements.settingsModalBackdrop.classList.add('hidden');
  });

  elements.btnSaveSettings.addEventListener('click', () => {
    state.config.apiKey = elements.geminiApiKeyInput.value.trim();
    state.config.model = elements.geminiModelSelect.value;
    localStorage.setItem('aic_gemini_key', state.config.apiKey);
    localStorage.setItem('aic_gemini_model', state.config.model);
    updateKeyIndicator();
    elements.settingsModalBackdrop.classList.add('hidden');
    showToast('Classifier preferences saved', 'success');
  });

  elements.btnToggleApiKeyVisibility.addEventListener('click', () => {
    const currentType = elements.geminiApiKeyInput.type;
    elements.geminiApiKeyInput.type = currentType === 'password' ? 'text' : 'password';
  });

  elements.btnTestApiKey.addEventListener('click', async () => {
    const testKey = elements.geminiApiKeyInput.value.trim();
    if (!testKey) {
      showToast('Enter an API key first to test connection', 'error');
      return;
    }

    elements.btnTestApiKey.textContent = 'Testing...';
    elements.btnTestApiKey.disabled = true;

    try {
      const model = elements.geminiModelSelect.value;
      const testUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${testKey}`;
      const res = await fetch(testUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "Respond with 'ONLINE'" }] }]
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || `Status ${res.status}`);
      }

      showToast('Gemini API Connection Verified! Model ready.', 'success');
    } catch (e) {
      showToast(`Connection Test Failed: ${e.message}`, 'error');
    } finally {
      elements.btnTestApiKey.textContent = 'Test Connection';
      elements.btnTestApiKey.disabled = false;
    }
  });

  elements.settingsModalBackdrop.addEventListener('click', (e) => {
    if (e.target === elements.settingsModalBackdrop) {
      elements.settingsModalBackdrop.classList.add('hidden');
    }
  });

  // =========================================================================
  // INIT
  // =========================================================================
  elements.btnCategorise.addEventListener('click', handleCategorise);
  updateTextStats();
  updateKeyIndicator();
  renderDashboard();

  if (!elements.mainTextInput.value.trim()) {
    elements.mainTextInput.value = PRESETS.exigency_multi.text;
    updateTextStats();
  }

})();