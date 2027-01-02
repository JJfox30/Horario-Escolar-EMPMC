import React, { useEffect, useState } from 'react';
import {
  CalendarOff,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  CompromissoItem,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
} from '../types/schedule';
import { parseDataBR } from '../utils/scheduleParser';
import { isDataSemAula } from '../utils/calendarioEscolar2027';
import {
  buscarFeriadosNacionais,
  FeriadoNacional,
  ItemPreviaFeriados,
  montarPreviaFeriados,
} from '../utils/feriadosBrasilApi';
import { ConfirmModal } from './ConfirmModal';
import { CalendarioEscolarPanel } from './CalendarioEscolarPanel';
import { MesReferencia } from '../utils/impressao';

interface HolidaysViewProps {
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  config: EscolaConfig;
  registros: RegistroAula[];
  professores: string[];
  /** Ano letivo da escola ativa: ano padrão da importação de feriados. */
  anoLetivo: number;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onAddFeriado: (
    dataBR: string,
    descricao: string,
    tipo: NonNullable<FeriadoItem['tipo']>
  ) => void;
  onImportFeriados: (selecionados: FeriadoNacional[]) => void;
  onRemoveFeriado: (id: string) => void;
  onRestoreDefaults: () => void;
  onUpdateCompromissos: (compromissos: CompromissoItem[]) => void;
  onImprimirCalendario: (meses: MesReferencia[], ocultarDomingo: boolean) => void;
}

