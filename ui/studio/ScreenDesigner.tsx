import { useLayoutEffect, useRef, useState } from 'react'
import { FormOutlined, TableOutlined } from '@ant-design/icons'
import type { Layout, PreviewTarget } from '../client/hub'
import { DraftPreview } from './DraftPreview'
import { moveTab } from '../components/interaction'
import './designer.css'

type Props = {
  layout: Layout
  screens: { id: string; options: Record<string, boolean> }[]
  editable: boolean
  preview: PreviewTarget | 'dirty' | undefined
  change: (edit: () => void) => void
}

export function ScreenDesigner({ layout, screens, editable, change, preview }: Props) {
  const [selected, select] = useState(layout.screens[0]?.id)
  const [pane, show] = useState('Edit')
  const [target, focus] = useState<{ name: string }>()
  const root = useRef<HTMLDivElement>(null)
  const screen = layout.screens.find(item => item.id === selected)
  const options = screens.find(item => item.id === selected)?.options
  useLayoutEffect(() => {
    if (!target) return
    const element = root.current?.querySelector<HTMLElement>('[data-focus="' + target.name + '"]')
    if (element?.matches(':disabled')) root.current?.querySelector<HTMLElement>('[data-focus="inspector"]')?.focus()
    else element?.focus()
  }, [target])
  if (!screen || !options) return <p>No screens available.</p>
  function inspect(id: string, name = 'title') {
    select(id)
    show('Edit')
    focus({ name })
  }
  return <div className="designer" ref={root}>
    <div className="tabs compactPanes" onKeyDown={moveTab}>
      {['List', 'Layout', 'Edit'].map(name => <button key={name} className="tab" aria-pressed={pane === name}
        onClick={() => { show(name); focus({ name: name === 'List' ? 'selected' : name === 'Edit' ? 'title' : 'layout' }) }}>
        {name === 'Layout' && preview ? 'Preview' : name}</button>)}
      <strong>{screen.title || screen.id}</strong>
    </div>
    <div className="designerGrid">
      <div className="detail" data-active={pane === 'List'}>
        <h3>Screen list</h3>
        <div>{layout.screens.map(item => <button key={item.id} className="screenChoice"
          data-focus={selected === item.id ? 'selected' : undefined} aria-pressed={selected === item.id}
          onClick={() => inspect(item.id)}>
          {item.type === 'grid' ? <TableOutlined aria-hidden /> : <FormOutlined aria-hidden />}
          <strong>{item.title || item.id}</strong>
        </button>)}</div>
      </div>
      <div className="detail" data-active={pane === 'Layout'}>
        <h3 tabIndex={-1} data-focus="layout">{screen.title || screen.id}</h3>
        {preview === 'dirty' ? <p role="status">Save the draft before previewing your changes.</p>
          : preview && <DraftPreview key={screen.id} target={preview} screen={screen} />}
        <div className="scroll" role="region" aria-label="Fields and lookups" tabIndex={0}>
          <table><thead><tr><th>Field</th><th>Type</th><th>Source</th><th>Required</th></tr></thead>
            <tbody>{screen.fields.map(field => <tr key={field.id}><td>
              <button className="sortButton" onClick={() => inspect(screen.id, 'field-' + field.id)}>
                {field.label || field.id}</button></td>
              <td>{field.type}</td><td>{field.list ?? '—'}</td><td>{field.required ? 'Yes' : 'No'}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="detail" data-active={pane === 'Edit'}>
        <h3 tabIndex={-1} data-focus="inspector">Screen properties</h3>
        <label>{screen.id === 'inventory' ? 'Inventory title' : screen.id === 'orders' ? 'Orders title' : 'Customers title'}<input data-focus="title" value={screen.title}
          onChange={e => change(() => { screen.title = e.target.value })} disabled={!editable} maxLength={80} /></label>
        <div className="fieldList">{Object.entries(options).map(([id, flag]) => <label key={id} className="check">
          <input type="checkbox" checked={flag} disabled={!editable}
            onChange={e => change(() => { options[id] = e.target.checked })} />{id}</label>)}</div>
        <h4>Field labels</h4>
        {screen.fields.map(field => <label key={field.id}>{field.id} label
          <input data-focus={'field-' + field.id} disabled={!editable} value={field.label}
            onChange={e => change(() => { field.label = e.target.value })} maxLength={80} /></label>)}
      </div>
    </div>
  </div>
}
