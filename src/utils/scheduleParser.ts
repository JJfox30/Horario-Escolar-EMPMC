import { isDataSemAula } from './calendarioEscolar2027';
import {
  DadosHorario,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
  TipoRegistro,
  TodayScheduleStatus,
} from '../types/schedule';
import {
  DEFAULT_ESCOLA_CONFIG,
  escolaTitulo,
  getActiveEscolaConfig,
  horarioEscolarTitulo,
  sanitizeEscolaConfig,
} from './escolaConfig';

export {
  DEFAULT_ESCOLA_CONFIG,
  escolaTitulo,
  getActiveEscolaConfig,
  horarioEscolarTitulo,
  sanitizeEscolaConfig,
  setActiveEscolaConfig,
} from './escolaConfig';

export const ORDEM_DIAS_PLAN = DEFAULT_ESCOLA_CONFIG.dias.map((d) => d.nome);

export const LABEL_DIA: Record<string, string> = Object.fromEntries(
  DEFAULT_ESCOLA_CONFIG.dias.map((d) => [d.nome, d.label])
);

export const DIA_PARA_DIANUM: Record<string, number> = Object.fromEntries(
  DEFAULT_ESCOLA_CONFIG.dias.map((d) => [d.nome, d.diaNum])
);

export const DIA_CORES: Record<number, { bg: string; text: string }> = {
  0: { bg: '#1a73e8', text: '#ffffff' },
  1: { bg: '#0f9d58', text: '#ffffff' },
  2: { bg: '#e67e00', text: '#ffffff' },
  3: { bg: '#7b1fa2', text: '#ffffff' },
  4: { bg: '#c62828', text: '#ffffff' },
  5: { bg: '#00838f', text: '#ffffff' },
  6: { bg: '#5d4037', text: '#ffffff' },
};

export const HORARIOS_AULA: Record<string, { inicio: string; fim: string }> =
  Object.fromEntries(
    DEFAULT_ESCOLA_CONFIG.horarios.map((h) => [
      h.rotulo.replace(/[°º\s.]/g, ''),
      { inicio: h.inicio, fim: h.fim },
    ])
  );

export const COLS_TURMAS = DEFAULT_ESCOLA_CONFIG.turmas.map((t) => t.nome);

export function getConfigTurmas(config: EscolaConfig = getActiveEscolaConfig()): string[] {
  return config.turmas.map((t) => t.nome);
}

export function getConfigDias(config: EscolaConfig = getActiveEscolaConfig()): string[] {
  return config.dias.map((d) => d.nome);
}

export function getConfigHorarios(config: EscolaConfig = getActiveEscolaConfig()): string[] {
  return config.horarios.map((h) => h.rotulo);
}

export function getConfigLabels(config: EscolaConfig = getActiveEscolaConfig()): Record<string, string> {
  return Object.fromEntries(config.dias.map((d) => [d.nome, d.label]));
}

export function ordemDiaIndex(dia: string, config: EscolaConfig = getActiveEscolaConfig()): number {
  const idx = config.dias.findIndex((d) => normalizar(d.nome) === normalizar(dia));
  if (idx >= 0) return idx;
  const fallback = ORDEM_DIAS_PLAN.findIndex((d) => normalizar(d) === normalizar(dia));
  return fallback >= 0 ? config.dias.length + fallback : 999;
}

export const TIPOS_ESPECIAIS = [
  'VIVENCIA',
  'CONEXAO',
  'INTERVALO',
  'ALMOCO',
  'PRE-MEDIO',
  'PRE MEDIO',
  'IC -',
  'IC-',
  'GC ',
  'GC,',
  'MU -',
  'MU-',
  'CLUBE',
  'ARTE QUE CONTA',
];

export const CORES_PROFESSORES = [
  '#E53935', '#D81B60', '#8E24AA', '#5E35B1', '#3949AB', '#1E88E5',
  '#039BE5', '#00ACC1', '#00897B', '#43A047', '#7CB342', '#9E9D24',
  '#C08A00', '#E65100', '#FB8C00', '#F4511E', '#795548', '#546E7A',
  '#6D4C41', '#00897B', '#AA00FF', '#2962FF', '#00A152', '#E65100',
];

