import {
  EscolaConfig,
  IndisponibilidadeProfessor,
  RegistroAula,
} from '../types/schedule';
import { nomeProfessorNorm } from './faltaSubstituicao';
import {
  ConflitoGrade,
  detectarConflitosGrade,
  ehRegistroFixo,
  professoresDaCelula,
} from './geradorHorario';
import { buildCellText, normalizar } from './scheduleParser';

/*
 * Comparação prévia × grade atual do Gerador (somente leitura).
 *
 * Semântica das "aulas que mudam de lugar":
 * - Só aulas REGULARES contam. Blocos fixos são preservados pelo gerador
 *   e entram à parte (fixosAlterados deve ser 0).
 * - Aulas do mesmo item (turma + rótulo, ex.: 6A + "MAT JORDAN") são
 *   indistinguíveis entre si: compara-se o conjunto de dia/horários do
 *   item na grade atual com o da prévia. A interseção é o que
 *   "permanece"; o restante das aulas pareadas é o que "muda de lugar".
 *   Trocar duas aulas de lugar conta 2 mudando e 0 permanecendo.
 * - Se a prévia tiver mais/menos aulas do item que a atual (carga
 *   alterada ou aula que não coube), a diferença entra como
 *   adicionadas/removidas, sem inflar o "mudam".
 * - Identidade do professor é o nome sem a sigla ("CIE KÊNIA" = "KÊNIA"),
 *   como no restante do sistema; o rótulo exibido preserva o acento.
 *
 * Conflitos antes × depois na mesma detecção da aba Grade/Gerador
 * (detectarConflitosGrade): professor ou sala em 2+ turmas no mesmo
 * dia/horário, bloco fixo citando professor conta como ocupação e bloco
 * coletivo não ocupa ninguém. Indisponibilidade conta cada ocupação
 * (regular ou bloco fixo citado) em dia/horário marcado.
 *
 * Janelas antes × depois na mesma conta da fase suave do gerador:
 * professores com aula regular, ocupação = aula regular + bloco fixo
 * que os cita, janela = horário vazio entre a primeira e a última
 * ocupação do dia.
 */

export interface ComparacaoGrupo {
  chave: string;
  rotulo: string;
  totalAtual: number;
  totalPrevia: number;
  permanecem: number;
  mudam: number;
  adicionadas: number;
  removidas: number;
  /** mudam / max(totalAtual, totalPrevia), 0–100. */
  percentualMudam: number;
}

export interface ComparacaoProfessor extends ComparacaoGrupo {
  /** Rótulos completos dele na grade, ex.: ["CIE KÊNIA"]. */
  rotulos: string[];
  janelasAntes: number;
  janelasDepois: number;
}

export interface ViolacaoIndisponibilidade {
  professor: string;
  dia: string;
  horario: string;
  turma: string;
  texto: string;
  blocoFixo: boolean;
}

export interface CelulaAlterada {
  /** Chave normalizada turma|dia|horário (ver chaveCelulaComparacao). */
  chave: string;
  turma: string;
  dia: string;
  horario: string;
  /** Texto da célula na grade atual ('' = vazia). */
  antes: string;
  /** Texto da célula na prévia ('' = vazia). */
  depois: string;
  blocoFixo: boolean;
  /** Mesmo professor no mesmo lugar; só a sala do texto mudou. */
  soSala: boolean;
}

