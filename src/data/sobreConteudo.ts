/**
 * Conteúdo da aba Sobre: guia de funcionamento + timeline de atualizações.
 *
 * Para registrar uma nova atualização, basta acrescentar um item no INÍCIO
 * de TIMELINE_ATUALIZACOES (mais recente primeiro), com a data no formato
 * dd/mm/aaaa. Para ajustar o guia, edite GUIA_SECOES — cada seção vira um
 * item recolhível na tela e entra na busca automaticamente.
 */

export interface GuiaItem {
  titulo: string;
  /** Para que serve, em uma frase. */
  paraQueServe: string;
  /** Como usar, em passos curtos. */
  passos: string[];
}

export interface GuiaSecao {
  id: string;
  titulo: string;
  resumo: string;
  itens: GuiaItem[];
}

export interface AtualizacaoTimeline {
  /** Data no formato dd/mm/aaaa. */
  data: string;
  titulo: string;
  itens: string[];
}

export const GUIA_SECOES: GuiaSecao[] = [
  {
    id: 'grade',
    titulo: 'Grade Horária',
    resumo: 'A grade da semana: ver, filtrar, editar e trocar aulas.',
    itens: [
      {
        titulo: 'Ver e filtrar a grade',
        paraQueServe:
          'Mostra as aulas de todas as turmas por dia e horário, com filtros por turma, professor, sala, dia e horário.',
        passos: [
          'Use os filtros no topo para enxergar só o que interessa (ex.: uma turma ou um professor).',
          'No celular a grade vira cartões; no computador, tabela. Dá para alternar a visualização.',
        ],
      },
      {
        titulo: 'Editar uma aula',
        paraQueServe:
          'Altera professor, matéria, sala ou texto de uma célula da grade.',
        passos: [
          'Desbloqueie a edição no cadeado.',
          'Toque na célula, ajuste os campos e salve.',
        ],
      },
      {
        titulo: 'Alerta de conflitos',
        paraQueServe:
          'Avisa na hora se um professor ou uma sala ficou em duas turmas no mesmo horário.',
        passos: [
          'Se houver conflito, um painel aparece no topo da Grade listando dia, horário e turmas.',
          'Toque em “Ver na grade” para destacar as células, ou numa turma para abrir a aula e corrigir.',
          'O alerta só sinaliza: não bloqueia a edição nem corrige sozinho.',
        ],
      },
      {
        titulo: 'Troca assistida de aulas',
        paraQueServe:
          'Troca duas aulas de lugar (ou move para um horário livre) conferindo os conflitos antes.',
        passos: [
          'Desbloqueie a edição e toque em “Trocar aulas”.',
          'Toque na aula de origem e depois na célula de destino.',
          'Confira a prévia: se criar conflito, o botão vira “Trocar mesmo assim”; se resolver, aparece o aviso. Confirme ou cancele.',
        ],
      },
    ],
  },
  {
    id: 'professores',
    titulo: 'Professores',
    resumo: 'Cadastro da equipe, falta/substituição e a semana de cada professor.',
    itens: [
      {
        titulo: 'Cadastrar professores',
        paraQueServe:
          'Mantém a lista de professores da escola, com e-mail opcional — inclusive quem ainda está sem aulas.',
        passos: [
          'Use “Adicionar professor” para um a um, ou “Colar lista de professores” para cadastrar vários de uma vez (nome e e-mail, um por linha).',
          'Professor cadastrado aparece na lista mesmo com 0 aulas.',
        ],
      },
      {
        titulo: 'Editar o registro do professor',
        paraQueServe:
          'Corrige nome, matéria ou e-mail e atualiza a grade junto.',
        passos: [
          'Toque em “Editar” no professor.',
          'Ao renomear, todas as aulas dele na grade acompanham o novo nome.',
        ],
      },
      {
        titulo: 'Falta e substituição',
        paraQueServe:
          'Quando um professor falta, mostra as aulas dele no dia e quem está livre para cobrir cada horário.',
        passos: [
          'Escolha o professor e o dia da falta.',
          'Veja, horário a horário, os professores livres e a sugestão de cobertura.',
          'É só uma simulação: a grade não é alterada.',
        ],
      },
      {
        titulo: 'Grade semanal do professor',
        paraQueServe:
          'Mostra a semana de um professor: aulas, janelas, dias trabalhados e carga total.',
        passos: [
          'Selecione o professor na aba Professores.',
          'Janelas aparecem destacadas para facilitar ajustes.',
        ],
      },
    ],
  },
  {
    id: 'materias',
    titulo: 'Matérias',
    resumo: 'Cadastro das disciplinas de cada escola.',
    itens: [
      {
        titulo: 'Cadastrar matérias',
        paraQueServe:
          'Cada escola tem suas matérias (nome e sigla, ex.: Matemática / MAT), usadas no cadastro de professores e na edição das células.',
        passos: [
          'Adicione uma a uma ou cole uma lista de matérias.',
          'Editar a sigla atualiza as aulas que usam aquela matéria.',
          'Remover uma matéria do cadastro não apaga as aulas existentes.',
        ],
      },
    ],
  },
  {
    id: 'gerador',
    titulo: 'Gerador automático',
    resumo: 'Monta uma proposta de grade sem conflitos, sem apagar a atual.',
    itens: [
      {
        titulo: 'Gerar uma prévia',
        paraQueServe:
          'Cria uma grade nova a partir dos dados já cadastrados, respeitando blocos fixos (vivência, clubes etc.) e evitando professor ou sala em duas turmas.',
        passos: [
          'Escolha a origem da carga: a grade atual ou a carga-alvo cadastrada.',
          'Toque em “Gerar prévia”. Trocar a semente gera outra proposta.',
          'A prévia não muda nada até você aplicar.',
        ],
      },
      {
        titulo: 'Carga-alvo',
        paraQueServe:
          'Define quantas aulas por semana cada matéria tem em cada turma — ideal para montar o ano do zero.',
        passos: [
          'Cadastre as aulas/semana por matéria × turma (dá para importar da grade atual).',
          'Inconsistências, como soma maior que os horários disponíveis, são sinalizadas.',
        ],
      },
      {
        titulo: 'Indisponibilidade do professor',
        paraQueServe:
          'Marca dias e horários em que um professor não pode dar aula; o Gerador respeita como regra.',
        passos: [
          'Marque as indisponibilidades por professor na aba Gerador.',
          'Se um bloco fixo cair num horário indisponível, o sistema sinaliza e não deixa aplicar sem resolver.',
        ],
      },
      {
        titulo: 'Comparar e aplicar',
        paraQueServe:
          'Mostra o que muda entre a prévia e a grade atual antes de substituir.',
        passos: [
          'Confira quantas aulas mudam de lugar, por professor e por turma, e os conflitos antes/depois.',
          'Para aplicar: desbloqueie a edição, toque em “Aplicar esta grade” e confirme. A versão anterior fica guardada no histórico.',
        ],
      },
    ],
  },
  {
    id: 'calendario',
    titulo: 'Calendário',
    resumo: 'Calendário mensal com feriados, recessos, marcos e compromissos.',
    itens: [
      {
        titulo: 'Tipos de data',
        paraQueServe:
          'Organiza o ano: feriado e recesso cancelam aulas; marco (início/fim do ano letivo) só aparece; condicional aguarda confirmação da escola.',
        passos: [
          'Adicione datas escolhendo o tipo: Feriado, Recesso, Marco ou Condicional.',
          'O calendário 2027 da SMED/BH já vem cadastrado, incluindo o aviso dos sábados letivos (datas ainda não divulgadas).',
        ],
      },
      {
        titulo: 'Calendário mensal e compromissos',
        paraQueServe:
          'Mostra o mês inteiro com feriados, recessos, marcos e compromissos da escola (reunião, avaliação, conselho de classe, entrega, evento). Compromisso não cancela aula: ele só aparece no calendário e no Modo Quadro.',
        passos: [
          'Cada dia mostra etiquetas coloridas com horário e título do compromisso (feriado/recesso/marco aparece discreto no topo). Cabem duas etiquetas no celular e três no computador; o restante vira “+N mais”.',
          'Navegue pelos meses com as setas ou volte para “Hoje”; toque num dia para abrir a janela dele, com feriados, recessos e compromissos do dia.',
          'Na janela do dia, com a edição desbloqueada, toque em “Adicionar compromisso” e informe título, tipo, data e, se quiser, horário, turma, professor e observação. Sem horário, vale o dia inteiro. Com a edição bloqueada, a janela é só de visualização.',
          'Se a turma ou o professor tiver aula naquele horário, o app avisa — mas deixa salvar mesmo assim.',
          'Edite ou exclua na janela do dia ou pela lista de compromissos, que tem filtro por tipo e por turma.',
          'Os compromissos de hoje e o próximo aparecem no Modo Quadro.',
        ],
      },
      {
        titulo: 'Importar feriados nacionais (BrasilAPI)',
        paraQueServe:
          'Busca os feriados nacionais do ano na BrasilAPI (gratuita, sem cadastro) e adiciona os que faltam ao calendário da escola.',
        passos: [
          'Na aba Calendário, confira o ano (vem o ano letivo da escola ativa; dá para trocar) e toque em “Importar feriados nacionais”.',
          'Confira a prévia: feriado novo vem marcado; data já cadastrada vem desmarcada e mostra o que já existe nela.',
          'Se marcar uma data já cadastrada, a descrição do feriado é juntada à existente, sem sobrescrever — ex.: “Recesso escolar · Carnaval”.',
          'Toque em “Importar selecionados”. Nada é apagado; sem internet ou com a API fora do ar, aparece um aviso e nada muda.',
        ],
      },
    ],
  },
  {
    id: 'escola',
    titulo: 'Escola',
    resumo: 'Configuração da escola: turmas, dias, horários, importação e backup.',
    itens: [
      {
        titulo: 'Turmas, dias e horários de aula',
        paraQueServe:
          'Define a estrutura da grade: quais turmas existem, os dias de aula e quantas aulas por dia, com hora de início e fim de cada uma.',
        passos: [
          'Desbloqueie a edição e abra a aba Escola.',
          'Em “Horários de aula”, cada linha é uma aula: ajuste rótulo, início e fim; “Adicionar horário” cria outra aula e a lixeira remove.',
          'Toque em “Salvar configurações”. Remover um horário com aulas pede confirmação, porque aquelas aulas são apagadas.',
        ],
      },
      {
        titulo: 'Várias escolas salvas',
        paraQueServe:
          'Guarda várias escolas (ou anos) no mesmo aparelho e alterna entre elas sem misturar os dados.',
        passos: [
          'Crie, duplique ou renomeie escolas na aba Escola.',
          'Cada escola tem grade, professores, matérias e calendário próprios.',
        ],
      },
      {
        titulo: 'Importar horário pronto',
        paraQueServe:
          'Lê uma grade pronta de PDF, imagem ou foto e monta as células para conferência.',
        passos: [
          'Envie o PDF ou a foto da grade impressa.',
          'Confira a prévia editável — células duvidosas vêm destacadas — e confirme para aplicar.',
        ],
      },
      {
        titulo: 'Backup em arquivo (JSON)',
        paraQueServe:
          'Exporta a escola ativa para um arquivo, para guardar ou levar a outro aparelho.',
        passos: [
          'Use “Exportar backup JSON” na aba Escola.',
          'Ao importar, o backup entra como escola nova, sem sobrescrever as existentes.',
        ],
      },
    ],
  },
  {
    id: 'auditoria',
    titulo: 'Auditoria',
    resumo: 'Revisão rápida dos cadastros para achar pendências.',
    itens: [
      {
        titulo: 'Pendências de cadastro',
        paraQueServe:
          'Aponta aula com professor não cadastrado, matéria sem professor, professor sem aulas e turma sem matéria esperada.',
        passos: [
          'Abra a aba Auditoria e veja a lista de itens.',
          'Toque num item para ir direto ao lugar de corrigir.',
        ],
      },
    ],
  },
  {
    id: 'compartilhar',
    titulo: 'Compartilhar e imprimir',
    resumo: 'PDF da grade, link somente leitura e Modo Quadro para TV.',
    itens: [
      {
        titulo: 'Imprimir grade e calendário (uma página preenchida)',
        paraQueServe:
          'O ícone de impressora da linha superior imprime o quadro de horários inteiro numa única página A4, preenchendo a folha toda — em paisagem ou em retrato, se o celular imprimir assim. Na aba Calendário, o botão Imprimir gera o mês exibido numa página preenchida, com as etiquetas dos compromissos ocupando a célula do dia e a legenda de cores; dá para imprimir 3, 6 ou 12 meses de uma vez, um mês por página. Toda folha impressa leva a marca d’água e o crédito “Criado por Jordan Felipe” no rodapé.',
        passos: [
          'Grade: toque no ícone de impressora no topo. Se houver filtros ativos, imprime a grade filtrada da tela.',
          'Calendário: abra a aba Calendário, escolha quantos meses a partir do mês exibido e toque em Imprimir. Marque “Ocultar domingo” para a folha sair só de segunda a sábado, com colunas mais largas (a tela continua mostrando o domingo; se houver compromisso ou feriado em domingo, a folha avisa numa nota).',
          'Na janela de impressão, confira o A4; paisagem é o ideal, mas em retrato a folha também preenche a página inteira, sem sobrar metade em branco.',
        ],
      },
      {
        titulo: 'PDF da grade',
        paraQueServe:
          'Gera a grade por turma ou por professor em PDF, uma página para cada, pronta para imprimir e afixar.',
        passos: [
          'Use a exportação em PDF e escolha por turma ou por professor.',
        ],
      },
      {
        titulo: 'Link somente leitura',
        paraQueServe:
          'Compartilha a grade de uma turma ou de um professor por link, sem dar acesso à edição.',
        passos: [
          'Gere o link da turma ou do professor e envie para quem precisa.',
          'Quem abre vê só aquela grade. Atenção: qualquer pessoa com o link consegue ver, então compartilhe com cuidado.',
        ],
      },
      {
        titulo: 'Modo Quadro (TV)',
        paraQueServe:
          'Tela cheia com a grade do dia, relógio, destaque da aula atual, o clima da cidade (temperatura, condição, mínima/máxima e chance de chuva, via Open-Meteo) e os compromissos de hoje e o próximo — para TV ou tablet na sala dos professores.',
        passos: [
          'Abra a aba Modo Quadro no aparelho da TV.',
          'Ele atualiza sozinho e, em feriado ou recesso, mostra o próximo dia letivo.',
          'A cidade do clima é Belo Horizonte por padrão; para trocar, vá em Escola → Cidade do clima (Modo Quadro), busque a cidade e salve.',
        ],
      },
    ],
  },
  {
    id: 'envios',
    titulo: 'Envios & Agenda',
    resumo: 'Disparo dos horários e integração com a agenda.',
    itens: [
      {
        titulo: 'Enviar horários e gerar agenda',
        paraQueServe:
          'Prepara o envio dos horários aos professores e a exportação para planilha/agenda, respeitando feriados e recessos.',
        passos: [
          'Conecte a conta quando o app pedir.',
          'Confira a prévia e o controle de quem já recebeu antes de disparar.',
        ],
      },
    ],
  },
  {
    id: 'seguranca',
    titulo: 'Backup automático e desfazer',
    resumo: 'Versões guardadas para recuperar a grade se algo sair errado.',
    itens: [
      {
        titulo: 'Histórico de versões',
        paraQueServe:
          'Antes de aplicar prévia, importar, trocar em lote ou excluir, o app guarda uma cópia da escola; também há cópia diária.',
        passos: [
          'Veja as versões na aba Escola e restaure com confirmação, vendo o impacto antes.',
          '“Desfazer” volta a última ação destrutiva.',
          'Os dados ficam neste aparelho/navegador: exporte o backup JSON de vez em quando para ter uma cópia fora daqui.',
        ],
      },
    ],
  },
];