export function normalizar(str: string): string {
  return String(str || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function capitalize(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (c) => c.toUpperCase());
}

export function parseDataBR(str: string): Date | null {
  const parts = String(str || '').trim().split('/');
  if (parts.length !== 3) return null;
  const d = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const y = parseInt(parts[2], 10);
  if (isNaN(d) || isNaN(m) || isNaN(y)) return null;
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? null : dt;
}

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function hexParaColorId(hex: string): string {
  const MAPA = [
    { id: '1', r: 121, g: 134, b: 203 },
    { id: '2', r: 105, g: 192, b: 196 },
    { id: '3', r: 74, g: 163, b: 83 },
    { id: '4', r: 246, g: 191, b: 75 },
    { id: '5', r: 231, g: 135, b: 51 },
    { id: '6', r: 228, g: 79, b: 68 },
    { id: '7', r: 213, g: 55, b: 104 },
    { id: '8', r: 145, g: 93, b: 193 },
    { id: '9', r: 59, g: 120, b: 207 },
    { id: '10', r: 51, g: 182, b: 121 },
    { id: '11', r: 81, g: 167, b: 200 },
  ];
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16) || 0;
  const g = parseInt(h.substring(2, 4), 16) || 0;
  const b = parseInt(h.substring(4, 6), 16) || 0;
  let melhor = '1';
  let menor = Infinity;
  MAPA.forEach((c) => {
    const dist = Math.sqrt(Math.pow(r - c.r, 2) + Math.pow(g - c.g, 2) + Math.pow(b - c.b, 2));
    if (dist < menor) {
      menor = dist;
      melhor = c.id;
    }
  });
  return melhor;
}

export function extrairProfSala(celula: string): { prof: string; sala: string } {
  const s = String(celula || '').trim();
  const m = s.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m) return { prof: m[1].trim(), sala: m[2].trim() };
  return { prof: s, sala: '' };
}

export function eTipoEspecial(valor: string): boolean {
  let v = normalizar(String(valor || '').trim());
  v = v.replace(/\s*\([^)]*\)/g, '').trim();
  return TIPOS_ESPECIAIS.some((t) => {
    const tn = normalizar(t);
    return v === tn || v.indexOf(tn) === 0;
  });
}

export function getHorarioAula(
  horarioLabel: string,
  config: EscolaConfig = getActiveEscolaConfig()
): { inicio: string; fim: string } {
  const label = String(horarioLabel || '').trim();
  const exact = config.horarios.find(
    (h) => normalizar(h.rotulo) === normalizar(label)
  );
  if (exact) return { inicio: exact.inicio, fim: exact.fim };
  const numAula = label.replace(/[°º\s.]/g, '');
  const byNumber = config.horarios.find(
    (h) => h.rotulo.replace(/[°º\s.]/g, '') === numAula
  );
  if (byNumber) return { inicio: byNumber.inicio, fim: byNumber.fim };
  return HORARIOS_AULA[numAula] || { inicio: '--:--', fim: '--:--' };
}

export function getLabelDia(
  dia: string,
  config: EscolaConfig = getActiveEscolaConfig()
): string {
  const found = config.dias.find((d) => normalizar(d.nome) === normalizar(dia));
  if (found) return found.label;
  if (LABEL_DIA[dia]) return LABEL_DIA[dia];
  const foundKey = Object.keys(LABEL_DIA).find(
    (k) => normalizar(k) === normalizar(dia)
  );
  return foundKey ? LABEL_DIA[foundKey] : dia;
}

export function getDiaNum(
  dia: string,
  config: EscolaConfig = getActiveEscolaConfig()
): number {
  const found = config.dias.find((d) => normalizar(d.nome) === normalizar(dia));
  if (found) return found.diaNum;
  if (DIA_PARA_DIANUM[dia] !== undefined) return DIA_PARA_DIANUM[dia];
  const foundKey = Object.keys(DIA_PARA_DIANUM).find(
    (k) => normalizar(k) === normalizar(dia)
  );
  return foundKey ? DIA_PARA_DIANUM[foundKey] : 0;
}

