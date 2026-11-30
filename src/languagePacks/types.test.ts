import { describe, it, expect } from 'vitest';
import { compareVersions, PackVersion } from './types';

// Validates: Requirements 4.11

describe('compareVersions', () => {
  it('returns 0 for equal versions', () => {
    const v: PackVersion = { major: 1, minor: 2, patch: 3 };
    expect(compareVersions(v, { ...v })).toBe(0);
  });

  it('returns 0 for two 0.0.0 versions', () => {
    const zero: PackVersion = { major: 0, minor: 0, patch: 0 };
    expect(compareVersions(zero, { ...zero })).toBe(0);
  });

  it('major takes precedence: 2.0.0 > 1.9.9', () => {
    const a: PackVersion = { major: 2, minor: 0, patch: 0 };
    const b: PackVersion = { major: 1, minor: 9, patch: 9 };
    expect(compareVersions(a, b)).toBeGreaterThan(0);
  });

  it('major takes precedence (reverse): 1.9.9 < 2.0.0', () => {
    const a: PackVersion = { major: 1, minor: 9, patch: 9 };
    const b: PackVersion = { major: 2, minor: 0, patch: 0 };
    expect(compareVersions(a, b)).toBeLessThan(0);
  });

  it('minor takes precedence when major equal: 1.3.0 > 1.2.9', () => {
    const a: PackVersion = { major: 1, minor: 3, patch: 0 };
    const b: PackVersion = { major: 1, minor: 2, patch: 9 };
    expect(compareVersions(a, b)).toBeGreaterThan(0);
  });

  it('minor takes precedence (reverse): 1.2.9 < 1.3.0', () => {
    const a: PackVersion = { major: 1, minor: 2, patch: 9 };
    const b: PackVersion = { major: 1, minor: 3, patch: 0 };
    expect(compareVersions(a, b)).toBeLessThan(0);
  });

  it('patch takes precedence when major and minor equal: 1.2.4 > 1.2.3', () => {
    const a: PackVersion = { major: 1, minor: 2, patch: 4 };
    const b: PackVersion = { major: 1, minor: 2, patch: 3 };
    expect(compareVersions(a, b)).toBeGreaterThan(0);
  });

  it('patch takes precedence (reverse): 1.2.3 < 1.2.4', () => {
    const a: PackVersion = { major: 1, minor: 2, patch: 3 };
    const b: PackVersion = { major: 1, minor: 2, patch: 4 };
    expect(compareVersions(a, b)).toBeLessThan(0);
  });

  it('zero major: 0.1.0 > 0.0.9', () => {
    const a: PackVersion = { major: 0, minor: 1, patch: 0 };
    const b: PackVersion = { major: 0, minor: 0, patch: 9 };
    expect(compareVersions(a, b)).toBeGreaterThan(0);
  });

  it('zero major (reverse): 0.0.9 < 0.1.0', () => {
    const a: PackVersion = { major: 0, minor: 0, patch: 9 };
    const b: PackVersion = { major: 0, minor: 1, patch: 0 };
    expect(compareVersions(a, b)).toBeLessThan(0);
  });
});
