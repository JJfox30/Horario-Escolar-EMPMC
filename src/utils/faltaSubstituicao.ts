import { EscolaConfig, RegistroAula } from '../types/schedule';
import {
  ehRegistroFixo,
  professoresDaCelula,
} from './geradorHorario';
import {
  buildCellText,
  getHorarioAula,
  getLabelDia,
  normalizar,
} from './scheduleParser';

/*
 * Simulador de falta/substituição.
 *
 * Escolhidos um professor e um dia, lista as aulas dele naquele dia e,
 * para cada horário, os professores livres que poderiam cobrir.
 * É só uma simulação de leitura: não altera a grade nem os cadastros.
 *
 * Ocupação na mesma semântica do Gerador e do alerta de conflitos
 * (professoresDaCelula): aula regular ocupa; bloco fixo com professor
 * citado (MU/GC/IC/pré-médio etc.) ocupa quem é citado; bloco coletivo
 * (vivência, conexão, clube, arte que conta, cultura hip-hop, intervalo,
 * almoço) não ocupa ninguém.
 *
 * Identidade do professor é o nome citado na célula, sem a sigla da
 * matéria: "MAT JORDAN" e um "GC JORDAN, ..." são a mesma pessoa.
 */

export interface AulaParaCobrir {
  registro: RegistroAula;
  turma: string;
  horario: string;
  sala: string;
  /** Sigla da matéria (aula regular) ou rótulo do bloco (GC, PRÉ-MÉDIO...). */
  materia: string;
  /** Rótulo completo da célula, ex.: "MAT JORDAN" ou "GC KÊNIA, ALEX...". */
  rotulo: string;
  blocoFixo: boolean;
}

export interface ProfessorLivre {
  /** Rótulo do cadastro/grade, ex.: "CIE KÊNIA". */
  professor: string;
  /** Nome sem a sigla da matéria, normalizado (identidade). */
  nomeNorm: string;
  materia: string;
  /** Ocupações dele no dia (aulas regulares + blocos fixos citados). */
  aulasNoDia: number;
  temAulaNoDia: boolean;
  /**
   * Horário livre entre duas ocupações dele no mesmo dia: ele já está na
   * escola e ficaria esperando — é a cobertura mais natural.
   */
  janela: boolean;
  /** Tem ocupação no horário imediatamente anterior ou seguinte. */
  adjacente: boolean;
  /** Mesma matéria de alguma aula a cobrir neste horário. */
  mesmaMateria: boolean;
}

export interface HorarioParaCobrir {
  horario: string;
  faixa: string;
  aulas: AulaParaCobrir[];
  /** Livres já ordenados como sugestão de cobertura (melhor primeiro). */
  livres: ProfessorLivre[];
}

export interface SimulacaoFalta {
  professor: string;
  dia: string;
  diaLabel: string;
  totalAulas: number;
  horarios: HorarioParaCobrir[];
  /** Professores livres em TODOS os horários a cobrir (cobertura única). */
  cobremTodas: ProfessorLivre[];
}

/**
 * "MAT JORDAN" -> "JORDAN"; "JORDAN" -> "JORDAN" (normalizado).
 * Rótulo coletivo ("CULTURA HIP-HOP", "VIVÊNCIA"...) não é professor: ''.
 */
export function nomeProfessorNorm(rotulo: string): string {
  const citados = professoresDaCelula(String(rotulo || '').trim());
  return citados[0] || '';
}

/** "MAT JORDAN" -> "MAT"; nome sem sigla -> ''. */
export function materiaDoRotulo(rotulo: string): string {
  const partes = String(rotulo || '').trim().split(/\s+/).filter(Boolean);
  return partes.length > 1 ? partes[0] : '';
}

function textoDaCelula(registro: RegistroAula): string {
  return buildCellText(
    registro.professor,
    registro.salaRef,
    registro.tipo,
    registro.textoOriginal
  );
}

function rotuloDaCelula(registro: RegistroAula): string {
  const texto = textoDaCelula(registro);
  return texto.replace(/\s*\([^)]*\)\s*$/, '').trim() || registro.professor.trim();
}

export interface EntradaSimulacaoFalta {
  registros: RegistroAula[];
  /** Universo de professores (grade + cadastro), ex.: "MAT JORDAN". */
  professores: string[];
  professor: string;
  dia: string;
  config?: EscolaConfig;
}

/**
 * Simula a falta de `professor` em `dia`. Professor sem aula no dia
 * devolve totalAulas 0 e nenhum horário — nada a cobrir.
 */