export function buildCellText(
  professor: string,
  salaRef: string,
  tipo: TipoRegistro,
  textoOriginal?: string
): string {
  if (textoOriginal && tipo === 'especial') {
    return textoOriginal;
  }
  const base = professor.trim();
  if (!base) return '';
  return salaRef.trim() ? `${base} (${salaRef.trim()})` : base;
}

export function parseCellToRegistro(
  dia: string,
  horario: string,
  turma: string,
  raw: string
): RegistroAula | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;

  const { prof, sala } = extrairProfSala(clean);
  const normProf = normalizar(prof);

  if (normProf.indexOf('ACEPATE') === 0) {
    return {
      dia,
      horario,
      turma,
      professor: prof.toUpperCase(),
      salaRef: sala,
      tipo: 'acepate',
      textoOriginal: clean,
    };
  }

  if (normProf.indexOf('SUBST') === 0) {
    return {
      dia,
      horario,
      turma,
      professor: prof.toUpperCase(),
      salaRef: sala,
      tipo: 'substituicao',
      textoOriginal: clean,
    };
  }

  if (eTipoEspecial(prof)) {
    return {
      dia,
      horario,
      turma,
      professor: normalizar(prof.split('(')[0].trim()),
      salaRef: sala,
      tipo: 'especial',
      textoOriginal: clean,
    };
  }

  return {
    dia,
    horario,
    turma,
    professor: prof.toUpperCase(),
    salaRef: sala,
    tipo: 'regular',
    textoOriginal: clean,
  };
}

export function buildDadosFromMatrix(
  matrix: string[][],
  config: EscolaConfig = getActiveEscolaConfig()
): DadosHorario {
  if (!matrix || matrix.length < 2) {
    return {
      registros: [],
      professores: [],
      turmas: [],
      dias: getConfigDias(config),
      labels: getConfigLabels(config),
      horarios: [],
      cores: {},
      erro: 'Planilha vazia ou sem cabeçalho.',
    };
  }

  const header = matrix[0].map((h) => String(h || '').trim());
  const findCol = (label: string) => {
    const labelN = normalizar(label);
    return header.findIndex((h) => normalizar(h) === labelN);
  };

  const idxDia = findCol('Dia da Semana');
  const idxHor = findCol('Horário');

  if (idxDia === -1) {
    return {
      registros: [],
      professores: [],
      turmas: [],
      dias: getConfigDias(config),
      labels: getConfigLabels(config),
      horarios: [],
      cores: {},
      erro: `Coluna "Dia da Semana" não encontrada. Cabeçalhos: ${header.join(', ')}`,
    };
  }
  if (idxHor === -1) {
    return {
      registros: [],
      professores: [],
      turmas: [],
      dias: getConfigDias(config),
      labels: getConfigLabels(config),
      horarios: [],
      cores: {},
      erro: `Coluna "Horário" não encontrada. Cabeçalhos: ${header.join(', ')}`,
    };
  }

  const idxTurmas: { turma: string; idx: number }[] = [];
  const configuredTurmas = getConfigTurmas(config);
  configuredTurmas.forEach((t) => {
    const i = findCol(t);
    if (i !== -1) idxTurmas.push({ turma: header[i], idx: i });
  });
  // Generic schools: any other non-empty header after Dia/Horário is a turma
  // column. This lets a spreadsheet introduce turmas not yet configured;
  // the import flow adds them to the school configuration.
  const ignoredHeaders = new Set([
    'DIA DA SEMANA',
    'HORARIO',
    'FAIXA HORARIA',
    'DIA',
    'AULA',
  ]);
  header.forEach((h, i) => {
    if (!h || i === idxDia || i === idxHor) return;
    if (ignoredHeaders.has(normalizar(h))) return;
    if (idxTurmas.some((t) => t.idx === i)) return;
    idxTurmas.push({ turma: h, idx: i });
  });
  idxTurmas.sort((a, b) => a.idx - b.idx);

  if (!idxTurmas.length) {
    return {
      registros: [],
      professores: [],
      turmas: [],
      dias: getConfigDias(config),
      labels: getConfigLabels(config),
      horarios: [],
      cores: {},
      erro: `Nenhuma coluna de turma encontrada. Esperado ao menos uma coluna de turma após "Dia da Semana" e "Horário" (configuradas: ${configuredTurmas.join(', ')}).`,
    };
  }

  const registros: RegistroAula[] = [];
  let diaAtual = '';

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const diaCell = String(row[idxDia] || '').trim();
    if (diaCell) diaAtual = diaCell;
    const horario = String(row[idxHor] || '').trim();
    if (!horario || !diaAtual) continue;

    for (let t = 0; t < idxTurmas.length; t++) {
      const raw = String(row[idxTurmas[t].idx] || '').trim();
      if (!raw) continue;
      const parsed = parseCellToRegistro(diaAtual, horario, idxTurmas[t].turma, raw);
      if (parsed) registros.push(parsed);
    }
  }

  return aggregateDados(registros, config);
}

