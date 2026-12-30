import { useEffect, useMemo, useRef, useState } from 'react'
import type { AccountFilter, AccountSort, Account, Tab, AccountScope } from './types'
import { names } from './format'
import type { WorkspaceState } from './useWorkspace'
import { attentionLabels, type AttentionReason, type AccountModel } from './accountModel'

const searchWords = (search: string) => search.trim().toLowerCase().split(/\s+/).filter(Boolean)

export function currentBatchSelection(visibleIds: string[], selectedIds: string[]) {
  const selected = new Set(selectedIds)
  return visibleIds.filter(id => selected.has(id))
}

export function filterAccountList(model: AccountModel, search: string, group: string,
  status: AccountFilter, reason: AttentionReason | '') {
  const words = searchWords(search)
  const accountFilterCounts = { all: 0, active: 0, stopped: 0, attention: 0 }
  const reasonCounts = Object.fromEntries(Object.keys(attentionLabels).map(key => [key, 0])) as Record<AttentionReason, number>
  const shownAccounts = model.accounts.filter(account => {
    const meta = model.accountMeta.get(account.id)!
    const text = [account.name, account.note, account.group, names[account.browser], meta.proxy?.name, meta.effectiveIp].join(' ').toLowerCase()
    if ((group && account.group !== group) || !words.every(word => text.includes(word))) return false
    accountFilterCounts.all++
    accountFilterCounts[meta.isActive ? 'active' : 'stopped']++
    if (meta.needsAttention) accountFilterCounts.attention++
    for (const key of meta.reasons) reasonCounts[key]++
    if (status === 'active') return meta.isActive
    if (status === 'stopped') return !meta.isActive
    if (status === 'attention') return meta.needsAttention && (!reason || meta.reasons.includes(reason))
    return true
  })
  return { accountFilterCounts, reasonCounts, shownAccounts }
}

export function useAccountList(tab: Tab, model: AccountModel, workspace: WorkspaceState) {
  const { accounts, accountMeta, freshIds } = model
  const { busy, run } = workspace
  const embeddedId = workspace.data?.activeEmbedded
  const [batch, setBatch] = useState(false)
  const [selected, select] = useState<string[]>([])
  const [groupName, setGroupName] = useState('')
  const [menu, setMenu] = useState<{ id: string; x: number; y: number }>()
  const drag = useRef('')
  const [dropId, setDropId] = useState('')
  useEffect(() => {
    setMenu(undefined)
    setBatch(false)
    select([])
    setGroupName('')
    setDropId('')
    drag.current = ''
  }, [tab, embeddedId])
  const [search, setSearch] = useState('')
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all')
  const [accountSort, setAccountSort] = useState<AccountSort>('default')
  const [accountGroup, setAccountGroup] = useState('')
  const [attentionReason, setAttentionReason] = useState<AttentionReason | ''>('')
  const savedViews = workspace.data?.ui?.savedAccountViews ?? []
  const scope: AccountScope = { search: search.trim(), group: accountGroup, status: accountFilter,
    reason: accountFilter === 'attention' ? attentionReason : '', sort: accountSort }
  function clearSelection() {
    select([]); setGroupName(''); setDropId(''); drag.current = ''; setMenu(undefined)
  }
  function changeSearch(next: string) {
    if (searchWords(next).join(' ') !== searchWords(search).join(' ')) clearSelection()
    setSearch(next)
  }
  function changeGroup(next: string) {
    if (next !== accountGroup) clearSelection()
    setAccountGroup(next)
  }
  function changeReason(next: AttentionReason | '') {
    if (next !== attentionReason) clearSelection()
    setAttentionReason(next)
  }
  function applyScope(next: AccountScope) {
    clearSelection()
    setSearch(next.search); setAccountGroup(next.group); setAccountFilter(next.status)
    setAttentionReason(next.status === 'attention' ? next.reason : ''); setAccountSort(next.sort)
  }
  const groups = useMemo(() => [...new Set(accounts.flatMap(account => account.group ? [account.group] : []))].sort(), [accounts])
  function clearScope() {
    setSearch(''); setAccountGroup(''); setAttentionReason('')
  }
  function focusFilter(filter: AccountFilter) {
    if (searchWords(search).length || accountGroup || attentionReason || filter !== accountFilter) clearSelection()
    clearScope(); setAccountFilter(filter)
  }
  function chooseFilter(filter: AccountFilter) {
    if (attentionReason || filter !== accountFilter) clearSelection()
    setAttentionReason(''); setAccountFilter(filter)
  }
  const { accountFilterCounts, reasonCounts, shownAccounts } = useMemo(() => {
    const result = filterAccountList(model, search, accountGroup, accountFilter, attentionReason)
    const { shownAccounts } = result
    if (accountSort === 'active') {
      const rank = (account: Account) => account.embedded && !account.suspended ? 0 : account.running || account.embedded ? 1 : 2
      shownAccounts.sort((a, b) => rank(a) - rank(b))
    } else if (accountSort === 'quota') {
      const order = (a: Account) => freshIds.has(a.id) ? a.review?.quotaUsed ?? 999 : 999
      shownAccounts.sort((a, b) => order(a) - order(b))
    }
    if (accountSort !== 'default') {
      shownAccounts.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
    }
    return result
  }, [model, search, accountGroup, accountFilter, attentionReason, accountSort, freshIds])
  const chosen = useMemo(() => currentBatchSelection(shownAccounts.map(a => a.id), selected), [shownAccounts, selected])
  useEffect(() => {
    // A live account refresh can hide a row without changing any filter controls.
    // Drop those selections instead of letting them reappear later.
    if (chosen.length !== selected.length) select(chosen)
  }, [chosen, selected])
  const menuAccount = accounts.find(a => a.id === menu?.id)
  const manual = !search.trim() && !accountGroup && accountFilter === 'all' && accountSort === 'default' && !busy && !batch
  function moveAccount(id: string, target: string) {
    if (manual && id && target && id !== target) run('editAccounts', { action: 'move', ids: [id], target })
  }
  return {
    batch, setBatch, selected, select, groupName, setGroupName, menu, setMenu, drag, dropId, setDropId,
    search, setSearch: changeSearch, accountFilter, accountSort, setAccountSort, accountGroup, setAccountGroup: changeGroup,
    accountFilterCounts, reasonCounts, attentionReason, setAttentionReason: changeReason, focusFilter, chooseFilter,
    savedViews, scope, applyScope, groups, shownAccounts, chosen, menuAccount, manual, moveAccount,
  }
}

export type AccountList = ReturnType<typeof useAccountList>
