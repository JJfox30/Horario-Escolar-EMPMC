import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Clock,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RegistroAula } from '../types/schedule';
import { capitalize, getLabelDia, normalizar } from '../utils/scheduleParser';
import { ProfessorWorkloadModal } from './ProfessorWorkloadModal';

interface WorkloadStatsPanelProps {
  registros: RegistroAula[];
  coresProf: Record<string, string>;
  isDark?: boolean;
  limiteSobrecarga?: number;
  canEditLimite?: boolean;
  onChangeLimiteSobrecarga?: (limite: number) => void;
  onFilterProfessorInGrid?: (prof: string) => void;
}

interface ProfStat {
  professor: string;
  nomeExibir: string;
  aulas: number;
  horasRelogio: string;
  turmas: string[];
  porDia: string;
  status: 'sobrecarga' | 'atencao' | 'normal';
  corOriginal: string;
}

interface DisciplinaStat {
  disciplina: string;
  sigla: string;
  aulas: number;
  horasRelogio: string;
  percentual: number;
  professoresResumo: string;
  cor: string;
}

const DISCIPLINA_MAP: { prefix: string; nome: string; sigla: string; cor: string }[] = [
  { prefix: 'PORT', nome: 'Português', sigla: 'PORT', cor: '#2563eb' },
  { prefix: 'MAT', nome: 'Matemática', sigla: 'MAT', cor: '#7c3aed' },
  { prefix: 'HIST', nome: 'História', sigla: 'HIST', cor: '#d97706' },
  { prefix: 'GEO', nome: 'Geografia', sigla: 'GEO', cor: '#059669' },
  { prefix: 'CIE', nome: 'Ciências', sigla: 'CIE', cor: '#0891b2' },
  { prefix: 'ARTE QUE CONTA', nome: 'Arte que Conta', sigla: 'ARTE+', cor: '#ec4899' },
  { prefix: 'ARTE', nome: 'Arte', sigla: 'ARTE', cor: '#db2777' },
  { prefix: 'EF', nome: 'Ed. Física', sigla: 'EF', cor: '#ea580c' },
  { prefix: 'ING', nome: 'Inglês', sigla: 'ING', cor: '#4f46e5' },
  { prefix: 'CULTURA', nome: 'Cultura Hip-Hop', sigla: 'HIP-HOP', cor: '#9333ea' },
  { prefix: 'VIVENCIA', nome: 'Vivência', sigla: 'VIVÊNCIA', cor: '#64748b' },
  { prefix: 'CONEXAO', nome: 'Conexão', sigla: 'CONEXÃO', cor: '#0ea5e9' },
  { prefix: 'PRE-MEDIO', nome: 'Pré-Médio', sigla: 'PRÉ-MÉD', cor: '#14b8a6' },
  { prefix: 'GC', nome: 'Grupo Colaborativo (GC)', sigla: 'GC', cor: '#8b5cf6' },
  { prefix: 'MU', nome: 'Tutoria / Mediação (MU)', sigla: 'MU', cor: '#f43f5e' },
  { prefix: 'IC', nome: 'Iniciação Científica (IC)', sigla: 'IC', cor: '#10b981' },
  { prefix: 'CLUBE', nome: 'Clubes', sigla: 'CLUBE', cor: '#f59e0b' },
];