export function aggregateDados(
  registros: RegistroAula[],
  config: EscolaConfig = getActiveEscolaConfig()
): DadosHorario {
  const profSet: Record<string, boolean> = {};
  const profArr: string[] = [];
  const horSet: Record<string, boolean> = {};
  const horArr: string[] = [];
  const salaMap: Record<string, string> = {};
  const turmaSet: Record<string, boolean> = {};
  const diaSet: Record<string, boolean> = {};

  registros.forEach((r) => {
    if (r.tipo === 'regular') {
      if (!profSet[r.professor]) {
        profSet[r.professor] = true;
        profArr.push(r.professor);
      }
    }
    if (!horSet[r.horario]) {
      horSet[r.horario] = true;
      horArr.push(r.horario);
    }
    const rawSala = String(r.salaRef || '').trim();
    const normSala = normalizar(rawSala);
    if (normSala && !salaMap[normSala]) {
      salaMap[normSala] = rawSala;
    }
    turmaSet[r.turma] = true;
    diaSet[r.dia] = true;
  });

  profArr.sort();
  const configHorarios = getConfigHorarios(config);
  horArr.sort((a, b) => {
    const ai = configHorarios.findIndex((h) => normalizar(h) === normalizar(a));
    const bi = configHorarios.findIndex((h) => normalizar(h) === normalizar(b));
    if (ai >= 0 || bi >= 0) return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
    return a.localeCompare(b, 'pt-BR', { numeric: true });
  });
  const salas = Object.values(salaMap).sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
  );

  const configTurmas = getConfigTurmas(config);
  const turmasExtras = Object.keys(turmaSet).filter(
    (t) => !configTurmas.some((ct) => normalizar(ct) === normalizar(t))
  );
  // Configured turmas always appear (even empty, e.g. a new school year);
  // turmas present only in old records are preserved after them.
  const turmas = [...configTurmas, ...turmasExtras];
  const configDias = getConfigDias(config);
  const diasExtras = Object.keys(diaSet).filter(
    (d) => !configDias.some((od) => normalizar(od) === normalizar(d))
  );
  const dias = [...configDias, ...diasExtras];

  const cores: Record<string, string> = {};
  profArr.forEach((p, i) => {
    cores[p] = CORES_PROFESSORES[i % CORES_PROFESSORES.length];
  });

  return {
    registros,
    professores: profArr,
    turmas,
    dias,
    labels: getConfigLabels(config),
    horarios: configHorarios.length
      ? [
          ...configHorarios,
          ...horArr.filter(
            (h) => !configHorarios.some((ch) => normalizar(ch) === normalizar(h))
          ),
        ]
      : horArr,
    salas,
    cores,
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
}

