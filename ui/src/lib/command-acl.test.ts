import ts from 'typescript';
import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import handlersSource from '../../../src-tauri/src/lib.rs?raw';
import manifestSource from '../../../src-tauri/build.rs?raw';
import modulesSource from '../../../src-tauri/src/modules.rs?raw';
import bridgeProtocol from '../../../bridge/src/protocol.ts?raw';

// Read production source, rather than executing the mocked IPC used by UI tests.
const shellSources = import.meta.glob<string>(['../**/*.{ts,tsx,js,svelte}', '!../**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true });
const moduleSources = import.meta.glob<string>(['../../../bridge/src/**/*.ts', '!../../../bridge/src/**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true });
const permissionSources = import.meta.glob<string>('../../../src-tauri/permissions/**/*.toml',
  { query: '?raw', import: 'default', eager: true });
const capabilitySources = import.meta.glob<string>('../../../src-tauri/capabilities/*.json',
  { query: '?raw', import: 'default', eager: true });

function arrayIn(source: string, pattern: RegExp): string[] {
  const match = source.match(pattern);
  if (!match) throw new Error(`Unsupported ACL source shape: ${pattern}`);
  return JSON.parse(`[${match[1].replace(/,\s*$/, '')}]`);
}
const handlers = handlersSource.match(/generate_handler!\s*\[([^\]]+)\]/)?.[1]
  .split(',').map(s => s.trim()).filter(Boolean).map(s => {
    if (!/^(\w+::)*\w+$/.test(s)) throw new Error(`Unsupported handler: ${s}`);
    return s.split('::').at(-1)!;
  });
if (!handlers?.length) throw new Error('No generate_handler! commands found');
const declared = new Set(arrayIn(manifestSource, /AppManifest::new\(\)\.commands\(&\[([\s\S]*?)\]/));
const bridgeCommands = new Map([...bridgeProtocol.matchAll(/^\s+(\w+):\s*'([^']+)'/gm)]
  .filter(match => match.index! > bridgeProtocol.indexOf('export const COMMANDS = {') &&
    match.index! < bridgeProtocol.indexOf('} as const;', bridgeProtocol.indexOf('export const COMMANDS = {')))
  .map(match => [match[1], match[2]]));

/** AST extraction handles generic types, comments, aliases and wrapper calls.
 * Unknown dynamic commands fail closed instead of disappearing from a regex.
 * Only the two existing, private one-hop forwarding wrappers accept a parameter.
 */
function invokedCommands(filename: string, source: string): string[] {
  if (filename.endsWith('.svelte')) {
    const component = parse(source);
    const scripts = [component.instance, component.module].flatMap(script => script
      ? [source.slice(script.content.start, script.content.end)] : []);
    // Inline handlers/template expressions can invoke IPC too. Keep them in the
    // same extraction unit as script imports so renamed imports still resolve.
    function templateCalls(value: unknown) {
      if (!value || typeof value !== 'object') return;
      const node = value as { type?: string; start?: number; end?: number };
      if (node.type === 'CallExpression' && node.start !== undefined && node.end !== undefined) {
        scripts.push(`${source.slice(node.start, node.end)};`);
        return;
      }
      Object.values(value).forEach(templateCalls);
    }
    templateCalls(component.html);
    source = scripts.join('\n');
  }
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true,
    filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const aliases = new Set(['invoke']);
  const nodes: ts.Node[] = [];
  function visit(node: ts.Node) { nodes.push(node); ts.forEachChild(node, visit); }
  visit(file);
  const isInvoke = (node: ts.Node): boolean => ts.isIdentifier(node) ? aliases.has(node.text) :
    ts.isPropertyAccessExpression(node) ? node.name.text === 'invoke' :
    ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression) && node.argumentExpression.text === 'invoke';
  // Imports/destructuring and local aliases, including alias chains.
  let changed = true;
  while (changed) {
    const before = aliases.size;
    for (const node of nodes) {
      if (ts.isImportSpecifier(node) && (node.propertyName?.text ?? node.name.text) === 'invoke') aliases.add(node.name.text);
      if (ts.isBindingElement(node) && (node.propertyName?.getText(file) ?? node.name.getText(file)) === 'invoke' && ts.isIdentifier(node.name)) aliases.add(node.name.text);
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && isInvoke(node.initializer)) aliases.add(node.name.text);
    }
    changed = aliases.size !== before;
  }
  const commands: string[] = [];
  for (const node of nodes) {
    if (!ts.isCallExpression(node) || !isInvoke(node.expression)) continue;
    const arg = node.arguments[0];
    if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
      commands.push(arg.text);
    } else if (arg && ts.isPropertyAccessExpression(arg) && arg.expression.getText(file) === 'COMMANDS') {
      const command = bridgeCommands.get(arg.name.text);
      if (!command) throw new Error(`${filename}: unknown bridge command ${arg.getText(file)}`);
      commands.push(command);
    } else {
      let parent: ts.Node | undefined = node.parent;
      while (parent && !ts.isFunctionDeclaration(parent)) parent = parent.parent;
      const forwarding = (filename === './platform.ts' || filename === './updater.svelte.ts') &&
        parent && ts.isFunctionDeclaration(parent) && parent.name?.text === 'invoke' &&
        arg && ts.isIdentifier(arg) && arg.text === parent.parameters[0]?.name.getText(file) &&
        !parent.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword) &&
        ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'invoke';
      if (!forwarding) throw new Error(`${filename}: unresolved IPC command ${arg?.getText(file) ?? '(missing)'}`);
    }
  }
  return commands;
}

