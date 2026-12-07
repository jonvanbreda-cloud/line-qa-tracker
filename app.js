(() => {
  'use strict';

  // ==================== CONSTANTS & SCHEMAS ====================
  const STORAGE_KEYS = {
    ENTRIES: 'lineqa_entries_v1',
    DRAFTS: 'lineqa_drafts_v1',
    TIMER: 'lineqa_timer_v1',
    THEME: 'lineqa_theme_v1'
  };

  const DEFAULT_DURATION_MS = 4 * 60 * 60 * 1000; // 4 hours
  const RING_CIRCUMFERENCE = 2 * Math.PI * 96; // 603.1857...

  const CATEGORIES = {
    lab: {
      label: 'Lab',
      formId: 'labForm',
      recentId: 'recent-lab',
      fields: [
        { key: 'density', label: 'Density', unit: 'g/cm³' },
        { key: 'co2', label: 'CO₂', unit: 'g/L' },
        { key: 'o2', label: 'O₂', unit: 'ppb' },
        { key: 'ph', label: 'pH', unit: '' },
        { key: 'acidity', label: 'Acidity', unit: 'g/L' },
        { key: 'brix', label: 'Brix', unit: '°Bx' },
        { key: 'alcohol', label: 'Alcohol', unit: '% ABV' },
        { key: 'specificGravity', label: 'Specific Gravity', unit: 'SG' },
        { key: 'refractiveIndex', label: 'Refractive Index', unit: 'nD' },
        { key: 'colour', label: 'Colour', unit: '' }
      ]
    },
    rinser: {
      label: 'Air Rinser',
      formId: 'rinserForm',
      recentId: 'recent-rinser',
      fields: [
        { key: 'leftFlow', label: 'Left Flow', unit: 'L/min' },
        { key: 'leftPressure', label: 'Left Pressure', unit: '' },
        { key: 'rightFlow', label: 'Right Flow', unit: 'L/min' },
        { key: 'rightPressure', label: 'Right Pressure', unit: '' }
      ]
    },
    warmer: {
      label: 'Warmer',
      formId: 'warmerForm',
      recentId: 'recent-warmer',
      fields: [
        { key: 'ph', label: 'pH', unit: '' },
        { key: 'freeChlorine', label: 'Free Chlorine', unit: 'ppm' },
        { key: 'temperature', label: 'Temperature', unit: '°C' },
        { key: 'dewPoint', label: 'Dew Point', unit: '°C' }
      ]
    }
  };

  // ==================== STATE ====================
  let entries = loadJSON(STORAGE_KEYS.ENTRIES, []);
  let drafts = loadJSON(STORAGE_KEYS.DRAFTS, {});
  let activeFilter = 'all';
  let searchQuery = '';
  let timerIntervalId = null;
  let toastTimeoutId = null;
  let audioCtx = null;

  let timerState = loadJSON(STORAGE_KEYS.TIMER, {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'overdue'
    durationMs: DEFAULT_DURATION_MS,
    remainingMs: DEFAULT_DURATION_MS,
    targetEpoch: null,
    startEpoch: null,
    label: '',
    soundEnabled: true,
    bannerDismissed: false,
    alertFired: false
  });

  // ==================== DOM HELPERS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      showToast('Storage full — export and clear old logs');
    }
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      toast.classList.remove('show');
    }, 2400);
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

  function formatDateShort(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const day = pad2(d.getDate());
    const mon = pad2(d.getMonth() + 1);
    const yr = d.getFullYear();
    return `${yr}-${mon}-${day} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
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
    return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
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

  // ==================== OFFLINE STATUS & SERVICE WORKER ====================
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
        // Ignore if running in restricted context
      });
    }
  }

  // ==================== NAVIGATION ====================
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

  // ==================== FORMS & AUTO-DRAFTING ====================
  function initForms() {
    Object.entries(CATEGORIES).forEach(([catKey, config]) => {
      const form = document.getElementById(config.formId);
      if (!form) return;

      // Restore draft if present
      const savedDraft = drafts[catKey];
      if (savedDraft) {
        Object.entries(savedDraft).forEach(([name, val]) => {
          const input = form.elements.namedItem(name);
          if (input && typeof val === 'string') {
            input.value = val;
          }
        });
      }

      // Auto-save draft on input
      form.addEventListener('input', () => {
        const draftObj = {};
        Array.from(form.elements).forEach((el) => {
          if (el.name) draftObj[el.name] = el.value;
        });
        drafts[catKey] = draftObj;
        saveJSON(STORAGE_KEYS.DRAFTS, drafts);
      });

      // Submit handler
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleFormSubmit(catKey, form);
      });
    });

    // Clear form buttons
    $$('[data-clear-form]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const formId = btn.dataset.clearForm;
        const form = document.getElementById(formId);
        if (!form) return;
        form.reset();
        const catKey = Object.keys(CATEGORIES).find((k) => CATEGORIES[k].formId === formId);
        if (catKey) {
          delete drafts[catKey];
          saveJSON(STORAGE_KEYS.DRAFTS, drafts);
        }
        showToast('Form cleared');
      });
    });
  }

  function handleFormSubmit(catKey, form) {
    const config = CATEGORIES[catKey];
    const values = {};
    let filledCount = 0;

    config.fields.forEach((field) => {
      const input = form.elements.namedItem(field.key);
      const val = input ? input.value.trim() : '';
      if (val !== '') {
        values[field.key] = val;
        filledCount += 1;
      }
    });

    const batch = (form.elements.namedItem('batch')?.value || '').trim();
    const notes = (form.elements.namedItem('notes')?.value || '').trim();
    const entryTime = (form.elements.namedItem('entryTime')?.value || '').trim();

    if (filledCount === 0 && !notes) {
      showToast('Enter at least one value before saving');
      return;
    }

    const now = new Date();
    let recordedDate = now;
    if (entryTime) {
      const [hh, mm] = entryTime.split(':').map(Number);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
        recordedDate = new Date(now);
        recordedDate.setHours(hh, mm, 0, 0);
      }
    }

    const entry = {
      id: generateId(),
      category: catKey,
      timestamp: recordedDate.toISOString(),
      batch,
      notes,
      values
    };

    entries.unshift(entry);
    saveJSON(STORAGE_KEYS.ENTRIES, entries);

    // Clear measurement inputs & notes & time, keep Batch/Line for fast repeat entries
    config.fields.forEach((field) => {
      const input = form.elements.namedItem(field.key);
      if (input) input.value = '';
    });
    const notesEl = form.elements.namedItem('notes');
    if (notesEl) notesEl.value = '';
    const timeEl = form.elements.namedItem('entryTime');
    if (timeEl) timeEl.value = '';

    // Update draft keeping batch only
    drafts[catKey] = batch ? { batch } : {};
    saveJSON(STORAGE_KEYS.DRAFTS, drafts);

    renderAllLogs();
    showToast(`${config.label} saved (${filledCount} field${filledCount === 1 ? '' : 's'})`);
  }

  // ==================== LOG RENDERING & ACTIONS ====================
  function renderEntryCard(entry, compact = false) {
    const config = CATEGORIES[entry.category];
    if (!config) return '';

    const metricsHtml = config.fields
      .filter((f) => entry.values && entry.values[f.key] !== undefined && entry.values[f.key] !== '')
      .map((f) => {
        const val = escapeHtml(entry.values[f.key]);
        const unitStr = f.unit ? ` ${f.unit}` : '';
        return `
          <div class="metric-item">
            <span class="metric-key">${escapeHtml(f.label)}</span>
            <span class="metric-val">${val}${escapeHtml(unitStr)}</span>
          </div>
        `;
      })
      .join('');

    const batchHtml = entry.batch ? `<span class="log-batch">${escapeHtml(entry.batch)}</span>` : '';
    const notesHtml = entry.notes ? `<div class="log-notes">${escapeHtml(entry.notes)}</div>` : '';
    const actionsHtml = compact
      ? ''
      : `
        <div class="log-actions">
          <button type="button" class="mini-btn" data-copy-id="${entry.id}">Copy</button>
          <button type="button" class="mini-btn danger" data-delete-id="${entry.id}">Del</button>
        </div>
      `;

    return `
      <article class="log-card">
        <div class="log-card-top">
          <div>
            <div class="log-title-group">
              <span class="cat-tag cat-${entry.category}">${escapeHtml(config.label)}</span>
              ${batchHtml}
            </div>
            <div class="log-time">${escapeHtml(formatDateShort(entry.timestamp))}</div>
          </div>
          ${actionsHtml}
        </div>
        ${metricsHtml ? `<div class="log-metrics">${metricsHtml}</div>` : ''}
        ${notesHtml}
      </article>
    `;
  }

  function renderRecentStrips() {
    Object.entries(CATEGORIES).forEach(([catKey, config]) => {
      const container = document.getElementById(config.recentId);
      if (!container) return;
      const recent = entries.filter((e) => e.category === catKey).slice(0, 2);
      if (recent.length === 0) {
        container.innerHTML = '';
        return;
      }
      container.innerHTML = `
        <p class="recent-heading">Latest ${escapeHtml(config.label)} Readings</p>
        <div class="logs-list">
          ${recent.map((e) => renderEntryCard(e, true)).join('')}
        </div>
      `;
    });
  }

  function getFilteredEntries() {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (activeFilter !== 'all' && entry.category !== activeFilter) return false;
      if (!q) return true;
      const dateStr = formatDateShort(entry.timestamp).toLowerCase();
      const catLabel = (CATEGORIES[entry.category]?.label || '').toLowerCase();
      const valsStr = Object.values(entry.values || {}).join(' ').toLowerCase();
      return (
        dateStr.includes(q) ||
        catLabel.includes(q) ||
        (entry.batch || '').toLowerCase().includes(q) ||
        (entry.notes || '').toLowerCase().includes(q) ||
        valsStr.includes(q)
      );
    });
  }

  function renderLogsList() {
    const container = $('#logsContainer');
    const summary = $('#logsSummary');
    const badge = $('#logsBadge');

    summary.textContent = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} stored offline on this device.`;

    if (entries.length > 0) {
      badge.textContent = entries.length > 99 ? '99+' : String(entries.length);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    const filtered = getFilteredEntries();
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          ${entries.length === 0 ? 'No readings saved yet. Enter values in Lab, Air Rinser, or Warmer.' : 'No logs match your current filter.'}
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map((e) => renderEntryCard(e, false)).join('');
  }

  function renderAllLogs() {
    renderRecentStrips();
    renderLogsList();
  }

  function formatEntryPlainText(entry) {
    const config = CATEGORIES[entry.category];
    const header = `[${config.label}] ${formatDateShort(entry.timestamp)}${entry.batch ? ` — ${entry.batch}` : ''}`;
    const lines = config.fields
      .filter((f) => entry.values && entry.values[f.key] !== undefined && entry.values[f.key] !== '')
      .map((f) => `  ${f.label}: ${entry.values[f.key]}${f.unit ? ' ' + f.unit : ''}`);
    if (entry.notes) lines.push(`  Notes: ${entry.notes}`);
    return [header, ...lines].join('\n');
  }

  function initLogsControls() {
    // Filter chips
    $$('.chip[data-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeFilter = chip.dataset.filter;
        $$('.chip[data-filter]').forEach((c) => c.classList.toggle('active', c === chip));
        renderLogsList();
      });
    });

    // Search
    $('#logSearchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLogsList();
    });

    // Copy & Delete delegation
    $('#logsContainer').addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-delete-id]');
      if (delBtn) {
        const id = delBtn.dataset.deleteId;
        if (confirm('Delete this entry?')) {
          entries = entries.filter((item) => item.id !== id);
          saveJSON(STORAGE_KEYS.ENTRIES, entries);
          renderAllLogs();
          showToast('Entry deleted');
        }
        return;
      }

      const copyBtn = e.target.closest('[data-copy-id]');
      if (copyBtn) {
        const id = copyBtn.dataset.copyId;
        const entry = entries.find((item) => item.id === id);
        if (!entry) return;
        const text = formatEntryPlainText(entry);
        try {
          await navigator.clipboard.writeText(text);
          showToast('Copied reading to clipboard');
        } catch {
          showToast('Copy not available on this browser');
        }
      }
    });

    // Export CSV
    $('#exportCsvBtn').addEventListener('click', exportCSV);

    // Backup JSON
    $('#exportJsonBtn').addEventListener('click', exportJSON);

    // Import JSON
    $('#importJsonInput').addEventListener('change', importJSON);

    // Clear all
    $('#clearAllLogsBtn').addEventListener('click', () => {
      if (entries.length === 0) {
        showToast('No logs to clear');
        return;
      }
      if (confirm(`Delete all ${entries.length} saved logs from this device?`)) {
        entries = [];
        saveJSON(STORAGE_KEYS.ENTRIES, entries);
        renderAllLogs();
        showToast('All logs cleared');
      }
    });
  }

  function csvEscape(val) {
    const s = val === undefined || val === null ? '' : String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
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
    const list = getFilteredEntries();
    if (list.length === 0) {
      showToast('No entries to export');
      return;
    }

    const columns = [
      { header: 'Date', get: (e) => formatDateShort(e.timestamp).split(' ')[0] },
      { header: 'Time', get: (e) => formatDateShort(e.timestamp).split(' ')[1] || '' },
      { header: 'Section', get: (e) => CATEGORIES[e.category]?.label || e.category },
      { header: 'Batch / Line', get: (e) => e.batch || '' },
      // Lab
      { header: 'Density (g/cm3)', get: (e) => e.category === 'lab' ? e.values.density : '' },
      { header: 'CO2 (g/L)', get: (e) => e.category === 'lab' ? e.values.co2 : '' },
      { header: 'O2 (ppb)', get: (e) => e.category === 'lab' ? e.values.o2 : '' },
      { header: 'Lab pH', get: (e) => e.category === 'lab' ? e.values.ph : '' },
      { header: 'Acidity (g/L)', get: (e) => e.category === 'lab' ? e.values.acidity : '' },
      { header: 'Brix', get: (e) => e.category === 'lab' ? e.values.brix : '' },
      { header: 'Alcohol (% ABV)', get: (e) => e.category === 'lab' ? e.values.alcohol : '' },
      { header: 'Specific Gravity', get: (e) => e.category === 'lab' ? e.values.specificGravity : '' },
      { header: 'Refractive Index', get: (e) => e.category === 'lab' ? e.values.refractiveIndex : '' },
      { header: 'Colour', get: (e) => e.category === 'lab' ? e.values.colour : '' },
      // Air Rinser
      { header: 'Left Flow', get: (e) => e.category === 'rinser' ? e.values.leftFlow : '' },
      { header: 'Left Pressure', get: (e) => e.category === 'rinser' ? e.values.leftPressure : '' },
      { header: 'Right Flow', get: (e) => e.category === 'rinser' ? e.values.rightFlow : '' },
      { header: 'Right Pressure', get: (e) => e.category === 'rinser' ? e.values.rightPressure : '' },
      // Warmer
      { header: 'Warmer pH', get: (e) => e.category === 'warmer' ? e.values.ph : '' },
      { header: 'Free Chlorine (ppm)', get: (e) => e.category === 'warmer' ? e.values.freeChlorine : '' },
      { header: 'Temperature (C)', get: (e) => e.category === 'warmer' ? e.values.temperature : '' },
      { header: 'Dew Point (C)', get: (e) => e.category === 'warmer' ? e.values.dewPoint : '' },
      // Notes
      { header: 'Notes', get: (e) => e.notes || '' }
    ];

    const rows = [
      columns.map((c) => csvEscape(c.header)).join(','),
      ...list.map((entry) => columns.map((c) => csvEscape(c.get(entry))).join(','))
    ];

    const stamp = new Date().toISOString().slice(0, 10);
    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `LineQA-${activeFilter}-${stamp}.csv`);
    showToast(`Exported ${list.length} rows to CSV`);
  }

  function exportJSON() {
    if (entries.length === 0) {
      showToast('No entries to back up');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = {
      app: 'LineQA',
      exportedAt: new Date().toISOString(),
      entries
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
        const incoming = Array.isArray(parsed) ? parsed : parsed.entries;
        if (!Array.isArray(incoming)) throw new Error('Invalid format');
        const existingIds = new Set(entries.map((x) => x.id));
        let added = 0;
        incoming.forEach((item) => {
          if (item && item.category && CATEGORIES[item.category] && !existingIds.has(item.id)) {
            entries.push(item);
            added += 1;
          }
        });
        entries.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        saveJSON(STORAGE_KEYS.ENTRIES, entries);
        renderAllLogs();
        showToast(`Imported ${added} new entr${added === 1 ? 'y' : 'ies'}`);
      } catch {
        showToast('Could not read backup file');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  // ==================== 4-HOUR TIMER WITH TIME INPUT ====================
  function playAlertTone() {
    if (!timerState.soundEnabled) return;
    try {
      if (navigator.vibrate) {
        navigator.vibrate([250, 120, 250, 120, 400]);
      }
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
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    $('#timerHoursInput').value = String(hrs);
    $('#timerMinutesInput').value = String(mins);
  }

  function saveTimer() {
    saveJSON(STORAGE_KEYS.TIMER, timerState);
  }

  function startTimerFromNow() {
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
    showToast(`Timer started — due ${formatClock(new Date(timerState.targetEpoch))}`);
  }

  function resumeTimer() {
    const now = Date.now();
    timerState.targetEpoch = now + Math.max(0, timerState.remainingMs);
    timerState.status = 'running';
    timerState.alertFired = false;
    timerState.bannerDismissed = false;
    saveTimer();
    renderTimerUI();
    showToast('Timer resumed');
  }

  function pauseTimer() {
    if (timerState.status !== 'running') return;
    const rem = Math.max(0, timerState.targetEpoch - Date.now());
    timerState.remainingMs = rem;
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

    // Night-shift friendly adjustment: if entered start time is >12h ahead of now, assume it was yesterday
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
    if (timerState.status === 'overdue') {
      showToast(`Started ${val} — was due at ${dueStr} (overdue)`);
    } else {
      showToast(`Started ${val} — due at ${dueStr}`);
    }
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
      if (msToDisplay <= 0) {
        if (timerState.status !== 'overdue') {
          timerState.status = 'overdue';
          if (!timerState.alertFired) {
            timerState.alertFired = true;
            playAlertTone();
          }
          saveTimer();
        }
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
      if (timerState.status === 'idle') {
        timerState.remainingMs = DEFAULT_DURATION_MS;
      }
      saveTimer();
      renderTimerUI();
      showToast('Duration set to 4 hours');
    });

    const onDurationEdit = () => {
      const dur = getConfiguredDurationMs();
      timerState.durationMs = dur;
      if (timerState.status === 'idle') {
        timerState.remainingMs = dur;
      }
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
    initForms();
    initLogsControls();
    initTimer();
    renderAllLogs();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