export function getTodayScheduleStatus(
  feriados: FeriadoItem[],
  diasDisponiveis: string[],
  horariosDisponiveis: string[],
  now: Date = new Date(),
  config: EscolaConfig = getActiveEscolaConfig()
): TodayScheduleStatus {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateBR = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const diaNum = now.getDay(); // 0=Sun, 1..5=Mon..Fri, 6=Sat

  const holiday =
    feriados.find((f) => f.dataBR.trim() === dateBR && isDataSemAula(f)) ||
    null;
  const marco =
    feriados.find((f) => f.dataBR.trim() === dateBR && !isDataSemAula(f)) ||
    null;
  const configuredToday = config.dias.find((d) => d.diaNum === diaNum) || null;
  const isWeekend = !configuredToday;

  const baseDiaName = configuredToday?.nome || null;
  const diaName = baseDiaName
    ? diasDisponiveis.find((d) => normalizar(d) === normalizar(baseDiaName)) || baseDiaName
    : null;

  const diaLabel = diaName
    ? getLabelDia(diaName)
    : now.toLocaleDateString('pt-BR', { weekday: 'long' });

  const nowMin = now.getHours() * 60 + now.getMinutes();
  let horarioAtual: string | null = null;
  let faixaAtual: string | null = null;

  if (!isWeekend && !holiday) {
    for (const slot of config.horarios) {
      const start = toMinutes(slot.inicio);
      const end = toMinutes(slot.fim);
      if (nowMin >= start && nowMin < end) {
        horarioAtual =
          horariosDisponiveis.find(
            (h) => normalizar(h) === normalizar(slot.rotulo)
          ) || slot.rotulo;
        faixaAtual = `${slot.inicio}–${slot.fim}`;
        break;
      }
    }
  }

  let statusTexto = '';
  if (holiday) {
    statusTexto = `Feriado/Recesso: ${holiday.descricao}`;
  } else if (marco && !isWeekend && !horarioAtual) {
    statusTexto = marco.descricao;
  } else if (isWeekend) {
    statusTexto =
      diaNum === 0 || diaNum === 6
        ? 'Fim de semana — sem aulas regulares'
        : 'Sem aulas regulares neste dia';
  } else if (horarioAtual && faixaAtual) {
    statusTexto = `${horarioAtual} aula (${faixaAtual})`;
  } else {
    const firstSlot = config.horarios[0];
    const lastSlot = config.horarios[config.horarios.length - 1];
    const firstStart = firstSlot ? toMinutes(firstSlot.inicio) : 0;
    const lastEnd = lastSlot ? toMinutes(lastSlot.fim) : 0;
    if (firstSlot && nowMin < firstStart) {
      statusTexto = `Antes das aulas (início ${firstSlot.inicio})`;
    } else if (lastSlot && nowMin >= lastEnd) {
      statusTexto = `Aulas encerradas (${currentTime})`;
    } else {
      statusTexto = 'Intervalo / Almoço';
    }
  }

  return {
    dateBR,
    currentTime,
    diaNum,
    diaName,
    diaLabel,
    isWeekend,
    isHoliday: Boolean(holiday),
    holidayDesc: holiday?.descricao || null,
    horarioAtual,
    faixaAtual,
    statusTexto,
  };
}

export function buscarEmailProf(
  chaveProf: string,
  emailMap: Record<string, string>
): string | null {
  if (emailMap[chaveProf]) return emailMap[chaveProf];
  const keys = Object.keys(emailMap);
  for (let i = 0; i < keys.length; i++) {
    if (chaveProf.indexOf(keys[i]) !== -1) return emailMap[keys[i]];
  }
  for (let j = 0; j < keys.length; j++) {
    if (keys[j].indexOf(chaveProf) !== -1) return emailMap[keys[j]];
  }
  const tokensProf = chaveProf.split(/\s+/);
  for (let k = 0; k < keys.length; k++) {
    const tokensMap = keys[k].split(/\s+/);
    for (let p = 0; p < tokensProf.length; p++) {
      if (tokensProf[p].length < 3) continue;
      for (let q = 0; q < tokensMap.length; q++) {
        if (tokensMap[q].length < 3) continue;
        if (tokensProf[p] === tokensMap[q]) return emailMap[keys[k]];
      }
    }
  }
  return null;
}

