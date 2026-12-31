import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())

const { startVisiblePoll } = await vite.ssrLoadModule('/src/visiblePoll.ts')
const { sameProgress } = await vite.ssrLoadModule('/src/useWorkspace.ts')

const { applyDelta } = await vite.ssrLoadModule('/src/workspaceSync.ts')
const { accountModel, accountRouteLabel } = await vite.ssrLoadModule('/src/accountModel.ts')
const { useAccountList } = await vite.ssrLoadModule('/src/useAccountList.ts')
const { AccountsPage } = await vite.ssrLoadModule('/src/AccountsPage.tsx')
const { useProxyFilters } = await vite.ssrLoadModule('/src/useProxyFilters.ts')
const { ProxiesPage } = await vite.ssrLoadModule('/src/ProxiesPage.tsx')
const { getExtraQuota } = await vite.ssrLoadModule('/src/format.ts')

const { RuntimeNotice, RuntimeOperations } = await vite.ssrLoadModule('/src/RuntimeFeedback.tsx')

const { moveWindowInDraft } = await vite.ssrLoadModule('/src/windows.tsx')
const { Inbox } = await vite.ssrLoadModule('/src/dashboard.tsx')

const now = Date.parse('2026-12-18T12:00:00Z')
const data = {
  clash: { sources: [] },
  accounts: [
    { id: 'a', name: 'Alpha', browser: 'edge', proxyId: 'p', syncedQuotaAt: '2026-12-18T11:59:00Z',
      review: { quotaUsed: 25, sessionState: 'signedIn' } },
    { id: 'b', name: 'Beta', browser: 'chrome', pinned: true, syncedQuotaAt: '2026-12-18T11:00:00Z',
      review: { quotaUsed: 1, sessionState: 'signedIn' } },
  ],
  proxies: [
    { id: 'p', name: 'Primary', scheme: 'http', exitIp: '192.0.2.1', assignedTo: 'Alpha' },
    { id: 'q', name: 'Duplicate', scheme: 'http', exitIp: '192.0.2.1' },
  ],
}

test('sorting does not change stored order and expired readings are excluded', () => {
  const model = accountModel(data, now)
  assert.deepEqual(model.accounts.map(a => a.id), ['b', 'a'])
  assert.deepEqual(data.accounts.map(a => a.id), ['a', 'b'])
  assert.deepEqual([...model.freshIds], ['a'])
  assert.equal(model.recommended.id, 'a')
})

test('shared exits are opt-in and a bound proxy remains selectable by its owner', () => {
  const model = accountModel(data, now)
  assert.equal(model.canChooseProxy(data.proxies[0], data.accounts[0]), true)
  assert.equal(model.assignable(data.proxies[1]), false)
  assert.equal(model.duplicateCleanCount, 1)
  assert.equal(accountModel({ ...data, allowSharedExit: true }, now).assignable(data.proxies[1]), true)
})

test('extra quota supports legacy text and structured values', () => {
  assert.equal(getExtraQuota({ extraTokens: '已使用 15%（剩余 10）' }).remaining, '剩余 10')
  assert.equal(getExtraQuota({ extraTokens: '15% used', extraUsed: 0 }).used, 0)
  assert.equal(getExtraQuota({}), null)
})

for (const accountView of ['detail', 'grid', 'list']) {
  test('render accounts in ' + accountView + ' view with fresh and historical usage', () => {
    function Page() {
      const model = accountModel(data, now)
      const workspace = { accountView, busy: '' }
      const list = useAccountList('accounts', model, workspace)
      return createElement(AccountsPage, { model, list, workspace })
    }
    const html = renderToStaticMarkup(createElement(Page))
    assert.equal((html.match(/<article/g) ?? []).length, 2)
    assert.ok(html.indexOf('title="Beta"') < html.indexOf('title="Alpha"'))
    assert.match(html, /历史记录/)
    assert.equal(html.includes('class="account-row"'), accountView === 'list')
    assert.equal(html.includes('class="studio-grid"'), accountView === 'detail')
    assert.equal(html.includes('class="card'), accountView === 'grid')
    assert.match(html, /class="account-avatar-mark" data-tone="gray"/)
  })
}

test('proxy groups show the assigned node first and collapse duplicate exits', () => {
  function Page() {
    return createElement(ProxiesPage, {
      data, workspace: { busy: '' }, model: accountModel(data, now), filters: useProxyFilters(),
    })
  }
  const html = renderToStaticMarkup(createElement(Page))
  assert.match(html, /Primary/)
  assert.equal((html.match(/<article/g) ?? []).length, 1)
})