type Permission = { allow: string[]; deny: string[] };
const permissions = new Map<string, Permission>();
for (const [filename, source] of Object.entries(permissionSources)) {
  // These source files use explicit permissions, not permission sets. Fail if
  // that changes so the guard cannot silently ignore a new ACL representation.
  if (/\[\[(?:set|default)\]\]|^\[default\]/m.test(source)) throw new Error(`Expand permission sets in ${filename}`);
  for (const block of source.split('[[permission]]').slice(1)) {
    const id = block.match(/identifier\s*=\s*"([^"]+)"/)?.[1];
    if (!id) throw new Error(`Missing permission identifier in ${filename}`);
    const commands = (kind: string) => block.includes(`commands.${kind}`)
      ? arrayIn(block, new RegExp(`commands\\.${kind}\\s*=\\s*\\[([^\\]]*)\\]`)) : [];
    const permission = { allow: commands('allow'), deny: commands('deny') };
    // Theme's hand-written descriptions and generated permissions share IDs.
    if (permissions.has(id)) expect(permissions.get(id), `Duplicate ${id}`).toEqual(permission);
    permissions.set(id, permission);
  }
}
type Capability = { webviews?: string[]; windows?: string[]; permissions: (string | { identifier: string })[] };
const capabilities: Capability[] = Object.values(capabilitySources).map(source => JSON.parse(source));
function grantsFor(webview: string): Set<string> {
  // Window-wide grants would also authorize module webviews: forbid that here.
  expect(capabilities.every(cap => !cap.windows?.length), 'Use webview-scoped capabilities').toBe(true);
  return new Set(capabilities.filter(cap => cap.webviews?.includes(webview))
    .flatMap(cap => cap.permissions.map(permission => typeof permission === 'string' ? permission : permission.identifier)));
}
function allowed(command: string, grants: Set<string>): boolean {
  // No direct plugin invokes exist today. Future plugin calls must resolve their
  // permission/default sets explicitly here; they are exempt only from app registration.
  if (command.startsWith('plugin:')) throw new Error(`Resolve plugin ACL for ${command}`);
  const granted = [...grants].map(id => permissions.get(id)).filter((p): p is Permission => !!p);
  return granted.some(p => p.allow.includes(command)) && !granted.some(p => p.deny.includes(command));
}
function problems(commands: Iterable<string>, grants: Set<string>): string[] {
  return [...new Set(commands)].flatMap(command => [
    ...(!command.startsWith('plugin:') && !handlers!.includes(command) ? [`${command}: missing generate_handler! registration`] : []),
    ...(!command.startsWith('plugin:') && !declared.has(command) ? [`${command}: missing AppManifest declaration`] : []),
    ...(!allowed(command, grants) ? [`${command}: not allowed for calling webview`] : []),
  ]);
}
const shellCommands = Object.entries(shellSources).flatMap(([name, source]) => invokedCommands(name, source));
const moduleCommands = Object.entries(moduleSources).flatMap(([name, source]) => invokedCommands(name, source));

