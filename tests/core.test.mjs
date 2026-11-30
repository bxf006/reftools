import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../js/core.js';
const PT = globalThis.PT;
const data = JSON.parse(fs.readFileSync(new URL('../data/refrigerants.json', import.meta.url)));
const fluid = id => data.fluids.find(f => f.id === id);
const near = (a,b,tol=1e-8) => assert.ok(Math.abs(a-b) <= tol, `${a} != ${b}`);
const store = () => { const values=new Map(); return { getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v) }; };

test('defaults are R290, standard atmosphere and 20 C', () => {
  assert.deepEqual(PT.DEFAULTS,{fluid:'R290',atmosphereKPa:101.325,temperatureC:20});
  assert.deepEqual(data.defaults,PT.DEFAULTS);
  assert.deepEqual(PT.loadSettings(store(),'test',data).settings,PT.DEFAULTS);
});
test('all supported pressure units preserve negative gauge values', () => {
  for(const unit of Object.keys(PT.FACTORS)) for(const basis of ['gauge','absolute']) {
    const value=PT.fromAbsolute(51208.976,unit,basis,101.325);
    near(PT.toAbsolute(value,unit,basis,101.325),51208.976,1e-7);
  }
  assert.ok(PT.fromAbsolute(51208.976,'MPa','gauge',101.325)<0);
  assert.throws(()=>PT.toAbsolute(-101.325,'kPa','gauge',101.325));
});
test('changing atmospheric pressure changes gauge pressure but preserves the EOS result', () => {
  const p=PT.query(fluid('R290'),'temperature',20)[0].values[0].pressurePa;
  near(p,836460.9050465276,.0001);
  near(PT.fromAbsolute(p,'kPa','gauge',101.325)-PT.fromAbsolute(p,'kPa','gauge',95),-6.325);
});
test('R454C has distinct bubble and dew pressures at 20 C', () => {
  const result=PT.query(fluid('R454C'),'temperature',20);
  near(result[0].values[0].pressurePa,1031798.4864422478,.01);
  near(result[1].values[0].pressurePa,825085.0576330154,.01);
  assert.ok(result[0].values[0].pressurePa>result[1].values[0].pressurePa);
});
test('actual R454C retrograde bubble branch returns multiple temperatures', () => {
  const result=PT.query(fluid('R454C'),'pressure',4372000);
  assert.ok(result.find(r=>r.phase==='bubble').values.length>=2);
  for(const r of result) for(const v of r.values) assert.ok(v.temperatureC<=fluid('R454C').temperatureMaxC);
});
test('critical limit and near-critical intersections are retained', () => {
  for(const f of data.fluids) {
    const result=PT.query(f,'temperature',f.temperatureMaxC);
    for(const phase of result) assert.ok(phase.values.some(v=>Math.abs(v.pressurePa-f.critical.pressurePa)<.001));
    assert.throws(()=>PT.query(f,'temperature',f.temperatureMaxC+.001));
    assert.throws(()=>PT.query(f,'temperature',-40.001));
  }
});
test('every fluid supports forward/inverse round trips on the shipped curves', () => {
  for(const f of data.fluids) for(let i=0;i<70;i++) {
    const t=-40+(f.temperatureMaxC+40)*i/70;
    for(const r of PT.query(f,'temperature',t)) for(const v of r.values) {
      const inverse=PT.query(f,'pressure',v.pressurePa).find(p=>p.phase===r.phase);
      assert.ok(inverse.values.some(v=>Math.abs(v.temperatureC-t)<1e-6));
    }
  }
});
test('partial pressure range keeps the valid branch', () => {
  const result=PT.query(fluid('R454C'),'pressure',100000);
  assert.equal(result.find(r=>r.phase==='bubble').values.length,0);
  assert.equal(result.find(r=>r.phase==='dew').values.length,1);
});
test('invalid numeric input and settings are rejected without silently clamping', () => {
  for(const value of ['', '  ', NaN, Infinity, null, undefined, false, [], 'abc']) assert.throws(()=>PT.query(fluid('R290'),'temperature',value));
  assert.throws(()=>PT.validateSettings({...PT.DEFAULTS,fluid:'R999'},data));
  for(const value of [0,-1,'',Infinity]) assert.throws(()=>PT.validateSettings({...PT.DEFAULTS,atmosphereKPa:value},data));
  assert.throws(()=>PT.validateSettings({...PT.DEFAULTS,fluid:'R32',temperatureC:90},data));
});
test('displayed six-decimal temperature ceiling is a valid input', () => {
  for(const f of data.fluids) {
    const upper=Number(PT.temperatureCeiling(f));
    assert.ok(upper<=f.temperatureMaxC);
    assert.ok(PT.query(f,'temperature',upper).some(r=>r.values.length));
    assert.equal(PT.validateSettings({...PT.DEFAULTS,fluid:f.id,temperatureC:upper},data).temperatureC,upper);
  }
});
test('settings persist, corrupt data falls back, denied storage is surfaced', () => {
  const storage=store(),settings={fluid:'R454C',atmosphereKPa:95,temperatureC:20};
  PT.saveSettings(storage,'test',settings,data);
  assert.deepEqual(PT.loadSettings(storage,'test',data),{settings,status:'saved'});
  storage.setItem('test','invalid');
  assert.equal(PT.loadSettings(storage,'test',data).status,'unavailable');
  assert.equal(PT.loadSettings(null,'test',data).status,'unavailable');
  assert.throws(()=>PT.saveSettings(null,'test',settings,data));
});
test('export contains model provenance, both pressure bases and no above-range temperature', () => {
  const csv=PT.csv(data,fluid('R454C'),95);
  assert.ok(csv.startsWith('\uFEFF制冷剂'));
  assert.ok(csv.includes('CoolProp 8.1.0 HEOS'));
  for(const line of csv.split('\r\n').slice(1)) assert.ok(Number(line.split(',')[2])<=fluid('R454C').temperatureMaxC+1e-8);
});
