import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, LayoutGrid, PanelBottomClose, Pin, ExternalLink, Monitor, RotateCcw, Focus, Cpu, MemoryStick } from 'lucide-react'
import type { Snapshot, Mode } from './types'
import { request } from './bridge'

const modes = [
  ['eco', '节能', '尽快释放空闲后台页面，切回时可能重新加载。'],
  ['balanced', '均衡', '保留最近 1 个后台页面，闲置 30 秒尝试休眠，90 秒后释放。'],
  ['performance', '性能', '保留最近 5 个后台页面，闲置 3 分钟尝试休眠，15 分钟后释放。'],
] as const
type Stats = {
  memory: number; cpu: number | null; processes: number; previous: string[]; pinned: string[]
  screens: { id: string; area: number[]; primary: boolean }[]
}

export function Modes({ mode, change, busy }: { mode: Mode; change: (mode: Mode) => void; busy: boolean }) {
  return <section className="surface desk-card settings win-mode-panel">
    <h2>性能模式</h2>
    <div className="desk-actions">{modes.map(([id, label]) => <button key={id} disabled={busy}
      aria-pressed={mode === id} className={'button' + (mode === id ? ' primary' : '')}
      onClick={() => change(id)}>{label}</button>)}</div>
    <small>{modes.find(m => m[0] === mode)?.[2]}独立窗口、检测中的页面和已检测到草稿或生成任务的页面不参与自动回收。</small>
  </section>
}

export type WindowDraft = { screen: string; selection: string[]; combined: boolean; perRow: number }

export function moveWindowInDraft(ids: string[], id: string, step: -1 | 1) {
  const from = ids.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= ids.length) return ids
  const next = [...ids]
  ;[next[to], next[from]] = [next[from], next[to]]
  return next
}

