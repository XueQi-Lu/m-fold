import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Check, ChevronRight, ContactRound, RotateCw, TrendingUp } from 'lucide-react'
import type { Snapshot } from './types'

type Account = Snapshot['accounts'][number]
type Run = (command: string, payload: object) => void

const time = (at?: string | null) => at ? new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '暂无'
function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function QuotaCenter({ accounts, fresh, busy, run, now, inspect }: {
  accounts: Account[]; fresh: Set<string>; busy: boolean; run: Run; now: number; inspect: (id: string) => void
}) {
  const [range, setRange] = useState(7)
  const [id, select] = useState('')
  const [query, search] = useState('')
  const [failedOnly, filterFailed] = useState(false)
  const remaining = (a: Account) => fresh.has(a.id) && a.review?.quotaUsed != null ? 100 - a.review.quotaUsed : -1
  const ranked = [...accounts].sort((a, b) => remaining(b) - remaining(a))
  const shown = ranked.filter(a => (!failedOnly || a.syncError) &&
    [a.name, a.group].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const retryIds = shown.filter(a => a.syncError).map(a => a.id)
  const current = shown.find(a => a.id === id) || shown[0]
  const values = ranked.map(remaining).filter(n => n >= 0)
  const days = Array.from({ length: range }, (_, i) => {
    const day = new Date(now)
    day.setDate(day.getDate() - range + 1 + i)
    const key = dateKey(day)
    return { key, point: current?.quotaHistory?.find(p => p.day === key) }
  })
  const recorded = days.flatMap(day => day.point ? [100 - day.point.used] : [])
  const change = recorded.at(-1)! - recorded[0]
  return <>
    <section className="page-overview quota-overview" aria-label="额度概览">
      <div className="overview-intro"><h2>本周额度快照</h2>
        <p>统计仅包含近一小时内成功同步的读数</p></div>
      <div className="overview-cells">
        <div><span>有效读数</span><strong>{values.length} <small>/ {accounts.length}</small></strong></div>
        <div><span>平均剩余</span><strong>{values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) + '%' : '—'}</strong></div>
        <div><span>剩余 ≤ 10%</span><strong className={values.some(n => n <= 10) ? 'overview-warn' : undefined}>{values.filter(n => n <= 10).length}</strong></div>
        <button type="button" className={failedOnly ? 'chosen' : undefined} aria-pressed={failedOnly}
          onClick={() => filterFailed(!failedOnly)} title="只查看同步异常的账号">
          <span>同步异常</span><strong>{accounts.filter(a => a.syncError).length}</strong>
        </button>
      </div>
    </section>
    <div className="quota-workspace">
    <section className="surface desk-card quota-ranking">
      <div className="desk-line"><div><h2>周额度排名</h2></div><label className="search"><input aria-label="搜索额度账号" placeholder="查找账号或分组" value={query} onChange={e => search(e.target.value)} /></label></div>
      <small>排名与统计仅使用近一小时成功同步的读数。选择账号查看历史趋势。</small>
      {failedOnly && <div className="quota-retry-strip">
        <span role="status">当前筛选：同步异常（{retryIds.length}）</span>
        <button type="button" className="button sm" disabled={busy || !retryIds.length}
          onClick={() => run('refreshAllQuotas', { ids: retryIds, mode: 'failed' })}>重试当前结果（{retryIds.length}）</button>
        <button type="button" className="button sm" onClick={() => filterFailed(false)}>查看全部</button>
      </div>}
      {!shown.length && <p className="hint">{accounts.length ? failedOnly ? '当前范围没有同步异常的账号' : '未找到匹配账号' : '在账号工作台添加账号后即可同步额度。'}</p>}
      <div className="rank-list">{shown.map(a => {
        const value = remaining(a)
        const reset = a.review?.quotaReset
        const hours = reset ? Math.ceil((Date.parse(reset) - now) / 3600000) : 0
        return <div className="rank-line" key={a.id}>
          <button className="rank-entry" aria-pressed={current === a} onClick={() => select(a.id)}>
            <span><b>{a.name}</b><small>{a.group || a.review?.planName || '未分组'}</small></span>
            <span>{value < 0 ? <small>{a.syncError || (a.syncedQuotaAt ? '读数已过期' : '待同步')}</small> :
              <><strong>{value}%</strong><span className="rank-track"><i style={{ width: value + '%', background: value <= 10 ? 'var(--danger)' : 'var(--accent)' }} /></span></>}</span>
            <small>{hours > 0 ? hours + ' 小时内重置' : reset ? '重置时间已过' : '重置时间未知'}<br />上次同步 {time(a.syncedQuotaAt)}</small>
            <ChevronRight size={15} />
          </button>
          <button className="icon-button" disabled={busy} title={'同步 ' + a.name} onClick={() => run('refreshQuota', { id: a.id })}><RotateCw size={15} /></button>
        </div>
      })}</div>
    </section>
    {current && <section className="surface desk-card quota-trend">
      <div className="desk-line"><div><h2><TrendingUp size={17} /> {current.name} · 周额度剩余</h2></div>
        <div className="desk-actions"><button type="button" className="button sm"
          onClick={() => inspect(current.id)}><ContactRound size={15} />查看账号</button>{[7, 30].map(n => <button key={n} className={'button sm' + (n === range ? ' primary' : '')} aria-pressed={n === range} onClick={() => setRange(n)}>近 {n} 天</button>)}</div>
      </div>
      <div className="trend">{days.map(({ key, point }, index) => {
        const value = point ? 100 - point.used : null
        const label = key + (point ? ' 剩余 ' + value + '% · ' + time(point.at) : ' 无记录')
        return <div key={key} title={label} aria-label={label} className="trend-day">
          {point && <i style={{ height: Math.max(1, value!) + '%' }}>{range === 7 && <b>{value}%</b>}</i>}
          {(range === 7 || index % 6 === 0 || index === 29) && <small>{key.slice(5).replace('-', '/')}</small>}
        </div>
      })}</div>
      <small>{recorded.length ? '已记录 ' + recorded.length + ' 天' : '暂无历史数据'}
        {recorded.length > 1 && ' · 首末读数相差 ' + (change > 0 ? '+' : '') + change + ' 个百分点'}。每天取最后一次成功同步值，空白日期无记录。周额度重置会影响变化。</small>
    </section>}
    </div>
  </>
}

