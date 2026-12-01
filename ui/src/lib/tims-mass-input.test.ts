import { describe, expect, it } from 'vitest';
import { fullMassPaste, inheritedMassDraft, massDraft, massParts } from './tims-mass-input';
import { validMass } from './tims-protocol';
import { spikeMassUsed } from './tims-spiking';

describe('split mass text', () => {
  it('keeps empty and inherited drafts incomplete until decimal digits are entered', () => {
    expect(massParts('')).toEqual({ whole: '0', decimal: '' });
    expect(massParts('', '27')).toEqual({ whole: '27', decimal: '' });
    expect(inheritedMassDraft('27.0041')).toBe('27.');
    expect(validMass(inheritedMassDraft('27.0041'))).toBe(false);
    expect(validMass(massDraft('27', ''))).toBe(false);
    expect(validMass(massDraft('27', '0'))).toBe(true);
    expect(validMass(massDraft('0', '000'))).toBe(false);
  });
  it('preserves whole-only legacy values and every fractional zero without floats', () => {
    for (const value of ['27', '00000027', '0.000000000001', '27.004100000000', '99999999.123456789012']) {
      const parts = massParts(value);
      expect(value.includes('.') ? massDraft(parts.whole, parts.decimal) : parts.whole).toBe(value);
      expect(validMass(value)).toBe(true);
    }
    expect(spikeMassUsed('27.0041', massDraft('26', '9984'))).toBe('0.0057');
  });
  it('accepts only explicit full decimal pastes and retains invalid native text', () => {
    expect(fullMassPaste('27.004100000000')).toBe('27.004100000000');
    for (const text of ['0041', '27', '27.', '.0041', ' 27.0041 ', '27,0041', '1e2', '-27.0041', '27.00 g', '123456789.1', '0.1234567890123']) {
      expect(fullMassPaste(text)).toBeNull();
    }
    for (const value of [massDraft('27x', '0041'), massDraft('27', '1e2'), massDraft('27', '2.3.4'), massDraft('', '0041')]) {
      expect(validMass(value)).toBe(false);
    }
  });
});