export function buildFeriadosSet(feriados: FeriadoItem[]): Record<string, boolean> {
  const set: Record<string, boolean> = {};
  feriados.forEach((f) => {
    if (!isDataSemAula(f)) return;
    const d = parseDataBR(f.dataBR);
    if (d) set[dateKey(d)] = true;
  });
  return set;
}

export function buildEmailHtml(
  nomeProfessor: string,
  aulas: RegistroAula[],
  corHex: string,
  dataInicioStr: string,
  dataFimStr: string
): { htmlBody: string; textBody: string } {
  const nomeExibir = capitalize(nomeProfessor);

  const fmtPeriodo = (iso: string) => {
    const [y, m, d] = iso.split('-');
    return d && m ? `${d}/${m}` : iso;
  };
  const periodoTexto = `${fmtPeriodo(dataInicioStr)} &ndash; ${fmtPeriodo(dataFimStr)}`;

  const linhasTexto: string[] = [];
  let linhasHtml = '';

  aulas.forEach((a, i) => {
    const hor = getHorarioAula(a.horario);
    const label = getLabelDia(a.dia);
    const salaDesc = a.salaRef ? ` | Sala: ${a.salaRef}` : '';
    linhasTexto.push(
      `${label} | Aula ${a.horario} | ${hor.inicio}-${hor.fim} | Turma: ${a.turma}${salaDesc}`
    );

    const bg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
    const corBg = `${corHex}18`;
    const corBd = `${corHex}55`;

    linhasHtml +=
      `<tr style="background:${bg}">` +
      `<td style="padding:7px 12px;border-bottom:1px solid #eee;white-space:nowrap">${label}</td>` +
      `<td style="padding:7px 12px;border-bottom:1px solid #eee;text-align:center">${a.horario}</td>` +
      `<td style="padding:7px 12px;border-bottom:1px solid #eee;text-align:center;white-space:nowrap">` +
      `${hor.inicio}&ndash;${hor.fim}</td>` +
      `<td style="padding:7px 12px;border-bottom:1px solid #eee">` +
      `<span style="background:${corBg};color:${corHex};border:1px solid ${corBd};display:inline-block;border-radius:4px;padding:2px 8px;font-weight:700;font-size:13px">` +
      `${a.turma}</span>` +
      (a.salaRef
        ? `<span style="color:#64748b;font-size:11px;margin-left:6px">${a.salaRef}</span>`
        : '') +
      `</td></tr>`;
  });

  const htmlBody =
    `<div style="font-family:'Segoe UI',sans-serif;max-width:640px;margin:0 auto">` +
    `<div style="background:${corHex};color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">` +
    `<h2 style="margin:0;font-size:18px">&#127979; ${horarioEscolarTitulo()}</h2>` +
    `<p style="margin:4px 0 0;font-size:13px;opacity:0.9">${nomeExibir}</p></div>` +
    `<div style="background:#fff;padding:24px;border:1px solid #e0e0e0;border-top:none">` +
    `<p style="margin:0 0 8px;font-size:15px">Olá, <strong>${nomeExibir}</strong>!</p>` +
    `<p style="margin:0 0 16px;font-size:14px;color:#555">` +
    `Segue seu horário para o ano letivo ${getActiveEscolaConfig().anoLetivo} (${periodoTexto}):</p>` +
    `<table style="border-collapse:collapse;width:100%;font-size:14px">` +
    `<thead><tr style="background:${corHex};color:#fff">` +
    `<th style="padding:8px 12px;text-align:left">Dia</th>` +
    `<th style="padding:8px 12px;text-align:center">Aula</th>` +
    `<th style="padding:8px 12px;text-align:center">Horário</th>` +
    `<th style="padding:8px 12px;text-align:left">Turma / Sala</th>` +
    `</tr></thead><tbody>${linhasHtml}</tbody></table>` +
    `<p style="margin:16px 0 8px;font-size:13px;color:#555">` +
    `&#128197; Eventos recorrentes adicionados ao Google Agenda. Feriados desconsiderados automaticamente.</p>` +
    `<p style="margin:0;font-size:13px;color:#555">` +
    `Dúvidas? Entre em contato com a coordenação.</p></div>` +
    `<div style="background:#f8f9fa;padding:10px 24px;border:1px solid #e0e0e0;border-top:none;border-radius:0 0 8px 8px;font-size:11px;color:#888">` +
    `${escolaTitulo()} — Horário ${getActiveEscolaConfig().anoLetivo}</div></div>`;

  return { htmlBody, textBody: linhasTexto.join('\n') };
}

