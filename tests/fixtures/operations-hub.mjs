// B3 candidate data only. No production identities, credentials or executable rules.
export const catalogue = {
  version: 'ops-b3.1',
  group: 'business-operations',
  application: 'ops',
  owner: 'Mark Raysmith',
  locale: 'en-GB',
  currency: 'GBP',
  menu: { daily: ['orders', 'customers'] },
  screens: {
    orders: {
      name: 'Order register', type: 'grid', dataset: 'orders',
      commands: ['New', 'Edit', 'Save', 'Delete', 'Refresh', 'Filter', 'Search', 'GroupBy', 'Detach'],
      criteria: ['status', 'search_text', 'region', 'customer', 'from_date', 'hide_cancelled'],
      fields: {
        id: { type: 'key', generated: true },
        customer: { type: 'lookup', list: 'customers', browse: 'customers', required: true },
        region: { type: 'code', list: 'regions', required: true, defaultFrom: 'session.region' },
        product: { type: 'lookup', list: 'products', required: true },
        orderDate: { type: 'date', column: 'order_date', required: true },
        amount: { type: 'decimal', precision: 19, scale: 2, min: '0.00', required: true },
        status: { type: 'code', list: 'order-status', required: true, default: 'Draft' },
        owner: { type: 'text', required: true },
        updatedAt: { type: 'instant', column: 'updated_at', generated: true }
      }
    },
    customers: {
      name: 'Customer records', type: 'field', dataset: 'customers',
      commands: ['Previous', 'Next', 'New', 'Save', 'Delete', 'Refresh', 'Detach'],
      criteria: [],
      fields: {
        id: { type: 'key', generated: true },
        name: { type: 'text', required: true, maxLength: 80 },
        segment: { type: 'code', list: 'segments', required: true },
        region: { type: 'code', list: 'regions', required: true },
        email: { type: 'email', required: true },
        phone: { type: 'text' },
        creditLimit: { type: 'decimal', column: 'credit_limit', precision: 19, scale: 2, min: '0.00', required: true },
        active: { type: 'boolean', required: true, default: true },
        accountManager: { type: 'lookup', column: 'account_manager', list: 'employees', required: true },
        notes: { type: 'text', maxLength: 400 }
      }
    }
  },
  connection: 'ops-db',
  datasets: {
    orders: { view: 'orders-view', target: 'orders-table', key: 'id', version: 'version', cacheSeconds: 30 },
    customers: { procedure: 'customers-query', target: 'customers-table', key: 'id', version: 'version', cacheSeconds: 60 },
    products: { view: 'products-view', key: 'id', target: null, cacheSeconds: 300 },
    employees: { view: 'employees-view', key: 'id', target: null, cacheSeconds: 300 }
  },
  lists: {
    'order-status': ['Draft', 'Confirmed', 'Cancelled'],
    regions: ['EU', 'UK'],
    segments: ['Retail', 'Wholesale'],
    customers: { dataset: 'customers', key: 'id', display: 'name' },
    products: { dataset: 'products', key: 'id', display: 'name' },
    employees: { dataset: 'employees', key: 'id', display: 'name' }
  },
  roles: {
    editor: { read: ['orders', 'customers'], change: ['orders', 'customers'], hidden: [] },
    reader: { read: ['orders', 'customers'], change: [], hidden: ['customers.creditLimit'] }
  },
  reports: [], actions: [], helpers: [],
  messages: ['dialogNotice', 'terminateSession', 'invalidateDataset', 'refreshScreen', 'setPollingInterval', 'notification']
};

export const subjects = {
  east: { active: true, roles: ['editor'], region: 'EU' },
  west: { active: true, roles: ['editor'], region: 'EU' },
  visitor: { active: true, roles: ['reader'], region: 'UK' },
  observer: { active: true, roles: ['reader'], region: 'EU' },
  suspended: { active: false, roles: ['editor'], region: 'EU' },
  unassigned: { active: true, roles: [], region: 'UK' }
};

export const studio = {
  'admin-a': 'Platform administrator', 'admin-b': 'Platform administrator',
  maker: 'Configurator', checker: 'Approver', security: 'Security administrator',
  support: 'Support operator', registrar: 'Database owner'
};

