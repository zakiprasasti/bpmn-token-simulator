(function () {
  'use strict';

  // --- Resolve optional bpmn-js-token-simulation module ---
  const NativeTokenSimModule =
    window.TokenSimulationModule ||
    (window.bpmnJsTokenSimulation && (window.bpmnJsTokenSimulation.default || window.bpmnJsTokenSimulation)) ||
    null;

  const additionalModules = NativeTokenSimModule ? [NativeTokenSimModule] : [];

  // --- Initialize BpmnJS Modeler ---
  const modeler = new BpmnJS({
    container: '#canvas',
    additionalModules,
    keyboard: { bindTo: document }
  });

  const eventBus = modeler.get('eventBus');
  const elementRegistry = modeler.get('elementRegistry');
  const canvas = modeler.get('canvas');
  const overlays = modeler.get('overlays');

  // Enable resizing for all BPMN shapes (Tasks, Gateways, Events, etc.)
  try {
    const bpmnRules = modeler.get('bpmnRules', false);
    if (bpmnRules && typeof bpmnRules.addRule === 'function') {
      bpmnRules.addRule('shape.resize', 1500, function (context) {
        const shape = context && context.shape;
        if (!shape || shape.type === 'label' || shape.waypoints) return false;
        return true;
      });
    }
  } catch (err) {
    console.warn('Could not enable resize-all rule:', err);
  }

  // --- Application State ---
  let mode = 'design'; // 'design' | 'sim' | 'native'
  let selectedElement = null;
  let elementConfigs = {}; // { [elementId]: { decision: {...}, animation: {...} } }
  let animSettings = {
    speed: 1.0,
    easing: 'easeInOutCubic',
    dwellMs: 350,
    tokenShape: 'circle',
    tokenSize: 18,
    tokenColor: '#2563eb',
    flowColor: '#10b981',
    glow: true,
    trail: true,
    highlightVisited: true
  };

  // Simulation Runtime State
  const sim = {
    running: false,
    paused: false,
    stepPending: false,
    tokens: new Map(), // tokenId -> { id, elId, aborted, waitingDecision }
    tokenCounter: 0,
    rafIds: new Set(),
    timers: new Set(),
    overlayIds: [],
    tokenLayer: null,
    decisionResolvers: new Map(),
    logs: []
  };

  // --- DOM Elements ---
  const el = (id) => document.getElementById(id);
  const btnModeDesign = el('btn-mode-design');
  const btnModeSim = el('btn-mode-sim');
  const btnModeNative = el('btn-mode-native');
  const simControls = el('sim-controls');
  const btnSimStart = el('btn-sim-start');
  const btnSimPause = el('btn-sim-pause');
  const btnSimStep = el('btn-sim-step');
  const btnSimReset = el('btn-sim-reset');
  const activeTokenCount = el('active-token-count');
  const recBadge = el('rec-badge');
  const recTimer = el('rec-timer');
  const btnExportVideo = el('btn-export-video');

  // Inspector DOM
  const noSelection = el('no-selection');
  const elementConfigPanel = el('element-config');
  const elTypeBadge = el('el-type');
  const elNameTitle = el('el-name');
  const elIdCode = el('el-id');

  const cfgDecisionEnabled = el('cfg-decision-enabled');
  const decisionBody = el('decision-body');
  const cfgDecisionPrompt = el('cfg-decision-prompt');
  const cfgDecisionDisplay = el('cfg-decision-display');
  const choicesList = el('choices-list');
  const btnAddChoice = el('btn-add-choice');

  const cfgAnimOverride = el('cfg-anim-override');
  const elAnimBody = el('el-anim-body');
  const cfgElDwell = el('cfg-el-dwell');
  const cfgElDwellVal = el('cfg-el-dwell-val');
  const cfgElEffect = el('cfg-el-effect');
  const cfgElTokenColor = el('cfg-el-token-color');
  const btnResetElColor = el('btn-reset-el-color');

  // Draw.io Style Inspector DOM
  const stFillEnabled = el('st-fill-enabled');
  const stFillColor = el('st-fill-color');
  const stGradientEnabled = el('st-gradient-enabled');
  const stGradientWrap = el('st-gradient-wrap');
  const stGradientColor = el('st-gradient-color');
  const stGradientDir = el('st-gradient-dir');
  const stLineEnabled = el('st-line-enabled');
  const stLineColor = el('st-line-color');
  const stLineStyle = el('st-line-style');
  const stLineWidth = el('st-line-width');
  const stOpacity = el('st-opacity');
  const stOpacityVal = el('st-opacity-val');
  const stRounded = el('st-rounded');
  const stShadow = el('st-shadow');
  const stGlass = el('st-glass');
  const btnResetStyle = el('btn-reset-style');

  // Draw.io Text & Font Inspector DOM
  const txFontFamily = el('tx-font-family');
  const txBold = el('tx-bold');
  const txItalic = el('tx-italic');
  const txUnderline = el('tx-underline');
  const txFontSize = el('tx-font-size');
  const txPosition = el('tx-position');
  const txBgEnabled = el('tx-bg-enabled');
  const txBgColor = el('tx-bg-color');
  const txColorEnabled = el('tx-color-enabled');
  const txColor = el('tx-color');
  const txShadow = el('tx-shadow');
  const txPadding = el('tx-padding');
  const txOpacity = el('tx-opacity');
  const txOpacityVal = el('tx-opacity-val');
  const btnResetText = el('btn-reset-text');

  // Global Animation DOM
  const animSpeed = el('anim-speed');
  const animSpeedVal = el('anim-speed-val');
  const animEasing = el('anim-easing');
  const animDwell = el('anim-dwell');
  const animDwellVal = el('anim-dwell-val');
  const animTokenShape = el('anim-token-shape');
  const animTokenSize = el('anim-token-size');
  const animTokenSizeVal = el('anim-token-size-val');
  const animTokenColor = el('anim-token-color');
  const animFlowColor = el('anim-flow-color');
  const animGlow = el('anim-glow');
  const animTrail = el('anim-trail');
  const animHighlightVisited = el('anim-highlight-visited');

  // Log & Modal DOM
  const logList = el('log-list');
  const logCount = el('log-count');
  const btnClearLog = el('btn-clear-log');
  const modalBackdrop = el('decision-modal-backdrop');
  const modalElLabel = el('modal-el-label');
  const modalPrompt = el('modal-prompt');
  const modalChoices = el('modal-choices');
  const toastEl = el('toast');

  // --- Utilities ---
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function saveState() {
    try {
      localStorage.setItem('bpmn_studio_configs', JSON.stringify(elementConfigs));
      localStorage.setItem('bpmn_studio_anim', JSON.stringify(animSettings));
    } catch (_) {}
  }

  function loadSavedSettings() {
    try {
      const savedAnim = localStorage.getItem('bpmn_studio_anim');
      if (savedAnim) Object.assign(animSettings, JSON.parse(savedAnim));
      const savedCfg = localStorage.getItem('bpmn_studio_configs');
      if (savedCfg) elementConfigs = JSON.parse(savedCfg);
    } catch (_) {}
    syncGlobalAnimUI();
  }

  function getDefaultStyle() {
    return {
      customized: false,
      fillEnabled: true,
      fillColor: '#ffffff',
      gradientEnabled: false,
      gradientColor: '#dbeafe',
      gradientDir: 'south',
      lineEnabled: true,
      lineColor: '#000000',
      lineStyle: 'solid',
      lineWidth: 2,
      opacity: 100,
      rounded: true,
      shadow: false,
      glass: false
    };
  }

  function getDefaultTextStyle() {
    return {
      customized: false,
      fontFamily: 'Helvetica, Arial, sans-serif',
      bold: false,
      italic: false,
      underline: false,
      fontSize: 12,
      hAlign: 'center',
      vAlign: 'middle',
      position: 'center',
      bgEnabled: false,
      bgColor: '#fffbeb',
      colorEnabled: true,
      color: '#000000',
      shadow: false,
      padding: 4,
      opacity: 100
    };
  }

  function getDefaultElementConfig(element) {
    const outgoing = (element && element.outgoing) || [];
    return {
      decision: {
        enabled: false,
        prompt: `Pilih jalur untuk "${getElementLabel(element)}"?`,
        display: 'overlay',
        choices: [
          { label: 'Yes', color: 'green', targetFlowId: outgoing[0] ? outgoing[0].id : '__ALL__' },
          { label: 'No', color: 'red', targetFlowId: outgoing[1] ? outgoing[1].id : '__STOP__' }
        ]
      },
      animation: {
        override: false,
        dwellMs: 400,
        effect: 'pulse',
        tokenColor: animSettings.tokenColor
      },
      style: getDefaultStyle(),
      textStyle: getDefaultTextStyle()
    };
  }

  function getElementConfig(element) {
    if (!element) return null;
    if (!elementConfigs[element.id]) {
      elementConfigs[element.id] = getDefaultElementConfig(element);
    } else {
      if (!elementConfigs[element.id].style) elementConfigs[element.id].style = getDefaultStyle();
      if (!elementConfigs[element.id].textStyle) elementConfigs[element.id].textStyle = getDefaultTextStyle();
    }
    return elementConfigs[element.id];
  }

  function getElementLabel(element) {
    if (!element) return 'Elemen';
    return (element.businessObject && element.businessObject.name) || element.id;
  }

  function isConfigurableElement(element) {
    if (!element || !element.type) return false;
    if (element.type === 'bpmn:Process' || element.type === 'bpmn:Collaboration' || element.type === 'label') {
      return false;
    }
    if (element.type === 'bpmn:SequenceFlow' || element.type === 'bpmn:Association') {
      return false;
    }
    return true;
  }

  // --- Tabs ---
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      el(btn.dataset.tab).classList.add('active');
    });
  });

  // --- Mode Switching ---
  function setMode(nextMode) {
    if (mode === 'native' && nextMode !== 'native') {
      toggleNativeSimulation(false);
    }
    if (mode === 'sim' && nextMode !== 'sim') {
      resetSimulation();
    }

    mode = nextMode;
    document.body.classList.toggle('sim-mode', mode === 'sim');
    btnModeDesign.classList.toggle('active', mode === 'design');
    btnModeSim.classList.toggle('active', mode === 'sim');
    btnModeNative.classList.toggle('active', mode === 'native');

    simControls.classList.toggle('hidden', mode !== 'sim');

    if (mode === 'native') {
      toggleNativeSimulation(true);
      showToast('Mode Native bpmn-js-token-simulation aktif');
    } else if (mode === 'sim') {
      renderStartEventTriggers();
      showToast('Klik ▶ Start atau ikon ▶ di StartEvent untuk simulasi');
    } else {
      clearSimulationOverlays();
    }
  }

  function toggleNativeSimulation(active) {
    try {
      const toggleMode = modeler.get('toggleMode', false);
      if (toggleMode) {
        toggleMode.toggleMode(active);
      } else if (active) {
        showToast('Module native token-simulation tidak tersedia di CDN saat ini');
      }
    } catch (err) {
      console.warn('Native toggleMode error:', err);
    }
  }

  btnModeDesign.addEventListener('click', () => setMode('design'));
  btnModeSim.addEventListener('click', () => setMode('sim'));
  btnModeNative.addEventListener('click', () => setMode('native'));

  // --- Diagram Loading & Exporting ---
  async function loadDiagram(xml, customConfigs) {
    resetSimulation();
    try {
      await modeler.importXML(xml);
      canvas.zoom('fit-viewport', 'auto');
      if (customConfigs) {
        elementConfigs = JSON.parse(JSON.stringify(customConfigs));
      } else {
        extractConfigsFromXml();
      }
      saveState();
      refreshAllDecisionBadges();
      applyAllElementStyles();
      selectElement(null);
    } catch (err) {
      console.error('Import XML error:', err);
      showToast('Gagal memuat diagram BPMN');
    }
  }

  function extractConfigsFromXml() {
    try {
      const defs = modeler.getDefinitions();
      const root = defs && defs.rootElements && defs.rootElements[0];
      if (!root || !root.documentation) return;
      for (const doc of root.documentation) {
        if (doc.text && doc.text.startsWith('BPMN_STUDIO_CONFIG:')) {
          const parsed = JSON.parse(doc.text.replace('BPMN_STUDIO_CONFIG:', ''));
          if (parsed.elementConfigs) elementConfigs = parsed.elementConfigs;
          if (parsed.animSettings) Object.assign(animSettings, parsed.animSettings);
          syncGlobalAnimUI();
          break;
        }
      }
    } catch (err) {
      console.warn('Could not parse embedded studio config:', err);
    }
  }

  async function buildFullBpmnXml() {
    const defs = modeler.getDefinitions();
    const root = defs && defs.rootElements && defs.rootElements[0];
    const bpmnFactory = modeler.get('bpmnFactory');
    if (root && bpmnFactory) {
      const payload = 'BPMN_STUDIO_CONFIG:' + JSON.stringify({ elementConfigs, animSettings });
      root.documentation = (root.documentation || []).filter(
        (d) => !(d.text && d.text.startsWith('BPMN_STUDIO_CONFIG:'))
      );
      const docEl = bpmnFactory.create('bpmn:Documentation', { text: payload });
      root.documentation.push(docEl);
    }
    const { xml } = await modeler.saveXML({ format: true });
    return xml;
  }

  async function exportBpmnXml() {
    try {
      const xml = await buildFullBpmnXml();
      downloadFile('diagram-token-studio.bpmn', xml, 'application/xml');
      showToast('File .bpmn berhasil diexport (beserta konfigurasi Yes/No)');
    } catch (err) {
      console.error(err);
      showToast('Gagal export XML');
    }
  }

  // --- Opened File State & Save Changes ---
  let currentFileHandle = null;
  let currentFileName = null;
  let hasUnsavedChanges = false;
  const btnSaveFile = el('btn-save-file');
  const btnOpenFile = el('btn-open-file');
  const btnAddFreeText = el('btn-add-freetext');

  function updateSaveButtonUI() {
    if (!currentFileName && !currentFileHandle) {
      btnSaveFile.classList.add('hidden');
      return;
    }
    btnSaveFile.classList.remove('hidden');
    btnSaveFile.textContent = hasUnsavedChanges ? '💾 Simpan *' : '💾 Simpan';
    btnSaveFile.title = `Simpan perubahan ke ${currentFileName || 'file'} (Cmd+S / Ctrl+S)`;
  }

  function markDirty() {
    if (!currentFileName && !currentFileHandle) return;
    hasUnsavedChanges = true;
    updateSaveButtonUI();
  }

  eventBus.on('commandStack.changed', markDirty);

  async function saveToOpenedFile() {
    if (!currentFileName && !currentFileHandle) {
      await exportBpmnXml();
      return;
    }
    try {
      const xml = await buildFullBpmnXml();
      if (currentFileHandle && typeof currentFileHandle.createWritable === 'function') {
        const writable = await currentFileHandle.createWritable();
        await writable.write(xml);
        await writable.close();
        hasUnsavedChanges = false;
        updateSaveButtonUI();
        showToast(`Perubahan disimpan ke ${currentFileName}`);
      } else {
        downloadFile(currentFileName || 'diagram-token-studio.bpmn', xml, 'application/xml');
        hasUnsavedChanges = false;
        updateSaveButtonUI();
        showToast(`File ${currentFileName} didownload dengan perubahan terbaru`);
      }
    } catch (err) {
      console.error('Save file error:', err);
      showToast('Gagal menyimpan perubahan ke file');
    }
  }

  btnSaveFile.addEventListener('click', saveToOpenedFile);

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (currentFileHandle || currentFileName) {
        e.preventDefault();
        saveToOpenedFile();
      }
    }
  });

  btnOpenFile.addEventListener('click', async () => {
    if (typeof window.showOpenFilePicker === 'function') {
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'BPMN / XML Files', accept: { 'application/xml': ['.bpmn', '.xml'] } }],
          multiple: false
        });
        if (!handle) return;
        const file = await handle.getFile();
        const text = await file.text();
        currentFileHandle = handle;
        currentFileName = file.name;
        hasUnsavedChanges = false;
        updateSaveButtonUI();
        await loadDiagram(text, null);
        showToast(`File "${file.name}" dibuka`);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        console.warn('showOpenFilePicker fallback:', err);
      }
    }
    el('file-import').click();
  });

  // --- Add Free Text Element ---
  btnAddFreeText.addEventListener('click', () => {
    if (mode !== 'design') setMode('design');
    try {
      const elementFactory = modeler.get('elementFactory');
      const modeling = modeler.get('modeling');
      const selection = modeler.get('selection');
      const directEditing = modeler.get('directEditing');

      const viewbox = canvas.viewbox();
      const cx = viewbox.x + viewbox.width / 2 - 80;
      const cy = viewbox.y + viewbox.height / 2 - 20;

      const shape = elementFactory.createShape({
        type: 'bpmn:TextAnnotation',
        width: 160,
        height: 40
      });

      const created = modeling.createShape(shape, { x: cx, y: cy }, canvas.getRootElement());
      modeling.updateProperties(created, { text: 'Teks Bebas' });

      const cfg = getElementConfig(created);
      cfg.style = Object.assign(getDefaultStyle(), {
        customized: true,
        fillEnabled: false,
        lineEnabled: false
      });
      applyElementStyle(created);
      saveState();

      selection.select(created);
      showToast('Free Text ditambahkan — seret untuk geser, klik 2x untuk edit teks');
    } catch (err) {
      console.error('Add Free Text error:', err);
      showToast('Gagal menambahkan Free Text');
    }
  });

  async function exportSvg() {
    try {
      const { svg } = await modeler.saveSVG();
      downloadFile('diagram.svg', svg, 'image/svg+xml');
      showToast('File SVG berhasil diexport');
    } catch (err) {
      showToast('Gagal export SVG');
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  el('btn-new').addEventListener('click', async () => {
    resetSimulation();
    currentFileHandle = null;
    currentFileName = null;
    hasUnsavedChanges = false;
    updateSaveButtonUI();
    elementConfigs = {};
    await modeler.createDiagram();
    canvas.zoom('fit-viewport', 'auto');
    saveState();
    selectElement(null);
    showToast('Diagram baru dibuat');
  });

  el('btn-sample').addEventListener('click', () => {
    currentFileHandle = null;
    currentFileName = null;
    hasUnsavedChanges = false;
    updateSaveButtonUI();
    loadDiagram(window.SAMPLE_BPMN_XML, window.SAMPLE_ELEMENT_CONFIGS);
    showToast('Contoh diagram Yes/No dimuat');
  });

  el('file-import').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    currentFileHandle = null;
    currentFileName = file.name;
    hasUnsavedChanges = false;
    updateSaveButtonUI();
    const reader = new FileReader();
    reader.onload = () => loadDiagram(reader.result, null);
    reader.readAsText(file);
    e.target.value = '';
  });

  el('btn-export-xml').addEventListener('click', exportBpmnXml);
  el('btn-export-svg').addEventListener('click', exportSvg);

  // Zoom controls
  el('btn-zoom-in').addEventListener('click', () => canvas.zoom(canvas.zoom() * 1.15));
  el('btn-zoom-out').addEventListener('click', () => canvas.zoom(canvas.zoom() / 1.15));
  el('btn-zoom-fit').addEventListener('click', () => canvas.zoom('fit-viewport', 'auto'));

  // --- Element Selection & Inspector ---
  eventBus.on('selection.changed', (e) => {
    const first = e.newSelection && e.newSelection[0];
    selectElement(isConfigurableElement(first) ? first : null);
  });

  eventBus.on('element.changed', (e) => {
    if (selectedElement && e.element && e.element.id === selectedElement.id) {
      selectElement(e.element);
    }
    refreshElementDecisionBadge(e.element);
    applyElementStyle(e.element);
    applyElementTextStyle(e.element);
  });

  function selectElement(element) {
    selectedElement = element;
    if (!element) {
      noSelection.classList.remove('hidden');
      elementConfigPanel.classList.add('hidden');
      return;
    }

    noSelection.classList.add('hidden');
    elementConfigPanel.classList.remove('hidden');

    elTypeBadge.textContent = element.type.replace('bpmn:', '');
    elNameTitle.textContent = getElementLabel(element);
    elIdCode.textContent = element.id;

    const cfg = getElementConfig(element);

    // Style fields
    const st = cfg.style || getDefaultStyle();
    stFillEnabled.checked = st.fillEnabled !== false;
    stFillColor.value = st.fillColor || '#ffffff';
    stGradientEnabled.checked = !!st.gradientEnabled;
    stGradientWrap.classList.toggle('hidden', !st.gradientEnabled);
    stGradientColor.value = st.gradientColor || '#dbeafe';
    stGradientDir.value = st.gradientDir || 'south';
    stLineEnabled.checked = st.lineEnabled !== false;
    stLineColor.value = st.lineColor || '#000000';
    stLineStyle.value = st.lineStyle || 'solid';
    stLineWidth.value = st.lineWidth ?? 2;
    stOpacity.value = st.opacity ?? 100;
    stOpacityVal.textContent = stOpacity.value;
    stRounded.checked = st.rounded !== false;
    stShadow.checked = !!st.shadow;
    stGlass.checked = !!st.glass;

    // Text & Font fields
    const tx = cfg.textStyle || getDefaultTextStyle();
    txFontFamily.value = tx.fontFamily || 'Helvetica, Arial, sans-serif';
    txBold.classList.toggle('active', !!tx.bold);
    txItalic.classList.toggle('active', !!tx.italic);
    txUnderline.classList.toggle('active', !!tx.underline);
    txFontSize.value = tx.fontSize ?? 12;
    document.querySelectorAll('#tx-halign-group .fmt-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.halign === (tx.hAlign || 'center'));
    });
    document.querySelectorAll('#tx-valign-group .fmt-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.valign === (tx.vAlign || 'middle'));
    });
    txPosition.value = tx.position || 'center';
    txBgEnabled.checked = !!tx.bgEnabled;
    txBgColor.value = tx.bgColor || '#fffbeb';
    txColorEnabled.checked = tx.colorEnabled !== false;
    txColor.value = tx.color || '#000000';
    txShadow.checked = !!tx.shadow;
    txPadding.value = tx.padding ?? 4;
    txOpacity.value = tx.opacity ?? 100;
    txOpacityVal.textContent = txOpacity.value;

    // Decision fields
    cfgDecisionEnabled.checked = !!cfg.decision.enabled;
    decisionBody.classList.toggle('hidden', !cfg.decision.enabled);
    cfgDecisionPrompt.value = cfg.decision.prompt || '';
    cfgDecisionDisplay.value = cfg.decision.display || 'overlay';
    renderChoicesList(element, cfg);

    // Per-element animation fields
    cfgAnimOverride.checked = !!cfg.animation.override;
    elAnimBody.classList.toggle('hidden', !cfg.animation.override);
    cfgElDwell.value = cfg.animation.dwellMs ?? 400;
    cfgElDwellVal.textContent = cfgElDwell.value;
    cfgElEffect.value = cfg.animation.effect || 'pulse';
    cfgElTokenColor.value = cfg.animation.tokenColor || animSettings.tokenColor;
  }

  function renderChoicesList(element, cfg) {
    choicesList.innerHTML = '';
    const outgoing = element.outgoing || [];

    cfg.decision.choices.forEach((choice, idx) => {
      const item = document.createElement('div');
      item.className = 'choice-item';

      const top = document.createElement('div');
      top.className = 'choice-top';

      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.value = choice.label;
      labelInput.placeholder = 'Label tombol (mis: Yes)';
      labelInput.addEventListener('input', () => {
        choice.label = labelInput.value;
        saveState();
      });

      const colorSelect = document.createElement('select');
      [
        ['green', 'Hijau'],
        ['red', 'Merah'],
        ['blue', 'Biru'],
        ['amber', 'Kuning'],
        ['slate', 'Abu']
      ].forEach(([val, text]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = text;
        if (choice.color === val) opt.selected = true;
        colorSelect.appendChild(opt);
      });
      colorSelect.addEventListener('change', () => {
        choice.color = colorSelect.value;
        saveState();
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'choice-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Hapus pilihan';
      removeBtn.addEventListener('click', () => {
        cfg.decision.choices.splice(idx, 1);
        saveState();
        renderChoicesList(element, cfg);
      });

      top.append(labelInput, colorSelect, removeBtn);

      const flowSelect = document.createElement('select');
      flowSelect.className = 'choice-flow-select';

      outgoing.forEach((flow) => {
        const target = flow.target;
        const flowName = (flow.businessObject && flow.businessObject.name) || flow.id;
        const targetName = target ? getElementLabel(target) : '?';
        const opt = document.createElement('option');
        opt.value = flow.id;
        opt.textContent = `Arahkan ke: ${flowName} → ${targetName}`;
        if (choice.targetFlowId === flow.id) opt.selected = true;
        flowSelect.appendChild(opt);
      });

      const allOpt = document.createElement('option');
      allOpt.value = '__ALL__';
      allOpt.textContent = 'Semua Outgoing Flow (Lanjutkan)';
      if (choice.targetFlowId === '__ALL__') allOpt.selected = true;
      flowSelect.appendChild(allOpt);

      const stopOpt = document.createElement('option');
      stopOpt.value = '__STOP__';
      stopOpt.textContent = 'Hentikan Token (Stop)';
      if (choice.targetFlowId === '__STOP__') stopOpt.selected = true;
      flowSelect.appendChild(stopOpt);

      flowSelect.addEventListener('change', () => {
        choice.targetFlowId = flowSelect.value;
        saveState();
      });

      item.append(top, flowSelect);
      choicesList.appendChild(item);
    });
  }

  // Element Config Event Listeners
  cfgDecisionEnabled.addEventListener('change', () => {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.decision.enabled = cfgDecisionEnabled.checked;
    decisionBody.classList.toggle('hidden', !cfg.decision.enabled);
    saveState();
    refreshElementDecisionBadge(selectedElement);
  });

  cfgDecisionPrompt.addEventListener('input', () => {
    if (!selectedElement) return;
    getElementConfig(selectedElement).decision.prompt = cfgDecisionPrompt.value;
    saveState();
  });

  cfgDecisionDisplay.addEventListener('change', () => {
    if (!selectedElement) return;
    getElementConfig(selectedElement).decision.display = cfgDecisionDisplay.value;
    saveState();
  });

  btnAddChoice.addEventListener('click', () => {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    const outgoing = selectedElement.outgoing || [];
    const nextFlow = outgoing[cfg.decision.choices.length];
    cfg.decision.choices.push({
      label: `Pilihan ${cfg.decision.choices.length + 1}`,
      color: 'blue',
      targetFlowId: nextFlow ? nextFlow.id : '__ALL__'
    });
    saveState();
    renderChoicesList(selectedElement, cfg);
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedElement) return;
      const cfg = getElementConfig(selectedElement);
      const outgoing = selectedElement.outgoing || [];
      const f0 = outgoing[0] ? outgoing[0].id : '__ALL__';
      const f1 = outgoing[1] ? outgoing[1].id : '__STOP__';
      const f2 = outgoing[2] ? outgoing[2].id : '__STOP__';

      if (btn.dataset.preset === 'yesno') {
        cfg.decision.choices = [
          { label: 'Yes', color: 'green', targetFlowId: f0 },
          { label: 'No', color: 'red', targetFlowId: f1 }
        ];
      } else if (btn.dataset.preset === 'approve') {
        cfg.decision.choices = [
          { label: 'Approve', color: 'green', targetFlowId: f0 },
          { label: 'Reject', color: 'red', targetFlowId: f1 }
        ];
      } else if (btn.dataset.preset === 'passfail') {
        cfg.decision.choices = [
          { label: 'Pass', color: 'green', targetFlowId: f0 },
          { label: 'Fail', color: 'red', targetFlowId: f1 },
          { label: 'Retry', color: 'amber', targetFlowId: f2 }
        ];
      }
      saveState();
      renderChoicesList(selectedElement, cfg);
    });
  });

  cfgAnimOverride.addEventListener('change', () => {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.animation.override = cfgAnimOverride.checked;
    elAnimBody.classList.toggle('hidden', !cfg.animation.override);
    saveState();
  });

  cfgElDwell.addEventListener('input', () => {
    cfgElDwellVal.textContent = cfgElDwell.value;
    if (!selectedElement) return;
    getElementConfig(selectedElement).animation.dwellMs = Number(cfgElDwell.value);
    saveState();
  });

  cfgElEffect.addEventListener('change', () => {
    if (!selectedElement) return;
    getElementConfig(selectedElement).animation.effect = cfgElEffect.value;
    saveState();
  });

  cfgElTokenColor.addEventListener('input', () => {
    if (!selectedElement) return;
    getElementConfig(selectedElement).animation.tokenColor = cfgElTokenColor.value;
    saveState();
  });

  btnResetElColor.addEventListener('click', () => {
    if (!selectedElement) return;
    cfgElTokenColor.value = animSettings.tokenColor;
    getElementConfig(selectedElement).animation.tokenColor = animSettings.tokenColor;
    saveState();
  });

  // --- Draw.io Style Engine ---
  function ensureSvgDefs() {
    const svg = document.querySelector('#canvas .djs-container > svg');
    if (!svg) return null;
    let defs = svg.querySelector('defs.custom-style-defs');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.setAttribute('class', 'custom-style-defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    return defs;
  }

  function applyElementStyle(element) {
    if (!element || !element.id) return;
    const cfg = elementConfigs[element.id];
    const st = cfg && cfg.style;
    if (!st || !st.customized) return;

    const gfx = elementRegistry.getGraphics(element.id);
    const visual = gfx && gfx.querySelector('.djs-visual');
    if (!visual) return;

    const mainShape = visual.querySelector(':scope > rect, :scope > circle, :scope > polygon, :scope > path');
    if (!mainShape) return;

    // Opacity
    gfx.style.opacity = String((st.opacity ?? 100) / 100);

    // Fill & Gradient
    if (st.fillEnabled === false) {
      mainShape.style.fill = 'transparent';
    } else if (st.gradientEnabled) {
      const defs = ensureSvgDefs();
      if (defs) {
        const gradId = `custom-grad-${element.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        let grad = defs.querySelector(`#${gradId}`);
        if (!grad) {
          grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
          grad.setAttribute('id', gradId);
          defs.appendChild(grad);
        }
        const dir = st.gradientDir || 'south';
        grad.setAttribute('x1', dir === 'east' ? '0%' : '0%');
        grad.setAttribute('y1', dir === 'north' ? '100%' : '0%');
        grad.setAttribute('x2', dir === 'east' ? '100%' : '0%');
        grad.setAttribute('y2', dir === 'south' ? '100%' : '0%');
        grad.innerHTML = `
          <stop offset="0%" stop-color="${st.fillColor || '#ffffff'}" />
          <stop offset="100%" stop-color="${st.gradientColor || '#dbeafe'}" />
        `;
        mainShape.style.fill = `url(#${gradId})`;
      }
    } else {
      mainShape.style.fill = st.fillColor || '#ffffff';
    }

    // Line (Stroke, Width, Dash)
    const strokeTargets =
      element.type === 'bpmn:TextAnnotation'
        ? visual.querySelectorAll(':scope > rect, :scope > path')
        : [mainShape];

    if (st.lineEnabled === false) {
      strokeTargets.forEach((sh) => { sh.style.stroke = 'none'; });
    } else {
      strokeTargets.forEach((sh) => {
        sh.style.stroke = st.lineColor || '#000000';
        sh.style.strokeWidth = `${st.lineWidth ?? 2}px`;
        if (st.lineStyle === 'dashed') {
          sh.style.strokeDasharray = '6 4';
        } else if (st.lineStyle === 'dotted') {
          sh.style.strokeDasharray = '2 3';
        } else {
          sh.style.strokeDasharray = 'none';
        }
      });
    }

    // Rounded (for rectangular shapes like Tasks)
    if (mainShape.tagName.toLowerCase() === 'rect') {
      const r = st.rounded === false ? '0' : '10';
      mainShape.setAttribute('rx', r);
      mainShape.setAttribute('ry', r);
    }

    // Shadow
    visual.style.filter = st.shadow ? 'drop-shadow(2px 3px 4px rgba(15, 23, 42, 0.25))' : '';

    // Glass effect
    const oldGlass = visual.querySelector('.custom-glass-sheen');
    if (oldGlass) oldGlass.remove();
    if (st.glass && element.width && element.height) {
      const glassRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      glassRect.setAttribute('class', 'custom-glass-sheen');
      glassRect.setAttribute('x', '2');
      glassRect.setAttribute('y', '2');
      glassRect.setAttribute('width', String(Math.max(4, element.width - 4)));
      glassRect.setAttribute('height', String(Math.max(4, element.height * 0.45)));
      glassRect.setAttribute('rx', st.rounded === false ? '0' : '8');
      glassRect.setAttribute('fill', 'rgba(255, 255, 255, 0.42)');
      glassRect.setAttribute('pointer-events', 'none');
      visual.appendChild(glassRect);
    }
  }

  function applyAllElementStyles() {
    elementRegistry.forEach((element) => {
      if (isConfigurableElement(element)) {
        applyElementStyle(element);
        applyElementTextStyle(element);
      }
    });
  }

  function updateSelectedStyle(mutator) {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.style.customized = true;
    mutator(cfg.style);
    applyElementStyle(selectedElement);
    saveState();
  }

  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedElement) return;
      const fill = btn.dataset.fill;
      const stroke = btn.dataset.stroke;
      stFillEnabled.checked = true;
      stFillColor.value = fill;
      stLineEnabled.checked = true;
      stLineColor.value = stroke;
      updateSelectedStyle((s) => {
        s.fillEnabled = true;
        s.fillColor = fill;
        s.lineEnabled = true;
        s.lineColor = stroke;
      });
    });
  });

  stFillEnabled.addEventListener('change', () => updateSelectedStyle((s) => { s.fillEnabled = stFillEnabled.checked; }));
  stFillColor.addEventListener('input', () => updateSelectedStyle((s) => { s.fillColor = stFillColor.value; s.fillEnabled = true; stFillEnabled.checked = true; }));
  stGradientEnabled.addEventListener('change', () => {
    stGradientWrap.classList.toggle('hidden', !stGradientEnabled.checked);
    updateSelectedStyle((s) => { s.gradientEnabled = stGradientEnabled.checked; });
  });
  stGradientColor.addEventListener('input', () => updateSelectedStyle((s) => { s.gradientColor = stGradientColor.value; }));
  stGradientDir.addEventListener('change', () => updateSelectedStyle((s) => { s.gradientDir = stGradientDir.value; }));
  stLineEnabled.addEventListener('change', () => updateSelectedStyle((s) => { s.lineEnabled = stLineEnabled.checked; }));
  stLineColor.addEventListener('input', () => updateSelectedStyle((s) => { s.lineColor = stLineColor.value; s.lineEnabled = true; stLineEnabled.checked = true; }));
  stLineStyle.addEventListener('change', () => updateSelectedStyle((s) => { s.lineStyle = stLineStyle.value; }));
  stLineWidth.addEventListener('input', () => updateSelectedStyle((s) => { s.lineWidth = Math.max(1, Math.min(10, Number(stLineWidth.value) || 1)); }));
  stOpacity.addEventListener('input', () => {
    stOpacityVal.textContent = stOpacity.value;
    updateSelectedStyle((s) => { s.opacity = Number(stOpacity.value); });
  });
  stRounded.addEventListener('change', () => updateSelectedStyle((s) => { s.rounded = stRounded.checked; }));
  stShadow.addEventListener('change', () => updateSelectedStyle((s) => { s.shadow = stShadow.checked; }));
  stGlass.addEventListener('change', () => updateSelectedStyle((s) => { s.glass = stGlass.checked; }));

  btnResetStyle.addEventListener('click', () => {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.style = getDefaultStyle();
    const gfx = elementRegistry.getGraphics(selectedElement.id);
    const visual = gfx && gfx.querySelector('.djs-visual');
    if (gfx) gfx.style.opacity = '';
    if (visual) {
      visual.style.filter = '';
      const oldGlass = visual.querySelector('.custom-glass-sheen');
      if (oldGlass) oldGlass.remove();
      const mainShape = visual.querySelector(':scope > rect, :scope > circle, :scope > polygon, :scope > path');
      if (mainShape) {
        mainShape.style.fill = '';
        mainShape.style.stroke = '';
        mainShape.style.strokeWidth = '';
        mainShape.style.strokeDasharray = '';
        if (mainShape.tagName.toLowerCase() === 'rect') {
          mainShape.setAttribute('rx', '10');
          mainShape.setAttribute('ry', '10');
        }
      }
    }
    selectElement(selectedElement);
    saveState();
    showToast('Style elemen dikembalikan ke default');
  });

  // --- Draw.io Text & Font Engine ---
  function getLabelTargets(element) {
    const targets = [];
    const gfx = elementRegistry.getGraphics(element.id);
    if (gfx) {
      const t = gfx.querySelector('.djs-visual text.djs-label');
      if (t) targets.push({ visual: gfx.querySelector('.djs-visual'), textEl: t, isExternal: false });
    }
    if (element.label) {
      const lgfx = elementRegistry.getGraphics(element.label.id);
      if (lgfx) {
        const t = lgfx.querySelector('.djs-visual text.djs-label');
        if (t) targets.push({ visual: lgfx.querySelector('.djs-visual'), textEl: t, isExternal: true });
      }
    }
    return targets;
  }

  function getTopLeftIconBottom(visual, element) {
    if (!visual || !element || !element.width || !element.height) return 0;
    // Only typed Tasks (UserTask, ServiceTask, ScriptTask, etc.) have a top-left icon
    if (!element.type || !element.type.endsWith('Task') || element.type === 'bpmn:Task') {
      return 0;
    }
    let maxBottom = 0;
    const children = Array.from(visual.children);
    // Skip index 0 (main rect/shape) and any text/rect/custom overlays
    for (let i = 1; i < children.length; i++) {
      const ch = children[i];
      const tag = ch.tagName.toLowerCase();
      if (
        tag === 'text' ||
        tag === 'rect' ||
        ch.classList.contains('custom-glass-sheen') ||
        ch.classList.contains('custom-text-bg')
      ) {
        continue;
      }
      try {
        const b = ch.getBBox();
        if (b.width > 0 && b.height > 0 && b.y < element.height * 0.45 && b.x < element.width * 0.45) {
          maxBottom = Math.max(maxBottom, b.y + b.height);
        }
      } catch (_) {}
    }
    return maxBottom;
  }

  function applyElementTextStyle(element) {
    if (!element || !element.id) return;
    const cfg = elementConfigs[element.id];
    const tx = cfg && cfg.textStyle;
    const isCustomized = !!(tx && tx.customized);

    const targets = getLabelTargets(element);
    targets.forEach(({ visual, textEl, isExternal }) => {
      if (isCustomized) {
        textEl.style.fontFamily = tx.fontFamily || 'Helvetica, Arial, sans-serif';
        textEl.style.fontSize = `${tx.fontSize ?? 12}px`;
        textEl.style.fontWeight = tx.bold ? '700' : '400';
        textEl.style.fontStyle = tx.italic ? 'italic' : 'normal';
        textEl.style.textDecoration = tx.underline ? 'underline' : 'none';
        textEl.style.fill = tx.colorEnabled === false ? 'transparent' : (tx.color || '#000000');
        textEl.style.opacity = String((tx.opacity ?? 100) / 100);
        textEl.style.filter = tx.shadow ? 'drop-shadow(1px 1px 2px rgba(15, 23, 42, 0.38))' : '';
      }

      // Horizontal & vertical positioning + icon collision avoidance for internal labels
      if (!isExternal && element.width && element.height) {
        let dx = 0;
        let dy = 0;

        if (isCustomized) {
          const pad = Number(tx.padding ?? 4);
          const hAlign = tx.hAlign || 'center';
          const anchor = hAlign === 'left' ? 'start' : hAlign === 'right' ? 'end' : 'middle';
          const targetX = hAlign === 'left' ? pad + 6 : hAlign === 'right' ? element.width - pad - 6 : element.width / 2;

          textEl.setAttribute('text-anchor', anchor);
          textEl.querySelectorAll('tspan').forEach((sp) => {
            sp.setAttribute('x', String(targetX));
          });

          const pos = tx.position || 'center';
          const vAlign = tx.vAlign || 'middle';
          if (pos === 'top' || vAlign === 'top') {
            dy = -(element.height * 0.25) + pad;
          } else if (pos === 'bottom' || vAlign === 'bottom') {
            dy = element.height * 0.25 - pad;
          }
          if (pos === 'left') dx = -(element.width * 0.2);
          else if (pos === 'right') dx = element.width * 0.2;
        }

        // Prevent text from overlapping top-left task icon (e.g. ServiceTask gears, UserTask icon)
        const iconBottom = getTopLeftIconBottom(visual, element);
        if (iconBottom > 0) {
          textEl.removeAttribute('transform');
          try {
            const baseBox = textEl.getBBox();
            const safeTop = iconBottom + 6;
            if (baseBox.y + dy < safeTop) {
              dy = safeTop - baseBox.y;
            }
          } catch (_) {}
        }

        if (dx !== 0 || dy !== 0) {
          textEl.setAttribute('transform', `translate(${dx}, ${dy})`);
        } else {
          textEl.removeAttribute('transform');
        }
      }

      // Background box behind text
      const oldBg = visual.querySelector('.custom-text-bg');
      if (oldBg) oldBg.remove();
      if (isCustomized && tx.bgEnabled) {
        try {
          const bbox = textEl.getBBox();
          const pad = Number(tx.padding ?? 4);
          const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          bgRect.setAttribute('class', 'custom-text-bg');
          bgRect.setAttribute('x', String(bbox.x - pad));
          bgRect.setAttribute('y', String(bbox.y - pad / 2));
          bgRect.setAttribute('width', String(bbox.width + pad * 2));
          bgRect.setAttribute('height', String(bbox.height + pad));
          bgRect.setAttribute('rx', '3');
          bgRect.setAttribute('fill', tx.bgColor || '#fffbeb');
          bgRect.setAttribute('opacity', String((tx.opacity ?? 100) / 100));
          const tf = textEl.getAttribute('transform');
          if (tf) bgRect.setAttribute('transform', tf);
          visual.insertBefore(bgRect, textEl);
        } catch (_) {}
      }
    });
  }

  function updateSelectedTextStyle(mutator) {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.textStyle.customized = true;
    mutator(cfg.textStyle);
    applyElementTextStyle(selectedElement);
    saveState();
  }

  txFontFamily.addEventListener('change', () => updateSelectedTextStyle((t) => { t.fontFamily = txFontFamily.value; }));
  txBold.addEventListener('click', () => {
    txBold.classList.toggle('active');
    updateSelectedTextStyle((t) => { t.bold = txBold.classList.contains('active'); });
  });
  txItalic.addEventListener('click', () => {
    txItalic.classList.toggle('active');
    updateSelectedTextStyle((t) => { t.italic = txItalic.classList.contains('active'); });
  });
  txUnderline.addEventListener('click', () => {
    txUnderline.classList.toggle('active');
    updateSelectedTextStyle((t) => { t.underline = txUnderline.classList.contains('active'); });
  });
  txFontSize.addEventListener('input', () => {
    updateSelectedTextStyle((t) => { t.fontSize = Math.max(8, Math.min(42, Number(txFontSize.value) || 12)); });
  });

  document.querySelectorAll('#tx-halign-group .fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#tx-halign-group .fmt-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateSelectedTextStyle((t) => { t.hAlign = btn.dataset.halign; });
    });
  });

  document.querySelectorAll('#tx-valign-group .fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#tx-valign-group .fmt-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateSelectedTextStyle((t) => { t.vAlign = btn.dataset.valign; });
    });
  });

  txPosition.addEventListener('change', () => updateSelectedTextStyle((t) => { t.position = txPosition.value; }));
  txBgEnabled.addEventListener('change', () => updateSelectedTextStyle((t) => { t.bgEnabled = txBgEnabled.checked; }));
  txBgColor.addEventListener('input', () => updateSelectedTextStyle((t) => { t.bgColor = txBgColor.value; t.bgEnabled = true; txBgEnabled.checked = true; }));
  txColorEnabled.addEventListener('change', () => updateSelectedTextStyle((t) => { t.colorEnabled = txColorEnabled.checked; }));
  txColor.addEventListener('input', () => updateSelectedTextStyle((t) => { t.color = txColor.value; t.colorEnabled = true; txColorEnabled.checked = true; }));
  txShadow.addEventListener('change', () => updateSelectedTextStyle((t) => { t.shadow = txShadow.checked; }));
  txPadding.addEventListener('input', () => updateSelectedTextStyle((t) => { t.padding = Math.max(0, Math.min(24, Number(txPadding.value) || 0)); }));
  txOpacity.addEventListener('input', () => {
    txOpacityVal.textContent = txOpacity.value;
    updateSelectedTextStyle((t) => { t.opacity = Number(txOpacity.value); });
  });

  btnResetText.addEventListener('click', () => {
    if (!selectedElement) return;
    const cfg = getElementConfig(selectedElement);
    cfg.textStyle = getDefaultTextStyle();
    getLabelTargets(selectedElement).forEach(({ visual, textEl }) => {
      textEl.style.fontFamily = '';
      textEl.style.fontSize = '';
      textEl.style.fontWeight = '';
      textEl.style.fontStyle = '';
      textEl.style.textDecoration = '';
      textEl.style.fill = '';
      textEl.style.opacity = '';
      textEl.style.filter = '';
      textEl.removeAttribute('text-anchor');
      textEl.removeAttribute('transform');
      const oldBg = visual.querySelector('.custom-text-bg');
      if (oldBg) oldBg.remove();
    });
    selectElement(selectedElement);
    saveState();
    showToast('Font & teks dikembalikan ke default');
  });

  // --- Global Animation Controls ---
  function syncGlobalAnimUI() {
    animSpeed.value = animSettings.speed;
    animSpeedVal.textContent = `${Number(animSettings.speed).toFixed(1)}x`;
    animEasing.value = animSettings.easing;
    animDwell.value = animSettings.dwellMs;
    animDwellVal.textContent = animSettings.dwellMs;
    animTokenShape.value = animSettings.tokenShape;
    animTokenSize.value = animSettings.tokenSize;
    animTokenSizeVal.textContent = animSettings.tokenSize;
    animTokenColor.value = animSettings.tokenColor;
    animFlowColor.value = animSettings.flowColor;
    animGlow.checked = animSettings.glow;
    animTrail.checked = animSettings.trail;
    animHighlightVisited.checked = animSettings.highlightVisited;

    document.documentElement.style.setProperty('--token-color', animSettings.tokenColor);
    document.documentElement.style.setProperty('--flow-highlight', animSettings.flowColor);
  }

  animSpeed.addEventListener('input', () => {
    animSettings.speed = Number(animSpeed.value);
    animSpeedVal.textContent = `${animSettings.speed.toFixed(1)}x`;
    saveState();
  });

  document.querySelectorAll('.speed-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      animSettings.speed = Number(btn.dataset.speed);
      syncGlobalAnimUI();
      saveState();
    });
  });

  animEasing.addEventListener('change', () => {
    animSettings.easing = animEasing.value;
    saveState();
  });

  animDwell.addEventListener('input', () => {
    animSettings.dwellMs = Number(animDwell.value);
    animDwellVal.textContent = animSettings.dwellMs;
    saveState();
  });

  animTokenShape.addEventListener('change', () => {
    animSettings.tokenShape = animTokenShape.value;
    saveState();
  });

  animTokenSize.addEventListener('input', () => {
    animSettings.tokenSize = Number(animTokenSize.value);
    animTokenSizeVal.textContent = animSettings.tokenSize;
    saveState();
  });

  animTokenColor.addEventListener('input', () => {
    animSettings.tokenColor = animTokenColor.value;
    document.documentElement.style.setProperty('--token-color', animSettings.tokenColor);
    saveState();
  });

  animFlowColor.addEventListener('input', () => {
    animSettings.flowColor = animFlowColor.value;
    document.documentElement.style.setProperty('--flow-highlight', animSettings.flowColor);
    saveState();
  });

  animGlow.addEventListener('change', () => {
    animSettings.glow = animGlow.checked;
    saveState();
  });

  animTrail.addEventListener('change', () => {
    animSettings.trail = animTrail.checked;
    saveState();
  });

  animHighlightVisited.addEventListener('change', () => {
    animSettings.highlightVisited = animHighlightVisited.checked;
    saveState();
  });

  // --- Decision Badges on Canvas (disabled) ---
  function refreshElementDecisionBadge() {}
  function refreshAllDecisionBadges() {}

  // --- Custom Simulation Engine ---
  function getTokenLayer() {
    if (sim.tokenLayer && sim.tokenLayer.parentNode) return sim.tokenLayer;
    if (typeof canvas.getLayer === 'function') {
      sim.tokenLayer = canvas.getLayer('custom-tokens', 100);
      return sim.tokenLayer;
    }
    const baseLayer = canvas.getDefaultLayer();
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    layer.setAttribute('class', 'custom-sim-token-layer');
    baseLayer.appendChild(layer);
    sim.tokenLayer = layer;
    return layer;
  }

  function renderStartEventTriggers() {
    clearStartTriggers();
    const starts = elementRegistry.filter((e) => e.type === 'bpmn:StartEvent');
    starts.forEach((st) => {
      const btn = document.createElement('button');
      btn.className = 'el-start-trigger';
      btn.textContent = '▶ Mulai';
      btn.title = `Mulai simulasi dari ${getElementLabel(st)}`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        startTokenAt(st);
      });
      const id = overlays.add(st.id, 'start-trigger', {
        position: { top: -16, left: -12 },
        html: btn
      });
      sim.overlayIds.push(id);
    });
  }

  function clearStartTriggers() {
    sim.overlayIds.forEach((id) => {
      try { overlays.remove(id); } catch (_) {}
    });
    sim.overlayIds = [];
  }

  function clearSimulationOverlays() {
    clearStartTriggers();
    try { overlays.remove({ type: 'decision-prompt' }); } catch (_) {}
    modalBackdrop.classList.add('hidden');
  }

  function updateTokenCounter() {
    const isBusy = sim.tokens.size > 0;
    activeTokenCount.textContent = sim.tokens.size;
    btnSimStart.disabled = isBusy;
    btnSimPause.disabled = !isBusy;
    btnSimStep.disabled = !isBusy || !sim.paused;
    document.querySelectorAll('.el-start-trigger').forEach((btn) => {
      btn.disabled = isBusy;
    });
    if (!isBusy && sim.running) {
      sim.running = false;
      setTimeout(() => stopRecording(true), 450);
    }
  }

  function addLog(message, type = 'info') {
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    sim.logs.unshift({ time, message, type });
    if (sim.logs.length > 80) sim.logs.pop();
    renderLogs();
  }

  function renderLogs() {
    logCount.textContent = sim.logs.length;
    if (sim.logs.length === 0) {
      logList.innerHTML = '<div class="empty-log">Belum ada aktivitas simulasi.</div>';
      return;
    }
    logList.innerHTML = sim.logs
      .map(
        (l) => `
      <div class="log-entry ${l.type}">
        <div class="log-time">${l.time}</div>
        <div>${l.message}</div>
      </div>`
      )
      .join('');
  }

  btnClearLog.addEventListener('click', () => {
    sim.logs = [];
    renderLogs();
  });

  function resetSimulation() {
    sim.running = false;
    sim.paused = false;
    sim.stepPending = false;
    btnSimPause.textContent = '⏸ Pause';

    sim.rafIds.forEach((id) => cancelAnimationFrame(id));
    sim.rafIds.clear();
    sim.timers.forEach((id) => clearTimeout(id));
    sim.timers.clear();

    sim.tokens.forEach((t) => { t.aborted = true; });
    sim.tokens.clear();
    sim.decisionResolvers.clear();

    if (sim.tokenLayer) {
      sim.tokenLayer.innerHTML = '';
    }

    elementRegistry.forEach((e) => {
      try {
        canvas.removeMarker(e.id, 'sim-element-active');
        canvas.removeMarker(e.id, 'sim-element-visited');
        canvas.removeMarker(e.id, 'sim-flow-active');
      } catch (_) {}
    });

    try { overlays.remove({ type: 'decision-prompt' }); } catch (_) {}
    modalBackdrop.classList.add('hidden');
    stopRecording(false);

    if (mode === 'sim') {
      renderStartEventTriggers();
    }
    updateTokenCounter();
  }

  btnSimStart.addEventListener('click', () => {
    if (sim.tokens.size > 0) {
      showToast('Simulasi masih berjalan. Selesaikan alur atau klik Reset terlebih dahulu.');
      return;
    }
    const starts = elementRegistry.filter((e) => e.type === 'bpmn:StartEvent');
    if (starts.length === 0) {
      showToast('Tambahkan StartEvent terlebih dahulu');
      return;
    }
    starts.forEach((st) => startTokenAt(st));
  });

  btnSimPause.addEventListener('click', () => {
    sim.paused = !sim.paused;
    btnSimPause.textContent = sim.paused ? '▶ Resume' : '⏸ Pause';
    btnSimStep.disabled = !sim.paused;
  });

  btnSimStep.addEventListener('click', () => {
    if (!sim.paused) return;
    sim.stepPending = true;
  });

  btnSimReset.addEventListener('click', () => {
    resetSimulation();
    addLog('Simulasi direset');
  });

  // Easing functions
  const EASINGS = {
    linear: (t) => t,
    easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeOutBack: (t) => {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
  };

  function sleepControlled(ms, token) {
    return new Promise((resolve) => {
      const stepWait = () => {
        if (token.aborted) return resolve(false);
        if (sim.paused && !sim.stepPending) {
          const id = setTimeout(stepWait, 60);
          sim.timers.add(id);
          return;
        }
        if (sim.stepPending) sim.stepPending = false;
        resolve(true);
      };
      const scaled = Math.max(0, ms / Math.max(0.2, animSettings.speed));
      const id = setTimeout(stepWait, scaled);
      sim.timers.add(id);
    });
  }

  function createTokenSvg(tokenId, color) {
    const size = animSettings.tokenSize;
    const half = size / 2;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', `custom-sim-token ${animSettings.glow ? 'custom-sim-token-glow' : ''}`);
    g.style.color = color;

    if (animSettings.tokenShape === 'diamond') {
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', `0,${-half} ${half},0 0,${half} ${-half},0`);
      poly.setAttribute('fill', color);
      poly.setAttribute('stroke', '#ffffff');
      poly.setAttribute('stroke-width', '2');
      g.appendChild(poly);
    } else if (animSettings.tokenShape === 'ring') {
      const outer = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      outer.setAttribute('r', half);
      outer.setAttribute('fill', '#ffffff');
      outer.setAttribute('stroke', color);
      outer.setAttribute('stroke-width', '4');
      const inner = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      inner.setAttribute('r', Math.max(2, half * 0.4));
      inner.setAttribute('fill', color);
      g.append(outer, inner);
    } else {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('r', half);
      circle.setAttribute('fill', color);
      circle.setAttribute('stroke', '#ffffff');
      circle.setAttribute('stroke-width', '2');
      g.appendChild(circle);

      if (animSettings.tokenShape === 'pill') {
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'central');
        text.setAttribute('fill', '#ffffff');
        text.setAttribute('font-size', Math.max(9, size * 0.55));
        text.setAttribute('font-weight', '700');
        text.textContent = String(tokenId);
        g.appendChild(text);
      }
    }

    getTokenLayer().appendChild(g);
    return g;
  }

  function spawnTrailDot(x, y, color) {
    if (!animSettings.trail) return;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    dot.setAttribute('r', Math.max(2.5, animSettings.tokenSize * 0.22));
    dot.setAttribute('fill', color);
    dot.setAttribute('class', 'custom-sim-trail');
    getTokenLayer().appendChild(dot);
    setTimeout(() => {
      if (dot.parentNode) dot.parentNode.removeChild(dot);
    }, 360);
  }

  function animateAlongFlow(flow, token, color) {
    return new Promise((resolve) => {
      const gfx = elementRegistry.getGraphics(flow.id);
      const pathEl = gfx && gfx.querySelector('.djs-visual > path');
      if (!pathEl || typeof pathEl.getTotalLength !== 'function') {
        resolve(true);
        return;
      }

      canvas.addMarker(flow.id, 'sim-flow-active');
      const totalLen = pathEl.getTotalLength();
      const baseDuration = Math.max(350, totalLen * 3.2);
      const duration = baseDuration / Math.max(0.2, animSettings.speed);
      const easeFn = EASINGS[animSettings.easing] || EASINGS.easeInOutCubic;

      const tokenEl = createTokenSvg(token.id, color);
      const startPt = pathEl.getPointAtLength(0);
      tokenEl.setAttribute('transform', `translate(${startPt.x}, ${startPt.y})`);
      let elapsed = 0;
      let lastTime = performance.now();
      let trailTick = 0;

      function frame(now) {
        if (token.aborted) {
          tokenEl.remove();
          canvas.removeMarker(flow.id, 'sim-flow-active');
          return resolve(false);
        }

        const dt = now - lastTime;
        lastTime = now;

        if (!sim.paused || sim.stepPending) {
          elapsed += dt;
        }

        const rawT = Math.min(1, elapsed / duration);
        const easedT = Math.max(0, Math.min(1.05, easeFn(rawT)));
        const pt = pathEl.getPointAtLength(Math.min(totalLen, Math.max(0, easedT * totalLen)));
        tokenEl.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);

        trailTick++;
        if (trailTick % 4 === 0 && (!sim.paused)) {
          spawnTrailDot(pt.x, pt.y, color);
        }

        if (rawT < 1) {
          const rafId = requestAnimationFrame(frame);
          sim.rafIds.add(rafId);
        } else {
          tokenEl.remove();
          canvas.removeMarker(flow.id, 'sim-flow-active');
          if (sim.stepPending) sim.stepPending = false;
          resolve(true);
        }
      }

      const rafId = requestAnimationFrame(frame);
      sim.rafIds.add(rafId);
    });
  }

  function applyEntryEffect(element, effectName) {
    if (!effectName || effectName === 'none') return;
    const gfx = elementRegistry.getGraphics(element.id);
    const visual = gfx && gfx.querySelector('.djs-visual');
    if (!visual) return;
    const cls = `sim-effect-${effectName}`;
    visual.classList.remove(cls);
    void visual.getBBox(); // trigger reflow
    visual.classList.add(cls);
    setTimeout(() => visual.classList.remove(cls), 500);
  }

  function askUserDecision(element, cfg, token) {
    return new Promise((resolve) => {
      const label = getElementLabel(element);
      const prompt = cfg.decision.prompt || `Pilih tindakan untuk ${label}`;
      const choices = cfg.decision.choices || [];

      if (choices.length === 0) {
        resolve({ label: 'Auto', targetFlowId: '__ALL__' });
        return;
      }

      if (cfg.decision.display === 'modal') {
        modalElLabel.textContent = label;
        modalPrompt.textContent = prompt;
        modalChoices.innerHTML = '';

        choices.forEach((c) => {
          const btn = document.createElement('button');
          btn.className = `decision-btn ${c.color || 'blue'}`;
          btn.textContent = c.label;
          btn.addEventListener('click', () => {
            modalBackdrop.classList.add('hidden');
            resolve(c);
          });
          modalChoices.appendChild(btn);
        });

        modalBackdrop.classList.remove('hidden');
      } else {
        const card = document.createElement('div');
        card.className = 'decision-overlay-card';
        card.innerHTML = `
          <div class="decision-overlay-title">${label}</div>
          <div class="decision-overlay-prompt">${prompt}</div>
          <div class="decision-btn-group"></div>
        `;
        const group = card.querySelector('.decision-btn-group');
        let overlayId = null;

        choices.forEach((c) => {
          const btn = document.createElement('button');
          btn.className = `decision-btn ${c.color || 'blue'}`;
          btn.textContent = c.label;
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (overlayId) {
              try { overlays.remove(overlayId); } catch (_) {}
            }
            resolve(c);
          });
          group.appendChild(btn);
        });

        overlayId = overlays.add(element.id, 'decision-prompt', {
          position: { top: -18, left: (element.width || 80) + 12 },
          html: card
        });
      }
    });
  }

  async function startTokenAt(element) {
    if (sim.tokens.size > 0) {
      showToast('Simulasi masih berjalan. Selesaikan alur atau klik Reset terlebih dahulu.');
      return;
    }
    if (mode !== 'sim') setMode('sim');
    sim.running = true;
    startRecording();
    const token = {
      id: ++sim.tokenCounter,
      elId: element.id,
      aborted: false,
      color: animSettings.tokenColor
    };
    sim.tokens.set(token.id, token);
    updateTokenCounter();
    addLog(`Token #${token.id} dimulai di <strong>${getElementLabel(element)}</strong>`);
    await processElement(element, token);
  }

  async function processElement(element, token) {
    if (token.aborted || !element) {
      sim.tokens.delete(token.id);
      updateTokenCounter();
      return;
    }

    token.elId = element.id;
    const cfg = elementConfigs[element.id];
    const elAnim = cfg && cfg.animation && cfg.animation.override ? cfg.animation : null;
    const dwellMs = elAnim ? elAnim.dwellMs : animSettings.dwellMs;
    const effect = elAnim ? elAnim.effect : 'pulse';
    const tokenColor = (elAnim && elAnim.tokenColor) || token.color || animSettings.tokenColor;

    canvas.addMarker(element.id, 'sim-element-active');
    applyEntryEffect(element, effect);

    const ok = await sleepControlled(dwellMs, token);
    if (!ok) {
      canvas.removeMarker(element.id, 'sim-element-active');
      sim.tokens.delete(token.id);
      updateTokenCounter();
      return;
    }

    const outgoing = element.outgoing || [];
    if (element.type === 'bpmn:EndEvent' || outgoing.length === 0) {
      canvas.removeMarker(element.id, 'sim-element-active');
      if (animSettings.highlightVisited) canvas.addMarker(element.id, 'sim-element-visited');
      addLog(`Token #${token.id} selesai di <strong>${getElementLabel(element)}</strong>`, 'end');
      sim.tokens.delete(token.id);
      updateTokenCounter();
      return;
    }

    let chosenFlows = [];

    if (cfg && cfg.decision && cfg.decision.enabled) {
      addLog(`Token #${token.id} menunggu pilihan di <strong>${getElementLabel(element)}</strong>`, 'decision');
      const choice = await askUserDecision(element, cfg, token);
      if (token.aborted) {
        canvas.removeMarker(element.id, 'sim-element-active');
        sim.tokens.delete(token.id);
        updateTokenCounter();
        return;
      }

      addLog(`Pilihan <strong>"${choice.label}"</strong> dipilih pada ${getElementLabel(element)}`, 'decision');
      setRecorderCaption(`${getElementLabel(element)}: ${choice.label}`);

      if (choice.targetFlowId === '__STOP__') {
        canvas.removeMarker(element.id, 'sim-element-active');
        if (animSettings.highlightVisited) canvas.addMarker(element.id, 'sim-element-visited');
        sim.tokens.delete(token.id);
        updateTokenCounter();
        return;
      } else if (choice.targetFlowId === '__ALL__') {
        chosenFlows = outgoing;
      } else {
        const match = outgoing.find((f) => f.id === choice.targetFlowId);
        chosenFlows = match ? [match] : [outgoing[0]];
      }
    } else if (element.type === 'bpmn:ParallelGateway' || element.type === 'bpmn:InclusiveGateway') {
      chosenFlows = outgoing;
    } else {
      chosenFlows = [outgoing[0]];
    }

    canvas.removeMarker(element.id, 'sim-element-active');
    if (animSettings.highlightVisited) canvas.addMarker(element.id, 'sim-element-visited');

    // Fan-out if multiple flows, otherwise continue same token
    if (chosenFlows.length === 1) {
      const flow = chosenFlows[0];
      const moved = await animateAlongFlow(flow, token, tokenColor);
      if (moved && flow.target) {
        await processElement(flow.target, token);
      } else {
        sim.tokens.delete(token.id);
        updateTokenCounter();
      }
    } else {
      sim.tokens.delete(token.id);
      updateTokenCounter();
      chosenFlows.forEach(async (flow) => {
        const branchToken = {
          id: ++sim.tokenCounter,
          elId: element.id,
          aborted: false,
          color: tokenColor
        };
        sim.tokens.set(branchToken.id, branchToken);
        updateTokenCounter();
        const moved = await animateAlongFlow(flow, branchToken, tokenColor);
        if (moved && flow.target) {
          await processElement(flow.target, branchToken);
        } else {
          sim.tokens.delete(branchToken.id);
          updateTokenCounter();
        }
      });
    }
  }

  // --- Simulation Video Recorder ---
  const rec = {
    active: false,
    mediaRecorder: null,
    chunks: [],
    blob: null,
    mimeType: 'video/webm',
    canvas: null,
    ctx: null,
    rafId: null,
    timerInterval: null,
    startTime: 0,
    caption: '',
    captionUntil: 0,
    isDrawing: false
  };

  function getSupportedMimeType() {
    if (typeof MediaRecorder === 'undefined') return null;
    const candidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || null;
  }

  function setRecorderCaption(text) {
    rec.caption = text;
    rec.captionUntil = Date.now() + 2000;
  }

  function startRecording() {
    if (rec.active) return;
    const mime = getSupportedMimeType();
    if (!mime) {
      showToast('Browser tidak mendukung MediaRecorder untuk merekam video');
      return;
    }

    const svgEl = document.querySelector('#canvas .djs-container > svg');
    if (!svgEl) return;

    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(800, Math.round(rect.width));
    const height = Math.max(500, Math.round(rect.height));

    rec.canvas = document.createElement('canvas');
    rec.canvas.width = width;
    rec.canvas.height = height;
    rec.ctx = rec.canvas.getContext('2d');
    rec.chunks = [];
    rec.blob = null;
    rec.mimeType = mime;
    rec.active = true;
    rec.startTime = Date.now();
    rec.caption = '';
    btnExportVideo.disabled = true;

    const stream = rec.canvas.captureStream(24);
    rec.mediaRecorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
    rec.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) rec.chunks.push(e.data);
    };
    rec.mediaRecorder.onstop = () => {
      if (rec.chunks.length > 0) {
        rec.blob = new Blob(rec.chunks, { type: rec.mimeType });
        btnExportVideo.disabled = false;
      }
    };
    rec.mediaRecorder.start(200);

    recBadge.classList.remove('hidden');
    recTimer.textContent = 'REC 00:00';
    rec.timerInterval = setInterval(() => {
      const sec = Math.floor((Date.now() - rec.startTime) / 1000);
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      recTimer.textContent = `REC ${mm}:${ss}`;
    }, 500);

    const drawFrame = () => {
      if (!rec.active) return;
      rec.rafId = requestAnimationFrame(drawFrame);
      if (rec.isDrawing) return;

      rec.isDrawing = true;
      const cloned = svgEl.cloneNode(true);
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      cloned.setAttribute('width', String(width));
      cloned.setAttribute('height', String(height));

      const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      style.textContent = `
        text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .djs-hit, .djs-outline { display: none !important; }
        .sim-element-active .djs-visual > :nth-child(1) { stroke: ${animSettings.tokenColor} !important; stroke-width: 3px !important; }
        .sim-element-visited .djs-visual > :nth-child(1) { stroke: ${animSettings.flowColor} !important; stroke-width: 2.5px !important; }
        .sim-flow-active .djs-visual > path { stroke: ${animSettings.flowColor} !important; stroke-width: 3.5px !important; }
        .custom-sim-trail { opacity: 0.45; }
      `;
      cloned.insertBefore(style, cloned.firstChild);

      const svgStr = new XMLSerializer().serializeToString(cloned);
      const url = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }));
      const img = new Image();
      img.onload = () => {
        const ctx = rec.ctx;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        // Subtle dot grid
        ctx.fillStyle = '#e2e8f0';
        for (let gx = 10; gx < width; gx += 20) {
          for (let gy = 10; gy < height; gy += 20) {
            ctx.fillRect(gx, gy, 1.5, 1.5);
          }
        }

        ctx.drawImage(img, 0, 0, width, height);

        if (rec.caption && Date.now() < rec.captionUntil) {
          ctx.save();
          ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          const padX = 16;
          const textW = ctx.measureText(rec.caption).width;
          const boxW = textW + padX * 2;
          const boxX = (width - boxW) / 2;
          const boxY = height - 48;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, 30, 15);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(rec.caption, width / 2, boxY + 15);
          ctx.restore();
        }

        URL.revokeObjectURL(url);
        rec.isDrawing = false;
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        rec.isDrawing = false;
      };
      img.src = url;
    };

    rec.rafId = requestAnimationFrame(drawFrame);
  }

  function stopRecording(keepResult) {
    if (!rec.active) return;
    rec.active = false;
    if (rec.rafId) cancelAnimationFrame(rec.rafId);
    if (rec.timerInterval) clearInterval(rec.timerInterval);
    recBadge.classList.add('hidden');

    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      if (!keepResult) {
        rec.mediaRecorder.onstop = () => {
          rec.chunks = [];
          rec.blob = null;
          btnExportVideo.disabled = true;
        };
      } else {
        const prevOnStop = rec.mediaRecorder.onstop;
        rec.mediaRecorder.onstop = () => {
          if (prevOnStop) prevOnStop();
          if (rec.blob) {
            showToast('Rekaman animasi selesai! Klik "⬇ Export Video" untuk mengunduh.');
          }
        };
      }
      rec.mediaRecorder.stop();
    }
  }

  btnExportVideo.addEventListener('click', () => {
    if (!rec.blob) {
      showToast('Belum ada rekaman animasi. Jalankan simulasi terlebih dahulu.');
      return;
    }
    const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bpmn-simulation-${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Video .${ext} berhasil diunduh!`);
  });

  // --- Boot ---
  loadSavedSettings();
  const hasSavedConfigs = Object.keys(elementConfigs).length > 0;
  loadDiagram(window.SAMPLE_BPMN_XML, hasSavedConfigs ? elementConfigs : window.SAMPLE_ELEMENT_CONFIGS);
})();
