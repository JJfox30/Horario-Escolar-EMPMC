import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  color?: string;
}

interface MultiSelectDropdownProps {
  id: string;
  label: string;
  allLabel: string;
  options: DropdownOption[];
  selected: string[] | null;
  searchable?: boolean;
  searchPlaceholder?: string;
  onChange: (next: string[] | null) => void;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  id,
  label,
  allLabel,
  options,
  selected,
  searchable = false,
  searchPlaceholder = 'Buscar...',
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isAll = selected === null || selected.length === options.length;
  const activeCount = selected ? selected.length : options.length;

  const buttonText = (() => {
    if (isAll) return allLabel;
    if (activeCount === 0) return 'Nenhum selecionado';
    if (activeCount === 1) {
      const found = options.find((o) => o.value === selected![0]);
      return found ? found.label : selected![0];
    }
    return `${activeCount} selecionados`;
  })();

  const filteredOptions = searchable && query.trim()
    ? options.filter((o) =>
        o.label.toLowerCase().includes(query.toLowerCase()) ||
        o.value.toLowerCase().includes(query.toLowerCase())
      )
    : options;

  const toggleOption = (val: string) => {
    const current = selected ?? options.map((o) => o.value);
    const exists = current.includes(val);
    const next = exists
      ? current.filter((item) => item !== val)
      : [...current, val];
    onChange(next.length === options.length ? null : next);
  };

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <label
        htmlFor={`btn-${id}`}
        className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
      >
        {label}
      </label>
      <button
        id={`btn-${id}`}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-md border bg-white dark:bg-slate-800 text-left transition-colors cursor-pointer ${
          !isAll
            ? 'border-blue-600 dark:border-blue-500 text-blue-700 dark:text-blue-300 font-medium'
            : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-500'
        }`}
      >
        <span className="truncate">{buttonText}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 w-full sm:min-w-[240px] max-w-full sm:max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-40 overflow-hidden">
          {searchable && (
            <div className="p-2 border-b border-slate-100 dark:border-slate-800">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:border-blue-600"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Limpar busca"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-1.5 p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <button
              type="button"
              onClick={() => onChange(null)}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Todos
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-slate-400 dark:hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Nenhum
            </button>
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum item encontrado
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = isAll || (selected ? selected.includes(opt.value) : false);
                return (
                  <label
                    key={opt.value}
                    className="flex items-center gap-2.5 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-slate-800 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOption(opt.value)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 shrink-0 cursor-pointer"
                    />
                    {opt.color && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: opt.color }}
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
