// Splits a SQL file into statements on top-level semicolons. Semicolons inside
// comments (-- and /* */), quoted strings, quoted identifiers and dollar-quoted
// bodies never split a statement; comments are dropped from the output.
export function splitSqlStatements(text) {
  const statements = [];
  let current = "";
  let i = 0;
  const push = () => { const statement = current.trim(); if (statement) statements.push(statement); current = ""; };
  while (i < text.length) {
    const char = text[i], next = text[i + 1];
    if (char === "-" && next === "-") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (char === "/" && next === "*") {
      let depth = 1, j = i + 2;
      while (j < text.length && depth > 0) {
        if (text[j] === "/" && text[j + 1] === "*") { depth++; j += 2; }
        else if (text[j] === "*" && text[j + 1] === "/") { depth--; j += 2; }
        else j++;
      }
      if (depth > 0) throw new Error("Unterminated block comment in SQL.");
      current += " ";
      i = j;
      continue;
    }
    if (char === "'" || char === '"') {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === char && text[j + 1] === char) { j += 2; continue; }
        if (text[j] === char) break;
        j++;
      }
      if (j >= text.length) throw new Error("Unterminated quoted text in SQL.");
      current += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (char === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(text.slice(i))?.[0];
      if (tag) {
        const end = text.indexOf(tag, i + tag.length);
        if (end === -1) throw new Error("Unterminated dollar-quoted text in SQL.");
        current += text.slice(i, end + tag.length);
        i = end + tag.length;
        continue;
      }
    }
    if (char === ";") { push(); i++; continue; }
    current += char;
    i++;
  }
  push();
  return statements;
}
