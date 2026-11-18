export type TipoRegistro = 'regular' | 'especial' | 'acepate' | 'substituicao';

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
  cores: Record<string, string>;
  erro?: string;
}

export interface FeriadoItem {
  id: string;
  dataBR: string; // dd/MM/yyyy
  descricao: string;
}

export interface EmailEntry {
  nome: string;
  email: string;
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

export interface DispatchLogEntry {
  professor: string;
  email: string | null;
  status: 'enviado' | 'pulado' | 'sem_email' | 'erro';
  eventosCriados: number;
  mensagem: string;
}
