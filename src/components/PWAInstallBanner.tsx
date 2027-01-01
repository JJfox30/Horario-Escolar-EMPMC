import React from 'react';
import { Download, PlusSquare, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { escolaTitulo } from '../utils/escolaConfig';

interface IOSInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export const IOSInstallModal: React.FC<IOSInstallModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-black/70 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden pb-safe">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt={escolaTitulo()}
              className="w-8 h-8 rounded-lg"
            />
            <h3
              id="ios-install-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Instalar {escolaTitulo()}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <p>Para instalar este aplicativo na tela inicial do iPhone ou iPad:</p>
          <ol className="space-y-2.5">
            <li className="flex items-start gap-2.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shrink-0">
                <Share className="w-3.5 h-3.5" />
              </span>
              <span>
                Toque no botão <strong>Compartilhar</strong> na barra do Safari.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shrink-0">
                <PlusSquare className="w-3.5 h-3.5" />
              </span>
              <span>
                Escolha <strong>Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                <Download className="w-3.5 h-3.5" />
              </span>
              <span>
                Confirme em <strong>Adicionar</strong>. O horário ficará disponível mesmo offline.
              </span>
            </li>
          </ol>

          <button
            type="button"
            onClick={onClose}
            className="w-full mt-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
};

interface PWAStatusBannersProps {
  isOnline: boolean;
  updateAvailable: boolean;
  onApplyUpdate: () => void;
}

export const PWAStatusBanners: React.FC<PWAStatusBannersProps> = ({
  isOnline,
  updateAvailable,
  onApplyUpdate,
}) => {
  if (isOnline && !updateAvailable) return null;

  return (
    <div className="mb-3.5 space-y-2 no-print">
      {!isOnline && (
        <div className="px-3.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            <strong>Modo offline:</strong> exibindo os horários salvos neste dispositivo. Sincronização com Google Workspace volta quando a conexão retornar.
          </span>
        </div>
      )}

      {updateAvailable && (
        <div className="px-3.5 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
          <span>Nova versão do aplicativo disponível.</span>
          <button
            type="button"
            onClick={onApplyUpdate}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar agora
          </button>
        </div>
      )}
    </div>
  );
};
