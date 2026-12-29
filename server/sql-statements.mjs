// Schema-only test loader: preserve trigger BEGIN/CASE/END bodies, comments and
// quoted semicolons instead of treating every line-ending semicolon as a split.
export function splitSqlStatements(sql) {
  const result = [];
  let start = 0, i = 0, depth = 0, body = false;
  let words = [], trigger = false;
  while (i < sql.length) {
    const c = sql[i], next = sql[i + 1];
    if (c === '-' && next === '-') { i = sql.indexOf('\n', i + 2); if (i < 0) break; continue; }
    if (c === '/' && next === '*') { const end = sql.indexOf('*/', i + 2); if (end < 0) throw new Error('Unclosed SQL comment'); i = end + 2; continue; }
    if (["'", '"', '`', '['].includes(c)) {
      const end = c === '[' ? ']' : c; i++;
      while (i < sql.length) {
        if (sql[i++] === end) { if (sql[i] === end && end !== ']') i++; else break; }
      }
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const word = /^[A-Za-z_]+/.exec(sql.slice(i))[0].toUpperCase(); i += word.length;
      words.push(word);
      trigger ||= words[0] === 'CREATE' && (words[1] === 'TRIGGER' ||
        (['TEMP','TEMPORARY'].includes(words[1]) && words[2] === 'TRIGGER'));
      if (trigger && word === 'BEGIN') { body = true; depth++; }
      else if (trigger && body && word === 'CASE') depth++;
      else if (trigger && body && word === 'END') depth--;
      continue;
    }
    i++;
    if (c === ';' && (!trigger || (body && depth === 0))) {
      result.push(sql.slice(start, i).trim()); start = i;
      words = []; trigger = false; body = false; depth = 0;
    }
  }
  if (sql.slice(start).replace(/--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\//g, '').trim()) result.push(sql.slice(start).trim());
  return result;
}
