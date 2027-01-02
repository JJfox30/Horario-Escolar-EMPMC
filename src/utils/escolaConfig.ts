import {
  ClimaLocal,
  DiaConfig,
  EscolaConfig,
  HorarioConfig,
  TurmaConfig,
} from '../types/schedule';
import { CLIMA_LOCAL_PADRAO } from './climaOpenMeteo';

export const ESCOLA_CONFIG_STORAGE_KEY = 'horario_escolar_escola_config_v1';

export const DEFAULT_ESCOLA_CONFIG: EscolaConfig = {
  nomeEscola: 'EMPMC',
  anoLetivo: 2026,
  turmas: ['6A', '7B', '8C', '8D', '9E', '9F', '9G'].map((nome) => ({
    id: `turma-${nome.toLowerCase()}`,
    nome,
  })),
  dias: [
    { id: 'dia-segunda', nome: 'Segunda-feira', label: 'Segunda', diaNum: 1 },
    { id: 'dia-terca', nome: 'terça-feira', label: 'Terça', diaNum: 2 },
    { id: 'dia-quarta', nome: 'quarta-feira', label: 'Quarta', diaNum: 3 },
    { id: 'dia-quinta', nome: 'quinta-feira', label: 'Quinta', diaNum: 4 },
    { id: 'dia-sexta', nome: 'sexta-feira', label: 'Sexta', diaNum: 5 },
  ],
  horarios: [
    { id: 'horario-1', rotulo: '1°', inicio: '07:00', fim: '07:50' },
    { id: 'horario-2', rotulo: '2°', inicio: '07:50', fim: '08:40' },
    { id: 'horario-3', rotulo: '3°', inicio: '08:40', fim: '09:30' },
    { id: 'horario-4', rotulo: '4°', inicio: '09:50', fim: '10:40' },
    { id: 'horario-5', rotulo: '5°', inicio: '10:40', fim: '11:30' },
    { id: 'horario-6', rotulo: '6°', inicio: '13:00', fim: '13:50' },
    { id: 'horario-7', rotulo: '7°', inicio: '13:50', fim: '14:40' },
    { id: 'horario-8', rotulo: '8°', inicio: '15:00', fim: '15:50' },
    { id: 'horario-9', rotulo: '9°', inicio: '15:50', fim: '16:40' },
  ],
  climaLocal: { ...CLIMA_LOCAL_PADRAO },
};

let activeEscolaConfig: EscolaConfig = cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG);

export function cloneEscolaConfig(config: EscolaConfig): EscolaConfig {
  return {
    nomeEscola: config.nomeEscola,
    anoLetivo: config.anoLetivo,
    turmas: config.turmas.map((t) => ({ ...t })),
    dias: config.dias.map((d) => ({ ...d })),
    horarios: config.horarios.map((h) => ({ ...h })),
    climaLocal: config.climaLocal
      ? { ...config.climaLocal }
      : { ...CLIMA_LOCAL_PADRAO },
  };
}

function sanitizeClimaLocal(value: unknown): ClimaLocal {
  const raw = asRecord(value);
  const cidade = cleanText(raw.cidade);
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (
    cidade &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  ) {
    return { cidade, latitude, longitude };
  }
  return { ...CLIMA_LOCAL_PADRAO };
}

export function setActiveEscolaConfig(config: EscolaConfig): EscolaConfig {
  activeEscolaConfig = sanitizeEscolaConfig(config);
  return activeEscolaConfig;
}

export function getActiveEscolaConfig(): EscolaConfig {
  return activeEscolaConfig;
}

export function escolaTitulo(config: EscolaConfig = activeEscolaConfig): string {
  const nome = config.nomeEscola.trim() || 'Escola';
  return `${nome} ${config.anoLetivo}`;
}

