import { ControleRegistro, EmailEntry, RegistroAula } from '../types/schedule';
import { normalizar } from './scheduleParser';

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export function emailValido(email: string): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return Boolean(clean && EMAIL_RE.test(clean) && clean.match(EMAIL_RE)?.[0] === clean);
}

/**
 * Professores da escola = quem já tem aula na grade + quem foi cadastrado
 * manualmente/importado, mesmo antes da primeira aula. Sem essa união, uma
 * escola nova mostrava a aba Professores vazia logo após colar a lista.
 */
export function mergeProfessores(
  professoresDaGrade: string[],
  cadastro: EmailEntry[]
): string[] {
  const byKey = new Map<string, string>();
  professoresDaGrade.forEach((nome) => {
    const clean = String(nome || '').trim();
    if (clean) byKey.set(normalizar(clean), clean);
  });
  cadastro.forEach((entry) => {
    const clean = String(entry.nome || '').trim();
    if (clean && !byKey.has(normalizar(clean))) {
      byKey.set(normalizar(clean), clean);
    }
  });
  return Array.from(byKey.values()).sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
  );
}

export function upsertProfessor(
  cadastro: EmailEntry[],
  nome: string,
  email: string
): EmailEntry[] {
  const cleanNome = String(nome || '').trim().replace(/\s+/g, ' ');
  if (!cleanNome) return cadastro;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const chave = normalizar(cleanNome);
  const next: EmailEntry[] = [];
  let replaced = false;
  cadastro.forEach((entry) => {
    if (normalizar(entry.nome) === chave) {
      if (!replaced) {
        next.push({ nome: cleanNome, email: cleanEmail });
        replaced = true;
      }
    } else if (entry.nome.trim()) {
      next.push({ nome: entry.nome.trim(), email: entry.email.trim().toLowerCase() });
    }
  });
  if (!replaced) next.push({ nome: cleanNome, email: cleanEmail });
  return next;
}

export interface ListaProfessoresResult {
  entries: EmailEntry[];
  importados: number;
  ignorados: number;
}

function limparNome(nome: string): string {
  return nome
    .replace(/[<>()[\]{}]/g, ' ')
    .replace(/^[\s\-–—:|,;]+|[\s\-–—:|,;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ehCabecalho(line: string): boolean {
  const norm = normalizar(line);
  return (
    /^(NOME|PROFESSOR|PROFESSORA|DISCIPLINA)(\b|[\t,;:])/.test(norm) &&
    (norm.includes('EMAIL') || norm.includes('E-MAIL') || norm.split(/[\t,;]/).length > 1)
  );
}

/**
 * Aceita os formatos que uma lista real costuma ter:
 * - NOME<Tab>email@dominio
 * - NOME, email@dominio / NOME; email@dominio
 * - NOME <email@dominio>
 * - email@dominio<Tab>NOME
 * - só NOME (professor cadastrado sem e-mail, para completar depois)
 */
export function parseListaProfessores(
  text: string,
  cadastroAtual: EmailEntry[]
): ListaProfessoresResult {
  let entries = cadastroAtual
    .filter((entry) => entry.nome.trim())
    .map((entry) => ({
      nome: entry.nome.trim(),
      email: entry.email.trim().toLowerCase(),
    }));
  const importedKeys = new Set<string>();
  let ignorados = 0;

  String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      if (ehCabecalho(line)) return;

      const emailMatch = line.match(EMAIL_RE);
      const email = emailMatch ? emailMatch[0].toLowerCase() : '';
      let nome = '';

      if (emailMatch) {
        nome = limparNome(line.replace(emailMatch[0], ' '));
      } else if (line.includes('@')) {
        // Tem cara de e-mail, mas não é válido: não cadastra lixo.
        ignorados += 1;
        return;
      } else {
        const parts = line.split(/[\t,;]+/).map((part) => part.trim()).filter(Boolean);
        nome = limparNome(parts[0] || '');
      }

      if (!nome || nome.length < 2 || /^[\d\s.-]+$/.test(nome)) {
        ignorados += 1;
        return;
      }

      const existing = entries.find(
        (entry) => normalizar(entry.nome) === normalizar(nome)
      );
      entries = upsertProfessor(entries, nome, email || existing?.email || '');
      importedKeys.add(normalizar(nome));
    });

  return { entries, importados: importedKeys.size, ignorados };
}


export interface RenameProfessorResult {
  registros: RegistroAula[];
  emailEntries: EmailEntry[];
  controle: Record<string, ControleRegistro>;
  aulasAtualizadas: number;
  merged: boolean;
}

function parseControleDate(value: string): number {
  const match = String(value || '').match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/
  );
  if (!match) return 0;
  return new Date(
    Number(match[3]),
    Number(match[2]) - 1,
    Number(match[1]),
    Number(match[4] || 0),
    Number(match[5] || 0)
  ).getTime();
}

