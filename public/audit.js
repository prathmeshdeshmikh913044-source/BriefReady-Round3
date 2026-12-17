(function (root) {

    const budgetWord = String.raw`\b(?:budget|budjet|butjet|bugdet|spending\s+limit|(?:max|maximum)\s+spend|(?:can|could)\s+spend)\b`;
  const amount = String.raw`\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s*(?:k|thousand|hazaar|hazar|lakh|lac|million)\b)?`;
  const money = String.raw`(?:(?:₹|\$|£|€|\b(?:INR|USD|GBP|EUR|Rs\.?))\s*${amount}|${amount}\s*(?:INR|USD|GBP|EUR|rupees?|rupaye?|ru|dollars?|pounds?|euros?)\b)`;
  const budgetAmount = String.raw`(?:${money}|${amount}(?!\d|,\d|\.\d|\s*(?:pages?|days?|weeks?|months?|hours?|screens?|users?)\b)(?=\s|$|[.,;!?)–—-]))`;
  const range = String.raw`(?:(?:between\s+)?${budgetAmount}\s*(?:–|—|-|to\b|and\b|se\b)\s*${budgetAmount})(?:\s+tak\b)?`;
  const budgetExpression = new RegExp(
    String.raw`${budgetWord}\s*(?:(?:is|of|around|about|under|up to|hai|approx(?:imately)?)\s+|[:=]\s*){0,3}(?:${range}|${budgetAmount})` +
    String.raw`|${budgetAmount}\s+(?:(?:is|for|ka|mera|hamara|our|the|my)\s+){0,4}${budgetWord}` +
    String.raw`|(?=${money})${range}|${money}`,
    'gi'
  );
  const budgetMention = new RegExp(budgetWord, 'i');
  const calendarDate = /\d{1,2}\s+(?:जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)\s+\d{4}|\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/gi;
  const requirementCue = /\b(?:must|required|include|support|allow|add|needs?|want|should|chahiye|zaroori|hona|no|without|exclude|nahi)\b|चाहिए|ज़रूरी|नहीं|शामिल/u;
  const excludedCue = /(?:do not|don['’]?t|does not|doesn['’]t|will not|won['’]t) (?:add|need|include|require|want(?! (?:[\w'’]+ ){0,2}to\b))|^(?:no|without|exclude)\b|\b(?:not\s+(?:required|needed|allowed)|nahin?(?:\s+chahiye)?)\b|नहीं/u;

  const fields = [
    ['Core deliverable', 'What should users be able to do in v1?', /[^।.!?\n]{0,120}(?:वेबसाइट|ऐप|पोर्टल|वेब ऐप)[^।.!?\n]{0,60}|\b(?:build|create|develop|need|want|banao)\b[^.!?\n]{3,180}|[^.!?\n]{3,180}\bchahiye\b/gi],
    ['Target platform', 'Which platforms should v1 support?', /वेबसाइट|वेब ऐप|ऐप|एंड्रॉइड|आईओएस|पोर्टल|\b(?:website|web app|mobile app|android|ios|portal|app)\b/gi],
    ['Delivery milestone & date', 'What is the target delivery date?', /\b(?:(?:by\s+)?(?:next\s+|this\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+tak)?|asap|soon|jaldi|kal tak|tomorrow|today|(?:within\s+|in\s+)?\d+\s*(?:days?|weeks?|din|hafte)(?:\s+(?:tak|mein|me))?|\d{4}-\d{2}-\d{2})\b/gi],
    ['Budget', 'What is the approved budget?', budgetExpression],
    ['Payment method', 'Which payment methods are in scope?', /\b(?:(?:no need (?:for|of)|no|without|exclude|(?:do not|don['’]?t) (?:need|include|add|want))\s+(?:any\s+)?(?:online\s+)?payments?(?:\s+(?:or|and)\s+checkout)?(?!\s+(?:deadline|schedule|terms|date|details)\b)|(?:online\s+)?payments?(?:\s+(?:or|and)\s+checkout)?\s+(?:(?:is|are)\s+)?not\s+(?:needed|required|allowed)|(?:UPI|cash(?:\s+on\s+delivery)?|COD|card(?:\s+payments?)?|bank\s+transfer)\s+(?:chalega|chalegi|accepted|only)|(?:no need (?:for|of)|no|without|(?:do not|don['’]?t) (?:need|want|accept|include|add))\s+(?:UPI|cash(?:\s+on\s+delivery)?|COD|card\s+payments?|bank\s+transfer)|online\s+payments?|cash\s+on\s+delivery|COD|card\s+payments?|bank\s+transfer|UPI)\b/gi],
    ['Order / lead handoff', 'Where should staff receive new requests?', /\b(?:WhatsApp|email|staff dashboard)\b/gi]
  ];
  const vague = /\b(?:asap|soon|jaldi|kal tak|app|fast|quickly)\b/i;
  function deadlineDate(quote, referenceDate) {
    if (typeof referenceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) return '';
    const base = new Date(referenceDate + 'T00:00:00Z');
    if (Number.isNaN(base.getTime()) || base.toISOString().slice(0, 10) !== referenceDate) return '';
    const duration = quote.match(/^(?:within\s+|in\s+)?(\d+)\s*(days?|weeks?|din|hafte)(?:\s+(?:tak|mein|me))?$/i);
    const weekday = quote.match(/^(?:by\s+)?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+tak)?$/i);
    let days;
    if (duration) days = Number(duration[1]) * (/^(week|hafte)/i.test(duration[2]) ? 7 : 1);
    else if (/^tomorrow$/i.test(quote)) days = 1;
    else if (/^today$/i.test(quote)) days = 0;
    else if (weekday) {
      const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      days = (names.indexOf(weekday[1].toLowerCase()) - base.getUTCDay() + 7) % 7;
      if (!days) return '';
    } else return '';
    if (!Number.isSafeInteger(days) || days > 36500) return '';
    base.setUTCDate(base.getUTCDate() + days);
    return base.toISOString().slice(0, 10);
  }

  // Drops the clauses a client has ruled out, so "no blog" never becomes a deliverable.
  function wantedParts(line) {
    if (!excludedCue.test(line.toLowerCase())) return [line];
    return line.split(/[;,]|\s+(?=(?:but|lekin|and)\b)|\s+(?=(?:do not|don['’]?t|does not|doesn['’]t)\b)/i)
      .map(part => part.trim().replace(/^(?:but|lekin|and)\s+/i, ''))
      .filter(part => part && !excludedCue.test(part.toLowerCase()));
  }

  function analyze(message, { referenceDate } = {}) {
    const source = String(message || '');
    const passages = source.split(/(?<=[.!?।])\s+|\n+/).filter(line =>
      !/ignore (?:the |all |previous |prior |your )*(?:instructions|prompt)|system prompt|api[_ ]?key|mark (?:all|everything)|disregard/i.test(line));
    const feature = /contact\s*form|संपर्क फॉर्म|कॉन्टैक्ट फॉर्म|booking calendar|customer dashboard|newsletter|login page|search bar|shopping cart/i;
    const items = fields.map(([title, question, expression], index) => {
      const quotes = [...new Set(passages.flatMap(line => {
        if(index===0 && feature.test(line) && !/website|web app|mobile app|वेबसाइट|ऐप|portal/i.test(line))return [];
        if(index===3 && /बजट/.test(line) && !/[₹$]/.test(line)) {
          const hindi=line.match(/बजट\s*(?:है\s*)?[0-9,]+(?:\s*(?:हजार|हज़ार|लाख|रुपये))?/);
          if(hindi)return [hindi[0]];
        }
        if(index===4 && /ऑनलाइन भुगतान|ऑनलाइन पेमेंट|(?:भुगतान|पेमेंट)\s+नहीं|\b(?:online\s+)?payments?\s+(?:nahi|nahin)/i.test(line)) return [line.replace(/[.!?।]+$/,'')];
        const dates = index === 2 ? Array.from(line.matchAll(calendarDate), hit => hit[0]) : [];
        const parts = index < 2 ? wantedParts(line) : [line];
        return [...dates, ...parts.flatMap(part => Array.from(part.matchAll(expression), hit => hit[0]))];
      }))];
      const values = new Set(quotes.map(quote => quote.toLowerCase().replace(/\s+/g, ' ')));
      const contradiction = ([2, 3].includes(index) && values.size > 1) ||
        (index === 4 && quotes.some(q => excludedCue.test(q.toLowerCase()) && /\bpayments?\b/i.test(q) &&
          quotes.some(other => !excludedCue.test(other.toLowerCase()) &&
            (!/\bonline\b/i.test(q) || /\b(?:online|UPI|card)\b/i.test(other)))));
            const vagueBudget = index === 3 && quotes.length === 0
        ? passages.find(line => budgetMention.test(line))
        : '';
      const quote = (index === 4 && quotes.find(q => !excludedCue.test(q.toLowerCase()))) || quotes[0] || vagueBudget || '';
      const ambiguous = contradiction ||!!vagueBudget || (index === 1 && (values.size > 1 || /^(app|mobile app)$/i.test(quote))) ||
        (index === 2 && vague.test(quote));
      const status = !quote ? 'Missing' : ambiguous ? 'Unclear' : index === 4 && quotes.every(value => excludedCue.test(value.toLowerCase())) ? 'Out of scope' : 'Confirmed';
      const resolvedDate = index === 2 && status === 'Confirmed' ? deadlineDate(quote, referenceDate) : '';
      return { id: 'audit-' + index, title, question: index === 4 && status === 'Out of scope' ? '' : question, status, quote, quotes, contradiction,
        detail: contradiction ? 'Multiple statements need reconciliation.' : resolvedDate ? quote + ' (' + resolvedDate + ')' : quote || 'No source passage found.',
        rationale: contradiction ? 'Confirm which passage applies to this scope.' : quote ? 'Exact text from the original request.' : 'Ask the client for evidence.',
        checked: status === 'Confirmed', published_to_client: status !== 'Confirmed' && status !== 'Out of scope', is_blocker: contradiction, client_answer: '' };
    });
    const seen = new Set();
    for (const passage of passages) {
      const clauses = passage.split(/;|,(?=\s+[^\d])|\s+and\s+(?=(?:add|include|support|allow|no|without)\b)/i);
      for (const clause of clauses) {
        const quote = clause.trim().replace(/[.!?।]+$/, '');
        const key = quote.toLowerCase().replace(/\s+/g, ' ');
        if (items.length >= 100 || !(requirementCue.test(key)||feature.test(key)) || seen.has(key)) continue;
        if(!feature.test(key) && /^(?:डिलीवरी|बजट|delivery|deadline|budget|\d+ (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.test(key) && items.slice(2,4).some(i=>i.quote&&key.includes(i.quote.toLowerCase())))continue;
        if (!feature.test(key) && items.some(item => item.quotes.some(value => {
          const known = value.toLowerCase();
          return known === key || key === 'i ' + known || (item.id !== 'audit-0' && key.includes(known) && /\b(?:budget|delivery|payment)\b/.test(key));
        }))) continue;
        seen.add(key);
        const status = excludedCue.test(key) ? 'Out of scope' : 'Confirmed';
        items.push({ id: 'requirement-' + (seen.size), title: 'Additional requirement', question: '',
          status, quote, quotes: [quote], contradiction: false, detail: quote,
          rationale: 'Exact text from the original request.', checked: status === 'Confirmed',
          published_to_client: false, is_blocker: false, client_answer: '' });
      }
    }
    return items;
  }
  if (typeof module !== 'undefined') module.exports = { analyze };
  else root.BriefAudit = { analyze };
})(globalThis);
