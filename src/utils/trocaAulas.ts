import { RegistroAula } from '../types/schedule';
import {
  ConflitoGrade,
  detectarConflitosGrade,
  ehRegistroFixo,
} from './geradorHorario';
import { getLabelDia } from './scheduleParser';

/*
 * Troca assistida de aulas na grade manual.
 *
 * Tocar numa aula (origem) e depois noutra célula (destino, com aula ou
 * vazia) gera uma PRÉVIA: o que sai de onde, o que vai para onde e o
 * efeito nos conflitos (mesma detecção do alerta da Grade e do Gerador).
 * Nada muda até confirmar; cancelar não altera registro nenhum.
 * Se a troca cria conflito novo, a prévia avisa explicitamente — quem
 * decide é o usuário, nunca é silencioso. Blocos fixos/coletivos podem
 * ser trocados, mas a prévia avisa (no Gerador eles ficam onde estão).
 */

export interface CelulaRef {
  dia: string;
  horario: string;
  turma: string;
}

export function chaveCelula(celula: CelulaRef): string {
  return `${celula.dia.trim()}|${celula.horario.trim()}|${celula.turma.trim()}`;
}

export function mesmaCelula(a: CelulaRef, b: CelulaRef): boolean {
  return chaveCelula(a) === chaveCelula(b);
}

export function registroDaCelula(
  registros: RegistroAula[],
  celula: CelulaRef
): RegistroAula | undefined {
  const chave = chaveCelula(celula);
  return registros.find((r) => chaveCelula(r) === chave);
}

/** "6A · Terça 4° aula — MAT JORDAN (SALA CLEMENTINA DE JESUS)" */
export function descreverCelula(
  celula: CelulaRef,
  registro?: RegistroAula
): string {
  const base = `${celula.turma.trim()} · ${getLabelDia(celula.dia)} ${celula.horario.trim()} aula`;
  if (!registro) return `${base} — (livre)`;
  const sala = registro.salaRef?.trim();
  return `${base} — ${registro.professor}${sala ? ` (${sala})` : ''}`;
}

export interface AnaliseTroca {
  /** 'troca' = destino tinha aula; 'mover' = destino estava livre. */
  tipo: 'troca' | 'mover';
  origem: CelulaRef;
  destino: CelulaRef;
  registroOrigem?: RegistroAula;
  registroDestino?: RegistroAula;
  origemFixo: boolean;
  destinoFixo: boolean;
  /** Grade como ficaria se confirmar (a atual não é alterada). */
  registrosResultantes: RegistroAula[];
  conflitosAntes: ConflitoGrade[];
  conflitosDepois: ConflitoGrade[];
  /** Conflitos que a troca criaria (não existiam antes). */
  conflitosNovos: ConflitoGrade[];
  /** Conflitos atuais que a troca resolveria. */
  conflitosResolvidos: ConflitoGrade[];
}

/**
 * Aplica a troca/movimentação devolvendo uma nova lista de registros,
 * preservando todos os dados de cada aula (professor, sala, tipo,
 * texto original) — só mudam dia/horário/turma das duas células.
 * Origem vazia ou destino igual à origem: devolve a lista como está.
 */
export function aplicarTroca(
  registros: RegistroAula[],
  origem: CelulaRef,
  destino: CelulaRef
): RegistroAula[] {
  if (mesmaCelula(origem, destino)) return registros;
  const regOrigem = registroDaCelula(registros, origem);
  if (!regOrigem) return registros;
  const regDestino = registroDaCelula(registros, destino);

  return registros.map((r) => {
    if (r === regOrigem) {
      return {
        ...r,
        dia: destino.dia.trim(),
        horario: destino.horario.trim(),
        turma: destino.turma.trim(),
      };
    }
    if (regDestino && r === regDestino) {
      return {
        ...r,
        dia: origem.dia.trim(),
        horario: origem.horario.trim(),
        turma: origem.turma.trim(),
      };
    }
    return r;
  });
}

/**
 * Prévia da troca sem alterar nada: resultado, conflitos antes/depois e
 * o que a troca cria ou resolve (identidade do conflito = tipo +
 * recurso + dia/horário, a mesma da detecção existente).
 */
export function analisarTroca(
  registros: RegistroAula[],
  origem: CelulaRef,
  destino: CelulaRef
): AnaliseTroca {
  const registroOrigem = registroDaCelula(registros, origem);
  const registroDestino = registroDaCelula(registros, destino);
  const registrosResultantes = aplicarTroca(registros, origem, destino);
  const conflitosAntes = detectarConflitosGrade(registros);
  const conflitosDepois = detectarConflitosGrade(registrosResultantes);
  const idsAntes = new Set(conflitosAntes.map((c) => c.id));
  const idsDepois = new Set(conflitosDepois.map((c) => c.id));

  return {
    tipo: registroDestino ? 'troca' : 'mover',
    origem,
    destino,
    registroOrigem,
    registroDestino,
    origemFixo: registroOrigem ? ehRegistroFixo(registroOrigem) : false,
    destinoFixo: registroDestino ? ehRegistroFixo(registroDestino) : false,
    registrosResultantes,
    conflitosAntes,
    conflitosDepois,
    conflitosNovos: conflitosDepois.filter((c) => !idsAntes.has(c.id)),
    conflitosResolvidos: conflitosAntes.filter((c) => !idsDepois.has(c.id)),
  };
}

/** "Sala SALA X — Terça 4° aula (6A, 7B)" para listar na prévia. */
export function descreverConflito(conflito: ConflitoGrade): string {
  const turmas = [...new Set(conflito.ocorrencias.map((o) => o.turma))];
  const tipo = conflito.tipo === 'professor' ? 'Professor' : 'Sala';
  return `${tipo}: ${conflito.recurso} — ${conflito.diaLabel} ${conflito.horario} aula (${turmas.join(', ')})`;
}