export const isolation = { application: 'risk', subject: 'risk-only', revision: 'risk-fixture.1' };

export const records = {
  employees: [{ id: 'E1', name: 'Sam Vale' }, { id: 'E2', name: 'Lee Cove' }],
  products: [{ id: 'P1', name: 'Slate tile' }, { id: 'P2', name: 'Copper sheet' }],
  customers: [
    { id: 'C41', name: 'Harbour Mill', segment: 'Wholesale', region: 'EU', email: 'mill@example.test',
      phone: '0101', credit_limit: '6000.00', active: true, account_manager: 'E1', notes: null, version: 4 },
    { id: 'C42', name: 'Birch Works', segment: 'Retail', region: 'UK', email: 'birch@example.test',
      phone: null, credit_limit: '0.00', active: true, account_manager: 'E2', notes: 'Call first', version: 2 },
    { id: 'C43', name: 'Archive Mill', segment: 'Retail', region: 'EU', email: 'archive@example.test',
      phone: null, credit_limit: '0.00', active: false, account_manager: 'E1', notes: null, version: 1 }
  ],
  orders: [
    { id: 'O51', customer: 'C41', region: 'EU', product: 'P1', order_date: '2026-11-04', amount: '1420.05',
      status: 'Draft', owner: 'Receiving', version: 3, updated_at: '2026-11-04T12:00:00Z' },
    { id: 'O52', customer: 'C43', region: 'EU', product: 'P2', order_date: '2026-11-06', amount: '0.00',
      status: 'Confirmed', owner: 'Dispatch', version: 1, updated_at: '2026-11-06T08:00:00Z' },
    { id: 'O53', customer: 'C42', region: 'UK', product: 'P1', order_date: '2026-11-07', amount: '87.30',
      status: 'Confirmed', owner: 'Stores', version: 2, updated_at: '2026-11-07T14:15:00Z' },
    { id: 'O54', customer: 'C41', region: 'EU', product: 'P2', order_date: '2026-11-08', amount: '11.00',
      status: 'Cancelled', owner: 'Dispatch', version: 2, updated_at: '2026-11-08T18:00:00Z', deleted_at: '2026-11-09T00:00:00Z' }
  ]
};

// Expected results are literal observations for future provider/browser tests.
export const queries = [
  { subject: 'east', expected: ['O51', 'O52'] },
  { subject: 'east', status: 'Confirmed', expected: ['O52'] },
  { subject: 'east', region: 'UK', expected: [] },
  { subject: 'visitor', expected: ['O53'] },
  { subject: 'observer', expected: ['O51', 'O52'] }
];
export const conflicts = [
  { subject: 'east', id: 'C41', version: 4, patch: { phone: '0202' }, expected: 'committed' },
  { subject: 'west', id: 'C41', version: 4, patch: { credit_limit: '6600.00' }, expected: 'conflict' }
];
export const admission = [
  ['second business connection', 'AT-WDES-024'],
  ['dual-source write', 'AT-FR-DC-004'],
  ['validation helper', 'AT-WDES-004'],
  ['function helper', 'AT-WDES-004'],
  ['Simple Service', 'AT-WDES-004'],
  ['database helper', 'AT-WDES-004']
];

export const scenarios = {
  '01': ['AT-WDES-028'], '02': ['AT-WDES-004', 'AT-WDES-019'],
  '03': ['AT-WDES-007', 'AT-WDES-019'], '04': ['AT-WDES-022', 'AT-WDES-027'],
  '05': ['AT-WDES-022'], '06': ['AT-FR-ACC-002', 'AT-WDES-026'],
  '07': ['AT-FR-ACC-008', 'AT-WDES-023'], '08': ['AT-FR-ACC-005', 'AT-FR-ACC-010', 'AT-FR-ACC-012'],
  '09': ['AT-FR-ACC-011', 'AT-FR-DML-006'], '10': ['AT-FR-ACC-011'],
  '11': ['AT-WDES-020'], '12': ['AT-WDES-021'],
  '13': ['AT-FR-ACC-004', 'AT-NFR-UI-001', 'AT-NFR-ACC-001'],
  '14': ['AT-FR-ACC-018', 'AT-NFR-OBS-002']
};
