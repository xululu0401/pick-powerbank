(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AppCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_INPUT = {
    cellMah: 20000,
    cellV: 3.7,
    bankEffPct: 82,
    recvEffPct: 85,
    declaredRatedMah: 12000,
    limitFreeWh: 100,
    limitMaxWh: 160,
    chargeSpanPct: 100,
    devices: [
      { name: '主力手机', mah: 5000, volt: 3.85, count: 2 },
      { name: '平板电脑', mah: 8000, volt: 3.85, count: 1 },
      { name: '蓝牙耳机盒', mah: 500, volt: 3.7, count: 1 }
    ]
  };

  var PRESETS = [
    {
      id: 'default_20k',
      label: '默认虚构示例（20000mAh · 手机×2+平板+耳机）',
      note: '虚构示例：20000mAh 仅 74Wh 合规，但端到端只有 51.6Wh，不够 71.2Wh 出行清单',
      input: JSON.parse(JSON.stringify(DEFAULT_INPUT))
    },
    {
      id: 'slim_10k',
      label: '轻便日常示例（10000mAh · 单日通勤补电）',
      note: '虚构示例：10000mAh 仅 37Wh，端到端 25.8Wh，给 5000mAh 手机满充 1.34 次',
      input: {
        cellMah: 10000, cellV: 3.7, bankEffPct: 82, recvEffPct: 85,
        declaredRatedMah: 6000, limitFreeWh: 100, limitMaxWh: 160, chargeSpanPct: 100,
        devices: [
          { name: '主力手机', mah: 5000, volt: 3.85, count: 1 },
          { name: '蓝牙耳机盒', mah: 500, volt: 3.7, count: 1 },
          { name: '智能手表', mah: 400, volt: 3.85, count: 1 }
        ]
      }
    },
    {
      id: 'laptop_27k',
      label: '压线登机大块头（27000mAh · 99.9Wh 带笔记本）',
      note: '虚构示例：3.7V 27000mAh 卡在 99.9Wh，对照给轻薄本+手机补电余量',
      input: {
        cellMah: 27000, cellV: 3.7, bankEffPct: 86, recvEffPct: 88,
        declaredRatedMah: 16500, limitFreeWh: 100, limitMaxWh: 160, chargeSpanPct: 100,
        devices: [
          { name: '轻薄笔记本', mah: 5000, volt: 11.4, count: 1 },
          { name: '主力手机', mah: 5000, volt: 3.85, count: 1 }
        ]
      }
    },
    {
      id: 'over_limit_30k',
      label: '超线对照示例（30000mAh · 111Wh 需航司批准）',
      note: '虚构示例：30000mAh 3.7V 已达 111Wh，跨过 100Wh 常规线',
      input: {
        cellMah: 30000, cellV: 3.7, bankEffPct: 82, recvEffPct: 85,
        declaredRatedMah: 18000, limitFreeWh: 100, limitMaxWh: 160, chargeSpanPct: 100,
        devices: [
          { name: '主力手机', mah: 5000, volt: 3.85, count: 2 },
          { name: '平板电脑', mah: 8000, volt: 3.85, count: 1 }
        ]
      }
    }
  ];

  function cloneInput(inp) {
    return {
      cellMah: inp.cellMah,
      cellV: inp.cellV,
      bankEffPct: inp.bankEffPct,
      recvEffPct: inp.recvEffPct,
      declaredRatedMah: inp.declaredRatedMah,
      limitFreeWh: inp.limitFreeWh,
      limitMaxWh: inp.limitMaxWh,
      chargeSpanPct: inp.chargeSpanPct,
      devices: (inp.devices || []).map(function (d) {
        return { name: String(d.name || ''), mah: d.mah, volt: d.volt, count: d.count };
      })
    };
  }

  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function validateInput(raw) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, errors: ['输入对象为空或格式不正确'] };
    }
    var errors = [];
    var cellMah = Number(raw.cellMah);
    if (!isNum(cellMah) || cellMah < 1000 || cellMah > 100000) {
      errors.push('电芯标称容量需在 1,000 到 100,000 mAh 之间');
    }
    var cellV = Number(raw.cellV);
    if (!isNum(cellV) || cellV < 3.0 || cellV > 4.2) {
      errors.push('电芯标称电压需在 3.0 到 4.2 V 之间');
    }
    var bankEffPct = Number(raw.bankEffPct);
    if (!isNum(bankEffPct) || bankEffPct < 50 || bankEffPct > 95) {
      errors.push('充电宝输出转换效率需在 50% 到 95% 之间');
    }
    var recvEffPct = Number(raw.recvEffPct);
    if (!isNum(recvEffPct) || recvEffPct < 60 || recvEffPct > 98) {
      errors.push('线材与设备接收效率需在 60% 到 98% 之间');
    }
    var declaredRatedMah = Number(raw.declaredRatedMah);
    if (!isNum(declaredRatedMah) || declaredRatedMah < 0 || declaredRatedMah > 100000) {
      errors.push('机身标注 5V 额定容量需在 0 到 100,000 mAh 之间（0 表示不核对）');
    }
    var limitFreeWh = Number(raw.limitFreeWh);
    if (!isNum(limitFreeWh) || limitFreeWh < 20 || limitFreeWh > 200) {
      errors.push('常规免申报参考线需在 20 到 200 Wh 之间');
    }
    var limitMaxWh = Number(raw.limitMaxWh);
    if (!isNum(limitMaxWh) || limitMaxWh < 50 || limitMaxWh > 300) {
      errors.push('航司批准上限线需在 50 到 300 Wh 之间');
    }
    if (isNum(limitFreeWh) && isNum(limitMaxWh) && limitMaxWh < limitFreeWh) {
      errors.push('批准上限 Wh 不能低于常规免申报 Wh 线');
    }
    var chargeSpanPct = Number(raw.chargeSpanPct);
    if (!isNum(chargeSpanPct) || chargeSpanPct < 20 || chargeSpanPct > 100) {
      errors.push('单次补电跨度需在 20% 到 100% 之间');
    }

    if (!Array.isArray(raw.devices) || raw.devices.length < 1 || raw.devices.length > 4) {
      errors.push('出行设备清单需包含 1 到 4 台设备');
    } else {
      raw.devices.forEach(function (d, idx) {
        var nm = String((d && d.name) || '').trim();
        if (!nm || nm.length > 24) {
          errors.push('第 ' + (idx + 1) + ' 台设备名称需为 1–24 字');
        }
        var mah = Number(d && d.mah);
        if (!isNum(mah) || mah < 100 || mah > 50000) {
          errors.push('第 ' + (idx + 1) + ' 台设备容量需在 100 到 50,000 mAh 之间');
        }
        var volt = Number(d && d.volt);
        if (!isNum(volt) || volt < 3.0 || volt > 15.0) {
          errors.push('第 ' + (idx + 1) + ' 台设备电池电压需在 3.0 到 15.0 V 之间');
        }
        var count = Number(d && d.count);
        if (!isNum(count) || !Number.isInteger(count) || count < 0 || count > 20) {
          errors.push('第 ' + (idx + 1) + ' 台设备计划补电次数需为 0–20 的整数');
        }
      });
    }

    if (errors.length > 0) {
      return { ok: false, errors: errors };
    }
    return {
      ok: true,
      errors: [],
      input: {
        cellMah: cellMah,
        cellV: cellV,
        bankEffPct: bankEffPct,
        recvEffPct: recvEffPct,
        declaredRatedMah: declaredRatedMah,
        limitFreeWh: limitFreeWh,
        limitMaxWh: limitMaxWh,
        chargeSpanPct: chargeSpanPct,
        devices: raw.devices.map(function (d) {
          return {
            name: String(d.name).trim(),
            mah: Number(d.mah),
            volt: Number(d.volt),
            count: Number(d.count)
          };
        })
      }
    };
  }

  function evaluateBank(inp, overrides) {
    var cellMah = (overrides && overrides.cellMah != null) ? overrides.cellMah : inp.cellMah;
    var chargeSpanPct = (overrides && overrides.chargeSpanPct != null) ? overrides.chargeSpanPct : inp.chargeSpanPct;

    var cellWh = (cellMah * inp.cellV) / 1000;
    var bankEff = inp.bankEffPct / 100;
    var recvEff = inp.recvEffPct / 100;
    var overallEffPct = bankEff * recvEff * 100;

    var portOutWh = cellWh * bankEff;
    var theoryRated5VMah = (portOutWh / 5) * 1000;
    var deliveredWh = portOutWh * recvEff;

    // Flight energy zone classification
    var flightZone;
    var flightLabel;
    var flightTone;
    if (cellWh <= inp.limitFreeWh + 1e-9) {
      flightZone = 'free';
      flightLabel = '≤ ' + inp.limitFreeWh + ' Wh 常规免申报参考区';
      flightTone = 'safe';
    } else if (cellWh <= inp.limitMaxWh + 1e-9) {
      flightZone = 'approve';
      flightLabel = inp.limitFreeWh + '–' + inp.limitMaxWh + ' Wh 需航司批准参考区';
      flightTone = 'warn';
    } else {
      flightZone = 'exceed';
      flightLabel = '> ' + inp.limitMaxWh + ' Wh 超出常规随身携带上限';
      flightTone = 'danger';
    }

    // Check declared 5V rated mAh plausibility (only when comparing default bank, i.e., no cellMah override)
    var ratedCheck = null;
    if (inp.declaredRatedMah > 0 && (!overrides || overrides.cellMah == null)) {
      var impliedWh = (inp.declaredRatedMah * 5) / 1000;
      var impliedEffPct = (impliedWh / cellWh) * 100;
      var verdict;
      var rTone;
      if (impliedEffPct > 95) {
        verdict = '标注偏乐观（反算效率 ' + impliedEffPct.toFixed(1) + '% 超常规物理上限，需核对标称口径）';
        rTone = 'danger';
      } else if (impliedEffPct < 65) {
        verdict = '标注偏保守或损耗偏高（反算效率 ' + impliedEffPct.toFixed(1) + '%）';
        rTone = 'warn';
      } else {
        verdict = '标注与电芯基本吻合（反算 5V 转换效率 ' + impliedEffPct.toFixed(1) + '%）';
        rTone = 'safe';
      }
      ratedCheck = {
        declaredMah: inp.declaredRatedMah,
        impliedWh: impliedWh,
        impliedEffPct: impliedEffPct,
        diffFromTheoryMah: inp.declaredRatedMah - theoryRated5VMah,
        verdict: verdict,
        tone: rTone
      };
    }

    // Per-device breakdown & total trip need
    var tripNeedWh = 0;
    var deviceStats = inp.devices.map(function (d) {
      var fullWh = (d.mah * d.volt) / 1000;
      var spanWh = fullWh * (chargeSpanPct / 100);
      var subWh = spanWh * d.count;
      tripNeedWh += subWh;
      return {
        name: d.name,
        mah: d.mah,
        volt: d.volt,
        count: d.count,
        fullWh: fullWh,
        spanWh: spanWh,
        subtotalWh: subWh,
        soloFullCharges: fullWh > 0 ? deliveredWh / fullWh : 0,
        soloSpanCharges: spanWh > 0 ? deliveredWh / spanWh : 0
      };
    });

    var coveragePct = tripNeedWh > 1e-9 ? (deliveredWh / tripNeedWh) * 100 : 100;
    var surplusWh = deliveredWh - tripNeedWh;
    var tripOk = surplusWh >= -1e-9;

    // Required cell energy & mAh to satisfy tripNeedWh
    var reqCellWh = tripNeedWh > 1e-9 ? tripNeedWh / (bankEff * recvEff) : 0;
    var reqCellMah = Math.ceil((reqCellWh * 1000) / inp.cellV);
    var reqExceedsFree = reqCellWh > inp.limitFreeWh + 1e-9;
    var maxFreeMah = Math.floor((inp.limitFreeWh * 1000) / inp.cellV / 100) * 100;

    // Combined verdict
    var overallTone;
    var overallTitle;
    if (flightZone === 'exceed') {
      overallTone = 'danger';
      overallTitle = '能量超上限（' + cellWh.toFixed(1) + ' Wh > ' + inp.limitMaxWh + ' Wh），不可常规随身登机';
    } else if (!tripOk) {
      overallTone = 'danger';
      overallTitle = '出行电量不够：可落入设备仅 ' + deliveredWh.toFixed(1) + ' Wh，距清单差 ' + (-surplusWh).toFixed(1) + ' Wh';
    } else if (flightZone === 'approve') {
      overallTone = 'warn';
      overallTitle = '电量够用（余 ' + surplusWh.toFixed(1) + ' Wh），但 ' + cellWh.toFixed(1) + ' Wh 处于需航司批准区间';
    } else {
      overallTone = 'safe';
      overallTitle = '合规且够用：' + cellWh.toFixed(1) + ' Wh 在免申报线内，覆盖清单后还余 ' + surplusWh.toFixed(1) + ' Wh';
    }

    return {
      cellMah: cellMah,
      cellWh: cellWh,
      portOutWh: portOutWh,
      theoryRated5VMah: theoryRated5VMah,
      deliveredWh: deliveredWh,
      overallEffPct: overallEffPct,
      lossBoardWh: cellWh - portOutWh,
      lossCableWh: portOutWh - deliveredWh,
      flightZone: flightZone,
      flightLabel: flightLabel,
      flightTone: flightTone,
      headroomToFreeWh: inp.limitFreeWh - cellWh,
      ratedCheck: ratedCheck,
      devices: deviceStats,
      tripNeedWh: tripNeedWh,
      coveragePct: coveragePct,
      surplusWh: surplusWh,
      tripOk: tripOk,
      reqCellWh: reqCellWh,
      reqCellMah: reqCellMah,
      reqExceedsFree: reqExceedsFree,
      maxFreeMah: maxFreeMah,
      overallTone: overallTone,
      overallTitle: overallTitle
    };
  }

  function buildSuggestions(inp, cur) {
    var list = [];
    // 1. If over limitFreeWh -> clamp to maxFreeMah (e.g., 27000 mAh at 3.7V)
    if (cur.flightZone !== 'free' && cur.maxFreeMah >= 1000 && cur.maxFreeMah < inp.cellMah) {
      var clamped = evaluateBank(inp, { cellMah: cur.maxFreeMah });
      list.push({
        id: 'clamp_to_free_wh',
        title: '换用免申报压线容量：' + cur.maxFreeMah + ' mAh（' + clamped.cellWh.toFixed(1) + ' Wh ≤ ' + inp.limitFreeWh + ' Wh）',
        summary: '在 ' + inp.cellV + ' V 电芯下，' + cur.maxFreeMah + ' mAh 可落回 ' + inp.limitFreeWh + ' Wh 常规参考线以内，端到端可交付 ' + clamped.deliveredWh.toFixed(1) + ' Wh。',
        patch: { cellMah: cur.maxFreeMah }
      });
    }

    // 2. If trip not covered -> offer switching to 20%-80% top-up (chargeSpanPct=60)
    if (!cur.tripOk && inp.chargeSpanPct > 65) {
      var span60 = evaluateBank(inp, { chargeSpanPct: 60 });
      list.push({
        id: 'switch_span_60',
        title: '改按 20%→80% 补电口径（60% 跨度，清单降至 ' + span60.tripNeedWh.toFixed(1) + ' Wh）',
        summary: '旅途中把设备补到 80% 即可避免末段涓流慢充；清单需求降至 ' + span60.tripNeedWh.toFixed(1) + ' Wh，现有充电宝' + (span60.tripOk ? ('直接够用且余 ' + span60.surplusWh.toFixed(1) + ' Wh') : ('覆盖率升至 ' + span60.coveragePct.toFixed(1) + '%')) + '。',
        patch: { chargeSpanPct: 60 }
      });
    }

    // 3. If trip not covered -> upgrade capacity (either exact reqCellMah if <= limitFreeWh, or maxFreeMah if exceeds)
    if (!cur.tripOk) {
      if (!cur.reqExceedsFree && cur.reqCellMah <= 100000 && cur.reqCellMah > inp.cellMah) {
        var roundedMah = Math.ceil(cur.reqCellMah / 500) * 500;
        var afterUp = evaluateBank(inp, { cellMah: roundedMah });
        list.push({
          id: 'upgrade_mah_exact',
          title: '升级电芯容量至 ' + roundedMah + ' mAh（' + afterUp.cellWh.toFixed(1) + ' Wh，覆盖全清单且不超线）',
          summary: '满足当前 ' + cur.tripNeedWh.toFixed(1) + ' Wh 出行清单至少需 ' + cur.reqCellMah + ' mAh；选 ' + roundedMah + ' mAh 可一次性覆盖并保持在 ' + inp.limitFreeWh + ' Wh 以内。',
          patch: { cellMah: roundedMah }
        });
      } else if (cur.reqExceedsFree && cur.maxFreeMah > inp.cellMah) {
        var atFree = evaluateBank(inp, { cellMah: cur.maxFreeMah });
        list.push({
          id: 'upgrade_to_free_cap',
          title: '单块最多升到 ' + cur.maxFreeMah + ' mAh（99.9 Wh 压线；若要全覆盖建议拆两块带）',
          summary: '全覆盖清单需 ' + cur.reqCellWh.toFixed(1) + ' Wh（约 ' + cur.reqCellMah + ' mAh）已超单块 ' + inp.limitFreeWh + ' Wh 线；先切到单块压线 ' + cur.maxFreeMah + ' mAh 可把覆盖率提至 ' + atFree.coveragePct.toFixed(1) + '%。',
          patch: { cellMah: cur.maxFreeMah }
        });
      }
    }

    return list;
  }

  function analyze(rawInput) {
    var val = validateInput(rawInput);
    if (!val.ok) {
      return { ok: false, errors: val.errors };
    }
    var inp = val.input;
    var cur = evaluateBank(inp);

    var tierMahs = [5000, 10000, 20000, 27000, 30000];
    var tierTable = tierMahs.map(function (m) {
      var r = evaluateBank(inp, { cellMah: m });
      return {
        cellMah: m,
        cellWh: r.cellWh,
        rated5VMah: r.theoryRated5VMah,
        deliveredWh: r.deliveredWh,
        flightZone: r.flightZone,
        flightTone: r.flightTone,
        tripOk: r.tripOk,
        coveragePct: r.coveragePct
      };
    });

    var suggestions = buildSuggestions(inp, cur);

    return {
      ok: true,
      input: inp,
      current: cur,
      tierTable: tierTable,
      suggestions: suggestions
    };
  }

  return {
    DEFAULT_INPUT: DEFAULT_INPUT,
    PRESETS: PRESETS,
    cloneInput: cloneInput,
    validateInput: validateInput,
    evaluateBank: evaluateBank,
    analyze: analyze
  };
}));
