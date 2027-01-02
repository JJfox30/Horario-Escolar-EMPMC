import React from 'react';
import {
  CompromissoItem,
  FeriadoItem,
  RegistroAula,
  TipoCompromisso,
} from '../types/schedule';
import {
  DIA_CORES,
  getHorarioAula,
  getLabelDia,
  ordemDiaIndex,
} from '../utils/scheduleParser';
import {
  etiquetasDoDia,
  montarMesCalendario,
  rotuloTipoData,
  TIPOS_COMPROMISSO,
  TipoDataCalendario,
} from '../utils/compromissos';
import {
  alturaSemanaCalendarioPct,
  CREDITO_IMPRESSAO,
  dimensoesGradeImpressa,
  itensDomingosOcultos,
  MesReferencia,
  notaDomingosOcultos,
  semanasParaImpressao,
} from '../utils/impressao';

/**
 * Folhas de impressão dedicadas: grade e calendário desenhados para
 * PREENCHER a página inteira em uma folha só cada um (um mês por página no
 * calendário), em paisagem e também em retrato — o Chrome do Android pode
 * ignorar o paisagem pedido no `@page`, e aí a folha se adapta e preenche
 * o retrato em vez de ficar miúda na metade superior. Ficam ocultas na
 * tela (`.print-sheet` no CSS) e só aparecem na impressão/PDF do
 * navegador, sem botões, menus ou filtros.
 *
 * O preenchimento vem do CSS (`src/index.css`): folha com altura de 100%
 * da área útil, tabela que estica e linhas dividindo a altura em %,
 * fonte por unidades de container (cqw/cqh). Aqui ficam a estrutura, as
 * cores e os fundos translúcidos das células — translúcidos para a marca
 * d'água aparecer atrás sem atrapalhar a leitura. Toda folha leva a marca
 * d'água diagonal e o crédito no rodapé.
 */

const NAVY = '#082a4d';
const GOLD = '#c9a227';
const BORDA = '#aebfd4';

const CORES_DATA_HEX: Record<TipoDataCalendario, { forte: string; fundo: string; texto: string }> = {
  feriado: { forte: '#dc2626', fundo: '#fef2f2', texto: '#991b1b' },
  recesso: { forte: '#ea580c', fundo: '#fff7ed', texto: '#9a3412' },
  marco: { forte: '#2563eb', fundo: '#eff6ff', texto: '#1e40af' },
  condicional: { forte: '#d97706', fundo: '#fffbeb', texto: '#92400e' },
};

const CORES_COMPROMISSO_HEX: Record<TipoCompromisso, { forte: string; fundo: string; texto: string }> = {
  reuniao: { forte: '#7c3aed', fundo: '#f5f3ff', texto: '#5b21b6' },
  avaliacao: { forte: '#e11d48', fundo: '#fff1f2', texto: '#9f1239' },
  conselho: { forte: '#4f46e5', fundo: '#eef2ff', texto: '#3730a3' },
  entrega: { forte: '#059669', fundo: '#ecfdf5', texto: '#065f46' },
  evento: { forte: '#0284c7', fundo: '#f0f9ff', texto: '#075985' },
  outro: { forte: '#64748b', fundo: '#f1f5f9', texto: '#334155' },
};

/** Marca d'água diagonal discreta, repetida em duas alturas da folha. */
function MarcaDagua() {
  return (
    <>
      {['print-watermark-a', 'print-watermark-b'].map((posicao) => (
        <div key={posicao} className={`print-watermark ${posicao}`} aria-hidden="true">
          <span className="print-watermark-emoji">🦋 제주 · </span>
          {CREDITO_IMPRESSAO}
        </div>
      ))}
    </>
  );
}

function CabecalhoFolha({
  titulo,
  subtitulo,
  dataImpressao,
}: {
  titulo: string;
  subtitulo: string;
  dataImpressao: string;
}) {
  return (
    <div className="print-head">
      <div style={{ minWidth: 0 }}>
        <div className="print-head-title">
          {titulo.charAt(0).toUpperCase() + titulo.slice(1)}
        </div>
        <div className="print-head-subtitle">{subtitulo}</div>
      </div>
      <div className="print-head-meta">
        <div className="print-head-brand">🦋 제주</div>
        Impresso em {dataImpressao}
      </div>
    </div>
  );
}

