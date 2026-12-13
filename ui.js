(function () {
  'use strict';

  var Core = window.AppCore;
  var STORAGE_KEY = 'pick_powerbank_v1_state';

  var state = Core.cloneInput(Core.DEFAULT_INPUT);
  var lastUndoSnapshot = null;
  var lastUndoLabel = '';
  var lastResult = null;

  var els = {
    presetBar: document.getElementById('presetBar'),
    errorBanner: document.getElementById('errorBanner'),
    errorList: document.getElementById('errorList'),
    verdictStrip: document.getElementById('verdictStrip'),
    verdictTitle: document.getElementById('verdictTitle'),
    whChip: document.getElementById('whChip'),
    rulerLabel: document.getElementById('rulerLabel'),
    rulerStatus: document.getElementById('rulerStatus'),
    rZoneFree: document.getElementById('rZoneFree'),
    rZoneApp: document.getElementById('rZoneApp'),
    rZoneOver: document.getElementById('rZoneOver'),
    rPointer: document.getElementById('rPointer'),
    rulerTicks: document.getElementById('rulerTicks'),
    fsCell: document.getElementById('fsCell'),
    fsCellSub: document.getElementById('fsCellSub'),
    fsPort: document.getElementById('fsPort'),
    fsPortSub: document.getElementById('fsPortSub'),
    fsDeliv: document.getElementById('fsDeliv'),
    fsDelivSub: document.getElementById('fsDelivSub'),
    ratedNote: document.getElementById('ratedNote'),
    inpMah: document.getElementById('inpMah'),
    inpCellV: document.getElementById('inpCellV'),
    inpDeclared: document.getElementById('inpDeclared'),
    inpBankEff: document.getElementById('inpBankEff'),
    inpRecvEff: document.getElementById('inpRecvEff'),
    inpSpan: document.getElementById('inpSpan'),
    inpFreeWh: document.getElementById('inpFreeWh'),
    inpMaxWh: document.getElementById('inpMaxWh'),
    btnAddDev: document.getElementById('btnAddDev'),
    devList: document.getElementById('devList'),
    tripSummary: document.getElementById('tripSummary'),
    undoBar: document.getElementById('undoBar'),
    undoText: document.getElementById('undoText'),
    btnUndo: document.getElementById('btnUndo'),
    sugList: document.getElementById('sugList'),
    tierBody: document.getElementById('tierBody'),
    btnReset: document.getElementById('btnReset'),
    btnImportJson: document.getElementById('btnImportJson'),
    fileImport: document.getElementById('fileImport'),
    btnCsv: document.getElementById('btnCsv'),
    btnMd: document.getElementById('btnMd'),
    btnJson: document.getElementById('btnJson'),
    btnPng: document.getElementById('btnPng'),
    statusMsg: document.getElementById('statusMsg')
  };

  function setStatus(m) { els.statusMsg.textContent = m; }
  function fmt(n, d) { return (typeof n === 'number' && Number.isFinite(n)) ? n.toFixed(d) : '—'; }
  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function saveLocal() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function loadLocal() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      var chk = Core.validateInput(parsed);
      if (chk.ok) { state = Core.cloneInput(chk.input); return true; }
    } catch (e) {}
    return false;
  }

  function renderDeviceRows() {
    els.devList.innerHTML = state.devices.map(function (d, idx) {
      return '<div class="dev-row" data-dev-idx="' + idx + '">' +
        '<div class="field"><label>设备名</label><input type="text" class="dev-name" data-field="name" maxlength="24" value="' + escHtml(d.name) + '"></div>' +
        '<div class="field"><label>容量(mAh)</label><input type="number" data-field="mah" min="100" max="50000" step="100" value="' + d.mah + '"></div>' +
        '<div class="field"><label>电压(V)</label><input type="number" data-field="volt" min="3.0" max="15.0" step="0.05" value="' + d.volt + '"></div>' +
        '<div class="field"><label>充几次</label><input type="number" data-field="count" min="0" max="20" step="1" value="' + d.count + '"></div>' +
        '<button type="button" class="btn sm" data-del-dev="' + idx + '"' + (state.devices.length <= 1 ? ' disabled' : '') + '>删</button>' +
        '<div class="dev-meta" id="devMeta_' + idx + '">—</div>' +
        '</div>';
    }).join('');
    els.btnAddDev.disabled = state.devices.length >= 4;
  }

  function syncInputs() {
    els.inpMah.value = String(state.cellMah);
    els.inpCellV.value = String(state.cellV);
    els.inpDeclared.value = String(state.declaredRatedMah);
    els.inpBankEff.value = String(state.bankEffPct);
    els.inpRecvEff.value = String(state.recvEffPct);
    els.inpSpan.value = String(state.chargeSpanPct);
    els.inpFreeWh.value = String(state.limitFreeWh);
    els.inpMaxWh.value = String(state.limitMaxWh);
    renderDeviceRows();
  }

  function readRawInputs() {
    function p(el) { var s = String(el.value).trim(); return s === '' ? NaN : Number(s); }
    var rows = Array.from(els.devList.querySelectorAll('.dev-row'));
    var devices = rows.map(function (row) {
      var nm = row.querySelector('[data-field="name"]').value;
      var mah = p(row.querySelector('[data-field="mah"]'));
      var volt = p(row.querySelector('[data-field="volt"]'));
      var cnt = p(row.querySelector('[data-field="count"]'));
      return { name: nm, mah: mah, volt: volt, count: cnt };
    });
    return {
      cellMah: p(els.inpMah),
      cellV: p(els.inpCellV),
      declaredRatedMah: p(els.inpDeclared),
      bankEffPct: p(els.inpBankEff),
      recvEffPct: p(els.inpRecvEff),
      chargeSpanPct: p(els.inpSpan),
      limitFreeWh: p(els.inpFreeWh),
      limitMaxWh: p(els.inpMaxWh),
      devices: devices
    };
  }

  function setExportsEnabled(on) {
    els.btnCsv.disabled = !on;
    els.btnMd.disabled = !on;
    els.btnJson.disabled = !on;
    els.btnPng.disabled = !on;
  }

  function renderError(errors) {
    lastResult = null;
    els.errorBanner.classList.add('show');
    els.errorList.innerHTML = errors.map(function (e) { return '<li>' + escHtml(e) + '</li>'; }).join('');
    els.verdictStrip.className = 'verdict-strip danger';
    els.verdictTitle.textContent = '参数无效，已暂停核算';
    els.whChip.textContent = '—';
    els.rulerStatus.textContent = '—';
    els.fsCell.textContent = '—'; els.fsCellSub.textContent = '';
    els.fsPort.textContent = '—'; els.fsPortSub.textContent = '';
    els.fsDeliv.textContent = '—'; els.fsDelivSub.textContent = '';
    els.ratedNote.className = 'rated-note';
    els.ratedNote.textContent = '机身 5V 额定容量核对：请先修正参数。';
    els.tripSummary.textContent = '';
    els.sugList.innerHTML = '<div class="sug-item"><p>参数无效，无法生成选型改法。</p></div>';
    els.tierBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--muted);">参数无效，档位表已清空</td></tr>';
    setExportsEnabled(false);
  }

  function renderResult(res) {
    lastResult = res;
    var inp = res.input;
    var c = res.current;
    els.errorBanner.classList.remove('show');
    els.errorList.innerHTML = '';
    setExportsEnabled(true);

    els.verdictStrip.className = 'verdict-strip ' + c.overallTone;
    els.verdictTitle.textContent = c.overallTitle;
    els.whChip.textContent = fmt(c.cellWh, 2) + ' Wh · ' + c.flightLabel;

    // Ruler scale (0 to maxScale)
    var maxScale = Math.max(200, Math.ceil(inp.limitMaxWh * 1.25 / 20) * 20);
    var pFree = (inp.limitFreeWh / maxScale) * 100;
    var pApp = ((inp.limitMaxWh - inp.limitFreeWh) / maxScale) * 100;
    var pOver = Math.max(0, 100 - pFree - pApp);
    els.rZoneFree.style.width = pFree.toFixed(1) + '%';
    els.rZoneApp.style.width = pApp.toFixed(1) + '%';
    els.rZoneOver.style.width = pOver.toFixed(1) + '%';
    els.rPointer.style.left = Math.min(99, Math.max(1, (c.cellWh / maxScale) * 100)).toFixed(1) + '%';
    els.rulerLabel.textContent = '登机能量参考刻度（0–' + maxScale + ' Wh）';
    els.rulerStatus.textContent = c.headroomToFreeWh >= 0
      ? ('距 ' + inp.limitFreeWh + ' Wh 线还余 ' + fmt(c.headroomToFreeWh, 2) + ' Wh')
      : ('超出 ' + inp.limitFreeWh + ' Wh 线 ' + fmt(-c.headroomToFreeWh, 2) + ' Wh');
    els.rulerTicks.innerHTML =
      '<span>0 Wh</span>' +
      '<span>' + inp.limitFreeWh + ' Wh (免申报)</span>' +
      '<span>' + inp.limitMaxWh + ' Wh (批准上限)</span>' +
      '<span>' + maxScale + '+ Wh</span>';

    // 3-step funnel
    els.fsCell.textContent = fmt(c.cellWh, 2) + ' Wh';
    els.fsCellSub.textContent = inp.cellMah + ' mAh × ' + inp.cellV + ' V（免申报上限约 ' + c.maxFreeMah + ' mAh）';

    els.fsPort.textContent = fmt(c.portOutWh, 2) + ' Wh';
    els.fsPortSub.textContent = '5V 理论额定 ' + Math.round(c.theoryRated5VMah) + ' mAh · 升压损耗 ' + fmt(c.lossBoardWh, 2) + ' Wh';

    els.fsDeliv.textContent = fmt(c.deliveredWh, 2) + ' Wh';
    els.fsDelivSub.textContent = '端到端效率 ' + fmt(c.overallEffPct, 1) + '% · 线材与机内损 ' + fmt(c.lossCableWh, 2) + ' Wh';

    if (c.ratedCheck) {
      els.ratedNote.className = 'rated-note ' + c.ratedCheck.tone;
      els.ratedNote.textContent = '机身 5V 额定容量核对（标称 ' + c.ratedCheck.declaredMah + ' mAh = ' + fmt(c.ratedCheck.impliedWh, 2) + ' Wh）：' + c.ratedCheck.verdict;
    } else {
      els.ratedNote.className = 'rated-note';
      els.ratedNote.textContent = '未填写机身 5V 额定容量（0 mAh），跳过虚标体检；按 ' + inp.bankEffPct + '% 效率推算 5V 额定约 ' + Math.round(c.theoryRated5VMah) + ' mAh。';
    }

    // Update per-device meta lines
    c.devices.forEach(function (ds, idx) {
      var meta = document.getElementById('devMeta_' + idx);
      if (meta) {
        meta.textContent = '单次满电 ' + fmt(ds.fullWh, 2) + ' Wh · 本次计划需 ' + fmt(ds.subtotalWh, 2) + ' Wh · 若专充此台可满充 ' + fmt(ds.soloFullCharges, 2) + ' 次';
      }
    });
    els.tripSummary.textContent = '清单总需 ' + fmt(c.tripNeedWh, 2) + ' Wh（覆盖率 ' + fmt(c.coveragePct, 1) + '%） · 全覆盖需电芯 ≥ ' + fmt(c.reqCellWh, 1) + ' Wh（约 ' + c.reqCellMah + ' mAh）';

    // Suggestions
    if (!res.suggestions || res.suggestions.length === 0) {
      els.sugList.innerHTML = '<div class="sug-item"><h4>当前容量既在免申报线内又覆盖出行清单</h4><p>可点击下方不同容量档位对比轻便度，或添加更多出行设备做压力测试。</p></div>';
    } else {
      els.sugList.innerHTML = res.suggestions.map(function (s, idx) {
        return '<div class="sug-item"><h4>' + escHtml(s.title) + '</h4><p>' + escHtml(s.summary) + '</p>' +
          '<button type="button" class="btn primary" data-sug-idx="' + idx + '">采用此改法</button></div>';
      }).join('');
    }

    // Tier table
    els.tierBody.innerHTML = res.tierTable.map(function (t) {
      var isCur = Math.abs(t.cellMah - inp.cellMah) < 10;
      var zText = t.flightZone === 'free' ? '免申报' : (t.flightZone === 'approve' ? '需批准' : '超上限');
      var okText = t.tripOk ? '够充' : ('缺 ' + fmt(100 - t.coveragePct, 0) + '%');
      var tone = t.flightZone === 'exceed' ? 'danger' : (t.tripOk ? t.flightTone : 'danger');
      return '<tr class="click-row' + (isCur ? ' cur-row' : '') + '" data-mah="' + t.cellMah + '">' +
        '<td>' + t.cellMah + ' mAh</td>' +
        '<td>' + fmt(t.cellWh, 1) + ' Wh</td>' +
        '<td>' + Math.round(t.rated5VMah) + ' mAh</td>' +
        '<td>' + fmt(t.deliveredWh, 1) + ' Wh</td>' +
        '<td><span class="b-pill ' + tone + '">' + zText + ' · ' + okText + '</span></td>' +
        '</tr>';
    }).join('');
  }

  function recompute(persist) {
    var raw = readRawInputs();
    var res = Core.analyze(raw);
    if (!res.ok) { renderError(res.errors); return; }
    state = Core.cloneInput(res.input);
    if (persist !== false) saveLocal();
    renderResult(res);
  }

  // Exports
  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function csvSafe(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    if (!lastResult || !lastResult.ok) return;
    var lines = [['标称容量(mAh)', '电芯能量(Wh)', '5V理论额定(mAh)', '端到端交付(Wh)', '登机区间', '覆盖清单'].map(csvSafe).join(',')];
    lastResult.tierTable.forEach(function (t) {
      lines.push([t.cellMah, t.cellWh.toFixed(2), Math.round(t.rated5VMah), t.deliveredWh.toFixed(2), t.flightZone, t.tripOk ? '是' : '否'].map(csvSafe).join(','));
    });
    triggerDownload(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }), 'pick-powerbank-tiers.csv');
    setStatus('已导出 CSV（常见容量档位对照表）。');
  }

  function exportMd() {
    if (!lastResult || !lastResult.ok) return;
    var inp = lastResult.input;
    var c = lastResult.current;
    var md = [
      '# 挑充电宝 — 瓦时登机标尺与出行补电报告',
      '',
      '> 提示：默认数值为虚构示例；登机与客舱使用规定请以承运航司最新公告为准。',
      '',
      '## 充电宝三段能量核算',
      '- 电芯参数：' + inp.cellMah + ' mAh × ' + inp.cellV + ' V = **' + fmt(c.cellWh, 2) + ' Wh**（' + c.flightLabel + '）',
      '- 端口输出（' + inp.bankEffPct + '% 效率）：' + fmt(c.portOutWh, 2) + ' Wh（5V 理论额定 ' + Math.round(c.theoryRated5VMah) + ' mAh）',
      '- 落入设备净电量（端到端 ' + fmt(c.overallEffPct, 1) + '%）：**' + fmt(c.deliveredWh, 2) + ' Wh**',
      '- **结论**：' + c.overallTitle,
      '- 清单总需：' + fmt(c.tripNeedWh, 2) + ' Wh（单次补电跨度 ' + inp.chargeSpanPct + '%），全覆盖需电芯 ≥ ' + fmt(c.reqCellWh, 1) + ' Wh（约 ' + c.reqCellMah + ' mAh）',
      '',
      '## 出行设备清单',
      '| 设备 | 容量 | 电压 | 计划次数 | 需电 Wh | 专充可满充 |',
      '|---|---|---|---|---|---|'
    ];
    c.devices.forEach(function (d) {
      md.push('| ' + d.name + ' | ' + d.mah + ' mAh | ' + d.volt + ' V | ' + d.count + ' | ' + fmt(d.subtotalWh, 2) + ' Wh | ' + fmt(d.soloFullCharges, 2) + ' 次 |');
    });
    triggerDownload(new Blob([md.join('\n')], { type: 'text/markdown;charset=utf-8' }), 'pick-powerbank-report.md');
    setStatus('已导出 Markdown 选型报告。');
  }

  function exportJson() {
    if (!lastResult || !lastResult.ok) return;
    var c = lastResult.current;
    var payload = {
      app: 'pick-powerbank',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      input: lastResult.input,
      summary: {
        cellWh: Number(c.cellWh.toFixed(4)),
        theoryRated5VMah: Math.round(c.theoryRated5VMah),
        deliveredWh: Number(c.deliveredWh.toFixed(4)),
        tripNeedWh: Number(c.tripNeedWh.toFixed(4)),
        flightZone: c.flightZone,
        tripOk: c.tripOk
      }
    };
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), 'pick-powerbank-backup.json');
    setStatus('已导出 JSON 备份。');
  }

  function wrapText(ctx, text, maxW) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var t = cur + text[i];
      if (ctx.measureText(t).width > maxW && cur.length > 0) { lines.push(cur); cur = text[i]; } else { cur = t; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function exportPng() {
    if (!lastResult || !lastResult.ok) return;
    var inp = lastResult.input;
    var c = lastResult.current;
    var W = 1080, H = 1350;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f5f7f6';
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = '#162421';
    ctx.fillRect(0, 0, W, 224);
    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('充电宝瓦时登机标尺与出行补电选型卡', 64, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('挑充电宝', 64, 144);
    ctx.fillStyle = '#a7c4bd';
    ctx.font = '23px monospace';
    ctx.fillText(inp.cellMah + ' mAh × ' + inp.cellV + ' V = ' + fmt(c.cellWh, 2) + ' Wh  |  端到端 ' + fmt(c.overallEffPct, 1) + '%', 64, 192);

    // Verdict
    var vBg = c.overallTone === 'danger' ? '#fee2e2' : (c.overallTone === 'warn' ? '#fef3c7' : '#e6f6f4');
    var vInk = c.overallTone === 'danger' ? '#b91c1c' : (c.overallTone === 'warn' ? '#b45309' : '#0f766e');
    ctx.fillStyle = vBg;
    ctx.fillRect(64, 254, W - 128, 92);
    ctx.fillStyle = vInk;
    ctx.font = 'bold 27px -apple-system, "PingFang SC", sans-serif';
    wrapText(ctx, c.overallTitle, W - 176).slice(0, 2).forEach(function (ln, idx) {
      ctx.fillText(ln, 88, 294 + idx * 34);
    });

    // 3 funnel cards
    var steps = [
      { t: '① 电芯能量 (安检看这里)', v: fmt(c.cellWh, 2) + ' Wh', s: c.flightLabel },
      { t: '② 端口输出 (5V 理论额定)', v: Math.round(c.theoryRated5VMah) + ' mAh', s: fmt(c.portOutWh, 2) + ' Wh · 升压损 ' + fmt(c.lossBoardWh, 1) + ' Wh' },
      { t: '③ 落入设备净电量', v: fmt(c.deliveredWh, 2) + ' Wh', s: '对比清单 ' + fmt(c.tripNeedWh, 1) + ' Wh（覆盖 ' + fmt(c.coveragePct, 1) + '%）' }
    ];
    steps.forEach(function (st, idx) {
      var y = 374 + idx * 130;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(64, y, W - 128, 112);
      ctx.strokeStyle = '#d1ddd8';
      ctx.lineWidth = 2;
      ctx.strokeRect(64, y, W - 128, 112);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(64, y, 8, 112);

      ctx.fillStyle = '#526661';
      ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(st.t, 92, y + 36);
      ctx.fillStyle = '#162421';
      ctx.font = 'bold 38px monospace';
      ctx.fillText(st.v, 92, y + 84);
      ctx.fillStyle = '#526661';
      ctx.font = '20px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(st.s, W - 90, y + 78);
      ctx.textAlign = 'left';
    });

    // Tier comparison panel
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(64, 784, W - 128, 410);
    ctx.strokeStyle = '#d1ddd8';
    ctx.strokeRect(64, 784, W - 128, 410);
    ctx.fillStyle = '#162421';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('常见容量档位与出行清单对比（补电跨度 ' + inp.chargeSpanPct + '%）', 90, 828);

    lastResult.tierTable.forEach(function (t, idx) {
      var ry = 876 + idx * 58;
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(t.cellMah + ' mAh', 90, ry);
      ctx.fillStyle = '#162421';
      ctx.font = '21px monospace';
      ctx.fillText(fmt(t.cellWh, 1) + ' Wh  →  净 ' + fmt(t.deliveredWh, 1) + ' Wh', 270, ry);
      var zt = t.flightZone === 'free' ? '免申报' : (t.flightZone === 'approve' ? '需批准' : '超上限');
      var ok = t.tripOk ? '够充' : ('缺 ' + fmt(100 - t.coveragePct, 0) + '%');
      ctx.fillStyle = (t.flightZone === 'exceed' || !t.tripOk) ? '#b91c1c' : (t.flightZone === 'approve' ? '#b45309' : '#0f766e');
      ctx.textAlign = 'right';
      ctx.fillText(zt + ' · ' + ok, W - 90, ry);
      ctx.textAlign = 'left';
    });

    // Footer
    ctx.fillStyle = '#526661';
    ctx.font = '19px -apple-system, "PingFang SC", sans-serif';
    var foot = '声明：默认数值为虚构工程示例；100/160 Wh 为常见民航参考刻度，客舱使用与随身携带细则以航司最新公告为准。';
    wrapText(ctx, foot, W - 128).slice(0, 2).forEach(function (ln, li) {
      ctx.fillText(ln, 64, 1252 + li * 28);
    });

    canvas.toBlob(function (blob) {
      if (!blob) return;
      triggerDownload(blob, 'pick-powerbank-card.png');
      setStatus('已导出 1080×1350 选型卡 PNG。');
    }, 'image/png');
  }

  // Presets
  Core.PRESETS.forEach(function (p) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.textContent = p.label;
    btn.title = p.note;
    btn.addEventListener('click', function () {
      lastUndoSnapshot = null;
      els.undoBar.classList.remove('show');
      state = Core.cloneInput(p.input);
      syncInputs();
      recompute(true);
      setStatus('已切换方案：' + p.label);
    });
    els.presetBar.appendChild(btn);
  });

  [els.inpMah, els.inpCellV, els.inpDeclared, els.inpBankEff, els.inpRecvEff, els.inpSpan, els.inpFreeWh, els.inpMaxWh].forEach(function (el) {
    el.addEventListener('input', function () { recompute(true); });
    el.addEventListener('change', function () { recompute(true); });
  });

  els.devList.addEventListener('input', function () { recompute(true); });
  els.devList.addEventListener('change', function () { recompute(true); });
  els.devList.addEventListener('click', function (ev) {
    var del = ev.target.closest('button[data-del-dev]');
    if (!del || state.devices.length <= 1) return;
    var idx = Number(del.getAttribute('data-del-dev'));
    state.devices.splice(idx, 1);
    renderDeviceRows();
    recompute(true);
    setStatus('已移除设备并重新核算。');
  });

  els.btnAddDev.addEventListener('click', function () {
    if (state.devices.length >= 4) return;
    state.devices.push({ name: '备用设备', mah: 4000, volt: 3.85, count: 1 });
    renderDeviceRows();
    recompute(true);
    setStatus('已添加 1 台出行设备。');
  });

  els.sugList.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-sug-idx]');
    if (!btn || !lastResult || !lastResult.ok) return;
    var sug = lastResult.suggestions[Number(btn.getAttribute('data-sug-idx'))];
    if (!sug || !sug.patch) return;
    lastUndoSnapshot = Core.cloneInput(state);
    lastUndoLabel = sug.title;
    Object.keys(sug.patch).forEach(function (k) { state[k] = sug.patch[k]; });
    syncInputs();
    recompute(true);
    els.undoText.textContent = '已采用：' + lastUndoLabel;
    els.undoBar.classList.add('show');
    setStatus('已采用改法并重新核算。');
  });

  els.btnUndo.addEventListener('click', function () {
    if (!lastUndoSnapshot) return;
    state = Core.cloneInput(lastUndoSnapshot);
    lastUndoSnapshot = null;
    els.undoBar.classList.remove('show');
    syncInputs();
    recompute(true);
    setStatus('已撤销上次采用，恢复修改前参数。');
  });

  els.tierBody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-mah]');
    if (!tr) return;
    els.inpMah.value = tr.getAttribute('data-mah');
    recompute(true);
    setStatus('已切至 ' + tr.getAttribute('data-mah') + ' mAh 档位。');
  });

  els.btnReset.addEventListener('click', function () {
    lastUndoSnapshot = null;
    els.undoBar.classList.remove('show');
    state = Core.cloneInput(Core.DEFAULT_INPUT);
    syncInputs();
    recompute(true);
    setStatus('已恢复默认虚构工程示例。');
  });

  els.btnImportJson.addEventListener('click', function () {
    els.fileImport.value = '';
    els.fileImport.click();
  });

  els.fileImport.addEventListener('change', function () {
    var f = els.fileImport.files && els.fileImport.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ''));
        var cand = parsed && parsed.input ? parsed.input : parsed;
        var chk = Core.validateInput(cand);
        if (!chk.ok) {
          setStatus('导入失败：JSON 参数无效（' + chk.errors[0] + '），已保留当前输入。');
          return;
        }
        state = Core.cloneInput(chk.input);
        lastUndoSnapshot = null;
        els.undoBar.classList.remove('show');
        syncInputs();
        recompute(true);
        setStatus('已导入 JSON 备份并重新核算。');
      } catch (e) {
        setStatus('导入失败：文件不是合法的 JSON 格式，已保留当前输入。');
      }
    };
    reader.readAsText(f, 'utf-8');
  });

  els.btnCsv.addEventListener('click', exportCsv);
  els.btnMd.addEventListener('click', exportMd);
  els.btnJson.addEventListener('click', exportJson);
  els.btnPng.addEventListener('click', exportPng);

  var restored = loadLocal();
  syncInputs();
  recompute(false);
  setStatus(restored ? '已从本机浏览器恢复上次保存的充电宝配置。' : '当前加载默认虚构工程示例（20,000 mAh / 3.7 V / 手机×2+平板+耳机）。');
})();