export function Inbox({ data, run, busy, quotaRunning, inspect }: {
  data: Snapshot; run: Run; busy: boolean; quotaRunning: boolean; inspect: (id: string) => void
}) {
  const [unread, filter] = useState(false)
  const accountById = new Map(data.accounts.map(account => [account.id, account]))
  const items = data.notifications.filter(item => !unread || !item.read)
  const mark = (payload: object) => run('notifications', payload)
  return <section className="surface desk-card">
    <div className="desk-line"><div className="desk-actions">
      <button className={'button sm' + (!unread ? ' primary' : '')} onClick={() => filter(false)}>全部</button>
      <button className={'button sm' + (unread ? ' primary' : '')} onClick={() => filter(true)}>未读</button>
    </div><div className="desk-actions">
      <button className="button sm" disabled={busy || !data.notifications.some(n => !n.read)} onClick={() => mark({})}><Check size={14} />全部已读</button>
      <button className="button sm" disabled={busy || !data.notifications.some(n => n.read)} onClick={() => mark({ clearRead: true })}>清理已读</button>
    </div></div>
    {!items.length && <p className="hint">{unread ? '没有未读通知' : '暂无通知。同步异常、周额度不足和恢复时会在这里提醒。'}</p>}
    {items.map(item => {
      const account = accountById.get(item.accountId)
      return <div className="desk-line inbox-row" key={item.id}>
        <Bell size={17} color={item.read ? 'var(--quiet)' : item.error ? 'var(--danger)' : 'var(--accent)'} />
        <div><b>{account
          ? <button type="button" className="inbox-account" onClick={() => inspect(account.id)}
              aria-label={'查看账号 ' + account.name}>{account.name}</button>
          : '已移除账号'}</b> · {item.message}<br /><small>{time(item.at)}</small></div>
        {!item.read && <button className="button sm" disabled={busy} onClick={() => mark({ id: item.id })}>标为已读</button>}
        {account && <button className="button sm" disabled={busy || quotaRunning}
          onClick={() => run('refreshQuota', { id: account.id })}>重新同步</button>}
      </div>
    })}
  </section>
}

export function AccountMenu({ x, y, close, children }: { x: number; y: number; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.style.left = Math.max(6, Math.min(x, window.innerWidth - el.offsetWidth - 10)) + 'px'
    el.style.top = Math.max(6, Math.min(y, window.innerHeight - el.offsetHeight - 10)) + 'px'
    el.querySelector('button')?.focus()
    const outside = (e: Event) => { if (!el.contains(e.target as Node)) close() }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('focusin', outside)
    window.addEventListener('keydown', escape)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('resize', close)
    }
  }, [x, y])
  return <div ref={ref} className="surface account-menu" onClick={close}>{children}</div>
}
