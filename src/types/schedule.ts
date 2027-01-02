export type TipoRegistro = 'regular' | 'especial' | 'acepate' | 'substituicao';

export interface TurmaConfig {
  id: string;
  nome: string;
}

export interface DiaConfig {
  id: string;
  nome: string;
  label: string;
  diaNum: number; // 0 = domingo ... 6 = sábado
}

export interface HorarioConfig {
  id: string;
  rotulo: string;
  inicio: string; // HH:MM
  fim: string; // HH:MM
}

export interface ClimaLocal {
  cidade: string;
  latitude: number;
  longitude: number;
}

export interface EscolaConfig {
  nomeEscola: string;
  anoLetivo: number;
  turmas: TurmaConfig[];
  dias: DiaConfig[];
  horarios: HorarioConfig[];
  /** Cidade do clima do Modo Quadro (Open-Meteo). Ausente = Belo Horizonte. */
  climaLocal?: ClimaLocal;
}

export interface RegistroAula {
  dia: string;
  horario: string;
  turma: string;
  professor: string;
  salaRef: string;
  tipo: TipoRegistro;
  textoOriginal?: string;
}

export interface DadosHorario {
  registros: RegistroAula[];
  professores: string[];
  turmas: string[];
  dias: string[];
  labels: Record<string, string>;
  horarios: string[];
  salas?: string[];
  cores: Record<string, string>;
  erro?: string;
}

export interface TodayScheduleStatus {
  dateBR: string;
  currentTime: string;
  diaNum: number; // 0 = Sun, 1..5 = Mon..Fri, 6 = Sat
  diaName: string | null;
  diaLabel: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayDesc: string | null;
  horarioAtual: string | null; // matches key in dados.horarios, e.g. '2°'
  faixaAtual: string | null;
  statusTexto: string;
}

export interface FeriadoItem {
  id: string;
  dataBR: string; // dd/MM/yyyy
  descricao: string;
  // marco/condicional aparecem no calendário, mas não cancelam aula no
  // Google Agenda; feriado/recesso (e itens antigos sem tipo) cancelam.
  tipo?: 'feriado' | 'recesso' | 'marco' | 'condicional';
}

export type TipoCompromisso =
  | 'reuniao'
  | 'avaliacao'
  | 'conselho'
  | 'entrega'
  | 'evento'
  | 'outro';

/**
 * Compromisso do calendário escolar (reunião, avaliação, conselho de
 * classe, entrega, evento...). Diferente de feriado/recesso, compromisso
 * NÃO cancela aula: ele só aparece no calendário e no Modo Quadro, com
 * aviso discreto quando bate com aula da turma/professor envolvidos.
 * Sem `inicio`/`fim`, vale o dia inteiro. Vale só para esta escola.
 */
export interface CompromissoItem {
  id: string;
  titulo: string;
  tipo: TipoCompromisso;
  dataBR: string; // dd/MM/yyyy
  inicio?: string; // HH:MM
  fim?: string; // HH:MM
  turma?: string;
  /** Rótulo cadastrado do professor (ex.: "CIE KÊNIA"). */
  professor?: string;
  observacao?: string;
}

export interface EmailEntry {
  nome: string;
  email: string;
}

export interface MateriaEntry {
  id: string;
  nome: string;
  sigla: string;
}

export interface ControleRegistro {
  chaveNormalizada: string;
  nomeOriginal: string;
  email: string;
  dataEnvio: string;
  status: 'OK';
}

export interface DispatchConfig {
  dataInicio: string; // YYYY-MM-DD
  dataFim: string;    // YYYY-MM-DD
  pularJaEnviados: boolean;
  limiteAulasSemanais?: number;
}

/**
 * Indisponibilidade de um professor nesta escola, para o Gerador.
 * `professor` é o rótulo cadastrado (ex.: "CIE KÊNIA"); a identidade é o
 * nome sem a sigla, como no restante do sistema. `slots` guarda chaves
 * "dia|horário" com os nomes da configuração da escola (ex.:
 * "Segunda-feira|1°"). `evitarUltimoHorario` é preferência suave: o
 * gerador tenta, mas nunca quebra uma restrição dura por ela.
 */
export interface IndisponibilidadeProfessor {
  professor: string;
  slots: string[];
  evitarUltimoHorario?: boolean;
}

/**
 * Carga-alvo de uma matéria numa turma, para o Gerador gerar a grade a
 * partir do cadastro (e não da grade atual): aulas por semana, professor
 * responsável (rótulo cadastrado, ex.: "CIE KÊNIA"; vazio = ainda sem
 * professor, sinalizado na validação), pares de aulas geminadas e sala
 * temática quando houver. Vale só para esta escola.
 */
export interface CargaAlvoEntry {
  id: string;
  turma: string;
  /** Sigla da matéria cadastrada (ex.: "MAT"). */
  sigla: string;
  professor: string;
  aulasSemana: number;
  geminadas: number;
  sala: string;
}

export interface EscolaSalva {
  id: string;
  config: EscolaConfig;
  registros: RegistroAula[];
  emails: EmailEntry[];
  materias: MateriaEntry[];
  indisponibilidades: IndisponibilidadeProfessor[];
  cargaAlvo: CargaAlvoEntry[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  controle: Record<string, ControleRegistro>;
  dispatchConfig: DispatchConfig;
  atualizadoEm: string;
}

export interface EscolasState {
  versao: 1;
  ativaId: string;
  escolas: EscolaSalva[];
}

export interface DispatchLogEntry {
  professor: string;
  email: string | null;
  status: 'enviado' | 'pulado' | 'sem_email' | 'erro';
  eventosCriados: number;
  mensagem: string;
}