export interface ComparacaoPrevia {
  totalAtual: number;
  totalPrevia: number;
  permanecem: number;
  mudam: number;
  adicionadas: number;
  removidas: number;
  percentualMudam: number;
  porProfessor: ComparacaoProfessor[];
  porTurma: ComparacaoGrupo[];
  conflitosProfessorAntes: number;
  conflitosProfessorDepois: number;
  conflitosSalaAntes: number;
  conflitosSalaDepois: number;
  conflitosAntes: ConflitoGrade[];
  conflitosDepois: ConflitoGrade[];
  indisponibilidadeAntes: number;
  indisponibilidadeDepois: number;
  indisponibilidadeRegularAntes: number;
  indisponibilidadeRegularDepois: number;
  indisponibilidadeFixoAntes: number;
  indisponibilidadeFixoDepois: number;
  violacoesAntes: ViolacaoIndisponibilidade[];
  violacoesDepois: ViolacaoIndisponibilidade[];
  janelasAntes: number;
  janelasDepois: number;
  totalFixosAtual: number;
  totalFixosPrevia: number;
  fixosAlterados: number;
  celulasAlteradas: CelulaAlterada[];
  /** Alteradas em que a aula fica no lugar e só a sala muda. */
  celulasAlteradasSoSala: number;
  totalCelulas: number;
}

export function chaveCelulaComparacao(
  turma: string,
  dia: string,
  horario: string
): string {
  return `${normalizar(turma)}|${normalizar(dia)}|${normalizar(horario)}`;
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
  return (
    texto.replace(/\s*\([^)]*\)\s*$/, '').trim() || registro.professor.trim()
  );
}

interface ItemComparado {
  turma: string;
  turmaNorm: string;
  professorNorm: string;
  rotulo: string;
  slotsAtual: Map<string, number>;
  slotsPrevia: Map<string, number>;
  totalAtual: number;
  totalPrevia: number;
}

function resumir(
  totalAtual: number,
  totalPrevia: number,
  permanecem: number
): Pick<
  ComparacaoGrupo,
  'permanecem' | 'mudam' | 'adicionadas' | 'removidas' | 'percentualMudam'
> {
  const pareadas = Math.min(totalAtual, totalPrevia);
  const mudam = Math.max(0, pareadas - permanecem);
  const base = Math.max(totalAtual, totalPrevia);
  return {
    permanecem,
    mudam,
    adicionadas: Math.max(0, totalPrevia - totalAtual),
    removidas: Math.max(0, totalAtual - totalPrevia),
    percentualMudam: base ? (mudam / base) * 100 : 0,
  };
}

function violacoesIndisponibilidade(
  registros: RegistroAula[],
  indisponibilidades: IndisponibilidadeProfessor[]
): ViolacaoIndisponibilidade[] {
  if (!indisponibilidades.length) return [];
  const porIdentidade = new Map<
    string,
    { professor: string; slots: Set<string> }
  >();
  indisponibilidades.forEach((entry) => {
    const identidade = nomeProfessorNorm(entry.professor);
    if (!identidade) return;
    const atual = porIdentidade.get(identidade) || {
      professor: entry.professor,
      slots: new Set<string>(),
    };
    entry.slots.forEach((slot) => atual.slots.add(normalizar(slot)));
    porIdentidade.set(identidade, atual);
  });

  const violacoes: ViolacaoIndisponibilidade[] = [];
  registros.forEach((registro) => {
    const texto = textoDaCelula(registro);
    const chaveSlot = normalizar(`${registro.dia.trim()}|${registro.horario.trim()}`);
    professoresDaCelula(texto).forEach((citadoNorm) => {
      const entrada = porIdentidade.get(citadoNorm);
      if (!entrada || !entrada.slots.has(chaveSlot)) return;
      violacoes.push({
        professor: entrada.professor,
        dia: registro.dia,
        horario: registro.horario,
        turma: registro.turma,
        texto,
        blocoFixo: ehRegistroFixo(registro),
      });
    });
  });
  return violacoes;
}

