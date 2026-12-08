import { describe, expect, it } from 'vitest';

import { messages, resolveLocale, translate } from '../src/ui/i18n';

describe('i18n', () => {
  it('keeps zh-CN and en message keys in strict 1:1 parity', () => {
    const enKeys = Object.keys(messages.en).sort();
    const zhKeys = Object.keys(messages['zh-CN']).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it('resolves locales and interpolates variables cleanly', () => {
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
    expect(resolveLocale('zh-TW')).toBe('zh-CN');
    expect(resolveLocale('en-US')).toBe('en');

    const zhCount = translate('zh-CN', 'pasteAssetsToast', { count: 7 });
    const enCount = translate('en', 'pickedColorToast', { color: '#ff6600' });
    expect(zhCount).toContain('7');
    expect(enCount).toContain('#ff6600');
  });
});
