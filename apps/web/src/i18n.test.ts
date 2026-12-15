import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { en } from './locales/en';
import { enServerPatterns } from './locales/en-server';

const SRC = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const CJK = /[一-鿿]/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) sourceFiles(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name) && !p.includes('locales')) out.push(p);
  }
  return out;
}

/** 所有 tr('…') 的 key，以及没有包在 tr() 里的界面中文 */
function scan() {
  const keys = new Map<string, string>();
  const bare: string[] = [];
  for (const file of sourceFiles(SRC)) {
    if (file.endsWith('i18n.ts')) continue;
    const sf = ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const where = (n: ts.Node) =>
      `${path.relative(SRC, file)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.expression.getText() === 'tr') {
        const a = n.arguments[0];
        if (a && ts.isStringLiteralLike(a)) keys.set(a.text, where(n));
        n.arguments.slice(1).forEach(visit);
        return;
      }
      if (ts.isJsxText(n) && CJK.test(n.text)) bare.push(`${where(n)} ${n.text.trim()}`);
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return { keys, bare };
}

it('后端报的 API key 错误能翻成英文', () => {
  const msg =
    'API key 无效或已失效，请到设置里检查（401 Authentication Fails, Your api key is invalid (request_id: abc)）';
  const hit = enServerPatterns.find(([re]) => re.test(msg))!;
  expect(msg.replace(hit[0], hit[1])).toMatch(/^Invalid or expired API key; check it in Settings/);
});

describe('界面翻译', () => {
  const { keys, bare } = scan();

  it('每条界面文案都有英文', () => {
    const missing = [...keys].filter(([k]) => en[k] === undefined).map(([k, at]) => `${at} ${k}`);
    expect(missing).toEqual([]);
  });

  it('英文保留了同样的占位符', () => {
    const bad = [...keys.keys()].filter((k) => {
      const ph = (s: string) =>
        [...s.matchAll(/\{\d+\}/g)]
          .map((m) => m[0])
          .sort()
          .join();
      return en[k] !== undefined && ph(k) !== ph(en[k]);
    });
    expect(bad).toEqual([]);
  });

  it('JSX 里没有漏包 tr() 的中文', () => {
    expect(bare).toEqual([]);
  });

  it('英文词典里没有已经不用的条目', () => {
    const unused = Object.keys(en).filter((k) => !keys.has(k));
    expect(unused).toEqual([]);
  });
});
