const test = require('node:test');
const assert = require('node:assert/strict');
const {safeExternalUrl} = require('../external-url');
test('browser, signed labels and existing contact protocols remain available',()=>{
  for (const value of ['https://example.com/label.pdf?signature=a%2Bb','https://github.com/example/releases','http://example.com/','tel:+213123456789','mailto:test@example.com']) assert.equal(safeExternalUrl(value),value);
});
test('reject OS handlers, local paths, scripts, credentials and malformed input',()=>{
  for (const value of ['file:///C:/Windows/example','ms-settings:display','javascript:alert(1)','data:text/html,hello','blob:https://example.com/id','custom:open','https://user:pass@example.com/','//example.com','https://','https://example.com/a\nb',' https://example.com/','tel:','mailto:',null,42]) assert.equal(safeExternalUrl(value),null,String(value));
});
