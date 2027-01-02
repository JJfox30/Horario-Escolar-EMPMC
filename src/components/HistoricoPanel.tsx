import React, { useState } from 'react';
import { History, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { EscolaSalva } from '../types/schedule';
import {
  formatarDataHora,
  MAX_SNAPSHOTS_POR_ESCOLA,
  MOTIVO_SNAPSHOT_LABEL,
  resumoImpactoRestauracao,
  SnapshotEscola,
} from '../utils/backupHistorico';
import { ConfirmModal } from './ConfirmModal';

interface HistoricoPanelProps {
  snapshots: SnapshotEscola[];
  escolas: EscolaSalva[];
  ativaId: string;
  /** Versão que o botão Desfazer restauraria agora (ou null). */
  desfazerSnapshot: SnapshotEscola | null;
  aviso: string | null;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onManualSnapshot: () => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onUndo: () => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

const smallButtonClass =
  'inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0';

/**
 * Histórico de versões (aba Escola): lista os snapshots automáticos de
 * todas as escolas, com restaurar mediante confirmação de impacto,
 * desfazer a última ação em lote da escola ativa e backup manual.
 */
export const HistoricoPanel: React.FC<HistoricoPanelProps> = ({
  snapshots,
  escolas,
  ativaId,
  desfazerSnapshot,
  aviso,
  canEdit,
  onRequestUnlock,
  onManualSnapshot,
  onRestoreSnapshot,
  onUndo,
  onDeleteSnapshot,
}) => {
  const [pendingRestore, setPendingRestore] =
    useState<SnapshotEscola | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const escolaAtualDe = (snapshot: SnapshotEscola): EscolaSalva | null =>
    escolas.find((e) => e.id === snapshot.escolaId) || null;

  const requireEdit = (): boolean => {
    if (canEdit) return true;
    onRequestUnlock();
    return false;
  };

  const ativa = escolas.find((e) => e.id === ativaId) || null;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
          <History className="w-5 h-5" /> Backup automático e histórico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Antes de aplicar a grade do Gerador, importar horário/backup/
          planilha, aplicar uma troca, salvar configurações removendo
          aulas ou excluir uma escola, a versão atual é guardada aqui
          automaticamente. Ao abrir o sistema, se a escola mudou desde a
          última versão, entra um backup do dia (no máximo um por dia).
          Ficam até {MAX_SNAPSHOTS_POR_ESCOLA} versões por escola neste
          navegador; as mais antigas são apagadas primeiro.
        </p>
      </div>

      {(aviso || message) && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-md border text-sm ${
            aviso
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {aviso || message}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!desfazerSnapshot}
          onClick={() => {
            if (requireEdit()) setConfirmUndo(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          title={
            desfazerSnapshot
              ? `Voltar ${ativa?.config.nomeEscola || 'a escola ativa'} para a versão de ${formatarDataHora(desfazerSnapshot.criadoEm)}`
              : 'Nenhuma ação em lote para desfazer nesta escola'
          }
        >
          <Undo2 className="w-4 h-4" /> Desfazer última ação
        </button>
        <button
          type="button"
          onClick={() => {
            onManualSnapshot();
            setMessage(
              `Backup manual de ${ativa?.config.nomeEscola || 'escola ativa'} ${ativa?.config.anoLetivo || ''} guardado no histórico.`
            );
          }}
          className={smallButtonClass}
        >
          <Save className="w-3.5 h-3.5" /> Guardar backup agora
        </button>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {desfazerSnapshot
            ? `Desfazer volta para: ${formatarDataHora(desfazerSnapshot.criadoEm)} — ${MOTIVO_SNAPSHOT_LABEL[desfazerSnapshot.motivo]}.`
            : 'Nada para desfazer na escola ativa no momento.'}
        </span>
      </div>

      {snapshots.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Nenhuma versão guardada ainda. A primeira entra no backup do dia
          ou antes da próxima ação em lote.
        </p>
      ) : (
        <ul className="space-y-2">
          {snapshots.map((snapshot) => {
            const atual = escolaAtualDe(snapshot);
            const isAtiva = snapshot.escolaId === ativaId;
            return (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50 dark:bg-slate-800/50"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatarDataHora(snapshot.criadoEm)}
                    <span className="font-normal text-slate-600 dark:text-slate-300">
                      {' '}
                      · {snapshot.escolaNome} {snapshot.anoLetivo}
                    </span>
                    {isAtiva && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
                        escola ativa
                      </span>
                    )}
                    {!atual && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 text-[11px] font-semibold">
                        escola excluída
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {MOTIVO_SNAPSHOT_LABEL[snapshot.motivo]} ·{' '}
                    {snapshot.escola.registros.length} aula(s) ·{' '}
                    {snapshot.escola.emails.length} professor(es)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (requireEdit()) setPendingRestore(snapshot);
                  }}
                  className={smallButtonClass}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restaurar
                </button>
                <button
                  type="button"
                  aria-label={`Apagar versão de ${formatarDataHora(snapshot.criadoEm)}`}
                  onClick={() => {
                    if (!requireEdit()) return;
                    onDeleteSnapshot(snapshot.id);
                    setMessage('Versão apagada do histórico.');
                  }}
                  className={smallButtonClass}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={Boolean(pendingRestore)}
        title="Restaurar esta versão?"
        description="Confira o impacto antes de continuar. O histórico não é apagado: o estado atual vira uma nova versão antes da restauração."
        details={
          pendingRestore
            ? resumoImpactoRestauracao(
                escolaAtualDe(pendingRestore),
                pendingRestore
              )
            : []
        }
        confirmLabel="Restaurar versão"
        variant="danger"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          if (!pendingRestore) return;
          const alvo = pendingRestore;
          setPendingRestore(null);
          onRestoreSnapshot(alvo.id);
          setMessage(
            `Versão de ${formatarDataHora(alvo.criadoEm)} restaurada em ${alvo.escolaNome} ${alvo.anoLetivo}.`
          );
        }}
      />
      <ConfirmModal
        open={confirmUndo && Boolean(desfazerSnapshot)}
        title="Desfazer a última ação?"
        description="A escola ativa volta para a versão guardada antes da última ação em lote. Confira o impacto antes de continuar."
        details={
          desfazerSnapshot
            ? resumoImpactoRestauracao(ativa, desfazerSnapshot)
            : []
        }
        confirmLabel="Desfazer"
        variant="danger"
        onCancel={() => setConfirmUndo(false)}
        onConfirm={() => {
          setConfirmUndo(false);
          onUndo();
          setMessage('Última ação desfeita a partir do histórico.');
        }}
      />
    </section>
  );
};