export const HolidaysView: React.FC<HolidaysViewProps> = ({
  feriados,
  compromissos,
  config,
  registros,
  professores,
  anoLetivo,
  canEdit,
  onRequestUnlock,
  onAddFeriado,
  onImportFeriados,
  onRemoveFeriado,
  onRestoreDefaults,
  onUpdateCompromissos,
  onImprimirCalendario,
}) => {
  const [dateInput, setDateInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [tipoInput, setTipoInput] =
    useState<NonNullable<FeriadoItem['tipo']>>('recesso');
  const [error, setError] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [anoImportacao, setAnoImportacao] = useState(anoLetivo);
  const [buscandoFeriados, setBuscandoFeriados] = useState(false);
  const [previaFeriados, setPreviaFeriados] =
    useState<ItemPreviaFeriados[] | null>(null);
  const [selecionadosImportacao, setSelecionadosImportacao] =
    useState<Set<string>>(new Set());
  const [erroImportacao, setErroImportacao] = useState('');
  const [sucessoImportacao, setSucessoImportacao] = useState('');

  useEffect(() => {
    setAnoImportacao(anoLetivo);
    setPreviaFeriados(null);
    setErroImportacao('');
    setSucessoImportacao('');
  }, [anoLetivo]);

  const handleBuscarFeriados = async () => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
    setErroImportacao('');
    setSucessoImportacao('');
    setPreviaFeriados(null);
    setBuscandoFeriados(true);
    try {
      const encontrados = await buscarFeriadosNacionais(anoImportacao);
      if (encontrados.length === 0) {
        setErroImportacao(
          `A BrasilAPI não retornou feriados nacionais para ${anoImportacao}. Nada foi alterado.`
        );
        return;
      }
      const previa = montarPreviaFeriados(feriados, encontrados);
      setPreviaFeriados(previa);
      setSelecionadosImportacao(
        new Set(
          previa
            .filter((item) => item.selecionadoPadrao)
            .map((item) => item.feriado.dataBR)
        )
      );
    } catch (err) {
      setErroImportacao(
        err instanceof Error
          ? err.message
          : 'Não foi possível buscar os feriados. Nada foi alterado.'
      );
    } finally {
      setBuscandoFeriados(false);
    }
  };

  const toggleSelecionadoImportacao = (dataBR: string) => {
    setSelecionadosImportacao((prev) => {
      const next = new Set(prev);
      if (next.has(dataBR)) next.delete(dataBR);
      else next.add(dataBR);
      return next;
    });
  };

  const handleImportarFeriados = () => {
    if (!previaFeriados) return;
    const selecionados = previaFeriados
      .filter((item) => selecionadosImportacao.has(item.feriado.dataBR))
      .map((item) => item.feriado);
    if (selecionados.length === 0) return;
    const novos = previaFeriados.filter(
      (item) =>
        item.situacao === 'novo' &&
        selecionadosImportacao.has(item.feriado.dataBR)
    ).length;
    const mesclados = selecionados.length - novos;
    onImportFeriados(selecionados);
    setPreviaFeriados(null);
    setSelecionadosImportacao(new Set());
    setSucessoImportacao(
      `Importação concluída: ${novos} feriado(s) novo(s) adicionado(s)` +
        (mesclados > 0
          ? ` e ${mesclados} descrição(ões) mesclada(s) em data(s) já cadastrada(s).`
          : '.')
    );
  };

  const sorted = [...feriados].sort((a, b) => {
    const da = parseDataBR(a.dataBR)?.getTime() || 0;
    const db = parseDataBR(b.dataBR)?.getTime() || 0;
    return da - db;
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!dateInput || !descInput.trim()) {
      setError('Informe a data e a descrição do feriado.');
      return;
    }
    const [y, m, d] = dateInput.split('-');
    const dataBR = `${d}/${m}/${y}`;
    if (feriados.some((f) => f.dataBR === dataBR)) {
      setError('Esta data já está cadastrada na lista de feriados.');
      return;
    }
    onAddFeriado(dataBR, descInput.trim(), tipoInput);
    setDateInput('');
    setDescInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Calendário escolar — feriados, recessos, marcos e compromissos
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {feriados.length} datas cadastradas · {compromissos.length} compromisso(s) · {feriados.filter(isDataSemAula).length} sem aula são descontadas no Google Agenda; marcos, datas condicionais e compromissos só aparecem no calendário
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setConfirmRestore(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restaurar padrão 2026–2027
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequestUnlock}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Desbloquear para editar
          </button>
        )}
      </div>

      <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg px-4 py-3 text-sm text-blue-900 dark:text-blue-200">
        <strong>Calendário 2027 (SMED/BH):</strong> ano letivo de 11/02 a
        21/12/2027, com recessos e férias coletivas já cadastrados. A
        orientação prevê 7 sábados letivos (3 para assembleias), mas ainda
        não informa as datas; quando a escola divulgar, cadastre cada sábado
        aqui e na grade.
      </div>

      <CalendarioEscolarPanel
        feriados={feriados}
        compromissos={compromissos}
        config={config}
        registros={registros}
        professores={professores}
        canEdit={canEdit}
        onRequestUnlock={onRequestUnlock}
        onUpdateCompromissos={onUpdateCompromissos}
        onImprimirCalendario={onImprimirCalendario}
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-end gap-3 sm:gap-4">
          <div className="w-full sm:flex-1 sm:min-w-[240px]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Feriados nacionais automáticos
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Busca os feriados nacionais do ano na BrasilAPI (gratuita, sem
              cadastro). Você confere a prévia antes: só entra o que estiver
              marcado, sem duplicar e sem apagar nada.
            </p>
          </div>
          <div>
            <label
              htmlFor="feriados-ano"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Ano
            </label>
            <input
              id="feriados-ano"
              type="number"
              min={2000}
              max={2100}
              value={anoImportacao}
              onChange={(e) => setAnoImportacao(Number(e.target.value))}
              disabled={buscandoFeriados}
              className="w-28 px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>
          <button
            type="button"
            onClick={handleBuscarFeriados}
            disabled={buscandoFeriados}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            {buscandoFeriados ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {buscandoFeriados
              ? 'Buscando feriados…'
              : canEdit
                ? 'Importar feriados nacionais'
                : 'Desbloquear para importar'}
          </button>
        </div>

        <div aria-live="polite" className="space-y-3">
          {erroImportacao && (
            <p className="text-sm font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-md px-3 py-2">
              {erroImportacao}
            </p>
          )}
          {sucessoImportacao && (
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3 py-2">
              {sucessoImportacao}
            </p>
          )}
        </div>

        {previaFeriados && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              Prévia de {anoImportacao}: {previaFeriados.length} feriado(s)
              encontrado(s) ·{' '}
              {previaFeriados.filter((i) => i.situacao === 'novo').length}{' '}
              novo(s) ·{' '}
              {
                previaFeriados.filter((i) => i.situacao !== 'novo').length
              }{' '}
              já em data cadastrada. Data já cadastrada vem desmarcada; se
              marcar, a descrição do feriado é juntada à existente, sem
              sobrescrever.
            </p>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              {previaFeriados.map((item) => {
                const marcado = selecionadosImportacao.has(
                  item.feriado.dataBR
                );
                return (
                  <li
                    key={item.feriado.dataBR}
                    className="flex items-start gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() =>
                        toggleSelecionadoImportacao(item.feriado.dataBR)
                      }
                      aria-label={`Importar ${item.feriado.nome} em ${item.feriado.dataBR}`}
                      className="mt-1 w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                    />
                    <span className="font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {item.feriado.dataBR}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-slate-800 dark:text-slate-200">
                        {item.feriado.nome}
                      </span>
                      {item.existente && (
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Já cadastrado nesta data: {item.existente.descricao}
                          {item.existente.tipo
                            ? ` (${item.existente.tipo})`
                            : ''}
                        </span>
                      )}
                    </span>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${
                        item.situacao === 'novo'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : item.situacao === 'ja-cadastrado'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.situacao === 'novo'
                        ? 'Novo'
                        : item.situacao === 'ja-cadastrado'
                          ? 'Já cadastrado'
                          : 'Mesma data'}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleImportarFeriados}
                disabled={selecionadosImportacao.size === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Importar selecionados ({selecionadosImportacao.size})
              </button>
              <button
                type="button"
                onClick={() => setPreviaFeriados(null)}
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {canEdit && (
        <form
          onSubmit={handleAdd}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 flex flex-wrap items-end gap-3 sm:gap-4"
        >
          <div className="w-full sm:w-auto">
            <label
              htmlFor="feriado-data"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Data do Feriado
            </label>
            <input
              id="feriado-data"
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="w-full sm:flex-1 sm:min-w-[220px]">
            <label
              htmlFor="feriado-desc"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Descrição
            </label>
            <input
              id="feriado-desc"
              type="text"
              value={descInput}
              onChange={(e) => setDescInput(e.target.value)}
              placeholder="Ex: Recesso Escolar / Ponto Facultativo"
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="w-full sm:w-auto">
            <label
              htmlFor="feriado-tipo"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Tipo
            </label>
            <select
              id="feriado-tipo"
              value={tipoInput}
              onChange={(e) =>
                setTipoInput(e.target.value as NonNullable<FeriadoItem['tipo']>)
              }
              className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
            >
              <option value="recesso">Recesso (sem aula)</option>
              <option value="feriado">Feriado (sem aula)</option>
              <option value="marco">Marco (com aula)</option>
              <option value="condicional">Condicional (conferir)</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Adicionar data
          </button>
          {error && (
            <p className="w-full text-xs text-red-600 dark:text-red-400 font-medium">
              {error}
            </p>
          )}
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarOff className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nenhum feriado cadastrado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="px-3.5 sm:px-4 py-3 whitespace-nowrap">Data</th>
                  <th className="px-3.5 sm:px-4 py-3 whitespace-nowrap">Dia da Semana</th>
                  <th className="px-3.5 sm:px-4 py-3">Descrição</th>
                  <th className="px-3.5 sm:px-4 py-3 whitespace-nowrap">Tipo</th>
                  {canEdit && <th className="px-3.5 sm:px-4 py-3 text-right w-20">Remover</th>}
                </tr>
              </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sorted.map((f) => {
                const dt = parseDataBR(f.dataBR);
                const weekday = dt
                  ? dt.toLocaleDateString('pt-BR', { weekday: 'long' })
                  : '—';
                return (
                  <tr
                    key={f.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                      {f.dataBR}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 capitalize">
                      {weekday}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                      {f.descricao}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                          isDataSemAula(f)
                            ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                            : f.tipo === 'condicional'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {f.tipo === 'marco'
                          ? 'Marco'
                          : f.tipo === 'condicional'
                            ? 'Condicional'
                            : f.tipo === 'recesso'
                              ? 'Recesso'
                              : 'Feriado'}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveFeriado(f.id)}
                          className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors cursor-pointer"
                          aria-label={`Remover ${f.descricao}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmRestore}
        title="Restaurar calendário padrão?"
        description="Isso substituirá sua lista atual pelo calendário padrão de 2026–2027, incluindo feriados, recessos e marcos de 2027 da orientação da SMED/BH."
        confirmLabel="Restaurar Padrão"
        onConfirm={() => {
          onRestoreDefaults();
          setConfirmRestore(false);
        }}
        onCancel={() => setConfirmRestore(false)}
      />
    </div>
  );
};
