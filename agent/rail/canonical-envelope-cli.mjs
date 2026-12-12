import fs from 'node:fs';
import {createCanonicalEnvelopeCapability} from './canonical-envelope.mjs';

const [configPath,command,peer]=process.argv.slice(2);
try {
  if(!configPath||!['seal','open','open-record','publish'].includes(command))
    throw Error('Usage: canonical-envelope-cli.mjs CONFIG seal|open|open-record|publish [PEER]');
  const config=JSON.parse(fs.readFileSync(configPath,'utf8'));
  const parts=[];let length=0;
  for await(const chunk of process.stdin){length+=chunk.length;if(length>12*1024*1024)throw Error('Envelope input exceeds limit');parts.push(chunk);}
  const input=Buffer.concat(parts),capability=createCanonicalEnvelopeCapability(config);
  let result;
  if(command==='seal')result=capability.seal(peer,input);
  else if(command==='publish')result=capability.publish(peer,input);
  else if(command==='open')result={payload_b64u:Buffer.from(capability.open(JSON.parse(input),peer)).toString('base64url')};
  else {
    const opened=capability.openRecord(JSON.parse(input));
    result={seq:opened.record.seq,hash:opened.record.hash,sender:opened.record.src,payload_b64u:Buffer.from(opened.payload).toString('base64url')};
  }
  process.stdout.write(JSON.stringify(result)+'\n');
} catch(error) {process.stderr.write('Canonical envelope refused: '+error.message+'\n');process.exitCode=75;}