test('idle and delayed patches retain current object identity', () => {
  const base = { ...data, syncRevision: 5 }
  for (const syncRevision of [4, 5]) {
    assert.equal(applyDelta(base, { syncRevision, changes: { accounts: [] } }), base)
  }
})

test('runtime flags merge while persisted account replacements clear removed fields', () => {
  const base = { ...data, syncRevision: 1 }
  const next = applyDelta(base, {
    syncRevision: 3,
    changes: { activeEmbedded: 'a' },
    states: { a: { embedded: true, unread: true } },
    updatedAccounts: [{ id: 'b', name: 'Beta', browser: 'chrome' }],
  })
  assert.equal(next.activeEmbedded, 'a')
  assert.equal(next.accounts[0].review, data.accounts[0].review)
  assert.equal(next.accounts[0].unread, true)
  assert.equal(next.accounts[1].pinned, undefined)
  assert.equal(next.proxies, data.proxies)
  assert.equal(data.accounts[1].pinned, true)
})

test('replacement roster handles deletion, state-only changes preserve unrelated rows', () => {
  const next = applyDelta({ ...data, syncRevision: 2 }, {
    syncRevision: 3, changes: {}, states: { a: { suspended: true } },
  })
  assert.equal(next.accounts[1], data.accounts[1])
  const removed = applyDelta(next, { syncRevision: 4, changes: { accounts: [data.accounts[1]] } })
  assert.deepEqual(removed.accounts.map(a => a.id), ['b'])
})

test('automatic quota waits for visibility, never overlaps and uses the backend delay', async t => {
  const { startQuotaTimer } = await vite.ssrLoadModule('/src/useAutoQuota.ts')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = new EventTarget()
  globalThis.document = page
  globalThis.window = globalThis
  let complete
  let calls = 0
  const stop = startQuotaTimer(() => {
    calls++
    return new Promise(resolve => { complete = resolve })
  }, { current: false })
  t.after(() => {
    stop()
    delete globalThis.window
    delete globalThis.document
  })
  t.mock.timers.tick(29000)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(60000)
  assert.equal(calls, 0)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(30000)
  t.mock.timers.tick(60000)
  assert.equal(calls, 1)
  complete(900)
  await Promise.resolve()
  t.mock.timers.tick(899999)
  assert.equal(calls, 1)
  t.mock.timers.tick(1)
  assert.equal(calls, 2)
  stop()
  complete(30)
  await Promise.resolve()
  t.mock.timers.tick(60000)
  assert.equal(calls, 2)
})

test('attention reasons are independent and missing proxy bindings are not shown as direct', () => {
  const accounts = [
    { id: 'a', name: 'Alpha', browser: 'edge', proxyId: 'gone', syncError: '同步失败',
      syncedQuotaAt: '2026-12-18T11:59:00Z', review: { quotaUsed: 99, sessionState: 'needsLogin' } },
    { id: 'b', name: 'Beta', browser: 'chrome', syncedQuotaAt: '2026-12-18T12:01:00Z',
      review: { quotaUsed: 95, sessionState: 'signedIn' } },
    { id: 'c', name: 'Gamma', browser: 'chrome', syncedQuotaAt: '2026-12-18T11:59:00Z',
      review: { quotaUsed: 90, reviewAt: '2026-12-18T12:20:00Z' } },
  ]
  const model = accountModel({ ...data, accounts }, now)
  assert.deepEqual(model.accountMeta.get('a').reasons, ['login', 'network', 'sync'])
  assert.deepEqual(model.accountMeta.get('b').reasons, [])
  assert.deepEqual(model.accountMeta.get('c').reasons, ['quota', 'review'])
  assert.deepEqual([...model.freshIds], ['c'])
  for (const accountView of ['grid', 'list']) {
    function Page() {
      const workspace = { accountView, busy: '' }
      const list = useAccountList('accounts', model, workspace)
      return createElement(AccountsPage, { model, list, workspace })
    }
    const html = renderToStaticMarkup(createElement(Page))
    assert.match(html, /绑定节点缺失/)
    assert.match(html, /额度不足/)
    assert.match(html, /同步失败/)
  }
})

