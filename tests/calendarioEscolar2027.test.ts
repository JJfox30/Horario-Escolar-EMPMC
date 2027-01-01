import { describe, expect, test } from 'bun:test';
import { DEFAULT_FERIADOS } from '../src/data/defaultSchedule';
import {
  isDataSemAula,
  mergeCalendarioEscolar2027,
} from '../src/utils/calendarioEscolar2027';
import {
  buildFeriadosSet,
  getTodayScheduleStatus,
} from '../src/utils/scheduleParser';

const byDate = (dataBR: string) =>
  DEFAULT_FERIADOS.find((item) => item.dataBR === dataBR);

describe('calendário escolar 2027', () => {
  test('traz início, encerramento, férias e recessos da orientação', () => {
    expect(byDate('11/02/2027')).toMatchObject({
      descricao: 'Início do ano letivo de 2027',
      tipo: 'marco',
    });
    expect(byDate('21/12/2027')).toMatchObject({
      descricao: 'Encerramento do ano letivo de 2027',
      tipo: 'marco',
    });
    expect(byDate('04/01/2027')?.descricao).toContain(
      'Férias coletivas dos professores'
    );
    expect(byDate('05/02/2027')?.tipo).toBe('recesso');
    expect(byDate('08/02/2027')?.tipo).toBe('recesso');
    expect(byDate('25/03/2027')?.tipo).toBe('recesso');
    expect(byDate('28/05/2027')?.tipo).toBe('recesso');
    expect(byDate('28/06/2027')?.tipo).toBe('recesso');
    expect(byDate('09/07/2027')?.tipo).toBe('recesso');
    expect(byDate('06/09/2027')?.tipo).toBe('recesso');
    expect(byDate('15/10/2027')?.tipo).toBe('recesso');
    expect(byDate('01/11/2027')?.tipo).toBe('recesso');
  });

  test('corrige Carnaval/Cinzas e junta com o recesso', () => {
    expect(byDate('16/02/2027')).toBeUndefined();
    expect(byDate('17/02/2027')).toBeUndefined();
    expect(byDate('09/02/2027')?.descricao).toContain('Carnaval');
    expect(byDate('09/02/2027')?.descricao).toContain('Recesso escolar');
    expect(byDate('10/02/2027')?.descricao).toContain('Cinzas');
    expect(byDate('12/10/2027')?.descricao).toContain('Aparecida');
    expect(byDate('12/10/2027')?.descricao).toContain('Recesso escolar');
  });

  test('marco e extensão condicional não cancelam aula', () => {
    expect(isDataSemAula(byDate('11/02/2027')!)).toBe(false);
    expect(isDataSemAula(byDate('21/12/2027')!)).toBe(false);
    expect(byDate('12/07/2027')?.tipo).toBe('condicional');
    expect(isDataSemAula(byDate('12/07/2027')!)).toBe(false);

    const set = buildFeriadosSet(DEFAULT_FERIADOS);
    expect(set['2027-2-11']).toBeUndefined();
    expect(set['2027-7-12']).toBeUndefined();
    expect(set['2027-2-8']).toBe(true);
    expect(set['2027-6-28']).toBe(true);
  });

  test('migração preserva cadastro existente e não duplica datas', () => {
    const merged = mergeCalendarioEscolar2027([
      { id: 'meu', dataBR: '11/02/2027', descricao: 'Reunião da escola' },
      { id: 'outro', dataBR: '20/03/2027', descricao: 'Sábado letivo' },
    ]);
    const inicio = merged.filter((item) => item.dataBR === '11/02/2027');
    expect(inicio).toHaveLength(1);
    expect(inicio[0].descricao).toContain('Reunião da escola');
    expect(inicio[0].descricao).toContain('Início do ano letivo');
    expect(merged.some((item) => item.descricao === 'Sábado letivo')).toBe(true);
    expect(new Set(merged.map((item) => item.dataBR)).size).toBe(merged.length);
  });

  test('status de hoje não trata início do ano letivo como feriado', () => {
    const status = getTodayScheduleStatus(
      DEFAULT_FERIADOS,
      ['quinta-feira'],
      ['1°'],
      new Date(2027, 1, 11, 6, 0)
    );
    expect(status.isHoliday).toBe(false);
    expect(status.statusTexto).toContain('Início do ano letivo');
  });
});
