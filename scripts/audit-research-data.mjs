// Read-only data quality & SPSS workbook verification helper (Phase 5B).
// Inspects a SQLite store (never modifies it) and verifies:
// 1) Server-side knowledge score recomputation vs client-reported scores
// 2) Instrument completeness and version consistency
// 3) SPSS .xlsx variable naming rules, cell types, zero vs missing, and zero PII
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { buildResearchWorkbook } from '../server/admin-workbook.mjs';
import { createBackendStore } from '../server/backend-store.mjs';

const spssVarName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export function inspectResearchWorkbookBytes(bytes, forbiddenTokens = []) {
  const archive = unzipSync(bytes);
  const dataXml = strFromU8(archive['xl/worksheets/sheet1.xml']);
  const codebookXml = strFromU8(archive['xl/worksheets/sheet2.xml']);

  const rows = [];
  for (const rowMatch of dataXml.matchAll(/<row r="(\d+)">(.*?)<\/row>/gs)) {
    const rowNumber = Number(rowMatch[1]);
    const cells = new Map();
    for (const cellMatch of rowMatch[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(.*?)<\/c>/gs)) {
      const col = cellMatch[1];
      const attrs = cellMatch[2];
      const inner = cellMatch[3];
      if (attrs.includes('t="inlineStr"')) {
        const text = inner.match(/<t[^>]*>(.*?)<\/t>/s)?.[1] ?? '';
        cells.set(col, { type: 'string', value: text });
      } else {
        const num = inner.match(/<v>(.*?)<\/v>/s)?.[1];
        cells.set(col, { type: 'number', value: Number(num) });
      }
    }
    rows.push({ rowNumber, cells });
  }

  const headerRow = rows.find(r => r.rowNumber === 1);
  const variableNames = headerRow ? [...headerRow.cells.values()].map(c => c.value) : [];
  const invalidVariableNames = variableNames.filter(name => !spssVarName.test(name));
  const duplicateVariableNames = variableNames.filter((name, i) => variableNames.indexOf(name) !== i);

  const dataRows = rows.filter(r => r.rowNumber > 1);
  const nonNumericDataCells = [];
  let zeroCells = 0;
  for (const row of dataRows) {
    for (const [col, cell] of row.cells) {
      if (cell.type !== 'number' || !Number.isFinite(cell.value)) {
        nonNumericDataCells.push(`${col}${row.rowNumber}`);
      } else if (cell.value === 0) {
        zeroCells++;
      }
    }
  }

  const codebookEntries = [...codebookXml.matchAll(/<row r="(\d+)">/g)].length - 1;
  const leakedTokens = [];
  for (const xml of Object.values(archive)) {
    const content = strFromU8(xml);
    for (const token of forbiddenTokens) {
      if (token && content.includes(token)) leakedTokens.push(token);
    }
  }

  return {
    variableCount: variableNames.length,
    variableNames,
    codebookEntries,
    dataRowCount: dataRows.length,
    zeroCells,
    invalidVariableNames,
    duplicateVariableNames,
    nonNumericDataCells,
    leakedTokens: [...new Set(leakedTokens)],
    spssCompliant:
      variableNames.length === 77 &&
      codebookEntries === 77 &&
      invalidVariableNames.length === 0 &&
      duplicateVariableNames.length === 0 &&
      nonNumericDataCells.length === 0 &&
      leakedTokens.length === 0,
  };
}

export function auditStoreResearchReadiness(store, { limit = 500, forbiddenTokens = [] } = {}) {
  const quality = store.auditDataQuality();
  const research = store.players({ researchRows: true, limit });
  const workbookReport = research.rows.length > 0
    ? inspectResearchWorkbookBytes(buildResearchWorkbook(research.rows), forbiddenTokens)
    : null;
  return {
    quality,
    exportableRounds: research.total,
    withinSingleFileLimit: research.total <= limit,
    workbookReport,
  };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const [source, scope = 'demo'] = process.argv.slice(2);
  if (!source) {
    console.error('Usage: node scripts/audit-research-data.mjs <db.sqlite> [demo|live]');
    process.exit(2);
  }
  const store = createBackendStore(resolve(source), { scope });
  try {
    console.log(JSON.stringify(auditStoreResearchReadiness(store), null, 2));
  } finally {
    store.close();
  }
}
