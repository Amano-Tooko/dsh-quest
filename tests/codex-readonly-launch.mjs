// No model, role, credentials or service. Only the service config selects the backend.
import assert from 'node:assert/strict';
import { workerCommand } from '../lib/codex-worker.mjs';

const exe = 'C:\\Program Files\\Codex\\codex.exe';
const config = Object.freeze({command:Object.freeze([exe]), readOnlyWindowsSandbox:'mxc'});
const launch = (options, sandbox = 'read-only', platform = 'win32') => workerCommand(options,sandbox,platform);
assert.deepEqual(launch({}), ['codex']);
assert.deepEqual(launch({command:[exe]}), [exe]);
assert.deepEqual(launch(config), [exe,'-c','windows.sandbox="mxc"']);
assert.deepEqual(launch({readOnlyWindowsSandbox:'mxc'}), ['codex','-c','windows.sandbox="mxc"']);
for (const platform of ['darwin','linux']) assert.deepEqual(launch(config,'read-only',platform), [exe]);
for (const sandbox of ['scoped-write','workspace-write']) assert.deepEqual(launch(config,sandbox), [exe]);
const prefix = [exe,'-c','windows.sandbox="elevated"'];
assert.deepEqual(launch({command:prefix}), prefix);
assert.equal(launch({...config,command:prefix}), null);
for (const invalid of [false, null, '', 'bogus', 'mxc --config other']) {
  assert.equal(launch({readOnlyWindowsSandbox:invalid}), null);
}
for (const command of [[], 'codex', [''], [exe,null]]) assert.equal(launch({command}), null);
assert.deepEqual(config.command,[exe]);
console.log('PASS Codex worker executable and Windows read-only backend boundaries');
