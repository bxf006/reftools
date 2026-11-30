(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = globalThis.REFRIGERANT_DATA;
  if (!data || !globalThis.PT) {
    const p = document.createElement('p');
    p.className = 'fatal-error';
    p.textContent = '物性数据未加载，请检查 data/refrigerants.js 文件，或使用完整的离线 HTML。';
    document.querySelector('main').prepend(p);
    return;
  }
  const storageKey = 'refrigerant-pt.settings.v1:' + location.pathname.replace(/[^/]*$/, '');
  let storage;
  try { storage = localStorage; } catch { storage = null; }
  const loaded = PT.loadSettings(storage, storageKey, data);
  let settings = loaded.settings;
  // Read the same selected controls that the visitor sees; keep one initial
  // source of truth instead of duplicating the HTML defaults in JavaScript.
  const state = { fluid: settings.fluid, mode: 'temperature', unit: $('pressure-unit').value, basis: $('pressure-basis').value, result: [], valid: true };
  const phaseNames = { saturation: '饱和', bubble: '泡点 / 液体', dew: '露点 / 蒸气' };
  const phaseShort = { saturation: '饱和', bubble: '泡点', dew: '露点' };
  const colors = { saturation: '#165dce', bubble: '#165dce', dew: '#078983' };
  const number = n => { const text = Number(n).toFixed(3); return text === '-0.000' ? '0.000' : text; };
  const temperatureCeiling = fluid => number(Math.floor(fluid.temperatureMaxC * 1000) / 1000);
  // Round only the visible string. An untouched automatic value must retain
  // its full precision when switching direction, units, or saving settings.
  const preciseInputs = new WeakMap();
  function setInputValue(input, value) {
    if (value === '') { input.value = ''; preciseInputs.delete(input); return; }
    const precise = PT.finite(value);
    input.value = number(precise);
    preciseInputs.set(input, { value: precise, displayed: input.value });
  }
  function readInputValue(input) {
    const saved = preciseInputs.get(input);
    return saved && input.value === saved.displayed ? saved.value : PT.finite(input.value);
  }
  ['query-value', 'default-atmosphere', 'default-temperature'].forEach(id => {
    const input = $(id);
    input.addEventListener('input', () => preciseInputs.delete(input));
    input.addEventListener('blur', () => {
      try { setInputValue(input, readInputValue(input)); } catch { /* Keep incomplete input editable. */ }
    });
  });
  const currentFluid = () => data.fluids.find(f => f.id === state.fluid);
  const displayPressure = p => PT.fromAbsolute(p, state.unit, state.basis, settings.atmosphereKPa);
  const basisLabel = () => state.basis === 'gauge' ? '表压' : '绝压';
  let toastTimer;
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3600);
  }
  function hideError() { $('query-error').hidden = true; $('query-value').removeAttribute('aria-invalid'); }

  data.fluids.forEach(fluid => {
    const button = document.createElement('button');
    button.textContent = fluid.id;
    button.type = 'button';
    button.dataset.fluid = fluid.id;
    button.setAttribute('aria-pressed', String(fluid.id === state.fluid));
    button.addEventListener('click', () => {
      state.fluid = fluid.id;
      render();
    });
    $('fluid-tabs').append(button);
    const option = document.createElement('option');
    option.value = fluid.id;
    option.textContent = `${fluid.id} · ${fluid.name}`;
    $('default-fluid').append(option);
  });
  setInputValue($('query-value'), settings.temperatureC);

  function renderControls() {
    const fluid = currentFluid();
    $('pressure-unit').value = state.unit;
    $('pressure-basis').value = state.basis;
    document.querySelectorAll('[data-fluid]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fluid === fluid.id)));
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
    $('fluid-type').textContent = fluid.kind === 'pure' ? '纯工质' : fluid.id === 'R410A' ? '近共沸混合冷媒' : '非共沸混合冷媒';
    $('value-label').textContent = state.mode === 'temperature' ? '饱和温度' : `饱和压力 · ${basisLabel()}`;
    $('input-unit').textContent = state.mode === 'temperature' ? '℃' : state.unit;
    $('query-value').min = state.mode === 'temperature' ? fluid.minTemperatureC : '';
    $('query-value').max = state.mode === 'temperature' ? fluid.temperatureMaxC : '';
    if (state.mode === 'temperature') {
      $('input-hint').textContent = `有效范围 ${number(fluid.minTemperatureC)} 至 ${temperatureCeiling(fluid)} ℃`;
    } else {
      const pressures = Object.values(fluid.curves).flat().filter(([t]) => t >= fluid.minTemperatureC && t <= fluid.temperatureMaxC).map(([, p]) => displayPressure(p));
      $('input-hint').textContent = `各分支范围不同；总范围约 ${number(Math.min(...pressures))} 至 ${number(Math.max(...pressures))} ${state.unit}（${basisLabel()}）`;
    }
    $('critical-temperature').textContent = `${number(fluid.critical.temperatureC)} ℃`;
    $('critical-pressure').textContent = `${number(fluid.critical.pressurePa / 1e6)} MPa`;
    $('atmosphere-display').textContent = `${number(settings.atmosphereKPa)} kPa`;
    $('fluid-composition').textContent = `${fluid.composition} · ${fluid.id === 'R410A' ? '拟纯工质模型' : 'HEOS 模型'}`;
    $('chart-subtitle').textContent = `${fluid.id} · ${fluid.name}`;
    $('chart-pressure-caption').textContent = `${basisLabel()} / ${state.unit}`;
    $('chart-legend').replaceChildren();
    Object.keys(fluid.curves).forEach(phase => {
      const span = document.createElement('span'); span.className = `legend-item ${phase}`;
      span.textContent = phaseShort[phase]; $('chart-legend').append(span);
    });
  }

  function compute() {
    hideError();
    const fluid = currentFluid();
    try {
      const value = readInputValue($('query-value'));
      const internal = state.mode === 'temperature' ? value : PT.toAbsolute(value, state.unit, state.basis, settings.atmosphereKPa);
      state.result = PT.query(fluid, state.mode, internal);
      if (!state.result.some(r => r.values.length)) throw new Error('当前压力超出所选冷媒在 −40℃至临界温度内的饱和曲线范围。');
      state.valid = true;
    } catch (e) {
      state.result = Object.keys(fluid.curves).map(phase => ({ phase, values: [] }));
      state.valid = false;
      $('query-error').textContent = e.message.startsWith('温度范围为')
        ? `温度范围为 ${number(fluid.minTemperatureC)} 至 ${temperatureCeiling(fluid)} ℃。`
        : e.message;
      $('query-error').hidden = false;
      $('query-value').setAttribute('aria-invalid', 'true');
    }
    $('copy-result').disabled = !state.valid;
    renderResults();
  }
  function renderResults() {
    // Remain compatible with an earlier cached HTML shell during deployment.
    const resultTitle = $('result-title') || document.querySelector('.result-heading > span');
    if (resultTitle) resultTitle.textContent = state.mode === 'temperature' ? `结果 · ${basisLabel()}` : '结果 · 饱和温度';
    $('results').replaceChildren();
    $('results').classList.toggle('single', state.result.length === 1);
    let multi = false, nearCritical = false, referenceOnly = false;
    state.result.forEach(({ phase, values }) => {
      const card = document.createElement('div'); card.className = `result-card ${phase}`;
      const label = document.createElement('div'); label.className = 'phase-label'; label.textContent = phaseNames[phase]; card.append(label);
      if (!values.length) {
        const text = document.createElement('p'); text.className = 'no-result'; text.textContent = state.valid ? '超出此分支范围' : '等待有效输入'; card.append(text);
      }
      values.forEach((v, i) => {
        const block = document.createElement('div'); block.className = 'result-root';
        if (values.length > 1) { const tag = document.createElement('div'); tag.className = 'root-label'; tag.textContent = `解 ${i + 1}`; block.append(tag); multi = true; }
        const value = document.createElement('div'); value.className = 'result-value';
        value.append(document.createTextNode(state.mode === 'temperature' ? number(displayPressure(v.pressurePa)) : number(v.temperatureC)));
        const unit = document.createElement('small'); unit.textContent = state.mode === 'temperature' ? state.unit : '℃'; value.append(unit); block.append(value);
        const secondary = document.createElement('p'); secondary.className = 'result-secondary';
        secondary.textContent = state.mode === 'temperature'
          ? state.basis === 'gauge' ? `参考绝压 ${number(v.pressurePa / 1e6)} MPa` : `参考表压 ${number(PT.fromAbsolute(v.pressurePa, 'MPa', 'gauge', settings.atmosphereKPa))} MPa`
          : `绝压 ${number(v.pressurePa / 1e6)} MPa`;
        block.append(secondary); card.append(block);
        nearCritical ||= currentFluid().critical.temperatureC - v.temperatureC < 1;
        referenceOnly ||= Boolean(currentFluid().criticalReferenceOnlyAboveC && v.temperatureC >= currentFluid().criticalReferenceOnlyAboveC);
      });
      $('results').append(card);
    });
    $('result-note').textContent = !state.valid ? '输入有效数值后显示结果。' : multi ? '相包络存在回折，当前输入对应多个解，已分别列出。' : state.mode === 'temperature' ? `以上压力为${basisLabel()}。${currentFluid().kind === 'blend' ? '泡点、露点分别对应液体与蒸气边界。' : '纯工质的泡点与露点重合。'}` : '仅返回温度范围内的解；不同分支的可查询压力范围不同。';
    $('result-note').hidden = !multi;
    $('critical-warning').hidden = !nearCritical;
    $('critical-warning').textContent = referenceOnly ? 'R454C 临界极近区：当前结果仅作趋势参考，此小段未获得独立插值误差界限。请查看数据说明。' : currentFluid().kind === 'pure' ? '已接近临界点。临界点是气液相界的极限状态，超过临界温度不再有气液饱和压力。' : '已接近模型临界点。混合冷媒的相包络可能回折，临界点与包络最高温度、最高压力点并不一定相同。';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(name, attrs = {}, text) {
    const el = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text !== undefined) el.textContent = text;
    return el;
  }
  let chartMap;
  function renderChart() {
    const svg = $('pt-chart'); svg.replaceChildren();
    const fluid = currentFluid(), width = 680, height = 310;
    const box = { left: 110, right: 20, top: 15, bottom: 36 };
    const w = width - box.left - box.right, h = height - box.top - box.bottom;
    const allP = Object.values(fluid.curves).flat().map(([, p]) => displayPressure(p));
    const yMin = Math.min(0, Math.min(...allP)), max = Math.max(...allP);
    const magnitude = 10 ** Math.floor(Math.log10((max - yMin) / 5));
    const raw = (max - yMin) / 5 / magnitude;
    const step = (raw <= 1 ? 1 : raw <= 2 ? 2 : raw <= 2.5 ? 2.5 : raw <= 5 ? 5 : 10) * magnitude;
    const y0 = Math.floor(yMin / step) * step, y1 = Math.ceil(max / step) * step;
    const x = t => box.left + (t - fluid.minTemperatureC) / (fluid.temperatureMaxC - fluid.minTemperatureC) * w;
    const y = p => box.top + h - (displayPressure(p) - y0) / (y1 - y0) * h;
    chartMap = { x, y, box, w, h, fluid };
    const defs = svgEl('defs');
    const clip = svgEl('clipPath', { id: 'plot-clip' }); clip.append(svgEl('rect', { x: box.left - 1, y: box.top - 1, width: w + 2, height: h + 2 })); defs.append(clip); svg.append(defs);
    for (let i = 0; i <= Math.round((y1 - y0) / step); i++) {
      const n = y0 + i * step, py = box.top + h - (n - y0) / (y1 - y0) * h;
      svg.append(svgEl('line', { x1: box.left, x2: width - box.right, y1: py, y2: py, stroke: '#e8edf4', 'stroke-dasharray': '3 5' }));
      svg.append(svgEl('text', { x: box.left - 13, y: py + 5, 'text-anchor': 'end' }, number(n)));
    }
    const ticks = [];
    // Three-decimal labels need fewer ticks on small screens.
    const compactChart = svg.getBoundingClientRect().width < 500;
    for (let t = -40; t < fluid.temperatureMaxC - (compactChart ? 36 : 20); t += compactChart ? 40 : 20) ticks.push(t);
    ticks.push(fluid.temperatureMaxC);
    ticks.forEach((t, i) => {
      const px = x(t);
      svg.append(svgEl('line', { x1: px, x2: px, y1: box.top, y2: height - box.bottom, stroke: '#eff3f8', 'stroke-dasharray': '3 5' }));
      svg.append(svgEl('text', { x: px, y: height - 14, 'text-anchor': i === ticks.length - 1 ? 'end' : 'middle' }, number(t)));
    });
    const plot = svgEl('g', { 'clip-path': 'url(#plot-clip)' });
    for (const [phase, points] of Object.entries(fluid.curves)) {
      plot.append(svgEl('polyline', { points: points.map(([t, p]) => `${x(t).toFixed(3)},${y(p).toFixed(3)}`).join(' '), fill: 'none', stroke: colors[phase], 'stroke-width': 2.7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': phase === 'dew' && fluid.id === 'R410A' ? '7 4' : '' }));
    }
    if (state.valid) {
      const values = state.result.flatMap(r => r.values.map(v => ({ ...v, phase: r.phase })));
      if (values.length) {
        if (state.mode === 'temperature') plot.append(svgEl('line', { x1: x(values[0].temperatureC), x2: x(values[0].temperatureC), y1: box.top, y2: height - box.bottom, stroke: '#aec3de', 'stroke-dasharray': '4 5' }));
        else plot.append(svgEl('line', { x1: box.left, x2: width - box.right, y1: y(values[0].pressurePa), y2: y(values[0].pressurePa), stroke: '#aec3de', 'stroke-dasharray': '4 5' }));
        values.forEach(v => { plot.append(svgEl('circle', { cx: x(v.temperatureC), cy: y(v.pressurePa), r: 7, fill: '#fff', stroke: colors[v.phase], 'stroke-width': 2.5 })); plot.append(svgEl('circle', { cx: x(v.temperatureC), cy: y(v.pressurePa), r: 2.5, fill: colors[v.phase] })); });
      }
    }
    svg.append(plot);
    svg.append(svgEl('g', { id: 'hover-markers', 'clip-path': 'url(#plot-clip)' }));
    svg.setAttribute('aria-label', `${fluid.id} 的饱和温压曲线，温度从 −40.000 至 ${number(fluid.temperatureMaxC)} 摄氏度，压力为${basisLabel()}，单位 ${state.unit}。`);
    $('chart-tooltip').hidden = true;
  }
  $('pt-chart').addEventListener('pointermove', event => {
    if (!chartMap || event.pointerType === 'touch') return;
    const rect = $('pt-chart').getBoundingClientRect();
    const localX = (event.clientX - rect.left) / rect.width * 680;
    const { x, y, box, w, fluid } = chartMap;
    if (localX < box.left || localX > box.left + w) { $('chart-tooltip').hidden = true; return; }
    const t = fluid.minTemperatureC + (localX - box.left) / w * (fluid.temperatureMaxC - fluid.minTemperatureC);
    const result = PT.query(fluid, 'temperature', t);
    const group = $('hover-markers'); group.replaceChildren();
    group.append(svgEl('line', { x1: x(t), x2: x(t), y1: box.top, y2: box.top + chartMap.h, stroke: '#a8bbd2', 'stroke-dasharray': '3 4' }));
    const lines = [`${number(t)} ℃`];
    result.forEach(r => r.values.forEach(v => {
      group.append(svgEl('circle', { cx: x(t), cy: y(v.pressurePa), r: 4.5, fill: colors[r.phase], stroke: 'white', 'stroke-width': 2 }));
      lines.push(`${phaseShort[r.phase]} ${number(displayPressure(v.pressurePa))} ${state.unit}`);
    }));
    const tooltip = $('chart-tooltip'); tooltip.replaceChildren();
    lines.forEach(line => { const div = document.createElement('div'); div.textContent = line; tooltip.append(div); });
    tooltip.hidden = false;
    tooltip.style.left = `${Math.max(4, Math.min(event.clientX - rect.left + 12, rect.width - tooltip.offsetWidth - 4))}px`;
    tooltip.style.top = '15px';
  });
  $('pt-chart').addEventListener('pointerleave', () => { $('chart-tooltip').hidden = true; $('hover-markers')?.replaceChildren(); });

  function renderTable() {
    const fluid = currentFluid(), phases = Object.keys(fluid.curves);
    const header = document.createElement('tr');
    ['饱和温度 / ℃', ...phases.map(p => `${phaseShort[p]}${basisLabel()} / ${state.unit}`)].forEach(text => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = text; header.append(th); });
    $('reference-head').replaceChildren(header); $('reference-body').replaceChildren();
    const ts = [-40, -20, 0, 20, 40, 60, 80, 100].filter(t => t < fluid.temperatureMaxC - .01);
    const inputT = state.valid && state.mode === 'temperature' ? readInputValue($('query-value')) : null;
    if (inputT !== null && !ts.some(t => Math.abs(t - inputT) < .000001) && inputT < fluid.temperatureMaxC - .001) ts.push(inputT);
    ts.sort((a, b) => a - b); ts.push(fluid.temperatureMaxC);
    ts.forEach(t => {
      const tr = document.createElement('tr');
      if (inputT !== null && Math.abs(t - inputT) < .000001) tr.className = 'current-row';
      const td = document.createElement('td'); td.textContent = t === fluid.temperatureMaxC ? `${number(t)}（临界温度）` : number(t); tr.append(td);
      PT.query(fluid, 'temperature', t).forEach(r => {
        const cell = document.createElement('td'); cell.textContent = r.values.length ? r.values.map(v => number(displayPressure(v.pressurePa))).join(' / ') : '—'; tr.append(cell);
      });
      $('reference-body').append(tr);
    });
    document.querySelector('.table-note').textContent = '泡点用于过冷度计算，露点用于过热度计算。超出查询范围的分支显示为「—」。' + (fluid.criticalReferenceOnlyAboveC ? ` ${fluid.id} 在 ${number(fluid.criticalReferenceOnlyAboveC)}℃以上仅作趋势参考，详见数据说明。` : '');
  }
  function render() { renderControls(); compute(); renderChart(); renderTable(); }
  function switchMode(mode) {
    if (mode === state.mode) return;
    const value = state.result.flatMap(r => r.values)[0];
    state.mode = mode;
    if (value) setInputValue($('query-value'), mode === 'temperature' ? value.temperatureC : displayPressure(value.pressurePa));
    else setInputValue($('query-value'), mode === 'temperature' ? settings.temperatureC : '');
    render();
  }
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => switchMode(b.dataset.mode)));
  $('query-form').addEventListener('submit', event => { event.preventDefault(); render(); });
  $('query-value').addEventListener('input', () => { compute(); renderChart(); renderTable(); });
  document.querySelectorAll('[data-temperature]').forEach(b => b.addEventListener('click', () => {
    state.mode = 'temperature'; setInputValue($('query-value'), b.dataset.temperature === 'critical' ? currentFluid().temperatureMaxC : b.dataset.temperature); render();
  }));
  function changePressurePresentation() {
    let pressure;
    if (state.mode === 'pressure') { try { pressure = PT.toAbsolute(readInputValue($('query-value')), state.unit, state.basis, settings.atmosphereKPa); } catch {} }
    state.unit = $('pressure-unit').value; state.basis = $('pressure-basis').value;
    if (pressure !== undefined) setInputValue($('query-value'), displayPressure(pressure));
    render();
  }
  $('pressure-unit').addEventListener('change', changePressurePresentation);
  $('pressure-basis').addEventListener('change', changePressurePresentation);

  function populateSettings(value) {
    $('default-fluid').value = value.fluid;
    setInputValue($('default-atmosphere'), value.atmosphereKPa);
    setInputValue($('default-temperature'), value.temperatureC);
    $('settings-error').hidden = true; updateSettingsRange();
  }
  function updateSettingsRange() {
    const f = data.fluids.find(f => f.id === $('default-fluid').value);
    $('settings-temperature-hint').textContent = `${f.id}：${number(f.minTemperatureC)} 至 ${temperatureCeiling(f)} ℃。`;
    $('default-temperature').min = f.minTemperatureC; $('default-temperature').max = f.temperatureMaxC;
  }
  $('default-fluid').addEventListener('change', updateSettingsRange);
  $('settings-button').addEventListener('click', () => { populateSettings(settings); $('settings-dialog').showModal(); });
  $('reset-settings').addEventListener('click', () => populateSettings(PT.DEFAULTS));
  $('settings-form').addEventListener('submit', event => {
    event.preventDefault();
    let valid;
    try {
      const input = { fluid: $('default-fluid').value, atmosphereKPa: readInputValue($('default-atmosphere')), temperatureC: readInputValue($('default-temperature')) };
      valid = PT.validateSettings(input, data);
    } catch (e) {
      const fluid = data.fluids.find(f => f.id === $('default-fluid').value);
      $('settings-error').textContent = e.message.includes('的默认温度须在')
        ? `${fluid.id} 的默认温度须在 ${number(fluid.minTemperatureC)} 至 ${temperatureCeiling(fluid)} ℃之间。`
        : e.message;
      $('settings-error').hidden = false; return;
    }
    let persisted = true;
    try { PT.saveSettings(storage, storageKey, valid, data); } catch { persisted = false; }
    settings = valid; state.fluid = valid.fluid; state.mode = 'temperature'; setInputValue($('query-value'), valid.temperatureC);
    $('settings-dialog').close(); render();
    toast(persisted ? '默认设置已保存并应用。' : '已应用到本次使用；当前浏览器无法持久保存设置。');
  });
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => $(b.dataset.close).close()));
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  }));
  ['about-button', 'footer-about'].forEach(id => $(id)?.addEventListener('click', () => $('about-dialog').showModal()));
  const aboutTable = document.createElement('table');
  const aboutHead = document.createElement('thead');
  const aboutTr = document.createElement('tr');
  ['冷媒', '临界温度 / ℃', '临界绝压 / MPa'].forEach(text => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = text; aboutTr.append(th); }); aboutHead.append(aboutTr); aboutTable.append(aboutHead);
  const aboutBody = document.createElement('tbody');
  data.fluids.forEach(f => { const tr = document.createElement('tr'); [f.id, number(f.critical.temperatureC), number(f.critical.pressurePa / 1e6)].forEach(text => { const td = document.createElement('td'); td.textContent = text; tr.append(td); }); aboutBody.append(tr); }); aboutTable.append(aboutBody); $('about-fluid-list').append(aboutTable);
  $('model-version').textContent = data.source.version;
  function download(content, type, name) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('export-csv').addEventListener('click', () => { download(PT.csv(data, currentFluid(), settings.atmosphereKPa), 'text/csv;charset=utf-8', `${state.fluid}-saturation-PT.csv`); toast('已导出完整采样数据，压力同时包含表压和绝压。'); });
  $('copy-result').addEventListener('click', async () => {
    const lines = [`${state.fluid} 饱和温压查询`, `当地大气压力 ${number(settings.atmosphereKPa)} kPa（绝压）`];
    state.result.forEach(r => r.values.forEach((v, i) => lines.push(`${phaseShort[r.phase]}${r.values.length > 1 ? ` 解${i + 1}` : ''}：${number(v.temperatureC)} ℃；${basisLabel()} ${number(displayPressure(v.pressurePa))} ${state.unit}；绝压 ${number(v.pressurePa / 1e6)} MPa`)));
    lines.push(`CoolProp ${data.source.version} / HEOS`);
    if (state.result.some(r => r.values.some(v => currentFluid().criticalReferenceOnlyAboveC && v.temperatureC >= currentFluid().criticalReferenceOnlyAboveC))) lines.push('临界极近区仅作趋势参考，详见工具数据说明。');
    const text = lines.join('\n');
    try { await navigator.clipboard.writeText(text); toast('查询结果已复制。'); }
    catch {
      const area = document.createElement('textarea'); area.value = text; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select();
      try { const copied = document.execCommand('copy'); toast(copied ? '查询结果已复制。' : '当前浏览器不支持自动复制，请选中结果后复制。'); } catch { toast('当前浏览器不支持自动复制，请选中结果后复制。'); }
      area.remove();
    }
  });
  // The downloadable single-file edition is already offline: no network or SW needed.
  if (document.documentElement.dataset.offline === 'true') $('offline-link').hidden = true;
  let chartResizeFrame;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(chartResizeFrame);
    chartResizeFrame = requestAnimationFrame(renderChart);
  });
  render();
  if (loaded.status === 'unavailable') toast('无法读取已保存的设置，本次使用初始默认值。');
})();
