/**
 * admin.js - Complete Authenticated Admin Panel UI backed by Flask REST API.
 */
window.Admin = (function () {
  let monthlyChart = null;
  let categoryChart = null;

  const cache = {
    contribFilters: { status: 'ALL', mode: 'ALL', search: '' },
    ledgerFilters: { type: 'ALL', category: 'ALL', search: '' },
    memberFilters: { search: '', pendingOnly: false },
    reportType: 'summary',
    reportDate: new Date().toISOString().slice(0, 10),
    reportMonth: new Date().toISOString().slice(0, 7),
    lastReportData: null,
    settingsTab: 'event',
    tempFile: null,
    contributions: [],
    ledger: null,
    members: []
  };

  function destroyCharts() {
    if (monthlyChart) { monthlyChart.destroy(); monthlyChart = null; }
    if (categoryChart) { categoryChart.destroy(); categoryChart = null; }
  }

  async function render() {
    const el = document.getElementById('main-content');
    destroyCharts();
    if (!App.state.adminUser) { renderLogin(el); return; }

    const tab = App.state.adminTab;
    try {
      if (tab === 'dashboard') await renderDashboard(el);
      else if (tab === 'contributions') await renderContributions(el);
      else if (tab === 'ledger') await renderLedger(el);
      else if (tab === 'members') await renderMembers(el);
      else if (tab === 'reports') await renderReports(el);
      else if (tab === 'settings') await renderSettings(el);
    } catch (err) {
      el.innerHTML = '<div class="card"><p style="color:#B91C1C;font-weight:700;">' + App.esc(err.message) + '</p>' +
        '<button class="btn btn-primary" onclick="App.render()">Retry</button></div>';
    }
  }

  function renderLogin(el) {
    el.innerHTML =
      '<div class="login-wrap"><div class="card" style="padding:26px 22px;">' +
        '<div class="login-header"><div class="login-icon">' + App.ICONS.lock + '</div>' +
          '<h2 style="margin:0 0 4px;color:var(--green-900);font-size:19px;">' + App.esc(t('adminLoginTitle')) + '</h2>' +
          '<p class="text-muted" style="margin:0;">' + App.esc(t('adminLoginSub')) + '</p></div>' +
        '<form onsubmit="Admin.handleLogin(event)">' +
          '<div class="form-group"><label>' + App.esc(t('username')) + '</label><input class="form-control" name="username" autocomplete="username" required></div>' +
          '<div class="form-group mt-3"><label>' + App.esc(t('password')) + '</label><input class="form-control" name="password" type="password" autocomplete="current-password" required></div>' +
          '<button type="submit" class="btn btn-primary full-width mt-3">' + App.esc(t('signIn')) + '</button>' +
        '</form>' +
      '</div></div>';
  }

  async function handleLogin(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Signing in...');
    try {
      const res = await App.api('/api/auth/login', { method: 'POST', body: { username: fd.get('username'), password: fd.get('password') } });
      App.state.adminUser = res.user;
      App.toast('Welcome, ' + res.user.fullName);
      render();
    } catch (err) {
      App.toast(err.message, true);
    } finally {
      App.showLoading(false);
    }
  }

  async function logout() {
    App.showLoading(true, 'Signing out...');
    try { await App.api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    App.state.adminUser = null;
    App.showLoading(false);
    render();
  }

  async function renderDashboard(el) {
    el.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    const d = await App.api('/api/admin/dashboard');
    const k = d.kpis;

    el.innerHTML =
      '<div class="section-heading"><h2>' + App.esc(t('navDashboard')) + '</h2>' +
        '<div style="display:flex;gap:8px;align-items:center;"><span class="badge badge-neutral">' + App.esc(d.user.fullName) + ' (' + App.esc(d.user.role) + ')</span>' +
        '<button class="btn btn-outline btn-sm" onclick="Admin.logout()">' + App.esc(t('signOut')) + '</button></div></div>' +
      (k.pendingCount > 0
        ? '<div class="alert-gold"><div><strong>' + k.pendingCount + ' ' + App.esc(t('pendingApprovals')) + '</strong> (' + App.esc(App.fmtInr(k.pendingAmount)) + ')</div>' +
          '<button class="btn btn-gold btn-sm" onclick="Admin.openPendingQueue()">' + App.esc(t('reviewAll')) + '</button></div>' : '') +
      '<div class="kpi-grid">' +
        '<div class="kpi-card accent-green"><div class="kpi-label">' + App.esc(t('totalCollection')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(k.totalCollection)) + '</div><div class="kpi-sub">' + k.verifiedContributions + ' / ' + k.totalContributions + ' ' + App.esc(t('verifiedCount')) + '</div></div>' +
        '<div class="kpi-card accent-red"><div class="kpi-label">' + App.esc(t('totalExpenses')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(k.totalExpense)) + '</div><div class="kpi-sub">' + App.esc(t('totalIncome')) + ': ' + App.esc(App.fmtInr(k.totalIncome)) + '</div></div>' +
        '<div class="kpi-card accent-gold"><div class="kpi-label">' + App.esc(t('availableBalance')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(k.availableBalance)) + '</div><div class="kpi-sub">INR</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">' + App.esc(t('totalMembers')) + '</div><div class="kpi-val">' + k.totalMembers + '</div><div class="kpi-sub">' + App.esc(t('totalContributions')) + ': ' + k.totalContributions + '</div></div>' +
      '</div>' +
      '<div class="two-col">' +
        '<div class="card"><div class="card-header"><h3 class="card-title">' + App.esc(t('monthlyChartTitle')) + '</h3></div><div class="chart-box"><canvas id="chart-monthly"></canvas></div></div>' +
        '<div class="card"><div class="card-header"><h3 class="card-title">' + App.esc(t('expenseCatChartTitle')) + '</h3></div><div class="chart-box"><canvas id="chart-category"></canvas></div></div>' +
      '</div>' +
      '<div class="two-col">' +
        '<div class="card"><div class="card-header"><h3 class="card-title">' + App.esc(t('recentPendingTitle')) + '</h3><button class="btn btn-outline btn-sm" onclick="Admin.openPendingQueue()">' + App.esc(t('reviewAll')) + '</button></div>' +
          (d.recentPending.length === 0 ? '<div class="empty-state">' + App.esc(t('noRecords')) + '</div>' : '<div class="item-list">' + d.recentPending.map(function (c) {
            return '<div class="item-card"><div class="item-card-top"><div><div class="item-card-title">' + App.esc(c.memberName) + '</div><div class="item-card-meta">' + App.esc(c.area) + ' • ' + App.esc(c.paymentMode) + '</div></div>' +
              '<strong class="money" style="color:var(--green-900);">' + App.esc(App.fmtInr(c.amount)) + '</strong></div>' +
              '<div class="item-card-actions"><button class="btn btn-success btn-sm" onclick="Admin.updateContribStatus(\'' + c.id + '\', \'Verified\')">✓ ' + App.esc(t('verify')) + '</button>' +
              '<button class="btn btn-danger btn-sm" onclick="Admin.updateContribStatus(\'' + c.id + '\', \'Rejected\')">✕ ' + App.esc(t('reject')) + '</button></div></div>';
          }).join('') + '</div>') + '</div>' +
        '<div class="card"><div class="card-header"><h3 class="card-title">' + App.esc(t('recentAuditTitle')) + '</h3></div>' +
          (d.recentAudit.length === 0 ? '<div class="empty-state">' + App.esc(t('noRecords')) + '</div>' : '<div class="item-list">' + d.recentAudit.map(function (a) {
            return '<div style="padding:8px 0;border-bottom:1px solid #EEF2F0;font-size:12.5px;"><div class="flex-between"><strong>' + App.esc(a.action) + '</strong><span class="text-muted">' + App.esc(a.timestamp) + '</span></div>' +
              '<div class="text-muted">' + App.esc(a.admin) + ' • ' + App.esc(a.sheet) + ' • ' + App.esc(a.recordId) + '</div></div>';
          }).join('') + '</div>') + '</div>' +
      '</div>';

    if (typeof Chart !== 'undefined') {
      const mCtx = document.getElementById('chart-monthly');
      if (mCtx) {
        monthlyChart = new Chart(mCtx, {
          type: 'bar',
          data: {
            labels: d.monthlySeries.map(function (x) { return x.month; }),
            datasets: [
              { label: t('totalCollection'), data: d.monthlySeries.map(function (x) { return x.collection; }), backgroundColor: '#0B3D2E', borderRadius: 6 },
              { label: t('totalExpenses'), data: d.monthlySeries.map(function (x) { return x.expense; }), backgroundColor: '#C9A227', borderRadius: 6 }
            ]
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
        });
      }
      const cCtx = document.getElementById('chart-category');
      if (cCtx && d.expenseByCategory.length > 0) {
        categoryChart = new Chart(cCtx, {
          type: 'doughnut',
          data: {
            labels: d.expenseByCategory.map(function (x) { return x.category; }),
            datasets: [{ data: d.expenseByCategory.map(function (x) { return x.amount; }), backgroundColor: ['#0B3D2E', '#C9A227', '#196B52', '#E5C158', '#2E7D60', '#8C6D14'] }]
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
        });
      }
    }
  }

  function openPendingQueue() { cache.contribFilters.status = 'Pending'; App.navigateAdmin('contributions'); }

  async function renderContributions(el) {
    el.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    const f = cache.contribFilters;
    const qs = new URLSearchParams(f).toString();
    const list = await App.api('/api/admin/contributions?' + qs);
    cache.contributions = list;

    el.innerHTML =
      '<div class="section-heading"><h2>' + App.esc(t('navContributions')) + ' (' + list.length + ')</h2>' +
        '<button class="btn btn-primary btn-sm" onclick="Admin.openContributionModal()">' + App.esc(t('addContribution')) + '</button></div>' +
      '<div class="pill-tabs">' + ['ALL', 'Pending', 'Verified', 'Rejected'].map(function (st) {
        return '<button class="pill-tab' + (f.status === st ? ' active' : '') + '" onclick="Admin.setContribFilter(\'status\', \'' + st + '\')">' + App.esc(st === 'ALL' ? t('all') : t(st.toLowerCase())) + '</button>';
      }).join('') + '</div>' +
      '<div class="filter-bar">' +
        '<input class="form-control" id="contrib-search" value="' + App.esc(f.search) + '" placeholder="' + App.esc(t('searchPlaceholder')) + '" onkeydown="if(event.key===\'Enter\') Admin.setContribFilter(\'search\', this.value)">' +
        '<select class="form-control" style="max-width:150px;" onchange="Admin.setContribFilter(\'mode\', this.value)">' +
          ['ALL', 'UPI', 'Bank Transfer', 'Cash', 'Cheque'].map(function (m) {
            return '<option value="' + m + '"' + (f.mode === m ? ' selected' : '') + '>' + (m === 'ALL' ? t('all') + ' Modes' : m) + '</option>';
          }).join('') + '</select>' +
        '<button class="btn btn-outline btn-sm" onclick="Admin.setContribFilter(\'search\', document.getElementById(\'contrib-search\').value)">Search</button></div>' +
      (list.length === 0 ? '<div class="card empty-state">' + App.esc(t('noRecords')) + '</div>' : '<div class="item-list">' + list.map(function (c) {
        return '<div class="item-card"><div class="item-card-top"><div>' +
          '<div class="item-card-title">' + App.esc(c.memberName) + ' <span class="badge badge-' + String(c.status).toLowerCase() + '">' + App.esc(c.status) + '</span></div>' +
          '<div class="item-card-meta">' + App.esc(c.area) + ' • 📱 ' + App.esc(c.mobile) + ' • ' + App.esc(c.paymentMode) + (c.transactionId ? ' • Ref: ' + App.esc(c.transactionId) : '') + '</div>' +
          (c.collectionMonth ? '<div class="item-card-meta">' + App.esc(ml('Month: ', 'મહિનો: ')) + App.esc(monthGridLabel(c.collectionMonth)) + '</div>' : '') +
          (c.receiptNo ? '<div class="item-card-meta" style="color:var(--green-800);font-weight:600;">Receipt: ' + App.esc(c.receiptNo) + '</div>' : '') +
          '</div><div class="text-right"><strong class="money" style="font-size:16px;color:var(--green-900);">' + App.esc(App.fmtInr(c.amount)) + '</strong><div class="text-muted" style="font-size:11px;">' + App.esc(String(c.createdAt).slice(0, 10)) + '</div></div></div>' +
          '<div class="item-card-actions">' +
            (c.status !== 'Verified' ? '<button class="btn btn-success btn-sm" onclick="Admin.updateContribStatus(\'' + c.id + '\', \'Verified\')">✓ ' + App.esc(t('verify')) + '</button>' : '') +
            (c.status !== 'Rejected' ? '<button class="btn btn-danger btn-sm" onclick="Admin.updateContribStatus(\'' + c.id + '\', \'Rejected\')">✕ ' + App.esc(t('reject')) + '</button>' : '') +
            (c.status === 'Verified' ? '<a class="btn btn-gold btn-sm" href="/api/admin/contributions/' + c.id + '/receipt" target="_blank">🧾 ' + App.esc(t('receipt')) + ' (PDF)</a>' : '') +
            (c.screenshotFileId ? '<button class="btn btn-outline btn-sm" onclick="Admin.viewPrivateFile(\'' + c.screenshotFileId + '\', \'Payment Screenshot\')">🖼 ' + App.esc(t('viewProof')) + '</button>' : '') +
            '<button class="btn btn-outline btn-sm" onclick="Admin.openContributionModal(\'' + c.id + '\')">' + App.esc(t('edit')) + '</button>' +
          '</div></div>';
      }).join('') + '</div>');
  }

  function setContribFilter(key, val) { cache.contribFilters[key] = val; render(); }

  async function openContributionModal(id) {
    let options = [];
    try { options = (await App.api('/api/admin/members/filter-options')).members; }
    catch (err) { App.toast(err.message, true); return; }
    cache.contributionMembers = options;
    cache.tempFile = null;
    const c = id ? cache.contributions.find(function (x) { return x.id === id; }) : null;
    const html =
      '<form onsubmit="Admin.saveContribution(event, \'' + (c ? c.id : '') + '\')">' +
        '<div class="form-grid cols-2">' +
          '<div class="form-group"><label>' + App.esc(t('memberName')) + ' *</label><input class="form-control" name="memberName" required value="' + App.esc(c ? c.memberName : '') + '"></div>' +
          '<div class="form-group"><label>' + App.esc(t('villageArea')) + ' *</label><input class="form-control" name="area" required value="' + App.esc(c ? c.area : '') + '"></div>' +
          '<div class="form-group"><label>' + App.esc(t('mobileNumber')) + ' *</label><input class="form-control" name="mobile" ' + (c && !c.mobile ? '' : 'required') + ' pattern="[6-9][0-9]{9}" maxlength="10" value="' + App.esc(c ? c.mobile : '') + '"></div>' +
          '<div class="form-group"><label>' + App.esc(t('amountInr')) + ' *</label><input class="form-control" name="amount" type="number" min="1" required value="' + App.esc(c ? c.amount : '') + '"></div>' +
          '<div class="form-group"><label>' + App.esc(t('paymentMode')) + '</label><select class="form-control" name="paymentMode">' +
            ['UPI', 'Bank Transfer', 'Cash', 'Cheque'].map(function (m) { return '<option value="' + m + '"' + (c && c.paymentMode === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="form-group"><label>Status</label><select class="form-control" name="status">' +
            ['Verified', 'Pending', 'Rejected'].map(function (s) { return '<option value="' + s + '"' + ((c ? c.status : 'Verified') === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
        '<div class="form-grid cols-2 mt-3">' +
        '<div class="form-group"><label>' + App.esc(ml('Link to member', 'સભ્ય સાથે જોડો')) + '</label><select class="form-control" name="memberId" onchange="Admin.selectContributionMember(this)"><option value="">' + App.esc(ml('Match automatically', 'આપમેળે શોધો')) + '</option>' +
        options.map(function(m){ return '<option value="' + App.esc(m.id) + '"' + (c && c.memberId === m.id ? ' selected' : '') + '>' + App.esc(m.name + ' — ' + m.area) + '</option>'; }).join('') +
        '</select></div>' +
        '<div class="form-group"><label>' + App.esc(ml('Collection month (optional)', 'ફાળાનો મહિનો (મરજિયાત)')) + '</label><input class="form-control" type="month" name="collectionMonth" value="' + App.esc(c ? (c.collectionMonth || '') : '') + '"></div>' +
        '</div>' +
        '<div class="form-group mt-3"><label>' + App.esc(t('transactionId')) + '</label><input class="form-control" name="transactionId" value="' + App.esc(c ? c.transactionId : '') + '"></div>' +
        '<div class="form-group mt-3"><label>' + App.esc(t('paymentScreenshot')) + '</label><input class="form-control" type="file" accept="image/jpeg,image/png,image/webp" onchange="Admin.captureModalFile(this, [\'image/jpeg\',\'image/png\',\'image/webp\'])"></div>' +
        '<div class="form-group mt-3"><label>' + App.esc(t('remarks')) + '</label><textarea class="form-control" name="remarks">' + App.esc(c ? c.remarks : '') + '</textarea></div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;"><button type="button" class="btn btn-outline" onclick="App.closeModal()">' + App.esc(t('cancel')) + '</button><button type="submit" class="btn btn-primary">' + App.esc(t('save')) + '</button></div>' +
      '</form>';
    App.openModal(c ? 'Edit Contribution' : t('addContribution'), html);
  }

  function selectContributionMember(select) {
    const form = select.form;
    const m = (cache.contributionMembers || []).find(function(x){ return x.id === select.value; });
    if (m) {
      form.elements.memberName.value = m.name;
      form.elements.area.value = m.area;
      form.elements.mobile.value = m.mobile || '';
      form.elements.mobile.required = !!m.mobile;
    } else {
      form.elements.mobile.required = true;
    }
  }

  async function captureModalFile(input, allowed) {
    try { cache.tempFile = await App.readFileAsPayload(input.files[0], allowed); }
    catch (err) { input.value = ''; cache.tempFile = null; App.toast(err.message, true); }
  }

  async function saveContribution(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Saving...');
    try {
      await App.api('/api/admin/contributions', {
        method: 'POST',
        body: {
          id: id || '', memberName: fd.get('memberName'), area: fd.get('area'), mobile: fd.get('mobile'),
          amount: Number(fd.get('amount')), paymentMode: fd.get('paymentMode'), status: fd.get('status'),
          memberId: fd.get('memberId') || '', collectionMonth: fd.get('collectionMonth') || '',
          transactionId: fd.get('transactionId'), remarks: fd.get('remarks'),
          screenshot: cache.tempFile ? { name: cache.tempFile.name, mimeType: cache.tempFile.mimeType, base64: cache.tempFile.base64 } : null
        }
      });
      App.closeModal(); App.toast('Contribution saved.'); render();
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function updateContribStatus(id, status) {
    App.showLoading(true, 'Updating...');
    try {
      await App.api('/api/admin/contributions/' + id + '/status', { method: 'POST', body: { status: status } });
      App.toast('Marked as ' + status); render();
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  function viewPrivateFile(fileId, title) {
    const url = '/api/admin/files/' + encodeURIComponent(fileId);
    App.openModal(title || 'Attachment',
      '<div style="text-align:center;"><img src="' + url + '" style="width:100%;border-radius:10px;max-height:70vh;object-fit:contain;" onerror="this.style.display=\'none\';document.getElementById(\'pdf-fallback\').style.display=\'block\';">' +
      '<iframe id="pdf-fallback" src="' + url + '" style="display:none;width:100%;height:500px;border:none;"></iframe></div>');
  }

  async function renderLedger(el) {
    el.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    const f = cache.ledgerFilters;
    const data = await App.api('/api/admin/ledger?' + new URLSearchParams(f).toString());
    cache.ledger = data;

    el.innerHTML =
      '<div class="section-heading"><h2>' + App.esc(t('navLedger')) + '</h2><button class="btn btn-primary btn-sm" onclick="Admin.openLedgerModal()">' + App.esc(t('addEntry')) + '</button></div>' +
      '<div class="kpi-grid cols-3">' +
        '<div class="kpi-card accent-green"><div class="kpi-label">' + App.esc(t('totalIncome')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.totals.totalIncome)) + '</div></div>' +
        '<div class="kpi-card accent-red"><div class="kpi-label">' + App.esc(t('totalExpenses')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.totals.totalExpense)) + '</div></div>' +
        '<div class="kpi-card accent-gold"><div class="kpi-label">' + App.esc(t('availableBalance')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.totals.balance)) + '</div></div>' +
      '</div>' +
      '<div class="filter-bar">' +
        '<input class="form-control" id="ledger-search" value="' + App.esc(f.search) + '" placeholder="' + App.esc(t('searchPlaceholder')) + '" onkeydown="if(event.key===\'Enter\') Admin.setLedgerFilter(\'search\', this.value)">' +
        '<select class="form-control" style="max-width:130px;" onchange="Admin.setLedgerFilter(\'type\', this.value)"><option value="ALL"' + (f.type === 'ALL' ? ' selected' : '') + '>' + App.esc(t('all')) + '</option><option value="INCOME"' + (f.type === 'INCOME' ? ' selected' : '') + '>' + App.esc(t('income')) + '</option><option value="EXPENSE"' + (f.type === 'EXPENSE' ? ' selected' : '') + '>' + App.esc(t('expense')) + '</option></select>' +
        '<select class="form-control" style="max-width:170px;" onchange="Admin.setLedgerFilter(\'category\', this.value)"><option value="ALL">' + App.esc(t('all')) + ' Categories</option>' +
          data.categories.map(function (c) { return '<option value="' + App.esc(c) + '"' + (f.category === c ? ' selected' : '') + '>' + App.esc(c) + '</option>'; }).join('') + '</select>' +
      '</div>' +
      '<div class="card" style="padding:0;overflow:hidden;"><div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th>' + App.esc(t('date')) + '</th><th>' + App.esc(t('description')) + '</th><th>' + App.esc(t('category')) + '</th>' +
        '<th class="num">' + App.esc(t('income')) + '</th><th class="num">' + App.esc(t('expense')) + '</th><th class="num">' + App.esc(t('runningBalance')) + '</th><th>' + App.esc(t('addedBy')) + '</th><th>Actions</th>' +
      '</tr></thead><tbody>' +
      (data.entries.length === 0 ? '<tr><td colspan="8" class="empty-state">' + App.esc(t('noRecords')) + '</td></tr>' : data.entries.map(function (r) {
        return '<tr><td style="white-space:nowrap;">' + App.esc(r.date) + '</td><td><strong>' + App.esc(r.description) + '</strong></td><td><span class="badge badge-neutral">' + App.esc(r.category) + '</span></td>' +
          '<td class="num" style="color:var(--success);font-weight:700;">' + (r.income ? App.esc(App.fmtInr(r.income)) : '—') + '</td>' +
          '<td class="num" style="color:var(--danger);font-weight:700;">' + (r.expense ? App.esc(App.fmtInr(r.expense)) : '—') + '</td>' +
          '<td class="num"><strong>' + App.esc(App.fmtInr(r.runningBalance)) + '</strong></td><td>' + App.esc(r.addedBy) + '</td><td style="white-space:nowrap;">' +
          (r.billFileId ? '<button class="btn btn-outline btn-sm" onclick="Admin.viewPrivateFile(\'' + r.billFileId + '\', \'Bill / Proof\')">📎</button> ' : '') +
          (r.refType !== 'CONTRIBUTION'
            ? '<button class="btn btn-outline btn-sm" onclick="Admin.openLedgerModal(\'' + r.id + '\')">' + App.esc(t('edit')) + '</button> <button class="btn btn-danger btn-sm" onclick="Admin.deleteLedgerEntry(\'' + r.id + '\')">✕</button>'
            : '<span class="text-muted" style="font-size:11px;">Linked</span>') + '</td></tr>';
      }).join('')) + '</tbody></table></div></div>';
  }

  function setLedgerFilter(key, val) { cache.ledgerFilters[key] = val; render(); }

  function openLedgerModal(id) {
    cache.tempFile = null;
    const r = id && cache.ledger ? cache.ledger.entries.find(function (x) { return x.id === id; }) : null;
    const isInc = r ? r.income > 0 : false;
    const cats = (cache.ledger && cache.ledger.categories) || ['Misc Expense'];
    const html =
      '<form onsubmit="Admin.saveLedgerEntry(event, \'' + (r ? r.id : '') + '\')">' +
        '<div class="form-grid cols-2">' +
          '<div class="form-group"><label>' + App.esc(t('date')) + ' *</label><input class="form-control" name="date" type="date" required value="' + App.esc(r ? r.date : new Date().toISOString().slice(0, 10)) + '"></div>' +
          '<div class="form-group"><label>Type *</label><select class="form-control" name="entryType"><option value="EXPENSE"' + (!isInc ? ' selected' : '') + '>' + App.esc(t('expense')) + '</option><option value="INCOME"' + (isInc ? ' selected' : '') + '>' + App.esc(t('income')) + '</option></select></div>' +
          '<div class="form-group"><label>Amount (₹) *</label><input class="form-control" name="amount" type="number" min="1" step="0.01" required value="' + App.esc(r ? (r.income || r.expense) : '') + '"></div>' +
          '<div class="form-group"><label>' + App.esc(t('category')) + ' *</label><select class="form-control" name="category">' + cats.map(function (c) { return '<option value="' + App.esc(c) + '"' + (r && r.category === c ? ' selected' : '') + '>' + App.esc(c) + '</option>'; }).join('') + '</select></div>' +
        '</div>' +
        '<div class="form-group mt-3"><label>' + App.esc(t('description')) + ' *</label><input class="form-control" name="description" required value="' + App.esc(r ? r.description : '') + '"></div>' +
        '<div class="form-group mt-3"><label>Bill / Photo (JPG, PNG, PDF, max 4 MB)</label><input class="form-control" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onchange="Admin.captureModalFile(this, [\'image/jpeg\',\'image/png\',\'image/webp\',\'application/pdf\'])"></div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;"><button type="button" class="btn btn-outline" onclick="App.closeModal()">' + App.esc(t('cancel')) + '</button><button type="submit" class="btn btn-primary">' + App.esc(t('save')) + '</button></div>' +
      '</form>';
    App.openModal(r ? 'Edit Ledger Entry' : t('addEntry'), html);
  }

  async function saveLedgerEntry(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const tp = fd.get('entryType'), amt = Number(fd.get('amount'));
    App.showLoading(true, 'Saving...');
    try {
      await App.api('/api/admin/ledger', {
        method: 'POST',
        body: { id: id || '', date: fd.get('date'), description: fd.get('description'), category: fd.get('category'), income: tp === 'INCOME' ? amt : 0, expense: tp === 'EXPENSE' ? amt : 0, bill: cache.tempFile ? { name: cache.tempFile.name, mimeType: cache.tempFile.mimeType, base64: cache.tempFile.base64 } : null }
      });
      App.closeModal(); App.toast('Ledger entry saved.'); render();
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function deleteLedgerEntry(id) {
    if (!confirm('Delete this ledger entry?')) return;
    App.showLoading(true, 'Deleting...');
    try { await App.api('/api/admin/ledger/' + id, { method: 'DELETE' }); App.toast('Deleted.'); render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  function groupLabel(g) {
    if (g === 'Mumbai') return ml('Mumbai', 'મુંબઈ');
    if (g === 'Ambardi gaam') return ml('Ambardi gaam', 'અંબારડી ગામ');
    return ml('Group not set', 'જૂથ નક્કી નથી');
  }
  function memberFilterQuery(f) {
    return new URLSearchParams({ search: f.search || '', pendingOnly: String(!!f.pendingOnly), group: f.group || '', area: f.area || '' }).toString();
  }
  function memberGroupFilters(f) {
    const areas = (cache.memberOptions && cache.memberOptions.areas) || [];
    return '<div class="filter-bar">' +
      '<select class="form-control" aria-label="Group" onchange="Admin.setMemberFilter(\'group\', this.value)">' +
        ['', 'Mumbai', 'Ambardi gaam', 'none'].map(function(g) {
          const label = !g ? ml('All groups', 'બધા જૂથ') : g === 'none' ? groupLabel('') : groupLabel(g);
          return '<option value="' + g + '"' + ((f.group || '') === g ? ' selected' : '') + '>' + App.esc(label) + '</option>';
        }).join('') + '</select>' +
      '<select class="form-control" aria-label="Area" onchange="Admin.setMemberFilter(\'area\', this.value)"><option value="">' + App.esc(ml('All areas', 'બધા વિસ્તાર')) + '</option>' +
        areas.map(function(a) { return '<option value="' + App.esc(a) + '"' + ((f.area || '').toLowerCase() === a.toLowerCase() ? ' selected' : '') + '>' + App.esc(a) + '</option>'; }).join('') +
      '</select></div>';
  }

  function ml(en, gu) { return App.state.lang === 'gu' ? gu : en; }
  function setMemberView(view) { cache.memberView = view; render(); }

  function monthGridLabel(month) {
    const i = Number(month.slice(5, 7)) - 1;
    const en = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const gu = ['જાન્યુઆરી','ફેબ્રુઆરી','માર્ચ','એપ્રિલ','મે','જૂન','જુલાઈ','ઓગસ્ટ','સપ્ટેમ્બર','ઓક્ટોબર','નવેમ્બર','ડિસેમ્બર'];
    return (App.state.lang === 'gu' ? gu[i] : en[i]) + ' ' + month.slice(0, 4);
  }

  function monthlyGridMain() {
    const g = cache.monthlyGrid;
    if (!g) return '';
    const showOther = g.totals.other > 0;
    const e = App.esc;
    const head = '<th class="mg-sticky">' + e(ml('Member', 'સભ્ય')) + '</th><th>' + e(ml('Area', 'વિસ્તાર')) + '</th>' +
      g.months.map(function(m){ return '<th>' + e(monthGridLabel(m)) + '</th>'; }).join('') +
      (showOther ? '<th>' + e(ml('Other months', 'અન્ય મહિના')) + '</th>' : '') +
      '<th>' + e(t('pledged')) + '</th><th>' + e(ml('Total paid', 'કુલ જમા')) + '</th><th>' + e(ml('Remaining', 'બાકી રકમ')) + '</th>';
    const body = g.rows.map(function(r) {
      return '<tr><td class="mg-sticky"><button type="button" class="mg-member" onclick="Admin.openMemberHistory(\'' + e(r.id) + '\')">' + e(r.name) + '</button></td><td>' + e(r.area) + '</td>' +
        g.months.map(function(m) {
          const v = r.months[m];
          if (v > 0) return '<td class="mg-paid">✓ ' + e(App.fmtInr(v)) + '</td>';
          if (r.pending <= 0) return '<td>—</td>';
          return '<td class="mg-pending">' + e(t('pending')) + '</td>';
        }).join('') +
        (showOther ? '<td>' + e(App.fmtInr(r.other)) + '</td>' : '') +
        '<td>' + e(App.fmtInr(r.pledged)) + '</td><td><strong>' + e(App.fmtInr(r.paid)) + '</strong></td><td>' + e(App.fmtInr(r.pending)) + '</td></tr>';
    }).join('');
    const colCount = 5 + g.months.length + (showOther ? 1 : 0);
    const foot = '<tr><td class="mg-sticky">' + e(ml('Total', 'કુલ')) + '</td><td>' + g.rows.length + ' ' + e(ml('members', 'સભ્યો')) + '</td>' +
      g.months.map(function(m){ return '<td>' + e(App.fmtInr(g.totals.months[m])) + '</td>'; }).join('') +
      (showOther ? '<td>' + e(App.fmtInr(g.totals.other)) + '</td>' : '') +
      '<td>' + e(App.fmtInr(g.totals.pledged)) + '</td><td>' + e(App.fmtInr(g.totals.paid)) + '</td><td>' + e(App.fmtInr(g.totals.pending)) + '</td></tr>';
    return '<p class="text-muted">' + e(ml('Swipe left or right to see all months. Only verified payments are counted.', 'બધા મહિના જોવા માટે ડાબે કે જમણે સ્લાઇડ કરો. ફક્ત મંજૂર ચુકવણી ગણવામાં આવે છે.')) + '</p>' +
      '<div class="card monthly-grid-wrap"><div class="table-wrap"><table class="data-table monthly-grid"><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="' + colCount + '" class="empty-state">' + e(t('noRecords')) + '</td></tr>') +
      '</tbody><tfoot>' + foot + '</tfoot></table></div></div>';
  }

  function memberViewTabs() {
    const grid = cache.memberView === 'monthly';
    return '<div class="pill-tabs"><button type="button" class="pill-tab' + (!grid ? ' active' : '') + '" onclick="Admin.setMemberView(\'list\')">' + App.esc(ml('Member list', 'સભ્ય યાદી')) + '</button>' +
      '<button type="button" class="pill-tab' + (grid ? ' active' : '') + '" onclick="Admin.setMemberView(\'monthly\')">' + App.esc(ml('Month-wise 2026', 'માસિક વિગત ૨૦૨૬')) + '</button>' +
      '<button type="button" class="pill-tab" onclick="Admin.exportMemberGrid()">' + App.esc(t('exportExcel')) + '</button></div>';
  }

  function appendMonthlyGridSheet(wb, g) {
    const showOther = g.totals.other > 0;
    const header = ['Member', 'Area'].concat(g.months.map(function(m){
      return ['January','February','March','April','May','June','July','August','September','October','November','December'][Number(m.slice(5,7))-1] + ' ' + m.slice(0,4);
    }), showOther ? ['Other months'] : [], ['Pledged', 'Total Paid', 'Remaining Pending']);
    const rows = [header];
    g.rows.forEach(function(r) {
      rows.push([r.name, r.area].concat(g.months.map(function(m){
        return r.months[m] > 0 ? r.months[m] : (r.pending > 0 ? 'Pending' : '-');
      }), showOther ? [r.other] : [], [r.pledged, r.paid, r.pending]));
    });
    rows.push(['Total', g.rows.length + ' members'].concat(g.months.map(function(m){ return g.totals.months[m]; }),
      showOther ? [g.totals.other] : [], [g.totals.pledged, g.totals.paid, g.totals.pending]));
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = header.map(function(_, i){ return { wch: i === 0 ? 38 : 18 }; });
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Collection 2026');
  }

  async function exportMemberGrid() {
    if (typeof XLSX === 'undefined') { App.toast('Excel library not loaded.', true); return; }
    try {
      const f = cache.memberFilters;
      const qs = memberFilterQuery(f);
      const g = await App.api('/api/admin/members/monthly-grid?' + qs);
      const wb = XLSX.utils.book_new();
      appendMonthlyGridSheet(wb, g);
      XLSX.writeFile(wb, 'AMGBK_Monthly_Collection_2026.xlsx');
      App.toast('Excel exported.');
    } catch (err) { App.toast(err.message, true); }
  }

  async function renderMembers(el) {
    el.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    const f = cache.memberFilters;
    const qs = memberFilterQuery(f);
    cache.memberOptions = await App.api('/api/admin/members/filter-options');
    const list = await App.api('/api/admin/members?' + qs);
    cache.members = list;
    const isMonthlyView = cache.memberView === 'monthly';
    if (isMonthlyView) cache.monthlyGrid = await App.api('/api/admin/members/monthly-grid?' + qs);

    el.innerHTML =
      '<div class="section-heading"><h2>' + App.esc(t('navMembers')) + ' (' + list.length + ')</h2><button class="btn btn-primary btn-sm" onclick="Admin.openMemberModal()">' + App.esc(t('addMember')) + '</button></div>' +
      memberViewTabs() +
      memberGroupFilters(f) +
      '<div class="filter-bar"><input class="form-control" id="mem-search" value="' + App.esc(f.search) + '" placeholder="' + App.esc(t('searchPlaceholder')) + '" onkeydown="if(event.key===\'Enter\') Admin.setMemberFilter(\'search\', this.value)">' +
        '<button class="pill-tab' + (f.pendingOnly ? ' active' : '') + '" onclick="Admin.setMemberFilter(\'pendingOnly\', ' + (!f.pendingOnly) + ')">' + App.esc(t('pendingOnly')) + '</button>' +
        '<button class="btn btn-outline btn-sm" onclick="Admin.setMemberFilter(\'search\', document.getElementById(\'mem-search\').value)">Search</button></div>' +
      (isMonthlyView ? monthlyGridMain() :       (list.length === 0 ? '<div class="card empty-state">' + App.esc(t('noRecords')) + '</div>' : '<div class="item-list">' + list.map(function (m) {
        return '<div class="item-card"><div class="item-card-top"><div><div class="item-card-title">' + App.esc(m.name) + '</div><div class="item-card-meta">' + App.esc(m.area) + ' • 📱 ' + App.esc(m.mobile || ml('No mobile', 'મોબાઇલ નથી')) + '</div>' + (m.address ? '<div class="item-card-meta">' + App.esc(ml('Address: ', 'સરનામું: ')) + App.esc(m.address) + '</div>' : '') + '<div class="item-card-meta">' + App.esc(groupLabel(m.group)) + '</div></div>' +
          (m.pendingContribution > 0 ? '<span class="badge badge-pending">' + App.esc(t('pendingAmt')) + ': ' + App.esc(App.fmtInr(m.pendingContribution)) + '</span>' : '<span class="badge badge-verified">' + App.esc(t('paid')) + ': ' + App.esc(App.fmtInr(m.totalContribution)) + '</span>') + '</div>' +
          '<div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;margin-top:6px;"><span>' + App.esc(t('pledged')) + ': <strong>' + App.esc(App.fmtInr(m.pledgedAmount)) + '</strong></span><span>' + App.esc(t('paid')) + ': <strong style="color:var(--success);">' + App.esc(App.fmtInr(m.totalContribution)) + '</strong></span><span>' + App.esc(t('pendingAmt')) + ': <strong style="color:var(--warn);">' + App.esc(App.fmtInr(m.pendingContribution)) + '</strong></span></div>' +
          '<div class="item-card-actions"><button class="btn btn-outline btn-sm" onclick="Admin.openMemberHistory(\'' + m.id + '\')">📜 ' + App.esc(t('paymentHistory')) + ' (' + m.paymentCount + ')</button><button class="btn btn-outline btn-sm" onclick="Admin.openMemberModal(\'' + m.id + '\')">' + App.esc(t('edit')) + '</button></div></div>';
      }).join('') + '</div>'));
  }

  function setMemberFilter(key, val) { cache.memberFilters[key] = val; render(); }

  function openMemberModal(id) {
    const m = id ? cache.members.find(function (x) { return x.id === id; }) : null;
    App.openModal(m ? 'Edit Member' : t('addMember'),
      '<form onsubmit="Admin.saveMember(event, \'' + (m ? m.id : '') + '\')"><div class="form-grid cols-2">' +
        '<div class="form-group"><label>' + App.esc(t('memberName')) + ' *</label><input class="form-control" name="name" required value="' + App.esc(m ? m.name : '') + '"></div>' +
        '<div class="form-group"><label>' + App.esc(t('villageArea')) + ' *</label><input class="form-control" name="area" required value="' + App.esc(m ? m.area : '') + '"></div>' +
        '<div class="form-group"><label>' + App.esc(t('mobileNumber')) + '</label><input class="form-control" name="mobile" pattern="[6-9][0-9]{9}" maxlength="10" value="' + App.esc(m ? m.mobile : '') + '"></div>' +
        '<div class="form-group"><label>' + App.esc(t('pledged')) + ' (₹)</label><input class="form-control" name="pledgedAmount" type="number" min="0" value="' + App.esc(m ? m.pledgedAmount : 0) + '"></div>' +
      '</div><div class="form-group mt-3"><label>' + App.esc(ml('Group', 'જૂથ')) + '</label><select class="form-control" name="group">' +
        ['', 'Mumbai', 'Ambardi gaam'].map(function(g){ return '<option value="' + g + '"' + ((m ? (m.group || '') : '') === g ? ' selected' : '') + '>' + App.esc(groupLabel(g)) + '</option>'; }).join('') +
      '</select></div><div class="form-group mt-3"><label>' + App.esc(ml('Address (admin only)', 'સરનામું (ફક્ત એડમિન માટે)')) + '</label><textarea class="form-control" name="address" maxlength="500">' + App.esc(m ? (m.address || '') : '') + '</textarea></div><div class="form-group mt-3"><label>Notes</label><textarea class="form-control" name="notes">' + App.esc(m ? m.notes : '') + '</textarea></div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;"><button type="button" class="btn btn-outline" onclick="App.closeModal()">' + App.esc(t('cancel')) + '</button><button type="submit" class="btn btn-primary">' + App.esc(t('save')) + '</button></div></form>');
  }

  async function saveMember(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Saving...');
    try {
      await App.api('/api/admin/members', { method: 'POST', body: { id: id || '', name: fd.get('name'), area: fd.get('area'), mobile: fd.get('mobile'), pledgedAmount: Number(fd.get('pledgedAmount') || 0), notes: fd.get('notes'), address: fd.get('address'), group: fd.get('group') } });
      App.closeModal(); App.toast('Member saved.'); render();
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function openMemberHistory(mid) {
    App.showLoading(true, 'Loading...');
    try {
      const res = await App.api('/api/admin/members/' + mid + '/history');
      const m = res.member;
      App.openModal(m.name + ' – ' + t('paymentHistory'),
        '<div class="kpi-grid cols-3" style="margin-bottom:12px;">' +
          '<div class="kpi-card"><div class="kpi-label">' + App.esc(t('pledged')) + '</div><div class="kpi-val" style="font-size:15px;">' + App.esc(App.fmtInr(m.pledgedAmount)) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">' + App.esc(t('paid')) + '</div><div class="kpi-val" style="font-size:15px;color:var(--success);">' + App.esc(App.fmtInr(m.totalContribution)) + '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">' + App.esc(t('pendingAmt')) + '</div><div class="kpi-val" style="font-size:15px;color:var(--warn);">' + App.esc(App.fmtInr(m.pendingContribution)) + '</div></div>' +
        '</div>' + (res.payments.length === 0 ? '<div class="empty-state">' + App.esc(t('noRecords')) + '</div>' : '<div class="item-list">' + res.payments.map(function (p) {
          return '<div class="item-card"><div class="flex-between"><strong>' + App.esc(App.fmtInr(p.amount)) + '</strong><span class="badge badge-' + String(p.status).toLowerCase() + '">' + App.esc(p.status) + '</span></div>' +
            '<div class="item-card-meta">' + App.esc(String(p.createdAt).slice(0, 10)) + ' • ' + App.esc(p.paymentMode) + (p.collectionMonth ? ' • ' + App.esc(monthGridLabel(p.collectionMonth)) : '') + (p.receiptNo ? ' • ' + App.esc(p.receiptNo) : '') + '</div></div>';
        }).join('') + '</div>'));
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function renderReports(el) {
    el.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    const qs = new URLSearchParams({ type: cache.reportType, date: cache.reportDate, month: cache.reportMonth }).toString();
    const data = await App.api('/api/admin/reports?' + qs);
    cache.lastReportData = data;

    let picker = '';
    if (cache.reportType === 'daily') picker = '<input type="date" class="form-control" style="max-width:170px;" value="' + App.esc(cache.reportDate) + '" onchange="Admin.setReportParam(\'date\', this.value)">';
    if (cache.reportType === 'monthly') picker = '<input type="month" class="form-control" style="max-width:170px;" value="' + App.esc(cache.reportMonth) + '" onchange="Admin.setReportParam(\'month\', this.value)">';

    const kpis = data.reportType === 'pending'
      ? '<div class="kpi-grid cols-3"><div class="kpi-card"><div class="kpi-label">Pending Members</div><div class="kpi-val">' + data.summary.pendingMembersCount + '</div></div><div class="kpi-card accent-green"><div class="kpi-label">' + App.esc(t('pledged')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.summary.totalPledged)) + '</div></div><div class="kpi-card accent-gold"><div class="kpi-label">' + App.esc(t('pendingAmt')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.summary.totalPending)) + '</div></div></div>'
      : '<div class="kpi-grid cols-3"><div class="kpi-card accent-green"><div class="kpi-label">' + App.esc(t('totalIncome')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.summary.totalIncome)) + '</div></div><div class="kpi-card accent-red"><div class="kpi-label">' + App.esc(t('totalExpenses')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.summary.totalExpense)) + '</div></div><div class="kpi-card accent-gold"><div class="kpi-label">' + App.esc(t('availableBalance')) + '</div><div class="kpi-val">' + App.esc(App.fmtInr(data.summary.netBalance)) + '</div></div></div>';

    let tbl = '';
    if (data.reportType === 'pending') {
      tbl = '<table class="data-table"><thead><tr><th>Member</th><th>Area</th><th>Mobile</th><th class="num">Pledged</th><th class="num">Paid</th><th class="num">Pending</th></tr></thead><tbody>' +
        (data.rows.length ? data.rows.map(function (r) { return '<tr><td><strong>' + App.esc(r.name) + '</strong></td><td>' + App.esc(r.area) + '</td><td>' + App.esc(r.mobile) + '</td><td class="num">' + App.esc(App.fmtInr(r.pledged)) + '</td><td class="num">' + App.esc(App.fmtInr(r.paid)) + '</td><td class="num"><strong>' + App.esc(App.fmtInr(r.pending)) + '</strong></td></tr>'; }).join('') : '<tr><td colspan="6" class="empty-state">' + App.esc(t('noRecords')) + '</td></tr>') + '</tbody></table>';
    } else if (data.reportType === 'summary') {
      tbl = '<table class="data-table"><thead><tr><th>Category</th><th class="num">Income</th><th class="num">Expense</th><th class="num">Net</th></tr></thead><tbody>' +
        (data.rows.length ? data.rows.map(function (r) { return '<tr><td><strong>' + App.esc(r.category) + '</strong></td><td class="num">' + App.esc(App.fmtInr(r.income)) + '</td><td class="num">' + App.esc(App.fmtInr(r.expense)) + '</td><td class="num"><strong>' + App.esc(App.fmtInr(r.net)) + '</strong></td></tr>'; }).join('') : '<tr><td colspan="4" class="empty-state">' + App.esc(t('noRecords')) + '</td></tr>') + '</tbody></table>';
    } else {
      tbl = '<table class="data-table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Income</th><th class="num">Expense</th><th>By</th></tr></thead><tbody>' +
        (data.rows.length ? data.rows.map(function (r) { return '<tr><td>' + App.esc(r.date) + '</td><td>' + App.esc(r.description) + '</td><td>' + App.esc(r.category) + '</td><td class="num">' + (r.income ? App.esc(App.fmtInr(r.income)) : '—') + '</td><td class="num">' + (r.expense ? App.esc(App.fmtInr(r.expense)) : '—') + '</td><td>' + App.esc(r.addedBy) + '</td></tr>'; }).join('') : '<tr><td colspan="6" class="empty-state">' + App.esc(t('noRecords')) + '</td></tr>') + '</tbody></table>';
    }

    el.innerHTML =
      '<div class="section-heading"><h2>' + App.esc(t('navReports')) + '</h2>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;"><a class="btn btn-primary btn-sm" href="/api/admin/reports/pdf?' + qs + '" target="_blank">📄 ' + App.esc(t('exportPdf')) + '</a>' +
        '<button class="btn btn-gold btn-sm" onclick="Admin.exportReportExcel()">📊 ' + App.esc(t('exportExcel')) + '</button></div></div>' +
      '<div class="pill-tabs">' + [{ id: 'summary', label: t('summaryReport') }, { id: 'daily', label: t('dailyReport') }, { id: 'monthly', label: t('monthlyReport') }, { id: 'pending', label: t('pendingReport') }].map(function (x) {
        return '<button class="pill-tab' + (cache.reportType === x.id ? ' active' : '') + '" onclick="Admin.setReportType(\'' + x.id + '\')">' + App.esc(x.label) + '</button>';
      }).join('') + '</div>' +
      (picker ? '<div class="filter-bar">' + picker + '</div>' : '') + kpis +
      '<div class="card" style="padding:0;overflow:hidden;"><div class="table-wrap">' + tbl + '</div></div>';
  }

  function setReportType(tp) { cache.reportType = tp; render(); }
  function setReportParam(k, v) { if (k === 'date') cache.reportDate = v; if (k === 'month') cache.reportMonth = v; render(); }

  async function exportReportExcel() {
    const data = cache.lastReportData;
    if (!data || typeof XLSX === 'undefined') { App.toast('Excel library not loaded.', true); return; }
    let memberGrid;
    try { memberGrid = await App.api('/api/admin/members/monthly-grid'); }
    catch (err) { App.toast(err.message, true); return; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([data.summary]), 'Summary');
    appendMonthlyGridSheet(wb, memberGrid);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.rows.length ? data.rows : [{ Note: 'No records' }]), 'Details');
    if (data.monthly && data.monthly.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.monthly), 'Monthly');
    XLSX.writeFile(wb, 'AMGBK_Report_' + data.reportType + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    App.toast('Excel exported.');
  }

  async function renderSettings(el) {
    const isSuper = App.state.adminUser && App.state.adminUser.role === 'superadmin';
    const subTabs = [{ id: 'event', label: t('eventSettings') }, { id: 'announcements', label: t('manageAnnouncements') }, { id: 'gallery', label: t('manageGallery') }, { id: 'audit', label: t('auditLog') }, { id: 'password', label: t('changePassword') }];
    if (isSuper) subTabs.splice(3, 0, { id: 'admins', label: t('manageAdmins') });

    el.innerHTML = '<div class="section-heading"><h2>' + App.esc(t('navMore')) + '</h2></div><div class="pill-tabs">' +
      subTabs.map(function (st) { return '<button class="pill-tab' + (cache.settingsTab === st.id ? ' active' : '') + '" onclick="Admin.setSettingsTab(\'' + st.id + '\')">' + App.esc(st.label) + '</button>'; }).join('') +
      '</div><div id="settings-body"><div class="loading-center"><div class="spinner"></div></div></div>';

    const body = document.getElementById('settings-body');
    if (cache.settingsTab === 'event') await renderSettingsEvent(body);
    else if (cache.settingsTab === 'announcements') await renderSettingsAnnouncements(body);
    else if (cache.settingsTab === 'gallery') await renderSettingsGallery(body);
    else if (cache.settingsTab === 'admins' && isSuper) await renderSettingsAdmins(body);
    else if (cache.settingsTab === 'audit') await renderSettingsAudit(body);
    else if (cache.settingsTab === 'password') renderSettingsPassword(body);
  }

  function setSettingsTab(tab) { cache.settingsTab = tab; render(); }

  async function renderSettingsEvent(el) {
    const pub = await App.api('/api/public/bootstrap');
    const ev = pub.eventInfo || {};
    const fields = ['event_title', 'event_date', 'event_venue', 'event_description', 'upi_id', 'upi_name', 'bank_details', 'contact_name', 'contact_phone'];
    el.innerHTML = '<div class="card"><form onsubmit="Admin.saveEventSettings(event)">' + fields.map(function (k) {
      const v = ev[k] || { en: '', gu: '' };
      return '<div class="form-grid cols-2" style="margin-bottom:12px;"><div class="form-group"><label>' + App.esc(k) + ' (EN)</label><input class="form-control" name="' + k + '_en" value="' + App.esc(v.en) + '"></div><div class="form-group"><label>' + App.esc(k) + ' (GU)</label><input class="form-control" name="' + k + '_gu" value="' + App.esc(v.gu) + '"></div></div>';
    }).join('') + '<button type="submit" class="btn btn-primary">' + App.esc(t('save')) + '</button></form></div>';
  }

  async function saveEventSettings(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const fields = ['event_title', 'event_date', 'event_venue', 'event_description', 'upi_id', 'upi_name', 'bank_details', 'contact_name', 'contact_phone'];
    const updates = {};
    fields.forEach(function (k) { updates[k] = { en: fd.get(k + '_en') || '', gu: fd.get(k + '_gu') || '' }; });
    App.showLoading(true, 'Saving...');
    try { await App.api('/api/admin/event-info', { method: 'POST', body: updates }); App.state.publicData = null; App.toast('Event info updated.'); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function renderSettingsAnnouncements(el) {
    const list = await App.api('/api/admin/announcements');
    el.innerHTML = '<div class="card"><h3 class="card-title" style="margin-bottom:10px;">+ New Announcement</h3><form onsubmit="Admin.saveAnnouncement(event)"><div class="form-grid cols-2">' +
      '<div class="form-group"><label>Title (EN) *</label><input class="form-control" name="titleEn" required></div>' +
      '<div class="form-group"><label>Title (GU)</label><input class="form-control" name="titleGu"></div>' +
      '<div class="form-group"><label>Message (EN) *</label><textarea class="form-control" name="bodyEn" required></textarea></div>' +
      '<div class="form-group"><label>Message (GU)</label><textarea class="form-control" name="bodyGu"></textarea></div>' +
      '<div class="form-group"><label>Priority</label><select class="form-control" name="priority"><option value="Normal">Normal</option><option value="High">High</option></select></div>' +
      '<div class="form-group"><label>Publish Date</label><input class="form-control" name="publishDate" type="date" value="' + new Date().toISOString().slice(0, 10) + '"></div>' +
      '</div><button type="submit" class="btn btn-primary mt-3">Publish</button></form></div><div class="item-list">' + list.map(function (a) {
        return '<div class="item-card"><div class="item-card-top"><div><div class="item-card-title">' + App.esc(a.titleEn) + '</div><div class="item-card-meta">' + App.esc(a.bodyEn) + '</div></div><button class="btn btn-danger btn-sm" onclick="Admin.deleteAnnouncement(\'' + a.id + '\')">' + App.esc(t('delete')) + '</button></div></div>';
      }).join('') + '</div>';
  }

  async function saveAnnouncement(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Publishing...');
    try { await App.api('/api/admin/announcements', { method: 'POST', body: Object.fromEntries(fd.entries()) }); App.state.publicData = null; App.toast('Published.'); render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function deleteAnnouncement(id) {
    if (!confirm('Delete announcement?')) return;
    App.showLoading(true, 'Deleting...');
    try { await App.api('/api/admin/announcements/' + id, { method: 'DELETE' }); App.state.publicData = null; render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function renderSettingsGallery(el) {
    cache.tempFile = null;
    const list = await App.api('/api/admin/gallery');
    el.innerHTML = '<div class="card"><h3 class="card-title" style="margin-bottom:10px;">+ Upload Public Gallery Photo</h3><form onsubmit="Admin.uploadGalleryPhoto(event)"><div class="form-grid cols-2">' +
      '<div class="form-group"><label>Title (EN) *</label><input class="form-control" name="titleEn" required></div>' +
      '<div class="form-group"><label>Title (GU)</label><input class="form-control" name="titleGu"></div>' +
      '<div class="form-group"><label>Caption (EN)</label><input class="form-control" name="captionEn"></div>' +
      '<div class="form-group"><label>Caption (GU)</label><input class="form-control" name="captionGu"></div>' +
      '</div><div class="form-group mt-3"><label>Image *</label><input class="form-control" type="file" required accept="image/jpeg,image/png,image/webp" onchange="Admin.captureModalFile(this, [\'image/jpeg\',\'image/png\',\'image/webp\'])"></div>' +
      '<button type="submit" class="btn btn-primary mt-3">Upload Photo</button></form></div><div class="gallery-grid">' + list.map(function (g) {
        return '<div class="gallery-card"><img src="' + App.esc(g.imageUrl) + '" alt="' + App.esc(g.titleEn) + '"><div class="gallery-card-body"><div class="flex-between"><div class="gallery-card-title">' + App.esc(g.titleEn) + '</div><button class="btn btn-danger btn-sm" onclick="Admin.deleteGalleryPhoto(\'' + g.id + '\')">✕</button></div></div></div>';
      }).join('') + '</div>';
  }

  async function uploadGalleryPhoto(e) {
    e.preventDefault();
    if (!cache.tempFile) { App.toast('Choose an image.', true); return; }
    const fd = new FormData(e.target);
    App.showLoading(true, 'Uploading...');
    try {
      await App.api('/api/admin/gallery', { method: 'POST', body: { titleEn: fd.get('titleEn'), titleGu: fd.get('titleGu'), captionEn: fd.get('captionEn'), captionGu: fd.get('captionGu'), image: { name: cache.tempFile.name, mimeType: cache.tempFile.mimeType, base64: cache.tempFile.base64 } } });
      App.state.publicData = null; App.toast('Photo uploaded.'); render();
    } catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function deleteGalleryPhoto(id) {
    if (!confirm('Delete photo?')) return;
    App.showLoading(true, 'Deleting...');
    try { await App.api('/api/admin/gallery/' + id, { method: 'DELETE' }); App.state.publicData = null; render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function renderSettingsAdmins(el) {
    const list = await App.api('/api/admin/admins');
    el.innerHTML = '<div class="card"><h3 class="card-title" style="margin-bottom:10px;">+ Create Admin</h3><form onsubmit="Admin.createAdmin(event)"><div class="form-grid cols-2">' +
      '<div class="form-group"><label>Username *</label><input class="form-control" name="username" required minlength="3"></div>' +
      '<div class="form-group"><label>Full Name *</label><input class="form-control" name="fullName" required></div>' +
      '<div class="form-group"><label>Password (min 8 chars) *</label><input class="form-control" name="password" type="password" required minlength="8"></div>' +
      '<div class="form-group"><label>Role</label><select class="form-control" name="role"><option value="admin">Admin</option><option value="superadmin">SuperAdmin</option></select></div>' +
      '</div><button type="submit" class="btn btn-primary mt-3">Create Admin</button></form></div><div class="item-list">' + list.map(function (a) {
        return '<div class="item-card"><div class="flex-between"><div><div class="item-card-title">' + App.esc(a.fullName) + ' (' + App.esc(a.username) + ')</div><div class="item-card-meta">Role: ' + App.esc(a.role) + ' • Last login: ' + App.esc(a.lastLoginAt || 'Never') + '</div></div>' +
          '<button class="btn ' + (a.active ? 'btn-danger' : 'btn-success') + ' btn-sm" onclick="Admin.toggleAdmin(\'' + a.adminId + '\', ' + (!a.active) + ')">' + (a.active ? 'Disable' : 'Enable') + '</button></div></div>';
      }).join('') + '</div>';
  }

  async function createAdmin(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Creating...');
    try { await App.api('/api/admin/admins', { method: 'POST', body: Object.fromEntries(fd.entries()) }); App.toast('Admin created.'); render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function toggleAdmin(id, active) {
    App.showLoading(true, 'Updating...');
    try { await App.api('/api/admin/admins/' + id + '/toggle', { method: 'POST', body: { active: active } }); render(); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  async function renderSettingsAudit(el) {
    const list = await App.api('/api/admin/audit-log?limit=100');
    el.innerHTML = '<div class="card" style="padding:0;overflow:hidden;"><div class="table-wrap"><table class="data-table"><thead><tr><th>Timestamp</th><th>Admin</th><th>Action</th><th>Entity</th><th>Record ID</th></tr></thead><tbody>' +
      list.map(function (a) { return '<tr><td style="white-space:nowrap;">' + App.esc(a.timestamp) + '</td><td>' + App.esc(a.admin) + '</td><td><span class="badge badge-neutral">' + App.esc(a.action) + '</span></td><td>' + App.esc(a.sheet) + '</td><td>' + App.esc(a.recordId) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }

  function renderSettingsPassword(el) {
    el.innerHTML = '<div class="card" style="max-width:440px;"><h3 class="card-title" style="margin-bottom:12px;">' + App.esc(t('changePassword')) + '</h3><form onsubmit="Admin.changePassword(event)">' +
      '<div class="form-group"><label>Current Password</label><input class="form-control" name="currentPassword" type="password" required></div>' +
      '<div class="form-group mt-3"><label>New Password (min 8 chars)</label><input class="form-control" name="newPassword" type="password" required minlength="8"></div>' +
      '<button type="submit" class="btn btn-primary mt-3">' + App.esc(t('save')) + '</button></form></div>';
  }

  async function changePassword(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    App.showLoading(true, 'Updating...');
    try { await App.api('/api/admin/change-password', { method: 'POST', body: Object.fromEntries(fd.entries()) }); e.target.reset(); App.toast('Password updated.'); }
    catch (err) { App.toast(err.message, true); }
    finally { App.showLoading(false); }
  }

  return {
    render: render, handleLogin: handleLogin, logout: logout, openPendingQueue: openPendingQueue,
    setContribFilter: setContribFilter, openContributionModal: openContributionModal, captureModalFile: captureModalFile,
    saveContribution: saveContribution, updateContribStatus: updateContribStatus, viewPrivateFile: viewPrivateFile,
    setLedgerFilter: setLedgerFilter, openLedgerModal: openLedgerModal, saveLedgerEntry: saveLedgerEntry, deleteLedgerEntry: deleteLedgerEntry,
    selectContributionMember: selectContributionMember, setMemberView: setMemberView, exportMemberGrid: exportMemberGrid,
    setMemberFilter: setMemberFilter, openMemberModal: openMemberModal, saveMember: saveMember, openMemberHistory: openMemberHistory,
    setReportType: setReportType, setReportParam: setReportParam, exportReportExcel: exportReportExcel,
    setSettingsTab: setSettingsTab, saveEventSettings: saveEventSettings, saveAnnouncement: saveAnnouncement, deleteAnnouncement: deleteAnnouncement,
    uploadGalleryPhoto: uploadGalleryPhoto, deleteGalleryPhoto: deleteGalleryPhoto, createAdmin: createAdmin, toggleAdmin: toggleAdmin, changePassword: changePassword
  };
})();
