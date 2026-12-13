window.ANNPER_WORKSPACE_SAMPLE = {
  "platform": {"product":"annper Workspace","clientBuild":"1.4.0+build.218","apiVersion":"v1","currency":"GBP","signIn":"Signed in through your organization's identity provider"},
  "session": {"subject":"alex.smith","displayName":"Alex Smith","initials":"AS","locale":"en-GB","timeZone":"Europe/London"},
  "applications": [
    {
      "id": "ops",
      "name": "Operations Hub",
      "description": "Orders, customers, inventory and operational analytics",
      "defaultScreen": "orders",
      "allowPersonalMenus": true,
      "version": "2026.09.2",
      "roles": [
        {"id":"operations-reader","name":"Operations reader","active":true,"permissions":{"orders":{"read":true,"export":true,"print":true},"customers":{"read":true,"print":true},"inventory":{"read":true,"export":true},"regions":{"read":true},"associations":{"read":true},"sales":{"read":true,"export":true,"print":true}},"fieldPolicies":[{"screenId":"customers","fieldId":"creditLimit","read":false,"write":false}],"rowScopes":[{"dataClassId":"orders","field":"region","operator":"equals","context":"session.region"}]},
        {"id":"operations-editor","name":"Operations editor","active":true,"permissions":{"orders":{"read":true,"update":true,"insert":true,"delete":true,"export":true,"print":true},"customers":{"read":true,"update":true,"insert":true,"delete":true},"inventory":{"read":true,"update":true,"export":true},"repricing":{"execute":true},"regions":{"read":true},"associations":{"read":true,"update":true,"insert":true},"sales":{"read":true,"export":true,"print":true}},"fieldPolicies":[],"rowScopes":[{"dataClassId":"orders","field":"region","operator":"equals","context":"session.region"}]}
      ],
      "users": [{"subject":"alex.smith","displayName":"Alex Smith","email":"alex.smith@example.test","region":"EU","active":true,"default":true,"roles":["operations-editor"],"overrides":[]}],
      "nav": [
        {"id":"daily","label":"Daily work","items":[{"id":"nav-orders","label":"Order register","screenId":"orders","icon":"grid"},{"id":"nav-customers","label":"Customer records","screenId":"customers","icon":"user"},{"id":"nav-inventory","label":"Inventory by product","screenId":"inventory","icon":"table"}]},
        {"id":"tools","label":"Business tools","items":[{"id":"nav-repricing","label":"Repricing action","screenId":"repricing","icon":"action"},{"id":"nav-regions","label":"Regional hierarchy","screenId":"regions","icon":"tree"},{"id":"nav-associations","label":"Customer products","screenId":"associations","icon":"junction"}]},
        {"id":"insights","label":"Insights","items":[{"id":"nav-sales","label":"Sales performance","screenId":"sales","icon":"chart"}]}
      ]
    },
    {
      "id": "risk",
      "name": "Risk & Controls",
      "description": "Operational risk register and controlled limit checks",
      "defaultScreen": "risks",
      "allowPersonalMenus": true,
      "version": "2026.08.3",
      "roles": [
        {"id":"risk-reader","name":"Risk reader","active":true,"permissions":{"risks":{"read":true,"export":true,"print":true}},"fieldPolicies":[],"rowScopes":[]},
        {"id":"risk-manager","name":"Risk manager","active":true,"permissions":{"risks":{"read":true,"update":true,"insert":true,"export":true,"print":true},"limitCheck":{"execute":true}},"fieldPolicies":[],"rowScopes":[]}
      ],
      "users": [{"subject":"alex.smith","displayName":"Alex Smith","email":"alex.smith@example.test","region":"EU","active":true,"default":false,"roles":["risk-manager"],"overrides":[]}],
      "nav": [{"id":"monitor","label":"Monitoring","items":[{"id":"nav-risks","label":"Risk register","screenId":"risks","icon":"risk"},{"id":"nav-limits","label":"Run limit check","screenId":"limitCheck","icon":"action"}]}]
    }
  ],
  "screenDefinitions": {
    "orders": {
      "id": "orders",
      "app": "ops",
      "type": "grid",
      "caption": "Order register",
      "description": "Review, filter and maintain current customer orders.",
      "dataSource": "orders",
      "entity": "order",
      "keyField": "id",
      "autoRefresh": 30,
      "pageSize": 5,
      "capabilities": {"insert":true,"update":true,"delete":true,"refresh":true,"filter":true,"search":true,"export":true,"print":true,"personalize":true,"detach":true},
      "commands": ["New","Edit","Delete","Refresh","Filter","Search","GroupBy","Excel","Printer","Detach"],
      "fields": [
        {"id":"id","label":"Order","type":"text","key":true,"writable":false,"width":100,"role":"data"},
        {"id":"customer","label":"Customer","type":"lookup","lookup":"customers","required":true,"width":190,"role":"data"},
        {"id":"region","label":"Region","type":"select","valueList":"regions","required":true,"width":100,"role":"data"},
        {"id":"product","label":"Product","type":"select","lookup":"products","required":true,"width":180,"role":"data"},
        {"id":"orderDate","label":"Order date","type":"date","required":true,"width":120,"role":"data"},
        {"id":"amount","label":"Amount","type":"currency","required":true,"min":0,"width":120,"role":"data"},
        {"id":"status","label":"Status","type":"select","valueList":"order-status","required":true,"width":105,"tones":{"Confirmed":"positive","Pending":"caution","Cancelled":"critical"},"role":"data"},
        {"id":"owner","label":"Owner","type":"text","required":true,"maxLength":60,"width":130,"role":"data"},
        {"id":"updatedAt","label":"Updated","type":"datetime","writable":false,"width":150,"role":"data"}
      ],
      "elements": [{"id":"browseCustomers","type":"subscreen","after":"customer","label":"Customer records","caption":"Browse customer records","screen":"customers","returns":{"to":"customer","key":"id","display":"name"},"help":"Opens Customer records as a selector and returns the customer you choose."}],
      "criteria": [
        {"id":"filterText","label":"Contains","type":"text","operator":"contains","fields":"visible","help":"Matches the text shown in any visible column.","role":"criteria"},
        {"id":"filterStatus","label":"Status","type":"select","valueList":"order-status","operator":"equals","field":"status","role":"criteria"},
        {"id":"filterRegion","label":"Region","type":"select","valueList":"regions","operator":"equals","field":"region","role":"criteria"},
        {"id":"filterCustomer","label":"Customer","type":"lookup","lookup":"customers","operator":"equals","field":"customer","role":"criteria"},
        {"id":"orderedFrom","label":"Ordered on or after","type":"date","operator":"onOrAfter","field":"orderDate","role":"criteria"},
        {"id":"openOnly","label":"Hide cancelled orders","type":"boolean","operator":"notEquals","field":"status","value":"Cancelled","role":"criteria"},
        {"id":"dataScope","label":"Data scope","type":"hidden","operator":"serverScope","parameter":"session.dataScope","role":"criteria"}
      ],
      "summary": [
        {"label":"Visible orders","aggregate":"count","note":"total"},
        {"label":"Order value","aggregate":"sum","field":"amount","format":"currency","note":"Current filtered result"},
        {"label":"Pending","aggregate":"count","where":{"field":"status","in":["Pending"]},"note":"Awaiting confirmation"},
        {"label":"Confirmed rate","aggregate":"share","where":{"field":"status","in":["Confirmed"]},"note":"Of visible orders"}
      ],
      "report": {"title":"Order register","orientation":"landscape"}
    },
    "customers": {
      "id": "customers",
      "app": "ops",
      "type": "field",
      "caption": "Customer records",
      "description": "Maintain customer master data and service preferences.",
      "dataSource": "customers",
      "entity": "customer",
      "keyField": "id",
      "titleField": "name",
      "capabilities": {"insert":true,"update":true,"delete":true,"refresh":true,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
      "commands": ["Previous","Next","New","Save","Delete","Refresh","Detach"],
      "fields": [
        {"id":"id","label":"Customer ID","type":"text","writable":false,"role":"data"},
        {"id":"name","label":"Customer name","type":"text","required":true,"maxLength":80,"role":"data"},
        {"id":"segment","label":"Segment","type":"select","valueList":"segments","required":true,"role":"data"},
        {"id":"region","label":"Region","type":"select","valueList":"regions","required":true,"role":"data"},
        {"id":"email","label":"Email","type":"text","format":"email","required":true,"role":"data"},
        {"id":"phone","label":"Telephone","type":"text","role":"data"},
        {"id":"creditLimit","label":"Credit limit","type":"currency","required":true,"min":0,"role":"data"},
        {"id":"active","label":"Active customer","type":"boolean","role":"data"},
        {"id":"accountManager","label":"Account manager","type":"lookup","lookup":"employees","required":true,"role":"data"},
        {"id":"notes","label":"Service notes","type":"textarea","wide":true,"maxLength":400,"role":"data"}
      ],
      "elements": [{"id":"serviceGuidance","type":"label","before":"notes","text":"Service notes are shown to the service desk whenever this customer makes contact."}]
    },
    "inventory": {
      "id": "inventory",
      "app": "ops",
      "type": "masterDetail",
      "caption": "Inventory by product",
      "description": "Inspect warehouse stock for each product.",
      "masterSource": "products",
      "detailSource": "stock",
      "masterKey": "id",
      "detailKey": "id",
      "detailParameter": {"field":"productId","from":"id"},
      "entity": "stock location",
      "capabilities": {"insert":false,"update":true,"delete":false,"refresh":true,"filter":true,"search":false,"export":true,"print":false,"personalize":true,"detach":true},
      "commands": ["Previous","Next","Save","Refresh","Excel","Detach"],
      "masterFields": [{"id":"product","label":"Product","type":"lookup","lookup":"products","valueFrom":"id","role":"data"}],
      "detailFields": [
        {"id":"warehouse","label":"Warehouse","type":"text","writable":false,"role":"data"},
        {"id":"onHand","label":"On hand","type":"number","writable":false,"role":"data"},
        {"id":"reserved","label":"Reserved","type":"number","writable":false,"role":"data"},
        {"id":"available","label":"Available","type":"number","min":0,"integer":true,"computed":{"subtract":["onHand","reserved"]},"role":"data"},
        {"id":"reorderAt","label":"Reorder at","type":"number","writable":false,"role":"data"},
        {"id":"status","label":"Status","type":"text","writable":false,"computed":{"when":{"lte":["available","reorderAt"]},"then":"Reorder","else":"Healthy"},"tones":{"Reorder":"caution","Healthy":"positive"},"role":"data"}
      ],
      "summary": [{"label":"Total available","aggregate":"sum","field":"available","format":"number"}]
    },
    "repricing": {
      "id": "repricing",
      "app": "ops",
      "type": "action",
      "caption": "Repricing action",
      "description": "Apply a controlled price adjustment to a selected region.",
      "actionId": "apply-price-adjustment",
      "confirmation": "confirm",
      "changesData": true,
      "capabilities": {"insert":false,"update":false,"delete":false,"refresh":false,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
      "commands": ["Run","Detach"],
      "fields": [
        {"id":"region","label":"Region","type":"select","valueList":"regions","required":true,"role":"data"},
        {"id":"adjustment","label":"Adjustment percentage","type":"number","required":true,"min":-20,"max":20,"default":2.5,"step":0.1,"role":"data"},
        {"id":"effectiveDate","label":"Effective date","type":"date","required":true,"default":"2026-09-07","role":"data"},
        {"id":"reason","label":"Business reason","type":"textarea","required":true,"wide":true,"maxLength":300,"role":"data"}
      ],
      "elements": [{"id":"guidance","type":"label","before":"region","text":"The adjustment applies to every active product sold in the selected region from the effective date."},{"id":"run","type":"action","after":"reason","command":"Run"}]
    },
    "regions": {
      "id": "regions",
      "app": "ops",
      "type": "treeDetail",
      "caption": "Regional hierarchy",
      "description": "Browse the operational hierarchy and regional ownership.",
      "dataSource": "regions",
      "keyField": "id",
      "loading": "eager",
      "treeLabel": "Organization",
      "capabilities": {"insert":false,"update":false,"delete":false,"refresh":true,"filter":false,"search":false,"export":false,"print":false,"personalize":true,"detach":true},
      "commands": ["Refresh","Detach"],
      "fields": [
        {"id":"name","label":"Region","type":"text","role":"data"},
        {"id":"id","label":"Node ID","type":"text","role":"data"},
        {"id":"type","label":"Type","type":"text","role":"data"},
        {"id":"owner","label":"Owner","type":"text","role":"data"},
        {"id":"status","label":"Status","type":"text","tones":{"Active":"positive"},"role":"data"},
        {"id":"parent","label":"Parent","type":"text","computed":{"parent":"name"},"role":"data"},
        {"id":"childCount","label":"Child nodes","type":"number","computed":{"count":"children"},"role":"data"}
      ]
    },
    "associations": {
      "id": "associations",
      "app": "ops",
      "type": "junction",
      "caption": "Customer products",
      "description": "Manage the products available to each customer.",
      "dataSource": "customer-products",
      "ownerField": "customer",
      "memberField": "product",
      "entity": "product association",
      "capabilities": {"insert":true,"update":false,"delete":true,"refresh":true,"filter":true,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
      "commands": ["Save","Refresh","Detach"],
      "fields": [{"id":"customer","label":"Customer","type":"lookup","lookup":"customers","required":true,"role":"data"},{"id":"product","label":"Product","type":"lookup","lookup":"products","required":true,"role":"data"}]
    },
    "sales": {
      "id": "sales",
      "app": "ops",
      "type": "chart",
      "caption": "Sales performance",
      "description": "Compare actual and target sales by month.",
      "dataSource": "sales-summary",
      "keyField": "month",
      "capabilities": {"insert":false,"update":false,"delete":false,"refresh":true,"filter":true,"search":false,"export":true,"print":true,"personalize":true,"detach":true},
      "commands": ["Refresh","Excel","Detach"],
      "fields": [{"id":"month","label":"Month","type":"text","role":"data"},{"id":"actual","label":"Actual","type":"currency","role":"data"},{"id":"target","label":"Target","type":"currency","role":"data"}],
      "criteria": [{"id":"period","label":"Period","type":"select","valueList":"sales-period","operator":"lastRows","default":"all","role":"criteria"}],
      "chart": {"kind":"bar","title":"Actual against target","category":"month","series":[{"field":"actual","label":"Actual sales","mark":"solid"},{"field":"target","label":"Target","mark":"hatched"}],"compare":{"value":"actual","against":"target"}}
    },
    "risks": {
      "id": "risks",
      "app": "risk",
      "type": "grid",
      "caption": "Risk register",
      "description": "Review active operational risks and control ownership.",
      "dataSource": "risks",
      "entity": "risk",
      "keyField": "id",
      "pageSize": 10,
      "capabilities": {"insert":true,"update":true,"delete":false,"refresh":true,"filter":true,"search":true,"export":true,"print":true,"personalize":true,"detach":true},
      "commands": ["New","Edit","Delete","Refresh","Filter","Search","GroupBy","Excel","Printer","Detach"],
      "fields": [
        {"id":"id","label":"Risk","type":"text","writable":false,"key":true,"role":"data"},
        {"id":"title","label":"Risk title","type":"text","required":true,"maxLength":120,"role":"data"},
        {"id":"category","label":"Category","type":"select","valueList":"risk-category","required":true,"role":"data"},
        {"id":"rating","label":"Rating","type":"select","valueList":"risk-rating","required":true,"tones":{"Low":"positive","Medium":"caution","High":"critical","Critical":"critical"},"role":"data"},
        {"id":"owner","label":"Owner","type":"text","required":true,"maxLength":60,"role":"data"},
        {"id":"nextReview","label":"Next review","type":"date","required":true,"role":"data"},
        {"id":"status","label":"Status","type":"select","valueList":"risk-status","required":true,"tones":{"active":"caution","monitoring":"neutral","mitigated":"positive"},"role":"data"}
      ],
      "criteria": [
        {"id":"filterText","label":"Contains","type":"text","operator":"contains","fields":"visible","help":"Matches the text shown in any visible column.","role":"criteria"},
        {"id":"filterRating","label":"Rating","type":"select","valueList":"risk-rating","operator":"equals","field":"rating","role":"criteria"},
        {"id":"filterStatus","label":"Status","type":"select","valueList":"risk-status","operator":"equals","field":"status","role":"criteria"},
        {"id":"reviewBy","label":"Review due on or before","type":"date","operator":"onOrBefore","field":"nextReview","role":"criteria"}
      ],
      "summary": [
        {"label":"Visible risks","aggregate":"count","note":"total"},
        {"label":"High or critical","aggregate":"count","where":{"field":"rating","in":["High","Critical"]},"note":"Requires attention","tone":"critical"},
        {"label":"Monitoring","aggregate":"count","where":{"field":"status","in":["monitoring"]},"note":"Active oversight"},
        {"label":"Review due in 30 days","aggregate":"count","where":{"field":"nextReview","withinDays":30},"note":"From today"}
      ],
      "report": {"title":"Risk register","orientation":"portrait"}
    },
    "limitCheck": {
      "id": "limitCheck",
      "app": "risk",
      "type": "action",
      "caption": "Run limit check",
      "description": "Evaluate a position against a controlled limit rule.",
      "actionId": "run-limit-check",
      "confirmation": "none",
      "changesData": false,
      "capabilities": {"insert":false,"update":false,"delete":false,"refresh":false,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
      "commands": ["Run","Detach"],
      "fields": [
        {"id":"desk","label":"Desk","type":"select","valueList":"desks","required":true,"role":"data"},
        {"id":"position","label":"Position value","type":"currency","required":true,"min":0,"default":850000,"role":"data"},
        {"id":"jurisdiction","label":"Jurisdiction","type":"select","valueList":"jurisdictions","required":true,"role":"data"},
        {"id":"asOf","label":"As-of date","type":"date","required":true,"default":"2026-09-06","role":"data"}
      ],
      "elements": [{"id":"run","type":"action","after":"asOf","command":"Run"}]
    }
  },
  "valueLists": {
    "order-status": [{"value":"Pending","label":"Pending","active":true},{"value":"Confirmed","label":"Confirmed","active":true},{"value":"Cancelled","label":"Cancelled","active":true}],
    "segments": [{"value":"Enterprise","label":"Enterprise","active":true},{"value":"Mid-market","label":"Mid-market","active":true},{"value":"Small business","label":"Small business","active":true}],
    "risk-rating": [{"value":"Low","label":"Low","active":true},{"value":"Medium","label":"Medium","active":true},{"value":"High","label":"High","active":true},{"value":"Critical","label":"Critical","active":true}],
    "regions": [{"value":"UK","label":"United Kingdom","active":true},{"value":"EU","label":"European Union","active":true},{"value":"NA","label":"North America","active":true},{"value":"APAC","label":"Asia Pacific","active":true}],
    "desks": [{"value":"LON-RATES","label":"London Rates","active":true},{"value":"EMEA-CR","label":"EMEA Credit","active":true},{"value":"global-equities","label":"Global Equities","active":true}],
    "risk-category": [{"value":"operational","label":"Operational","active":true},{"value":"market","label":"Market","active":true},{"value":"credit","label":"Credit","active":true},{"value":"technology","label":"Technology","active":true}],
    "sales-period": [{"value":"all","label":"Year to date","active":true},{"value":"6","label":"Last 6 months","active":true},{"value":"3","label":"Last 3 months","active":true}],
    "risk-status": [{"value":"active","label":"Active","active":true},{"value":"monitoring","label":"Monitoring","active":true},{"value":"mitigated","label":"Mitigated","active":true}],
    "jurisdictions": [{"value":"united-kingdom","label":"United Kingdom","active":true},{"value":"european-union","label":"European Union","active":true},{"value":"united-states","label":"United States","active":true}]
  },
  "lookups": {
    "customers": {"dataSource":"customers","keyField":"id","displayField":"name","detailField":"segment","detailList":"segments"},
    "products": {"dataSource":"products","keyField":"id","displayField":"name","detailField":"category","activeField":"active"},
    "employees": {"dataSource":"employees","keyField":"id","displayField":"name","detailField":"team"}
  },
  "dataSources": {
    "orders": [
      {"id":"ORD-1042","customer":"CUS-001","region":"UK","product":"PRD-110","orderDate":"2026-09-01","amount":48250,"status":"Confirmed","owner":"Maya Chen","updatedAt":"2026-09-06T08:42:00Z","version":3},
      {"id":"ORD-1041","customer":"CUS-002","region":"EU","product":"PRD-100","orderDate":"2026-08-31","amount":31500,"status":"Pending","owner":"Alex Smith","updatedAt":"2026-09-06T07:18:00Z","version":1},
      {"id":"ORD-1040","customer":"CUS-003","region":"UK","product":"PRD-120","orderDate":"2026-08-30","amount":67800,"status":"Confirmed","owner":"Jay Patel","updatedAt":"2026-09-05T16:04:00Z","version":4},
      {"id":"ORD-1039","customer":"CUS-004","region":"NA","product":"PRD-110","orderDate":"2026-08-29","amount":22990,"status":"Cancelled","owner":"Sara Evans","updatedAt":"2026-09-05T14:27:00Z","version":2},
      {"id":"ORD-1038","customer":"CUS-005","region":"APAC","product":"PRD-100","orderDate":"2026-08-28","amount":91400,"status":"Confirmed","owner":"Maya Chen","updatedAt":"2026-09-05T11:03:00Z","version":5},
      {"id":"ORD-1037","customer":"CUS-006","region":"NA","product":"PRD-130","orderDate":"2026-08-27","amount":54400,"status":"Pending","owner":"Alex Smith","updatedAt":"2026-09-04T17:36:00Z","version":1},
      {"id":"ORD-1036","customer":"CUS-007","region":"EU","product":"PRD-120","orderDate":"2026-08-26","amount":73850,"status":"Confirmed","owner":"Jay Patel","updatedAt":"2026-09-04T12:11:00Z","version":3},
      {"id":"ORD-1035","customer":"CUS-001","region":"UK","product":"PRD-130","orderDate":"2026-08-25","amount":18750,"status":"Confirmed","owner":"Sara Evans","updatedAt":"2026-09-03T10:08:00Z","version":2}
    ],
    "customers": [
      {"id":"CUS-001","name":"Northstar Retail","segment":"Enterprise","region":"UK","email":"ops@northstar.example","phone":"+44 20 7946 0311","creditLimit":250000,"active":true,"accountManager":"EMP-101","notes":"Quarterly service review. Priority support enabled.","version":3},
      {"id":"CUS-002","name":"Alpine Systems","segment":"Mid-market","region":"EU","email":"orders@alpine.example","phone":"+49 30 5550 2810","creditLimit":125000,"active":true,"accountManager":"EMP-102","notes":"Requires EUR pricing on all formal quotations.","version":2},
      {"id":"CUS-003","name":"Harbour & Co","segment":"Enterprise","region":"UK","email":"service@harbour.example","phone":"+44 20 7000 8812","creditLimit":300000,"active":true,"accountManager":"EMP-103","notes":"Risk Monitor renewal due in Q4.","version":5},
      {"id":"CUS-004","name":"Lumen Partners","segment":"Small business","region":"NA","email":"hello@lumen.example","phone":"+1 212 555 0140","creditLimit":60000,"active":false,"accountManager":"EMP-104","notes":"Account paused at customer request.","version":4},
      {"id":"CUS-005","name":"Vertex Logistics","segment":"Enterprise","region":"APAC","email":"procurement@vertex.example","phone":"+65 6123 8801","creditLimit":400000,"active":true,"accountManager":"EMP-101","notes":"Regional rollout across three warehouses.","version":2},
      {"id":"CUS-006","name":"Meridian Health","segment":"Mid-market","region":"NA","email":"data@meridian.example","phone":"+1 617 555 0134","creditLimit":175000,"active":true,"accountManager":"EMP-102","notes":"Data retention addendum signed.","version":1},
      {"id":"CUS-007","name":"Cobalt Energy","segment":"Enterprise","region":"EU","email":"controls@cobalt.example","phone":"+33 1 80 20 11 40","creditLimit":350000,"active":true,"accountManager":"EMP-103","notes":"Monthly control report required.","version":3}
    ],
    "employees": [{"id":"EMP-101","name":"Maya Chen","team":"UK Operations"},{"id":"EMP-102","name":"Alex Smith","team":"European Operations"},{"id":"EMP-103","name":"Jay Patel","team":"Risk Services"},{"id":"EMP-104","name":"Sara Evans","team":"North America"}],
    "products": [
      {"id":"PRD-100","name":"Operations Core","category":"Platform","price":14500,"active":true},
      {"id":"PRD-110","name":"Insight Analytics","category":"Analytics","price":18750,"active":true},
      {"id":"PRD-120","name":"Risk Monitor","category":"Controls","price":22600,"active":true},
      {"id":"PRD-130","name":"Data Gateway","category":"Integration","price":9800,"active":true},
      {"id":"PRD-140","name":"Archive Connect","category":"Integration","price":6200,"active":false}
    ],
    "stock": [
      {"id":"STK-1","productId":"PRD-100","warehouse":"London","onHand":148,"reserved":33,"reorderAt":45,"version":1},
      {"id":"STK-2","productId":"PRD-100","warehouse":"Frankfurt","onHand":92,"reserved":18,"reorderAt":35,"version":1},
      {"id":"STK-3","productId":"PRD-100","warehouse":"Singapore","onHand":75,"reserved":22,"reorderAt":30,"version":1},
      {"id":"STK-4","productId":"PRD-110","warehouse":"London","onHand":61,"reserved":17,"reorderAt":25,"version":1},
      {"id":"STK-5","productId":"PRD-110","warehouse":"New York","onHand":83,"reserved":29,"reorderAt":30,"version":1},
      {"id":"STK-6","productId":"PRD-120","warehouse":"London","onHand":28,"reserved":19,"reorderAt":22,"version":1},
      {"id":"STK-7","productId":"PRD-120","warehouse":"Frankfurt","onHand":17,"reserved":12,"reorderAt":20,"version":1},
      {"id":"STK-8","productId":"PRD-130","warehouse":"Singapore","onHand":113,"reserved":24,"reorderAt":40,"version":1}
    ],
    "regions": [
      {
        "id": "global",
        "name": "Global Operations",
        "type": "Division",
        "owner": "Priya Raman",
        "status": "Active",
        "children": [
          {"id":"emea","name":"EMEA","type":"Region","owner":"Daniel Weber","status":"Active","children":[{"id":"uk","name":"United Kingdom","type":"Market","owner":"Maya Chen","status":"Active","children":[]},{"id":"eu","name":"European Union","type":"Market","owner":"Alex Smith","status":"Active","children":[]}]},
          {"id":"americas","name":"Americas","type":"Region","owner":"Sara Evans","status":"Active","children":[{"id":"na","name":"North America","type":"Market","owner":"Sara Evans","status":"Active","children":[]}]},
          {"id":"apac","name":"Asia Pacific","type":"Region","owner":"Ken Ito","status":"Active","children":[{"id":"sg","name":"Singapore","type":"Market","owner":"Ken Ito","status":"Active","children":[]}]}
        ]
      }
    ],
    "customer-products": [
      {"customer":"CUS-001","product":"PRD-100"},
      {"customer":"CUS-001","product":"PRD-110"},
      {"customer":"CUS-001","product":"PRD-130"},
      {"customer":"CUS-002","product":"PRD-100"},
      {"customer":"CUS-002","product":"PRD-120"},
      {"customer":"CUS-003","product":"PRD-100"},
      {"customer":"CUS-003","product":"PRD-120"},
      {"customer":"CUS-003","product":"PRD-130"},
      {"customer":"CUS-005","product":"PRD-100"},
      {"customer":"CUS-005","product":"PRD-110"},
      {"customer":"CUS-005","product":"PRD-120"},
      {"customer":"CUS-005","product":"PRD-130"}
    ],
    "sales-summary": [
      {"month":"Jan","actual":318000,"target":300000},
      {"month":"Feb","actual":284000,"target":310000},
      {"month":"Mar","actual":356000,"target":325000},
      {"month":"Apr","actual":329000,"target":335000},
      {"month":"May","actual":391000,"target":350000},
      {"month":"Jun","actual":374000,"target":365000},
      {"month":"Jul","actual":422000,"target":380000},
      {"month":"Aug","actual":408000,"target":395000},
      {"month":"Sep","actual":247000,"target":300000}
    ],
    "risks": [
      {"id":"RSK-021","title":"Manual pricing override","category":"operational","rating":"High","owner":"Maya Chen","nextReview":"2026-09-18","status":"active","version":2},
      {"id":"RSK-019","title":"Market data provider latency","category":"technology","rating":"Medium","owner":"Alex Smith","nextReview":"2026-09-24","status":"monitoring","version":4},
      {"id":"RSK-017","title":"Concentration in regional supplier","category":"credit","rating":"Critical","owner":"Jay Patel","nextReview":"2026-09-12","status":"active","version":3},
      {"id":"RSK-014","title":"Late reconciliation feed","category":"operational","rating":"Low","owner":"Sara Evans","nextReview":"2026-10-02","status":"mitigated","version":5}
    ]
  },
  "messages": [
    {"id":"MSG-301","type":"notification","severity":"warning","title":"Scheduled maintenance","text":"Reporting services will be unavailable on Sunday from 02:00 to 03:00 UTC.","sent":"2026-09-06T08:30:00Z","audience":"system","requiresAck":true,"read":false,"acknowledged":false},
    {"id":"MSG-300","type":"notification","severity":"information","title":"Application updated","text":"Operations Hub version 2026.09.2 is now active.","sent":"2026-09-06T07:42:00Z","audience":"application","application":"ops","requiresAck":false,"read":false,"acknowledged":false},
    {"id":"MSG-299","type":"notification","severity":"information","title":"Application updated","text":"Risk & Controls version 2026.08.3 is now active.","sent":"2026-08-21T09:15:00Z","audience":"application","application":"risk","requiresAck":false,"read":false,"acknowledged":false},
    {"id":"MSG-298","type":"notification","severity":"information","title":"Customer record updated","text":"Northstar Retail was updated by Maya Chen.","sent":"2026-09-05T15:10:00Z","audience":"role","requiresAck":false,"read":true,"acknowledged":false}
  ],
  "serverStandIn": {
    "keyAllocation": {"orders":{"prefix":"ORD-","digits":4,"next":1043},"customers":{"prefix":"CUS-","digits":3,"next":8},"risks":{"prefix":"RSK-","digits":3,"next":22}},
    "auditStamp": {"orders":"updatedAt"},
    "keys": {"customer-products":["customer","product"],"sales-summary":["month"]},
    "screenBySource": {"orders":"orders","customers":"customers","risks":"risks","stock":"inventory","customer-products":"associations"},
    "actions": {"apply-price-adjustment":{"result":"Adjustment scheduled"},"run-limit-check":{"limits":{"LON-RATES":1000000,"EMEA-CR":750000,"global-equities":1500000}}}
  }
};