/**
 * Edita o registro completo do professor: cadastro/e-mail, todas as aulas
 * dele na grade e o controle de envio. Se o novo nome já existir, os dois
 * registros são unidos (a interface confirma antes de chamar).
 */
export function renameProfessor(
  input: {
    registros: RegistroAula[];
    emailEntries: EmailEntry[];
    controle: Record<string, ControleRegistro>;
  },
  nomeAntigo: string,
  nomeNovo: string,
  emailNovo: string
): RenameProfessorResult {
  const oldName = String(nomeAntigo || '').trim().replace(/\s+/g, ' ');
  const newName = String(nomeNovo || '').trim().replace(/\s+/g, ' ');
  const newEmail = String(emailNovo || '').trim().toLowerCase();
  const oldKey = normalizar(oldName);
  const newKey = normalizar(newName);
  const merged =
    oldKey !== newKey &&
    (input.emailEntries.some((entry) => normalizar(entry.nome) === newKey) ||
      input.registros.some(
        (registro) =>
          registro.tipo !== 'especial' &&
          normalizar(registro.professor) === newKey
      ));

  let aulasAtualizadas = 0;
  const registros = input.registros.map((registro) => {
    if (
      registro.tipo === 'especial' ||
      normalizar(registro.professor) !== oldKey
    ) {
      return registro;
    }
    aulasAtualizadas += 1;
    let textoOriginal = registro.textoOriginal;
    if (textoOriginal) {
      const salaMatch = textoOriginal.match(/^(.*?)\s*(\([^)]+\))\s*$/);
      const base = salaMatch ? salaMatch[1].trim() : textoOriginal.trim();
      textoOriginal =
        normalizar(base) === oldKey
          ? `${newName}${salaMatch ? ` ${salaMatch[2]}` : ''}`
          : `${newName}${registro.salaRef ? ` (${registro.salaRef})` : ''}`;
    }
    return { ...registro, professor: newName, textoOriginal };
  });

  const emailEntries = upsertProfessor(
    input.emailEntries.filter(
      (entry) =>
        normalizar(entry.nome) !== oldKey && normalizar(entry.nome) !== newKey
    ),
    newName,
    newEmail
  );

  const controle = { ...input.controle };
  const oldControle = controle[oldKey];
  const newControle = controle[newKey];
  if (oldKey !== newKey) delete controle[oldKey];
  if (oldControle || newControle) {
    const escolhido =
      oldControle && newControle
        ? parseControleDate(oldControle.dataEnvio) >=
          parseControleDate(newControle.dataEnvio)
          ? oldControle
          : newControle
        : oldControle || newControle!;
    controle[newKey] = {
      ...escolhido,
      chaveNormalizada: newKey,
      nomeOriginal: newName,
      email: newEmail || escolhido.email,
    };
  }

  return { registros, emailEntries, controle, aulasAtualizadas, merged };
}
