import { describe, expect, it } from 'vitest';
import { epleyOneRepMax, percentileOf, progressionStepKg, strengthLevelFor } from '../src/domain/strength';

describe('epleyOneRepMax', () => {
  it('berechnet e1RM nach Epley', () => {
    expect(epleyOneRepMax(100, 1)).toBeCloseTo(103.33);
    expect(epleyOneRepMax(60, 10)).toBeCloseTo(80);
  });
  it('gibt Gewicht zurück bei >12 Wdh', () => {
    expect(epleyOneRepMax(50, 20)).toBe(50);
  });
});

describe('strengthLevelFor', () => {
  it('80 kg Mann mit 100 kg Bank-e1RM ist intermediate (1,25×KG)', () => {
    expect(strengthLevelFor('bench', 100, 80)).toBe('intermediate');
  });
  it('60 kg Bank bei 80 kg Mann ist novice (0,75×KG)', () => {
    expect(strengthLevelFor('bench', 60, 80)).toBe('novice');
  });
  it('Kniebeuge 0,75×KG ist beginner', () => {
    expect(strengthLevelFor('squat', 60, 80)).toBe('beginner');
  });
  it('ohne Körpergewicht bleibt es beginner', () => {
    expect(strengthLevelFor('bench', 100, 0)).toBe('beginner');
  });
});

describe('progressionStepKg', () => {
  it('Langhantel Oberkörper: 2,5 kg (SisuLift-kalibriert)', () => {
    expect(progressionStepKg(['chest'], ['barbell', 'bench'])).toBe(2.5);
  });
  it('Kurzhantel: 1 kg', () => {
    expect(progressionStepKg(['chest'], ['dumbbells'])).toBe(1);
  });
  it('Beine mit Langhantel doppelt so schnell: 5 kg', () => {
    expect(progressionStepKg(['legs'], ['barbell'])).toBe(5);
  });
  it('Beine mit Kurzhantel: 2 kg', () => {
    expect(progressionStepKg(['legs'], ['dumbbells'])).toBe(2);
  });
});

describe('percentileOf', () => {
  const table = { Bench: { '80': { n: 500, p50: 80, p75: 100, p90: 120 } } };
  it('ordnet e1RM in Perzentile ein', () => {
    expect(percentileOf('bench', 120, 82, table)).toBe(90);
    expect(percentileOf('bench', 100, 82, table)).toBe(75);
    expect(percentileOf('bench', 90, 82, table)).toBe(50);
    expect(percentileOf('bench', 60, 82, table)).toBe(25);
  });
  it('liefert null ohne Tabelle', () => {
    expect(percentileOf('bench', 100, 80, null)).toBeNull();
  });
});

