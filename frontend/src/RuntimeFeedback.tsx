import { AlertCircle, CheckCircle2, Info, LoaderCircle, Square, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { NoticeTone } from './types'

export type WorkspaceNotice = {
  text: string
  error?: boolean
  tone?: NoticeTone
  confirmExit?: () => void
  confirmLabel?: string
  skillCopy?: string
}

export function RuntimeNotice({ notice, close, actions, docked }: {
  notice: WorkspaceNotice
  close: () => void
  actions?: ReactNode
  docked: boolean
}) {
  const tone = notice.error ? 'error' : notice.tone ?? 'info'
  const Icon = { error: AlertCircle, warning: TriangleAlert, success: CheckCircle2, info: Info }[tone]
  const label = notice.confirmExit ? '需要确认'
    : { error: '操作遇到问题', warning: '需要留意', success: '操作完成', info: '操作提示' }[tone]
  return <section className={'runtime-notice' + (docked ? ' feedback-dock' : '')} data-tone={tone} aria-label={label}>
    <Icon size={19} className="feedback-icon" aria-hidden="true" />
    <div className="feedback-copy">
      <div role={notice.error ? 'alert' : 'status'} aria-atomic="true">
        <strong>{label}</strong>
        <p>{notice.text}</p>
      </div>
      {actions && <div className="feedback-actions">{actions}</div>}
    </div>
    <button type="button" className="icon-button" aria-label="关闭提示" onClick={close}><X size={17} /></button>
  </section>
}

type Counts = { done: number; total: number }

function Operation({ title, detail, counts, children }: {
  title: string
  detail?: string
  counts?: Counts | null
  children?: ReactNode
}) {
  const total = counts && Number.isFinite(counts.total) ? counts.total : 0
  const done = counts && Number.isFinite(counts.done) ? Math.min(total, Math.max(0, counts.done)) : 0
  const [announced, announce] = useState('')
  const previous = useRef({ total: 0, milestone: 0, at: 0 })
  useEffect(() => {
    if (!total || done === 0) return
    const milestone = Math.floor(done / total * 4)
    const prior = previous.current
    if (!milestone || (prior.total === total && prior.milestone >= milestone)) return
    // Live progress is informative without interrupting a screen reader every polling tick.
    const delay = Math.max(0, prior.at + 1800 - Date.now())
    const timer = window.setTimeout(() => {
      previous.current = { total, milestone, at: Date.now() }
      announce(`已处理 ${done} 项，共 ${total} 项。`)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [done, total])
  return <div className="runtime-operation">
    <LoaderCircle size={17} className="feedback-icon spin" aria-hidden="true" />
    <div className="feedback-copy">
      <strong role="status">{title}</strong>
      <span className="feedback-a11y" aria-live="polite" aria-atomic="true">{announced}</span>
      {detail && <p title={detail}>{detail}</p>}
    </div>
    {total > 0 && <div className="runtime-meter">
      <progress aria-label={title} max={total} value={done} />
      <span aria-hidden="true">{done} / {total}</span>
    </div>}
    {children}
  </div>
}

const operationTitles: Record<string, string> = {
  openEmbedded: '正在打开 Muse…',
  openAccount: '正在打开浏览器…',
  useSkillInMuse: '正在打开 Muse 并载入 Skill…',
  refreshQuota: '正在同步账号额度…',
  checkProxy: '正在检测代理出口…',
  syncClash: '正在刷新订阅…',
  importClash: '正在导入代理配置…',
  arrange: '正在排列窗口…',
  prepareContext: '正在提取会话上下文…',
  exportBackup: '正在导出工作区备份…',
  recoverSettings: '正在恢复工作区…',
}

export function RuntimeOperations({ busy, quotaRunning, quota, proxy, stopping, stopQuota }: {
  busy: string
  quotaRunning: boolean
  quota: (Counts & { current: string; cancelling?: boolean }) | null
  proxy: Counts | null
  stopping: boolean
  stopQuota: () => void
}) {
  const isStopping = stopping || !!quota?.cancelling
  const checkingProxies = busy === 'checkAllProxies'
  const title = operationTitles[busy]
  if (!quotaRunning && !checkingProxies && !title) return null
  return <section className="runtime-operations" aria-label="正在运行的操作">
    {quotaRunning && <Operation title={isStopping ? '正在停止额度检查…' : '正在检查额度…'}
      detail={quota?.current} counts={quota}>
      <button type="button" className="button sm runtime-stop" disabled={isStopping || !quota} onClick={stopQuota}>
        <Square size={12} aria-hidden="true" />{isStopping ? '正在停止…' : '停止'}
      </button>
    </Operation>}
    {checkingProxies && <Operation title="正在检测代理出口…" counts={proxy} />}
    {title && <Operation title={title} />}
  </section>
}