/** Janelas por professor (identidade normalizada) na grade informada. */
function janelasPorProfessor(
  config: EscolaConfig,
  registros: RegistroAula[],
  universo: Set<string>
): Map<string, number> {
  const indiceHorario = new Map(
    config.horarios.map((h, i) => [normalizar(h.rotulo), i])
  );
  // identidade -> dia normalizado -> horários ocupados
  const ocupacao = new Map<string, Map<string, Set<number>>>();
  registros.forEach((registro) => {
    const hi = indiceHorario.get(normalizar(registro.horario));
    if (hi == null) return;
    professoresDaCelula(textoDaCelula(registro)).forEach((citadoNorm) => {
      if (!universo.has(citadoNorm)) return;
      const porDia = ocupacao.get(citadoNorm) || new Map();
      const horarios = porDia.get(normalizar(registro.dia)) || new Set();
      horarios.add(hi);
      porDia.set(normalizar(registro.dia), horarios);
      ocupacao.set(citadoNorm, porDia);
    });
  });

  const janelas = new Map<string, number>();
  universo.forEach((identidade) => {
    let total = 0;
    ocupacao.get(identidade)?.forEach((horarios) => {
      if (horarios.size < 2) return;
      const indices = [...horarios].sort((a, b) => a - b);
      total += indices[indices.length - 1] - indices[0] + 1 - indices.length;
    });
    janelas.set(identidade, total);
  });
  return janelas;
}