export function simularFalta(entrada: EntradaSimulacaoFalta): SimulacaoFalta {
  const { registros, professores, professor, dia, config } = entrada;
  const ausenteNorm = nomeProfessorNorm(professor);
  const diaNorm = normalizar(dia);

  const ordemHorario = new Map<string, number>();
  (config?.horarios || []).forEach((h, i) =>
    ordemHorario.set(normalizar(h.rotulo), i)
  );
  const indiceHorario = (horario: string): number => {
    const configurado = ordemHorario.get(normalizar(horario));
    if (configurado != null) return configurado;
    const numero = parseInt(String(horario).replace(/[^\d]/g, ''), 10);
    return isNaN(numero) ? 999 : 100 + numero;
  };

  const registrosDoDia = registros.filter(
    (r) => normalizar(r.dia) === diaNorm && r.horario.trim()
  );

  // Ocupação do dia: nome normalizado -> horários (índices) ocupados.
  // Coletivos devolvem [] em professoresDaCelula e não ocupam ninguém.
  const ocupacao = new Map<string, Set<number>>();
  const ocupadosPorHorario = new Map<string, Set<string>>();
  registrosDoDia.forEach((r) => {
    const horarioNorm = normalizar(r.horario);
    const ocupados = ocupadosPorHorario.get(horarioNorm) || new Set<string>();
    professoresDaCelula(textoDaCelula(r)).forEach((nome) => {
      ocupados.add(nome);
      const indices = ocupacao.get(nome) || new Set<number>();
      indices.add(indiceHorario(r.horario));
      ocupacao.set(nome, indices);
    });
    ocupadosPorHorario.set(horarioNorm, ocupados);
  });

  // Aulas do ausente no dia, agrupadas por horário.
  const aulasPorHorario = new Map<string, AulaParaCobrir[]>();
  registrosDoDia.forEach((r) => {
    if (!professoresDaCelula(textoDaCelula(r)).includes(ausenteNorm)) return;
    const rotulo = rotuloDaCelula(r);
    const aula: AulaParaCobrir = {
      registro: r,
      turma: r.turma.trim(),
      horario: r.horario.trim(),
      sala: String(r.salaRef || '').trim(),
      materia: materiaDoRotulo(rotulo),
      rotulo,
      blocoFixo: ehRegistroFixo(r),
    };
    const lista = aulasPorHorario.get(normalizar(r.horario)) || [];
    lista.push(aula);
    aulasPorHorario.set(normalizar(r.horario), lista);
  });

  // Candidatos: universo informado, sem o ausente e sem duplicar a mesma
  // pessoa com duas siglas (fica o primeiro rótulo da lista).
  const candidatos = new Map<string, string>();
  professores.forEach((rotulo) => {
    const clean = String(rotulo || '').trim();
    if (!clean) return;
    const nome = nomeProfessorNorm(clean);
    if (!nome || nome === ausenteNorm || candidatos.has(nome)) return;
    candidatos.set(nome, clean);
  });

  const horariosOrdenados = [...aulasPorHorario.entries()].sort(
    (a, b) => indiceHorario(a[1][0].horario) - indiceHorario(b[1][0].horario)
  );

  const horarios: HorarioParaCobrir[] = horariosOrdenados.map(
    ([horarioNorm, aulas]) => {
      const horario = aulas[0].horario;
      const indice = indiceHorario(horario);
      const ocupados = ocupadosPorHorario.get(horarioNorm) || new Set<string>();
      const materiasACobrir = new Set(
        aulas.map((a) => normalizar(a.materia)).filter(Boolean)
      );

      const livres: ProfessorLivre[] = [];
      candidatos.forEach((rotulo, nomeNorm) => {
        if (ocupados.has(nomeNorm)) return;
        const indices = ocupacao.get(nomeNorm) || new Set<number>();
        const materia = materiaDoRotulo(rotulo);
        livres.push({
          professor: rotulo,
          nomeNorm,
          materia,
          aulasNoDia: indices.size,
          temAulaNoDia: indices.size > 0,
          janela:
            [...indices].some((i) => i < indice) &&
            [...indices].some((i) => i > indice),
          adjacente: indices.has(indice - 1) || indices.has(indice + 1),
          mesmaMateria: Boolean(
            materia && materiasACobrir.has(normalizar(materia))
          ),
        });
      });

      // Sugestão de cobertura: primeiro quem está em janela no dia (já na
      // escola esperando), depois mesma matéria, vizinhança de horário,
      // quem já tem aula no dia, menos aulas no dia e ordem alfabética.
      livres.sort((a, b) => {
        if (a.janela !== b.janela) return a.janela ? -1 : 1;
        if (a.mesmaMateria !== b.mesmaMateria) return a.mesmaMateria ? -1 : 1;
        if (a.adjacente !== b.adjacente) return a.adjacente ? -1 : 1;
        if (a.temAulaNoDia !== b.temAulaNoDia) return a.temAulaNoDia ? -1 : 1;
        if (a.aulasNoDia !== b.aulasNoDia) return a.aulasNoDia - b.aulasNoDia;
        return a.professor.localeCompare(b.professor, 'pt-BR', {
          sensitivity: 'base',
        });
      });

      const tempo = getHorarioAula(horario, config);
      return {
        horario,
        faixa: tempo.inicio !== '--:--' ? `${tempo.inicio}–${tempo.fim}` : '',
        aulas: [...aulas].sort((a, b) =>
          a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true })
        ),
        livres,
      };
    }
  );

  const cobremTodas = horarios.length
    ? horarios[0].livres.filter((livre) =>
        horarios.every((h) =>
          h.livres.some((outro) => outro.nomeNorm === livre.nomeNorm)
        )
      )
    : [];

  return {
    professor: professor.trim(),
    dia: dia.trim(),
    diaLabel: getLabelDia(dia, config),
    totalAulas: horarios.reduce((total, h) => total + h.aulas.length, 0),
    horarios,
    cobremTodas,
  };
}
