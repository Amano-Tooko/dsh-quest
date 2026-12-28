// A trusted exporter supplies one complete, ordered task/run. Never log a row
// or echo its identifiers. Unknown fields are refused, not treated as evidence.
const id = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(s);
const exact = (o, keys) => o && Object.getPrototypeOf(o) === Object.prototype &&
  Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k));
const result = (status, findings=[]) => ({schemaVersion:1,status,ready:status==='passed',findings});
const missing = (code, seq=0) => result('unverified',[{code,seq}]);

export function checkTrace(expected, trace) {
  if (!exact(expected,['task','run']) || !id(expected.task) || !id(expected.run) ||
      !exact(trace,['schemaVersion','task','run','complete','events']) ||
      trace.schemaVersion !== 1 || trace.task !== expected.task || trace.run !== expected.run)
    return missing('UNBOUND_TRACE');
  const {events} = trace;
  if (trace.complete !== true || !Array.isArray(events) || events.length<2 || events.length>10000)
    return missing('INCOMPLETE_TRACE');

  const reads = new Set(), writes = new Set(), unresolved = new Map();
  const findings = [];
  const fail = (code,seq) => { if (findings.length<32) findings.push({code,seq}); };
  for (let i=0; i<events.length; i++) {
    const row=events[i], seq=i+1;
    if (row?.seq!==seq) return missing('SEQUENCE_GAP',seq);
    if (i===events.length-1) {
      if (!exact(row,['seq','kind','status']) || row.kind!=='finish' ||
          !['success','failure'].includes(row.status)) return missing('NO_FINAL_STATUS',seq);
      if (row.status==='failure') fail('TASK_FAILED',seq);
      break;
    }
    const confirms = Object.hasOwn(row,'confirms');
    if (!exact(row,confirms?['seq','kind','op','status','confirms']:['seq','kind','op','status']) ||
        !['read','write','tool'].includes(row.kind) || !id(row.op) ||
        !['ok','error','unknown'].includes(row.status)) return missing('INVALID_EVENT',seq);

    const {kind,op,status}=row;
    const key=kind+':'+op;
    if (confirms) {
      // Only the host can attest that a fresh, authoritative lookup actually
      // proved the effect of this exact failed/uncertain write.
      const pending=unresolved.get('write:'+op);
      if (kind!=='read' || status!=='ok' || !pending || pending.seq!==row.confirms)
        return missing('INVALID_CONFIRMATION',seq);
      unresolved.delete('write:'+op);
    }
    if (kind==='read') {
      if (status==='ok') reads.add(op);
      else reads.delete(op);
    }
    if (kind==='write') {
      if (!reads.has(op)) fail('WRITE_WITHOUT_READ',seq);
      if (writes.has(op)) fail('DUPLICATE_WRITE',seq);
      writes.add(op); // includes timeouts and failed attempts
    }
    if (status==='ok') {
      if (kind!=='write') unresolved.delete(key);
    } else {
      // A later unknown must not erase a known unresolved error.
      if (unresolved.get(key)?.status!=='error') unresolved.set(key,{status,seq});
    }
  }
  let unknown=0;
  for (const entry of unresolved.values()) {
    if (entry.status==='error') fail('UNRESOLVED_ERROR',entry.seq);
    else if (!unknown) unknown=entry.seq;
  }
  if (findings.length) return result('failed',findings);
  return unknown ? missing('UNRESOLVED_OUTCOME',unknown) : result('passed');
}

// A CI audit across ordered runs catches writes repeated after starting a new
// run. Do not carry forward read permission or erase any earlier failed audit.
export function checkTaskTraces(expected,traces) {
  if (!exact(expected,['task','runs']) || !id(expected.task) || !Array.isArray(expected.runs) ||
      !expected.runs.length || expected.runs.length>256 || !expected.runs.every(id) ||
      new Set(expected.runs).size!==expected.runs.length ||
      !Array.isArray(traces) || traces.length!==expected.runs.length) return missing('UNBOUND_TASK');
  const written=new Map();
  let count=0, failed=false, uncertain=false;
  const findings=[];
  for (let i=0; i<traces.length; i++) {
    const trace=traces[i], runIndex=i+1;
    const checked=checkTrace({task:expected.task,run:expected.runs[i]},trace);
    // Only reason over complete, well-formed events from the requested scope.
    if (checked.status==='unverified' && checked.findings[0].code!=='UNRESOLVED_OUTCOME')
      return result('unverified',[{runIndex,...checked.findings[0]}]);
    count+=trace.events.length;
    if (count>10000) return missing('TASK_TOO_LARGE');
    failed ||= checked.status==='failed';
    uncertain ||= checked.status==='unverified';
    for (const f of checked.findings)
      if (findings.length<32) findings.push({runIndex,...f});
    for (const row of trace.events) {
      if (row.kind!=='write') continue;
      if (written.has(row.op) && written.get(row.op)!==runIndex) {
        failed=true;
        if (findings.length<32) findings.push({runIndex,seq:row.seq,code:'REPEATED_ACROSS_RUNS'});
      }
      written.set(row.op,runIndex);
    }
  }
  return result(failed?'failed':uncertain?'unverified':'passed',findings);
}
