/* Shared pure functions: used by the browser and the Node test suite. */
(function (root) {
  'use strict';
  const FACTORS = Object.freeze({ MPa: 1e6, bar: 1e5, kPa: 1e3, psi: 6894.757293168 });
  const DEFAULTS = Object.freeze({ fluid: 'R290', atmosphereKPa: 101.325, temperatureC: 20 });

  function finite(value, label = '数值') {
    if (!['string', 'number'].includes(typeof value) || (typeof value === 'string' && value.trim() === '') || !Number.isFinite(Number(value))) {
      throw new Error(`请输入有效的${label}。`);
    }
    return Number(value);
  }
  const temperatureCeiling = fluid => (Math.floor(fluid.temperatureMaxC * 1e6) / 1e6).toFixed(6);
  function factor(unit) {
    if (!Object.hasOwn(FACTORS, unit)) throw new Error('不支持的压力单位。');
    return FACTORS[unit];
  }
  function toAbsolute(value, unit, basis, atmosphereKPa) {
    const p = finite(value, '压力') * factor(unit) + (basis === 'gauge' ? atmosphereKPa * 1000 : 0);
    if (!(p > 0) || !Number.isFinite(p)) throw new Error('换算后的绝对压力必须为大于 0 的有限数值。');
    return p;
  }
  function fromAbsolute(p, unit, basis, atmosphereKPa) {
    return (p - (basis === 'gauge' ? atmosphereKPa * 1000 : 0)) / factor(unit);
  }
  function intersections(points, axis, value) {
    const found = [];
    const tolerance = axis === 0 ? 1e-9 : 1e-5;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      if (value < Math.min(a[axis], b[axis]) - tolerance || value > Math.max(a[axis], b[axis]) + tolerance) continue;
      if (Math.abs(b[axis] - a[axis]) < 1e-14) {
        if (Math.abs(value - a[axis]) <= tolerance) found.push(a[1 - axis], b[1 - axis]);
        continue;
      }
      const f = Math.max(0, Math.min(1, (value - a[axis]) / (b[axis] - a[axis])));
      found.push(a[1 - axis] + f * (b[1 - axis] - a[1 - axis]));
    }
    const sorted = found.filter(Number.isFinite).sort((a, b) => a - b);
    const threshold = axis === 0 ? 0.001 : 1e-7;
    return sorted.filter((v, i) => i === 0 || Math.abs(v - sorted[i - 1]) > threshold);
  }
  function query(fluid, mode, value) {
    const n = finite(value, mode === 'temperature' ? '温度' : '压力');
    if (mode === 'temperature' && (n < fluid.minTemperatureC - 1e-9 || n > fluid.temperatureMaxC + 1e-9)) {
      throw new Error(`温度范围为 ${fluid.minTemperatureC} 至 ${temperatureCeiling(fluid)} ℃。`);
    }
    if (mode === 'pressure' && n <= 0) throw new Error('绝对压力必须大于 0。');
    if (!['temperature', 'pressure'].includes(mode)) throw new Error('无效的查询模式。');
    return Object.entries(fluid.curves).map(([phase, points]) => ({
      phase,
      values: intersections(points, mode === 'temperature' ? 0 : 1, n)
        .filter(v => mode === 'temperature' || (v >= fluid.minTemperatureC - 1e-8 && v <= fluid.temperatureMaxC + 1e-8))
        .map(v => mode === 'temperature' ? { temperatureC: n, pressurePa: v } : { temperatureC: v, pressurePa: n }),
    }));
  }
  function validateSettings(settings, data) {
    const fluid = data.fluids.find(f => f.id === settings.fluid);
    if (!fluid) throw new Error('请选择支持的制冷剂。');
    const atmosphereKPa = finite(settings.atmosphereKPa, '大气压力');
    if (atmosphereKPa <= 0 || !Number.isFinite(atmosphereKPa * 1000)) throw new Error('大气压力必须为大于 0 的有效 kPa 数值。');
    const temperatureC = finite(settings.temperatureC, '默认饱和温度');
    if (temperatureC < fluid.minTemperatureC || temperatureC > fluid.temperatureMaxC) {
      throw new Error(`${fluid.id} 的默认温度须在 ${fluid.minTemperatureC} 至 ${temperatureCeiling(fluid)} ℃之间。`);
    }
    return { fluid: fluid.id, atmosphereKPa, temperatureC };
  }
  function loadSettings(storage, key, data) {
    try {
      const raw = storage.getItem(key);
      if (raw === null) return { settings: { ...DEFAULTS }, status: 'default' };
      const saved = JSON.parse(raw);
      if (saved.version !== 1) throw new Error('Unsupported settings version');
      return { settings: validateSettings(saved, data), status: 'saved' };
    } catch {
      return { settings: { ...DEFAULTS }, status: 'unavailable' };
    }
  }
  function saveSettings(storage, key, settings, data) {
    const valid = validateSettings(settings, data);
    storage.setItem(key, JSON.stringify({ version: 1, ...valid }));
    return valid;
  }
  function csv(data, fluid, atmosphereKPa) {
    const rows = [['制冷剂', '相态', '温度(℃)', '绝对压力(Pa)', '表压力(Pa)', '大气压力(kPa)', '物性模型', '数据说明']];
    const names = { saturation: '饱和', bubble: '泡点', dew: '露点' };
    for (const [phase, points] of Object.entries(fluid.curves)) {
      for (const [t, p] of points) {
        if (t >= fluid.minTemperatureC && t <= fluid.temperatureMaxC) {
          rows.push([fluid.id, names[phase], t.toFixed(9), p.toFixed(6), (p - atmosphereKPa * 1000).toFixed(6), atmosphereKPa, `CoolProp ${data.source.version} HEOS`, fluid.criticalReferenceOnlyAboveC && t >= fluid.criticalReferenceOnlyAboveC ? '临界极近区仅作趋势参考' : '模型数据表']);
        }
      }
    }
    return '\uFEFF' + rows.map(row => row.join(',')).join('\r\n');
  }
  root.PT = Object.freeze({ FACTORS, DEFAULTS, finite, temperatureCeiling, toAbsolute, fromAbsolute, intersections, query, validateSettings, loadSettings, saveSettings, csv });
})(globalThis);