function formatHorasAula(aulas: number): string {
  const totalMin = aulas * 50;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function resolveDisciplina(r: RegistroAula): { nome: string; sigla: string; cor: string } {
  const norm = normalizar(r.professor);
  for (const item of DISCIPLINA_MAP) {
    if (
      norm === item.prefix ||
      norm.startsWith(`${item.prefix} `) ||
      norm.startsWith(`${item.prefix}-`) ||
      norm.startsWith(`${item.prefix},`)
    ) {
      return { nome: item.nome, sigla: item.sigla, cor: item.cor };
    }
  }
  if (r.tipo === 'especial') {
    return { nome: 'Atividades Especiais', sigla: 'ESPEC', cor: '#64748b' };
  }
  const firstToken = norm.split(/\s+/)[0] || 'OUTROS';
  return { nome: capitalize(firstToken), sigla: firstToken, cor: '#6366f1' };
}

export const WorkloadStatsPanel: React.FC<WorkloadStatsPanelProps> = ({
  registros,
  coresProf,
  isDark = false,
  limiteSobrecarga: controlledLimite,
  canEditLimite = true,
  onChangeLimiteSobrecarga,
  onFilterProfessorInGrid,
}) => {
  const [localLimite, setLocalLimite] = useState<number>(15);
  const limiteSobrecarga = controlledLimite ?? localLimite;
  const updateLimite = (val: number) => {
    const clamped = Math.max(5, Math.min(40, val));
    if (onChangeLimiteSobrecarga) {
      onChangeLimiteSobrecarga(clamped);
    } else {
      setLocalLimite(clamped);
    }
  };
  const [incluirEspeciaisDisciplina, setIncluirEspeciaisDisciplina] = useState<boolean>(false);
  const [selectedProf, setSelectedProf] = useState<string | null>(null);

  const stats = useMemo(() => {
    const profAcc: Record<
      string,
      {
        professor: string;
        aulas: number;
        turmas: Set<string>;
        dias: Record<string, number>;
      }
    > = {};

    const discAcc: Record<
      string,
      {
        disciplina: string;
        sigla: string;
        cor: string;
        aulas: number;
        profs: Record<string, number>;
      }
    > = {};

    let totalAulasRegulares = 0;
    let totalAulasGeral = 0;

    registros.forEach((r) => {
      totalAulasGeral++;

      if (r.tipo === 'regular') {
        totalAulasRegulares++;
        const key = r.professor;
        if (!profAcc[key]) {
          profAcc[key] = {
            professor: key,
            aulas: 0,
            turmas: new Set(),
            dias: {},
          };
        }
        profAcc[key].aulas++;
        profAcc[key].turmas.add(r.turma);
        const diaLabel = getLabelDia(r.dia).slice(0, 3);
        profAcc[key].dias[diaLabel] = (profAcc[key].dias[diaLabel] || 0) + 1;
      }

      if (incluirEspeciaisDisciplina || r.tipo === 'regular') {
        const disc = resolveDisciplina(r);
        if (!discAcc[disc.nome]) {
          discAcc[disc.nome] = {
            disciplina: disc.nome,
            sigla: disc.sigla,
            cor: disc.cor,
            aulas: 0,
            profs: {},
          };
        }
        discAcc[disc.nome].aulas++;
        const pLabel = capitalize(r.professor);
        discAcc[disc.nome].profs[pLabel] = (discAcc[disc.nome].profs[pLabel] || 0) + 1;
      }
    });

    const profList: ProfStat[] = Object.values(profAcc)
      .map((item) => {
        const status: ProfStat['status'] =
          item.aulas > limiteSobrecarga
            ? 'sobrecarga'
            : item.aulas >= Math.max(1, limiteSobrecarga - 1)
            ? 'atencao'
            : 'normal';
        const diaOrder = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'];
        const porDia = diaOrder
          .filter((d) => item.dias[d])
          .map((d) => `${d}: ${item.dias[d]}`)
          .join(' · ');

        return {
          professor: item.professor,
          nomeExibir: capitalize(item.professor),
          aulas: item.aulas,
          horasRelogio: formatHorasAula(item.aulas),
          turmas: Array.from(item.turmas).sort(),
          porDia,
          status,
          corOriginal: coresProf[item.professor] || '#2563eb',
        };
      })
      .sort((a, b) => b.aulas - a.aulas || a.nomeExibir.localeCompare(b.nomeExibir));

    const totalBaseDisc = Object.values(discAcc).reduce((s, d) => s + d.aulas, 0) || 1;
    const discList: DisciplinaStat[] = Object.values(discAcc)
      .map((d) => {
        const profsResumo = Object.entries(d.profs)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([nome, qtd]) => `${nome} (${qtd})`)
          .join(', ');
        return {
          disciplina: d.disciplina,
          sigla: d.sigla,
          aulas: d.aulas,
          horasRelogio: formatHorasAula(d.aulas),
          percentual: Math.round((d.aulas / totalBaseDisc) * 1000) / 10,
          professoresResumo: profsResumo,
          cor: d.cor,
        };
      })
      .sort((a, b) => b.aulas - a.aulas);

    const mediaProfs =
      profList.length > 0
        ? Math.round((totalAulasRegulares / profList.length) * 10) / 10
        : 0;

    const sobrecarregados = profList.filter((p) => p.status === 'sobrecarga');
    const maiorCarga = profList[0] || null;

    return {
      profList,
      discList,
      totalAulasRegulares,
      totalAulasGeral,
      mediaProfs,
      sobrecarregados,
      maiorCarga,
    };
  }, [registros, coresProf, limiteSobrecarga, incluirEspeciaisDisciplina]);

  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const profChartHeight = Math.max(320, stats.profList.length * 32 + 40);
  const discChartHeight = Math.max(300, stats.discList.length * 32 + 40);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
      {/* Header + Overload Threshold Control */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Painel Estatístico de Carga Horária Semanal
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Distribuição de horas-aula (50 min/aula) por professor e por disciplina para identificar sobrecargas na grade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5">
            <label
              htmlFor="resumo-professor-select"
              className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              Resumo por professor:
            </label>
            <select
              id="resumo-professor-select"
              value=""
              onChange={(e) => {
                if (e.target.value) setSelectedProf(e.target.value);
              }}
              className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">Selecionar professor...</option>
              {[...stats.profList]
                .sort((a, b) => a.nomeExibir.localeCompare(b.nomeExibir))
                .map((p) => (
                  <option key={p.professor} value={p.professor}>
                    {p.nomeExibir} ({p.aulas} aulas)
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5">
            <label
              htmlFor="limite-sobrecarga"
              className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              Limite (aulas/sem):
            </label>
            <input
              id="limite-sobrecarga"
              type="number"
              min={5}
              max={40}
              disabled={!canEditLimite}
              value={limiteSobrecarga}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!isNaN(v)) updateLimite(v);
              }}
              className="w-16 px-2 py-1 text-xs font-mono font-semibold text-center border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Horas-aula regulares
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.totalAulasRegulares} aulas
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            ≈ {formatHorasAula(stats.totalAulasRegulares)} em sala ({stats.totalAulasGeral} totais c/ especiais)
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Média por professor
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.mediaProfs} aulas
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Entre {stats.profList.length} docentes/componentes
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <BookOpen className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            Maior carga semanal
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1 truncate">
            {stats.maiorCarga ? `${stats.maiorCarga.aulas} aulas` : '—'}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate font-medium">
            {stats.maiorCarga ? stats.maiorCarga.nomeExibir : 'Sem registros'}
          </div>
        </div>

        <div
          className={`p-3.5 rounded-lg border ${
            stats.sobrecarregados.length > 0
              ? 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30'
              : 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25'
          }`}
        >
          <div
            className={`flex items-center gap-1.5 text-xs font-medium ${
              stats.sobrecarregados.length > 0
                ? 'text-red-700 dark:text-red-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Acima de {limiteSobrecarga} aulas/sem
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              stats.sobrecarregados.length > 0
                ? 'text-red-700 dark:text-red-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {stats.sobrecarregados.length}{' '}
            {stats.sobrecarregados.length === 1 ? 'professor' : 'professores'}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
            {stats.sobrecarregados.length > 0
              ? stats.sobrecarregados.map((p) => p.nomeExibir).join(', ')
              : 'Nenhuma sobrecarga detectada'}
          </div>
        </div>
      </div>

      {/* Overload Warning Strip */}
      {stats.sobrecarregados.length > 0 && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/35 space-y-2">
          <div className="text-xs font-semibold text-red-800 dark:text-red-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Sobrecarga identificada (acima de {limiteSobrecarga} aulas semanais):
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {stats.sobrecarregados.map((p) => (
              <button
                key={p.professor}
                type="button"
                onClick={() => setSelectedProf(p.professor)}
                className="px-3 py-2 rounded bg-white/90 dark:bg-slate-900/90 border border-red-200 dark:border-red-800/70 hover:border-red-400 dark:hover:border-red-600 text-xs flex flex-col gap-0.5 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {p.nomeExibir}
                  </span>
                  <span className="font-mono font-bold text-red-700 dark:text-red-400">
                    {p.aulas} aulas ({p.horasRelogio}) · +{p.aulas - limiteSobrecarga} acima
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Turmas: {p.turmas.join(', ')} | {p.porDia}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 1: Horas-aula por Professor */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/40 dark:bg-slate-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Horas-Aula por Professor
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Linha tracejada vermelha indica o limite ({limiteSobrecarga} aulas)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                Sobrecarga
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Atenção
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Normal
              </span>
            </div>
          </div>

          <div style={{ width: '100%', height: profChartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.profList}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  stroke={gridStroke}
                />
                <YAxis
                  type="category"
                  dataKey="nomeExibir"
                  width={126}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  stroke={gridStroke}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const d = payload[0].payload as ProfStat;
                    return (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg px-3 py-2 text-xs space-y-1 max-w-[260px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {d.nomeExibir}
                        </div>
                        <div className="font-mono text-slate-700 dark:text-slate-300">
                          {d.aulas} aulas/semana ({d.horasRelogio})
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Turmas: {d.turmas.join(', ')}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {d.porDia}
                        </div>
                        {d.status === 'sobrecarga' ? (
                          <div className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                            Sobrecarga (+{d.aulas - limiteSobrecarga} acima do limite)
                          </div>
                        ) : d.status === 'atencao' ? (
                          <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            Próximo ao limite ({limiteSobrecarga} aulas)
                          </div>
                        ) : (
                          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            Carga regular dentro do limite
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  x={stats.mediaProfs}
                  stroke={isDark ? '#94a3b8' : '#64748b'}
                  strokeDasharray="3 3"
                  label={{
                    value: `Média (${stats.mediaProfs})`,
                    position: 'top',
                    fill: axisTickColor,
                    fontSize: 10,
                  }}
                />
                <ReferenceLine
                  x={limiteSobrecarga}
                  stroke="#ef4444"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                />
                <Bar
                  dataKey="aulas"
                  radius={[0, 4, 4, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                  onClick={(barData) => {
                    const prof = (barData as { professor?: string } | undefined)?.professor;
                    if (prof) setSelectedProf(prof);
                  }}
                >
                  {stats.profList.map((entry) => {
                    const fill =
                      entry.status === 'sobrecarga'
                        ? '#dc2626'
                        : entry.status === 'atencao'
                        ? '#f59e0b'
                        : '#2563eb';
                    return <Cell key={entry.professor} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Distribuição por Disciplina */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/40 dark:bg-slate-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Distribuição por Disciplina
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Total de aulas semanais agrupadas por componente curricular
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={incluirEspeciaisDisciplina}
                onChange={(e) => setIncluirEspeciaisDisciplina(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Incluir atividades especiais
            </label>
          </div>

          <div style={{ width: '100%', height: discChartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.discList}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  stroke={gridStroke}
                />
                <YAxis
                  type="category"
                  dataKey="disciplina"
                  width={142}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  stroke={gridStroke}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const d = payload[0].payload as DisciplinaStat;
                    return (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg px-3 py-2 text-xs space-y-1 max-w-[270px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {d.disciplina}
                        </div>
                        <div className="font-mono text-slate-700 dark:text-slate-300">
                          {d.aulas} aulas/semana ({d.horasRelogio}) · {d.percentual}%
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Docentes: {d.professoresResumo}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="aulas" radius={[0, 4, 4, 0]} maxBarSize={22}>
                  {stats.discList.map((entry) => (
                    <Cell key={entry.disciplina} fill={entry.cor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <ProfessorWorkloadModal
        professor={selectedProf}
        registros={registros}
        corProf={selectedProf ? coresProf[selectedProf] : undefined}
        limiteAulas={limiteSobrecarga}
        onClose={() => setSelectedProf(null)}
        onFilterInGrid={onFilterProfessorInGrid}
      />
    </section>
  );
};
