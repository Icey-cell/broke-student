// Only these labels and random browser/session IDs may cross the analytics boundary.
export const events = [
  'welcome_viewed', 'start_clicked', 'open_tracker_clicked', 'tracker_opened',
  'dashboard_viewed', 'transactions_viewed', 'compare_viewed', 'budgets_viewed',
  'insights_viewed', 'goals_viewed', 'transaction_started', 'expense_added',
  'income_added', 'wallet_started', 'wallet_created', 'budget_started',
  'budget_created', 'goal_started', 'goal_created'
]

export function analyticsConfig(env) {
  const {POSTHOG_PROJECT_TOKEN: token, POSTHOG_REGION: region} = env
  if (env.VERCEL_ENV !== 'production' || !/^phc_[a-zA-Z0-9_-]{15,100}$/.test(token || '') ||
      !['us','eu'].includes(region)) return null
  return {token, endpoint: 'https://' + region + '.i.posthog.com/i/v0/e/'}
}

// Serialized into a hashed, first-party script. No remote scripts or DOM recording.
export function installUsage(welcome, allowed) {
  if (location.origin !== 'https://brokestudent.app') return
  const key = 'bs-optional-usage-v1'
  const idle = 30 * 60 * 1000
  const lifetime = 90 * 86400000
  const page = welcome ? 'welcome_viewed' : 'tracker_opened'
  let dashboard = false
  let opened = false
  function read() {
    try {
      if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return null
      const data = JSON.parse(localStorage.getItem(key))
      if (data && data.expires > Date.now()) return data
      if (data) localStorage.removeItem(key)
    } catch {}
    return null
  }
  function clear() {
    try { localStorage.removeItem(key) } catch {}
    refresh()
  }
  function emit(event) {
    try {
      if (!allowed.includes(event) || window.redirectingToWelcome || !navigator.onLine) return
      if (event === 'dashboard_viewed') {
        if (!opened) emit(page)
        dashboard = true
      }
      if (event === page) opened = true
      const data = read()
      if (!data) return
      const now = Date.now()
      if (!data.session || now - data.last >= idle || now < data.last) {
        data.session = crypto.randomUUID()
      }
      data.last = now
      localStorage.setItem(key, JSON.stringify(data))
      fetch('/api/usage', {
        method: 'POST', credentials: 'omit', keepalive: true, redirect: 'error',
        referrerPolicy: 'origin', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({event, time: now, browser: data.browser, session: data.session})
      }).catch(() => {})
    } catch {} // A browser privacy setting or a failed request must never block a save.
  }
  function refresh() {
    const input = document.getElementById('usageChoice')
    if (!input) return
    input.checked = !!read()
    input.disabled = !!navigator.globalPrivacyControl || navigator.doNotTrack === '1'
  }
  function ready() {
    if (window.redirectingToWelcome) return
    const input = document.getElementById('usageChoice')
    if (!input) return
    refresh()
    input.addEventListener('change', () => {
      if (!input.checked) return clear()
      try {
        localStorage.setItem(key, JSON.stringify({
          browser: crypto.randomUUID(), expires: Date.now() + lifetime
        }))
        emit(page)
        if (dashboard) emit('dashboard_viewed')
      } catch {}
      refresh()
    })
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', e => {
      refresh()
      if (e.persisted) {
        emit(page)
        if (dashboard) emit('dashboard_viewed')
      }
    })
    if (welcome) {
      for (const [href, event] of [['/?guest=1','start_clicked'],['/?open=1','open_tracker_clicked']]) {
        document.querySelectorAll('a[href="' + href + '"]').forEach(link =>
          link.addEventListener('click', () => emit(event)))
      }
      emit(page)
    }
  }
  window.bsUsage = {emit, clear, open: () => { if (!opened) emit(page) }}
  document.addEventListener('DOMContentLoaded', ready)
}

