const test=require('node:test');
const assert=require('node:assert/strict');
const {commandArgs,parsePorts}=require('../smart-drawer');
test('fixed tested command and no shell injection',()=>{
 assert.deepEqual(commandArgs('COM3'),['/d','/s','/c','"mode COM3 BAUD=9600 PARITY=N DATA=8 STOP=1 && echo A > COM3"']);
 for(const p of ['COM0','COM3 & dir','COM3\n','\\\\.\\COM3','COM1000'])assert.throws(()=>commandArgs(p));
});
test('only compatible Prolific controllers are listed',()=>{
 const data=[{DeviceID:'COM3',Name:'Prolific',PNPDeviceID:'USB\\VID_067B&PID_2303\\X'},{DeviceID:'COM4',Name:'Other',PNPDeviceID:'USB\\VID_1234&PID_5678'},{DeviceID:'COM3 & dir',PNPDeviceID:'VID_067B&PID_2303'}];
 assert.deepEqual(parsePorts(JSON.stringify(data)),[{port:'COM3',name:'Prolific'}]);
 assert.deepEqual(parsePorts(''),[]);
});
