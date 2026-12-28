#!/usr/bin/env node
import path from 'node:path';
import { createVerifier, refusal } from './core.js';
import { serve } from './mcp.js';

const limit = 16384;
const write = value => process.stdout.write(JSON.stringify(value)+'\n');

// One bounded request on stdin for the CLI. For MCP, one bounded JSON-RPC
// frame per line. Drain a bad frame without treating its suffix as a request.
async function* frames(lines) {
  const buffer = Buffer.alloc(limit);
  let n = 0;
  for await (const chunk of process.stdin) {
    let pos = 0;
    while (pos < chunk.length) {
      const end = lines ? chunk.indexOf(10,pos) : -1;
      const stop = end === -1 ? chunk.length : end;
      if (n+stop-pos <= limit) chunk.copy(buffer,n,pos,stop);
      n += stop-pos;
      if (end === -1) break;
      yield n > limit ? null : decode(buffer.subarray(0,n));
      n = 0;
      pos = end+1;
    }
  }
  if (!lines || n) yield n > limit ? null : decode(buffer.subarray(0,n));
}

function decode(data) {
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(data);
    const value = JSON.parse(text);
    // JSON.parse otherwise silently overwrites repeated contract keys.
    const stack = [];
    for (const m of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
      if (m[0] === '{') stack.push(new Set());
      else if (m[0] === '}') stack.pop();
      else if (/^\s*:/.test(text.slice(m.index+m[0].length))) {
        const keys = stack.at(-1), key = JSON.parse(m[0]);
        if (keys.has(key)) return null;
        keys.add(key);
      }
    }
    return value;
  } catch { return null; }
}

async function main(args) {
  const [op,flag,stateDir] = args;
  if (op === 'effect' && args.length === 1) {
    const {checkEffectInput} = await import('./effect.mjs');
    const {value} = await frames(false).next();
    const report = checkEffectInput(value);
    write(report);
    return {passed:0,failed:1,unverified:2}[report.status] ?? 3;
  }
  if (op==='trace' && args.length===3) {
    const {checkTrace}=await import('./trace.js');
    const {value}=await frames(false).next();
    const report=checkTrace({task:flag,run:stateDir},value);
    write(report);
    return {passed:0,failed:1,unverified:2}[report.status] ?? 3;
  }
  if (args.length !== 3 || !['begin','verify','mcp'].includes(op) ||
      flag !== '--state-dir' || !path.isAbsolute(stateDir)) {
    write(refusal('USAGE'));
    return 3;
  }
  const verifier = createVerifier({workspace:process.cwd(), stateDir});
  if (op === 'mcp') {
    await serve(frames(true),write,verifier.verify);
    return 0;
  }
  const {value} = await frames(false).next();
  const result = value === null ? refusal('INVALID_JSON') : await verifier[op](value);
  write(result);
  return {begun:0,passed:0,failed:1,unverified:2,error:3}[result.status] ?? 3;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch {
  write(refusal('IO_ERROR'));
  process.exitCode = 3;
}
