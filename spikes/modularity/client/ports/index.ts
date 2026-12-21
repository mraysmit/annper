import type {FileData} from '../state/model.js';
export interface Transport {
  call<T>(type:string,params:object,signal?:AbortSignal):Promise<T>;
}
export interface Browser {
  unique():string;
  route(app:string,screen:string):void;
  detach(app:string,screen:string):void;
  output(file:FileData):void;
  repeat(work:()=>void,delay:number):()=>void;
  dispose():void;
}
export type Dependencies = {transport:Transport;browser:Browser};
