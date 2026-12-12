import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('new MiMo requests appear without collector or index restart and retain existing rows',()=>{
  execFileSync('python3',[
    fileURLToPath(new URL('./native-public-directory.test.py',import.meta.url)),
    '--importer',fileURLToPath(new URL('../../agent/activity/native_public.py',import.meta.url)),
    '--index',fileURLToPath(new URL('../../agent/rail/activity-index.mjs',import.meta.url)),
  ],{timeout:30000,stdio:'pipe',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
});
