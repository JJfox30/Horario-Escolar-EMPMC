import React, { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';

interface PasswordModalProps {
  open: boolean;
  onUnlock: () => void;
  onClose: () => void;
}

const EDIT_PASSWORD = '5555';

export const PasswordModal: React.FC<PasswordModalProps> = ({
  open,
  onUnlock,
  onClose,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPassword('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim() === EDIT_PASSWORD) {
      onUnlock();
      onClose();
    } else {
      setError('Senha incorreta. Tente novamente.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-modal-title"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <h3
              id="password-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Ativar Edição
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            A alteração de aulas, emails, feriados e configurações de envio está protegida. Digite a senha para habilitar o modo de edição.
          </p>

          <div>
            <label
              htmlFor="edit-password-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Senha de edição
            </label>
            <input
              id="edit-password-input"
              type="password"
              inputMode="numeric"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              autoFocus
            />
            {error && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium mt-1.5">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Desbloquear
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