// The server bundle must stay byte-identical to source. Instrument the Vercel
// output only, alongside its existing registration and redirect transforms.
export function withUsage(html, welcome) {
  function change(anchor, replacement) {
    if (html.split(anchor).length !== 2) throw Error('Unexpected usage hook: ' + anchor)
    html = html.replace(anchor, () => replacement)
  }
  const script = '<script>;(' + installUsage.toString() + ')(' + welcome + ',' + JSON.stringify(events) + ')</script>'
  const input = '<input type="checkbox" autocomplete="off" id="usageChoice" style="appearance:auto;width:16px;height:16px;min-width:16px;min-height:16px;padding:0;margin:0;accent-color:#16a374">'
  if (welcome) {
    const anchor = 'Free. No sign-up required.</small>'
    change(anchor, anchor + '<div style="font-size:13px;line-height:1.4;color:#f1fff8;text-shadow:0 1px 4px #00231b">' +
      '<label style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;min-height:36px">' + input +
      'Share usage with PostHog</label> · <a style="text-decoration:underline" href="/privacy.html#usage" target="_blank" rel="noopener">Details</a></div>')
    change('</body>', script + '</body>')
    return html
  }
  change('<script>\nconst key=', script + '<script>\nconst key=')
  const privacy = '<a href="/privacy.html" target="_blank" rel="noopener noreferrer">'
  change(privacy, '<label>' + input + 'Share usage with PostHog</label>\n    ' + privacy)
  function after(anchor, event) {
    change(anchor, anchor + "\n window.bsUsage?.emit('" + event + "')")
  }
  after('function enterApp(){\n gateEl.close();displayPassword(false);$(\'pass\').value=\'\';firstPaint=true;render();checkMonthly()', 'dashboard_viewed')
  change('\nresume()\n', "\nresume()\nwindow.bsUsage?.open()\n")
  change('function jump(i){', "function jump(i,userOpened=true){\n if(userOpened&&$('overview'))window.bsUsage?.emit(['dashboard_viewed','transactions_viewed','compare_viewed','budgets_viewed'][i])")
  change("desktop.onchange=()=>jump(document.body.classList.contains('bview')?3:0)", "desktop.onchange=()=>jump(document.body.classList.contains('bview')?3:0,false)")
  after('function insights(){', 'insights_viewed')
  change('function goalList(){', "function goalList(userOpened=true){\n if(userOpened)window.bsUsage?.emit('goals_viewed')")
  change('moveSavings(g,w,amount,true);save();goalList()', 'moveSavings(g,w,amount,true);save();goalList(false)')
  change('state.goals.splice(i,1);save();goalList()', 'state.goals.splice(i,1);save();goalList(false)')
  after('function addWallet(){', 'wallet_started')
  change('function plan(i){', "function plan(i){\n if(i==null)window.bsUsage?.emit('budget_started')")
  change('const g=state.goals?.[i]\n const details=', "const g=state.goals?.[i]\n if(!g)window.bsUsage?.emit('goal_started')\n const details=")
  change("modal(x.date?'Edit transaction'", "if(!x.date)window.bsUsage?.emit('transaction_started')\nmodal(x.date?'Edit transaction'")
  // Track creation only once the guest write or signed-in local checkpoint succeeds.
  change("period=item.date.slice(0,7);filter='All';save()})",
    "period=item.date.slice(0,7);filter='All';save(x.date?null:item.inc?'income_added':'expense_added')})")
  change('panel.close();save()\n }\n}\n\nfunction dashboard()', "panel.close();save(items.some(row=>!row.inc)?'expense_added':'income_added')\n }\n}\n\nfunction dashboard()")
  change('save()}\n box.showModal();field.focus()', "save('wallet_created')}\n box.showModal();field.focus()")
  change('save()})\n function remove(){if(b.legacy)', "save(i==null?'budget_created':null)})\n function remove(){if(b.legacy)")
  change('\n save();goalList()', "\n save(g?null:'goal_created');goalList(false)")
  change('function save(){\n if(!account)guestSave()\n else syncNow()',
    'function save(event){\n if(!account){if(guestSave()&&event)window.bsUsage?.emit(event)}\n else syncNow(event)')
  change('function syncNow(){', 'function syncNow(event){')
  change('checkpoint(a,data,true)\n  failed=false', 'checkpoint(a,data,true)\n  failed=false\n  if(event)window.bsUsage?.emit(event)')
  for (const anchor of ['guestBaseline=null\n   location.reload()', 'removed=true\n   localStorage.removeItem(cacheKey(a))', 'await forgetSession()\n location.reload()']) {
    change(anchor, 'window.bsUsage?.clear()\n   ' + anchor)
  }
  return html
}
