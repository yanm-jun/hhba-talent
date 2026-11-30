export interface SiriOrbEngine{setPhase(value:string):void;destroy():void;webgl:boolean}
export function mountSiriOrb(canvas:HTMLCanvasElement,options:{imageSrc:string;phase?:string;onReady?:(webgl:boolean)=>void}):SiriOrbEngine;
