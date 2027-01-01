import {
  ControleRegistro,
  EmailEntry,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import { normalizar } from './scheduleParser';

export const MATERIAS_CONHECIDAS: Record<string, string> = {
  MAT: 'Matemática',
  PORT: 'Português',
  CIE: 'Ciências',
  CIEN: 'Ciências',
  HIST: 'História',
  GEO: 'Geografia',
  ING: 'Inglês',
  ESP: 'Espanhol',
  ARTE: 'Arte',
  EF: 'Educação Física',
  FIS: 'Física',
  QUI: 'Química',
  BIO: 'Biologia',
  FIL: 'Filosofia',
  SOC: 'Sociologia',
  RED: 'Redação',
  LIT: 'Literatura',
};

export function materiaId(sigla: string): string {
  return `materia-${normalizar(sigla).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export function cleanSigla(sigla: string): string {
  return String(sigla || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function siglaDoProfessor(nome: string): string {
  return cleanSigla(String(nome || '').trim().split(/\s+/)[0] || '');
}

export function sanitizeMaterias(
  value: unknown,
  registros: RegistroAula[] = [],
  cadastro: EmailEntry[] = []
): MateriaEntry[] {
  const bySigla = new Map<string, MateriaEntry>();
  const add = (nomeRaw: unknown, siglaRaw: unknown) => {
    const sigla = cleanSigla(typeof siglaRaw === 'string' ? siglaRaw : '');
    const nome =
      typeof nomeRaw === 'string' && nomeRaw.trim()
        ? nomeRaw.trim().replace(/\s+/g, ' ')
        : MATERIAS_CONHECIDAS[normalizar(sigla)] || sigla;
    if (!sigla || !nome) return;
    bySigla.set(normalizar(sigla), {
      id: materiaId(sigla),
      nome,
      sigla,
    });
  };

  if (Array.isArray(value)) {
    value.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const raw = item as Record<string, unknown>;
      add(raw.nome, raw.sigla);
    });
    return sortMaterias(Array.from(bySigla.values()));
  }

  // Migração: escolas criadas antes do cadastro separado ganham as matérias
  // reconhecidas a partir da grade/cadastro (MAT, PORT, CIE...).
  const nomes = [
    ...registros
      .filter((registro) => registro.tipo === 'regular')
      .map((registro) => registro.professor),
    ...cadastro.map((entry) => entry.nome),
  ];
  nomes.forEach((nome) => {
    const sigla = siglaDoProfessor(nome);
    const conhecida = MATERIAS_CONHECIDAS[normalizar(sigla)];
    if (conhecida) add(conhecida, sigla);
  });
  return sortMaterias(Array.from(bySigla.values()));
}

export function sortMaterias(materias: MateriaEntry[]): MateriaEntry[] {
  return [...materias].sort(
    (a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) ||
      a.sigla.localeCompare(b.sigla, 'pt-BR', { sensitivity: 'base' })
  );
}

export function upsertMateria(
  materias: MateriaEntry[],
  nome: string,
  sigla: string,
  siglaAntiga?: string
): MateriaEntry[] {
  const cleanNome = String(nome || '').trim().replace(/\s+/g, ' ');
  const cleanSiglaValue = cleanSigla(sigla);
  if (!cleanNome || !cleanSiglaValue) return materias;
  const oldKey = normalizar(siglaAntiga || cleanSiglaValue);
  const newKey = normalizar(cleanSiglaValue);
  const next = materias.filter(
    (materia) =>
      normalizar(materia.sigla) !== oldKey &&
      normalizar(materia.sigla) !== newKey
  );
  next.push({
    id: materiaId(cleanSiglaValue),
    nome: cleanNome,
    sigla: cleanSiglaValue,
  });
  return sortMaterias(next);
}

export interface ListaMateriasResult {
  entries: MateriaEntry[];
  importadas: number;
  ignoradas: number;
}

/**
 * Aceita uma matéria por linha:
 * - Matemática; MAT
 * - MAT - Matemática
 * - MAT Matemática
 * - Matemática (sigla gerada das primeiras letras)
 */
export function parseListaMaterias(
  text: string,
  atuais: MateriaEntry[]
): ListaMateriasResult {
  let entries = [...atuais];
  const imported = new Set<string>();
  let ignoradas = 0;

  String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      const norm = normalizar(line);
      if (/^(MATERIA|DISCIPLINA|NOME)(\b|[\t,;:])/.test(norm) && norm.includes('SIGLA')) {
        return;
      }

      let nome = '';
      let sigla = '';
      const parts = line.split(/[\t,;]+/).map((part) => part.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const [a, b] = parts;
        if (cleanSigla(a).length <= 8 && !a.includes(' ') && b.length >= a.length) {
          sigla = a;
          nome = b;
        } else {
          nome = a;
          sigla = b;
        }
      } else {
        const dash = line.match(/^(.+?)\s*[-–—:]\s*(.+)$/);
        if (dash) {
          const [, a, b] = dash;
          if (cleanSigla(a).length <= 8 && !a.trim().includes(' ')) {
            sigla = a;
            nome = b;
          } else {
            nome = a;
            sigla = b;
          }
        } else {
          const words = line.split(/\s+/);
          const first = cleanSigla(words[0] || '');
          if (words.length > 1 && MATERIAS_CONHECIDAS[normalizar(first)]) {
            sigla = first;
            nome = MATERIAS_CONHECIDAS[normalizar(first)];
          } else {
            nome = line;
            sigla = normalizar(line).replace(/[^A-Z0-9]/g, '').slice(0, 4);
          }
        }
      }

      nome = nome.trim().replace(/\s+/g, ' ');
      sigla = cleanSigla(sigla);
      if (!nome || !sigla || nome.length < 2) {
        ignoradas += 1;
        return;
      }
      entries = upsertMateria(entries, nome, sigla);
      imported.add(normalizar(sigla));
    });

  return { entries, importadas: imported.size, ignoradas };
}

function trocarSiglaNome(nome: string, siglaAntiga: string, siglaNova: string): string {
  const clean = String(nome || '').trim().replace(/\s+/g, ' ');
  const parts = clean.split(' ');
  if (!parts.length || normalizar(parts[0]) !== normalizar(siglaAntiga)) {
    return clean;
  }
  return [cleanSigla(siglaNova), ...parts.slice(1)].join(' ').trim();
}

export interface RenameMateriaResult {
  materias: MateriaEntry[];
  registros: RegistroAula[];
  emailEntries: EmailEntry[];
  controle: Record<string, ControleRegistro>;
  aulasAtualizadas: number;
  professoresAtualizados: number;
  merged: boolean;
}

/**
 * Edita nome/sigla da matéria. Se a sigla mudar, o prefixo acompanha nas
 * aulas, no cadastro de professores e no controle de envio.
 */
export function renameMateria(
  input: {
    materias: MateriaEntry[];
    registros: RegistroAula[];
    emailEntries: EmailEntry[];
    controle: Record<string, ControleRegistro>;
  },
  siglaAntiga: string,
  nomeNovo: string,
  siglaNova: string
): RenameMateriaResult {
  const oldSigla = cleanSigla(siglaAntiga);
  const newSigla = cleanSigla(siglaNova);
  const merged =
    normalizar(oldSigla) !== normalizar(newSigla) &&
    input.materias.some(
      (materia) => normalizar(materia.sigla) === normalizar(newSigla)
    );

  let aulasAtualizadas = 0;
  const registros = input.registros.map((registro) => {
    if (registro.tipo === 'especial') return registro;
    const professor = trocarSiglaNome(registro.professor, oldSigla, newSigla);
    if (professor === registro.professor) return registro;
    aulasAtualizadas += 1;
    let textoOriginal = registro.textoOriginal;
    if (textoOriginal) {
      const salaMatch = textoOriginal.match(/^(.*?)\s*(\([^)]+\))\s*$/);
      const base = salaMatch ? salaMatch[1].trim() : textoOriginal.trim();
      textoOriginal = `${trocarSiglaNome(base, oldSigla, newSigla)}${
        salaMatch ? ` ${salaMatch[2]}` : ''
      }`;
    }
    return { ...registro, professor, textoOriginal };
  });

  let professoresAtualizados = 0;
  const emailByKey = new Map<string, EmailEntry>();
  input.emailEntries.forEach((entry) => {
    const nome = trocarSiglaNome(entry.nome, oldSigla, newSigla);
    if (nome !== entry.nome) professoresAtualizados += 1;
    const key = normalizar(nome);
    const existing = emailByKey.get(key);
    emailByKey.set(key, {
      nome,
      email: entry.email || existing?.email || '',
    });
  });

  const controle: Record<string, ControleRegistro> = {};
  Object.values(input.controle).forEach((entry) => {
    const nomeOriginal = trocarSiglaNome(entry.nomeOriginal, oldSigla, newSigla);
    const chaveNormalizada = normalizar(nomeOriginal);
    controle[chaveNormalizada] = {
      ...entry,
      chaveNormalizada,
      nomeOriginal,
    };
  });

  return {
    materias: upsertMateria(input.materias, nomeNovo, newSigla, oldSigla),
    registros,
    emailEntries: Array.from(emailByKey.values()),
    controle,
    aulasAtualizadas,
    professoresAtualizados,
    merged,
  };
}
