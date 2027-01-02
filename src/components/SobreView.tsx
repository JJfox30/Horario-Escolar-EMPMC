import { useMemo, useState } from 'react';
import { ChevronDown, History, Info, Search } from 'lucide-react';
import {
  filtrarGuia,
  TIMELINE_ATUALIZACOES,
} from '../data/sobreConteudo';

/**
 * Aba Sobre: o que é o app, guia de funcionamento por área (seções
 * recolhíveis com busca) e timeline de atualizações. Conteúdo em
 * src/data/sobreConteudo.ts — para atualizar, edite só aquele arquivo.
 */
export function SobreView() {
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState<Record<string, boolean>>({
    grade: true,
  });

  const secoes = useMemo(() => filtrarGuia(busca), [busca]);
  const buscando = busca.trim().length > 0;

  const alternar = (id: string) =>
    setAbertas((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-6 space-y-3">
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
          <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Sobre o Horário Escolar
        </h2>
        <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          Um sistema para montar, conferir e compartilhar a grade de horários
          da escola — feito para professores e coordenação. Ele é genérico:
          serve para qualquer escola e ano letivo, e guarda várias escolas
          salvas no mesmo aparelho, cada uma com sua grade, professores,
          matérias e calendário.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Os dados ficam salvos neste aparelho/navegador. A edição é
          protegida por senha (cadeado), e ações importantes guardam uma
          cópia automática para desfazer depois.
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 px-1">
          Guia de funcionamento
        </h3>
        <label className="relative block">
          <span className="sr-only">Buscar no guia</span>
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar no guia (ex.: troca, falta, PDF, backup…)"
            className="w-full pl-9 pr-3 py-2.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>

        {secoes.length === 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            Nada encontrado para “{busca}”. Tente outra palavra, como
            “grade”, “professor” ou “backup”.
          </p>
        )}

        {secoes.map((secao) => {
          const aberta = buscando || Boolean(abertas[secao.id]);
          const painelId = `sobre-guia-${secao.id}`;
          return (
            <div
              key={secao.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={aberta}
                aria-controls={painelId}
                onClick={() => alternar(secao.id)}
                className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <span>
                  <span className="block text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                    {secao.titulo}
                  </span>
                  <span className="block text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {secao.resumo}
                  </span>
                </span>
                <ChevronDown
                  className={`w-5 h-5 shrink-0 text-slate-400 transition-transform ${aberta ? 'rotate-180' : ''}`}
                />
              </button>
              {aberta && (
                <div
                  id={painelId}
                  className="px-4 sm:px-5 pb-4 pt-1 space-y-4 border-t border-slate-100 dark:border-slate-800"
                >
                  {secao.itens.map((item) => (
                    <article key={item.titulo} className="space-y-1.5">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.titulo}
                      </h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.paraQueServe}
                      </p>
                      <ol className="list-decimal pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.passos.map((passo) => (
                          <li key={passo}>{passo}</li>
                        ))}
                      </ol>
                    </article>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="space-y-3">
        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 px-1 inline-flex items-center gap-2">
          <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Atualizações
        </h3>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-6">
          <ol className="relative border-l-2 border-slate-200 dark:border-slate-700 ml-2 space-y-6">
            {TIMELINE_ATUALIZACOES.map((atualizacao) => (
              <li key={atualizacao.data} className="pl-5 relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-blue-600 dark:bg-blue-400 ring-4 ring-white dark:ring-slate-900"
                />
                <p className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400 tabular-nums">
                  {atualizacao.data}
                </p>
                <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {atualizacao.titulo}
                </h4>
                <ul className="list-disc pl-5 mt-1.5 space-y-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {atualizacao.itens.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="text-center text-sm text-slate-500 dark:text-slate-400 space-y-1 pt-2">
        <p>
          Feito por <span className="font-semibold">Professor Jordan Felipe</span>{' '}
          <span aria-hidden="true">🦋</span> 제주
        </p>
        <p>
          <a
            href="https://horario-escolar-empmc.vercel.app/"
            className="text-blue-700 dark:text-blue-400 hover:underline break-all"
          >
            horario-escolar-empmc.vercel.app
          </a>
        </p>
      </footer>
    </div>
  );
}
