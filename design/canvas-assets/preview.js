// 总预览运行时（design/canvas-assets 根 · 任务 task-mwq0m0ta-5）。
//
// 数据源：preview-data.js 的 window.MM_CANVAS_OVERVIEW（build.mjs 聚合产物）。
// 职责：分页导航（含 #hash 深链）+ 总览统计表渲染。零网络、零 GIF、file:// 可用。

(function () {
  'use strict';

  var data = window.MM_CANVAS_OVERVIEW;
  var nav = document.getElementById('nav');
  var statsBox = document.getElementById('stats');

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showTab(key) {
    var section = document.getElementById('tab-' + key);
    if (!section) return;
    var buttons = nav.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i += 1) {
      buttons[i].classList.toggle('on', buttons[i].getAttribute('data-tab') === key);
    }
    var tabs = document.querySelectorAll('section.tab');
    for (var j = 0; j < tabs.length; j += 1) {
      tabs[j].classList.toggle('on', tabs[j].id === 'tab-' + key);
    }
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#' + key);
    }
  }

  nav.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('button') : null;
    if (btn && btn.getAttribute('data-tab')) {
      showTab(btn.getAttribute('data-tab'));
    }
  });

  function renderStats() {
    if (!data || !statsBox) return;
    var m = data.manifest;
    var rows = m.domains.map(function (d) {
      var durations = d.timeline.entries
        .filter(function (e) { return !e.reduced; })
        .map(function (e) { return e.scope + ' ' + e.durationMs + 'ms' + (e.easing ? ' · ' + e.easing : ''); })
        .slice(0, 4)
        .join('<br>');
      return [
        '<tr>',
        '<th><a href="' + escapeHtml(d.preview.entry) + '" target="_blank" rel="noopener">' + escapeHtml(d.domain) + '</a></th>',
        '<td>' + escapeHtml(d.title) + '</td>',
        '<td>' + d.assets.length + '</td>',
        '<td>' + d.reusedSources.length + '</td>',
        '<td>' + d.ids.length + '</td>',
        '<td>' + durations + '</td>',
        '</tr>',
      ].join('');
    }).join('');
    var totals = m.totals;
    statsBox.innerHTML = [
      '<table class="stats">',
      '<thead><tr><th>域</th><th>内容</th><th>本地资产</th><th>复用源</th><th>ID</th><th>时间轴（节选）</th></tr></thead>',
      '<tbody>',
      rows,
      '<tr class="totals"><th>合计（' + totals.domains + ' 域）</th><td></td>',
      '<td>' + totals.assets + '</td><td>' + totals.reusedSources + '</td><td>' + totals.ids + '</td><td></td></tr>',
      '</tbody>',
      '</table>',
      '<p class="sub">命名规范 ' + escapeHtml(m.namingConvention) + '；根 manifest ' + escapeHtml(m.generatedBy.file) +
        ' SHA ' + escapeHtml(m.generatedBy.sha256.slice(0, 16)) + '…；easing 白名单 ' +
        escapeHtml(m.easingAllowlist.join(' / ')) + '。</p>',
    ].join('');
    var style = document.createElement('style');
    style.textContent = [
      'table.stats{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:13px}',
      'table.stats th,table.stats td{padding:8px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}',
      'table.stats thead th{background:#eef5f1;font-size:12.5px;color:var(--muted)}',
      'table.stats tbody th a{color:var(--mintdark);font-weight:700;text-decoration:none}',
      'table.stats tr.totals td,table.stats tr.totals th{background:#f6faf7;font-weight:700;border-bottom:0}',
      '.stats + .sub{margin-top:8px}',
    ].join('');
    statsBox.appendChild(style);
  }

  renderStats();

  var hash = (window.location.hash || '').replace(/^#/, '');
  if (hash) showTab(hash);
})();
