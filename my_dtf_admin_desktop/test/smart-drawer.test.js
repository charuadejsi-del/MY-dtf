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

test('legacy PL2303 in Device Manager is detected without Win32_SerialPort',()=>{
 const rows=[
 {FriendlyName:'Prolific USB-to-Serial Comm Port (COM3)',InstanceId:'USB\\VID_067B&PID_2303\\OLD',Status:'OK',Present:true},
 {Name:'Prolific USB-to-Serial Comm Port (COM7)',PNPDeviceID:'USB\\VID_067B&PID_2303\\SECOND',Status:'OK',ConfigManagerErrorCode:0},
 {FriendlyName:'Prolific USB-to-Serial Comm Port (COM8)',InstanceId:'USB\\VID_067B&PID_2303\\GONE',Status:'Unknown',Present:false},
 {Name:'PL2303TA DO NOT SUPPORT WINDOWS 11 (COM9)',PNPDeviceID:'USB\\VID_067B&PID_2303\\BAD',ConfigManagerErrorCode:10},
 {FriendlyName:'Communications Port (COM1)',InstanceId:'ACPI\\PNP0501',Status:'OK',Present:true},
 {DeviceID:'COM3',Name:'Prolific USB-to-Serial Comm Port (COM3)',PNPDeviceID:'USB\\VID_067B&PID_2303\\OLD',Status:'OK'}
 ];
 assert.deepEqual(parsePorts(JSON.stringify(rows)).map(x=>x.port),['COM3','COM7']);
});
test('friendly-name fallback for driver-specific hardware identifier',()=>{
 assert.deepEqual(parsePorts(JSON.stringify({FriendlyName:'Prolific USB-to-Serial Comm Port (COM3)',InstanceId:'OTHER\\ID',Status:'OK',Present:true})),[{port:'COM3',name:'Prolific USB-to-Serial Comm Port (COM3)'}]);
});
