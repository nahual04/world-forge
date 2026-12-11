/* Calendario personalizable: fechas, lunas, clima y asistente de configuración */
'use strict';
window.Cal = (() => {
  const { h, icon } = U;

  const daysInYear = cal => cal.months.reduce((a, m) => a + (Number(m.days) || 0), 0) || 1;
  const mod = (a, n) => ((a % n) + n) % n;

  function compare(a, b) {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return (a.y - b.y) || (a.m - b.m) || (a.d - b.d);
  }

  /** Clave de orden de un evento (fecha exacta, aproximada o sin fecha). */
  function evKey(ev) {
    if (ev.date) return [ev.date.y, ev.date.m, ev.date.d];
    if (ev.dateType === 'approx' && ev.approx && ev.approx.startYear !== null && ev.approx.startYear !== '' && ev.approx.startYear !== undefined) return [Number(ev.approx.startYear), 999, 0];
    return [Infinity, 0, 0];
  }
  function compareEv(a, b) {
    const x = evKey(a), y = evKey(b);
    for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] === Infinity ? 1 : y[i] === Infinity ? -1 : x[i] - y[i]; }
    return 0;
  }

  /** Índice absoluto del día (para semana y lunas). */
  function absDay(cal, date) {
    let n = date.y * daysInYear(cal);
    for (let i = 0; i < date.m && i < cal.months.length; i++) n += Number(cal.months[i].days) || 0;
    return n + (date.d - 1);
  }
  const dayOfYear = (cal, date) => cal.months.slice(0, date.m).reduce((a, m) => a + Number(m.days), 0) + date.d - 1;

  const weekdayOf = (cal, date) => mod(absDay(cal, date) + (Number(cal.offset) || 0), Math.max(1, cal.weekdays.length));

  function format(cal, date, { short = false } = {}) {
    if (!date) return 'Sin fecha';
    const m = cal.months[date.m];
    const base = `${date.d} ${m ? m.name : '?'}`;
    if (short) return base;
    return `${base}, ${cal.yearLabel || 'Año'} ${date.y}${cal.era ? ' ' + cal.era : ''}`;
  }

  function formatRange(cal, a, b) {
    if (!a) return 'Sin fecha';
    if (!b || compare(a, b) === 0) return format(cal, a);
    if (a.y === b.y && a.m === b.m) return `${a.d} – ${b.d} ${cal.months[a.m]?.name || ''}, ${cal.yearLabel} ${a.y}${cal.era ? ' ' + cal.era : ''}`;
    return `${format(cal, a, { short: a.y === b.y })} – ${format(cal, b)}`;
  }

  /** Texto de la fecha de un evento (exacta, aproximada o sin fecha). */
  function evLabel(cal, ev) {
    if (ev.date) return formatRange(cal, ev.date, ev.endDate);
    if (ev.dateType === 'approx' && ev.approx) {
      const a = ev.approx;
      const part = (t, y) => [t, y !== '' && y !== null && y !== undefined ? `${cal.yearLabel || 'Año'} ${y}` : ''].filter(Boolean).join(', ');
      const s = part(a.start, a.startYear), e = part(a.end, a.endYear);
      return s || e ? '≈ ' + [s, e].filter(Boolean).join(' – ') : 'Fecha aproximada';
    }
    return 'Sin fecha';
  }
  function groupLabel(cal, ev) {
    if (ev.date) return `${cal.yearLabel || 'Año'} ${ev.date.y}${cal.era ? ' ' + cal.era : ''}`;
    if (ev.dateType === 'approx' && ev.approx?.startYear !== undefined && ev.approx?.startYear !== '' && ev.approx?.startYear !== null) return `≈ ${cal.yearLabel || 'Año'} ${ev.approx.startYear}`;
    if (ev.dateType === 'approx') return 'Fecha aproximada';
    return 'Sin fecha';
  }

  function inRange(date, start, end) {
    if (!start) return false;
    if (!end) return compare(date, start) === 0;
    return compare(date, start) >= 0 && compare(date, end) <= 0;
  }

  /** Campos para elegir una fecha exacta del calendario. */
  function dateInput(cal, value, onchange, { allowEmpty = false } = {}) {
    let v = value ? { ...value } : { y: cal.view?.year ?? cal.currentYear, m: 0, d: 1 };
    const day = h('input', { type: 'number', min: 1, value: v.d });
    const month = h('select', cal.months.map((m, i) => h('option', { value: i }, m.name)));
    const year = h('input', { type: 'number', value: v.y });
    month.value = String(v.m);
    const emit = () => {
      const m = Number(month.value);
      const max = Number(cal.months[m]?.days) || 30;
      v = { y: Number(year.value) || 0, m, d: U.clamp(Number(day.value) || 1, 1, max) };
      onchange(v);
    };
    [day, month, year].forEach(x => x.addEventListener('change', emit));
    if (!allowEmpty && !value) setTimeout(emit);
    return h('div.date-input', day, month, year);
  }

  /* ---------- Lunas ---------- */
  function moonPhase(cal, moon, date) {
    const cyc = Math.max(1, Number(moon.cycle) || 28);
    return mod(absDay(cal, date) + (Number(moon.offset) || 0), cyc) / cyc;
  }
  function moonSvg(moon, phase, size = 13) {
    const r = size / 2 - 1, c = size / 2;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('class', 'moon');
    const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    svg.appendChild(mk('circle', { cx: c, cy: c, r, fill: moon.shadow || '#1e293b', stroke: moon.shadow || '#1e293b', 'stroke-width': .8 }));
    const rx = r * Math.abs(Math.cos(2 * Math.PI * phase));
    let d;
    if (phase < 0.5) d = `M${c},${c - r} A${r},${r} 0 0 1 ${c},${c + r} A${rx},${r} 0 0 ${phase < 0.25 ? 0 : 1} ${c},${c - r}`;
    else d = `M${c},${c - r} A${r},${r} 0 0 0 ${c},${c + r} A${rx},${r} 0 0 ${phase < 0.75 ? 0 : 1} ${c},${c - r}`;
    if (phase > 0.02 && phase < 0.98) svg.appendChild(mk('path', { d, fill: moon.color || '#e2e8f0' }));
    const t = document.createElementNS(NS, 'title');
    const names = ['Luna nueva', 'Creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Menguante'];
    t.textContent = `${moon.name}: ${names[Math.round(phase * 8) % 8]}`;
    svg.appendChild(t);
    return svg;
  }

  /* ---------- Clima ---------- */
  const CLIMATES = {
    tropical: { name: 'Selva Tropical (Ecuatorial)', desc: 'Calor y humedad todo el año, lluvia casi a diario; el mes más frío nunca baja de 18°C. 23–28°C.', mean: 25.5, amp: 2.5, wet: .7, wetSeason: .1 },
    desert: { name: 'Desierto Árido', desc: 'Días abrasadores, noches frías y casi nunca llueve. Inviernos templados y veranos de calor extremo, con picos de hasta 50°C. 15–36°C.', mean: 25.5, amp: 10.5, wet: .03, wetSeason: .02 },
    mediterranean: { name: 'Mediterráneo', desc: 'Inviernos suaves y lluviosos, veranos calurosos y secos (el mes más cálido supera los 22°C). 11–27°C.', mean: 19, amp: 8, wet: .22, wetSeason: .2 },
    oceanic: { name: 'Oceánico', desc: 'Veranos frescos (por debajo de 22°C), inviernos suaves sin heladas fuertes, llovizna y nubes frecuentes. 4–18°C.', mean: 11, amp: 7, wet: .45, wetSeason: .1 },
    continental: { name: 'Continental Húmedo', desc: 'Veranos cálidos, inviernos gélidos con nieve (el mes más frío baja de -3°C), cuatro estaciones bien definidas. -10–23°C.', mean: 6.5, amp: 16.5, wet: .32, wetSeason: -.05 },
    subarctic: { name: 'Subártico / Boreal', desc: 'Veranos cortos y frescos, con menos de cuatro meses por encima de 10°C, e inviernos largos y muy fríos (pueden rozar los -38°C). -25–16°C.', mean: -4.5, amp: 20.5, wet: .28, wetSeason: -.05 },
    tundra: { name: 'Tundra', desc: 'Helado casi todo el año; el mes más cálido no pasa de 10°C (ni baja de 0°C) y hay poca precipitación. -28–6°C.', mean: -11, amp: 17, wet: .18, wetSeason: 0 },
    alpine: { name: 'Alta Montaña / Alpino', desc: 'Clima de montaña: frío, ventoso, nieve en invierno y veranos frescos que no superan los 10°C. -14–8°C.', mean: -3, amp: 11, wet: .42, wetSeason: .08 }
  };
  const PHENOMENA = [['rain', 'Lluvia', 'cloud-rain'], ['snow', 'Nieve', 'cloud-snow'], ['storm', 'Tormentas', 'cloud-lightning'], ['lightning', 'Rayos', 'zap'], ['hail', 'Granizo', 'cloud-hail'],
    ['fog', 'Niebla', 'cloud-fog'], ['wind', 'Viento', 'wind'], ['heat', 'Ola de calor', 'thermometer-sun'], ['sand', 'Tormenta de arena', 'tornado']];

  const hash = (a, b, s = 0) => { let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + s * 7919, 0xc2b2ae35); x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; return ((x >>> 0) % 10000) / 10000; };

  function climateParams(cal) {
    const cl = cal.climate || {};
    const base = cl.preset === 'custom' ? { mean: cl.customMean ?? 12, amp: cl.customAmp ?? 8, wet: (cl.customWet ?? 35) / 100, wetSeason: 0 } : (CLIMATES[cl.preset] || CLIMATES.oceanic);
    const tiltF = (Number(cl.tilt ?? 23.5) / 23.5);
    const latF = U.clamp(Math.abs(Number(cl.latitude ?? 40)) / 40, 0.05, 2.2);
    return { ...base, mean: base.mean + (Number(cl.baseTemp ?? 15) - 15), amp: base.amp * U.clamp(tiltF * latF, 0, 2.5), variability: Number(cl.variability ?? 50) / 50, wind: Number(cl.wind ?? 100) / 100 };
  }

  /** Temperatura media y probabilidad de lluvia para un día del año. */
  /** Media mensual (temperatura y lluvia) de un clima predefinido, para "Rellenar meses". */
  function monthlyFrom(cal, preset) {
    const tmp = { ...cal, climate: { ...(cal.climate || {}), preset, seasons: [], monthly: null } };
    let acc = 0;
    return cal.months.map(m => { const mid = acc + Math.floor(Number(m.days) / 2); acc += Number(m.days); const c = dayClimate(tmp, mid); return { t: Math.round(c.temp), w: Math.round(c.wet * 100) }; });
  }
  /** Clima personalizado: interpolación suave (coseno) entre los centros de los meses. */
  function monthlyClimate(cal, doy) {
    const ms = cal.climate.monthly, len = daysInYear(cal);
    const centers = []; let acc = 0;
    cal.months.forEach(m => { centers.push(acc + Number(m.days) / 2); acc += Number(m.days); });
    const n = centers.length;
    let i = centers.findIndex((c, k) => doy < c) - 1;
    if (i < -1) i = n - 1;
    const a = i < 0 ? n - 1 : i, z = (a + 1) % n;
    let ca = centers[a], cz = centers[z];
    let d = doy;
    if (cz <= ca) { if (d < ca) d += len; cz += len; }
    const f = cz === ca ? 0 : (d - ca) / (cz - ca);
    const s = (1 - Math.cos(Math.PI * U.clamp(f, 0, 1))) / 2;
    const A = ms[a] || { t: 12, w: 35 }, Z = ms[z] || A;
    return { temp: A.t + (Z.t - A.t) * s, wet: U.clamp((A.w + (Z.w - A.w) * s) / 100, 0, .95) };
  }
  function dayClimate(cal, doy) {
    const cl = cal.climate || {};
    if (cl.preset === 'custom' && Array.isArray(cl.monthly) && cl.monthly.length === cal.months.length) {
      let { temp, wet } = monthlyClimate(cal, doy);
      for (const season of cl.seasons || []) if ((season.months || []).includes(monthOfDoy(cal, doy))) { temp += Number(season.temp) || 0; wet = U.clamp(wet + (Number(season.wet) || 0) / 100, 0, .95); }
      return { temp, wet };
    }
    const p = climateParams(cal);
    const len = daysInYear(cal);
    const spring = dayOfYear(cal, { m: U.clamp(cl.springMonth ?? 0, 0, cal.months.length - 1), d: cl.springDay || 1 });
    const s = Math.sin(2 * Math.PI * (doy - spring) / len); // 1 = pleno verano
    let temp = p.mean + p.amp * s;
    let wet = U.clamp(p.wet - p.wetSeason * s, 0, 0.95);
    for (const season of cl.seasons || []) {
      const m = monthOfDoy(cal, doy);
      if ((season.months || []).includes(m)) { temp += Number(season.temp) || 0; wet = U.clamp(wet + (Number(season.wet) || 0) / 100, 0, .95); }
    }
    return { temp, wet };
  }
  function monthOfDoy(cal, doy) { let acc = 0; for (let i = 0; i < cal.months.length; i++) { acc += Number(cal.months[i].days); if (doy < acc) return i; } return cal.months.length - 1; }

  function weatherFor(cal, date) {
    const cl = cal.climate || {};
    const ph = cl.phenomena || {};
    const p = climateParams(cal);
    const { temp: t0, wet } = dayClimate(cal, dayOfYear(cal, date));
    const r1 = hash(date.y, absDay(cal, date), 1), r2 = hash(date.y, absDay(cal, date), 2), r3 = hash(date.y, absDay(cal, date), 3);
    // Variación diaria: ±grados elegidos en el clima personalizado; si no, según la variabilidad
    const spread = cl.preset === 'custom' && cl.dailyVar != null ? Number(cl.dailyVar) * 2 : 8 * p.variability;
    const temp = Math.round(t0 + (r3 - .5) * spread);
    const rains = r1 < wet;
    let k;
    if (rains) {
      if (temp <= 0 && ph.snow) k = 'snow';
      else if (r2 < .06 && ph.hail && temp > 4) k = 'hail';
      else if (r2 < .22 && temp > 14 && ph.storm) k = 'storm';
      else if (r2 < .3 && temp > 14 && ph.lightning) k = 'lightning';
      else if (ph.rain) k = 'rain';
      else k = 'cloud';
    } else if (ph.heat && temp > p.mean + p.amp * .75 + 6) k = 'heat';
    else if (ph.sand && p.wet < .08 && r2 < .08 * p.wind) k = 'sand';
    else if (ph.wind && r2 > 1 - .1 * p.wind) k = 'wind';
    else if (ph.fog && wet > .3 && r2 < .1 && temp < 16) k = 'fog';
    else k = r2 < wet * 1.1 ? 'cloud' : r2 < wet * 1.8 + .15 ? 'csun' : 'sun';
    return { kind: k, temp };
  }
  const WX = { sun: ['sun', 'Despejado'], csun: ['cloud-sun', 'Parcialmente nublado'], cloud: ['cloud', 'Nublado'], rain: ['cloud-rain', 'Lluvia'], snow: ['cloud-snow', 'Nieve'], storm: ['cloud-lightning', 'Tormenta'],
    lightning: ['zap', 'Rayos'], hail: ['cloud-hail', 'Granizo'], fog: ['cloud-fog', 'Niebla'], wind: ['wind', 'Viento'], heat: ['thermometer-sun', 'Ola de calor'], sand: ['tornado', 'Tormenta de arena'] };
  function weatherIcon(w) { const [ic, label] = WX[w.kind]; return h('span.wx.wx-' + w.kind, { title: `${label} · ${w.temp}°C` }, icon(ic)); }

  /** Vista previa anual (temperatura y precipitación). */
  function climateChart(cal, width = 520, height = 130) {
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const len = daysInYear(cal);
    const pts = [];
    for (let d = 0; d < len; d += Math.max(1, Math.floor(len / 120))) { const c = dayClimate(cal, d); pts.push({ d, t: c.temp, w: c.wet }); }
    const ts = pts.map(p => p.t);
    const tmin = Math.min(...ts) - 3, tmax = Math.max(...ts) + 3;
    const X = d => 10 + d / len * (width - 20), YT = t => 14 + (1 - (t - tmin) / (tmax - tmin || 1)) * (height - 34), YW = w => height - 20 - w * (height - 40);
    const svg = mk('svg', { width: '100%', viewBox: `0 0 ${width} ${height}` });
    svg.appendChild(mk('path', { d: `M${X(0)},${height - 20} ` + pts.map(p => `L${X(p.d)},${YW(p.w)}`).join(' ') + ` L${X(pts[pts.length - 1].d)},${height - 20} Z`, fill: 'rgba(96,180,220,.35)', stroke: 'rgba(96,180,220,.8)', 'stroke-width': 1 }));
    svg.appendChild(mk('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d)},${YT(p.t)}`).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }));
    let acc = 0;
    for (const m of cal.months) { const x = X(acc); svg.appendChild(mk('line', { x1: x, x2: x, y1: 10, y2: height - 20, stroke: 'var(--line-strong)', 'stroke-dasharray': '2 3' })); const tx = mk('text', { x: x + 2, y: height - 6, 'font-size': 8, fill: 'var(--muted)', 'font-family': 'Montserrat' }); tx.textContent = m.name.slice(0, 3).toUpperCase(); svg.appendChild(tx); acc += Number(m.days); }
    const lt = mk('text', { x: width - 12, y: 12, 'font-size': 9, fill: 'var(--muted)', 'text-anchor': 'end', 'font-family': 'Montserrat' }); lt.textContent = `${Math.round(Math.min(...ts))}° / ${Math.round(Math.max(...ts))}°C`; svg.appendChild(lt);
    // Clic (o arrastre) sobre la gráfica: línea guía, puntos y datos del día
    const guide = mk('line', { y1: 10, y2: height - 20, stroke: 'var(--accent)', 'stroke-width': 1, opacity: 0 });
    const dotT = mk('circle', { r: 3.5, fill: 'var(--accent)', stroke: '#fff', 'stroke-width': 1.5, opacity: 0 });
    const dotW = mk('circle', { r: 3.5, fill: '#4fb0dc', stroke: '#fff', 'stroke-width': 1.5, opacity: 0 });
    svg.append(guide, dotT, dotW);
    const wrap = h('div.cchart', svg);
    const tip = h('div.cchart-tip.hidden');
    wrap.appendChild(tip);
    const show = e => {
      const r = svg.getBoundingClientRect();
      const vx = (e.clientX - r.left) * width / r.width;
      const d = U.clamp(Math.round((vx - 10) / (width - 20) * len), 0, len - 1);
      const p = pts.reduce((a, q) => Math.abs(q.d - d) < Math.abs(a.d - d) ? q : a, pts[0]);
      const x = X(p.d);
      for (const [el, y] of [[guide, null], [dotT, YT(p.t)], [dotW, YW(p.w)]]) { el.setAttribute(el === guide ? 'x1' : 'cx', x); if (el === guide) el.setAttribute('x2', x); else el.setAttribute('cy', y); el.setAttribute('opacity', 1); }
      const mi = monthOfDoy(cal, p.d);
      tip.innerHTML = '';
      tip.append(h('b', (cal.months[mi]?.name || '').toUpperCase()), h('div', h('span', 'Temp: '), h('strong.t', Math.round(p.t) + '°C')), h('div', h('span', 'Lluvia: '), h('strong.w', Math.round(p.w * 100) + '%')));
      tip.classList.remove('hidden');
      const px = x / width * r.width;
      const tw = tip.offsetWidth || 120;
      tip.style.left = (px + 18 + tw > r.width ? px - 18 - tw : px + 18) + 'px';
      tip.style.top = ((YT(p.t) + YW(p.w)) / 2 / height * r.height) + 'px';
    };
    svg.style.cursor = 'crosshair';
    svg.addEventListener('mousedown', e => { show(e); UI.dragMove(e, { onMove: (_a, _b, ev) => show(ev) }); });
    return wrap;
  }

  /* ---------- Plantillas ---------- */
  const mk = (list, days = 30) => list.map(n => Array.isArray(n) ? { name: n[0], days: n[1], type: n[2] || 'month' } : { name: n, days, type: 'month' });
  const TEMPLATES = {
    fantasy: { name: 'Fantasía por defecto', desc: 'Doce lunas de treinta días con una semana de siete jornadas.', build: () => ({
      name: 'Calendario de las Doce Lunas', yearLabel: 'Año', era: 'de la Era del Alba',
      weekdays: ['Solmar', 'Lunden', 'Brasadía', 'Vientro', 'Raizdía', 'Estela', 'Velo'],
      months: mk(['Hielo Naciente', 'Escarcha Tardía', 'Deshielo', 'Brote', 'Siembra', 'Flor Alta', 'Pleno Estío', 'Brasa Dorada', 'Cosecha', 'Vendimia', 'Brumas', 'Noche Larga'])
    }) },
    gregorian: { name: 'Gregoriano', desc: 'Calendario terrestre estándar de 12 meses.', build: () => ({
      name: 'Gregoriano', yearLabel: 'Año', era: 'd. C.', weekdays: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      months: mk([['Enero', 31], ['Febrero', 28], ['Marzo', 31], ['Abril', 30], ['Mayo', 31], ['Junio', 30], ['Julio', 31], ['Agosto', 31], ['Septiembre', 30], ['Octubre', 31], ['Noviembre', 30], ['Diciembre', 31]])
    }) },
    realms: { name: 'Reinos con festividades', desc: '12 meses de 30 días + 5 festividades intercalares de un día (365 días).', build: () => ({
      name: 'Calendario de los Reinos', yearLabel: 'Año', era: 'del Reino', weekdays: ['Primerdía', 'Segundía', 'Tercerdía', 'Cuartodía', 'Quintodía', 'Sextodía', 'Séptidía', 'Octadía', 'Novedía', 'Décadía'],
      months: mk(['Altoinvierno', ['Fiesta del Invierno', 1, 'festival'], 'Garra del Frío', 'Ocaso del Hielo', ['Verdor', 1, 'festival'], 'Lluvias', 'Florecer', 'Estío', ['Solsticio', 1, 'festival'], 'Calor Alto', 'Siega', ['Cosecha Mayor', 1, 'festival'], 'Hojas Caídas', 'Podredumbre', ['Noche de Ánimas', 1, 'festival'], 'Ocaso', 'Cenizas'])
    }) },
    custom: { name: 'Personalizado (desde cero)', desc: 'Define cada detalle de tu sistema celeste único.', build: () => ({
      name: 'Mi calendario', yearLabel: 'Año', era: '', weekdays: ['Día 1', 'Día 2', 'Día 3', 'Día 4', 'Día 5', 'Día 6', 'Día 7'], months: mk(['Primer mes', 'Segundo mes'])
    }) }
  };

  /* ---------- Asistente de 6 pasos ---------- */
  function openWizard(book, onDone, startStep = 0, { settings = false } = {}) {
    const editing = !!book.calendar.configured;
    const cal = JSON.parse(JSON.stringify(book.calendar));
    cal.climate = Object.assign(Store.defaultClimate(), cal.climate || {});
    cal.moons ||= [];
    let step = startStep, tpl = editing ? 'keep' : 'fantasy';
    const TOTAL = 6;
    const body = h('div');
    const progress = h('div.modal-progress');
    const sub = () => `Paso ${step + 1} de ${TOTAL}`;
    const back = h('button.btn', { onclick: () => { step--; draw(); } }, icon('arrow-left'), 'Atrás');
    const next = h('button.btn.primary');
    const heading = (ic, t, d) => settings ? [] : [h('div.wiz-h', ic && icon(ic), t), h('p.wiz-p', d)];

    const steps = [
      () => [heading(null, 'Elige una plantilla', 'Comienza con un calendario estándar o construye el tuyo desde cero.'),
        h('div.wiz-list',
          editing && h('div.wiz-opt' + (tpl === 'keep' ? '.sel' : ''), { onclick: () => { tpl = 'keep'; draw(); } }, h('b', 'Mantener la configuración actual'), h('span', `${cal.months.length} meses · ${cal.weekdays.length} días por semana`)),
          Object.entries(TEMPLATES).map(([k, t]) => h('div.wiz-opt' + (tpl === k ? '.sel' : '') + (k === 'custom' ? '.dashed' : ''), { onclick: () => { tpl = k; draw(); } }, h('b', t.name), h('span', t.desc))))],
      () => [heading(null, 'Fijar los cimientos', 'Define el año de inicio de tu historia y cómo se nombran los años.'),
        h('div.field-row.three',
          h('label.field', h('span', 'Año actual'), h('input', { type: 'number', value: cal.currentYear, oninput: e => cal.currentYear = Number(e.target.value) || 0 })),
          h('label.field', h('span', 'Etiqueta del año'), h('input', { value: cal.yearLabel, placeholder: 'Año, Ciclo…', oninput: e => cal.yearLabel = e.target.value })),
          h('label.field', h('span', 'Era'), h('input', { value: cal.era, placeholder: 'de la Primera Era', oninput: e => cal.era = e.target.value }))),
        h('label.field', { style: { marginTop: '14px' } }, h('span', 'Nombre del calendario'), h('input', { value: cal.name, oninput: e => cal.name = e.target.value })),
        h('p.small.muted.ui', { style: { marginTop: '8px' } }, 'El año en el que comienza tu historia. Podrás navegar a cualquier otro año.')],
      () => [heading('calendar', 'Días de la semana', 'Nombra los días de tu semana. Lo estándar son 7, pero los mundos de fantasía pueden ser diferentes.'),
        h('div.stack', { style: { gap: '6px' } }, cal.weekdays.map((d, i) => h('div.wiz-row', h('span.num', '#' + (i + 1)),
          h('input.nm', { value: d, oninput: e => cal.weekdays[i] = e.target.value }),
          h('button.icon-btn', { disabled: cal.weekdays.length <= 1, onclick: () => { cal.weekdays.splice(i, 1); draw(); } }, icon('trash-2')))),
          h('button.wiz-add', { onclick: () => { cal.weekdays.push('Nuevo día'); draw(); } }, '+ Añadir día')),
        h('label.field', { style: { marginTop: '14px', maxWidth: '240px' } }, h('span', 'Desfase del primer día'), h('input', { type: 'number', value: cal.offset || 0, oninput: e => cal.offset = Number(e.target.value) || 0 }))],
      () => [heading('calendar-range', 'Meses del año', `Define los meses o eras, y cuántos días contienen. Total: ${daysInYear(cal)} días.`),
        h('div.stack.months-list', { style: { gap: '8px' } }, cal.months.map((m, i) => h('div.wiz-row', h('span.num', '#' + (i + 1)),
          h('input.nm', { value: m.name, oninput: e => m.name = e.target.value }),
          h('div.mini', h('span.lbl', 'Días'), h('input', { type: 'number', min: 1, value: m.days, style: { width: '64px' }, oninput: e => m.days = Math.max(1, Number(e.target.value) || 1) })),
          h('div.mini', h('span.lbl', 'Tipo'), (() => { const s = h('select', { onchange: e => m.type = e.target.value }, h('option', { value: 'month' }, 'Mes'), h('option', { value: 'festival' }, 'Festividad')); s.value = m.type || 'month'; return s; })()),
          h('button.icon-btn', { disabled: cal.months.length <= 1, onclick: () => { cal.months.splice(i, 1); draw(); } }, icon('trash-2')))),
          h('button.wiz-add', { onclick: () => { cal.months.push({ name: 'Nuevo mes', days: 30, type: 'month' }); draw(); } }, '+ Añadir mes'))],
      () => [heading('moon', 'Cuerpos celestes', 'Añade lunas que orbiten tu mundo. Sus fases se mostrarán en el calendario.'),
        cal.moons.length ? h('div.stack', { style: { gap: '10px', marginBottom: '10px' } }, cal.moons.map((mo, i) => h('div.moon-card',
          h('label.field', h('span', 'Nombre'), h('input', { value: mo.name, oninput: e => mo.name = e.target.value })),
          h('div.row', h('label.field', h('span', 'Color'), h('input', { type: 'color', value: mo.color, oninput: e => mo.color = e.target.value })),
            h('label.field', h('span', 'Sombra'), h('input', { type: 'color', value: mo.shadow, oninput: e => mo.shadow = e.target.value }))),
          h('div.row', h('label.field', h('span', 'Ciclo (días)'), h('input', { type: 'number', min: 1, value: mo.cycle, style: { width: '60px' }, oninput: e => mo.cycle = Math.max(1, Number(e.target.value) || 28) })),
            h('label.field', h('span', 'Desfase'), h('input', { type: 'number', value: mo.offset, style: { width: '56px' }, oninput: e => mo.offset = Number(e.target.value) || 0 }))),
          h('button.icon-btn', { onclick: () => { cal.moons.splice(i, 1); draw(); } }, icon('trash-2')))))
          : h('div.dashed-box', { style: { padding: '30px', textAlign: 'center', marginBottom: '10px' } }, h('div', { style: { color: 'var(--line-strong)' } }, icon('moon')), h('p.ui.small.muted', 'No hay lunas orbitando este mundo todavía.')),
        h('button.wiz-add', { onclick: () => { cal.moons.push({ id: U.uid(), name: cal.moons.length ? 'Luna ' + (cal.moons.length + 1) : 'Nueva Luna', cycle: 28, color: '#E2E8F0', shadow: '#1E293B', offset: 0 }); draw(); } }, '+ Añadir luna')],
      () => climateStep(),
      () => {
        cal.events ||= [];
        return [h('p.wiz-p', 'Fiestas y fechas que se repiten cada año. Se muestran en el calendario sobre su día.'),
          cal.events.length ? h('div.stack', { style: { gap: '8px' } }, cal.events.map((ev, i) => h('div.wiz-row',
            h('input.nm', { value: ev.name, placeholder: 'Nombre del evento', oninput: e => ev.name = e.target.value }),
            h('div.mini', h('span.lbl', 'Mes'), (() => { const sl = h('select', { onchange: e => { ev.m = Number(e.target.value); draw(); } }, cal.months.map((m, mi) => h('option', { value: mi }, m.name))); sl.value = String(ev.m || 0); return sl; })()),
            h('div.mini', h('span.lbl', 'Día'), h('input', { type: 'number', min: 1, max: Number(cal.months[ev.m || 0]?.days || 30), value: ev.d || 1, style: { width: '60px' }, oninput: e => ev.d = U.clamp(Number(e.target.value) || 1, 1, Number(cal.months[ev.m || 0]?.days || 30)) })),
            h('input', { type: 'color', value: ev.color || '#a0472f', style: { width: '38px' }, oninput: e => ev.color = e.target.value }),
            h('button.icon-btn', { onclick: () => { cal.events.splice(i, 1); draw(); } }, icon('trash-2')))))
            : h('div.dashed-box', { style: { padding: '26px', textAlign: 'center' } }, h('p.ui.small.muted', 'Aún no hay eventos anuales.')),
          h('button.wiz-add', { onclick: () => { cal.events.push({ id: U.uid(), name: 'Nueva festividad', m: 0, d: 1, color: '#a0472f' }); draw(); } }, '+ Añadir evento')];
      }
    ];
    const TABS = [['months', 'calendar-days', 'Meses', 3], ['weekdays', 'calendar', 'Días de la Semana', 2], ['moons', 'moon', 'Lunas', 4], ['events', 'party-popper', 'Eventos', 6], ['climate', 'cloud', 'Clima', 5], ['general', 'sliders-horizontal', 'General', 1]];
    let tab = settings ? (TABS.find(t => t[3] === startStep) ? startStep : 3) : null;

    function climateStep() {
      const cl = cal.climate;
      const chart = h('div.climate-chart');
      const drawChart = () => { chart.innerHTML = ''; chart.append(h('div.row.between', { style: { marginBottom: '4px' } }, h('span.lbl', h('span', { style: { color: 'var(--accent)' } }, '— '), 'Temperatura (°C)  ', h('span', { style: { color: '#60b4dc' } }, '● '), 'Precipitación'), h('span.lbl', 'Vista previa de un año')), climateChart(cal)); };
      const presets = h('div');
      let varV = null;
      const windSlot = h('div.field');
      // Ventosidad: primero el nombre (y el valor), debajo el control
      const windBlock = withHelp => {
        const val = h('b', (cl.wind ?? 100) + '%');
        return h('div.cm-x.cm-wind', h('div.cm-xh', h('span.lbl.accent', icon('wind'), 'Ventosidad'), val),
          UI.range({ min: 0, max: 200, value: cl.wind ?? 100, oninput: v => { cl.wind = v; val.textContent = v + '%'; } }),
          withHelp && h('p.cm-help', 'Escala todas las velocidades del viento. 0% es calma total, 100% es lo normal y 200% es un mundo propenso a vendavales.'));
      };
      const drawPresets = () => {
        presets.innerHTML = '';
        // En personalizado la ventosidad va con los meses y el inicio de la primavera no se usa
        windSlot.innerHTML = '';
        if (cl.preset !== 'custom') windSlot.appendChild(windBlock(false));
        document.querySelectorAll('.cm-general').forEach(x => x.classList.toggle('hidden', cl.preset === 'custom'));
        U.refreshIcons(windSlot);
        if (cl.preset === 'custom') {
          // Meses configurados: temperatura media y días de lluvia de cada uno
          cl._from ||= cl._lastPreset || 'mediterranean';
          if (!Array.isArray(cl.monthly) || cl.monthly.length !== cal.months.length) {
            const old = Array.isArray(cl.monthly) ? cl.monthly : [];
            const fill = monthlyFrom(cal, cl._from);
            cl.monthly = cal.months.map((_, i) => old[i] || fill[i]);
          }
          // Al cambiar «Partir de», los meses toman los datos de ese clima y los sliders se mueven a sus valores
          const setters = [];
          const applyFrom = () => { cl.monthly = monthlyFrom(cal, cl._from); setters.forEach(fn => fn()); drawChart(); };
          const fromSel = h('select.cm-from', { onchange: e => { cl._from = e.target.value; applyFrom(); } }, Object.entries(CLIMATES).map(([k, c]) => h('option', { value: k }, c.name.replace(/ \(.*\)$/, '').replace(/ \/.*$/, ''))));
          fromSel.value = cl._from;
          const pair = (min, max, val, unit, on, get) => {
            const num = h('input.cm-num', { type: 'number', min, max, value: val });
            const rng = UI.range({ min, max, value: val, oninput: v => { num.value = v; on(Number(v)); } });
            num.addEventListener('input', () => { const v = U.clamp(Number(num.value) || 0, min, max); rng.value = v; rng.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%'); on(v); });
            num.addEventListener('change', () => { num.value = U.clamp(Number(num.value) || 0, min, max); });
            // Mover el slider al valor nuevo (p. ej. al cambiar el clima de partida)
            setters.push(() => {
              const to = U.clamp(Math.round(get()), min, max), from = Number(rng.value), t0 = performance.now();
              const step = now => { const k = Math.min(1, (now - t0) / 380), e = 1 - Math.pow(1 - k, 3), v = Math.round(from + (to - from) * e);
                num.value = v; rng.value = v; rng.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%'); if (k < 1) requestAnimationFrame(step); };
              requestAnimationFrame(step);
            });
            return h('div.cm-pair', rng, h('div.cm-val', num, h('span.cm-u', unit)));
          };
          presets.append(
            h('p.cm-intro', 'Introduce la temperatura media y la frecuencia de lluvia de cada mes. El motor suaviza la transición entre meses y añade variación diaria para que no haya dos días iguales.'),
            h('div.cm-from-box', h('span.cm-from-l', icon('sliders-horizontal'), 'Partir de'), fromSel,
              h('button.btn.soft.sm', { title: 'Vuelve a poner en cada mes los valores del clima elegido', onclick: applyFrom }, icon('rotate-ccw'), 'Reestablecer')),
            h('div.cm-head', h('span'), h('span.lbl', icon('thermometer'), 'Temperatura media'), h('span.lbl', icon('cloud-rain'), 'Días de lluvia')),
            h('div.cm-rows', cal.months.map((mo, i) => h('div.cm-row',
              h('b.cm-name', mo.name),
              pair(-40, 45, Math.round(cl.monthly[i].t), '°C', v => { cl.monthly[i].t = v; drawChart(); }, () => cl.monthly[i].t),
              pair(0, 100, Math.round(cl.monthly[i].w), '%', v => { cl.monthly[i].w = v; drawChart(); }, () => cl.monthly[i].w)))),
            h('div.cm-extra',
              h('div.cm-x', h('div.cm-xh', h('span.lbl.accent', icon('thermometer'), 'Variación diaria'), varV = h('b', '±' + (cl.dailyVar ?? 4) + '°C')),
                UI.range({ min: 0, max: 15, value: cl.dailyVar ?? 4, oninput: v => { cl.dailyVar = Number(v); varV.textContent = '±' + v + '°C'; } }),
                h('p.cm-help', 'Cuánto puede desviarse un día concreto por encima o por debajo de la media mensual.')),
              windBlock(true)));
          U.refreshIcons(presets);
        } else presets.appendChild(h('div.climate-grid', Object.entries(CLIMATES).map(([k, c]) => h('div.climate-opt' + (cl.preset === k ? '.sel' : ''), { onclick: () => { cl.preset = k; drawPresets(); drawChart(); } }, h('b', c.name), h('span', c.desc)))));
      };
      const sliderRow = (label, min, max, val, unit, on) => { const v = h('span.v', val + unit); return h('div.slider-row', h('span.t.ui.small', label), UI.range({ min, max, step: max - min > 40 ? 1 : .5, value: val, oninput: x => { v.textContent = x + unit; on(x); } }), v); };
      const springSel = h('select', { onchange: e => { cl.springMonth = Number(e.target.value); drawChart(); } }, cal.months.map((m, i) => h('option', { value: i }, m.name)));
      springSel.value = String(U.clamp(cl.springMonth ?? 0, 0, cal.months.length - 1));
      const seasons = h('div');
      const quick = { 'Primavera': [2, 0], 'Verano': [6, -15], 'Otoño': [0, 10], 'Invierno': [-6, 10], 'Estación húmeda': [0, 35], 'Estación seca': [2, -30] };
      const quickBox = h('div.row.wrap', { style: { gap: '6px', marginBottom: '8px' } });
      const drawQuick = () => {
        quickBox.innerHTML = '';
        const free = Object.entries(quick).filter(([n]) => !cl.seasons.some(s => U.normalize(s.name || '') === U.normalize(n)));
        quickBox.append(h('span.lbl', 'Añadir rápido'), free.length ? free.map(([n, [t, w]]) => h('button.chip.pill.clickable', { onclick: () => { cl.seasons.push({ id: U.uid(), name: n, months: [], temp: t, wet: w }); drawSeasons(); } }, '+ ' + n))
          : h('span.small.muted.italic', 'Ya añadiste todas las estaciones rápidas.'));
      };
      const drawSeasons = () => {
        drawQuick();
        seasons.innerHTML = '';
        if (!cl.seasons.length) seasons.appendChild(h('div.dashed-box', { style: { padding: '14px', textAlign: 'center' } }, h('span.small.muted.italic', 'Aún no hay estaciones. Añade una o parte de una plantilla.')));
        cl.seasons.forEach((s, i) => seasons.appendChild(h('div.season-card',
          h('div.season-top', h('input.nm', { value: s.name, placeholder: 'Nombre de la estación', oninput: e => s.name = e.target.value, onchange: () => drawQuick() }),
            h('button.icon-btn', { title: 'Eliminar estación', onclick: () => { cl.seasons.splice(i, 1); drawSeasons(); drawChart(); } }, icon('trash-2'))),
          h('div.season-months', cal.months.map((m, mi) => h('label.chip.clickable' + (s.months.includes(mi) ? '.on' : ''),
            h('input', { type: 'checkbox', checked: s.months.includes(mi), style: { display: 'none' }, onchange: e => { e.target.checked ? s.months.push(mi) : s.months.splice(s.months.indexOf(mi), 1); drawSeasons(); drawChart(); } }), m.name.slice(0, 14)))),
          sliderRow('Temperatura', -20, 20, s.temp || 0, '°C', v => { s.temp = v; drawChart(); }),
          sliderRow('Precipitación', -50, 50, s.wet || 0, '%', v => { s.wet = v; drawChart(); }))));
        U.refreshIcons(seasons);
      };
      const pheno = h('div.pheno-grid');
      const drawPheno = () => { pheno.innerHTML = ''; for (const [k, label, ic] of PHENOMENA) pheno.appendChild(h('div.pheno' + (cl.phenomena[k] ? '' : '.off'), { onclick: () => { cl.phenomena[k] = !cl.phenomena[k]; drawPheno(); } }, icon(ic), label)); U.refreshIcons(pheno); };
      const physics = h('div.hidden', h('p.small.muted.ui', { style: { margin: '10px 0' } }, 'Los parámetros planetarios que hay detrás del clima simulado. Los ajustes predefinidos usan valores razonables; modifícalos para mundos poco habituales.'),
        h('div.panel.panel-rows',
          sliderRow('Inclinación axial', 0, 60, cl.tilt ?? 23.5, '°', v => { cl.tilt = v; drawChart(); }),
          sliderRow('Temperatura base', -10, 40, cl.baseTemp ?? 15, '°C', v => { cl.baseTemp = v; drawChart(); }),
          sliderRow('Latitud', 0, 90, cl.latitude ?? 40, '°N', v => { cl.latitude = v; drawChart(); }),
          sliderRow('Variabilidad del clima', 0, 100, cl.variability ?? 50, '%', v => { cl.variability = v; })));
      setTimeout(() => { drawChart(); drawPresets(); drawSeasons(); drawPheno(); });
      return [heading('cloud-sun', 'Clima y entorno', 'Selecciona las condiciones climáticas. El tiempo de cada día se generará a partir de ellas.'),
        chart,
        h('div.lbl.accent', { style: { margin: '18px 0 6px' } }, 'Fuente de clima'),
        UI.seg([{ value: 'preset', label: 'Ajuste de clima' }, { value: 'custom', label: 'Personalizado' }], cl.preset === 'custom' ? 'custom' : 'preset', v => { if (v === 'custom' && cl.preset !== 'custom') { cl._lastPreset = cl.preset; cl._from = CLIMATES[cl.preset] ? cl.preset : (cl._from || 'mediterranean'); } cl.preset = v === 'custom' ? 'custom' : (cl._lastPreset || 'oceanic'); drawPresets(); drawChart(); }),
        h('div', { style: { marginTop: '10px' } }, presets),
        h('div.field-row.cm-general', { style: { marginTop: '16px' } },
          h('div.field', h('span.lbl', 'Inicio de la primavera'), h('div.row', springSel, h('input', { type: 'number', min: 1, value: cl.springDay || 1, style: { width: '70px' }, oninput: e => { cl.springDay = Math.max(1, Number(e.target.value) || 1); drawChart(); } }))),
          windSlot),
        h('div.row.between', { style: { margin: '18px 0 6px' } }, h('span.lbl.accent', 'Estaciones'), h('button.btn.soft.sm', { onclick: () => { cl.seasons.push({ id: U.uid(), name: 'Estación', months: [], temp: 0, wet: 0 }); drawSeasons(); } }, icon('plus'), 'Añadir estación')),
        quickBox,
        seasons,
        h('div.row.between', { style: { margin: '18px 0 6px' } }, h('span.lbl.accent', 'Fenómenos meteorológicos'),
          h('div.row', { style: { gap: '4px' } }, h('button.btn.sm', { onclick: () => { PHENOMENA.forEach(([k]) => cl.phenomena[k] = true); drawPheno(); } }, 'Todos'), h('button.btn.sm', { onclick: () => { PHENOMENA.forEach(([k]) => cl.phenomena[k] = false); drawPheno(); } }, 'Ninguno'))),
        h('p.small.muted.ui', { style: { marginBottom: '8px' } }, 'Solo pueden aparecer los fenómenos activados; los desactivados se sustituyen por un tiempo más suave.'),
        pheno,
        h('div.panel.pad.row', { style: { marginTop: '18px', cursor: 'pointer' }, onclick: e => { physics.classList.toggle('hidden'); e.currentTarget.querySelector('.chev').style.transform = physics.classList.contains('hidden') ? '' : 'rotate(180deg)'; } },
          icon('sliders-vertical'), h('span.lbl.grow', 'Física orbital y axial'), h('span.chev', icon('chevron-down'))),
        physics];
    }

    function draw() {
      body.innerHTML = '';
      if (settings) {
        tabsBox.innerHTML = '';
        for (const [, ic, label, idx] of TABS) tabsBox.appendChild(h('button.cs-tab' + (tab === idx ? '.on' : ''), { onclick: () => { tab = idx; draw(); } }, icon(ic), label));
        body.append(...[steps[tab]()].flat(3).filter(Boolean));
        U.refreshIcons(m.box);
        return;
      }
      body.append(...[steps[step]()].flat(3).filter(Boolean));
      progress.style.width = ((step + 1) / TOTAL * 100) + '%';
      m.box.querySelector('.modal-head .sub').textContent = sub();
      back.classList.toggle('hidden', step === 0);
      next.innerHTML = '';
      if (step === TOTAL - 1) { next.className = 'btn success'; next.append(icon('check'), 'Finalizar configuración'); }
      else { next.className = 'btn primary'; next.append('Siguiente', icon('arrow-right')); }
      U.refreshIcons(m.box);
      m.body.scrollTop = 0;
    }
    next.onclick = () => {
      if (step === 0 && tpl !== 'keep') {
        const t = TEMPLATES[tpl].build();
        Object.assign(cal, t);
        cal.view = { year: cal.currentYear, month: 0 };
      }
      if (step < TOTAL - 1) { step++; draw(); return; }
      saveCal();
    };
    function saveCal() {
      // Guardar
      cal.weekdays = cal.weekdays.map(x => String(x).trim() || 'Día');
      cal.months = cal.months.map(x => ({ name: String(x.name).trim() || 'Mes', days: Math.max(1, Number(x.days) || 1), type: x.type || 'month' }));
      cal.configured = true;
      cal.view ||= { year: cal.currentYear, month: 0 };
      cal.view.month = U.clamp(cal.view.month, 0, cal.months.length - 1);
      for (const p of book.plots) for (const ev of p.events) for (const k of ['date', 'endDate']) {
        const dt = ev[k];
        if (!dt) continue;
        if (dt.m >= cal.months.length) dt.m = cal.months.length - 1;
        dt.d = U.clamp(dt.d, 1, Number(cal.months[dt.m].days));
      }
      if (cal.climate.preset === 'custom' && Array.isArray(cal.climate.monthly) && cal.climate.monthly.length !== cal.months.length) { const fill = monthlyFrom(cal, cal.climate._from || 'mediterranean'); cal.climate.monthly = cal.months.map((_, i) => cal.climate.monthly[i] || fill[i]); }
      delete cal.climate._lastPreset; delete cal.climate._from;
      book.calendar = cal; Store.commit(book); UI.sound('success'); m.close(); UI.toast(settings ? 'Cambios aplicados' : 'Calendario configurado'); onDone && onDone();
    }
    const tabsBox = h('div.cs-tabs');
    const askDelete = () => {
      let dm;
      dm = UI.modal({ head: false, size: 'sm', cls: 'mb-confirm', body: h('div',
        h('div.mbc-head', h('span.mbc-ic', icon('trash-2')), h('h2', '¿Eliminar Calendario?'), h('button.icon-btn', { onclick: () => dm.close() }, icon('x'))),
        h('p', '¿Estás seguro de que quieres eliminar este calendario? Todos los meses y días definidos se perderán. Esta acción no se puede deshacer.'),
        h('div.mbc-foot', h('button.btn.ghost', { onclick: () => dm.close() }, 'Mantener calendario'),
          h('button.btn.mbc-danger', { onclick: () => {
            const fresh = Store.defaultCalendar();
            delete fresh.configured;
            book.calendar = fresh;
            Store.commit(book); UI.sound('delete'); dm.close(); m.close(); UI.toast('Calendario eliminado'); onDone && onDone();
          } }, icon('trash-2'), 'Eliminar todo'))) });
      U.refreshIcons(dm.box);
    };
    const m = settings
      ? UI.modal({ title: 'Ajustes del Calendario', body: h('div', tabsBox, body), size: 'wide', cls: 'cal-settings',
        footer: [h('button.btn.ghost.danger.left.cs-del', { onclick: askDelete }, icon('trash-2'), 'Eliminar Calendario'), h('button.btn.ghost.plain', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.primary.cs-apply', { onclick: saveCal }, 'Aplicar Cambios')] })
      : UI.modal({ title: editing ? 'Configurar Calendario' : 'Crear Calendario', sub: sub(), body, size: 'wide',
        footer: [h('button.btn.ghost.plain.left', { onclick: () => m.close() }, 'Cancelar'), back, next] });
    if (!settings) { m.box.style.width = 'min(640px, 100%)'; m.box.prepend(progress); }
    draw();
  }

  // Compatibilidad con la llamada antigua
  const openSettings = (book, onSave, startTab = 3) => openWizard(book, onSave, startTab, { settings: true });

  return { daysInYear, compare, compareEv, weekdayOf, absDay, dayOfYear, format, formatRange, evLabel, groupLabel, inRange, dateInput,
    moonPhase, moonSvg, weatherFor, weatherIcon, climateChart, CLIMATES, openWizard, openSettings };
})();
