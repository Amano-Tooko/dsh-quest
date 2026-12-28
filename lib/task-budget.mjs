// Optional trusted-host API. SQLite is loaded only by this subpath.
// One task owns one file in a private local state directory. No auto-create
// when reopening a task, no counters scoped to a replaceable attempt/run ID.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hash, roots } from '../plugins/quest-verifier/roots.js';

const id = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(s);
const natural = v => Number.isSafeInteger(v) && v>=0;
const object = o => o && Object.getPrototypeOf(o)===Object.prototype;
const keys = (o,fields) => object(o) && Object.keys(o).every(k=>fields.includes(k));
const denied = code => ({allowed:false,code});
const rejected = code => ({accepted:false,code});
const fields=['steps','retries','costMicros'];

function location({workspace,stateDir,task}) {
  if (!id(task) || !stateDir) throw Error();
  const {ws,state}=roots(workspace,stateDir);
  const owner=hash(JSON.stringify([ws.id,state.id,task]));
  return {owner,file:path.join(state.path,'qb1-'+owner+'.sqlite')};
}

function connect(file) {
  const st=fs.lstatSync(file);
  if (!st.isFile() || st.nlink!==1 || path.relative(file,fs.realpathSync.native(file))) throw Error();
  const db=new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF');
    return db;
  } catch (e) { db.close(); throw e; }
}

// Enrollment is a separate host decision. Never retry by deleting old state.
export function createBudget(options, limits) {
  if (!keys(limits,fields) || !Object.values(limits).length || !Object.values(limits).every(natural))
    throw Error('INVALID_LIMITS');
  try {
    const {file,owner}=location(options);
    fs.closeSync(fs.openSync(file,'wx',0o600));
    const db=connect(file);
    try {
      db.exec('BEGIN IMMEDIATE;'+
        'CREATE TABLE policy (owner TEXT PRIMARY KEY, steps INTEGER, retries INTEGER, costMicros INTEGER) STRICT;'+
        'CREATE TABLE calls (id TEXT PRIMARY KEY, run TEXT NOT NULL, operation TEXT NOT NULL,'+
        ' retry INTEGER NOT NULL CHECK(retry IN (0,1)), bound INTEGER CHECK(bound>=0), actual INTEGER CHECK(actual>=0)) STRICT;'+
        'CREATE INDEX operations ON calls(operation);');
      db.prepare('INSERT INTO policy VALUES (?,?,?,?)').run(owner,...fields.map(k=>limits[k]??null));
      db.exec('COMMIT');
    } finally { db.close(); }
  } catch { throw Error('BUDGET_NOT_CREATED'); }
  return openBudget(options);
}

export function openBudget(options) {
  const scope={...options};
  let initial;
  try { initial=location(scope); } catch { throw Error('BUDGET_UNAVAILABLE'); }
  const transact=fn=>{
    const {owner,file}=location(scope);
    if (initial.owner!==owner || initial.file!==file) throw Error();
    const db=connect(file);
    try {
      db.exec('BEGIN IMMEDIATE');
      const caps=db.prepare('SELECT steps,retries,costMicros FROM policy WHERE owner=?').get(owner);
      if (!caps || !fields.some(k=>natural(caps[k])) ||
          fields.some(k=>caps[k]!==null && !natural(caps[k]))) throw Error();
      const result=fn(db,caps);
      db.exec('COMMIT');
      return result;
    } finally { db.close(); } // rollback on error; no permit escapes a failed commit
  };
  function totals(db,caps) {
    const metered=caps.costMicros!==null;
    const row=db.prepare(
      'SELECT count(*) AS steps, coalesce(sum(retry),0) AS retries,'+
      ' coalesce(sum(actual),0) AS spent, coalesce(sum(CASE WHEN actual IS NULL THEN bound END),0) AS held,'+
      ' count(bound) AS bounded, count(bound)-count(actual) AS unsettled,'+
      ' count(CASE WHEN actual>bound THEN 1 END) AS overruns FROM calls'
    ).get();
    if (row.bounded!==(metered?row.steps:0) || !natural(row.spent+row.held)) throw Error();
    return {limits:{...caps},steps:row.steps,retries:row.retries,
      spentMicros:metered?row.spent:null,heldMicros:metered?row.held:null,
      unsettled:metered?row.unsettled:null,overrun:row.overruns>0};
  }
  function status() {
    try { return transact(totals); } catch { throw Error('BUDGET_UNAVAILABLE'); }
  }
  // 'call' uniquely names a physical attempt across this whole task. The
  // logical kind/op pair stays constant across retries, including new runs.
  function reserve(input) {
    if (!keys(input,['call','run','kind','op','upperMicros']) ||
        !id(input.call) || !id(input.run) || !id(input.op) ||
        !['read','write','tool'].includes(input.kind)) return denied('INVALID_CALL');
    try {
      return transact((db,caps)=>{
        const usage=totals(db,caps);
        const call=hash(input.call);
        if (db.prepare('SELECT 1 FROM calls WHERE id=?').get(call)) return denied('DUPLICATE_CALL');
        if (usage.overrun) return denied('BOUND_BREACH');
        const operation=hash(input.kind+':'+input.op);
        const retry=!!db.prepare('SELECT 1 FROM calls WHERE operation=? LIMIT 1').get(operation);
        if (caps.steps!==null && usage.steps>=caps.steps) return denied('STEP_LIMIT');
        if (retry && caps.retries!==null && usage.retries>=caps.retries) return denied('RETRY_LIMIT');
        const metered=caps.costMicros!==null;
        if (metered || Object.hasOwn(input,'upperMicros')) {
          if (!natural(input.upperMicros)) return denied('BOUND_REQUIRED');
          if (metered && input.upperMicros>caps.costMicros-usage.spentMicros-usage.heldMicros)
            return denied('COST_LIMIT');
        }
        db.prepare('INSERT INTO calls VALUES (?,?,?,?,?,NULL)').run(
          call,hash(input.run),operation,Number(retry),metered?input.upperMicros:null);
        return {allowed:true,retry,step:usage.steps+1};
      });
    } catch { return denied('BUDGET_UNAVAILABLE'); }
  }
  // Never release a hold on an exception, timeout, missing bill or wrong run.
  function settle(input) {
    if (!keys(input,['call','run','costMicros']) || !id(input.call) || !id(input.run) ||
        !natural(input.costMicros)) return rejected('BILL_REQUIRED');
    try {
      return transact((db,caps)=>{
        if (caps.costMicros===null) return rejected('UNMETERED');
        const call=hash(input.call);
        const row=db.prepare('SELECT bound,actual FROM calls WHERE id=? AND run=?').get(call,hash(input.run));
        if (!row || !natural(row.bound)) return rejected('UNKNOWN_CALL');
        if (row.actual!==null && row.actual!==input.costMicros) return rejected('BILL_CONFLICT');
        if (row.actual===null)
          db.prepare('UPDATE calls SET actual=? WHERE id=?').run(input.costMicros,call);
        if (input.costMicros>row.bound) return rejected('BOUND_BREACH');
        return {accepted:true,replayed:row.actual!==null};
      });
    } catch { return rejected('BUDGET_UNAVAILABLE'); }
  }
  status();
  return Object.freeze({status,reserve,settle});
}
