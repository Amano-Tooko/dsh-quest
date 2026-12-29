// Host-only extension API. Never resolve code, imports, URLs or credentials
// from an evidence envelope. Registered JavaScript has the host's privileges.
import {createHash, randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';

export const sdkVersion = 1;
const own = (o,k) => Object.hasOwn(o,k);
const plain = o => o !== null && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype;
const fields = (o,keys) => plain(o) && Reflect.ownKeys(o).every(k => keys.includes(k) &&
  Object.getOwnPropertyDescriptor(o,k).enumerable && own(Object.getOwnPropertyDescriptor(o,k),'value'));
const exact = (o,keys) => fields(o,keys) && keys.every(k=>own(o,k));
const label = s => typeof s==='string' && /^[a-z][a-zA-Z0-9_]{0,47}$/.test(s) &&
  !['constructor','prototype','toJSON'].includes(s);
const text = s => typeof s==='string' && s.trim() && s.length<=180 && !/[\x00-\x1f\x7f]/.test(s);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const freeze = Object.freeze;
const deny = code => freeze({schemaVersion:sdkVersion,status:'unverified',ready:false,code});
function invalid() { throw new TypeError('Invalid verifier rule or configuration'); }

// Copy only bounded JSON data, without invoking getters or toJSON. No ambiguous
// undefined, sparse arrays, infinities or cyclical references in the snapshot.
function snapshot(input) {
  let nodes=0, chars=0;
  function copy(v,depth) {
    if (++nodes>50000 || depth>16) invalid();
    if (v===null || typeof v==='boolean') return v;
    if (typeof v==='number' && Number.isFinite(v)) return Object.is(v,-0)?0:v;
    if (typeof v==='string') {
      if ((chars+=v.length)>1048576) invalid();
      return v;
    }
    if (Array.isArray(v)) {
      if (Object.getPrototypeOf(v)!==Array.prototype || v.length>10000 ||
          Reflect.ownKeys(v).length!==v.length+1) invalid();
      return freeze(Array.from({length:v.length},(_,i)=>{
        const prop=Object.getOwnPropertyDescriptor(v,i);
        if (!prop?.enumerable || !own(prop,'value')) invalid();
        return copy(prop.value,depth+1);
      }));
    }
    if (!plain(v)) invalid();
    const keys=Reflect.ownKeys(v);
    if (keys.length>256 || !keys.every(k=>typeof k==='string' && k.length<=128 &&
        !['__proto__','constructor','prototype','toJSON'].includes(k))) invalid();
    return freeze(Object.fromEntries(keys.sort().map(k=>{
      const prop=Object.getOwnPropertyDescriptor(v,k);
      if (!prop.enumerable || !own(prop,'value') || (chars+=k.length)>1048576) invalid();
      return [k,copy(prop.value,depth+1)];
    })));
  }
  const result=copy(input,0);
  if (Buffer.byteLength(JSON.stringify(result))>1048576) invalid();
  return result;
}

export function defineRule(spec) {
  if (!fields(spec,['sdkVersion','id','version','criterion','refs','outcomes','measurements','evaluate']) ||
      !['sdkVersion','id','version','criterion','refs','outcomes','evaluate'].every(k=>own(spec,k)) ||
      spec.sdkVersion!==sdkVersion || typeof spec.id!=='string' || spec.id.length>80 ||
      !/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(spec.id) ||
      typeof spec.version!=='string' || !/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(spec.version) ||
      !text(spec.criterion) || typeof spec.evaluate!=='function') invalid();
  const {evaluate,...meta}=spec;
  const data=snapshot(meta);
  for (const keys of [data.refs, data.measurements===undefined?[]:data.measurements]) {
    if (!Array.isArray(keys) || keys.length>16 || !keys.every(label) || new Set(keys).size!==keys.length) invalid();
  }
  if (!data.refs.length || !plain(data.outcomes)) invalid();
  const codes=Object.keys(data.outcomes);
  if (!codes.length || codes.length>32) invalid();
  for (const code of codes) {
    const value=data.outcomes[code];
    if (!/^[A-Z][A-Z0-9_]{0,47}$/.test(code) || code.startsWith('SDK_') ||
        !exact(value,['status','reason']) || !['passed','failed','unverified'].includes(value.status) ||
        !text(value.reason)) invalid();
  }
  return freeze({...data,evaluate});
}

function outcome(spec,value) {
  if (!fields(value,['status','code','measurements']) || !own(value,'status') || !own(value,'code') ||
      typeof value.code!=='string' ||
      !own(spec.outcomes,value.code)) return;
  const declared=spec.outcomes[value.code];
  if (value.status!==declared.status) return;
  const measurements = own(value,'measurements') ? value.measurements : {};
  if (!fields(measurements,spec.measurements||[]) || !Object.values(measurements).every(Number.isFinite)) return;
  return {code:value.code,...declared,measurements:freeze({...measurements})};
}

async function check(spec,inputs,hashes,timeoutMs) {
  const {id,version,criterion,refs}=spec;
  const evidence=freeze(refs.map(ref=>freeze({ref,sha256:hashes.get(ref)??null})));
  const result=data=>freeze({id,version,criterion,evidence,...data});
  const unknown=(code,reason)=>result({status:'unverified',code,reason});
  if (refs.some(k=>!own(inputs,k) || inputs[k]===null))
    return unknown('SDK_MISSING','Required evidence unavailable');
  const view=freeze(Object.fromEntries(refs.map(k=>[k,inputs[k]])));
  const controller=new AbortController();
  const expired=Symbol();
  let timer;
  const deadline=performance.now()+timeoutMs;
  try {
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(expired),timeoutMs);});
    const work=Promise.resolve().then(()=>spec.evaluate(freeze({evidence:view,signal:controller.signal})));
    const value=await Promise.race([timeout,work]);
    if (value===expired || performance.now()>=deadline) {
      controller.abort();
      return unknown('SDK_TIMEOUT','Rule exceeded its deadline');
    }
    const data=outcome(spec,value);
    return data ? result(data) : unknown('SDK_INVALID','Undeclared or invalid rule result');
  } catch {
    return unknown('SDK_ERROR','Rule could not complete');
  } finally { clearTimeout(timer); }
}

