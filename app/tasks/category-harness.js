'use strict';

const { validateAttemptLimit, defaultMaxAttempts } = require('./text-harness');
const normalize = label => label.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

function validateCategories(categories) {
  if (!Array.isArray(categories) || categories.length > 20) throw new Error('Use at most 20 AI categories.');
  const ids = new Set(), labels = new Set();
  return categories.map(category => {
    if (!category || typeof category !== 'object' || Array.isArray(category) || Object.keys(category).some(key => !['id', 'label'].includes(key))) throw new Error('Invalid AI category.');
    if (typeof category.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(category.id) || ids.has(category.id)) throw new Error('AI categories need unique IDs.');
    if (typeof category.label !== 'string' || !category.label.trim() || category.label.length > 80 || /[\x00-\x1f\x7f]/.test(category.label)) throw new Error('Use a category label from 1 to 80 characters.');
    const label = category.label.trim(), key = normalize(label);
    if (labels.has(key)) throw new Error('AI category labels must be unique.');
    ids.add(category.id); labels.add(key); return { id: category.id, label };
  });
}

async function resolveCategory(generate, { prompt, categories, maxAttempts = defaultMaxAttempts }) {
  const choices = validateCategories(categories);
  validateAttemptLimit(maxAttempts);
  if (!choices.length) throw new Error('Add at least one category before categorizing a file.');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000 || prompt.includes('\0')) throw new Error('Enter an AI categorization prompt of at most 4000 characters.');
  if (typeof generate !== 'function') throw new Error('An AI category generator is required.');
  let rejection;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // A future provider adapter receives an explicit enum, not an unrestricted
    // instruction to invent labels. Provider failures propagate immediately.
    const response = await generate({ prompt, categories: choices.map(category => ({ ...category })), attempt, maxAttempts, rejection,
      responseSchema: { type: 'object', properties: { categoryId: { type: 'string', enum: choices.map(category => category.id) } }, required: ['categoryId'], additionalProperties: false } });
    const id = response && typeof response === 'object' && !Array.isArray(response) && Object.keys(response).length === 1 ? response.categoryId : undefined;
    const matches = typeof id === 'string' ? choices.filter(category => category.id === id) : typeof response === 'string' && response.length <= 10000 ? choices.filter(category => normalize(category.label) === normalize(response) || category.id === response) : [];
    const match = matches.length === 1 ? matches[0] : null;
    if (match) return { categoryId: match.id, label: match.label, port: 'category:' + match.id, attempts: attempt };
    rejection = 'Return exactly one of the configured category IDs. Do not invent a category or add explanations.';
  }
  const error = new Error('AI Conditions failed after ' + maxAttempts + ' attempts. No configured category was returned.');
  error.code = 'AI_CATEGORY_ATTEMPTS_EXHAUSTED'; error.attempts = maxAttempts; throw error;
}

module.exports = { validateCategories, resolveCategory };
