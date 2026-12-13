'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('1. Default scenario matches exact hand-derived Wh, rated 5V mAh, delivery funnel, and trip deficit', () => {
  const res = Core.analyze(Core.DEFAULT_INPUT);
  assert.equal(res.ok, true);
  const c = res.current;
  // 20000 * 3.7 / 1000 = 74.00 Wh
  assert.ok(Math.abs(c.cellWh - 74) < 1e-9);
  assert.equal(c.flightZone, 'free');
  // 74 * 0.82 = 60.68 Wh => 5V rated = 12136 mAh
  assert.ok(Math.abs(c.portOutWh - 60.68) < 1e-9);
  assert.ok(Math.abs(c.theoryRated5VMah - 12136) < 1e-9);
  // 60.68 * 0.85 = 51.578 Wh
  assert.ok(Math.abs(c.deliveredWh - 51.578) < 1e-9);
  // Trip need: 2*(5*3.85) + 1*(8*3.85) + 1*(0.5*3.7) = 38.5 + 30.8 + 1.85 = 71.15 Wh
  assert.ok(Math.abs(c.tripNeedWh - 71.15) < 1e-9);
  assert.equal(c.tripOk, false);
  assert.ok(Math.abs(c.surplusWh - (51.578 - 71.15)) < 1e-9);
  // Solo phone charges: 51.578 / 19.25 = 2.6793766
  assert.ok(Math.abs(c.devices[0].soloFullCharges - (51.578 / 19.25)) < 1e-9);
  // Declared 12000 mAh @ 5V = 60 Wh => implied eff = 60/74 = 81.081%
  assert.equal(c.ratedCheck.tone, 'safe');
  assert.ok(Math.abs(c.ratedCheck.impliedEffPct - (60 / 74 * 100)) < 1e-9);
});

test('2. Aviation energy threshold boundaries at exactly 100 Wh and 160 Wh', () => {
  // 3.7V: 27000 mAh = 99.9 Wh (free), 27028 mAh = 100.0036 Wh (approve), 43244 mAh = 160.0028 Wh (exceed)
  const rFree = Core.evaluateBank(Core.DEFAULT_INPUT, { cellMah: 27000 });
  assert.equal(rFree.flightZone, 'free');
  const rApprove = Core.evaluateBank(Core.DEFAULT_INPUT, { cellMah: 27100 });
  assert.equal(rApprove.flightZone, 'approve');
  const rExact160 = Core.evaluateBank({ ...Core.DEFAULT_INPUT, cellV: 4.0 }, { cellMah: 40000 });
  assert.equal(rExact160.cellWh, 160);
  assert.equal(rExact160.flightZone, 'approve');
  const rOver160 = Core.evaluateBank({ ...Core.DEFAULT_INPUT, cellV: 4.0 }, { cellMah: 40001 });
  assert.equal(rOver160.flightZone, 'exceed');
});

test('3. Suspiciously inflated declared 5V rated capacity (>95% implied efficiency) is flagged', () => {
  const inflated = { ...Core.DEFAULT_INPUT, cellMah: 20000, cellV: 3.7, declaredRatedMah: 14500 }; // 72.5/74 = 98.0%
  const res = Core.analyze(inflated);
  assert.equal(res.current.ratedCheck.tone, 'danger');
  assert.ok(res.current.ratedCheck.impliedEffPct > 95);
});

test('4. Actionable suggestions genuinely solve deficit or bring over-limit pack under 100 Wh', () => {
  const res = Core.analyze(Core.DEFAULT_INPUT);
  const span60 = res.suggestions.find(s => s.id === 'switch_span_60');
  assert.ok(span60);
  const after60 = Core.analyze({ ...Core.DEFAULT_INPUT, ...span60.patch });
  assert.equal(after60.current.tripOk, true);

  const over = Core.analyze(Core.PRESETS[3].input); // 30000 mAh = 111 Wh
  const clamp = over.suggestions.find(s => s.id === 'clamp_to_free_wh');
  assert.ok(clamp);
  const afterClamp = Core.analyze({ ...Core.PRESETS[3].input, ...clamp.patch });
  assert.equal(afterClamp.current.flightZone, 'free');
});

