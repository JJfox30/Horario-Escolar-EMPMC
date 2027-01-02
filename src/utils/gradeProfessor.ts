import { EscolaConfig, RegistroAula } from '../types/schedule';
import { materiaDoRotulo, nomeProfessorNorm } from './faltaSubstituicao';
import { ehRegistroFixo, professoresDaCelula } from './geradorHorario';
import {
  buildCellText,
  getHorarioAula,
  getLabelDia,
  normalizar,
  ordemDiaIndex,
} from './scheduleParser';

/*
 * Grade semanal de um professor (somente leitura).
 *
 * Monta a matriz dias × horários da escola ativa com as ocupações do
 * professor selecionado: turma, matéria/bloco e sala em cada célula,
 * janelas destacadas, dias trabalhados e carga total/por dia.
 *
 * Mesma semântica do Gerador, do alerta de conflitos e do simulador de
 * falta (professoresDaCelula): aula regular ocupa; bloco fixo com o
 * professor citado (MU/GC/IC/pré-médio etc.) ocupa; bloco coletivo
 * (vivência, conexão, clube, arte que conta, cultura hip-hop, intervalo,
 * almoço) não ocupa ninguém e não entra na grade dele.
 *
 * Identidade é o nome citado na célula, sem a sigla da matéria:
 * "CIE KÊNIA" e um "GC KÊNIA, ..." são a mesma pessoa.
 *
 * Carga = registros do professor (aulas regulares + blocos fixos
 * citados), como no simulador de falta. Janela = horário vazio entre a
 * primeira e a última ocupação dele naquele dia.
 */

export interface AulaGradeProfessor {
  registro: RegistroAula;
  turma: string;
  /** Sigla da matéria (aula regular) ou rótulo do bloco (GC, PRÉ-MÉDIO...). */
  materia: string;
  sala: string;
  /** Rótulo completo da célula, ex.: "CIE KÊNIA" ou "GC KÊNIA, ALEX...". */
  rotulo: string;
  blocoFixo: boolean;
}

export type EstadoCelulaGrade = 'aula' | 'janela' | 'livre';

export interface CelulaGradeProfessor {
  dia: string;
  diaLabel: string;
  horario: string;
  faixa: string;
  estado: EstadoCelulaGrade;
  /** Mais de uma quando há choque/co-docência no mesmo horário. */
  aulas: AulaGradeProfessor[];
}

export interface LinhaGradeProfessor {
  horario: string;
  faixa: string;
  celulas: CelulaGradeProfessor[];
}

export interface ResumoDiaProfessor {
  dia: string;
  diaLabel: string;
  trabalha: boolean;
  /** Registros do dia (regulares + blocos fixos citados). */
  carga: number;
  aulasRegulares: number;
  blocosFixos: number;
  /** Horários vazios entre a primeira e a última ocupação do dia. */
  janelas: string[];
  primeiroHorario: string | null;
  ultimoHorario: string | null;
}

export interface GradeProfessor {
  professor: string;
  nomeNorm: string;
  dias: { dia: string; diaLabel: string }[];
  horarios: { horario: string; faixa: string }[];
  linhas: LinhaGradeProfessor[];
  resumoPorDia: ResumoDiaProfessor[];
  /** Rótulos dos dias com pelo menos uma ocupação, na ordem da semana. */
  diasTrabalhados: string[];
  diasLivres: string[];
  /** Carga semanal: registros (regulares + blocos fixos citados). */
  totalAulas: number;
  aulasRegulares: number;
  blocosFixos: number;
  /** Horários distintos ocupados (difere da carga só em choque). */
  totalHorariosOcupados: number;
  totalJanelas: number;
}

export interface EntradaGradeProfessor {
  registros: RegistroAula[];
  professor: string;
  /** Config da escola ativa (dias/horários dela — multi-escola). */
  config: EscolaConfig;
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

function salaDaCelula(registro: RegistroAula): string {
  const sala = String(registro.salaRef || '').trim();
  if (sala) return sala;
  const entreParenteses = textoDaCelula(registro).match(/\(([^)]*)\)\s*$/);
  return entreParenteses ? entreParenteses[1].trim() : '';
}

function faixaDoHorario(horario: string, config: EscolaConfig): string {
  const tempo = getHorarioAula(horario, config);
  return tempo.inicio !== '--:--' ? `${tempo.inicio}–${tempo.fim}` : '';
}

/**
 * Grade semanal de `professor` na escola de `config`. Professor sem
 * nenhuma ocupação devolve carga 0, nenhum dia trabalhado e todas as
 * células livres (sem janela: janela exige ocupação antes e depois).
 */