test('search and group scope limit all facet counts, and reasons narrow the attention view', async () => {
  const { filterAccountList } = await vite.ssrLoadModule('/src/useAccountList.ts')
  const accounts = [
    { id: 'a', name: 'Alpha', group: '设计组', browser: 'edge', note: '主账号', running: true,
      review: { sessionState: 'needsLogin' }, proxyId: 'p' },
    { id: 'b', name: 'Beta', group: '开发组', browser: 'edge', note: '主账号', syncError: '超时', proxyId: 'p' },
    { id: 'c', name: 'Gamma', group: '设计组', browser: 'edge', note: '备用', proxyId: 'p' },
  ]
  const model = accountModel({ ...data, allowSharedExit: true, accounts }, now)
  const scoped = filterAccountList(model, '主账号 primary', '设计组', 'attention', 'login')
  assert.deepEqual(scoped.accountFilterCounts, { all: 1, active: 1, stopped: 0, attention: 1 })
  assert.equal(scoped.reasonCounts.sync, 0)
  assert.equal(scoped.reasonCounts.login, 1)
  assert.deepEqual(scoped.shownAccounts.map(a => a.id), ['a'])
  const all = filterAccountList(model, '', '', 'attention', 'sync')
  assert.equal(all.accountFilterCounts.attention, 2)
  assert.deepEqual(all.shownAccounts.map(a => a.id), ['b'])
})

test('saved views describe the actual filter conditions and are reapplied to live accounts', async () => {
  const { describeScope } = await vite.ssrLoadModule('/src/AccountViewsDialog.tsx')
  const { filterAccountList } = await vite.ssrLoadModule('/src/useAccountList.ts')
  const scope = { status: 'attention', reason: 'login', group: '设计', search: 'alpha', sort: 'quota' }
  assert.equal(describeScope(scope), '分组：设计 · 需关注 · 需要登录 · 搜索：alpha · 剩余额度优先')
  assert.equal(describeScope({ status: 'all', reason: 'login', group: '', search: '', sort: 'default' }), '全部账号 · 默认排序')
  function live(sessionState) {
    const accounts = data.accounts.map(a => ({ ...a, group: '设计', review: { ...a.review, sessionState } }))
    return filterAccountList(accountModel({ ...data, accounts }, now), scope.search, scope.group, scope.status, scope.reason).shownAccounts.map(a => a.id)
  }
  assert.deepEqual(live('needsLogin'), ['a'])
  assert.deepEqual(live('signedIn'), [])
})

test('bulk targets only include visible, explicitly checked accounts and never expand on sorting', async () => {
  const { currentBatchSelection } = await vite.ssrLoadModule('/src/useAccountList.ts')
  assert.deepEqual(currentBatchSelection(['b', 'a', 'c'], ['a', 'removed', 'b', 'a']), ['b', 'a'])
  const pruned = currentBatchSelection(['b', 'c'], ['a', 'b'])
  assert.deepEqual(currentBatchSelection(['a', 'c', 'b'], pruned), ['b'])
  assert.deepEqual(currentBatchSelection(['a', 'b'], []), [])
})

test('runtime results distinguish actionable errors from warnings and successful outcomes', () => {
  const render = notice => renderToStaticMarkup(createElement(RuntimeNotice, { notice, docked: true }))
  const warning = render({ text: '两条线路失败', tone: 'warning' })
  assert.match(warning, /data-tone="warning"/)
  assert.match(warning, /role="status"/)
  assert.doesNotMatch(warning, /role="alert"/)
  assert.match(render({ text: '已完成', tone: 'success' }), /data-tone="success"/)
  const error = renderToStaticMarkup(createElement(RuntimeNotice, {
    notice: { text: '出口变化', error: true, confirmExit() {} },
    actions: createElement('button', {}, '确认并重试'),
    docked: true,
  }))
  assert.match(error, /role="alert"/)
  assert.match(error, /需要确认/)
  assert.match(error, /确认并重试/)
  assert.match(error, /关闭提示/)
})

test('runtime progress represents independent jobs and prevents repeated stop requests', () => {
  const options = { busy: 'checkAllProxies', quotaRunning: true, quota: null, proxy: { done: 1, total: 3 } }
  const render = change => renderToStaticMarkup(createElement(RuntimeOperations, { ...options, ...change }))
  assert.equal(render({ busy: '', quotaRunning: false }), '')
  const preparing = render()
  assert.match(preparing, /正在检查额度/)
  assert.match(preparing, /正在检测代理出口/)
  assert.match(preparing, /<button[^>]* disabled/)
  assert.equal((preparing.match(/<progress/g) ?? []).length, 1)
  const running = render({ quota: { done: 8, total: 4, current: '示例' } })
  assert.match(running, /max="4" value="4"/)
  assert.doesNotMatch(running, /<button[^>]* disabled/)
  assert.match(render({ quota: { done: 1, total: 4, current: '示例' }, stopping: true }), /正在停止额度检查/)
})

