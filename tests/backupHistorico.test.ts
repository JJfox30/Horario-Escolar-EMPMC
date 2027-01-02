import { describe, expect, test } from 'bun:test';
import {
  addSnapshot,
  createSnapshot,
  deveCriarSnapshotPeriodico,
  escolasConteudoIgual,
  HISTORICO_STORAGE_KEY,
  HistoricoStorageLike,
  loadHistorico,
  planejarRestauracao,
  proximoDesfazer,
  pruneSnapshots,
  resumoImpactoRestauracao,
  saveHistorico,
  SnapshotEscola,
} from '../src/utils/backupHistorico';
import {
  cloneEscolaSalva,
  createDefaultEscolaSalva,
  removeEscola,
} from '../src/utils/escolasStore';
import { EscolaSalva, EscolasState } from '../src/types/schedule';

function memoryStorage(
  limiteBytes = Infinity
): HistoricoStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (value.length > limiteBytes) {
        throw new Error('QuotaExceededError');
      }
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function escolaComAulas(id: string, aulas: number): EscolaSalva {
  const escola = createDefaultEscolaSalva();
  escola.id = id;
  escola.registros = escola.registros.slice(0, aulas);
  return escola;
}

function snapshotsDe(
  escola: EscolaSalva,
  quantidade: number,
  inicioISO = '2027-01-02T08:00:00.000Z'
): SnapshotEscola[] {
  const inicio = new Date(inicioISO).getTime();
  return Array.from({ length: quantidade }, (_, i) =>
    createSnapshot(
      { ...cloneEscolaSalva(escola), registros: escola.registros.slice(0, i + 1) },
      'manual',
      new Date(inicio + i * 60_000)
    )
  );
}