export function montarGradeProfessor(
  entrada: EntradaGradeProfessor
): GradeProfessor {
  const { registros, professor, config } = entrada;
  const nomeNorm = nomeProfessorNorm(professor);

  const ocupacoes = nomeNorm
    ? registros.filter(
        (r) =>
          r.dia.trim() &&
          r.horario.trim() &&
          professoresDaCelula(textoDaCelula(r)).includes(nomeNorm)
      )
    : [];

  // Dias: os da config da escola ativa, mais algum dia presente nas
  // ocupações e fora da config (não some da grade).
  const dias: { dia: string; diaLabel: string }[] = config.dias.map((d) => ({
    dia: d.nome,
    diaLabel: d.label,
  }));
  ocupacoes.forEach((r) => {
    if (!dias.some((d) => normalizar(d.dia) === normalizar(r.dia))) {
      dias.push({ dia: r.dia.trim(), diaLabel: getLabelDia(r.dia, config) });
    }
  });
  dias.sort((a, b) => ordemDiaIndex(a.dia, config) - ordemDiaIndex(b.dia, config));

  // Horários: os da config, mais algum horário fora dela nas ocupações.
  const horarios: { horario: string; faixa: string }[] = config.horarios.map(
    (h) => ({
      horario: h.rotulo,
      faixa: h.inicio && h.fim ? `${h.inicio}–${h.fim}` : faixaDoHorario(h.rotulo, config),
    })
  );
  ocupacoes.forEach((r) => {
    if (!horarios.some((h) => normalizar(h.horario) === normalizar(r.horario))) {
      horarios.push({
        horario: r.horario.trim(),
        faixa: faixaDoHorario(r.horario, config),
      });
    }
  });
  const indiceHorario = new Map(
    horarios.map((h, i) => [normalizar(h.horario), i])
  );

  // Ocupações agrupadas por dia|horário.
  const porCelula = new Map<string, AulaGradeProfessor[]>();
  ocupacoes.forEach((r) => {
    const rotulo = rotuloDaCelula(r);
    const aula: AulaGradeProfessor = {
      registro: r,
      turma: r.turma.trim(),
      materia: materiaDoRotulo(rotulo),
      sala: salaDaCelula(r),
      rotulo,
      blocoFixo: ehRegistroFixo(r),
    };
    const chave = `${normalizar(r.dia)}|${normalizar(r.horario)}`;
    const lista = porCelula.get(chave) || [];
    lista.push(aula);
    porCelula.set(chave, lista);
  });
  porCelula.forEach((lista) =>
    lista.sort((a, b) =>
      a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true })
    )
  );

  const resumoPorDia: ResumoDiaProfessor[] = dias.map(({ dia, diaLabel }) => {
    const doDia = ocupacoes.filter(
      (r) => normalizar(r.dia) === normalizar(dia)
    );
    const indices = [
      ...new Set(
        doDia.map((r) => indiceHorario.get(normalizar(r.horario)) ?? -1)
      ),
    ]
      .filter((i) => i >= 0)
      .sort((a, b) => a - b);
    const janelas =
      indices.length > 1
        ? horarios
            .slice(indices[0], indices[indices.length - 1] + 1)
            .filter((_, offset) => !indices.includes(indices[0] + offset))
            .map((h) => h.horario)
        : [];
    return {
      dia,
      diaLabel,
      trabalha: doDia.length > 0,
      carga: doDia.length,
      aulasRegulares: doDia.filter((r) => !ehRegistroFixo(r)).length,
      blocosFixos: doDia.filter((r) => ehRegistroFixo(r)).length,
      janelas,
      primeiroHorario: indices.length ? horarios[indices[0]].horario : null,
      ultimoHorario: indices.length
        ? horarios[indices[indices.length - 1]].horario
        : null,
    };
  });

  const janelasPorDia = new Map(
    resumoPorDia.map((resumo) => [
      normalizar(resumo.dia),
      new Set(resumo.janelas.map((h) => normalizar(h))),
    ])
  );

  const linhas: LinhaGradeProfessor[] = horarios.map(({ horario, faixa }) => ({
    horario,
    faixa,
    celulas: dias.map(({ dia, diaLabel }) => {
      const aulas =
        porCelula.get(`${normalizar(dia)}|${normalizar(horario)}`) || [];
      const estado: EstadoCelulaGrade = aulas.length
        ? 'aula'
        : janelasPorDia.get(normalizar(dia))?.has(normalizar(horario))
          ? 'janela'
          : 'livre';
      return { dia, diaLabel, horario, faixa, estado, aulas };
    }),
  }));

  return {
    professor: professor.trim(),
    nomeNorm,
    dias,
    horarios,
    linhas,
    resumoPorDia,
    diasTrabalhados: resumoPorDia.filter((r) => r.trabalha).map((r) => r.diaLabel),
    diasLivres: resumoPorDia.filter((r) => !r.trabalha).map((r) => r.diaLabel),
    totalAulas: ocupacoes.length,
    aulasRegulares: ocupacoes.filter((r) => !ehRegistroFixo(r)).length,
    blocosFixos: ocupacoes.filter((r) => ehRegistroFixo(r)).length,
    totalHorariosOcupados: porCelula.size,
    totalJanelas: resumoPorDia.reduce((total, r) => total + r.janelas.length, 0),
  };
}