export function compararPreviaComAtual(entrada: {
  config: EscolaConfig;
  registrosAtuais: RegistroAula[];
  registrosPrevia: RegistroAula[];
  indisponibilidades?: IndisponibilidadeProfessor[];
}): ComparacaoPrevia {
  const { config, registrosAtuais, registrosPrevia } = entrada;
  const indisponibilidades = entrada.indisponibilidades || [];

  // Itens regulares (turma + rótulo) e seus dia/horários em cada grade.
  const itens = new Map<string, ItemComparado>();
  const coletar = (registros: RegistroAula[], lado: 'atual' | 'previa') => {
    registros.forEach((registro) => {
      if (ehRegistroFixo(registro)) return;
      const rotulo = rotuloDaCelula(registro);
      const chave = `${normalizar(registro.turma)}|${normalizar(rotulo)}`;
      let item = itens.get(chave);
      if (!item) {
        item = {
          turma: registro.turma.trim(),
          turmaNorm: normalizar(registro.turma),
          professorNorm: nomeProfessorNorm(rotulo),
          rotulo,
          slotsAtual: new Map(),
          slotsPrevia: new Map(),
          totalAtual: 0,
          totalPrevia: 0,
        };
        itens.set(chave, item);
      }
      const slot = `${normalizar(registro.dia)}|${normalizar(registro.horario)}`;
      const mapa = lado === 'atual' ? item.slotsAtual : item.slotsPrevia;
      mapa.set(slot, (mapa.get(slot) || 0) + 1);
      if (lado === 'atual') item.totalAtual++;
      else item.totalPrevia++;
    });
  };
  coletar(registrosAtuais, 'atual');
  coletar(registrosPrevia, 'previa');

  interface Acumulado {
    totalAtual: number;
    totalPrevia: number;
    permanecem: number;
  }
  const novoAcumulado = (): Acumulado => ({
    totalAtual: 0,
    totalPrevia: 0,
    permanecem: 0,
  });
  const geral = novoAcumulado();
  const porProfessorMap = new Map<
    string,
    Acumulado & { rotulos: Map<string, number> }
  >();
  const porTurmaMap = new Map<string, Acumulado & { rotulo: string }>();
  config.turmas.forEach((turma) => {
    porTurmaMap.set(normalizar(turma.nome), {
      ...novoAcumulado(),
      rotulo: turma.nome,
    });
  });

  itens.forEach((item) => {
    let permanecem = 0;
    item.slotsAtual.forEach((qtdAtual, slot) => {
      permanecem += Math.min(qtdAtual, item.slotsPrevia.get(slot) || 0);
    });
    const somar = (acumulado: Acumulado) => {
      acumulado.totalAtual += item.totalAtual;
      acumulado.totalPrevia += item.totalPrevia;
      acumulado.permanecem += permanecem;
    };
    somar(geral);

    const professor = porProfessorMap.get(item.professorNorm) || {
      ...novoAcumulado(),
      rotulos: new Map<string, number>(),
    };
    somar(professor);
    professor.rotulos.set(
      item.rotulo,
      (professor.rotulos.get(item.rotulo) || 0) +
        Math.max(item.totalAtual, item.totalPrevia)
    );
    porProfessorMap.set(item.professorNorm, professor);

    const turma = porTurmaMap.get(item.turmaNorm) || {
      ...novoAcumulado(),
      rotulo: item.turma,
    };
    somar(turma);
    porTurmaMap.set(item.turmaNorm, turma);
  });

  const universo = new Set(porProfessorMap.keys());
  const janelasAntesMap = janelasPorProfessor(
    config,
    registrosAtuais,
    universo
  );
  const janelasDepoisMap = janelasPorProfessor(
    config,
    registrosPrevia,
    universo
  );

  const porProfessor: ComparacaoProfessor[] = [...porProfessorMap.entries()]
    .map(([chave, acumulado]) => {
      const rotulos = [...acumulado.rotulos.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
        .map(([rotulo]) => rotulo);
      return {
        chave,
        rotulo: rotulos[0] || chave,
        rotulos,
        totalAtual: acumulado.totalAtual,
        totalPrevia: acumulado.totalPrevia,
        ...resumir(
          acumulado.totalAtual,
          acumulado.totalPrevia,
          acumulado.permanecem
        ),
        janelasAntes: janelasAntesMap.get(chave) || 0,
        janelasDepois: janelasDepoisMap.get(chave) || 0,
      };
    })
    .sort(
      (a, b) =>
        b.mudam - a.mudam || a.rotulo.localeCompare(b.rotulo, 'pt-BR')
    );

  const ordemTurma = new Map(
    config.turmas.map((turma, i) => [normalizar(turma.nome), i])
  );
  const porTurma: ComparacaoGrupo[] = [...porTurmaMap.entries()]
    .map(([chave, acumulado]) => ({
      chave,
      rotulo: acumulado.rotulo,
      totalAtual: acumulado.totalAtual,
      totalPrevia: acumulado.totalPrevia,
      ...resumir(
        acumulado.totalAtual,
        acumulado.totalPrevia,
        acumulado.permanecem
      ),
    }))
    .sort(
      (a, b) =>
        (ordemTurma.get(a.chave) ?? 999) - (ordemTurma.get(b.chave) ?? 999) ||
        a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true })
    );

  // Células alteradas (texto completo, com sala) sobre a grade da config,
  // mais qualquer célula fora dela presente numa das grades.
  interface CelulaLado {
    turma: string;
    dia: string;
    horario: string;
    textos: string[];
    blocoFixo: boolean;
  }
  const celulasDe = (registros: RegistroAula[]) => {
    const mapa = new Map<string, CelulaLado>();
    registros.forEach((registro) => {
      const chave = chaveCelulaComparacao(
        registro.turma,
        registro.dia,
        registro.horario
      );
      const celula = mapa.get(chave) || {
        turma: registro.turma.trim(),
        dia: registro.dia.trim(),
        horario: registro.horario.trim(),
        textos: [],
        blocoFixo: false,
      };
      celula.textos.push(textoDaCelula(registro));
      if (ehRegistroFixo(registro)) celula.blocoFixo = true;
      mapa.set(chave, celula);
    });
    return mapa;
  };
  const celulasAtuais = celulasDe(registrosAtuais);
  const celulasPrevia = celulasDe(registrosPrevia);

  const chavesCelulas = new Map<
    string,
    { turma: string; dia: string; horario: string }
  >();
  config.turmas.forEach((turma) =>
    config.dias.forEach((dia) =>
      config.horarios.forEach((horario) =>
        chavesCelulas.set(
          chaveCelulaComparacao(turma.nome, dia.nome, horario.rotulo),
          { turma: turma.nome, dia: dia.nome, horario: horario.rotulo }
        )
      )
    )
  );
  [celulasAtuais, celulasPrevia].forEach((mapa) =>
    mapa.forEach((celula, chave) => {
      if (!chavesCelulas.has(chave)) {
        chavesCelulas.set(chave, {
          turma: celula.turma,
          dia: celula.dia,
          horario: celula.horario,
        });
      }
    })
  );

  const textoCelula = (celula?: CelulaLado) =>
    celula ? [...celula.textos].sort().join(' + ') : '';
  const celulasAlteradas: CelulaAlterada[] = [];
  chavesCelulas.forEach((ref, chave) => {
    const antesCelula = celulasAtuais.get(chave);
    const depoisCelula = celulasPrevia.get(chave);
    const antes = textoCelula(antesCelula);
    const depois = textoCelula(depoisCelula);
    if (normalizar(antes) === normalizar(depois)) return;
    const semSala = (texto: string) =>
      normalizar(texto.replace(/\s*\([^)]*\)\s*$/, ''));
    celulasAlteradas.push({
      chave,
      turma: ref.turma,
      dia: ref.dia,
      horario: ref.horario,
      antes,
      depois,
      blocoFixo: !!antesCelula?.blocoFixo || !!depoisCelula?.blocoFixo,
      soSala: !!antes && !!depois && semSala(antes) === semSala(depois),
    });
  });

  const conflitosAntes = detectarConflitosGrade(registrosAtuais);
  const conflitosDepois = detectarConflitosGrade(registrosPrevia);
  const violacoesAntes = violacoesIndisponibilidade(
    registrosAtuais,
    indisponibilidades
  );
  const violacoesDepois = violacoesIndisponibilidade(
    registrosPrevia,
    indisponibilidades
  );
  const contar = <T,>(lista: T[], predicado: (item: T) => boolean) =>
    lista.filter(predicado).length;

  return {
    totalAtual: geral.totalAtual,
    totalPrevia: geral.totalPrevia,
    ...resumir(geral.totalAtual, geral.totalPrevia, geral.permanecem),
    porProfessor,
    porTurma,
    conflitosProfessorAntes: contar(
      conflitosAntes,
      (c) => c.tipo === 'professor'
    ),
    conflitosProfessorDepois: contar(
      conflitosDepois,
      (c) => c.tipo === 'professor'
    ),
    conflitosSalaAntes: contar(conflitosAntes, (c) => c.tipo === 'sala'),
    conflitosSalaDepois: contar(conflitosDepois, (c) => c.tipo === 'sala'),
    conflitosAntes,
    conflitosDepois,
    indisponibilidadeAntes: violacoesAntes.length,
    indisponibilidadeDepois: violacoesDepois.length,
    indisponibilidadeRegularAntes: contar(
      violacoesAntes,
      (v) => !v.blocoFixo
    ),
    indisponibilidadeRegularDepois: contar(
      violacoesDepois,
      (v) => !v.blocoFixo
    ),
    indisponibilidadeFixoAntes: contar(violacoesAntes, (v) => v.blocoFixo),
    indisponibilidadeFixoDepois: contar(violacoesDepois, (v) => v.blocoFixo),
    violacoesAntes,
    violacoesDepois,
    janelasAntes: [...janelasAntesMap.values()].reduce((s, n) => s + n, 0),
    janelasDepois: [...janelasDepoisMap.values()].reduce((s, n) => s + n, 0),
    totalFixosAtual: contar(registrosAtuais, ehRegistroFixo),
    totalFixosPrevia: contar(registrosPrevia, ehRegistroFixo),
    fixosAlterados: contar(celulasAlteradas, (c) => c.blocoFixo),
    celulasAlteradas,
    celulasAlteradasSoSala: contar(celulasAlteradas, (c) => c.soSala),
    totalCelulas: chavesCelulas.size,
  };
}
