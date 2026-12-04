import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Vitest runs with the UI package as its root, as does svelte-check.
const uiRoot = ts.sys.resolvePath('.').replaceAll('\\', '/');
const config = ts.readConfigFile(`${uiRoot}/tsconfig.json`, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, uiRoot);

/** Inspect syntax, never execute fixture dependencies in Vitest's Svelte runtime. */
function runtimeImports(filename: string, source: string): string[] {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  function add(node: ts.Node | undefined) {
    if (!node || !(ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
      throw new Error(`${filename}: unresolved runtime import ${node?.getText(file) ?? '(missing)'}`);
    }
    imports.push(node.text);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause?.isTypeOnly) return;
      const bindings = clause?.namedBindings;
      if (!clause?.name && bindings && ts.isNamedImports(bindings) &&
        bindings.elements.length && bindings.elements.every(item => item.isTypeOnly)) return;
      add(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (node.isTypeOnly) return;
      if (node.exportClause && ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length && node.exportClause.elements.every(item => item.isTypeOnly)) return;
      add(node.moduleSpecifier);
    } else if (ts.isImportEqualsDeclaration(node)) {
      if (!node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)) add(node.moduleReference.expression);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require')) add(node.arguments[0]);
      // Playwright serializes this inline callback into the browser. Only skip
      // that argument, never Node-side arguments or arbitrary evaluate methods.
      const browserCallback = ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'page' &&
        ['evaluate', 'evaluateHandle', 'addInitScript'].includes(node.expression.name.text) &&
        node.arguments[0] && (ts.isArrowFunction(node.arguments[0]) || ts.isFunctionExpression(node.arguments[0]));
      if (browserCallback) {
        visit(node.expression);
        node.arguments.slice(1).forEach(visit);
        return;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return imports;
}

function assertNodeSafe(entries: string[], host: ts.ModuleResolutionHost = ts.sys): number {
  const visited = new Set<string>();
  const cache = ts.createModuleResolutionCache(uiRoot, name => name, options);
  function walk(filename: string, chain: string[]) {
    const path = [...chain, filename.startsWith(`${uiRoot}/`) ? filename.slice(uiRoot.length + 1) : filename];
    if (/\.svelte\.ts$|-api\.ts$/.test(filename)) {
      throw new Error(`Playwright runtime imports a browser/API module:\n${path.join(' -> ')}`);
    }
    if (visited.has(filename)) return;
    visited.add(filename);
    if (filename.endsWith('.json')) return;
    const source = host.readFile(filename);
    if (source === undefined) throw new Error(`Cannot read runtime module: ${path.join(' -> ')}`);
    for (const specifier of runtimeImports(filename, source)) {
      // Node builtins and installed packages are boundaries; resolve project
      // paths (including configured aliases) with the actual UI TS options.
      if (specifier.startsWith('node:')) continue;
      const resolved = ts.resolveModuleName(specifier, filename, options, host, cache).resolvedModule;
      if (!resolved) throw new Error(`Unresolved runtime import:\n${path.join(' -> ')} -> ${specifier}`);
      if (resolved.isExternalLibraryImport) continue;
      if (resolved.resolvedFileName.endsWith('.d.ts')) {
        throw new Error(`Runtime import resolves only to types:\n${path.join(' -> ')} -> ${specifier}`);
      }
      walk(resolved.resolvedFileName.replaceAll('\\', '/'), path);
    }
  }
  entries.forEach(filename => walk(filename, []));
  return visited.size;
}

describe('Playwright Node runtime import boundary', () => {
  it('keeps every spec, helper and fixture free of rune and API dependencies', () => {
    const entries = ts.sys.readDirectory(`${uiRoot}/tests`, ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'])
      .filter(filename => !/\.d\.[cm]?ts$/.test(filename)).sort();
    expect(entries.length).toBeGreaterThan(0);
    const modules = assertNodeSafe(entries);
    console.info(`Playwright import boundary: ${entries.length} entry files, ${modules} project runtime modules`);
  });

  function checkFixture(files: Record<string, string>): number {
    const directory = `${uiRoot}/__import_boundary_fixture__`;
    const sources = new Map(Object.entries(files).map(([name, source]) => [`${directory}/${name}`, source]));
    return assertNodeSafe([`${directory}/entry.ts`], {
      fileExists: filename => sources.has(filename),
      readFile: filename => sources.get(filename),
    });
  }

  it.each(['oversight.svelte.ts', 'review-results-api.ts'])('reports transitive runtime re-exports to %s', target => {
    expect(() => checkFixture({
      'entry.ts': "import { value } from './pure.js';",
      'pure.ts': `export { value } from './${target.replace(/\.ts$/, '')}';`,
      [target]: 'export const value = 1;',
    })).toThrow(new RegExp(`entry\\.ts -> .*pure\\.ts -> .*${target.replaceAll('.', '\\.')}`));
  });

  it('allows type-only imports, exports and import types, including mixed declarations', () => {
    expect(checkFixture({
      'entry.ts': `import type Store from './oversight.svelte';
        import { type Reply } from './review-results-api';
        export type * from './review-results-api';
        export { type Reply } from './review-results-api';
        type Inline = import('./review-results-api').Reply;
        import { value, type Shape } from './pure';
        export { value, type Shape } from './pure';`,
      'pure.ts': "export const value = 1; export type Shape = string; import './entry';",
    })).toBe(2);
  });

  it.each(["import './bad-api';", "export * from './bad-api';", "import('./bad-api');",
    "require('./bad-api');", "import api = require('./bad-api');"])('rejects runtime edge %s', source => {
    expect(() => checkFixture({ 'entry.ts': source, 'bad-api.ts': 'export const value = 1;' })).toThrow('bad-api.ts');
  });

  it('fails closed on unresolved local imports and computed Node imports', () => {
    expect(() => checkFixture({ 'entry.ts': "import './missing';" })).toThrow('Unresolved runtime import');
    expect(() => checkFixture({ 'entry.ts': 'import(path);' })).toThrow('unresolved runtime import path');
  });

  it('excludes inline browser callbacks but still checks their Node-side arguments', () => {
    const source = 'page.evaluate(() => { const path = "/src/lib/identity.svelte.ts"; return import(path); }';
    expect(checkFixture({ 'entry.ts': `${source});` })).toBe(1);
    expect(() => checkFixture({ 'entry.ts': `${source}, require("./bad-api"));`,
      'bad-api.ts': 'export const value = 1;' })).toThrow('bad-api.ts');
  });
});
