import { useState } from 'react'
import { Bookmark, X } from 'lucide-react'
import { Modal } from './components'
import { attentionLabels } from './accountModel'
import type { AccountScope, AccountViewAction, SavedAccountView } from './types'

const statusLabels = { all: '', active: '运行中', stopped: '已关闭', attention: '需关注' }
const sortLabels = { default: '', active: '运行中优先', quota: '剩余额度优先' }

export function describeScope(scope: AccountScope) {
  return [scope.group && `分组：${scope.group}`, statusLabels[scope.status],
    scope.status === 'attention' && scope.reason && attentionLabels[scope.reason],
    scope.search && `搜索：${scope.search}`, sortLabels[scope.sort]].filter(Boolean).join(' · ') || '全部账号 · 默认排序'
}

type Props = {
  scope: AccountScope
  views: SavedAccountView[]
  apply: (scope: AccountScope) => void
  save: (action: AccountViewAction) => Promise<void>
  close: () => void
}

export function AccountViewsDialog({ scope, views, apply, save, close }: Props) {
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<SavedAccountView>()
  const [removing, setRemoving] = useState<SavedAccountView>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  async function change(action: AccountViewAction) {
    if (saving) return
    setSaving(true); setError(''); setStatus('')
    try {
      await save(action)
      setName(''); setRenaming(undefined); setRemoving(undefined)
      setStatus(action.type === 'remove' ? '已移除视图，账号未改动。' : '视图已保存。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '未能保存常用视图。')
    } finally { setSaving(false) }
  }
  return <Modal onClose={saving ? () => {} : close} wide>
    <div className="modal-form">
      <div className="modal-heading"><h2 id="dialog-title">常用视图</h2>
        <button type="button" className="icon-button" aria-label="关闭常用视图" disabled={saving} onClick={close}><X size={18} /></button>
      </div>
      <div className="modal-body saved-views-body">
        <p className="hint">保存筛选、搜索和排序。每次打开都按实时账号状态重新计算。</p>
        {views.length ? <ul className="saved-views-list">{views.map(view => <li key={view.id}>
          <button type="button" className="saved-view-apply studio-link" disabled={saving}
            aria-label={`应用视图 ${view.name}`} onClick={() => { apply(view.scope); close() }}>
            <strong>{view.name}</strong><small>{describeScope(view.scope)}</small>
          </button>
          <button type="button" className="studio-link" disabled={saving} aria-label={`重命名视图 ${view.name}`}
            onClick={() => { setRenaming(view); setRemoving(undefined); setName(view.name); setError(''); setStatus('') }}>重命名</button>
          <button type="button" className="studio-link" disabled={saving} aria-label={`移除视图 ${view.name}`}
            onClick={() => { setRemoving(view); setRenaming(undefined); setName(''); setError(''); setStatus('') }}>移除</button>
        </li>)}</ul> : <p className="hint">还没有保存视图。</p>}
        {removing ? <div className="saved-views-form">
          <p>移除「{removing.name}」？不会删除任何账号。</p>
          <div><button type="button" className="button sm" onClick={() => setRemoving(undefined)} disabled={saving}>取消</button>{' '}
            <button type="button" className="button sm danger" disabled={saving}
              onClick={() => void change({ type: 'remove', id: removing.id })}>确认移除</button></div>
        </div> : <form className="saved-views-form" onSubmit={event => {
          event.preventDefault()
          if (!name.trim() || saving) return
          void change(renaming ? { type: 'rename', id: renaming.id, name } : { type: 'create', name, scope })
        }}>
          <label className="field"><span>{renaming ? '视图新名称' : '保存当前筛选'}</span>
            {!renaming && <small className="hint">{describeScope(scope)}</small>}
            <input aria-label="视图名称" maxLength={32} required value={name} disabled={saving}
              placeholder="例如：设计组待处理" onChange={event => setName(event.target.value)} />
          </label>
          <div className="saved-views-actions">
            {renaming && <button type="button" className="button sm" disabled={saving}
              onClick={() => { setRenaming(undefined); setName(''); setError('') }}>取消重命名</button>}
            <button type="submit" className="button primary sm" disabled={!name.trim() || saving}>
              <Bookmark size={14} />{saving ? '保存中…' : renaming ? '保存新名称' : '保存视图'}
            </button>
          </div>
        </form>}
        {error && <p role="alert">{error}</p>}
        <p className="hint" role="status">{status}</p>
      </div>
    </div>
  </Modal>
}
