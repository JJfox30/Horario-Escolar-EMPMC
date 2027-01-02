import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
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
  horarioCompromisso,
  isoDeDataBR,
  mesVizinho,
  montarMesCalendario,
  ordenarCompromissos,
  removerCompromisso,
  rotuloTipoCompromisso,
  TIPOS_COMPROMISSO,
  validarCompromisso,
} from '../utils/compromissos';
import { ConfirmModal } from './ConfirmModal';

interface CalendarioEscolarPanelProps {
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  config: EscolaConfig;
  registros: RegistroAula[];
  professores: string[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onUpdateCompromissos: (compromissos: CompromissoItem[]) => void;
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

function corFeriado(f: FeriadoItem): string {
  if (f.tipo === 'marco') return 'bg-blue-500';
  if (f.tipo === 'condicional') return 'bg-amber-500';
  if (f.tipo === 'recesso') return 'bg-orange-500';
  return 'bg-red-500';
}

function rotuloFeriado(f: FeriadoItem): string {
  if (f.tipo === 'marco') return 'Marco';
  if (f.tipo === 'condicional') return 'Condicional';
  if (f.tipo === 'recesso') return 'Recesso';
  return 'Feriado';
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
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Calendário escolar
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Feriados, recessos e compromissos (reuniões, avaliações, conselhos)
            num mês só. Toque num dia para abrir a janela dele. Compromisso
            não cancela aula.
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
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse" aria-label={`Calendário de ${mes.titulo}`}>
          <thead>
            <tr>
              {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => (
                <th
                  key={d}
                  className="px-1 py-1.5 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400"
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
                  const total = celula.feriados.length + celula.compromissos.length;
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
                        aria-label={`${celula.dataBR}${total ? `, ${total} item(ns)` : ''}. Abrir janela do dia`}
                        className={`w-full min-h-[64px] sm:min-h-[84px] rounded-md border px-1.5 py-1 text-left align-top transition-colors cursor-pointer ${
                          selecionado
                            ? 'border-blue-600 ring-2 ring-blue-600/40 bg-blue-50 dark:bg-blue-950/50'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        } ${celula.mesAtual ? '' : 'opacity-40'}`}
                      >
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-sm font-semibold tabular-nums ${
                            celula.hoje
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {celula.dia}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {celula.feriados.map((f) => (
                            <span
                              key={f.id}
                              title={`${rotuloFeriado(f)}: ${f.descricao}`}
                              className={`w-2 h-2 rounded-full ${corFeriado(f)}`}
                            />
                          ))}
                          {celula.compromissos.map((c) => (
                            <span
                              key={c.id}
                              title={`${rotuloTipoCompromisso(c.tipo)}: ${c.titulo}`}
                              className={`w-2 h-2 rounded-full ${CORES_COMPROMISSO[c.tipo]}`}
                            />
                          ))}
                        </span>
                        <span className="mt-1 hidden sm:block space-y-0.5">
                          {celula.feriados.slice(0, 1).map((f) => (
                            <span
                              key={f.id}
                              className="block truncate text-[11px] leading-tight text-slate-600 dark:text-slate-300"
                            >
                              {f.descricao}
                            </span>
                          ))}
                          {celula.compromissos.slice(0, 2).map((c) => (
                            <span
                              key={c.id}
                              className="block truncate text-[11px] leading-tight font-medium text-slate-800 dark:text-slate-200"
                            >
                              {c.inicio ? `${c.inicio} ` : ''}
                              {c.titulo}
                            </span>
                          ))}
                          {total > 3 && (
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              +{total - 3} mais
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
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300" aria-label="Legenda">
        {[
          ['bg-red-500', 'Feriado'],
          ['bg-orange-500', 'Recesso'],
          ['bg-blue-500', 'Marco'],
          ['bg-amber-500', 'Condicional'],
          ...TIPOS_COMPROMISSO.map(
            (t) => [CORES_COMPROMISSO[t.tipo], t.rotulo] as [string, string]
          ),
        ].map(([cor, rotulo]) => (
          <li key={rotulo} className="inline-flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${cor}`} aria-hidden />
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
                            {rotuloFeriado(f)}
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
