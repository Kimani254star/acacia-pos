/* One Books-style landing page and sign-in look for every Acacia app. Login logic stays in each app. */
(function () {
  'use strict';
  var A = (document.currentScript.getAttribute('data-app') || '');
  var APPS = {
    crm: ['CRM', 'Leads, customers, deals and follow-ups in one pipeline.'], sell: ['Sales Hub', 'Quotes, orders, invoices and sales performance.'],
    expenses: ['Expenses', 'Record, approve and track every business expense.'], payroll: ['Payroll', 'Employees, pay runs, deductions and payslips.'],
    inventory: ['Inventory', 'Stock levels, movements, purchases and reorder alerts.'], projects: ['Budget', 'Budgets, spending control and cash forecasts.'],
    plans: ['Plans', 'Plan work, assign tasks and follow progress.'], pos: ['POS', 'Fast till sales, receipts and daily cash reports.'],
    stocktake: ['Stock Take', 'Count stock and reconcile differences.'], school: ['School', 'Students, fees, classes and results.'],
    hospital: ['Hospital', 'Patients, visits, pharmacy and billing.'], meet: ['Meet', 'Online meetings for your team and clients.'],
    team: ['Team', 'Team chat, files and collaboration.'], mail: ['Mail', 'Business email inside your Acacia workspace.'], logistics: ['Logistics', 'Shipments, fleet and delivery tracking.']
  };
  var app = APPS[A]; if (!app) return;
  var name = 'Acacia ' + app[0];

  var css = document.createElement('style');
  css.textContent =
    '.auth-wrap{display:flex!important;width:100%;max-width:820px!important;min-height:0!important;margin:24px auto!important;border-radius:16px!important;overflow:hidden;background:#fff!important;color:#1e293b;box-shadow:0 20px 50px rgba(15,23,42,.18)}' +
    '.auth-wrap>.auth-side{flex:0 0 47%;background:#2563eb!important;padding:36px 32px!important}.auth-wrap>.auth-side *{color:#fff!important}' +
    '.auth-wrap>:not(.auth-side){flex:1;min-width:0;background:#fff;padding:44px 36px!important}' +
    '#login{max-width:420px;margin:40px auto;background:#fff;color:#1e293b;padding:36px;border-radius:16px;box-shadow:0 20px 50px rgba(15,23,42,.18)}' +
    '#authScreen input,#authScreen select,#login input{width:100%;border:1px solid #e5e7eb!important;border-radius:4px!important;padding:8px!important;margin-bottom:12px;background:#fff;color:#1e293b;box-sizing:border-box}' +
    '#authScreen button[type=submit],#login .btn{width:100%;background:#2563eb!important;color:#fff!important;border:0!important;border-radius:4px!important;padding:10px!important}' +
    '@media(max-width:700px){.auth-wrap{flex-direction:column}.auth-wrap>.auth-side{flex:none}}';
  document.head.appendChild(css);

  function signedIn() {
    return ['loggedInUser', 'acaciaCrmSession', 'acacia_mail_session', 'acx_sessions'].some(function (k) {
      var v = localStorage.getItem(k) || sessionStorage.getItem(k); return v && v !== 'null' && v !== '[]' && v !== '{}';
    });
  }
  function start() {
    var auth = document.querySelector('#authScreen,#login');
    if (signedIn() || location.search || location.hash || sessionStorage.getItem('acx_landed') || (auth && !auth.offsetParent && getComputedStyle(auth).display === 'none')) return;
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#f8fafc;color:#1e293b;font-family:system-ui,sans-serif';
    box.innerHTML =
      '<header style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 24px;background:#fff;border-bottom:1px solid #e2e8f0"><b style="color:#1e3a8a;font-size:18px">' + name + '</b><span><button data-go="in">Sign in</button> <button data-go="up">Create account</button></span></header>' +
      '<section style="background:#2563eb;color:#fff;text-align:center;padding:72px 24px"><h1 style="color:#fff;font-size:36px;font-weight:800;margin:0 0 12px;line-height:1.2">Your whole business, in one place</h1><p style="font-size:18px;max-width:620px;margin:0 auto 24px">' + app[1] + '</p><button data-go="up">Create account</button> <button data-go="in">Sign in</button></section>' +
      '<section style="display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));max-width:900px;margin:32px auto;padding:0 24px">' +
      [['One account', 'The same login style across every Acacia app.'], ['Approved and secure', 'Acacia support approves each new account.'], ['Connected', 'Works alongside Acacia Books.']].map(function (c) {
        return '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px"><b>' + c[0] + '</b><p style="margin:6px 0 0">' + c[1] + '</p></div>';
      }).join('') + '</section>';
    box.querySelectorAll('button').forEach(function (b) {
      b.style.cssText = 'padding:10px 20px;border-radius:8px;border:1px solid #2563eb;background:#fff;color:#1d4ed8;font-weight:600;cursor:pointer';
      b.onclick = function () {
        sessionStorage.setItem('acx_landed', '1'); box.remove();
        var up = b.getAttribute('data-go') === 'up', fn = window[up ? 'openRegister' : 'openLogin'];
        if (typeof fn === 'function') return fn();
        var tab = document.querySelector(up ? '#tabSignUp,#tabAuthRegister' : '#tabSignIn,#tabAuthLogin,#signInBtn');
        if (tab) tab.click();
      };
    });
    document.body.appendChild(box);
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