export const TIMELINE_ATUALIZACOES: AtualizacaoTimeline[] = [
  {
    data: '02/01/2027',
    titulo: 'Ocultar domingo na impressão do calendário',
    itens: [
      'Nova opção “Ocultar domingo” ao lado do botão Imprimir do calendário: a folha sai só de segunda a sábado, com 6 colunas mais largas e etiquetas maiores, continuando uma página por mês em paisagem ou retrato.',
      'A tela do calendário não muda. Se houver compromisso ou data em domingo do mês impresso, a folha traz uma nota discreta avisando — nada some sem aviso.',
      'A escolha fica guardada neste aparelho.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Impressão que preenche a página (paisagem e retrato)',
    itens: [
      'A folha impressa da grade e do calendário agora preenche a página inteira também em retrato — quando o celular ignora o paisagem, não sobra mais metade da folha em branco nem conteúdo miúdo no topo.',
      'Células preenchidas: fundo e zebra por dia na grade, professor e sala empilhados quando cabem, célula livre com hachura discreta; no calendário, a etiqueta ocupa a célula do dia e o dia ganha o tom do feriado, recesso ou compromisso.',
      'Cabeçalho azul-marinho/dourado, legenda do calendário maior e fonte dimensionada pelo espaço real da página (grade pequena sai grande; grade cheia continua numa página).',
      'Marca d’água diagonal discreta e crédito “Criado por Jordan Felipe” no rodapé de toda folha impressa.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Impressão em uma página paisagem: grade e calendário',
    itens: [
      'O quadro de horários imprime inteiro numa única página A4 em modo paisagem, sem cortar turma nem aula, com cabeçalho da escola e data de impressão.',
      'O calendário imprime o mês exibido numa página paisagem, com etiquetas de compromissos, feriados/recessos e legenda de cores completa.',
      'Dá para imprimir vários meses de uma vez (3, 6 ou 12), um mês por página, a partir do mês exibido.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Compromissos visíveis no calendário mensal',
    itens: [
      'Os compromissos aparecem dentro da célula do dia como etiquetas coloridas por tipo, com horário e título — sem precisar abrir o dia para saber o que tem nele.',
      'Feriado, recesso, marco e condicional aparecem como etiqueta discreta no topo do dia; quando há mais itens do que cabem, o restante vira “+N mais” (duas etiquetas no celular, três no computador).',
      'O mês inteiro cabe na largura do celular, sem rolagem horizontal.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Ajuste de interface: imprimir e janela do dia',
    itens: [
      'O botão de imprimir da linha superior virou só o ícone de impressora, liberando espaço na tela.',
      'Tocar num dia do calendário abre uma janela com feriados, recessos e compromissos do dia, para visualizar, adicionar, editar e excluir sem sair do mês.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Compromissos e calendário escolar',
    itens: [
      'A aba Calendário ganhou visão mensal com feriados, recessos, marcos e compromissos (reuniões, avaliações, conselhos de classe, entregas e eventos), detalhe do dia ao tocar e filtro por tipo/turma.',
      'Compromisso tem data, horário opcional, turma, professor e observação; não cancela aula e avisa quando bate com aula da turma ou do professor.',
      'Os compromissos de hoje e o próximo aparecem no Modo Quadro.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Clima no Modo Quadro via Open-Meteo',
    itens: [
      'O Modo Quadro passou a mostrar temperatura atual, condição do tempo, mínima/máxima do dia e chance de chuva da cidade da escola (Belo Horizonte por padrão, trocável em Escola → Cidade do clima).',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Feriados automáticos via BrasilAPI',
    itens: [
      'Na aba Calendário, “Importar feriados nacionais” busca os feriados do ano na BrasilAPI, mostra prévia com o que já existe e importa só os selecionados, sem duplicar nem apagar.',
    ],
  },
  {
    data: '02/01/2027',
    titulo: 'Gerador, conflitos, troca assistida e 10 melhorias',
    itens: [
      'Gerador automático integrado: prévia de grade sem conflitos, com choques de sala sinalizados (PR #7).',
      'Alerta de conflitos na grade manual: painel e células destacadas (PR #8).',
      'Troca assistida de aulas com prévia e checagem de conflitos (PR #9).',
      'Simulador de falta/substituição (PR #10).',
      'Grade semanal por professor, com janelas e carga (PR #11).',
      'Indisponibilidade e preferências no Gerador (PR #12).',
      'Comparar prévia × grade atual antes de aplicar (PR #13).',
      'Carga-alvo configurável por matéria × turma (PR #14).',
      'Backup automático, histórico de versões e desfazer (PR #15).',
      'PDF da grade por turma e por professor (PR #16).',
      'Auditoria de cadastros (PR #17).',
      'Modo Quadro para TV com a grade do dia (PR #18).',
      'Link somente leitura por turma ou professor (PR #19).',
    ],
  },
  {
    data: '01/01/2027',
    titulo: 'Sistema genérico para qualquer escola',
    itens: [
      'Sistema genérico, para qualquer escola e ano (PR #1).',
      'Várias escolas salvas, duplicar/renomear e importar horário pronto por PDF ou foto (PR #2).',
      'Correção da função Renomear com a edição bloqueada (PR #3).',
      'Professores em escola nova: aparecem mesmo sem aulas, colar lista e adicionar manualmente (PR #4).',
      'Editar registro do professor e cadastro separado de matérias por escola (PR #5).',
      'Calendário escolar 2027 da SMED/BH: recessos, marcos e sábados letivos (PR #6).',
    ],
  },
];

function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Filtra o guia pela busca (sem acento/caixa). Busca vazia devolve tudo.
 * Uma seção entra se o título/resumo casa, ou se algum item casa — nesse
 * caso só os itens que casam são mantidos.
 */
export function filtrarGuia(busca: string): GuiaSecao[] {
  const termo = normalizarTexto(busca);
  if (!termo) return GUIA_SECOES;
  const resultado: GuiaSecao[] = [];
  for (const secao of GUIA_SECOES) {
    const secaoCasa =
      normalizarTexto(secao.titulo).includes(termo) ||
      normalizarTexto(secao.resumo).includes(termo);
    const itens = secao.itens.filter(
      (item) =>
        normalizarTexto(item.titulo).includes(termo) ||
        normalizarTexto(item.paraQueServe).includes(termo) ||
        item.passos.some((passo) => normalizarTexto(passo).includes(termo))
    );
    if (secaoCasa) {
      resultado.push(secao);
    } else if (itens.length > 0) {
      resultado.push({ ...secao, itens });
    }
  }
  return resultado;
}