describe('backup automático e histórico de versões', () => {
  test('snapshot guarda cópia independente da escola (EMPMC exemplo)', () => {
    const empmc = createDefaultEscolaSalva();
    expect(empmc.config.nomeEscola).toBe('EMPMC');
    expect(empmc.registros).toHaveLength(315);
    expect(empmc.registros.some((r) => r.professor.includes('KÊNIA'))).toBe(
      true
    );
    expect(
      empmc.registros.some((r) => r.professor.includes('KÊNCIA'))
    ).toBe(false);

    const storage = memoryStorage();
    const { snapshot, ok } = addSnapshot(storage, [], empmc, 'gerador');
    expect(ok).toBe(true);
    // Mexer na escola depois não altera a versão guardada.
    empmc.registros = empmc.registros.slice(0, 10);
    expect(snapshot.escola.registros).toHaveLength(315);

    const recarregado = loadHistorico(storage);
    expect(recarregado).toHaveLength(1);
    expect(recarregado[0].motivo).toBe('gerador');
    expect(recarregado[0].escolaNome).toBe('EMPMC');
    expect(recarregado[0].escola.registros).toHaveLength(315);
    expect(
      recarregado[0].escola.registros.some((r) =>
        r.professor.includes('KÊNIA')
      )
    ).toBe(true);
  });

  test('poda: máx. 10 por escola, mais antigas fora primeiro', () => {
    const escola = escolaComAulas('escola-a', 20);
    const snapshots = snapshotsDe(escola, 14);
    const podado = pruneSnapshots(snapshots);
    expect(podado).toHaveLength(10);
    // Sobram as 10 mais recentes (11 a 14 aulas nas últimas).
    expect(podado[0].escola.registros).toHaveLength(14);
    expect(podado[podado.length - 1].escola.registros).toHaveLength(5);
  });

  test('poda: teto total e teto de tamanho entre escolas', () => {
    const a = snapshotsDe(escolaComAulas('escola-a', 20), 10);
    const b = snapshotsDe(
      escolaComAulas('escola-b', 20),
      10,
      '2027-01-03T08:00:00.000Z'
    );
    const c = snapshotsDe(
      escolaComAulas('escola-c', 20),
      10,
      '2027-01-04T08:00:00.000Z'
    );
    const d = snapshotsDe(
      escolaComAulas('escola-d', 20),
      10,
      '2027-01-05T08:00:00.000Z'
    );
    expect(pruneSnapshots([...a, ...b, ...c, ...d])).toHaveLength(30);

    const porTamanho = pruneSnapshots([...a, ...b], {
      maxPorEscola: 10,
      maxTotal: 30,
      maxBytes: 4_000,
    });
    expect(porTamanho.length).toBeLessThan(20);
    expect(porTamanho.length).toBeGreaterThanOrEqual(1);
    // A mais recente nunca é podada por tamanho.
    expect(porTamanho[0].escolaId).toBe('escola-b');
  });

  test('quota cheia: descarta antigas e grava sem quebrar', () => {
    const escola = escolaComAulas('escola-a', 30);
    const snapshots = snapshotsDe(escola, 6);
    // Limite que só comporta parte do histórico.
    const umaVersao = JSON.stringify({
      versao: 1,
      snapshots: [snapshots[5]],
    }).length;
    const storage = memoryStorage(umaVersao * 2);
    const result = saveHistorico(storage, snapshots);
    expect(result.ok).toBe(true);
    expect(result.snapshots.length).toBeLessThan(6);
    expect(result.snapshots.length).toBeGreaterThanOrEqual(1);
    expect(result.podados).toBeGreaterThan(0);
    expect(loadHistorico(storage)).toHaveLength(result.snapshots.length);
  });

  test('quota impossível: ok=false, sem lançar, histórico na memória', () => {
    const storage = memoryStorage(10); // nada cabe
    const escola = escolaComAulas('escola-a', 5);
    const result = addSnapshot(storage, [], escola, 'troca');
    expect(result.ok).toBe(false);
    expect(result.erro).toContain('Quota');
    expect(result.snapshot.motivo).toBe('troca');
    expect(storage.data.has(HISTORICO_STORAGE_KEY)).toBe(false);
  });

  test('histórico corrompido no storage vira lista vazia', () => {
    const storage = memoryStorage();
    storage.setItem(HISTORICO_STORAGE_KEY, '{quebrado');
    expect(loadHistorico(storage)).toEqual([]);
    storage.setItem(
      HISTORICO_STORAGE_KEY,
      JSON.stringify({ versao: 1, snapshots: [{ lixo: true }, null] })
    );
    expect(loadHistorico(storage)).toEqual([]);
  });

  test('periódico: primeira versão, mudança e máx. 1/dia', () => {
    const escola = escolaComAulas('escola-a', 10);
    const manha = new Date(2027, 0, 2, 8, 0);
    expect(deveCriarSnapshotPeriodico([], escola, manha)).toBe(true);

    const periodico = createSnapshot(escola, 'periodico', manha);
    // Sem mudança desde a última versão: não cria outra.
    expect(
      deveCriarSnapshotPeriodico([periodico], escola, new Date(2027, 0, 3, 8))
    ).toBe(false);

    const mudada = cloneEscolaSalva(escola);
    mudada.registros = mudada.registros.slice(0, 9);
    // Mudou, mas já houve periódico hoje: espera o próximo dia.
    expect(
      deveCriarSnapshotPeriodico(
        [periodico],
        mudada,
        new Date(2027, 0, 2, 18, 0)
      )
    ).toBe(false);
    expect(
      deveCriarSnapshotPeriodico(
        [periodico],
        mudada,
        new Date(2027, 0, 3, 8, 0)
      )
    ).toBe(true);

    // Snapshot de ação destrutiva hoje não bloqueia o periódico de amanhã
    // nem conta como periódico de hoje.
    const destrutivo = createSnapshot(escola, 'gerador', manha);
    expect(
      deveCriarSnapshotPeriodico(
        [destrutivo],
        mudada,
        new Date(2027, 0, 2, 18, 0)
      )
    ).toBe(true);
  });

  test('desfazer: pula versão idêntica à atual e pega a anterior', () => {
    const antes = escolaComAulas('escola-a', 10);
    const depois = cloneEscolaSalva(antes);
    depois.registros = depois.registros.slice(0, 4);
    const snapAntes = createSnapshot(
      antes,
      'gerador',
      new Date('2027-01-02T08:00:00Z')
    );
    const snapIgual = createSnapshot(
      depois,
      'periodico',
      new Date('2027-01-02T09:00:00Z')
    );
    const alvo = proximoDesfazer([snapIgual, snapAntes], depois);
    expect(alvo?.id).toBe(snapAntes.id);
    expect(proximoDesfazer([snapIgual], depois)).toBeNull();
    expect(proximoDesfazer([], depois)).toBeNull();
    // Versão de outra escola não entra no desfazer da ativa.
    const outra = createSnapshot(
      escolaComAulas('escola-b', 3),
      'troca',
      new Date('2027-01-02T10:00:00Z')
    );
    expect(proximoDesfazer([outra], depois)).toBeNull();
  });

  test('restaurar substitui a escola existente e ativa, sem tocar nas outras', () => {
    const empmc = createDefaultEscolaSalva();
    const outra = escolaComAulas('escola-b', 7);
    outra.config = { ...outra.config, nomeEscola: 'EMTC' };
    const state: EscolasState = {
      versao: 1,
      ativaId: outra.id,
      escolas: [{ ...cloneEscolaSalva(empmc), registros: [] }, outra],
    };
    const snapshot = createSnapshot(empmc, 'gerador');
    const next = planejarRestauracao(state, snapshot);
    expect(next.ativaId).toBe(empmc.id);
    expect(next.escolas).toHaveLength(2);
    expect(
      next.escolas.find((e) => e.id === empmc.id)?.registros
    ).toHaveLength(315);
    expect(
      next.escolas.find((e) => e.id === outra.id)?.registros
    ).toHaveLength(7);
  });

  test('excluir escola e restaurar a versão recria a escola', () => {
    const empmc = createDefaultEscolaSalva();
    const storage = memoryStorage();
    // Fluxo do App: snapshot antes de excluir, depois remove.
    const { snapshots } = addSnapshot(
      storage,
      [],
      empmc,
      'excluir-escola'
    );
    const semEla = removeEscola(
      { versao: 1, ativaId: empmc.id, escolas: [empmc] },
      empmc.id
    );
    expect(semEla.escolas.some((e) => e.id === empmc.id)).toBe(false);

    const restaurado = planejarRestauracao(semEla, snapshots[0]);
    const volta = restaurado.escolas.find((e) => e.id === empmc.id);
    expect(volta?.registros).toHaveLength(315);
    expect(restaurado.ativaId).toBe(empmc.id);
    expect(
      volta?.registros.some((r) => r.professor.includes('KÊNIA'))
    ).toBe(true);

    const impacto = resumoImpactoRestauracao(null, snapshots[0]);
    expect(impacto.join(' ')).toContain('recriada');
    expect(impacto.join(' ')).toContain('315');
  });

  test('restaurar não apaga histórico: estado atual vira nova versão', () => {
    const storage = memoryStorage();
    const original = escolaComAulas('escola-a', 10);
    let { snapshots } = addSnapshot(storage, [], original, 'gerador');
    const atual = cloneEscolaSalva(original);
    atual.registros = atual.registros.slice(0, 4);

    // Fluxo do App ao restaurar: snapshot do atual + restauração.
    const pre = addSnapshot(storage, snapshots, atual, 'antes-restaurar');
    snapshots = pre.snapshots;
    const state = planejarRestauracao(
      { versao: 1, ativaId: atual.id, escolas: [atual] },
      snapshots.find((s) => s.motivo === 'gerador')!
    );
    expect(state.escolas[0].registros).toHaveLength(10);
    expect(snapshots).toHaveLength(2);
    // E dá para voltar: desfazer aponta para o estado pré-restauração.
    const volta = proximoDesfazer(snapshots, state.escolas[0]);
    expect(volta?.motivo).toBe('antes-restaurar');
    expect(volta?.escola.registros).toHaveLength(4);
  });

  test('resumo de impacto mostra antes → depois', () => {
    const atual = escolaComAulas('escola-a', 4);
    const alvo = escolaComAulas('escola-a', 10);
    const snapshot = createSnapshot(alvo, 'troca');
    const linhas = resumoImpactoRestauracao(atual, snapshot);
    expect(linhas.join('\n')).toContain('Aulas na grade: 4 → 10');
    expect(linhas.join('\n')).toContain('antes de restaurar');
  });

  test('conteúdo igual ignora só o carimbo de atualização', () => {
    const a = escolaComAulas('escola-a', 5);
    const b = cloneEscolaSalva(a);
    b.atualizadoEm = '2030-01-01T00:00:00.000Z';
    expect(escolasConteudoIgual(a, b)).toBe(true);
    b.registros = b.registros.slice(0, 4);
    expect(escolasConteudoIgual(a, b)).toBe(false);
  });
});