describe('source IPC registration and webview ACL', () => {
  it('declares every registered handler in the build manifest', () => {
    expect(handlers.filter(command => !declared.has(command))).toEqual([]);
  });
  it('allows every shell invocation in shell-scoped capabilities (including updates.json)', () => {
    expect(shellCommands).toContain('api_read_post');
    expect(problems(shellCommands, grantsFor('shell'))).toEqual([]);
  });
  it('allows every bridge invocation for each module webview, locally and remotely', () => {
    expect(new Set(moduleCommands)).toEqual(new Set(bridgeCommands.values()));
    const remote = new Set([...modulesSource.matchAll(/\.permission\("([^"]+)"\)/g)].map(match => match[1]));
    expect(remote.size).toBeGreaterThan(0);
    for (const webview of ['module-images', 'module-sessions', 'module-people']) {
      expect(problems(moduleCommands, grantsFor(webview)), webview).toEqual([]);
    }
    expect(problems(moduleCommands, remote), 'remote modules').toEqual([]);
  });
  it('keeps api_read_post and all other shell commands unavailable to modules', () => {
    const remote = new Set([...modulesSource.matchAll(/\.permission\("([^"]+)"\)/g)].map(match => match[1]));
    for (const grants of [remote, ...['module-images', 'module-sessions', 'module-people'].map(grantsFor)]) {
      expect(allowed('api_read_post', grants)).toBe(false);
      expect([...handlers].filter(command => allowed(command, grants)).sort()).toEqual([...new Set(moduleCommands)].sort());
    }
  });
  it('extracts nested generics, import aliases, destructuring and member calls', () => {
    expect(invokedCommands('fixture.ts', `
      import { invoke as ipc } from '@tauri-apps/api/core';
      const call = ipc; call<Array<{ a: string }>>('one');
      const { invoke: send } = core; send('two');
      core.invoke('three'); core['invoke']('four');
    `)).toEqual(['one', 'two', 'three', 'four']);
    expect(invokedCommands('fixture.svelte', '<script lang="ts">invoke<string>("five")</script>')).toEqual(['five']);
    expect(invokedCommands('fixture.svelte', `<script lang="ts">import { invoke as ipc } from '@tauri-apps/api/core';</script>
      <button onclick={() => ipc('six')}>Run</button>{ipc('seven')}`)).toEqual(['six', 'seven']);
  });
  it('fails on unresolved dynamic commands rather than skipping wrappers', () => {
    expect(() => invokedCommands('fixture.ts', 'function request(name: string) { return core.invoke(name); }')).toThrow('unresolved IPC command name');
  });
  it('detects a grant for the wrong webview and an explicit denial', () => {
    expect(problems(['api_read_post'], grantsFor('module-images'))).toContain('api_read_post: not allowed for calling webview');
    expect(allowed('api_get', new Set(['allow-api-get', 'deny-api-get']))).toBe(false);
    expect(problems(['nonexistent_command'], new Set())).toEqual([
      'nonexistent_command: missing generate_handler! registration',
      'nonexistent_command: missing AppManifest declaration',
      'nonexistent_command: not allowed for calling webview',
    ]);
  });
});
