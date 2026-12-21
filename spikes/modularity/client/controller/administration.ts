import type {Transport} from '../ports/index.js';
import type {Grants} from '../state/model.js';
import type {Value} from '../contracts/display.js';

// A live platform access decision has no application draft, undo stack or release digest.
export class Administration {
  constructor(private readonly transport:Transport){}
  async run(app:string,type:string,inputs:Record<string,Value>,id?:string){
    if(type==='propose'||type==='revoke') {
      await this.transport.call(type,{app,target:inputs.target,role:inputs.role,reason:inputs.reason});
    } else if(type==='approveGrant') {
      await this.transport.call(type,{app,id,reason:inputs.reason});
    } else if(type!=='grants')throw Error('refused');
    return this.transport.call<Grants>('grants',{app});
  }
}
