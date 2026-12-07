'use strict';

const LABEL = 'Local chat preview';
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

function planTurn({ question, scope, newScope }, previous) {
  const text = question.trim();
  if (/^(?:hi|hello|hey|good (?:morning|afternoon|evening))[!. ]*$/i.test(text)) {
    return { reply: 'Hi! I can help you find files and read excerpts. Try asking “Which files cover hypothesis testing?”' };
  }
  if (/^(?:thanks|thank you)(?: very much)?[!. ]*$/i.test(text)) {
    return { reply: 'You’re welcome. Ask a follow-up whenever you’re ready.' };
  }
  if (/^(?:help|what can you do|what can you help me with)[?!. ]*$/i.test(text)) {
    return { reply: 'I can search the open folder or an attached selection, show what I found, and answer follow-ups about those files. Try “Find my statistics slides” or “Explain the second one”.' };
  }
  if (/^(?:please\s+)?(?:put|organize)\b/i.test(text)) {
    return { reply: 'Would you like to copy the files or move them? This preview can help you review the files before organizing them.' };
  }
  if (/^(?:please\s+)?(?:move|copy|rename|delete|create)\b/i.test(text)) {
    return { reply: 'File changes are outside this chat preview. You can use Sorlo’s file view to work with the files you’ve reviewed.' };
  }
  if (!scope.folder && !scope.files?.length && !scope.folders?.length) {
    return { reply: 'Open a folder for me to search, or use the plus button to attach selected files or folders, then ask your question again.' };
  }

  const allowed = new Set(scope.files || []);
  const paths = newScope || scope.folder || scope.folders?.length ? [] : previous?.paths || [];
  const ordinal = text.match(/\b(?:the\s+)?(first|second|third|fourth|fifth)\s+(?:one|file|source|result)\b|\bsource\s+\[?([1-5])\b/i);
  const short = /\b(?:shorter|more concise|briefly|in one sentence)\b/i.test(text);
  const restate = /^(?:(?:can|could|would) you )?(?:please )?(?:explain|summarize|describe)\s+(?:that|it|those|them|these)(?:\s+(?:again|more|in (?:more )?detail))?[?.! ]*$/i.test(text);
  if (ordinal) {
    const index = ordinal[2] ? Number(ordinal[2]) - 1 : ORDINALS.indexOf(ordinal[1].toLowerCase());
    const source = paths[index];
    if (!allowed.has(source)) return { reply: 'Which source do you mean? You can attach it or choose the files in Review files first.' };
    return { scope: { files: [source] }, query: previous.topic, short, focused: true };
  }
  if (short || restate) {
    const files = paths.filter(location => allowed.has(location));
    if (!files.length) return { reply: 'Which answer or files should I summarize? Try asking a question about the attached files first.' };
    return { scope: { files }, query: previous.topic, short };
  }
  const similar = text.match(/^which of (?:those|these|them) (?:were|are) (.+?)\??$/i);
  const previousTerms = paths.some(location => allowed.has(location)) && previous.topic
    ? previous.topic.split(' ') : [];
  return { scope, query: similar ? 'Find ' + similar[1] : text, previousTerms };
}

function draftAnswer(turn, result) {
  const response = (text, sources = []) => ({ label: LABEL, text, sources });
  if (turn.reply) return response(turn.reply);
  if (result.find) {
    const count = result.matches.length;
    return response(count ? 'I found ' + count + (count === 1 ? ' matching file.' : ' matching files.') + ' Open Review files to see why they matched.'
      : 'I didn’t find a match in the files I could check. Try another term or adjust the filters.');
  }

  const ranked = [...result.matches].sort((a, b) => Number(b.confidence) - Number(a.confidence));
  const readable = ranked.filter(match => match.excerpts.some(excerpt => excerpt.location !== 'Filename'));
  const cap = turn.short ? 1 : result.breakdown ? 8 : 4;
  const sources = readable.slice(0, cap).map((match, index) => ({
    id: index + 1, path: match.path, name: match.name,
    excerpts: match.excerpts.filter(excerpt => excerpt.location !== 'Filename').slice(0, 2)
  }));
  if (!sources.length) return response('I couldn’t read a relevant excerpt. Try a different search or review the unchecked files.');
  const excerpts = sources.map(source => (result.breakdown || turn.focused ? source.name + ': ' : '') +
    '“' + source.excerpts[0].text + '” [' + source.id + ']');
  const matched = sources.some(source => source.excerpts.some(excerpt => excerpt.key));
  const intro = matched ? 'Here’s what I found in the files. ' : 'I couldn’t confirm an answer. Here are excerpts you can review. ';
  const text = result.breakdown && matched ? excerpts.join('\n\n') : intro + excerpts.join(' ');
  return { ...response(text, sources), omitted: readable.length - sources.length };
}

module.exports = { planTurn, draftAnswer, summarizeFile: require('./local-summary').summarizeFile };
