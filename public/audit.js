(function (root) {
  const fields = [
    ['Core deliverable', 'What should users be able to do in v1?', /\b(?:build|create|develop|need|want|banao)\b[^.!?\n]{3,180}|[^.!?\n]{3,180}\bchahiye\b/gi],
    ['Target platform', 'Which platforms should v1 support?', /\b(?:website|web app|mobile app|android|ios|portal|app)\b/gi],
    ['Delivery milestone & date', 'What is the target delivery date?', /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|asap|soon|jaldi|kal tak|\d+\s*(?:days?|weeks?)|\d{4}-\d{2}-\d{2})\b/gi],
    ['Budget', 'What is the approved budget?', /(?:₹|\bINR\s*|\bRs\.?\s*)\d[\d,]*(?:\s*k\b)?/gi],
    ['Payment method', 'Which payment methods are in scope?', /\b(?:no online payments?|online payments?|cash on delivery|UPI)\b/gi],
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
      const quote = quotes[0] || '';
      const ambiguous = contradiction || (index === 1 && (values.size > 1 || /^(app|mobile app)$/i.test(quote))) ||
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