export function Windows({ data, busy, run, change, draft, saveDraft }: { data: Snapshot; busy: boolean
  run: (command: string, payload: object) => void; change: (mode: Mode) => void
  draft?: WindowDraft; saveDraft: (next: WindowDraft) => void
}) {
  const [stats, update] = useState<Stats>()
  const [error, warn] = useState('')
  const plan = draft ?? { screen: '', selection: data.accounts.filter(a => a.floating).map(a => a.id), combined: true, perRow: 0 }
  const { screen, selection, combined, perRow } = plan
  const pick = (next: string) => saveDraft({ ...plan, screen: next })
  const select = (next: string[]) => saveDraft({ ...plan, selection: next, perRow: perRow <= next.length ? perRow : 0 })
  const combine = (next: boolean) => saveDraft({ ...plan, combined: next })
  const setPerRow = (next: number) => saveDraft({ ...plan, perRow: next })
  useEffect(() => {
    if (busy) return
    let stopped = false
    let timer = 0
    async function read() {
      try {
        if (!document.hidden) {
          const next = await request<Stats>('resources')
          if (!stopped) { update(next); warn('') }
        }
      } catch (e) { if (!stopped) warn((e as Error).message) }
      finally { if (!stopped) timer = window.setTimeout(read, 3000) }
    }
    void read()
    return () => { stopped = true; clearTimeout(timer) }
  }, [busy])
  const ids = selection.filter(id => data.accounts.some(a => a.id === id))
  const previous = data.accounts.filter(a => stats?.previous.includes(a.id))
  const displays = stats?.screens ?? []
  // Preserve an explicitly chosen display ID even when the display disconnects.
  const display = screen ? displays.find(s => s.id === screen) : displays.find(s => s.primary) ?? displays[0]
  const missingDisplay = Boolean(screen && !display)
  const displayStatus = stats && (!displays.length ? '没有可用显示器，请检查连接。' :
    missingDisplay ? '所选显示器已断开，请重新选择。' : '')
  const columns = perRow <= ids.length ? perRow : 0
  useEffect(() => {
    if (draft && (ids.length !== draft.selection.length || columns !== draft.perRow)) {
      saveDraft({ ...draft, selection: ids, perRow: columns })
    }
  }, [draft, ids, columns, saveDraft])
  const split = ids.length === 3 && !columns
  const cols = columns || Math.ceil(Math.sqrt(ids.length)) || 1
  const layout = ['自动排列','单窗口','左右分屏','左一右二','四宫格'][ids.length] || '自动排列'
  const size = data.ui?.windowSize ?? 'standard'
  const arrange = () => {
    if (!display || error || busy || !ids.length) return
    run('arrange', { ids, combined, screen: display.id, columns: columns || undefined })
  }
  const floating = data.accounts.filter(a=>a.floating).length
  const all = ids.length === data.accounts.length
  const clear = () => select([])
  return <>
    <section className="page-overview win-overview" aria-label="资源概览">
      <div className="overview-intro"><h2>实时资源</h2>
        <p>每 3 秒更新 · 工作集可能重复统计共享内存</p></div>
      <div className="overview-cells">
        <div><span><MemoryStick size={15}/>内存</span><strong>{stats?Math.round(stats.memory/1048576):'—'}{stats && <small> MB</small>}</strong></div>
        <div><span><Cpu size={15}/>CPU</span><strong>{stats?.cpu==null?'—':stats.cpu+'%'}</strong></div>
        <div><span>已弹出 / 休眠</span><strong>{floating} / {data.accounts.filter(a=>a.suspended).length}</strong></div>
        <div><span>进程</span><strong>{stats?.processes ?? '—'}</strong></div>
      </div>
    </section>
    <section className="surface win-manager">
      <div className="win-layout-studio">
      <div className="desk-line win-heading">
        <div><h2>窗口排列</h2></div>
        <label className="win-screen"><Monitor size={15}/>
          <select className="compact-select" aria-label="目标显示器" value={display?.id ?? screen}
            disabled={busy || !displays.length} onChange={e=>pick(e.target.value)}>
            {missingDisplay && <option value={screen} disabled>所选显示器已断开</option>}
            {!display && !screen && <option value="" disabled>{stats || error ? '暂无可用显示器' : '正在读取显示器…'}</option>}
            {displays.map((s,i)=><option key={s.id} value={s.id}>{s.primary?'主显示器':'显示器 '+(i+1)} · {s.area[2]} × {s.area[3]}</option>)}
          </select>
        </label>
      </div>
      <div className="win-layout-preview" aria-label="当前排列预览">
        <div className="win-preview-screen" aria-hidden="true">
          <div className="win-preview-dots"><i/><i/><i/></div>
          <div className="win-preview-cells" style={{gridTemplateColumns:'repeat('+Math.min(cols,12)+', minmax(0,1fr))'}}>
            {ids.slice(0,12).map((id,i)=><span key={id} style={{gridRow:split && !i?'span 2':undefined}}>{i+1}</span>)}
          </div>
        </div>
        <div><strong>{columns ? '每行 '+columns+' 个' : layout}</strong><small>{ids.length ? '已选 '+ids.length+' 个账号' : '勾选下方账号预览排列'}</small></div>
      </div>
      <div className="win-tools">
        <label className="win-layout" title="按勾选顺序排列，默认根据账号数量选择布局">
          {ids.length && ids.length<=12 ? <span className="win-grid" aria-hidden="true" style={{gridTemplateColumns:'repeat('+cols+',1fr)'}}>
            {ids.map((id,i)=><i key={id} style={{gridRow:split && !i?'span 2':undefined}} />)}
          </span> : <LayoutGrid size={16}/>}
          <select className="compact-select" aria-label="排列方式" value={columns} disabled={busy || ids.length<2}
            onChange={e=>setPerRow(Number(e.target.value))}>
            <option value={0}>{layout}</option>
            {ids.map((id,i)=><option key={id} value={i+1}>{ids.length===3 && i===2?'三列并排':'每行 '+(i+1)+' 个'}</option>)}
          </select>
        </label>
        <div className="win-size" role="group" aria-label="窗口尺寸" title="用于首次独立打开和应用排列">
          {([['compact','小巧'],['standard','标准'],['wide','宽松']] as const).map(([key,label])=>
            <button key={key} aria-pressed={size===key} disabled={busy}
              onClick={()=>run('saveUi',{windowSize:key})}>{label}</button>)}
        </div>
        {ids.length>1 && <label className="win-combine"><input type="checkbox" disabled={busy} checked={combined}
          onChange={e=>combine(e.target.checked)}/>合并窗口</label>}
        <button className="button primary" disabled={busy || !!error || !ids.length || !display} onClick={arrange}>
          应用排列{ids.length ? ' ('+ids.length+')' : ''}</button>
      </div>
      {error && <small className="win-error" role="alert">{error}</small>}
      {!error && displayStatus && <small className="win-error" role="status">{displayStatus}</small>}
      </div>
      <div className="win-bulk desk-line">
        <div className="desk-actions">
          <label><input type="checkbox" disabled={busy || !data.accounts.length} checked={all && !!ids.length}
            ref={el=>{if(el) el.indeterminate=!!ids.length && !all}}
            onChange={()=>all?clear():select(data.accounts.map(a=>a.id))}/>全选</label>
          {ids.length>0 && !all && <button disabled={busy} onClick={clear}>清空</button>}
        </div>
        <div className="desk-actions">
          {floating>0 && <button disabled={busy} title="本次运行保留网页与草稿，会继续占用内存"
            onClick={()=>run('collectWindows',{})}><PanelBottomClose size={15}/>全部收回</button>}
          {previous.length>0 && <button disabled={busy} title={'仅恢复窗口，不恢复草稿。'+previous.map(a=>a.name).join('、')}
            onClick={()=>run('arrange',{restore:true})}><RotateCcw size={14}/>恢复上次窗口</button>}
        </div>
      </div>
      {!data.accounts.length && <p className="hint">请先在「账号」添加账号。</p>}
      {data.accounts.map(a=>{
        const index=ids.indexOf(a.id)
        const pinned=stats?.pinned.includes(a.id)
        return <div className="win-row" data-chosen={index >= 0} key={a.id}>
          <label title={a.name}>
            <input type="checkbox" checked={index>=0} disabled={busy}
              onChange={e=>select(e.target.checked?[...ids,a.id]:ids.filter(id=>id!==a.id))}/>
            <span className="win-name">{a.avatar && a.avatar+' '}{a.name}</span>
            {index>=0 && <b title="排列顺序">{index+1}</b>}
            {a.group && <small className="win-group">{a.group}</small>}
          </label>
          <small className={'win-state'+(a.floating?' live':'')}>{a.combined?'组合窗口':a.floating?'独立窗口':a.suspended?'已休眠':a.embedded?'后台页面':'未打开'}</small>
          <div className="desk-actions">
            {index >= 0 && ids.length > 1 && <div className="win-order-actions" role="group" aria-label={'调整 ' + a.name + ' 的排列顺序'}>
              <button type="button" disabled={busy || index === 0} title="在预览中前移" aria-label={'前移 ' + a.name}
                onClick={() => select(moveWindowInDraft(ids, a.id, -1))}><ArrowUp size={14} /></button>
              <button type="button" disabled={busy || index === ids.length - 1} title="在预览中后移" aria-label={'后移 ' + a.name}
                onClick={() => select(moveWindowInDraft(ids, a.id, 1))}><ArrowDown size={14} /></button>
            </div>}
            {a.floating && <>
              <button disabled={busy || !stats} aria-pressed={!!pinned} title={(pinned?'取消置顶':'置顶窗口')+(a.combined?'（整组）':'')}
                aria-label={pinned?'取消置顶':'置顶窗口'} onClick={()=>run('pinWindow',{id:a.id,enabled:!pinned})}><Pin size={15}/></button>
              <button disabled={busy} onClick={()=>run('openEmbedded',{id:a.id})}>收回</button>
            </>}
            <button disabled={busy} onClick={()=>run('detach',{id:a.id})}>
              {a.floating?<><Focus size={15}/>定位窗口</>:<><ExternalLink size={15}/>独立打开</>}</button>
          </div>
        </div>
      })}
    </section>
    <Modes mode={data.ui?.performanceMode ?? 'balanced'} busy={busy} change={change} />
    <button className="button" disabled={busy || !data.accounts.some(a => a.embedded && !a.floating)} onClick={() => run('sleepOtherAccounts', {})}>休眠空闲后台页面</button>
  </>
}
