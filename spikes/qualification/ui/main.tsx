import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { AppstoreOutlined, ExperimentOutlined, FileTextOutlined, ToolOutlined } from '@ant-design/icons';
import { OrderEditor } from './OrderEditor';
import './style.css';

const orders = [
  { name: 'Order A', amount: '1250.00', orderDate: '2028-02-29' },
  { name: 'Order B', amount: '395.50', orderDate: '2028-03-01' },
];

function Workspace() {
  const [active, select] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <>
      <div role="tablist" aria-label="Order drafts">
        {orders.map(({ name }, i) => (
          <button key={name} id={'tab-' + i} role="tab" aria-selected={active === i}
            ref={node => { tabs.current[i] = node; }}
            tabIndex={active === i ? 0 : -1} aria-controls={'draft-' + i}
            onClick={() => select(i)}
            onKeyDown={event => {
              const keys: Record<string, number> = {
                ArrowRight: (i + 1) % orders.length,
                ArrowLeft: (i + orders.length - 1) % orders.length,
                Home: 0, End: orders.length - 1,
              };
              const next = keys[event.key];
              if (next === undefined) return;
              event.preventDefault();
              select(next);
              tabs.current[next]?.focus();
            }}>
            <FileTextOutlined aria-hidden />{name}
          </button>
        ))}
      </div>
      {orders.map(({ name, amount, orderDate }, i) => (
        <section key={name} role="tabpanel" id={'draft-' + i} aria-labelledby={'tab-' + i} hidden={active !== i}>
          <OrderEditor initial={{ amount, orderDate }} heading="Order details" />
        </section>
      ))}
    </>
  );
}

function App({ studio }: { studio: boolean }) {
  return (
    <ConfigProvider theme={{ token: {
      colorPrimary: '#006c63', colorError: '#ad3030', colorBorder: '#9cabb8',
      fontFamily: 'inherit', fontSize: 16, controlHeight: 44, borderRadius: 7,
    } }}>
      <header>
        <div className="bar">
          <div className="brand">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <path fill="#00766b" d="M1 28 12 4h8L9 28z"/>
              <path fill="#152f42" d="m17 16 4-9 10 21h-9z"/>
              <circle fill="#00a390" cx="15" cy="25" r="3"/>
            </svg>annper
          </div>
          <nav aria-label="Applications">
            <a href="/" aria-current={!studio ? 'page' : undefined}><AppstoreOutlined aria-hidden />Workspace</a>
            <a href="/studio.html" aria-current={studio ? 'page' : undefined}><ToolOutlined aria-hidden />Studio</a>
          </nav>
          <span className="trial"><ExperimentOutlined aria-hidden />Trial</span>
        </div>
      </header>
      <main>
        <div className="eyebrow">Operations Hub</div>
        <h1>{studio ? 'Order preview' : 'Order validation'}</h1>
        <p className="intro">{studio
          ? 'Test sample values in isolation. Nothing is saved or published.'
          : 'Check the amount and order date without saving changes.'}</p>
        {studio
          ? <OrderEditor initial={{ amount: '75.00', orderDate: '2028-03-12' }} heading="Sample values" />
          : <Workspace />}
      </main>
    </ConfigProvider>
  );
}

const root = document.getElementById('root')!;
createRoot(root).render(<App studio={root.dataset.view === 'Studio'} />);
