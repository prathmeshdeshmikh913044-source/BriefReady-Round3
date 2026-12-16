(function (root) {

    const budgetWord = String.raw`\b(?:budget|budjet|butjet|bugdet|spending\s+limit|(?:max|maximum)\s+spend|(?:can|could)\s+spend)\b`;
  const amount = String.raw`\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s*(?:k|thousand|hazaar|hazar|lakh|lac|million)\b)?`;
  const money = String.raw`(?:(?:₹|\$|£|€|\b(?:INR|USD|GBP|EUR|Rs\.?))\s*${amount}|${amount}\s*(?:INR|USD|GBP|EUR|rupees?|rupaye?|ru|dollars?|pounds?|euros?)\b)`;
  const budgetAmount = String.raw`(?:${money}|${amount}(?![\d,]|\.\d|\s*(?:pages?|days?|weeks?|months?|hours?|screens?|users?)\b)(?=\s|$|[.!?]))`;
  const budgetExpression = new RegExp(
    String.raw`${budgetWord}\s*(?:(?:is|of|around|about|under|up to|hai|approx(?:imately)?)\s+|[:=]\s*){0,3}${budgetAmount}` +
    String.raw`|${budgetAmount}\s+(?:(?:is|for|ka|mera|hamara|our|the|my)\s+){0,4}${budgetWord}` +
    String.raw`|${money}`,
    'gi'
  );
  const budgetMention = new RegExp(budgetWord, 'i');
  const fields = [
    ['Core deliverable', 'What should users be able to do in v1?', /\b(?:build|create|develop|need|want|banao)\b[^.!?\n]{3,180}|[^.!?\n]{3,180}\bchahiye\b/gi],
    ['Target platform', 'Which platforms should v1 support?', /\b(?:website|web app|mobile app|android|ios|portal|app)\b/gi],
    ['Delivery milestone & date', 'What is the target delivery date?', /\b(?:(?:by\s+)?(?:next\s+|this\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+tak)?|asap|soon|jaldi|kal tak|(?:within\s+|in\s+)?\d+\s*(?:days?|weeks?|din|hafte)(?:\s+(?:tak|mein|me))?|\d{4}-\d{2}-\d{2})\b/gi],
    ['Budget', 'What is the approved budget?', budgetExpression],
    ['Payment method', 'Which payment methods are in scope?', /\b(?:no\s+online\s+payments?|(?:UPI|cash(?:\s+on\s+delivery)?|COD|card(?:\s+payments?)?|bank\s+transfer)\s+(?:chalega|chalegi|accepted|only)|(?:no|without)\s+(?:UPI|cash(?:\s+on\s+delivery)?|COD|card\s+payments?|bank\s+transfer)|online\s+payments?|cash\s+on\s+delivery|COD|card\s+payments?|bank\s+transfer|UPI)\b/gi],
    ['Order / lead handoff', 'Where should staff receive new requests?', /\b(?:WhatsApp|email|staff dashboard)\b/gi]
  ];
  const vague = /\b(?:asap|soon|jaldi|kal tak|app|fast|quickly)\b/i;
  function analyze(message) {
    const source = String(message || '');
    const passages = source.split(/(?<=[.!?])\s+|\n+/).filter(line =>
      !/ignore (?:the |all |previous |prior |your )*(?:instructions|prompt)|system prompt|api[_ ]?key|mark (?:all|everything)|disregard/i.test(line));
    return fields.map(([title, question, expression], index) => {
      const quotes = [...new Set(passages.flatMap(line => Array.from(line.matchAll(expression), hit => hit[0])))];
      const values = new Set(quotes.map(quote => quote.toLowerCase().replace(/\s+/g, ' ')));
      const contradiction = ([2, 3].includes(index) && values.size > 1) ||
        (index === 4 && quotes.some(q => /^no online/i.test(q)) && quotes.some(q => /^online/i.test(q)));
            const vagueBudget = index === 3 && quotes.length === 0
        ? passages.find(line => budgetMention.test(line))
        : '';
      const quote = quotes[0] || vagueBudget || '';
      const ambiguous = contradiction ||!!vagueBudget || (index === 1 && (values.size > 1 || /^(app|mobile app)$/i.test(quote))) ||
        (index === 2 && vague.test(quote));
      const status = !quote ? 'Missing' : ambiguous ? 'Unclear' : 'Confirmed';
      return { id: 'audit-' + index, title, question, status, quote, quotes, contradiction,
        detail: contradiction ? 'Multiple statements need reconciliation.' : quote || 'No source passage found.',
        rationale: contradiction ? 'Confirm which passage applies to this scope.' : quote ? 'Exact text from the original request.' : 'Ask the client for evidence.',
        checked: status === 'Confirmed', published_to_client: status !== 'Confirmed', is_blocker: contradiction, client_answer: '' };
    });
  }
  if (typeof module !== 'undefined') module.exports = { analyze };
  else root.BriefAudit = { analyze };
})(globalThis);
