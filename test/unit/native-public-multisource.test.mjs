import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('MiMo request sources retain distinct identities across append and restart',()=>{
  execFileSync('python3',[fileURLToPath(new URL('./native-public-multisource.test.py',import.meta.url))],{timeout:30000,stdio:'pipe'});
});