function RodapeFolha({ direita }: { direita: string }) {
  return (
    <div className="print-footer">
      <span className="print-footer-credito">🦋 제주 · {CREDITO_IMPRESSAO}</span>
      <span>{direita}</span>
    </div>
  );
}

// ---- Grade de horários: uma página preenchida, paisagem ou retrato ----

interface ImpressaoGradeProps {
  titulo: string;
  nomeEscola: string;
  dataImpressao: string;
  registros: RegistroAula[];
  turmas: string[];
  dias: string[];
  horarios: string[];
  coresProf: Record<string, string>;
}

export const ImpressaoGrade: React.FC<ImpressaoGradeProps> = ({
  titulo,
  nomeEscola,
  dataImpressao,
  registros,
  turmas,
  dias,
  horarios,
  coresProf,
}) => {
  const dim = dimensoesGradeImpressa(dias.length, horarios.length, turmas.length);
  const mapa = new Map<string, RegistroAula>();
  registros.forEach((r) =>
    mapa.set(`${r.dia.trim()}|${r.horario.trim()}|${r.turma.trim()}`, r)
  );
  const colunasFixasMm = 28.5;
  const larguraTurma = `calc((100% - ${colunasFixasMm}mm) / ${Math.max(1, turmas.length)})`;
  // Linhas dividem a altura da tabela em %: esticam em retrato e encolhem
  // em paisagem, sempre preenchendo a página. Cabeçalho fica com o resto.
  const alturaLinhaPct = 93 / (dim.linhas + 1);

  return (
    <section className="print-sheet print-sheet-last" aria-hidden="true">
      <MarcaDagua />
      <CabecalhoFolha
        titulo={titulo}
        subtitulo={`${nomeEscola} · Turmas: ${turmas.join(' · ')}${
          dim.fontePequena
            ? ' · Grade completa em uma página (fonte reduzida para caber; para leitura maior, use Exportar PDF por turma)'
            : ''
        }`}
        dataImpressao={dataImpressao}
      />
      <table
        className="print-table print-grade-table"
        style={
          {
            '--linhas': dim.linhas,
            '--turmas': Math.max(1, turmas.length),
            '--fator-altura': dim.duasLinhas ? 38 : 58,
            '--fonte-fallback': `${dim.fontePt}pt`,
          } as React.CSSProperties
        }
      >
        <colgroup>
          <col style={{ width: '9.5mm' }} />
          <col style={{ width: '19mm' }} />
          {turmas.map((turma) => (
            <col key={turma} style={{ width: larguraTurma }} />
          ))}
        </colgroup>
        <thead>
          <tr
            style={{
              height: `${alturaLinhaPct * 1.5}%`,
              background: `linear-gradient(120deg, ${NAVY}, #10497f)`,
              color: '#ffffff',
            }}
          >
            <th style={celulaCabecalho}>Dia</th>
            <th style={celulaCabecalho}>Aula</th>
            {turmas.map((turma) => (
              <th
                key={turma}
                style={{ ...celulaCabecalho, fontSize: '1.18em', letterSpacing: '0.02em' }}
              >
                {turma}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((dia, diaIdx) => {
            const idx = ordemDiaIndex(dia);
            const corDia = DIA_CORES[idx >= 0 && idx < 999 ? idx % 7 : 0];
            // Zebra por dia: dias alternados ganham um véu azul-marinho,
            // para a célula vazia também parecer preenchida (e o bloco do
            // dia se ler de relance, inclusive em preto e branco).
            const veuDia = diaIdx % 2 === 1 ? 'rgba(8, 42, 77, 0.055)' : 'rgba(255, 255, 255, 0.35)';
            return horarios.map((hor, hIdx) => {
              const faixa = getHorarioAula(hor);
              const ultimaDoDia = hIdx === horarios.length - 1;
              const bordaInferior = ultimaDoDia
                ? `0.5mm solid ${NAVY}`
                : `0.18mm solid ${BORDA}`;
              return (
                <tr key={`${dia}-${hor}`} style={{ height: `${alturaLinhaPct}%` }}>
                  {hIdx === 0 && (
                    <td
                      rowSpan={horarios.length}
                      style={{
                        background: `linear-gradient(160deg, ${corDia.bg}, ${corDia.bg}c9)`,
                        color: corDia.text,
                        fontWeight: 800,
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        border: `0.18mm solid ${BORDA}`,
                        borderBottom: `0.5mm solid ${NAVY}`,
                        letterSpacing: '0.02em',
                        textTransform: 'uppercase',
                        fontSize: 'min(1.22em, 9.5pt)',
                      }}
                    >
                      {getLabelDia(dia).slice(0, 3)}
                    </td>
                  )}
                  <td
                    style={{
                      backgroundColor:
                        hIdx % 2 === 0
                          ? 'rgba(209, 250, 229, 0.75)'
                          : 'rgba(167, 243, 208, 0.55)',
                      color: '#065f46',
                      textAlign: 'center',
                      verticalAlign: 'middle',
                      border: `0.18mm solid ${BORDA}`,
                      borderBottom: bordaInferior,
                      padding: '0 0.6mm',
                      lineHeight: 1.15,
                    }}
                  >
                    {/* Aula e faixa em uma linha só: empilhar forçava a
                        linha da tabela a crescer e empurrava o rodapé
                        para fora da página no paisagem. */}
                    <div style={{ whiteSpace: 'nowrap', fontSize: '0.88em' }}>
                      <strong style={{ fontSize: '1.15em' }}>{hor}</strong>
                      {faixa.inicio !== '--:--' && (
                        <span style={{ color: '#047857' }}>
                          {' '}
                          {faixa.inicio}–{faixa.fim}
                        </span>
                      )}
                    </div>
                  </td>
                  {turmas.map((turma) => {
                    const entry = mapa.get(
                      `${dia.trim()}|${hor.trim()}|${turma.trim()}`
                    );
                    if (!entry) {
                      return (
                        <td
                          key={turma}
                          style={{
                            ...celulaAula,
                            borderBottom: bordaInferior,
                            // Hachura discreta: célula livre preenchida,
                            // sem parecer buraco na grade.
                            backgroundColor: veuDia,
                            backgroundImage:
                              'repeating-linear-gradient(45deg, rgba(8, 42, 77, 0.045) 0 1.1mm, transparent 1.1mm 2.6mm)',
                          }}
                        >
                          <span style={{ color: '#94a3b8', fontSize: '1.1em' }}>—</span>
                        </td>
                      );
                    }
                    const cor = coresProf[entry.professor] || '#1d4ed8';
                    return (
                      <td
                        key={turma}
                        style={{
                          ...celulaAula,
                          borderBottom: bordaInferior,
                          backgroundColor: `${cor}26`,
                          boxShadow: `inset 0.8mm 0 0 ${cor}`,
                          color: cor,
                        }}
                      >
                        {dim.duasLinhas ? (
                          <>
                            <div style={linhaProfessor}>{entry.professor}</div>
                            {entry.salaRef && (
                              <div style={linhaSala}>{entry.salaRef}</div>
                            )}
                          </>
                        ) : (
                          <div style={linhaProfessor}>
                            {entry.professor}
                            {entry.salaRef && (
                              <span
                                style={{
                                  color: '#475569',
                                  fontWeight: 500,
                                  fontSize: '0.85em',
                                }}
                              >
                                {' '}
                                ({entry.salaRef})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            });
          })}
        </tbody>
      </table>
      <RodapeFolha direita={`${nomeEscola} · ${dataImpressao}`} />
    </section>
  );
};

const celulaAula: React.CSSProperties = {
  border: `0.18mm solid ${BORDA}`,
  textAlign: 'center',
  verticalAlign: 'middle',
  padding: '0 1mm',
  overflow: 'hidden',
};

const linhaProfessor: React.CSSProperties = {
  fontWeight: 800,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const linhaSala: React.CSSProperties = {
  color: '#475569',
  fontWeight: 600,
  fontSize: '0.74em',
  letterSpacing: '0.03em',
  textTransform: 'uppercase',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  marginTop: '0.35mm',
};

const celulaCabecalho: React.CSSProperties = {
  border: '0.18mm solid #1e3a5f',
  borderBottom: `0.7mm solid ${GOLD}`,
  textAlign: 'center',
  verticalAlign: 'middle',
  padding: '0 0.4mm',
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
  fontWeight: 800,
};

// ---- Calendário escolar: um mês por página preenchida, com legenda ----

interface ImpressaoCalendarioProps {
  nomeEscola: string;
  dataImpressao: string;
  meses: MesReferencia[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  /**
   * true = folha só de segunda a sábado (6 colunas mais largas), com nota
   * discreta se houver compromisso/data em domingo do mês. A tela do
   * calendário continua mostrando o domingo.
   */
  ocultarDomingo?: boolean;
}

const DIAS_SEMANA_IMPRESSAO = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];

export const ImpressaoCalendario: React.FC<ImpressaoCalendarioProps> = ({
  nomeEscola,
  dataImpressao,
  meses,
  feriados,
  compromissos,
  ocultarDomingo = false,
}) => (
  <>
    {meses.map(({ ano, mes }, indice) => {
      const calendario = montarMesCalendario(ano, mes, feriados, compromissos);
      const semanas = semanasParaImpressao(calendario.semanas, ocultarDomingo);
      const alturaSemanaPct = alturaSemanaCalendarioPct(semanas.length);
      const diasSemana = ocultarDomingo
        ? DIAS_SEMANA_IMPRESSAO.slice(1)
        : DIAS_SEMANA_IMPRESSAO;
      const notaDomingos = ocultarDomingo
        ? notaDomingosOcultos(itensDomingosOcultos(calendario.semanas))
        : null;
      return (
        <section
          key={`${ano}-${mes}`}
          className={`print-sheet${indice === meses.length - 1 ? ' print-sheet-last' : ''}`}
          aria-hidden="true"
        >
          <MarcaDagua />
          <CabecalhoFolha
            titulo={`Calendário escolar — ${calendario.titulo}`}
            subtitulo={
              ocultarDomingo
                ? `${nomeEscola} · segunda a sábado (domingos ocultos)`
                : nomeEscola
            }
            dataImpressao={dataImpressao}
          />
          <table className="print-table print-cal-table">
            <thead>
              <tr style={{ height: '6%' }}>
                {diasSemana.map(
                  (diaSemana) => (
                    <th
                      key={diaSemana}
                      className="print-cal-weekday"
                      style={{
                        background:
                          diaSemana === 'Domingo' || diaSemana === 'Sábado'
                            ? 'linear-gradient(120deg, #334155, #475569)'
                            : `linear-gradient(120deg, ${NAVY}, #10497f)`,
                        color: '#ffffff',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        border: '0.18mm solid #1e3a5f',
                        borderBottom: `0.7mm solid ${GOLD}`,
                        verticalAlign: 'middle',
                      }}
                    >
                      {diaSemana}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {semanas.map((semana, i) => (
                <tr key={i} style={{ height: `${alturaSemanaPct}%` }}>
                  {semana.map((celula) => {
                    const { visiveis, restantes } = etiquetasDoDia(
                      celula.feriados,
                      celula.compromissos,
                      ocultarDomingo ? 5 : 4
                    );
                    const fimDeSemana = [0, 6].includes(celula.data.getDay());
                    // A célula inteira ganha o tom do primeiro item do dia
                    // (feriado/recesso/compromisso): preenchida, não só com
                    // uma etiquetinha no topo.
                    const primeira = visiveis[0];
                    const coresPrimeira = primeira
                      ? primeira.origem === 'compromisso' && primeira.tipoCompromisso
                        ? CORES_COMPROMISSO_HEX[primeira.tipoCompromisso]
                        : CORES_DATA_HEX[primeira.tipoData || 'feriado']
                      : null;
                    const fundoCelula = !celula.mesAtual
                      ? 'rgba(226, 232, 240, 0.65)'
                      : coresPrimeira
                        ? `${coresPrimeira.fundo}d9`
                        : fimDeSemana
                          ? 'rgba(241, 245, 249, 0.8)'
                          : 'rgba(255, 255, 255, 0.45)';
                    return (
                      <td
                        key={celula.dataBR}
                        style={{
                          border: `0.18mm solid ${BORDA}`,
                          verticalAlign: 'top',
                          padding: '1.3mm 1.5mm',
                          backgroundColor: fundoCelula,
                          boxShadow: coresPrimeira
                            ? `inset 0 0.9mm 0 ${coresPrimeira.forte}`
                            : undefined,
                          opacity: celula.mesAtual ? 1 : 0.6,
                          overflow: 'hidden',
                          position: 'relative',
                        }}
                      >
                        <div className="cal-cell">
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'baseline',
                              justifyContent: 'space-between',
                              marginBottom: '1mm',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '1.6em',
                                fontWeight: 800,
                                lineHeight: 1,
                                color: !celula.mesAtual
                                  ? '#94a3b8'
                                  : fimDeSemana
                                    ? '#64748b'
                                    : NAVY,
                                borderBottom: celula.mesAtual
                                  ? `0.55mm solid ${GOLD}`
                                  : 'none',
                                paddingBottom: '0.4mm',
                              }}
                            >
                              {celula.dia}
                            </span>
                          </div>
                          <div
                            className={`cal-etiquetas${visiveis.length >= 3 ? ' cal-etiquetas-muitas' : ''}`}
                          >
                            {visiveis.map((etiqueta) => {
                              const cores =
                                etiqueta.origem === 'compromisso' &&
                                etiqueta.tipoCompromisso
                                  ? CORES_COMPROMISSO_HEX[etiqueta.tipoCompromisso]
                                  : CORES_DATA_HEX[etiqueta.tipoData || 'feriado'];
                              return (
                                <div
                                  key={`${etiqueta.origem}-${etiqueta.id}`}
                                  className="cal-etiqueta"
                                  style={{
                                    backgroundColor: `${cores.fundo}f2`,
                                    color: cores.texto,
                                    border: `0.18mm solid ${cores.forte}66`,
                                    borderLeft: `1.1mm solid ${cores.forte}`,
                                    borderRadius: '1mm',
                                    padding: '0.7mm 1.4mm',
                                    lineHeight: 1.18,
                                    fontWeight:
                                      etiqueta.origem === 'compromisso' ? 700 : 600,
                                  }}
                                >
                                  <span className="cal-etiqueta-texto">
                                    {etiqueta.horario && (
                                      <strong>{etiqueta.horario} </strong>
                                    )}
                                    {etiqueta.titulo}
                                  </span>
                                </div>
                              );
                            })}
                            {restantes > 0 && (
                              <div
                                style={{
                                  color: '#475569',
                                  fontWeight: 700,
                                  fontSize: '0.92em',
                                }}
                              >
                                +{restantes} mais
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {notaDomingos && (
            <div
              style={{
                color: '#475569',
                fontWeight: 600,
                fontStyle: 'italic',
              }}
            >
              {notaDomingos}
            </div>
          )}
          {/* Legenda completa das cores, legível também em preto e branco
              pelo nome ao lado de cada amostra. */}
          <div className="print-legend">
            <strong style={{ color: NAVY }}>Legenda:</strong>
            {(
              ['feriado', 'recesso', 'marco', 'condicional'] as TipoDataCalendario[]
            ).map((tipo) => (
              <span key={tipo} style={itemLegenda}>
                <span style={amostraLegenda(CORES_DATA_HEX[tipo])} />
                {rotuloTipoData(tipo)}
              </span>
            ))}
            {TIPOS_COMPROMISSO.map(({ tipo, rotulo }) => (
              <span key={tipo} style={itemLegenda}>
                <span style={amostraLegenda(CORES_COMPROMISSO_HEX[tipo])} />
                {rotulo}
              </span>
            ))}
          </div>
          <RodapeFolha direita={`${nomeEscola} · ${dataImpressao}`} />
        </section>
      );
    })}
  </>
);

const itemLegenda: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '1.6mm',
  fontWeight: 600,
};

function amostraLegenda(cores: { forte: string; fundo: string }): React.CSSProperties {
  return {
    display: 'inline-block',
    width: '6.5mm',
    height: '3.8mm',
    borderRadius: '0.8mm',
    backgroundColor: cores.fundo,
    border: `0.18mm solid ${cores.forte}66`,
    borderLeft: `1.1mm solid ${cores.forte}`,
  };
}