export function horarioEscolarTitulo(
  config: EscolaConfig = activeEscolaConfig
): string {
  return `Horário Escolar — ${escolaTitulo(config)}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function cleanId(value: unknown, fallback: string): string {
  const id = typeof value === 'string' ? value.trim() : '';
  return id || fallback;
}

function cleanText(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function uniqueByNormalized<T>(
  items: T[],
  getKey: (item: T) => string
): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = getKey(item)
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sanitizeEscolaConfig(value: unknown): EscolaConfig {
  const raw = asRecord(value);
  const fallback = DEFAULT_ESCOLA_CONFIG;

  const turmasRaw = Array.isArray(raw.turmas) ? raw.turmas : fallback.turmas;
  const turmas: TurmaConfig[] = uniqueByNormalized(
    turmasRaw
      .map((item, index) => {
        if (typeof item === 'string') {
          return { id: `turma-${index + 1}`, nome: item.trim() };
        }
        const obj = asRecord(item);
        return {
          id: cleanId(obj.id, `turma-${index + 1}`),
          nome: cleanText(obj.nome),
        };
      })
      .filter((t) => t.nome),
    (t) => t.nome
  );

  const diasRaw = Array.isArray(raw.dias) ? raw.dias : fallback.dias;
  const dias: DiaConfig[] = uniqueByNormalized(
    diasRaw
      .map((item, index) => {
        if (typeof item === 'string') {
          const known = fallback.dias.find(
            (d) => d.nome.toLowerCase() === item.trim().toLowerCase()
          );
          return known
            ? { ...known }
            : {
                id: `dia-${index + 1}`,
                nome: item.trim(),
                label: item.trim(),
                diaNum: Math.min(6, index + 1),
              };
        }
        const obj = asRecord(item);
        const nome = cleanText(obj.nome);
        const diaNumRaw = Number(obj.diaNum);
        return {
          id: cleanId(obj.id, `dia-${index + 1}`),
          nome,
          label: cleanText(obj.label, nome),
          diaNum:
            Number.isInteger(diaNumRaw) && diaNumRaw >= 0 && diaNumRaw <= 6
              ? diaNumRaw
              : Math.min(6, index + 1),
        };
      })
      .filter((d) => d.nome),
    (d) => d.nome
  );

  const horariosRaw = Array.isArray(raw.horarios)
    ? raw.horarios
    : fallback.horarios;
  const horarios: HorarioConfig[] = uniqueByNormalized(
    horariosRaw
      .map((item, index) => {
        if (typeof item === 'string') {
          const known = fallback.horarios[index];
          return {
            id: `horario-${index + 1}`,
            rotulo: item.trim(),
            inicio: known?.inicio || '07:00',
            fim: known?.fim || '07:50',
          };
        }
        const obj = asRecord(item);
        return {
          id: cleanId(obj.id, `horario-${index + 1}`),
          rotulo: cleanText(obj.rotulo, `${index + 1}°`),
          inicio: cleanText(obj.inicio, '07:00'),
          fim: cleanText(obj.fim, '07:50'),
        };
      })
      .filter((h) => h.rotulo),
    (h) => h.rotulo
  );

  const anoRaw = Number(raw.anoLetivo);

  return {
    nomeEscola: cleanText(raw.nomeEscola, fallback.nomeEscola),
    anoLetivo:
      Number.isInteger(anoRaw) && anoRaw >= 2000 && anoRaw <= 2100
        ? anoRaw
        : fallback.anoLetivo,
    turmas: turmas.length ? turmas : cloneEscolaConfig(fallback).turmas,
    dias: dias.length ? dias : cloneEscolaConfig(fallback).dias,
    horarios: horarios.length
      ? horarios
      : cloneEscolaConfig(fallback).horarios,
    climaLocal: sanitizeClimaLocal(raw.climaLocal),
  };
}

export function readEscolaConfig(): EscolaConfig {
  try {
    const raw = localStorage.getItem(ESCOLA_CONFIG_STORAGE_KEY);
    if (!raw) return cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG);
    return sanitizeEscolaConfig(JSON.parse(raw));
  } catch {
    return cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG);
  }
}

export function validateEscolaConfig(config: EscolaConfig): string | null {
  if (!config.nomeEscola.trim()) return 'Informe o nome da escola.';
  if (
    !Number.isInteger(config.anoLetivo) ||
    config.anoLetivo < 2000 ||
    config.anoLetivo > 2100
  ) {
    return 'Informe um ano letivo válido.';
  }
  if (!config.turmas.length) return 'Cadastre pelo menos uma turma.';
  if (!config.dias.length) return 'Cadastre pelo menos um dia de aula.';
  if (!config.horarios.length) return 'Cadastre pelo menos um horário de aula.';

  const checkUnique = (values: string[], label: string) => {
    const seen = new Set<string>();
    for (const value of values) {
      const key = value
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (!key) return `Preencha todos os itens de ${label}.`;
      if (seen.has(key)) return `Há item repetido em ${label}: ${value}.`;
      seen.add(key);
    }
    return null;
  };

  return (
    checkUnique(
      config.turmas.map((t) => t.nome),
      'turmas'
    ) ||
    checkUnique(
      config.dias.map((d) => d.nome),
      'dias'
    ) ||
    checkUnique(
      config.horarios.map((h) => h.rotulo),
      'horários'
    ) ||
    (() => {
      for (const h of config.horarios) {
        if (!/^\d{2}:\d{2}$/.test(h.inicio) || !/^\d{2}:\d{2}$/.test(h.fim)) {
          return `Horário ${h.rotulo}: informe início e fim no formato HH:MM.`;
        }
        if (h.inicio >= h.fim) {
          return `Horário ${h.rotulo}: o fim precisa ser depois do início.`;
        }
      }
      return null;
    })()
  );
}