// One immutable policy per host. One current run per host so different
// concurrent jobs should use distinct hosts. Keep this object private.
export function createRuleHost(options={}) {
  if (!fields(options,['timeoutMs'])) invalid();
  const timeoutMs=own(options,'timeoutMs')?options.timeoutMs:1000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs<1 || timeoutMs>30000) invalid();
  const rules=new Map(), refs=new Set();
  let current, sealed=false, latest, revision=0;
  function load(specs) {
    if (sealed || !Array.isArray(specs) || !specs.length || rules.size+specs.length>32) invalid();
    const checked=Array.from({length:specs.length},(_,i)=>defineRule(specs[i]));
    const ids=new Set(rules.keys());
    const allowed=new Set(refs);
    for (const spec of checked) {
      if (ids.has(spec.id)) invalid();
      ids.add(spec.id);
      for (const ref of spec.refs) allowed.add(ref);
    }
    if (allowed.size>64) invalid();
    for (const spec of checked) rules.set(spec.id,spec);
    for (const ref of allowed) refs.add(ref);
    return api;
  }
  function begin(request) {
    current=latest=undefined;
    revision++;
    if (!rules.size || !exact(request,['schemaVersion','task']) || request.schemaVersion!==sdkVersion ||
        typeof request.task!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(request.task)) return deny('SDK_POLICY');
    sealed=true;
    const policySha256=digest({sdkVersion,timeoutMs,rules:Array.from(rules.values(),({evaluate,...meta})=>meta)});
    const scope=freeze({schemaVersion:sdkVersion,task:request.task,run:randomBytes(16).toString('hex'),policySha256});
    current={scope};
    return freeze({...scope,status:'begun',ready:false});
  }
  const bound=(req,keys)=>current && exact(req,['schemaVersion','task','run',...keys]) &&
    req.schemaVersion===sdkVersion && req.task===current.scope.task && req.run===current.scope.run;

  function capture(request) {
    if (!bound(request,['evidence'])) return deny('SDK_SCOPE');
    if (current.inputs) return deny('SDK_ALREADY_CAPTURED');
    try {
      const data=snapshot(request.evidence);
      if (!plain(data) || Object.keys(data).some(k=>!refs.has(k))) return deny('SDK_INPUT');
      current.inputs=data;
      current.hashes=new Map(Object.entries(data).map(([k,v])=>[k,digest(v)]));
      current.inputSha256=digest(data);
      return freeze({...current.scope,status:'captured',ready:false,inputSha256:current.inputSha256});
    } catch { return deny('SDK_INPUT'); }
  }

  async function verify(request) {
    if (!bound(request,[])) return deny('SDK_SCOPE');
    const run=current, ticket=++revision;
    latest=undefined;
    if (!run.inputs) return deny('SDK_NO_CAPTURE');
    const checks=[];
    for (const spec of rules.values()) {
      checks.push(await check(spec,run.inputs,run.hashes,timeoutMs));
      if (current!==run || ticket!==revision) return deny('SDK_SUPERSEDED');
    }
    const status=checks.some(c=>c.status==='failed')?'failed':
      checks.every(c=>c.status==='passed')?'passed':'unverified';
    latest=freeze({...run.scope,inputSha256:run.inputSha256,status,ready:status==='passed',checks:freeze(checks)});
    return latest;
  }

  const api=freeze({register:spec=>load([spec]),load,begin,capture,verify,
    canSubmit:report=>!!latest && report===latest && latest.ready===true});
  return api;
}
