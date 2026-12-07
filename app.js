(() => {
  'use strict';

  // ==================== STORAGE KEYS & SCHEMAS ====================
  const STORAGE_KEYS = {
    SAMPLES: 'lineqa_samples_v2',
    DRAFT: 'lineqa_active_draft_v2',
    LAST_BATCH: 'lineqa_last_batch_v2',
    TIMER: 'lineqa_timer_v1',
    THEME: 'lineqa_theme_v1'
  };

  const DEFAULT_DURATION_MS = 4 * 60 * 60 * 1000; // 4 hours
  const RING_CIRCUMFERENCE = 2 * Math.PI * 96;

  const SAMPLE_TYPES = {
    energy: {
      label: 'Energy',
      fields: [
        { key: 'density', inputName: 'energy_density', label: 'Density', unit: 'g/cm³' },
        { key: 'co2', inputName: 'energy_co2', label: 'CO₂ Conc.', unit: 'vol.' },
        { key: 'o2', inputName: 'energy_o2', label: 'O₂', unit: 'ppm' },
        { key: 'brix', inputName: 'energy_brix', label: 'Brix', unit: '°Bx' },
        { key: 'ph', inputName: 'energy_ph', label: 'pH', unit: '' },
        { key: 'totalAcidity', inputName: 'energy_totalAcidity', label: 'Total Acidity', unit: 'g/L' }
      ]
    },
    alcohol: {
      label: 'Alcohol',
      fields: [
        { key: 'density', inputName: 'alcohol_density', label: 'Density', unit: 'g/cm³' },
        { key: 'co2', inputName: 'alcohol_co2', label: 'CO₂', unit: 'vol.' },
        { key: 'o2', inputName: 'alcohol_o2', label: 'O₂', unit: 'ppm' },
        { key: 'sg', inputName: 'alcohol_sg', label: 'Specific Gravity', unit: 'SG' },
        { key: 'refractiveIndex', inputName: 'alcohol_refractiveIndex', label: 'Refractive Index', unit: 'nD' },
        { key: 'colour', inputName: 'alcohol_colour', label: 'Colour', unit: 'nm' },
        { key: 'acidity', inputName: 'alcohol_acidity', label: 'Alcohol Acidity', unit: 'g/L' }
      ]
    },
    ccp: {
      label: 'CCP',
      groups: [
        {
          title: 'Air Rinser',
          keys: ['leftPressure', 'rightPressure', 'leftFlow', 'rightFlow']
        },
        {
          title: 'Warmer',
          keys: ['temperature', 'dewPoint', 'ph', 'freeChlorine']
        }
      ],
      fields: [
        { key: 'leftPressure', inputName: 'ccp_leftPressure', label: 'Left Pressure', unit: 'bar' },
        { key: 'rightPressure', inputName: 'ccp_rightPressure', label: 'Right Pressure', unit: 'bar' },
        { key: 'leftFlow', inputName: 'ccp_leftFlow', label: 'Left Flow Meter', unit: 'L/min' },
        { key: 'rightFlow', inputName: 'ccp_rightFlow', label: 'Right Flow Meter', unit: 'L/min' },
        { key: 'temperature', inputName: 'ccp_temperature', label: 'Temperature', unit: '°C' },
        { key: 'dewPoint', inputName: 'ccp_dewPoint', label: 'Dew Point', unit: '°C' },
        { key: 'ph', inputName: 'ccp_ph', label: 'Warmer pH', unit: '' },
        { key: 'freeChlorine', inputName: 'ccp_freeChlorine', label: 'Free Chlorine', unit: 'ppm' }
      ]
    }
  };

  // ==================== STATE ====================
  let samples = loadJSON(STORAGE_KEYS.SAMPLES, []);
  let activeFilter = 'all';
  let searchQuery = '';
  let toastTimeoutId = null;
  let timerIntervalId = null;
  let clockIntervalId = null;
  let audioCtx = null;

  // Active editor session state
  let editorState = {
    open: false,
    editingId: null,
    timestamp: null,
    type: null, // 'energy' | 'alcohol' | 'ccp'
    qaStatus: 'Pass'
  };

  let timerState = loadJSON(STORAGE_KEYS.TIMER, {
    status: 'idle',
    durationMs: DEFAULT_DURATION_MS,
    remainingMs: DEFAULT_DURATION_MS,
    targetEpoch: null,
    startEpoch: null,
    label: '',
    soundEnabled: true,
    bannerDismissed: false,
    alertFired: false
  });

  // ==================== HELPERS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      showToast('Device storage full — export and clear old logs');
    }
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function pad2(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, '0');
  }

  function formatDuration(ms) {
    const absSec = Math.floor(Math.abs(ms) / 1000);
    const hrs = Math.floor(absSec / 3600);
    const mins = Math.floor((absSec % 3600) / 60);
    const secs = absSec % 60;
    return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
  }

  function formatClock(date) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function formatDateISO(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatStampPretty(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${days[d.getDay()]} ${pad2(d.getDate())} ${months[d.getMonth()]} • ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function isSameLocalDay(isoA, dateB) {
    const a = new Date(isoA);
    return (
      a.getFullYear() === dateB.getFullYear() &&
      a.getMonth() === dateB.getMonth() &&
      a.getDate() === dateB.getDate()
    );
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `smp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  // ==================== THEME ====================
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
    applyTheme(saved);
    $('#themeToggle').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem(STORAGE_KEYS.THEME, next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const sun = $('#themeIconSun');
    const moon = $('#themeIconMoon');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (theme === 'dark') {
      sun.classList.remove('hidden');
      moon.classList.add('hidden');
      if (metaTheme) metaTheme.setAttribute('content', '#0f172a');
    } else {
      sun.classList.add('hidden');
      moon.classList.remove('hidden');
      if (metaTheme) metaTheme.setAttribute('content', '#ffffff');
    }
  }

  // ==================== OFFLINE & SERVICE WORKER ====================
  function initOfflineSupport() {
    const updateStatus = () => {
      const pill = $('#offlineBadge');
      const text = $('#offlineBadgeText');
      if (navigator.onLine) {
        pill.classList.remove('is-offline');
        text.textContent = 'Offline Ready';
      } else {
        pill.classList.add('is-offline');
        text.textContent = 'Offline Mode';
      }
    };
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    updateStatus();

    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore in restricted environments
      });
    }
  }

  // ==================== 3-TAB NAVIGATION ====================
  function switchTab(tabName) {
    $$('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    $$('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const main = $('.app-main');
    if (main) main.scrollTop = 0;
  }

  function initNavigation() {
    $$('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    $('#headerTimerPill').addEventListener('click', () => switchTab('timer'));
  }

  // ==================== TAB 1: NEW SAMPLE WORKFLOW ====================
  function updateLiveClock() {
    const now = new Date();
    const el = $('#liveClockSub');
    if (el) el.textContent = `${formatStampPretty(now.toISOString())} • Offline Ready`;
  }

  function saveDraft() {
    if (!editorState.open) {
      localStorage.removeItem(STORAGE_KEYS.DRAFT);
      return;
    }
    const form = $('#sampleForm');
    const formValues = {};
    Array.from(form.elements).forEach((el) => {
      if (el.name) formValues[el.name] = el.value;
    });
    saveJSON(STORAGE_KEYS.DRAFT, {
      ...editorState,
      formValues
    });
  }

  function clearDraft() {
    localStorage.removeItem(STORAGE_KEYS.DRAFT);
  }

  function setQaStatus(status) {
    editorState.qaStatus = status || 'Pass';
    $$('.qa-pill[data-qa-status]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.qaStatus === editorState.qaStatus);
    });
  }

  function selectSampleType(typeKey) {
    editorState.type = typeKey;
    $$('.type-card[data-sample-type]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.sampleType === typeKey);
    });

    const form = $('#sampleForm');
    const prompt = $('#categoryPrompt');
    const dock = $('#categoryDock');

    if (!typeKey) {
      form.classList.add('hidden');
      prompt.classList.remove('hidden');
      dock.classList.remove('compact');
      $$('.type-fields').forEach((el) => el.classList.add('hidden'));
      return;
    }

    prompt.classList.add('hidden');
    dock.classList.add('compact');
    form.classList.remove('hidden');
    $$('.type-fields').forEach((el) => {
      el.classList.toggle('hidden', el.id !== `fields-${typeKey}`);
    });
    $('.app-main').scrollTop = 0;
    saveDraft();
  }

  function openNewSample() {
    const form = $('#sampleForm');
    form.reset();

    editorState = {
      open: true,
      editingId: null,
      timestamp: new Date().toISOString(),
      type: null,
      qaStatus: 'Pass'
    };

    // Remember last Batch / Product name so user doesn't retype all shift
    const lastBatch = localStorage.getItem(STORAGE_KEYS.LAST_BATCH) || '';
    const batchInput = $('#meta-batch');
    if (batchInput) batchInput.value = lastBatch;

    $('#restartTimerOnSave').checked = false;
    $('#editingNotice').classList.add('hidden');
    $('#saveSampleBtnText').textContent = 'Save Sample';
    $('#sampleStampText').textContent = formatStampPretty(editorState.timestamp);

    setQaStatus('Pass');
    selectSampleType(null);

    $('#sampleHomeView').classList.add('hidden');
    $('#sampleEditorView').classList.remove('hidden');
    saveDraft();
    $('.app-main').scrollTop = 0;
  }

  function openEditSample(sample) {
    const form = $('#sampleForm');
    form.reset();

    editorState = {
      open: true,
      editingId: sample.id,
      timestamp: sample.timestamp,
      type: sample.type,
      qaStatus: sample.qaStatus || 'Pass'
    };

    $('#meta-batch').value = sample.batch || '';
    $('#sample-notes').value = sample.notes || '';
    $('#restartTimerOnSave').checked = false;

    const schema = SAMPLE_TYPES[sample.type];
    if (schema) {
      schema.fields.forEach((f) => {
        const input = form.elements.namedItem(f.inputName);
        if (input && sample.values && sample.values[f.key] !== undefined) {
          input.value = sample.values[f.key];
        }
      });
    }

    $('#editingNotice').classList.remove('hidden');
    $('#saveSampleBtnText').textContent = 'Update Sample';
    $('#sampleStampText').textContent = formatStampPretty(editorState.timestamp);
    setQaStatus(editorState.qaStatus);
    selectSampleType(sample.type);

    $('#sampleHomeView').classList.add('hidden');
    $('#sampleEditorView').classList.remove('hidden');
    switchTab('sample');
    saveDraft();
  }

  function closeSampleEditor() {
    editorState.open = false;
    editorState.editingId = null;
    clearDraft();
    $('#sampleEditorView').classList.add('hidden');
    $('#sampleHomeView').classList.remove('hidden');
    renderAllViews();
  }

  function restoreDraftIfPresent() {
    const draft = loadJSON(STORAGE_KEYS.DRAFT, null);
    if (!draft || !draft.open) return;

    const form = $('#sampleForm');
    form.reset();
    editorState = {
      open: true,
      editingId: draft.editingId || null,
      timestamp: draft.timestamp || new Date().toISOString(),
      type: draft.type || null,
      qaStatus: draft.qaStatus || 'Pass'
    };

    if (draft.formValues) {
      Object.entries(draft.formValues).forEach(([name, val]) => {
        const input = form.elements.namedItem(name);
        if (input && typeof val === 'string') input.value = val;
      });
    }

    $('#editingNotice').classList.toggle('hidden', !editorState.editingId);
    $('#saveSampleBtnText').textContent = editorState.editingId ? 'Update Sample' : 'Save Sample';
    $('#sampleStampText').textContent = formatStampPretty(editorState.timestamp);
    setQaStatus(editorState.qaStatus);
    selectSampleType(editorState.type);

    $('#sampleHomeView').classList.add('hidden');
    $('#sampleEditorView').classList.remove('hidden');
  }

  function handleSampleSubmit(e) {
    e.preventDefault();
    if (!editorState.type || !SAMPLE_TYPES[editorState.type]) {
      showToast('Select Energy, Alcohol, or CCP first');
      return;
    }

    const form = $('#sampleForm');
    const schema = SAMPLE_TYPES[editorState.type];
    const values = {};
    let filledCount = 0;

    schema.fields.forEach((f) => {
      const input = form.elements.namedItem(f.inputName);
      const val = input ? input.value.trim() : '';
      if (val !== '') {
        values[f.key] = val;
        filledCount += 1;
      }
    });

    const batch = ($('#meta-batch').value || '').trim();
    const notes = ($('#sample-notes').value || '').trim();

    if (filledCount === 0 && !notes) {
      showToast('Enter at least one reading or a note');
      return;
    }

    // Remember batch/product name for next sample (or clear if emptied)
    localStorage.setItem(STORAGE_KEYS.LAST_BATCH, batch);

    const record = {
      id: editorState.editingId || generateId(),
      type: editorState.type,
      timestamp: editorState.timestamp || new Date().toISOString(),
      batch,
      qaStatus: editorState.qaStatus || 'Pass',
      notes,
      values
    };

    if (editorState.editingId) {
      const idx = samples.findIndex((s) => s.id === editorState.editingId);
      if (idx >= 0) {
        samples[idx] = record;
      } else {
        samples.unshift(record);
      }
    } else {
      samples.unshift(record);
    }

    samples.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    saveJSON(STORAGE_KEYS.SAMPLES, samples);

    const shouldRestartTimer = $('#restartTimerOnSave').checked;
    const wasEdit = Boolean(editorState.editingId);
    closeSampleEditor();

    if (shouldRestartTimer) {
      startTimerFromNow(true);
      showToast(`${schema.label} saved & 4h timer started`);
    } else {
      showToast(wasEdit ? `${schema.label} sample updated` : `${schema.label} sample saved (${filledCount} field${filledCount === 1 ? '' : 's'})`);
    }
  }

  function initSampleWorkflow() {
    updateLiveClock();
    clearInterval(clockIntervalId);
    clockIntervalId = setInterval(updateLiveClock, 15000);

    $('#newSampleBtn').addEventListener('click', openNewSample);

    $('#cancelSampleBtn').addEventListener('click', () => {
      closeSampleEditor();
    });

    $('#restampNowBtn').addEventListener('click', () => {
      editorState.timestamp = new Date().toISOString();
      $('#sampleStampText').textContent = formatStampPretty(editorState.timestamp);
      saveDraft();
      showToast('Date & time updated to now');
    });

    $$('.type-card[data-sample-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectSampleType(btn.dataset.sampleType);
      });
    });

    $$('.qa-pill[data-qa-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setQaStatus(btn.dataset.qaStatus);
        saveDraft();
      });
    });

    $('#clearFieldsBtn').addEventListener('click', () => {
      if (!editorState.type) return;
      const form = $('#sampleForm');
      SAMPLE_TYPES[editorState.type].fields.forEach((f) => {
        const input = form.elements.namedItem(f.inputName);
        if (input) input.value = '';
      });
      $('#sample-notes').value = '';
      setQaStatus('Pass');
      saveDraft();
      showToast('Fields cleared');
    });

    $('#sampleForm').addEventListener('input', saveDraft);
    $('#sampleForm').addEventListener('submit', handleSampleSubmit);

    restoreDraftIfPresent();
  }

  // ==================== HOME STATS & LOG CARDS ====================
  function renderMetricsBlock(sample) {
    const schema = SAMPLE_TYPES[sample.type];
    if (!schema) return '';

    const fieldMap = Object.fromEntries(schema.fields.map((f) => [f.key, f]));

    if (sample.type === 'ccp' && schema.groups) {
      return schema.groups
        .map((group) => {
          const items = group.keys
            .map((k) => fieldMap[k])
            .filter((f) => f && sample.values && sample.values[f.key] !== undefined && sample.values[f.key] !== '');
          if (items.length === 0) return '';
          return `
            <div class="log-subhead">${escapeHtml(group.title)}</div>
            <div class="log-metrics">
              ${items
                .map((f) => {
                  const val = escapeHtml(sample.values[f.key]);
                  const unitStr = f.unit ? ` ${f.unit}` : '';
                  return `
                    <div class="metric-item">
                      <span class="metric-key">${escapeHtml(f.label)}</span>
                      <span class="metric-val">${val}${escapeHtml(unitStr)}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `;
        })
        .join('');
    }

    const items = schema.fields.filter(
      (f) => sample.values && sample.values[f.key] !== undefined && sample.values[f.key] !== ''
    );
    if (items.length === 0) return '';

    return `
      <div class="log-metrics">
        ${items
          .map((f) => {
            const val = escapeHtml(sample.values[f.key]);
            const unitStr = f.unit ? ` ${f.unit}` : '';
            return `
              <div class="metric-item">
                <span class="metric-key">${escapeHtml(f.label)}</span>
                <span class="metric-val">${val}${escapeHtml(unitStr)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderSampleCard(sample, showActions = true) {
    const schema = SAMPLE_TYPES[sample.type];
    if (!schema) return '';

    const status = sample.qaStatus || 'Pass';
    const batchHtml = sample.batch ? `<span class="log-batch">${escapeHtml(sample.batch)}</span>` : '';
    const notesHtml = sample.notes ? `<div class="log-notes">${escapeHtml(sample.notes)}</div>` : '';
    const actionsHtml = showActions
      ? `
        <div class="log-actions">
          <button type="button" class="mini-btn" data-edit-id="${sample.id}">Edit</button>
          <button type="button" class="mini-btn" data-copy-id="${sample.id}">Copy</button>
          <button type="button" class="mini-btn danger" data-delete-id="${sample.id}">Del</button>
        </div>
      `
      : '';

    return `
      <article class="log-card">
        <div class="log-card-top">
          <div>
            <div class="log-title-group">
              <span class="cat-tag cat-${sample.type}">${escapeHtml(schema.label)}</span>
              <span class="qa-tag qa-${escapeHtml(status)}">${escapeHtml(status)}</span>
              ${batchHtml}
            </div>
            <div class="log-time">${escapeHtml(formatDateISO(sample.timestamp))}</div>
          </div>
          ${actionsHtml}
        </div>
        ${renderMetricsBlock(sample)}
        ${notesHtml}
      </article>
    `;
  }

  function renderHomeOverview() {
    const today = new Date();
    const todaySamples = samples.filter((s) => isSameLocalDay(s.timestamp, today));
    const energyCount = todaySamples.filter((s) => s.type === 'energy').length;
    const alcoholCount = todaySamples.filter((s) => s.type === 'alcohol').length;
    const ccpCount = todaySamples.filter((s) => s.type === 'ccp').length;

    $('#todayCountBadge').textContent = `${todaySamples.length} today`;
    $('#statEnergyToday').textContent = String(energyCount);
    $('#statAlcoholToday').textContent = String(alcoholCount);
    $('#statCcpToday').textContent = String(ccpCount);

    const recentWrap = $('#homeRecentWrap');
    const latest = samples.slice(0, 2);
    if (latest.length === 0) {
      recentWrap.innerHTML = `
        <div class="empty-state">
          Tap <strong>+ New Sample</strong> above to record an Energy, Alcohol, or CCP check. Everything saves offline on your phone.
        </div>
      `;
    } else {
      recentWrap.innerHTML = `
        <p class="recent-heading">Latest Saved Samples</p>
        <div class="logs-list">
          ${latest.map((s) => renderSampleCard(s, false)).join('')}
        </div>
      `;
    }
  }

  function getFilteredSamples() {
    const q = searchQuery.trim().toLowerCase();
    return samples.filter((sample) => {
      if (activeFilter !== 'all' && sample.type !== activeFilter) return false;
      if (!q) return true;
      const dateStr = formatDateISO(sample.timestamp).toLowerCase();
      const typeLabel = (SAMPLE_TYPES[sample.type]?.label || '').toLowerCase();
      const valsStr = Object.values(sample.values || {}).join(' ').toLowerCase();
      return (
        dateStr.includes(q) ||
        typeLabel.includes(q) ||
        (sample.batch || '').toLowerCase().includes(q) ||
        (sample.qaStatus || '').toLowerCase().includes(q) ||
        (sample.notes || '').toLowerCase().includes(q) ||
        valsStr.includes(q)
      );
    });
  }

  function renderLogsList() {
    const container = $('#logsContainer');
    const summary = $('#logsSummary');
    const badge = $('#logsBadge');

    summary.textContent = `${samples.length} ${samples.length === 1 ? 'sample' : 'samples'} stored offline on this device.`;

    if (samples.length > 0) {
      badge.textContent = samples.length > 99 ? '99+' : String(samples.length);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    const filtered = getFilteredSamples();
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          ${samples.length === 0 ? 'No samples recorded yet.' : 'No samples match your current filter.'}
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map((s) => renderSampleCard(s, true)).join('');
  }

  function renderAllViews() {
    renderHomeOverview();
    renderLogsList();
  }

  // ==================== EXPORT, COPY SUMMARY & BACKUP ====================
  function formatSamplePlainText(sample) {
    const schema = SAMPLE_TYPES[sample.type];
    const header = `[${schema.label} • ${sample.qaStatus || 'Pass'}] ${formatDateISO(sample.timestamp)}${sample.batch ? ` — ${sample.batch}` : ''}`;
    const lines = schema.fields
      .filter((f) => sample.values && sample.values[f.key] !== undefined && sample.values[f.key] !== '')
      .map((f) => `  ${f.label}: ${sample.values[f.key]}${f.unit ? ' ' + f.unit : ''}`);
    if (sample.notes) lines.push(`  Notes: ${sample.notes}`);
    return [header, ...lines].join('\n');
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      // Fallback for older mobile webviews
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(successMsg);
      } catch {
        showToast('Clipboard not available on this browser');
      }
      ta.remove();
    }
  }

  function csvEscape(val) {
    const s = val === undefined || val === null ? '' : String(val);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCSV() {
    const list = getFilteredSamples();
    if (list.length === 0) {
      showToast('No samples to export');
      return;
    }

    const columns = [
      { header: 'Date', get: (s) => formatDateISO(s.timestamp).split(' ')[0] },
      { header: 'Time', get: (s) => formatDateISO(s.timestamp).split(' ')[1] || '' },
      { header: 'Type', get: (s) => SAMPLE_TYPES[s.type]?.label || s.type },
      { header: 'Status', get: (s) => s.qaStatus || 'Pass' },
      { header: 'Batch / Product', get: (s) => s.batch || '' },
      // Energy & Alcohol shared lab metrics
      { header: 'Density (g/cm3)', get: (s) => (s.type === 'energy' || s.type === 'alcohol') ? s.values.density : '' },
      { header: 'CO2 (vol.)', get: (s) => (s.type === 'energy' || s.type === 'alcohol') ? s.values.co2 : '' },
      { header: 'O2 (ppm)', get: (s) => (s.type === 'energy' || s.type === 'alcohol') ? s.values.o2 : '' },
      // Energy specific
      { header: 'Brix', get: (s) => s.type === 'energy' ? s.values.brix : '' },
      { header: 'Energy pH', get: (s) => s.type === 'energy' ? s.values.ph : '' },
      { header: 'Total Acidity (g/L)', get: (s) => s.type === 'energy' ? s.values.totalAcidity : '' },
      // Alcohol specific
      { header: 'Specific Gravity (SG)', get: (s) => s.type === 'alcohol' ? s.values.sg : '' },
      { header: 'Refractive Index (nD)', get: (s) => s.type === 'alcohol' ? s.values.refractiveIndex : '' },
      { header: 'Colour (nm)', get: (s) => s.type === 'alcohol' ? s.values.colour : '' },
      { header: 'Alcohol Acidity (g/L)', get: (s) => s.type === 'alcohol' ? s.values.acidity : '' },
      // CCP - Air Rinser
      { header: 'Rinser Left Pressure (bar)', get: (s) => s.type === 'ccp' ? s.values.leftPressure : '' },
      { header: 'Rinser Right Pressure (bar)', get: (s) => s.type === 'ccp' ? s.values.rightPressure : '' },
      { header: 'Rinser Left Flow (L/min)', get: (s) => s.type === 'ccp' ? s.values.leftFlow : '' },
      { header: 'Rinser Right Flow (L/min)', get: (s) => s.type === 'ccp' ? s.values.rightFlow : '' },
      // CCP - Warmer
      { header: 'Warmer Temp (C)', get: (s) => s.type === 'ccp' ? s.values.temperature : '' },
      { header: 'Warmer Dew Point (C)', get: (s) => s.type === 'ccp' ? s.values.dewPoint : '' },
      { header: 'Warmer pH', get: (s) => s.type === 'ccp' ? s.values.ph : '' },
      { header: 'Warmer Free Chlorine (ppm)', get: (s) => s.type === 'ccp' ? s.values.freeChlorine : '' },
      // Notes
      { header: 'Notes', get: (s) => s.notes || '' }
    ];

    const rows = [
      columns.map((c) => csvEscape(c.header)).join(','),
      ...list.map((sample) => columns.map((c) => csvEscape(c.get(sample))).join(','))
    ];

    const stamp = new Date().toISOString().slice(0, 10);
    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `LineQA-${activeFilter}-${stamp}.csv`);
    showToast(`Exported ${list.length} row${list.length === 1 ? '' : 's'} to CSV`);
  }

  function copyShiftSummary() {
    const list = getFilteredSamples();
    if (list.length === 0) {
      showToast('No samples to copy');
      return;
    }
    const label = activeFilter === 'all' ? 'All Samples' : SAMPLE_TYPES[activeFilter].label;
    const header = `LineQA Shift Summary (${label} • ${list.length} sample${list.length === 1 ? '' : 's'})\nGenerated: ${formatDateISO(new Date().toISOString())}\n${'─'.repeat(34)}`;
    const body = list.map(formatSamplePlainText).join('\n\n');
    copyText(`${header}\n\n${body}`, `Copied ${list.length} sample${list.length === 1 ? '' : 's'} to clipboard`);
  }

  function exportJSON() {
    if (samples.length === 0) {
      showToast('No samples to back up');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = {
      app: 'LineQA',
      version: 2,
      exportedAt: new Date().toISOString(),
      samples
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `LineQA-backup-${stamp}.json`);
    showToast('Backup JSON downloaded');
  }

  function importJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = Array.isArray(parsed) ? parsed : parsed.samples;
        if (!Array.isArray(incoming)) throw new Error('Invalid format');
        const existingIds = new Set(samples.map((x) => x.id));
        let added = 0;
        incoming.forEach((item) => {
          if (item && item.type && SAMPLE_TYPES[item.type] && !existingIds.has(item.id)) {
            samples.push(item);
            added += 1;
          }
        });
        samples.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        saveJSON(STORAGE_KEYS.SAMPLES, samples);
        renderAllViews();
        showToast(`Imported ${added} new sample${added === 1 ? '' : 's'}`);
      } catch {
        showToast('Could not read backup file');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  function initLogsControls() {
    $$('.chip[data-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeFilter = chip.dataset.filter;
        $$('.chip[data-filter]').forEach((c) => c.classList.toggle('active', c === chip));
        renderLogsList();
      });
    });

    $('#logSearchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLogsList();
    });

    $('#logsContainer').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-id]');
      if (editBtn) {
        const sample = samples.find((s) => s.id === editBtn.dataset.editId);
        if (sample) openEditSample(sample);
        return;
      }

      const copyBtn = e.target.closest('[data-copy-id]');
      if (copyBtn) {
        const sample = samples.find((s) => s.id === copyBtn.dataset.copyId);
        if (sample) copyText(formatSamplePlainText(sample), 'Sample copied to clipboard');
        return;
      }

      const delBtn = e.target.closest('[data-delete-id]');
      if (delBtn) {
        if (confirm('Delete this sample?')) {
          samples = samples.filter((s) => s.id !== delBtn.dataset.deleteId);
          saveJSON(STORAGE_KEYS.SAMPLES, samples);
          renderAllViews();
          showToast('Sample deleted');
        }
      }
    });

    $('#exportCsvBtn').addEventListener('click', exportCSV);
    $('#copySummaryBtn').addEventListener('click', copyShiftSummary);
    $('#exportJsonBtn').addEventListener('click', exportJSON);
    $('#importJsonInput').addEventListener('change', importJSON);

    $('#clearAllLogsBtn').addEventListener('click', () => {
      if (samples.length === 0) {
        showToast('No logs to clear');
        return;
      }
      if (confirm(`Delete all ${samples.length} saved samples from this device?`)) {
        samples = [];
        saveJSON(STORAGE_KEYS.SAMPLES, samples);
        renderAllViews();
        showToast('All logs cleared');
      }
    });
  }

  // ==================== TAB 2: 4-HOUR TIMER WITH TIME INPUT ====================
  function playAlertTone() {
    if (!timerState.soundEnabled) return;
    try {
      if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 400]);
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      [880, 1046.5, 1318.5].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.22);
        gain.gain.setValueAtTime(0.001, now + i * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.22 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.22);
        osc.stop(now + i * 0.22 + 0.21);
      });
    } catch {
      // Audio blocked until user gesture
    }
  }

  function getConfiguredDurationMs() {
    const hrs = Math.max(0, Math.min(24, parseInt($('#timerHoursInput').value, 10) || 0));
    const mins = Math.max(0, Math.min(59, parseInt($('#timerMinutesInput').value, 10) || 0));
    const totalMs = (hrs * 60 + mins) * 60 * 1000;
    return totalMs > 0 ? totalMs : DEFAULT_DURATION_MS;
  }

  function syncDurationInputsFromState() {
    const totalMins = Math.round((timerState.durationMs || DEFAULT_DURATION_MS) / 60000);
    $('#timerHoursInput').value = String(Math.floor(totalMins / 60));
    $('#timerMinutesInput').value = String(totalMins % 60);
  }

  function saveTimer() {
    saveJSON(STORAGE_KEYS.TIMER, timerState);
  }

  function startTimerFromNow(silent = false) {
    const dur = getConfiguredDurationMs();
    const now = Date.now();
    timerState.durationMs = dur;
    timerState.startEpoch = now;
    timerState.targetEpoch = now + dur;
    timerState.remainingMs = dur;
    timerState.status = 'running';
    timerState.alertFired = false;
    timerState.bannerDismissed = false;
    $('#timerStartTimeInput').value = formatClock(new Date(now));
    saveTimer();
    renderTimerUI();
    if (!silent) showToast(`Timer started — due ${formatClock(new Date(timerState.targetEpoch))}`);
  }

  function resumeTimer() {
    timerState.targetEpoch = Date.now() + Math.max(0, timerState.remainingMs);
    timerState.status = 'running';
    timerState.alertFired = false;
    timerState.bannerDismissed = false;
    saveTimer();
    renderTimerUI();
    showToast('Timer resumed');
  }

  function pauseTimer() {
    if (timerState.status !== 'running') return;
    timerState.remainingMs = Math.max(0, timerState.targetEpoch - Date.now());
    timerState.targetEpoch = null;
    timerState.status = 'paused';
    saveTimer();
    renderTimerUI();
    showToast('Timer paused');
  }

  function resetTimer() {
    const dur = getConfiguredDurationMs();
    timerState.durationMs = dur;
    timerState.remainingMs = dur;
    timerState.startEpoch = null;
    timerState.targetEpoch = null;
    timerState.status = 'idle';
    timerState.alertFired = false;
    timerState.bannerDismissed = false;
    saveTimer();
    renderTimerUI();
    showToast('Timer reset');
  }

  function applyStartTimeInput() {
    const val = $('#timerStartTimeInput').value;
    if (!val) {
      showToast('Pick a start time first');
      return;
    }
    const [hh, mm] = val.split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;

    const now = new Date();
    const startDate = new Date(now);
    startDate.setHours(hh, mm, 0, 0);

    // Night-shift rollover: if entered time is >12h ahead of now, treat as yesterday
    if (startDate.getTime() - now.getTime() > 12 * 60 * 60 * 1000) {
      startDate.setDate(startDate.getDate() - 1);
    }

    const dur = getConfiguredDurationMs();
    const targetEpoch = startDate.getTime() + dur;

    timerState.durationMs = dur;
    timerState.startEpoch = startDate.getTime();
    timerState.targetEpoch = targetEpoch;
    timerState.remainingMs = targetEpoch - Date.now();
    timerState.status = timerState.remainingMs <= 0 ? 'overdue' : 'running';
    timerState.alertFired = timerState.status === 'overdue';
    timerState.bannerDismissed = false;
    saveTimer();
    renderTimerUI();

    const dueStr = formatClock(new Date(targetEpoch));
    showToast(
      timerState.status === 'overdue'
        ? `Started ${val} — was due at ${dueStr} (overdue)`
        : `Started ${val} — due at ${dueStr}`
    );
  }

  function renderTimerUI() {
    const display = $('#timerDisplay');
    const stateLabel = $('#timerStateLabel');
    const targetInfo = $('#timerTargetInfo');
    const startPauseBtn = $('#timerStartPauseBtn');
    const ring = $('#timerRingProgress');
    const headerPill = $('#headerTimerPill');
    const headerText = $('#headerTimerText');
    const banner = $('#overdueBanner');
    const bannerText = $('#overdueBannerText');

    const now = Date.now();
    let msToDisplay = timerState.remainingMs;

    if (timerState.status === 'running' || timerState.status === 'overdue') {
      msToDisplay = timerState.targetEpoch - now;
      if (msToDisplay <= 0 && timerState.status !== 'overdue') {
        timerState.status = 'overdue';
        if (!timerState.alertFired) {
          timerState.alertFired = true;
          playAlertTone();
        }
        saveTimer();
      }
    }

    const totalDur = Math.max(1000, timerState.durationMs || DEFAULT_DURATION_MS);
    ring.style.strokeDasharray = String(RING_CIRCUMFERENCE);

    headerPill.classList.remove('running', 'warning', 'overdue');
    ring.classList.remove('warning', 'overdue');
    stateLabel.classList.remove('overdue');

    const labelPrefix = timerState.label ? `${timerState.label} • ` : '';

    if (timerState.status === 'idle') {
      const formatted = formatDuration(totalDur);
      display.textContent = formatted;
      headerText.textContent = formatted;
      stateLabel.textContent = 'READY';
      const hrs = Math.floor(totalDur / 3600000);
      const mins = Math.floor((totalDur % 3600000) / 60000);
      targetInfo.textContent = `${labelPrefix}${hrs}h ${pad2(mins)}m duration`;
      startPauseBtn.textContent = hrs === 4 && mins === 0 ? 'Start 4h Timer' : 'Start Timer';
      ring.style.strokeDashoffset = '0';
      banner.classList.add('hidden');
    } else if (timerState.status === 'paused') {
      const formatted = formatDuration(Math.max(0, msToDisplay));
      display.textContent = formatted;
      headerText.textContent = formatted;
      stateLabel.textContent = 'PAUSED';
      targetInfo.textContent = `${labelPrefix}Paused`;
      startPauseBtn.textContent = 'Resume';
      const fraction = Math.max(0, Math.min(1, msToDisplay / totalDur));
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
      banner.classList.add('hidden');
    } else if (timerState.status === 'running') {
      const rem = Math.max(0, msToDisplay);
      const formatted = formatDuration(rem);
      display.textContent = formatted;
      headerText.textContent = formatted;
      stateLabel.textContent = 'RUNNING';
      const dueDate = new Date(timerState.targetEpoch);
      const startStr = timerState.startEpoch ? `Started ${formatClock(new Date(timerState.startEpoch))} • ` : '';
      targetInfo.textContent = `${startStr}Due ${formatClock(dueDate)}`;
      startPauseBtn.textContent = 'Pause';
      const fraction = Math.max(0, Math.min(1, rem / totalDur));
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));

      if (rem <= 15 * 60 * 1000) {
        headerPill.classList.add('warning');
        ring.classList.add('warning');
      } else {
        headerPill.classList.add('running');
      }
      banner.classList.add('hidden');
    } else if (timerState.status === 'overdue') {
      const overdueMs = Math.abs(msToDisplay);
      const formatted = `+${formatDuration(overdueMs)}`;
      display.textContent = formatted;
      headerText.textContent = formatted;
      stateLabel.textContent = 'OVERDUE';
      stateLabel.classList.add('overdue');
      const dueDate = new Date(timerState.targetEpoch);
      targetInfo.textContent = `${labelPrefix}Due at ${formatClock(dueDate)}`;
      startPauseBtn.textContent = 'Restart 4h';
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
      ring.classList.add('overdue');
      headerPill.classList.add('overdue');

      if (!timerState.bannerDismissed) {
        bannerText.textContent = `${timerState.label || '4-Hour Timer'} Due! (${formatted})`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    }
  }

  function initTimer() {
    syncDurationInputsFromState();
    $('#timerLabelInput').value = timerState.label || '';
    $('#timerStartTimeInput').value = timerState.startEpoch
      ? formatClock(new Date(timerState.startEpoch))
      : formatClock(new Date());

    const updateSoundBtn = () => {
      const btn = $('#timerSoundToggle');
      btn.textContent = timerState.soundEnabled ? 'Sound: ON' : 'Sound: OFF';
      btn.setAttribute('aria-pressed', String(timerState.soundEnabled));
    };
    updateSoundBtn();

    $('#timerSoundToggle').addEventListener('click', () => {
      timerState.soundEnabled = !timerState.soundEnabled;
      saveTimer();
      updateSoundBtn();
      if (timerState.soundEnabled) playAlertTone();
    });

    $('#timerStartPauseBtn').addEventListener('click', () => {
      if (timerState.status === 'idle' || timerState.status === 'overdue') {
        startTimerFromNow();
      } else if (timerState.status === 'running') {
        pauseTimer();
      } else if (timerState.status === 'paused') {
        resumeTimer();
      }
    });

    $('#timerResetBtn').addEventListener('click', resetTimer);

    $('#timerSetNowBtn').addEventListener('click', () => {
      $('#timerStartTimeInput').value = formatClock(new Date());
    });

    $('#timerApplyStartTimeBtn').addEventListener('click', applyStartTimeInput);

    $('#timerPreset4hBtn').addEventListener('click', () => {
      $('#timerHoursInput').value = '4';
      $('#timerMinutesInput').value = '0';
      timerState.durationMs = DEFAULT_DURATION_MS;
      if (timerState.status === 'idle') timerState.remainingMs = DEFAULT_DURATION_MS;
      saveTimer();
      renderTimerUI();
      showToast('Duration set to 4 hours');
    });

    const onDurationEdit = () => {
      const dur = getConfiguredDurationMs();
      timerState.durationMs = dur;
      if (timerState.status === 'idle') timerState.remainingMs = dur;
      saveTimer();
      renderTimerUI();
    };
    $('#timerHoursInput').addEventListener('change', onDurationEdit);
    $('#timerMinutesInput').addEventListener('change', onDurationEdit);

    $('#timerLabelInput').addEventListener('input', (e) => {
      timerState.label = e.target.value.trim();
      saveTimer();
      renderTimerUI();
    });

    $('#bannerRestartBtn').addEventListener('click', () => {
      $('#timerHoursInput').value = '4';
      $('#timerMinutesInput').value = '0';
      startTimerFromNow();
    });

    $('#bannerDismissBtn').addEventListener('click', () => {
      timerState.bannerDismissed = true;
      saveTimer();
      renderTimerUI();
    });

    renderTimerUI();
    clearInterval(timerIntervalId);
    timerIntervalId = setInterval(renderTimerUI, 500);
  }

  // ==================== BOOT ====================
  function init() {
    initTheme();
    initOfflineSupport();
    initNavigation();
    initSampleWorkflow();
    initLogsControls();
    initTimer();
    renderAllViews();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
