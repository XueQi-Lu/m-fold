import { useState } from 'react'
import {
  ArrowUpDown, ArrowUpRight, Bell, Bookmark, Check, Copy, LayoutGrid, List, LoaderCircle, Monitor, Ellipsis, PanelRight, ChevronRight,
  Pin, Plus, RotateCw, Search, ShieldAlert, Square, X, GripVertical
} from 'lucide-react'
import type { AccountSort, Account } from './types'
import { AccountAvatarMark, MuseIcon, QuotaBar, Empty } from './components'
import { names, formatDate, reviewDue, getExtraQuota, remaining } from './format'
import type { WorkspaceState } from './useWorkspace'
import { accountRouteLabel, attentionLabels, type AttentionReason, type AccountModel } from './accountModel'
import { AccountViewsDialog } from './AccountViewsDialog'
import type { AccountList } from './useAccountList'

type Props = {
  workspace: WorkspaceState
  model: AccountModel
  list: AccountList
  switchAccount: (account: Account) => void
  inspection?: { id: string; dismiss: () => void }
}

export function AccountsPage({ workspace, model, list, switchAccount, inspection }: Props) {
  const { busy, quotaRunning, openingId, refreshingQuotaId, copiedKey, accountView, savingAccountView, edit, updateUi, copyText, act, run } = workspace
  const { accounts, now, accountMeta, allowSharedExit, failures, recommended,
          freshIds } = model
  const { batch, setBatch, select, setGroupName, groupName, setMenu, drag, dropId, setDropId,
          setSearch, search, focusFilter, chooseFilter, accountFilter, accountSort, setAccountSort, setAccountGroup,
          accountGroup, accountFilterCounts, reasonCounts, attentionReason, setAttentionReason, groups, shownAccounts, chosen, manual, moveAccount } = list

  const [showSavedViews, setShowSavedViews] = useState(false)
  const splitView = accountView === 'detail'
  const [focusId, setFocusId] = useState('')
  const focused = inspection ? accounts.find(a => a.id === inspection.id)
    : shownAccounts.find(a => a.id === focusId) ?? shownAccounts[0]
  const focusMeta = focused && accountMeta.get(focused.id)

  function syncLabel(a: Account) {
    const meta = accountMeta.get(a.id)!
    const problem = a.syncError?.startsWith('出口 IP 已从') ? '出口变化，请确认线路' : a.syncError
    const network = meta.proxy?.exitError ? '出口检测失败' : meta.proxy?.museCheck?.ok === false ? 'Muse 不可达' : ''
    return <div className="sync-label">
      {network && <strong>{network}</strong>}
      {problem && <div className="sync-warning">
        <span>{problem}</span>
        <button type="button" className="button sm" disabled={quotaRunning || !!busy}
          aria-label={'重新检测 ' + a.name} onClick={() => { inspection?.dismiss(); void act('refreshQuota', { id: a.id }, '') }}>重新检测</button>
      </div>}
      {a.checkedQuotaAt && problem && <small>最近检查 {formatDate(a.checkedQuotaAt)}</small>}
      {a.syncedQuotaAt && <small>上次同步 {formatDate(a.syncedQuotaAt)}</small>}
    </div>
  }
  function quotaDisplay(a: Account) {
    const used = a.review?.quotaUsed
    const extra = getExtraQuota(a.review)
    if (!a.syncedQuotaAt || used == null) return <div className="quota-empty">
      <span>周额度 · 暂未获取</span><span>额外额度 · 暂未获取</span>
    </div>
    if (!freshIds.has(a.id)) return <div className="quota-history">
      <span>上次周额度剩余 {100 - used}%</span>
      {extra && <span>上次额外额度 · {extra.remaining || (extra.used != null ? '已用 ' + extra.used + '%' : extra.raw)}</span>}
      <small>历史记录，数据可能已过期</small>
    </div>
    return <>
      <QuotaBar value={used} compact />
      {a.review?.quotaReset && <small className="quota-reset-line">周额度重置：{formatDate(a.review.quotaReset)}</small>}
      {extra?.used != null
        ? <QuotaBar value={extra.used} compact variant="extra"
            label={extra.neverExpires ? '额外额度 · 从不过期' : '额外额度'}
            detail={extra.remaining ?? undefined} />
        : <div className="quota-extra-inline"><span>额外额度</span>
            <small>{extra?.remaining || extra?.raw || '暂未获取'}</small></div>}
    </>
  }
  function attentionBadges(a: Account) {
    const meta = accountMeta.get(a.id)!
    return meta.reasons.map(reason => <span key={reason}
      className={reason === 'login' || reason === 'sync' ? 'pill danger' : 'pill warn'}>
      {reason === 'network' && <ShieldAlert size={11} />}
      {reason === 'network'
        ? (!meta.proxy && a.proxyId ? '绑定节点缺失' : meta.proxy?.unavailable ? '节点不可用' :
          meta.ipConflict && !allowSharedExit ? '同出口 IP' : attentionLabels[reason])
        : attentionLabels[reason]}
    </span>)
  }
  function itemProps(a: Account) {
    return {
      'data-selected': batch && chosen.includes(a.id),
      'data-target': dropId === a.id,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault()
        if (!busy) setMenu({ id: a.id, x: e.clientX, y: e.clientY })
      },
      onDragOver: (e: React.DragEvent) => {
        if (manual && drag.current) { e.preventDefault(); setDropId(a.id) }
      },
      onDrop: (e: React.DragEvent) => {
        if (drag.current) { e.preventDefault(); moveAccount(drag.current, a.id); drag.current = ''; setDropId('') }
      },
    }
  }
  function handle(a: Account) {
    if (batch) return <input type="checkbox" aria-label={'选择 ' + a.name} checked={chosen.includes(a.id)} disabled={!!busy}
      onChange={e => select(e.target.checked ? [...chosen, a.id] : chosen.filter(id => id !== a.id))} />
    if (!manual) return null
    return <span draggable title="拖动排序，置顶与普通账号分别排序" className="sort-grip"
      onDragStart={e => { drag.current = a.id; e.dataTransfer.setData('text/plain', a.id); e.dataTransfer.effectAllowed = 'move' }}
      onDragEnd={() => { drag.current = ''; setDropId('') }}><GripVertical size={16} /></span>
  }
  function more(a: Account) {
    return <button className="icon-button outlined sm" disabled={!!busy} title="更多操作 · 也可右键账号" aria-label={'更多操作 ' + a.name}
      onClick={e => { const rect = e.currentTarget.getBoundingClientRect(); setMenu({ id: a.id, x: rect.left, y: rect.bottom }) }}>
      <Ellipsis size={16} /></button>
  }
  function avatar(a: Account, small = false) {
    const tip = (a.pinned ? '取消置顶 ' : '置顶 ') + a.name
    return <button type="button" className={'avatar muse-avatar avatar-pin' + (small ? ' sm' : '')}
      onClick={() => void act('pinAccount', { id: a.id, pinned: !a.pinned }, '')}
      title={tip} aria-label={tip} aria-pressed={!!a.pinned} disabled={!!busy}>
      <AccountAvatarMark avatar={a.avatar} tone={accountMeta.get(a.id)?.avatarTone ?? 'gray'} />
      <Pin size={12} className="pin-mark" />
    </button>
  }

  const detail = focused && focusMeta && (
    <div className="studio-inspector detail-enter" key={focused.id} aria-label="所选账号详情">
      <header className="studio-identity">
        {inspection ? <span className="avatar muse-avatar" aria-hidden="true"><AccountAvatarMark avatar={focused.avatar} tone={focusMeta.avatarTone} /></span> : avatar(focused)}
        <div><h2>{focused.name}</h2>
          <small>{[names[focused.browser], focused.group, focused.review?.planName].filter(Boolean).join(' · ')}</small></div>
        {!inspection && more(focused)}
      </header>
      <div className="studio-labels"><span className={'pill ' + focusMeta.statePill.tone}>{focusMeta.statePill.label}</span>
        {attentionBadges(focused)}
        {recommended?.id === focused.id && <span className="pill accent">推荐使用</span>}
      </div>
      <div className="studio-actions">
        <button className="button primary" disabled={!!busy} onClick={() => switchAccount(focused)}>
          {openingId === focused.id ? <LoaderCircle size={15} className="spin"/> : <ArrowUpRight size={15}/>}
          {focused.embedded ? '切换到账号' : '打开 Muse'}
        </button>
        <button className="button" disabled={quotaRunning || !!busy} onClick={() => { inspection?.dismiss(); void act('refreshQuota',{id:focused.id},'') }}>
          <RotateCw size={14} className={refreshingQuotaId === focused.id ? 'spin' : ''}/>同步额度</button>
      </div>
      <section className="studio-detail-section"><h3>额度</h3>{quotaDisplay(focused)}{syncLabel(focused)}</section>
      <section className="studio-detail-section"><h3>连接</h3>
        <dl><div><dt>线路</dt><dd>{accountRouteLabel(focused, focusMeta.proxy?.name)}</dd></div>
          {focusMeta.effectiveIp && <div><dt>{focusMeta.drifted ? '原出口 IP' : '出口 IP'}</dt><dd>
            <button type="button" className="copy-inline mono" aria-label="复制出口 IP"
              onClick={() => copyText('acc-detail-'+focused.id,focusMeta.effectiveIp!)}>
              {focusMeta.effectiveIp}{copiedKey === 'acc-detail-'+focused.id ? <Check size={12}/> : <Copy size={12}/>}
            </button></dd></div>}
          {focusMeta.drifted && <div><dt>最新出口 IP</dt><dd className="check-failed">{focusMeta.proxy?.exitIp}</dd></div>}
          {focused.review?.reviewAt && <div><dt>复查提醒</dt><dd>{remaining(focused.review.reviewAt, now)}</dd></div>}
        </dl>
        {focused.note && <p>{focused.note}</p>}
      </section>
    </div>
  )
  if (inspection) return <div className="account-inspection">
    {detail || <p role="status">此账号已移除，无法查看当前状态。</p>}
  </div>

  return <div className={accounts.length ? "account-studio" : "account-studio account-studio-empty"}>
    {accounts.length > 0 && <div className="account-command">
    {showSavedViews && <AccountViewsDialog scope={list.scope} views={list.savedViews} apply={list.applyScope}
      save={workspace.saveAccountView} close={() => setShowSavedViews(false)} />}
    <div className="toolbar account-toolbar">
      <button className={'button' + (batch ? ' primary' : '')} disabled={!accounts.length || !!busy} onClick={() => {
        setBatch(!batch); select([]); setGroupName('')
      }}>{batch ? '退出批量' : '批量管理'}</button>
      <div className="toolbar-controls">
        <label className="search"><Search size={16} /><input placeholder="搜索账号、节点或 IP" aria-label="搜索账号、节点或 IP"
          value={search} onChange={event => setSearch(event.target.value)} /></label>
        {(groups.length > 0 || accountGroup) && <label className="select-wrap">
          <select className="compact-select" aria-label="按分组筛选账号" value={accountGroup}
            onChange={event => setAccountGroup(event.target.value)}>
            <option value="">全部分组</option>
            {accountGroup && !groups.includes(accountGroup) && <option value={accountGroup}>{accountGroup}（无账号）</option>}
            {groups.map(group => <option key={group} value={group}>{group}</option>)}
          </select>
        </label>}
        <label className="select-wrap" title="账号排序">
          <ArrowUpDown size={14} />
          <select className="compact-select" aria-label="账号排序" value={accountSort}
            onChange={event => setAccountSort(event.target.value as AccountSort)}>
            <option value="default">默认排序</option>
            <option value="active">运行中优先</option>
            <option value="quota">剩余额度优先</option>
          </select>
        </label>
        <div className="view-toggle" role="group" aria-label="账号显示方式">
          <button type="button" className={splitView ? 'view-btn active' : 'view-btn'}
            disabled={savingAccountView} aria-label="账号详情视图" aria-pressed={splitView} title="账号详情视图" onClick={() => { if (!splitView) void updateUi({ accountView: 'detail' }) }}>
            <PanelRight size={15} />
          </button>
          <button type="button" className={!splitView && accountView === 'grid' ? 'view-btn active' : 'view-btn'}
            disabled={savingAccountView} aria-label="卡片视图" aria-pressed={accountView === 'grid'} title="卡片视图" onClick={() => { if (accountView !== 'grid') void updateUi({ accountView: 'grid' }) }}>
            <LayoutGrid size={15} />
          </button>
          <button type="button" className={!splitView && accountView === 'list' ? 'view-btn active' : 'view-btn'}
            disabled={savingAccountView} aria-label="列表视图" aria-pressed={accountView === 'list'} title="紧凑列表视图（适合大量账号）" onClick={() => { if (accountView !== 'list') void updateUi({ accountView: 'list' }) }}>
            <List size={15} />
          </button>
        </div>
      </div>
    </div>
    <div className="filter-pills account-filters" role="group" aria-label="按状态筛选账号">
      {([
        ['all', '全部'],
        ['active', '运行中'],
        ['stopped', '已关闭'],
        ['attention', '需关注'],
      ] as const).map(([key, label]) => (
        <button key={key} type="button"
          className={accountFilter === key ? 'filter-pill active' : 'filter-pill'}
          aria-pressed={accountFilter === key} onClick={() => chooseFilter(key)}>{label} <span>{accountFilterCounts[key]}</span></button>
      ))}
      <button type="button" className="studio-link saved-views-entry" onClick={() => setShowSavedViews(true)}>
        <Bookmark size={14} />常用视图
      </button>
      {!!failures.length && <button type="button" className="studio-link" disabled={quotaRunning || !!busy}
        onClick={() => void act('refreshAllQuotas', { mode: 'failed' }, '')}>
        <RotateCw size={13} />重试全部失败项 ({failures.length})
      </button>}
    </div>
    {accountFilter === 'attention' && <div className="attention-controls">
      <label className="select-wrap">
        <select className="compact-select" aria-label="按关注原因筛选账号" value={attentionReason}
          onChange={event => setAttentionReason(event.target.value as AttentionReason | '')}>
          <option value="">全部原因</option>
          {(Object.keys(attentionLabels) as AttentionReason[]).map(key =>
            <option key={key} value={key}>{attentionLabels[key]} ({reasonCounts[key]})</option>)}
        </select>
      </label>
      <small role="status">{shownAccounts.length} 个匹配账号 · 同一账号可有多个原因</small>
    </div>}
    </div>}
    {batch && <fieldset className="surface batch-strip" disabled={!!busy}>
      <label><input type="checkbox" aria-label="全选当前筛选结果" disabled={!shownAccounts.length}
        checked={!!shownAccounts.length && chosen.length === shownAccounts.length}
        ref={node => { if (node) node.indeterminate = chosen.length > 0 && chosen.length < shownAccounts.length }}
        onChange={e => select(e.target.checked ? shownAccounts.map(a => a.id) : [])} />
        <span role="status">当前筛选 · 已选 {chosen.length} / {shownAccounts.length}</span></label>
      <button className="button sm" disabled={!chosen.length} onClick={() => run('editAccounts', { action: 'pin', ids: chosen })}>置顶</button>
      <button className="button sm" disabled={!chosen.length} onClick={() => run('editAccounts', { action: 'unpin', ids: chosen })}>取消置顶</button>
      <button className="button sm" disabled={quotaRunning || !chosen.length} onClick={() => run('refreshAllQuotas', { ids: chosen })}>同步所选</button>
      <input aria-label="批量分组名称" maxLength={24} placeholder="分组名称" value={groupName} onChange={e => setGroupName(e.target.value)} />
      <button className="button sm" disabled={!chosen.length || !groupName.trim()} onClick={() => run('editAccounts', { action: 'group', ids: chosen, group: groupName })}>设为分组</button>
      <button className="button sm" disabled={!chosen.length} onClick={() => run('editAccounts', { action: 'group', ids: chosen, group: '' })}>移出分组</button>
    </fieldset>}
    {accounts.length === 0 ? <Empty icon={<MuseIcon size={28} />} title="还没有 Muse 账号"
      text="添加后点「打开 Muse」登录。每个账号的浏览记录和登录状态独立保存。"
      action={<button className="button primary" disabled={!!busy} onClick={() => edit({ type: 'account' })}><Plus size={17} />添加账号</button>} />
      : shownAccounts.length === 0 ? <Empty icon={<Search size={25} />} title="找不到匹配的账号"
        text="可清除搜索关键词或切换上方的筛选。"
        action={(search || accountGroup || accountFilter !== 'all') && <button className="button"
          onClick={() => focusFilter('all')}>重置筛选</button>} />
      : splitView && focused && focusMeta
        ? <section className="studio-grid" aria-label="账号列表与详情">
          <div className="studio-roster">
            <header><h2>账号</h2></header>
            {shownAccounts.map(a => {
              const meta = accountMeta.get(a.id)!
              const isCurrent = a.id === focused.id
              const quota = freshIds.has(a.id) && a.review?.quotaUsed != null ? 100 - a.review.quotaUsed : null
              return <article className="studio-row" key={a.id} data-current={isCurrent} {...itemProps(a)}>
                {handle(a)}
                <button type="button" aria-pressed={isCurrent} aria-label={'查看账号 ' + a.name} className="studio-select" onClick={() => setFocusId(a.id)}>
                  <span className="studio-avatar"><AccountAvatarMark avatar={a.avatar} tone={meta.avatarTone} />
                    {meta.isActive && <i className={`status-dot account-avatar-status ${a.suspended ? 'suspended' : 'online'}`} aria-hidden="true" />}
                  </span>
                  <span className="studio-person"><strong title={a.name}>{a.name}{a.pinned && <Pin size={12}/>}</strong>
                    <small>{a.group || names[a.browser]}</small></span>
                  <span className="studio-row-state"><small>{meta.reasons.length ? attentionLabels[meta.reasons[0]] : meta.statePill.label}</small>
                    {quota != null && <b>{quota}%</b>}</span><ChevronRight size={14} className="studio-caret" aria-hidden="true"/>
                </button>
              </article>
            })}
          </div>
          {detail}
        </section>
      : accountView === 'list'
        ? <div className="surface account-list detail-enter">
          <div className="account-list-header"><span>账号</span><span>状态与网络</span><span>周额度 / 额外额度</span><span>操作</span></div>
          {shownAccounts.map(account => {
            const meta = accountMeta.get(account.id)!
            const isOpening = openingId === account.id
            return <article className="account-row" key={account.id} {...itemProps(account)}>
              <div className="account-row-main">
                {handle(account)}{avatar(account, true)}
                <div className="identity">
                  <h2 title={account.name}>{account.name}{account.floating && (account.combined ? ' · 组合窗口' : ' · 独立窗口')}{account.unread && <Bell size={13} className="reply-indicator" aria-label="回复已结束" />}</h2>
                  <span>
                    <Monitor size={12} />{names[account.browser]}
                    {account.pinned && <Pin size={12} aria-label="置顶" />}
                    {account.group && <span className="pill accent" title={account.group}>{account.group}</span>}
                    {account.language && <span className="pill muted">{account.language}</span>}
                    {account.note && <small className="account-row-note" title={account.note}>{account.note}</small>}
                  </span>
                </div>
              </div>
              <div className="account-row-net">
                <div className="proxy-badges">
                  <span className={`pill ${meta.statePill.tone}`}>
                    <span className={`status-dot ${meta.statePill.tone === 'online' ? 'online' : meta.statePill.tone === 'warn' ? 'suspended' : ''}`} />
                    {meta.statePill.label}
                  </span>
                  {attentionBadges(account)}
                </div>
                <div className="account-net-sub">
                  <span className="account-proxy-label" title={meta.proxy?.name}>{accountRouteLabel(account, meta.proxy?.name)}</span>
                  {meta.effectiveIp && <button type="button" className="copy-inline mono" title="点击复制出口 IP"
                    onClick={() => copyText('acc-list-' + account.id, meta.effectiveIp!)}>
                    {meta.drifted && '原出口 '}
                    <span>{meta.effectiveIp}</span>
                    {copiedKey === 'acc-list-' + account.id ? <Check size={11} /> : <Copy size={11} />}
                  </button>}
                  {meta.drifted && <small className="check-failed">出口已变化 · 最新 {meta.proxy?.exitIp}</small>}
                </div>
              </div>
              <div className="account-row-quota">
                  {quotaDisplay(account)}
                  {syncLabel(account)}
                  {account.review?.reviewAt && <small className={reviewDue(account.review, now) ? 'check-failed' : ''}>
                    {remaining(account.review.reviewAt, now)}
                  </small>}
                </div>
                <div className="account-row-actions">
                  <button className="button action sm" disabled={!!busy} onClick={() => void act('openEmbedded', { id: account.id }, '')}>
                    {isOpening ? <LoaderCircle size={14} className="spin" /> : <>{account.embedded ? '切换' : '打开'}<ArrowUpRight size={14} /></>}
                  </button>
                  <button className="icon-button outlined sm" disabled={!!busy || !!account.systemProxy} title={account.systemProxy ? '系统代理账号请在内嵌窗口打开' : '用外部浏览器打开'}
                    aria-label={'用外部浏览器打开 ' + account.name} onClick={() => void act('openAccount', { id: account.id }, '')}><Monitor size={14} /></button>
                  {account.embedded && <button className="icon-button outlined sm" disabled={!!busy} title="关闭内嵌页面"
                    aria-label={'关闭内嵌页面 ' + account.name} onClick={() => void act('closeEmbedded', { id: account.id }, '')}><X size={14} /></button>}
                  {account.running && <button className="icon-button outlined sm" disabled={!!busy} title="关闭窗口"
                    aria-label={'关闭 ' + account.name} onClick={() => void act('closeAccount', { id: account.id }, '')}><Square size={14} /></button>}
                  <button type="button" className="icon-button outlined sm" disabled={quotaRunning || !!busy} title="更新额度"
                    aria-label={'更新 ' + account.name + ' 的额度'} onClick={() => void act('refreshQuota', { id: account.id }, '')}>
                    <RotateCw size={14} className={refreshingQuotaId === account.id ? 'spin' : ''} />
                  </button>
                  {more(account)}
                </div>
            </article>
          })}
        </div>
        : <div className="cards detail-enter">{shownAccounts.map(account => {
          const meta = accountMeta.get(account.id)!
          const isOpening = openingId === account.id

          return (
            <article className="card surface" key={account.id} {...itemProps(account)}>
              <div className="card-top">
                <div className="drag-avatar">{handle(account)}{avatar(account)}</div>
                <div className="identity">
                  <h2 title={account.name}>{account.name}{account.floating && (account.combined ? ' · 组合窗口' : ' · 独立窗口')}{account.unread && <Bell size={13} className="reply-indicator" aria-label="回复已结束" />}</h2>
                  <span>
                    <Monitor size={12} />{names[account.browser]}
                    {account.language && <span className="pill muted">{account.language}</span>}
                  </span>
                </div>
                {more(account)}
              </div>
              <div className="card-pills">
                <span className={`pill ${meta.statePill.tone}`}>
                  <span className={`status-dot ${meta.statePill.tone === 'online' ? 'online' : meta.statePill.tone === 'warn' ? 'suspended' : ''}`} />
                  {meta.statePill.label}
                </span>
                {attentionBadges(account)}
                {account.review?.planName && <span className="pill accent">{account.review.planName}</span>}
                {account.pinned && <span className="pill muted"><Pin size={11} />置顶</span>}
                {account.group && <span className="pill accent" title={account.group}>{account.group}</span>}

              </div>
              {account.note && <p className="note">{account.note}</p>}
              <dl>
                <div><dt>网络</dt><dd title={meta.proxy?.name}>{accountRouteLabel(account, meta.proxy?.name)}</dd></div>
                {meta.effectiveIp && <div>
                  <dt>{meta.drifted ? '原出口' : '出口 IP'}</dt>
                  <dd>
                    <button type="button" className="copy-inline mono" title="点击复制出口 IP"
                      onClick={() => copyText('acc-' + account.id, meta.effectiveIp!)}>
                      <span>{meta.effectiveIp}</span>
                      {copiedKey === 'acc-' + account.id ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                    {meta.drifted && <small className="check-failed ip-drift">出口已变化 · 最新 {meta.proxy?.exitIp}</small>}
                  </dd>
                </div>}
                {account.review?.reviewAt && <div>
                  <dt>复查提醒</dt>
                  <dd className={reviewDue(account.review, now) ? 'check-failed' : ''}>{remaining(account.review.reviewAt, now)}</dd>
                </div>}
              </dl>
              <div className="card-quotas">{quotaDisplay(account)}</div>
              {syncLabel(account)}
              <div className="card-actions">
                <button className="button action" disabled={!!busy} onClick={() => void act('openEmbedded', { id: account.id }, '')}>
                  {isOpening
                    ? <><LoaderCircle size={15} className="spin" />正在打开…</>
                    : <>{account.embedded ? '切换到账号' : '打开 Muse'}<ArrowUpRight size={16} /></>}
                </button>
                <button className="icon-button outlined" disabled={!!busy || !!account.systemProxy} title={account.systemProxy ? '系统代理账号请在内嵌窗口打开' : '用外部浏览器打开'}
                  aria-label={'用外部浏览器打开 ' + account.name} onClick={() => void act('openAccount', { id: account.id }, '')}><Monitor size={15} /></button>
                {account.embedded && <button className="icon-button outlined" disabled={!!busy} title="关闭内嵌页面"
                  aria-label={'关闭内嵌页面 ' + account.name} onClick={() => void act('closeEmbedded', { id: account.id }, '')}><X size={15} /></button>}
                {account.running && <button className="icon-button outlined" disabled={!!busy} title="关闭窗口" aria-label={'关闭 ' + account.name}
                  onClick={() => void act('closeAccount', { id: account.id }, '')}><Square size={15} /></button>}
                <button type="button" className="icon-button outlined" disabled={quotaRunning || !!busy} title="更新额度"
                  aria-label={'更新 ' + account.name + ' 的额度'} onClick={() => void act('refreshQuota', { id: account.id }, '')}>
                  <RotateCw size={15} className={refreshingQuotaId === account.id ? 'spin' : ''} />
                </button>
              </div>
            </article>
          )
        })}</div>}
  </div>
}
