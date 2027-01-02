import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Link2, Share2 } from 'lucide-react';
import { EscolaConfig, RegistroAula } from '../types/schedule';
import { nomeProfessorNorm } from '../utils/faltaSubstituicao';
import {
  avaliarTamanhoUrl,
  codificarSnapshotLeitura,
  construirUrlLeitura,
  LIMITE_URL_LEITURA,
  montarSnapshotProfessor,
  montarSnapshotTurma,
  TipoLinkLeitura,
} from '../utils/linkSomenteLeitura';
import { capitalize } from '../utils/scheduleParser';

interface CompartilharLinkPanelProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  turmas: string[];
  professores: string[];
}

/**
 * Gera link somente leitura (sem backend) da grade de uma turma ou de
 * um professor da escola ativa. Os dados mínimos vão codificados no
 * hash da URL; nada é enviado a servidor nenhum ao gerar.
 */
export const CompartilharLinkPanel: React.FC<CompartilharLinkPanelProps> = ({
  config,
  registros,
  turmas,
  professores,
}) => {
  const [expandido, setExpandido] = useState(false);
  const [tipo, setTipo] = useState<TipoLinkLeitura>('turma');
  const [alvo, setAlvo] = useState('');
  const [url, setUrl] = useState('');
  const [gerando, setGerando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const professoresValidos = useMemo(
    () => professores.filter((p) => nomeProfessorNorm(p)),
    [professores]
  );
  const opcoes = tipo === 'turma' ? turmas : professoresValidos;
  const tamanho = useMemo(() => (url ? avaliarTamanhoUrl(url) : null), [url]);
  const podeCompartilharNativo =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const limparLink = () => {
    setUrl('');
    setCopiado(false);
    setAviso(null);
  };

  const gerar = async () => {
    if (!alvo || gerando) return;
    setGerando(true);
    setCopiado(false);
    setAviso(null);
    try {
      const snapshot =
        tipo === 'turma'
          ? montarSnapshotTurma({ config, registros, turma: alvo })
          : montarSnapshotProfessor({ config, registros, professor: alvo });
      if (snapshot.celulas.length === 0) {
        setUrl('');
        setAviso(
          tipo === 'turma'
            ? `A turma ${alvo} não tem aula na grade desta escola — nada para compartilhar.`
            : `${capitalize(alvo)} não tem aula na grade desta escola — nada para compartilhar.`
        );
        return;
      }
      const valor = await codificarSnapshotLeitura(snapshot);
      setUrl(construirUrlLeitura(window.location.href, valor));
    } catch {
      setUrl('');
      setAviso('Não foi possível gerar o link agora. Tente de novo.');
    } finally {
      setGerando(false);
    }
  };

  const copiar = async () => {
    if (!url || tamanho?.excede) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
    } catch {
      setAviso(
        'O navegador não deixou copiar automaticamente — selecione o link no campo e copie manualmente.'
      );
    }
  };

  const compartilhar = async () => {
    if (!url || tamanho?.excede) return;
    try {
      await navigator.share({
        title:
          tipo === 'turma'
            ? `Grade da turma ${alvo} (somente leitura)`
            : `Grade de ${capitalize(alvo)} (somente leitura)`,
        text: 'Grade em modo somente leitura (retrato do momento em que o link foi gerado):',
        url,
      });
    } catch {
      // Cancelar o compartilhamento não é erro.
    }
  };

  const botaoTipo = (valor: TipoLinkLeitura, rotulo: string) => (
    <button
      type="button"
      onClick={() => {
        setTipo(valor);
        setAlvo('');
        limparLink();
      }}
      aria-pressed={tipo === valor}
      className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
        tipo === valor
          ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
      }`}
    >
      {rotulo}
    </button>
  );

  return (
    <section
      aria-label="Compartilhar grade por link somente leitura"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4 no-print"
    >
      <button
        type="button"
        onClick={() => setExpandido((v) => !v)}
        aria-expanded={expandido}
        className="flex items-start gap-3 w-full text-left cursor-pointer"
      >
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 shrink-0">
          <Link2 className="w-4.5 h-4.5 text-blue-700 dark:text-blue-300" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Compartilhar por link (somente leitura)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Link da grade de uma turma ou de um professor da escola ativa
            {config.nomeEscola.trim() ? ` (${config.nomeEscola.trim()})` : ''},
            sem precisar de conta nem de servidor: os dados vão dentro do
            próprio link. Quem abre vê só aquela grade — sem edição, sem
            cadastros e sem as outras escolas.
          </p>
        </div>
        <span className="ml-auto shrink-0 text-slate-400 dark:text-slate-500 mt-1">
          {expandido ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expandido && (
        <>

      <div
        role="alert"
        className="px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-1"
      >
        <p>
          <strong>Quem tem o link vê os dados</strong> — não há senha e não
          dá para revogar depois de enviado. Compartilhe só com quem deve
          ver esta grade.
        </p>
        <p>
          O link é um <strong>retrato do momento</strong> em que foi gerado e{' '}
          <strong>não se atualiza sozinho</strong>: mudou a grade, gere um
          link novo e reenvie.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Grade de
          </span>
          <div className="flex gap-2">
            {botaoTipo('turma', 'Turma')}
            {botaoTipo('professor', 'Professor')}
          </div>
        </div>
        <label className="block flex-1 min-w-[12rem] max-w-xl">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tipo === 'turma' ? 'Turma' : 'Professor'}
          </span>
          <select
            value={alvo}
            onChange={(e) => {
              setAlvo(e.target.value);
              limparLink();
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 cursor-pointer"
            aria-label={tipo === 'turma' ? 'Turma do link' : 'Professor do link'}
          >
            <option value="">
              {tipo === 'turma'
                ? 'Selecione a turma...'
                : 'Selecione o professor...'}
            </option>
            {opcoes.map((opcao) => (
              <option key={opcao} value={opcao}>
                {tipo === 'turma' ? opcao : capitalize(opcao)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={gerar}
          disabled={!alvo || gerando}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5" />
          {gerando ? 'Gerando…' : url ? 'Gerar link novo' : 'Gerar link'}
        </button>
      </div>

      {aviso && (
        <p
          role="alert"
          className="px-3.5 py-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-700 dark:text-slate-200"
        >
          {aviso}
        </p>
      )}

      {url && tamanho && (
        <div className="space-y-2">
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Link somente leitura ({tamanho.caracteres.toLocaleString('pt-BR')}{' '}
              caracteres)
            </span>
            <input
              type="text"
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
              aria-label="Link somente leitura gerado"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
            />
          </label>

          {tamanho.excede ? (
            <p
              role="alert"
              className="px-3.5 py-2.5 rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-sm text-red-800 dark:text-red-200"
            >
              Este link passou do limite de{' '}
              {LIMITE_URL_LEITURA.toLocaleString('pt-BR')} caracteres e pode
              ser cortado por aplicativos de mensagem — por isso copiar e
              compartilhar ficam bloqueados. Gere o link de uma turma ou de
              um professor por vez (nomes de sala muito longos também pesam);
              se ainda assim exceder, envie a grade em PDF pela exportação
              da aba Grade.
            </p>
          ) : (
            <>
              {tamanho.longo && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Link longo: confira se ele chegou inteiro ao destinatário
                  (alguns aplicativos cortam links muito grandes).
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copiar}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-md hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  {copiado ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiado ? 'Link copiado' : 'Copiar link'}
                </button>
                {podeCompartilharNativo && (
                  <button
                    type="button"
                    onClick={compartilhar}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Compartilhar…
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
        </>
      )}
    </section>
  );
};
