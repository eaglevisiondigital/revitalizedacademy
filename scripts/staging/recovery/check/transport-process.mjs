// Child fixture only. No settings or input from a deployed function.
import '../../managed-setup/offline.cjs';
import {hash} from 'node:crypto';
import {proofGuard} from '../proof.mjs';
import {retain} from './transport-journal.mjs';

const digest=value=>hash('sha256',value);
process.once('message',({run,reader,tag,journal,abandon})=>{
  const guard=proofGuard();
  guard.operatorPin({get:()=>digest('synthetic-operator')});
  guard.bindReader(reader,run,digest(run).slice(0,24));
  const local=guard.freshTransport(tag);
  const repeated=guard.freshTransport(tag);
  process.once('message',()=>{
    const fresh=local && retain(journal,reader,tag);
    // Exercise worker exit after reservation, before reporting the result.
    if(abandon) process.exit(fresh?72:73);
    process.send({pid:process.pid,local,repeated,fresh});
  });
  process.send('ready');
});
