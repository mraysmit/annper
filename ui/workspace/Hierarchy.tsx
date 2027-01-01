import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from 'antd'
import { DownOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons'
import { regionRows, type RegionNode } from '../client/hub'
import type { RecordsProps } from './Records'
import './hierarchy.css'

export function Hierarchy({ screen, version, active, options, refreshId, reattach }: RecordsProps) {
  const [nodes, setNodes] = useState<RegionNode[]>()
  const [collapsed, collapse] = useState(new Set<string>())
  const [selection, select] = useState('')
  const [detail, show] = useState<RegionNode>()
  const [error, fail] = useState('')
  const [revision, refresh] = useState(0)
  const loaded = useRef(0)
  const refreshDetail = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  useEffect(() => { if (active) heading.current?.focus() }, [active])
  useEffect(() => {
    if (!active) return
    let live = true
    setNodes(undefined)
    show(undefined)
    fail('')
    const requested = revision + refreshId
    const force = loaded.current !== requested
    regionRows(version,undefined,force).then(data => {
      if (!live) return
      loaded.current = requested
      refreshDetail.current = force
      setNodes(data)
      select(old => data.some(node => node.id === old) ? old : data[0]?.id ?? '')
      collapse(old => new Set(data.filter(node => old.has(node.id)).map(node => node.id)))
    }).catch(() => { if (live) fail('Unable to load the regional hierarchy.') })
    return () => { live = false }
  }, [active, version, revision, refreshId])

  const current = nodes?.find(item => item.id === selection)
  useEffect(() => {
    if (!active || !current) return
    let live = true
    show(undefined)
    fail('')
    regionRows(version,current.id,refreshDetail.current).then(([item]) => {
      if (!live) return
      refreshDetail.current = false
      if (!item || item.version !== current.version || item.parentId !== current.parentId || item.region !== current.region)
        fail('This region changed. Refresh the hierarchy.')
      else show(item)
    }).catch(() => { if (live) fail('Unable to read this region. Refresh the hierarchy.') })
    return () => { live = false }
  }, [active,current,version])

  const children = new Map<string, RegionNode[]>()
  for (const item of nodes ?? []) {
    const group = children.get(item.parentId) ?? []
    group.push(item)
    children.set(item.parentId,group)
  }
  function toggle(node: RegionNode) {
    const next = new Set(collapsed)
    if (!next.delete(node.id)) {
      next.add(node.id)
      let item = current
      while (item?.parentId) {
        if (item.parentId === node.id) { select(node.id); break }
        const parent = item.parentId
        item = nodes?.find(entry => entry.id === parent)
      }
    }
    collapse(next)
  }
  function move(event: KeyboardEvent, node: RegionNode) {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const visible: RegionNode[] = []
    function visit(parent: string) {
      for (const child of children.get(parent) ?? []) {
        visible.push(child)
        if (!collapsed.has(child.id)) visit(child.id)
      }
    }
    visit('')
    const index = visible.indexOf(node)
    let target: string | undefined
    switch (event.key) {
      case 'Home': target = visible[0]?.id; break
      case 'End': target = visible.at(-1)?.id; break
      case 'ArrowUp': target = visible[index-1]?.id; break
      case 'ArrowDown': target = visible[index+1]?.id; break
      case 'ArrowLeft':
        if (children.has(node.id) && !collapsed.has(node.id)) toggle(node)
        else target = node.parentId
        break
      case 'ArrowRight':
        if (collapsed.has(node.id)) toggle(node)
        else target = children.get(node.id)?.[0]?.id
        break
      default: return
    }
    event.preventDefault()
    if (target) buttons.current.get(target)?.focus()
  }
  function branch(node: RegionNode): ReactNode {
    const nested = children.get(node.id)
    const open = !collapsed.has(node.id)
    return <li key={node.id}>
      <div className="tree-row">
        {nested && <Button type="text" className="tree-toggle" aria-expanded={open}
          aria-label={(open ? 'Collapse ' : 'Expand ') + node.name}
          icon={open ? <DownOutlined aria-hidden /> : <RightOutlined aria-hidden />} onClick={() => toggle(node)} />}
        <Button type="text" aria-pressed={selection === node.id} onClick={() => select(node.id)}
          ref={element => {
            if (element) buttons.current.set(node.id,element as HTMLButtonElement)
            else buttons.current.delete(node.id)
          }} onKeyDown={event => move(event,node)}>{node.name}</Button>
      </div>
      {nested && open && <ul>{nested.map(branch)}</ul>}
    </li>
  }
  return <div className="section">
    <div className="toolbar">
      <h3 ref={heading} tabIndex={-1}>{screen.title}</h3>
      {options.includes('Refresh') && <Button icon={<ReloadOutlined aria-hidden />} onClick={() => refresh(n => n+1)}>Refresh</Button>}
      {reattach ? <Button onClick={reattach}>Reattach</Button> : options.includes('Detach') &&
        <a target="_blank" rel="noopener noreferrer" href="/workspace/?screen=regions&detached=1">Detach</a>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!nodes ? !error && <p role="status">Loading regions…</p> : !nodes.length ? <p role="status">No regions found.</p> :
      <div className="formGrid hierarchy">
        <ul className="structure-tree" aria-label="Organization">{children.get('')?.map(branch)}</ul>
        {detail?.id === selection ? <dl className="detail" aria-label="Region details">{screen.fields.map(field =>
          <div key={field.id}><dt className="quiet">{field.label}</dt><dd>{detail[field.id as keyof RegionNode]}</dd></div>)}</dl>
          : !error && <p role="status">Loading region details…</p>}
      </div>}
  </div>
}