test('5. Zero planned counts (no trip demand) yields 100% coverage and zero divide-by-zero', () => {
  const inp = Core.cloneInput(Core.DEFAULT_INPUT);
  inp.devices.forEach(d => { d.count = 0; });
  const res = Core.analyze(inp);
  assert.equal(res.ok, true);
  assert.equal(res.current.tripNeedWh, 0);
  assert.equal(res.current.coveragePct, 100);
  assert.equal(res.current.tripOk, true);
});

test('6. Invalid inputs are rejected cleanly', () => {
  const bads = [
    null,
    { ...Core.DEFAULT_INPUT, cellMah: 500 },
    { ...Core.DEFAULT_INPUT, cellV: 2.5 },
    { ...Core.DEFAULT_INPUT, bankEffPct: 99 },
    { ...Core.DEFAULT_INPUT, recvEffPct: 40 },
    { ...Core.DEFAULT_INPUT, declaredRatedMah: -10 },
    { ...Core.DEFAULT_INPUT, limitFreeWh: 150, limitMaxWh: 120 },
    { ...Core.DEFAULT_INPUT, chargeSpanPct: 10 },
    { ...Core.DEFAULT_INPUT, devices: [] },
    { ...Core.DEFAULT_INPUT, devices: [{ name: '', mah: 5000, volt: 3.85, count: 1 }] },
    { ...Core.DEFAULT_INPUT, devices: [{ name: '手机', mah: 5000, volt: 3.85, count: 1.5 }] }
  ];
  for (const b of bads) {
    const r = Core.analyze(b);
    assert.equal(r.ok, false);
    assert.ok(Array.isArray(r.errors) && r.errors.length > 0);
  }
});

test('7. 300 randomized inputs crosschecked for energy conservation across all 3 funnel stages', () => {
  const rnd = mulberry32(20261213238);
  for (let i = 0; i < 300; i++) {
    const lf = Math.round(50 + rnd() * 100);
    const lm = lf + Math.round(rnd() * 100);
    const devN = 1 + Math.floor(rnd() * 4);
    const devices = [];
    for (let k = 0; k < devN; k++) {
      devices.push({
        name: '设备' + (k + 1),
        mah: Math.round(300 + rnd() * 12000),
        volt: Math.round((3.6 + rnd() * 8) * 100) / 100,
        count: Math.floor(rnd() * 4)
      });
    }
    const inp = {
      cellMah: Math.round((2000 + rnd() * 40000) / 100) * 100,
      cellV: Math.round((3.6 + rnd() * 0.3) * 100) / 100,
      bankEffPct: Math.round(65 + rnd() * 28),
      recvEffPct: Math.round(70 + rnd() * 25),
      declaredRatedMah: rnd() < 0.5 ? 0 : Math.round(3000 + rnd() * 20000),
      limitFreeWh: lf,
      limitMaxWh: lm,
      chargeSpanPct: Math.round(30 + rnd() * 70),
      devices
    };
    const res = Core.analyze(inp);
    assert.equal(res.ok, true);
    assert.equal(res.tierTable.length, 5);
    const c = res.current;
    // Exact energy funnel conservation: delivered + cableLoss + boardLoss == cellWh
    assert.ok(Math.abs(c.deliveredWh + c.lossCableWh + c.lossBoardWh - c.cellWh) < 1e-9);
    // Independent Wh check
    const refCellWh = inp.cellMah * inp.cellV / 1000;
    const refDeliv = refCellWh * (inp.bankEffPct / 100) * (inp.recvEffPct / 100);
    assert.ok(Math.abs(c.cellWh - refCellWh) < 1e-9);
    assert.ok(Math.abs(c.deliveredWh - refDeliv) < 1e-9);
  }
});
