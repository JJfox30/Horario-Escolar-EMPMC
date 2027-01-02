import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Printer,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  CompromissoItem,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
  TipoCompromisso,
} from '../types/schedule';
import {
  adicionarCompromisso,
  atualizarCompromisso,
  avisosChoqueCompromisso,
  CompromissoInput,
  dataBRDeData,
  dataBRDeISO,
  EtiquetaDia,
  etiquetasDoDia,
  horarioCompacto,
  horarioCompromisso,
  isoDeDataBR,
  mesVizinho,
  montarMesCalendario,
  ordenarCompromissos,
  removerCompromisso,
  resumoAcessivelDia,
  rotuloTipoCompromisso,
  rotuloTipoData,
  TIPOS_COMPROMISSO,
  validarCompromisso,
} from '../utils/compromissos';
import { ConfirmModal } from './ConfirmModal';
import { MesReferencia, mesesParaImprimir } from '../utils/impressao';

interface CalendarioEscolarPanelProps {
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  config: EscolaConfig;
  registros: RegistroAula[];
  professores: string[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onUpdateCompromissos: (compromissos: CompromissoItem[]) => void;
  onImprimirCalendario: (meses: MesReferencia[], ocultarDomingo: boolean) => void;
}

const CORES_COMPROMISSO: Record<TipoCompromisso, string> = {
  reuniao: 'bg-violet-500',
  avaliacao: 'bg-rose-500',
  conselho: 'bg-indigo-500',
  entrega: 'bg-emerald-500',
  evento: 'bg-sky-500',
  outro: 'bg-slate-400',
};

const SELOS_COMPROMISSO: Record<TipoCompromisso, string> = {
  reuniao:
    'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300',
  avaliacao: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300',
  conselho:
    'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
  entrega:
    'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
  evento: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300',
  outro: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
};

/** Faixa lateral da etiqueta do compromisso, na cor forte do tipo. */
const BORDAS_COMPROMISSO: Record<TipoCompromisso, string> = {
  reuniao: 'border-l-violet-500',
  avaliacao: 'border-l-rose-500',
  conselho: 'border-l-indigo-500',
  entrega: 'border-l-emerald-500',
  evento: 'border-l-sky-500',
  outro: 'border-l-slate-400',
};

type TipoData = NonNullable<FeriadoItem['tipo']>;

const CORES_DATA: Record<TipoData, string> = {
  feriado: 'bg-red-500',
  recesso: 'bg-orange-500',
  marco: 'bg-blue-500',
  condicional: 'bg-amber-500',
};

/** Etiqueta da data do calendário: discreta, sem competir com compromisso. */
const SELOS_DATA: Record<TipoData, string> = {
  feriado: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
  recesso:
    'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300',
  marco: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  condicional:
    'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
};

const BORDAS_DATA: Record<TipoData, string> = {
  feriado: 'border-l-red-500',
  recesso: 'border-l-orange-500',
  marco: 'border-l-blue-500',
  condicional: 'border-l-amber-500',
};

function corFeriado(f: FeriadoItem): string {
  return CORES_DATA[f.tipo || 'feriado'];
}

/**
 * Etiqueta dentro da célula do dia: faixinha colorida por tipo, com
 * horário (compacto no celular: "14h"; completo no computador: "14:00")
 * e título truncado com reticências. Uma linha só, nunca estoura a célula.
 */
function etiquetaCelula(etiqueta: EtiquetaDia, indice: number) {
  const cores =
    etiqueta.origem === 'compromisso' && etiqueta.tipoCompromisso
      ? `${SELOS_COMPROMISSO[etiqueta.tipoCompromisso]} ${BORDAS_COMPROMISSO[etiqueta.tipoCompromisso]}`
      : `${SELOS_DATA[etiqueta.tipoData || 'feriado']} ${BORDAS_DATA[etiqueta.tipoData || 'feriado']}`;
  return (
    <span
      key={`${etiqueta.origem}-${etiqueta.id}`}
      title={etiqueta.tituloCompleto}
      className={`${
        indice >= 2 ? 'hidden sm:flex' : 'flex'
      } items-center gap-1 min-w-0 rounded-[4px] border-l-[3px] px-1 py-[2px] text-[10px] leading-[13px] sm:text-[11px] sm:leading-[14px] ${
        etiqueta.origem === 'compromisso' ? 'font-medium' : 'font-normal'
      } ${cores}`}
    >
      {etiqueta.horario && (
        <span className="shrink-0 font-semibold tabular-nums">
          <span className="sm:hidden">{horarioCompacto(etiqueta.horario)}</span>
          <span className="hidden sm:inline">{etiqueta.horario}</span>
        </span>
      )}
      <span className="truncate">{etiqueta.titulo}</span>
    </span>
  );
}

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600';
const labelClass =
  'block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5';
const botaoSecundario =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer';

interface FormState {
  id: string | null;
  titulo: string;
  tipo: TipoCompromisso;
  dataISO: string;
  inicio: string;
  fim: string;
  turma: string;
  professor: string;
  observacao: string;
}

function formVazio(dataBR: string): FormState {
  return {
    id: null,
    titulo: '',
    tipo: 'reuniao',
    dataISO: isoDeDataBR(dataBR),
    inicio: '',
    fim: '',
    turma: '',
    professor: '',
    observacao: '',
  };
}

export const CalendarioEscolarPanel: React.FC<CalendarioEscolarPanelProps> = ({
  feriados,
  compromissos,
  config,
  registros,
  professores,
  canEdit,
  onRequestUnlock,
  onUpdateCompromissos,
  onImprimirCalendario,
}) => {
  const hoje = useMemo(() => new Date(), []);
  const [mesRef, setMesRef] = useState({
    ano: hoje.getFullYear(),
    mes: hoje.getMonth(),
  });
  const [diaSelecionado, setDiaSelecionado] = useState(dataBRDeData(hoje));
  const [diaAberto, setDiaAberto] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [formNoModal, setFormNoModal] = useState(false);
  const fecharDiaRef = useRef<HTMLButtonElement>(null);
  const [erroForm, setErroForm] = useState('');
  const [excluir, setExcluir] = useState<CompromissoItem | null>(null);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroTurma, setFiltroTurma] = useState('');
  const [mesesImpressao, setMesesImpressao] = useState(1);
  // Preferência de impressão guardada neste aparelho (não entra no
  // backup da escola): ocultar a coluna de domingo na folha impressa.
  const [ocultarDomingo, setOcultarDomingo] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem('horario_escolar_ocultar_domingo_impressao_v1') ===
        '1'
      );
    } catch {
      return false;
    }
  });
  const alternarOcultarDomingo = (valor: boolean) => {
    setOcultarDomingo(valor);
    try {
      localStorage.setItem(
        'horario_escolar_ocultar_domingo_impressao_v1',
        valor ? '1' : '0'
      );
    } catch {
      // ignore storage errors
    }
  };

  const mes = useMemo(
    () => montarMesCalendario(mesRef.ano, mesRef.mes, feriados, compromissos, hoje),
    [mesRef, feriados, compromissos, hoje]
  );

  const celulaSelecionada = useMemo(
    () =>
      mes.semanas.flat().find((c) => c.dataBR === diaSelecionado) || null,
    [mes, diaSelecionado]
  );

  const compromissosFiltrados = useMemo(
    () =>
      ordenarCompromissos(compromissos).filter(
        (c) =>
          (!filtroTipo || c.tipo === filtroTipo) &&
          (!filtroTurma || c.turma === filtroTurma)
      ),
    [compromissos, filtroTipo, filtroTurma]
  );

  const inputDoForm = (f: FormState): CompromissoInput => ({
    titulo: f.titulo.trim(),
    tipo: f.tipo,
    dataBR: dataBRDeISO(f.dataISO),
    ...(f.inicio ? { inicio: f.inicio } : {}),
    ...(f.fim ? { fim: f.fim } : {}),
    ...(f.turma ? { turma: f.turma } : {}),
    ...(f.professor ? { professor: f.professor } : {}),
    ...(f.observacao.trim() ? { observacao: f.observacao.trim() } : {}),
  });

  const avisosForm = useMemo(() => {
    if (!form) return [];
    const input = inputDoForm(form);
    if (!input.dataBR) return [];
    return avisosChoqueCompromisso(input, config, registros);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, config, registros]);

  const abrirNovo = (dataBR: string, noModal = false) => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
    setErroForm('');
    setFormNoModal(noModal);
    setForm(formVazio(dataBR));
  };

  const abrirEdicao = (c: CompromissoItem, noModal = false) => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
    setErroForm('');
    setFormNoModal(noModal);
    setForm({
      id: c.id,
      titulo: c.titulo,
      tipo: c.tipo,
      dataISO: isoDeDataBR(c.dataBR),
      inicio: c.inicio || '',
      fim: c.fim || '',
      turma: c.turma || '',
      professor: c.professor || '',
      observacao: c.observacao || '',
    });
  };

  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const input = inputDoForm(form);
    const erro = validarCompromisso(input);
    if (erro) {
      setErroForm(erro);
      return;
    }
    onUpdateCompromissos(
      form.id
        ? atualizarCompromisso(compromissos, form.id, input)
        : adicionarCompromisso(compromissos, input)
    );
    setDiaSelecionado(input.dataBR);
    const [, m, a] = input.dataBR.split('/').map(Number);
    setMesRef({ ano: a, mes: m - 1 });
    setForm(null);
    // Salvando a partir da janela do dia, volta para a lista daquele dia.
    if (formNoModal) setDiaAberto(true);
  };

  const cancelarForm = () => {
    setForm(null);
    setErroForm('');
  };

  const fecharDia = () => {
    setDiaAberto(false);
    cancelarForm();
  };

  useEffect(() => {
    if (!diaAberto) return;
    fecharDiaRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (excluir) setExcluir(null);
      else if (form && formNoModal) cancelarForm();
      else fecharDia();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diaAberto, excluir, form, formNoModal]);

  const irParaHoje = () => {
    setMesRef({ ano: hoje.getFullYear(), mes: hoje.getMonth() });
    setDiaSelecionado(dataBRDeData(hoje));
  };

  const detalheData = celulaSelecionada
    ? celulaSelecionada.data.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : diaSelecionado;

  const itemCompromisso = (
    c: CompromissoItem,
    mostrarData: boolean,
    noModal = false
  ) => (
    <li
      key={c.id}
      className="flex items-start gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900"
    >
      <span
        className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${CORES_COMPROMISSO[c.tipo]}`}
        aria-hidden
      />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
          {c.titulo}
        </span>
        <span className="block text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {mostrarData ? `${c.dataBR} · ` : ''}
          {horarioCompromisso(c)}
          {c.turma ? ` · Turma ${c.turma}` : ''}
          {c.professor ? ` · ${c.professor}` : ''}
        </span>
        {c.observacao && (
          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5 whitespace-pre-wrap">
            {c.observacao}
          </span>
        )}
      </span>
      <span
        className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${SELOS_COMPROMISSO[c.tipo]}`}
      >
        {rotuloTipoCompromisso(c.tipo)}
      </span>
      <span className="flex shrink-0">
        <button
          type="button"
          onClick={() => abrirEdicao(c, noModal)}
          className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded transition-colors cursor-pointer"
          aria-label={
            canEdit
              ? `Editar ${c.titulo}`
              : `Editar ${c.titulo} (desbloquear edição)`
          }
          title={canEdit ? 'Editar' : 'Desbloquear edição para editar'}
        >
          <Pencil className="w-4 h-4" />
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={() => setExcluir(c)}
            className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors cursor-pointer"
            aria-label={`Excluir ${c.titulo}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </span>
    </li>
  );

  const formulario = form ? (
        <form
          onSubmit={salvar}
          className="border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 rounded-md p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {form.id ? 'Editar compromisso' : 'Novo compromisso'}
            </h4>
            <button
              type="button"
              onClick={cancelarForm}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
              aria-label="Fechar formulário"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="comp-titulo" className={labelClass}>
                Título
              </label>
              <input
                id="comp-titulo"
                type="text"
                value={form.titulo}
                onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                placeholder="Ex.: Reunião pedagógica"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="comp-tipo" className={labelClass}>
                Tipo
              </label>
              <select
                id="comp-tipo"
                value={form.tipo}
                onChange={(e) =>
                  setForm({ ...form, tipo: e.target.value as TipoCompromisso })
                }
                className={inputClass}
              >
                {TIPOS_COMPROMISSO.map((t) => (
                  <option key={t.tipo} value={t.tipo}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="comp-data" className={labelClass}>
                Data
              </label>
              <input
                id="comp-data"
                type="date"
                value={form.dataISO}
                onChange={(e) => setForm({ ...form, dataISO: e.target.value })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="comp-inicio" className={labelClass}>
                Início (opcional)
              </label>
              <input
                id="comp-inicio"
                type="time"
                value={form.inicio}
                onChange={(e) => setForm({ ...form, inicio: e.target.value })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="comp-fim" className={labelClass}>
                Fim (opcional)
              </label>
              <input
                id="comp-fim"
                type="time"
                value={form.fim}
                onChange={(e) => setForm({ ...form, fim: e.target.value })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="comp-turma" className={labelClass}>
                Turma (opcional)
              </label>
              <select
                id="comp-turma"
                value={form.turma}
                onChange={(e) => setForm({ ...form, turma: e.target.value })}
                className={inputClass}
              >
                <option value="">Sem turma</option>
                {config.turmas.map((t) => (
                  <option key={t.id} value={t.nome}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="comp-professor" className={labelClass}>
                Professor (opcional)
              </label>
              <select
                id="comp-professor"
                value={form.professor}
                onChange={(e) =>
                  setForm({ ...form, professor: e.target.value })
                }
                className={inputClass}
              >
                <option value="">Sem professor</option>
                {professores.map((prof) => (
                  <option key={prof} value={prof}>
                    {prof}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="comp-obs" className={labelClass}>
                Observação (opcional)
              </label>
              <textarea
                id="comp-obs"
                value={form.observacao}
                onChange={(e) =>
                  setForm({ ...form, observacao: e.target.value })
                }
                rows={2}
                placeholder="Ex.: Levar as notas do trimestre"
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sem horário, o compromisso vale o dia inteiro. Ele não cancela
            aula — só aparece no calendário e no Modo Quadro.
          </p>
          {avisosForm.length > 0 && (
            <div
              role="alert"
              className="text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2 space-y-1"
            >
              {avisosForm.map((aviso) => (
                <p key={aviso} className="flex items-start gap-2">
                  <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                  <span>
                    {aviso} Você pode salvar mesmo assim.
                  </span>
                </p>
              ))}
            </div>
          )}
          {erroForm && (
            <p className="text-sm font-medium text-red-700 dark:text-red-300">
              {erroForm}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {form.id ? 'Salvar alterações' : 'Adicionar compromisso'}
            </button>
            <button
              type="button"
              onClick={cancelarForm}
              className={botaoSecundario}
            >
              Cancelar
            </button>
          </div>
        </form>
  ) : null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Calendário escolar
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Feriados, recessos e compromissos (reuniões, avaliações, conselhos)
            num mês só, em etiquetas coloridas dentro de cada dia. Toque num
            dia para abrir a janela dele. Compromisso não cancela aula.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMesRef((p) => mesVizinho(p.ano, p.mes, -1))}
            className={botaoSecundario}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-[150px] text-center text-sm font-semibold capitalize text-slate-900 dark:text-slate-100">
            {mes.titulo}
          </span>
          <button
            type="button"
            onClick={() => setMesRef((p) => mesVizinho(p.ano, p.mes, 1))}
            className={botaoSecundario}
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button type="button" onClick={irParaHoje} className={botaoSecundario}>
            Hoje
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer select-none"
            title="Na folha impressa, mostra só segunda a sábado, com colunas mais largas. A tela do calendário continua igual."
          >
            <input
              type="checkbox"
              checked={ocultarDomingo}
              onChange={(e) => alternarOcultarDomingo(e.target.checked)}
              className="w-4 h-4 accent-blue-600 cursor-pointer"
            />
            Ocultar domingo
          </label>
          <label
            htmlFor="calendario-meses-impressao"
            className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
          >
            Imprimir
          </label>
          <select
            id="calendario-meses-impressao"
            value={mesesImpressao}
            onChange={(e) => setMesesImpressao(Number(e.target.value))}
            className="px-2 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 cursor-pointer"
            aria-label="Quantidade de meses para imprimir, a partir do mês exibido"
          >
            <option value={1}>este mês</option>
            <option value={3}>3 meses</option>
            <option value={6}>6 meses</option>
            <option value={12}>12 meses</option>
          </select>
          <button
            type="button"
            onClick={() =>
              onImprimirCalendario(
                mesesParaImprimir(mesRef.ano, mesRef.mes, mesesImpressao),
                ocultarDomingo
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-blue-600 rounded-md hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
            title="Imprimir calendário: um mês por página preenchida, com legenda"
          >
            <Printer className="w-4 h-4" aria-hidden />
            Imprimir
          </button>
        </div>
      </div>

      {/* Mês sem rolagem horizontal: colunas iguais (table-fixed) e
          etiquetas truncadas cabem até no celular estreito. */}
      <table
        className="w-full table-fixed border-collapse"
        aria-label={`Calendário de ${mes.titulo}`}
      >
        <thead>
          <tr>
            {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => (
              <th
                key={d}
                className="px-1 py-1.5 text-[11px] sm:text-xs font-semibold uppercase text-slate-500 dark:text-slate-400"
              >
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {mes.semanas.map((semana, i) => (
            <tr key={i}>
              {semana.map((celula) => {
                const selecionado = celula.dataBR === diaSelecionado;
                // Computador: até 3 etiquetas. Celular: 2 (a 3ª fica
                // oculta via CSS e entra na conta do "+N mais").
                const { visiveis, restantes, total } = etiquetasDoDia(
                  celula.feriados,
                  celula.compromissos,
                  3
                );
                const fimDeSemana = [0, 6].includes(celula.data.getDay());
                return (
                  <td key={celula.dataBR} className="p-0.5 align-top">
                    <button
                      type="button"
                      onClick={() => {
                        setDiaSelecionado(celula.dataBR);
                        setDiaAberto(true);
                      }}
                      aria-pressed={selecionado}
                      aria-haspopup="dialog"
                      aria-label={resumoAcessivelDia(
                        celula.dataBR,
                        celula.feriados,
                        celula.compromissos
                      )}
                      className={`flex w-full h-[102px] sm:h-[128px] flex-col overflow-hidden rounded-md border px-1 py-1 sm:px-1.5 text-left align-top transition-colors cursor-pointer ${
                        selecionado
                          ? 'border-blue-600 ring-2 ring-blue-600/40 bg-blue-50 dark:bg-blue-950/50'
                          : celula.hoje
                            ? 'border-blue-400 dark:border-blue-700 bg-blue-50/60 dark:bg-blue-950/40 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      } ${celula.mesAtual ? '' : 'opacity-50'}`}
                    >
                      <span
                        className={`inline-flex shrink-0 items-center justify-center w-6 h-6 rounded-full text-sm font-semibold tabular-nums ${
                          celula.hoje
                            ? 'bg-blue-600 text-white'
                            : fimDeSemana
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {celula.dia}
                      </span>
                      {/* O aria-label do botão já resume o dia inteiro;
                          as etiquetas são só visuais. */}
                      <span
                        aria-hidden="true"
                        className="mt-1 flex w-full min-w-0 flex-col gap-1"
                      >
                        {visiveis.map(etiquetaCelula)}
                        {total > 2 && (
                          <span className="px-1 text-[10px] leading-[13px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                            +{total - 2} mais
                          </span>
                        )}
                        {restantes > 0 && (
                          <span className="hidden px-1 text-[11px] leading-[14px] font-medium text-slate-500 dark:text-slate-400 sm:block">
                            +{restantes} mais
                          </span>
                        )}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300" aria-label="Legenda das etiquetas">
        {(
          [
            ...(['feriado', 'recesso', 'marco', 'condicional'] as TipoData[]).map(
              (tipo) =>
                [
                  `${SELOS_DATA[tipo]} ${BORDAS_DATA[tipo]}`,
                  rotuloTipoData(tipo),
                ] as [string, string]
            ),
            ...TIPOS_COMPROMISSO.map(
              (t) =>
                [
                  `${SELOS_COMPROMISSO[t.tipo]} ${BORDAS_COMPROMISSO[t.tipo]}`,
                  t.rotulo,
                ] as [string, string]
            ),
          ]
        ).map(([cores, rotulo]) => (
          <li key={rotulo} className="inline-flex items-center gap-1.5">
            <span
              className={`w-4 h-2.5 rounded-[3px] border-l-[3px] ${cores}`}
              aria-hidden
            />
            {rotulo}
          </li>
        ))}
      </ul>

      {/* Formulário (fora da janela do dia) */}
      {form && !formNoModal && formulario}

      {/* Lista de compromissos com filtro */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mr-auto">
            Compromissos ({compromissosFiltrados.length}
            {compromissosFiltrados.length !== compromissos.length
              ? ` de ${compromissos.length}`
              : ''}
            )
          </h4>
          <div>
            <label htmlFor="comp-filtro-tipo" className={labelClass}>
              Tipo
            </label>
            <select
              id="comp-filtro-tipo"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className={inputClass}
            >
              <option value="">Todos</option>
              {TIPOS_COMPROMISSO.map((t) => (
                <option key={t.tipo} value={t.tipo}>
                  {t.rotulo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="comp-filtro-turma" className={labelClass}>
              Turma
            </label>
            <select
              id="comp-filtro-turma"
              value={filtroTurma}
              onChange={(e) => setFiltroTurma(e.target.value)}
              className={inputClass}
            >
              <option value="">Todas</option>
              {config.turmas.map((t) => (
                <option key={t.id} value={t.nome}>
                  {t.nome}
                </option>
              ))}
            </select>
          </div>
        </div>
        {compromissosFiltrados.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {compromissos.length === 0
              ? 'Nenhum compromisso cadastrado. Toque num dia do calendário e em “Adicionar compromisso”.'
              : 'Nenhum compromisso com esse filtro.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            {compromissosFiltrados.map((c) => itemCompromisso(c, true))}
          </ul>
        )}
      </div>

      {/* Janela do dia: visualização e edição dos compromissos */}
      {diaAberto && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-black/70 p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharDia();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="janela-dia-titulo"
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-lg sm:rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg"
          >
            <div className="sticky top-0 flex items-start justify-between gap-4 px-4 sm:px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
              <h4
                id="janela-dia-titulo"
                className="text-base font-semibold capitalize text-slate-900 dark:text-slate-100"
              >
                {detalheData}
              </h4>
              <button
                type="button"
                ref={fecharDiaRef}
                onClick={fecharDia}
                className="inline-flex items-center justify-center w-9 h-9 shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md transition-colors cursor-pointer"
                aria-label="Fechar janela do dia"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-5 py-4 space-y-4">
              {form && formNoModal ? (
                formulario
              ) : (
                <>
                  {celulaSelecionada &&
                  celulaSelecionada.feriados.length === 0 &&
                  celulaSelecionada.compromissos.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Nenhum feriado, recesso ou compromisso neste dia.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      {celulaSelecionada?.feriados.map((f) => (
                        <li
                          key={f.id}
                          className="flex items-start gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900"
                        >
                          <span
                            className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${corFeriado(f)}`}
                            aria-hidden
                          />
                          <span className="flex-1 min-w-0 text-sm text-slate-800 dark:text-slate-200">
                            {f.descricao}
                          </span>
                          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {rotuloTipoData(f.tipo)}
                          </span>
                        </li>
                      ))}
                      {celulaSelecionada?.compromissos.map((c) =>
                        itemCompromisso(c, false, true)
                      )}
                    </ul>
                  )}
                  {!canEdit && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Edição bloqueada: você está só visualizando. Desbloqueie
                      para adicionar, editar ou excluir compromissos.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => abrirNovo(diaSelecionado, true)}
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    {canEdit
                      ? 'Adicionar compromisso'
                      : 'Desbloquear para adicionar'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(excluir)}
        title="Excluir compromisso?"
        description={
          excluir
            ? `“${excluir.titulo}” (${excluir.dataBR}, ${horarioCompromisso(excluir)}) será removido do calendário desta escola.`
            : ''
        }
        confirmLabel="Excluir"
        variant="danger"
        onConfirm={() => {
          if (excluir) {
            onUpdateCompromissos(removerCompromisso(compromissos, excluir.id));
          }
          setExcluir(null);
        }}
        onCancel={() => setExcluir(null)}
      />
    </div>
  );
};