export function buildRecurrenceForAula(
  diaNum: number,
  horIni: string,
  horFim: string,
  dataInicioISO: string,
  dataFimISO: string,
  feriadosSet: Record<string, boolean>
) {
  const tz = 'America/Sao_Paulo';
  const [sy, sm, sd] = dataInicioISO.split('-').map(Number);
  const [ey, em, ed] = dataFimISO.split('-').map(Number);

  const dataInicio = new Date(sy, sm - 1, sd);
  const dataFim = new Date(ey, em - 1, ed);

  const cur = new Date(dataInicio);
  while (cur.getDay() !== diaNum) {
    cur.setDate(cur.getDate() + 1);
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtLocalISO = (d: Date, hhmm: string) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm}:00`;
  const fmtCompactDT = (d: Date, hhmm: string) =>
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${hhmm.replace(':', '')}00`;
  const until = `${dataFim.getFullYear()}${pad(dataFim.getMonth() + 1)}${pad(dataFim.getDate())}T235959Z`;

  const exdates: string[] = [];
  const scan = new Date(cur);
  while (scan <= dataFim) {
    if (feriadosSet[dateKey(scan)]) {
      exdates.push(fmtCompactDT(scan, horIni));
    }
    scan.setDate(scan.getDate() + 7);
  }

  const DIAS_SEMANA = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const recurrence = [`RRULE:FREQ=WEEKLY;BYDAY=${DIAS_SEMANA[diaNum]};UNTIL=${until}`];
  if (exdates.length > 0) {
    recurrence.push(`EXDATE;TZID=${tz}:${exdates.join(',')}`);
  }

  return {
    tz,
    startDateTime: fmtLocalISO(cur, horIni),
    endDateTime: fmtLocalISO(cur, horFim),
    startCompact: fmtCompactDT(cur, horIni),
    endCompact: fmtCompactDT(cur, horFim),
    recurrence,
  };
}

export function buildICSForProfessor(
  nomeProfessor: string,
  aulas: RegistroAula[],
  dataInicioISO: string,
  dataFimISO: string,
  feriadosSet: Record<string, boolean>
): string {
  const nomeExibir = capitalize(nomeProfessor);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escolaTitulo()}//Horario Escolar//PT`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  aulas.forEach((a, idx) => {
    const diaNum = getDiaNum(a.dia);
    const hor = getHorarioAula(a.horario);
    if (!diaNum || hor.inicio === '--:--') return;
    const rec = buildRecurrenceForAula(
      diaNum,
      hor.inicio,
      hor.fim,
      dataInicioISO,
      dataFimISO,
      feriadosSet
    );
    const label = getLabelDia(a.dia);
    const desc = [
      `Professor: ${nomeExibir}`,
      `Turma: ${a.turma}`,
      a.salaRef ? `Sala: ${a.salaRef}` : '',
      `Dia: ${label}`,
      `Horário: ${hor.inicio} - ${hor.fim}`,
    ]
      .filter(Boolean)
      .join('\\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:horario-${getActiveEscolaConfig().anoLetivo}-${normalizar(nomeProfessor).replace(/\s+/g, '-')}-${idx}@horario-escolar`);
    lines.push(`SUMMARY:Aula ${a.horario} — ${a.turma}`);
    lines.push(`DESCRIPTION:${desc}`);
    if (a.salaRef) lines.push(`LOCATION:${a.salaRef}`);
    lines.push(`DTSTART;TZID=${rec.tz}:${rec.startCompact}`);
    lines.push(`DTEND;TZID=${rec.tz}:${rec.endCompact}`);
    rec.recurrence.forEach((r) => lines.push(r));
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