test('window draft reorder swaps only adjacent selected accounts', () => {
  const ids = ['alpha', 'beta', 'gamma']
  assert.deepEqual(moveWindowInDraft(ids, 'beta', -1), ['beta', 'alpha', 'gamma'])
  assert.deepEqual(moveWindowInDraft(ids, 'beta', +1), ['alpha', 'gamma', 'beta'])
  assert.deepEqual(ids, ['alpha', 'beta', 'gamma'])
  assert.equal(moveWindowInDraft(ids, 'alpha', -1), ids)
  assert.equal(moveWindowInDraft(ids, 'missing', +1), ids)
})

test('notifications for removed accounts keep their message but offer no retry', () => {
  const notifications = [
    { id: 'one', accountId: 'a', message: '仍存在', read: false },
    { id: 'two', accountId: 'missing', message: '历史记录', read: true },
  ]
  const html = renderToStaticMarkup(createElement(Inbox, { data: { ...data, notifications }, inspect() {}, run() {} }))
  assert.match(html, /查看账号 Alpha/)
  assert.match(html, /已移除账号/)
  assert.match(html, /历史记录/)
  assert.equal((html.match(/重新同步/g) ?? []).length, 1)
})


test('visibility polling waits for the bridge, sleeps when hidden and catches up once on return', async () => {
  const timers = new Map()
  let id = 0
  const doc = new EventTarget()
  doc.hidden = false
  const oldWindow = globalThis.window
  const oldDocument = globalThis.document
  globalThis.window = {
    setTimeout(fn, ms) { timers.set(++id, { fn, ms }); return id },
    clearTimeout(key) { timers.delete(key) },
  }
  globalThis.document = doc
  const requests = []
  const run = () => new Promise(resolve => requests.push(resolve))
  const polling = startVisiblePoll(run, 8000)
  const show = visible => {
    doc.hidden = !visible
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  try {
    assert.equal(requests.length, 1)
    assert.equal(timers.size, 0, 'no timer while bridge is pending')
    show(false)
    show(true)
    polling.wake()
    assert.equal(requests.length, 1, 'no concurrent requests')
    requests[0]()
    await Promise.resolve()
    assert.equal(requests.length, 2, 'one coalesced catch-up')
    requests[1]()
    await Promise.resolve()
    assert.equal([...timers.values()][0].ms, 8000)
    show(false)
    assert.equal(timers.size, 0)
    show(true)
    assert.equal(requests.length, 3, 'resume without waiting for the next tick')
    polling.stop()
    requests[2]()
    await Promise.resolve()
    assert.equal(timers.size, 0, 'cleanup prevents rescheduling')
    show(false)
    show(true)
    assert.equal(requests.length, 3)
  } finally {
    polling.stop()
    globalThis.window = oldWindow
    globalThis.document = oldDocument
  }
})

test('progress matching skips identical ticks without hiding current-account or cancellation changes', () => {
  const a = { done: 2, total: 4, current: 'A', cancelling: false }
  assert.equal(sameProgress(null, a), false)
  assert.equal(sameProgress(a, { ...a }), true)
  for (const patch of [{ done: 3 }, { total: 5 }, { current: 'B' }, { cancelling: true }]) {
    assert.equal(sameProgress(a, { ...a, ...patch }), false)
  }
})

test('default avatar is blue only while running and clear of attention reasons', () => {
  const entry = (id, fields = {}) => ({ id, name: id, browser: 'edge', ...fields })
  const counts = accountModel({ ...data, accounts: [
    entry('running', { running: true }),
    entry('embedded', { embedded: true }),
    entry('closed'),
    entry('suspended', { embedded: true, suspended: true }),
    entry('login', { running: true, review: { sessionState: 'needsLogin' } }),
    entry('sync', { running: true, syncError: '读取超时' }),
    entry('network', { running: true, proxyId: 'missing' }),
    entry('quota', { running: true, syncedQuotaAt: new Date(now).toISOString(), review: { quotaUsed: 93 } }),
  ] }, now)
  for (const id of ['running', 'embedded']) assert.equal(counts.accountMeta.get(id).avatarTone, 'blue', id)
  for (const id of ['closed', 'suspended', 'login', 'sync', 'network', 'quota']) {
    assert.equal(counts.accountMeta.get(id).avatarTone, 'gray', id)
  }
})

test('custom account avatars are not recolored', async () => {
  const { AccountAvatarMark } = await vite.ssrLoadModule('/src/components.tsx')
  assert.match(renderToStaticMarkup(createElement(AccountAvatarMark, { avatar: '雪', tone: 'gray' })), /account-avatar-custom.*雪/)
  assert.doesNotMatch(renderToStaticMarkup(createElement(AccountAvatarMark, { avatar: '雪', tone: 'gray' })), /data-tone/)
  assert.match(renderToStaticMarkup(createElement(AccountAvatarMark, { tone: 'blue' })), /account-avatar-mark.*data-tone="blue"/)
})

test('system-routed accounts are not labeled as direct or pool accounts', () => {
  assert.equal(accountRouteLabel({ proxyId: null, systemProxy: true }), '跟随系统代理')
  assert.equal(accountRouteLabel({ proxyId: null }), '直连')
  assert.equal(accountRouteLabel({ proxyId: 'missing' }), '绑定节点缺失')
  assert.equal(accountRouteLabel({ proxyId: 'p' }, 'Primary'), 'Primary')
})

test('shell keeps 2-character sidebar labels and an icon-only theme switch last in the footer', async () => {
  const previous = { window: globalThis.window, document: globalThis.document, matchMedia: globalThis.matchMedia }
  const media = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  globalThis.matchMedia = media
  globalThis.window = {
    matchMedia: media, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
    requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
  }
  globalThis.document = {
    documentElement: { classList: { toggle() {}, add() {}, remove() {} }, style: {} },
    addEventListener() {}, removeEventListener() {}, querySelector: () => null,
    hidden: false, activeElement: null,
  }
  let html
  try {
    const { App } = await vite.ssrLoadModule('/src/App.tsx')
    html = renderToStaticMarkup(createElement(App, { onLocked() {} }))
  } finally {
    globalThis.window = previous.window
    globalThis.document = previous.document
    globalThis.matchMedia = previous.matchMedia
  }

  assert.match(html, /<span>M Fold<\/span>/, 'sidebar shows the product name')
  const labels = [...html.matchAll(/<span class="nav-label">([^<]+)<\/span>/g)].map(match => match[1])
  assert.deepEqual(labels, ['账号', '窗口', '额度', '项目', 'Skill', '线路', '通知', '设置'])
  for (const label of labels.filter(text => /[\u4e00-\u9fa5]/.test(text))) {
    assert.equal([...label].length, 2, `sidebar label ${label} stays two characters`)
  }

  const footer = html.slice(html.indexOf('class="sidebar-bottom"'))
  assert.ok(footer.length > 0, 'sidebar footer renders')
  const switchAt = footer.indexOf('class="theme-switch"')
  assert.ok(switchAt > footer.indexOf('收起到托盘'), 'theme switch follows the tray button')
  const tail = footer.slice(switchAt, footer.indexOf('</aside>'))
  assert.ok(tail.endsWith('</button></div></div>'), 'theme switch is the last control in the footer')
  const buttons = [...tail.matchAll(/<button type="button"[^>]*>([\s\S]*?)<\/button>/g)].map(match => match[1])
  assert.equal(buttons.length, 3)
  for (const inner of buttons) {
    assert.match(inner, /^<svg[\s\S]*<\/svg>$/, 'theme button renders the icon only')
    assert.doesNotMatch(inner, />[^<>]+</, 'theme button carries no text label')
  }
  for (const label of ['浅色主题', '深色主题', '跟随 Windows 系统主题']) {
    assert.equal((tail.match(new RegExp(`aria-label="${label}"`, 'g')) ?? []).length, 1, label)
  }

  // 窄窗曾把图标藏掉只剩空按钮，图标式的主题开关不能再被样式隐藏。
  const cssDir = new URL('../src/', import.meta.url)
  for (const name of readdirSync(cssDir).filter(file => file.endsWith('.css'))) {
    const source = readFileSync(new URL(name, cssDir), 'utf8')
    assert.doesNotMatch(source, /\.theme-opt[^{]*\{[^}]*display:\s*none/, name)
  }
})
