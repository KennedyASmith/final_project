'use strict';

// Shared by the editor's local sample preview and future input resolution.
((root) => {
  const presets = Object.freeze([
    { id: 'clean-name', label: 'Clean words', description: 'Letters, numbers, and single spaces. Removes punctuation and symbols.' },
    { id: 'alphanumeric', label: 'Letters and numbers only', description: 'Letters and numbers, with no spaces or special characters.' },
    { id: 'kebab-case', label: 'Hyphenated name', description: 'Lowercase letters and numbers joined with hyphens.' },
    { id: 'snake-case', label: 'Underscored name', description: 'Lowercase letters and numbers joined with underscores.' }
  ]);
  const defaultMaxAttempts = 3;
  function validateAttemptLimit(value = defaultMaxAttempts) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 100) throw new Error('Use an AI attempt limit from 1 to 100.');
    return value;
  }
  function apply(text, preset = 'clean-name') {
    if (typeof text !== 'string' || text.length > 10000) throw new Error('Use text of at most 10,000 characters.');
    if (!presets.some(item => item.id === preset)) throw new Error('Choose a supported text harness.');
    const words = text.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/u).filter(Boolean);
    let value = words.join(preset === 'alphanumeric' ? '' : preset === 'kebab-case' ? '-' : preset === 'snake-case' ? '_' : ' ');
    if (preset === 'kebab-case' || preset === 'snake-case') value = value.toLowerCase();
    if (!value) throw new Error('The input needs at least one letter or number.');
    if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/iu.test(value)) throw new Error('This is a reserved device name. Choose another name.');
    if ([...value].length > 100 || new TextEncoder().encode(value).length > 180) throw new Error('The result is too long. Use at most 100 characters and 180 UTF-8 bytes.');
    return value;
  }
  async function resolve(generate, { harness = 'clean-name', maxAttempts = defaultMaxAttempts } = {}) {
    validateAttemptLimit(maxAttempts);
    if (typeof generate !== 'function') throw new Error('An AI response generator is required.');
    if (!presets.some(item => item.id === harness)) throw new Error('Choose a supported text harness.');
    let rejection;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Provider errors fail immediately. Only rejected output consumes retries.
      const response = await generate({ attempt, maxAttempts, rejection });
      try { return { text: apply(response, harness), attempts: attempt }; }
      catch (error) { rejection = error.message; }
    }
    const error = new Error('AI text harness failed after ' + maxAttempts + ' attempts. ' + rejection);
    error.code = 'AI_HARNESS_ATTEMPTS_EXHAUSTED'; error.attempts = maxAttempts;
    throw error;
  }
  const api = Object.freeze({ presets, apply, resolve, defaultMaxAttempts, validateAttemptLimit });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.sorloTextHarness = api;
})(globalThis);
