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
  alturaSemanaCalendarioMm,
  dimensoesGradeImpressa,
  MesReferencia,
} from '../utils/impressao';

/**
 * Folhas de impressão dedicadas: grade e calendário desenhados para caber
 * inteiros em UMA página A4 paisagem cada um (um mês por página no
 * calendário). Ficam ocultas na tela (`.print-sheet` no CSS) e só aparecem
 * na impressão/PDF do navegador, sem botões, menus ou filtros.
 */

const NAVY = '#082a4d';
const GOLD = '#c9a227';

const CORES_DATA_HEX: Record<TipoDataCalendario, { forte: string; fundo: string; texto: string }> = {
  feriado: { forte: '#ef4444', fundo: '#fef2f2', texto: '#b91c1c' },
  recesso: { forte: '#f97316', fundo: '#fff7ed', texto: '#c2410c' },
  marco: { forte: '#3b82f6', fundo: '#eff6ff', texto: '#1d4ed8' },
  condicional: { forte: '#f59e0b', fundo: '#fffbeb', texto: '#b45309' },
};

const CORES_COMPROMISSO_HEX: Record<TipoCompromisso, { forte: string; fundo: string; texto: string }> = {
  reuniao: { forte: '#8b5cf6', fundo: '#f5f3ff', texto: '#6d28d9' },
  avaliacao: { forte: '#f43f5e', fundo: '#fff1f2', texto: '#be123c' },
  conselho: { forte: '#6366f1', fundo: '#eef2ff', texto: '#4338ca' },
  entrega: { forte: '#10b981', fundo: '#ecfdf5', texto: '#047857' },
  evento: { forte: '#0ea5e9', fundo: '#f0f9ff', texto: '#0369a1' },
  outro: { forte: '#94a3b8', fundo: '#f1f5f9', texto: '#475569' },
};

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
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: '6mm',
        borderBottom: `0.7mm solid ${GOLD}`,
        paddingBottom: '1.6mm',
        marginBottom: '2.4mm',
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: '15pt',
            fontWeight: 800,
            color: NAVY,
            lineHeight: 1.1,
          }}
        >
          {titulo.charAt(0).toUpperCase() + titulo.slice(1)}
        </div>
        <div style={{ fontSize: '9pt', color: '#475569', marginTop: '0.6mm' }}>
          {subtitulo}
        </div>
      </div>
      <div
        style={{
          fontSize: '8pt',
          color: '#64748b',
          whiteSpace: 'nowrap',
          textAlign: 'right',
        }}
      >
        Impresso em {dataImpressao}
        <div style={{ color: NAVY, fontWeight: 700 }}>🦋 제주</div>
      </div>
    </div>
  );
}

// ---- Grade de horários: uma página paisagem ----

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
  const larguraTurma = `calc((100% - 30mm) / ${Math.max(1, turmas.length)})`;

  return (
    <section className="print-sheet" aria-hidden="true">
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
        style={{
          width: '100%',
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          fontSize: `${dim.fontePt}pt`,
          lineHeight: 1.15,
        }}
      >
        <colgroup>
          <col style={{ width: '10mm' }} />
          <col style={{ width: '20mm' }} />
          {turmas.map((turma) => (
            <col key={turma} style={{ width: larguraTurma }} />
          ))}
        </colgroup>
        <thead>
          <tr style={{ backgroundColor: NAVY, color: '#ffffff' }}>
            <th style={celulaCabecalho(dim.alturaLinhaMm)}>Dia</th>
            <th style={celulaCabecalho(dim.alturaLinhaMm)}>Aula</th>
            {turmas.map((turma) => (
              <th key={turma} style={celulaCabecalho(dim.alturaLinhaMm)}>
                {turma}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((dia) => {
            const idx = ordemDiaIndex(dia);
            const corDia = DIA_CORES[idx >= 0 && idx < 999 ? idx % 7 : 0];
            return horarios.map((hor, hIdx) => {
              const faixa = getHorarioAula(hor);
              return (
                <tr key={`${dia}-${hor}`} style={{ height: `${dim.alturaLinhaMm}mm` }}>
                  {hIdx === 0 && (
                    <td
                      rowSpan={horarios.length}
                      style={{
                        backgroundColor: corDia.bg,
                        color: corDia.text,
                        fontWeight: 800,
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        border: '0.2mm solid #cbd5e1',
                        letterSpacing: '0.2mm',
                        textTransform: 'uppercase',
                        fontSize: '1.15em',
                      }}
                    >
                      {getLabelDia(dia).slice(0, 3)}
                    </td>
                  )}
                  <td
                    style={{
                      backgroundColor: '#ecfdf5',
                      color: '#065f46',
                      textAlign: 'center',
                      verticalAlign: 'middle',
                      border: '0.2mm solid #cbd5e1',
                      whiteSpace: 'nowrap',
                      padding: '0 1mm',
                    }}
                  >
                    <strong>{hor}</strong>
                    {faixa.inicio !== '--:--' && (
                      <span style={{ color: '#047857' }}>
                        {' '}
                        {faixa.inicio}–{faixa.fim}
                      </span>
                    )}
                  </td>
                  {turmas.map((turma) => {
                    const entry = mapa.get(
                      `${dia.trim()}|${hor.trim()}|${turma.trim()}`
                    );
                    if (!entry) {
                      return (
                        <td key={turma} style={celulaAula}>
                          <span style={{ color: '#cbd5e1' }}>—</span>
                        </td>
                      );
                    }
                    const cor = coresProf[entry.professor] || '#1d4ed8';
                    return (
                      <td
                        key={turma}
                        style={{
                          ...celulaAula,
                          backgroundColor: `${cor}14`,
                          color: cor,
                          fontWeight: 700,
                        }}
                      >
                        <span
                          style={{
                            display: 'block',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.professor}
                          {entry.salaRef && (
                            <span
                              style={{
                                color: '#64748b',
                                fontWeight: 400,
                                fontSize: '0.85em',
                              }}
                            >
                              {' '}
                              ({entry.salaRef})
                            </span>
                          )}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </section>
  );
};

const celulaAula: React.CSSProperties = {
  border: '0.2mm solid #cbd5e1',
  textAlign: 'center',
  verticalAlign: 'middle',
  padding: '0 0.8mm',
  overflow: 'hidden',
};

function celulaCabecalho(alturaMm: number): React.CSSProperties {
  return {
    height: `${alturaMm}mm`,
    border: '0.2mm solid #334155',
    textAlign: 'center',
    verticalAlign: 'middle',
    padding: '0 1mm',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  };
}

// ---- Calendário escolar: um mês por página paisagem, com legenda ----

interface ImpressaoCalendarioProps {
  nomeEscola: string;
  dataImpressao: string;
  meses: MesReferencia[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
}

export const ImpressaoCalendario: React.FC<ImpressaoCalendarioProps> = ({
  nomeEscola,
  dataImpressao,
  meses,
  feriados,
  compromissos,
}) => (
  <>
    {meses.map(({ ano, mes }, indice) => {
      const calendario = montarMesCalendario(ano, mes, feriados, compromissos);
      const alturaSemana = alturaSemanaCalendarioMm(calendario.semanas.length);
      return (
        <section
          key={`${ano}-${mes}`}
          className={`print-sheet${indice === meses.length - 1 ? ' print-sheet-last' : ''}`}
          aria-hidden="true"
        >
          <CabecalhoFolha
            titulo={`Calendário escolar — ${calendario.titulo}`}
            subtitulo={nomeEscola}
            dataImpressao={dataImpressao}
          />
          <table
            style={{
              width: '100%',
              tableLayout: 'fixed',
              borderCollapse: 'collapse',
            }}
          >
            <thead>
              <tr>
                {['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map(
                  (diaSemana) => (
                    <th
                      key={diaSemana}
                      style={{
                        height: '6mm',
                        backgroundColor: NAVY,
                        color: '#ffffff',
                        fontSize: '9pt',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.3mm',
                        border: '0.2mm solid #334155',
                      }}
                    >
                      {diaSemana}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {calendario.semanas.map((semana, i) => (
                <tr key={i} style={{ height: `${alturaSemana}mm` }}>
                  {semana.map((celula) => {
                    const { visiveis, restantes } = etiquetasDoDia(
                      celula.feriados,
                      celula.compromissos,
                      4
                    );
                    const fimDeSemana = [0, 6].includes(celula.data.getDay());
                    return (
                      <td
                        key={celula.dataBR}
                        style={{
                          border: '0.2mm solid #cbd5e1',
                          verticalAlign: 'top',
                          padding: '1mm 1.2mm',
                          backgroundColor: celula.mesAtual
                            ? fimDeSemana
                              ? '#f8fafc'
                              : '#ffffff'
                            : '#f1f5f9',
                          opacity: celula.mesAtual ? 1 : 0.55,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '11pt',
                            fontWeight: 800,
                            color: fimDeSemana ? '#94a3b8' : NAVY,
                            lineHeight: 1.1,
                            marginBottom: '0.8mm',
                          }}
                        >
                          {celula.dia}
                        </div>
                        {visiveis.map((etiqueta) => {
                          const cores =
                            etiqueta.origem === 'compromisso' &&
                            etiqueta.tipoCompromisso
                              ? CORES_COMPROMISSO_HEX[etiqueta.tipoCompromisso]
                              : CORES_DATA_HEX[etiqueta.tipoData || 'feriado'];
                          return (
                            <div
                              key={`${etiqueta.origem}-${etiqueta.id}`}
                              style={{
                                backgroundColor: cores.fundo,
                                color: cores.texto,
                                borderLeft: `0.9mm solid ${cores.forte}`,
                                borderRadius: '0.8mm',
                                padding: '0.4mm 1mm',
                                marginBottom: '0.7mm',
                                fontSize: '7.5pt',
                                lineHeight: 1.2,
                                fontWeight:
                                  etiqueta.origem === 'compromisso' ? 600 : 400,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {etiqueta.horario && (
                                <strong>{etiqueta.horario} </strong>
                              )}
                              {etiqueta.titulo}
                            </div>
                          );
                        })}
                        {restantes > 0 && (
                          <div
                            style={{
                              fontSize: '7.5pt',
                              color: '#64748b',
                              fontWeight: 600,
                            }}
                          >
                            +{restantes} mais
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {/* Legenda completa das cores */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '2mm 5mm',
              marginTop: '2.6mm',
              fontSize: '8pt',
              color: '#334155',
            }}
          >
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
        </section>
      );
    })}
  </>
);

const itemLegenda: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '1.4mm',
};

function amostraLegenda(cores: { forte: string; fundo: string }): React.CSSProperties {
  return {
    display: 'inline-block',
    width: '5mm',
    height: '3mm',
    borderRadius: '0.7mm',
    backgroundColor: cores.fundo,
    borderLeft: `0.9mm solid ${cores.forte}`,
  };
}
