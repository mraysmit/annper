window.ANNPER_STUDIO_FIXTURES = {
  "deployment":{
    "environment":{"id":"uat","name":"UAT","kind":"nonproduction","schemaVersion":"4.0","compilerVersion":"2.0","apiVersion":"v1"},
    "platformStore":{"id":"platform-store","providerId":"engine-a","endpoint":"store-uat-01 / gd_platform","pool":20,"timeoutSeconds":15,"encrypted":true,"health":"Healthy"},
    "connections":{
      "ops-db":{"endpoint":"data-uat-01 / operations","pool":40,"timeoutSeconds":20,"encrypted":true,"health":"Healthy"},
      "analytics-db":{"endpoint":"data-uat-02 / analytics","pool":12,"timeoutSeconds":45,"encrypted":true,"health":"Healthy"},
      "risk-db":{"endpoint":"data-uat-03 / risk","pool":20,"timeoutSeconds":30,"encrypted":true,"health":"Degraded"}
    },
    "bootstrapAdministrators":["sam.okafor","elena.ruiz"],
    "activity":{"openScreens":14,"dirtyScreens":3,"queuedJobs":2,"runningJobs":1,"admittedTransactions":4,"unknownOperations":1,"retainedOutputs":6}
  },
  "operations":{
    "signIns":{
      "ops":{
        "alex.smith":{"lastLogin":"2026-09-06T07:58:00Z","lastLogout":"2026-09-05T17:31:00Z"},
        "maya.chen":{"lastLogin":"2026-09-06T08:40:00Z","lastLogout":"2026-09-05T18:02:00Z"},
        "jay.patel":{"lastLogin":"2026-09-04T10:15:00Z","lastLogout":"2026-09-04T10:52:00Z"},
        "sara.evans":{"lastLogin":"2026-09-05T14:20:00Z","lastLogout":"2026-09-05T15:05:00Z"},
        "daniel.weber":{"lastLogin":"2026-07-18T09:30:00Z","lastLogout":"2026-07-18T12:10:00Z"},
        "ken.ito":{"lastLogin":null,"lastLogout":null}
      },
      "risk":{
        "alex.smith":{"lastLogin":"2026-09-05T09:12:00Z","lastLogout":"2026-09-05T09:40:00Z"},
        "jay.patel":{"lastLogin":"2026-09-05T16:01:00Z","lastLogout":"2026-09-05T16:44:00Z"}
      }
    }
  },
  "administration":{
    "policyRevision":41,
    "signIns":{"jordan.lee":"2026-09-06T08:05:00Z","priya.raman":"2026-09-05T16:22:00Z","alex.morgan":"2026-09-05T15:48:00Z","dana.whitlock":"2026-09-05T13:10:00Z","sam.okafor":"2026-09-05T09:02:00Z","elena.ruiz":"2026-09-04T17:30:00Z","chris.doyle":"2026-09-03T11:45:00Z","nadia.hassan":"2026-09-04T14:05:00Z"},
    "administrators":[
      {
        "id":"adm-01",
        "subject":"jordan.lee",
        "name":"Jordan Lee",
        "email":"jordan.lee@example.test",
        "grants":[{"id":"grant-03","role":"configurator","state":"granted","proposedBy":"elena.ruiz","proposedAt":"2026-05-11T09:10:00Z","reason":"Leads configuration of the reference workspace","approvedBy":"sam.okafor","approvedAt":"2026-05-11T10:02:00Z","approvalReason":"Confirmed with the product owner"}]
      },
      {
        "id":"adm-02",
        "subject":"priya.raman",
        "name":"Priya Raman",
        "email":"priya.raman@example.test",
        "grants":[{"id":"grant-04","role":"approver-product","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-05-11T09:20:00Z","reason":"Product owner for Operations Hub","approvedBy":"elena.ruiz","approvedAt":"2026-05-11T11:15:00Z","approvalReason":"Named product approver"}]
      },
      {
        "id":"adm-03",
        "subject":"alex.morgan",
        "name":"Alex Morgan",
        "email":"alex.morgan@example.test",
        "grants":[{"id":"grant-05","role":"approver-security","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-05-11T09:25:00Z","reason":"Security reviewer for publications","approvedBy":"elena.ruiz","approvedAt":"2026-05-11T11:18:00Z","approvalReason":"Named security approver"},{"id":"grant-06","role":"security-administrator","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-05-11T09:27:00Z","reason":"Maintains application roles and application users","approvedBy":"elena.ruiz","approvedAt":"2026-05-11T11:20:00Z","approvalReason":"Agreed with the security owner"}]
      },
      {
        "id":"adm-04",
        "subject":"dana.whitlock",
        "name":"Dana Whitlock",
        "email":"dana.whitlock@example.test",
        "grants":[{"id":"grant-07","role":"approver-test","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-05-11T09:30:00Z","reason":"Test lead for acceptance evidence","approvedBy":"elena.ruiz","approvedAt":"2026-05-11T11:22:00Z","approvalReason":"Named test approver"}]
      },
      {"id":"adm-05","subject":"sam.okafor","name":"Sam Okafor","email":"sam.okafor@example.test","grants":[]},
      {
        "id":"adm-06",
        "subject":"elena.ruiz",
        "name":"Elena Ruiz",
        "email":"elena.ruiz@example.test",
        "grants":[{"id":"grant-02","role":"support-operator","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-05-06T14:00:00Z","reason":"Covers first-line support","approvedBy":"chris.doyle","approvedAt":"2026-05-06T15:40:00Z","approvalReason":"Support rota agreed"}]
      },
      {
        "id":"adm-07",
        "subject":"chris.doyle",
        "name":"Chris Doyle",
        "email":"chris.doyle@example.test",
        "grants":[{"id":"grant-01","role":"platform-administrator","state":"revoked","proposedBy":"sam.okafor","proposedAt":"2026-05-04T10:00:00Z","reason":"Third administrator during rollout","approvedBy":"elena.ruiz","approvedAt":"2026-05-04T10:45:00Z","approvalReason":"Needed for two-person approval cover","closedBy":"sam.okafor","closedAt":"2026-08-21T09:00:00Z","closedReason":"Moved to database ownership"},{"id":"grant-08","role":"database-owner","state":"granted","proposedBy":"elena.ruiz","proposedAt":"2026-08-20T13:05:00Z","reason":"Owns the connections and object catalogues","approvedBy":"sam.okafor","approvedAt":"2026-08-20T16:30:00Z","approvalReason":"Agreed with the data owner"},{"id":"grant-09","role":"integration-owner","state":"pending","proposedBy":"sam.okafor","proposedAt":"2026-09-05T09:04:00Z","reason":"Will own the extension registry once extension scope is approved"}]
      },
      {
        "id":"adm-08",
        "subject":"nadia.hassan",
        "name":"Nadia Hassan",
        "email":"nadia.hassan@example.test",
        "grants":[{"id":"grant-10","role":"approver-security","state":"granted","proposedBy":"sam.okafor","proposedAt":"2026-08-24T09:15:00Z","reason":"Second security reviewer, so that a change made by the security administrator has an independent checker","approvedBy":"elena.ruiz","approvedAt":"2026-08-24T11:40:00Z","approvalReason":"Agreed with the security owner"}]
      }
    ]
  },
  "providerCatalogue":[
    {"id":"engine-a","name":"Relational engine A","qualified":true},
    {"id":"engine-b","name":"Relational engine B","qualified":true},
    {"id":"engine-c","name":"Relational engine C","qualified":false}
  ],
  "objectCatalogue":{
    "ops-db":[{"key":"orders-view","kind":"view","identifier":"ops.orders_current"},{"key":"orders-table","kind":"table","identifier":"ops.orders"},{"key":"customers-query","kind":"procedure","identifier":"ops.get_customers"},{"key":"customers-table","kind":"table","identifier":"ops.customers"},{"key":"employees-view","kind":"view","identifier":"ops.employees_directory"},{"key":"products-view","kind":"view","identifier":"ops.products_catalogue"},{"key":"stock-by-product","kind":"procedure","identifier":"ops.get_stock_by_product"},{"key":"stock-table","kind":"table","identifier":"ops.stock"},{"key":"regions-view","kind":"view","identifier":"ops.regions_hierarchy"},{"key":"customer-products-view","kind":"view","identifier":"ops.customer_products_current"},{"key":"customer-products-table","kind":"table","identifier":"ops.customer_products"},{"key":"apply-price-adjustment","kind":"procedure","identifier":"ops.apply_price_adjustment"}],
    "analytics-db":[{"key":"sales-summary-view","kind":"view","identifier":"reporting.sales_summary"}],
    "risk-db":[{"key":"risk-register-view","kind":"view","identifier":"risk.register_current"},{"key":"risk-register-table","kind":"table","identifier":"risk.register"},{"key":"run-limit-check","kind":"procedure","identifier":"risk.run_limit_check"}]
  },
  "extensionRegistry":[
    {"id":"ext-customer-credit-check","contract":"field/record validation","owner":"Operations Product","version":"0.1","status":"Blocked","note":"No adapter contract is admitted until the extension scope decision (D-019) is approved."},
    {"id":"ext-export-watermark","contract":"report transformation","owner":"Risk Product","version":"0.1","status":"Blocked","note":"No adapter contract is admitted until the extension scope decision (D-019) is approved."}
  ],
  "warningRules":[
    {"id":"WR-01","code":"COMMAND_NEVER_SHOWN","text":"A defined command may stay hidden while its screen capability is off."},
    {"id":"WR-02","code":"UNUSED_ENTITY","text":"An entity not yet referenced may be published ahead of its consumers."},
    {"id":"WR-03","code":"COMMAND_UNREACHABLE","text":"A command no role is granted yet stays denied by default."},
    {"id":"WR-04","code":"SCREEN_UNREACHABLE","text":"A screen no role is granted yet stays denied by default."},
    {"id":"WR-05","code":"USER_CANNOT_START","text":"An application user entry may be published before the person holds a role; the person cannot start until one is given."},
    {"id":"WR-06","code":"NO_DEFAULT_USER","text":"An application may be published before any of its users is marked to open it first."}
  ],
  "tests":[
    {"id":"AT-ORD-001","application":"ops","name":"Order register: grid, edit and export","covers":["screens.orders","dataClasses.orders","reports.order-export"]},
    {"id":"AT-CUS-001","application":"ops","name":"Customer records: form and lookups","covers":["screens.customers","dataClasses.customers","dataClasses.employees"]},
    {"id":"AT-INV-001","application":"ops","name":"Inventory: master-detail and stock save","covers":["screens.inventory","dataClasses.products","dataClasses.stock"]},
    {"id":"AT-ACT-001","application":"ops","name":"Repricing action execution","covers":["screens.repricing","dataClasses.apply-price-adjustment"]},
    {"id":"AT-TRE-001","application":"ops","name":"Regional hierarchy: tree and detail","covers":["screens.regions","dataClasses.regions"]},
    {"id":"AT-JUN-001","application":"ops","name":"Customer products association","covers":["screens.associations","dataClasses.customer-products"]},
    {"id":"AT-CHT-001","application":"ops","name":"Sales performance: chart and data table","covers":["screens.sales","dataClasses.sales-summary","reports.sales-export"]},
    {"id":"AT-RSK-001","application":"risk","name":"Risk register grid","covers":["screens.risks","dataClasses.risks","reports.risk-export"]},
    {"id":"AT-LIM-001","application":"risk","name":"Run limit check action","covers":["screens.limitCheck","dataClasses.run-limit-check"]},
    {"id":"AT-SEC-OPS","application":"ops","name":"Application roles, application users, overrides and default deny","covers":["roles.operations-reader","roles.operations-editor","users.alex%2Esmith","users.maya%2Echen","users.jay%2Epatel","users.sara%2Eevans","users.daniel%2Eweber","users.ken%2Eito"]},
    {"id":"AT-NAV-OPS","application":"ops","name":"Navigation and default screen","covers":["navigation.ops","applications.ops"]},
    {"id":"AT-SEC-RSK","application":"risk","name":"Application roles, application users and default deny","covers":["roles.risk-reader","roles.risk-manager","users.alex%2Esmith","users.jay%2Epatel"]},
    {"id":"AT-NAV-RSK","application":"risk","name":"Navigation and default screen","covers":["navigation.risk","applications.risk"]}
  ],
  "datasets":{
    "orders":[
      {"id":"ORD-1042","customer":"CUS-001","region":"UK","product":"PRD-110","order_date":"2026-09-01","amount":48250,"status":"Confirmed","owner":"Maya Chen","updated_at":"2026-09-06T08:42:00Z","version":3},
      {"id":"ORD-1041","customer":"CUS-002","region":"EU","product":"PRD-100","order_date":"2026-08-31","amount":31500,"status":"Pending","owner":"Alex Smith","updated_at":"2026-09-06T07:18:00Z","version":1},
      {"id":"ORD-1040","customer":"CUS-003","region":"UK","product":"PRD-120","order_date":"2026-08-30","amount":67800,"status":"Confirmed","owner":"Jay Patel","updated_at":"2026-09-05T16:04:00Z","version":4},
      {"id":"ORD-1039","customer":"CUS-004","region":"NA","product":"PRD-110","order_date":"2026-08-29","amount":22990,"status":"Cancelled","owner":"Sara Evans","updated_at":"2026-09-05T14:27:00Z","version":2},
      {"id":"ORD-1038","customer":"CUS-005","region":"APAC","product":"PRD-100","order_date":"2026-08-28","amount":91400,"status":"Confirmed","owner":"Maya Chen","updated_at":"2026-09-05T11:03:00Z","version":5},
      {"id":"ORD-1037","customer":"CUS-006","region":"NA","product":"PRD-130","order_date":"2026-08-27","amount":54400,"status":"Pending","owner":"Alex Smith","updated_at":"2026-09-04T17:36:00Z","version":1},
      {"id":"ORD-1036","customer":"CUS-007","region":"EU","product":"PRD-120","order_date":"2026-08-26","amount":73850,"status":"Confirmed","owner":"Jay Patel","updated_at":"2026-09-04T12:11:00Z","version":3},
      {"id":"ORD-1035","customer":"CUS-001","region":"UK","product":"PRD-130","order_date":"2026-08-25","amount":18750,"status":"Confirmed","owner":"Sara Evans","updated_at":"2026-09-03T10:08:00Z","version":2}
    ],
    "customers":[
      {"id":"CUS-001","name":"Northstar Retail","segment":"Enterprise","region":"UK","email":"ops@northstar.example","phone":"+44 20 7946 0311","credit_limit":250000,"active":true,"account_manager":"EMP-101","notes":"Quarterly service review. Priority support enabled.","version":3},
      {"id":"CUS-002","name":"Alpine Systems","segment":"Mid-market","region":"EU","email":"orders@alpine.example","phone":"+49 30 5550 2810","credit_limit":125000,"active":true,"account_manager":"EMP-102","notes":"Requires EUR pricing on all formal quotations.","version":2},
      {"id":"CUS-003","name":"Harbour & Co","segment":"Enterprise","region":"UK","email":"service@harbour.example","phone":"+44 20 7000 8812","credit_limit":300000,"active":true,"account_manager":"EMP-103","notes":"Risk Monitor renewal due in Q4.","version":5},
      {"id":"CUS-004","name":"Lumen Partners","segment":"Small business","region":"NA","email":"hello@lumen.example","phone":"+1 212 555 0140","credit_limit":60000,"active":false,"account_manager":"EMP-104","notes":"Account paused at customer request.","version":4},
      {"id":"CUS-005","name":"Vertex Logistics","segment":"Enterprise","region":"APAC","email":"procurement@vertex.example","phone":"+65 6123 8801","credit_limit":400000,"active":true,"account_manager":"EMP-101","notes":"Regional rollout across three warehouses.","version":2},
      {"id":"CUS-006","name":"Meridian Health","segment":"Mid-market","region":"NA","email":"data@meridian.example","phone":"+1 617 555 0134","credit_limit":175000,"active":true,"account_manager":"EMP-102","notes":"Data retention addendum signed.","version":1},
      {"id":"CUS-007","name":"Cobalt Energy","segment":"Enterprise","region":"EU","email":"controls@cobalt.example","phone":"+33 1 80 20 11 40","credit_limit":350000,"active":true,"account_manager":"EMP-103","notes":"Monthly control report required.","version":3}
    ],
    "employees":[
      {"id":"EMP-101","name":"Maya Chen","team":"UK Operations"},
      {"id":"EMP-102","name":"Alex Smith","team":"European Operations"},
      {"id":"EMP-103","name":"Jay Patel","team":"Risk Services"},
      {"id":"EMP-104","name":"Sara Evans","team":"North America"}
    ],
    "products":[
      {"id":"PRD-100","name":"Operations Core","category":"Platform","price":14500,"active":true},
      {"id":"PRD-110","name":"Insight Analytics","category":"Analytics","price":18750,"active":true},
      {"id":"PRD-120","name":"Risk Monitor","category":"Controls","price":22600,"active":true},
      {"id":"PRD-130","name":"Data Gateway","category":"Integration","price":9800,"active":true},
      {"id":"PRD-140","name":"Archive Connect","category":"Integration","price":6200,"active":false}
    ],
    "stock":[
      {"id":"STK-1","product_id":"PRD-100","warehouse":"London","on_hand":148,"reserved":33,"available":115,"reorder_at":45,"status":"Healthy"},
      {"id":"STK-2","product_id":"PRD-100","warehouse":"Frankfurt","on_hand":92,"reserved":18,"available":74,"reorder_at":35,"status":"Healthy"},
      {"id":"STK-3","product_id":"PRD-100","warehouse":"Singapore","on_hand":75,"reserved":22,"available":53,"reorder_at":30,"status":"Healthy"},
      {"id":"STK-4","product_id":"PRD-110","warehouse":"London","on_hand":61,"reserved":17,"available":44,"reorder_at":25,"status":"Healthy"},
      {"id":"STK-5","product_id":"PRD-110","warehouse":"New York","on_hand":83,"reserved":29,"available":54,"reorder_at":30,"status":"Healthy"},
      {"id":"STK-6","product_id":"PRD-120","warehouse":"London","on_hand":28,"reserved":19,"available":9,"reorder_at":22,"status":"Reorder"},
      {"id":"STK-7","product_id":"PRD-120","warehouse":"Frankfurt","on_hand":17,"reserved":12,"available":5,"reorder_at":20,"status":"Reorder"},
      {"id":"STK-8","product_id":"PRD-130","warehouse":"Singapore","on_hand":113,"reserved":24,"available":89,"reorder_at":40,"status":"Healthy"}
    ],
    "regions":[
      {"id":"global","name":"Global Operations","type":"Division","owner":"Priya Raman","status":"Active","parent_id":"","parent":"","child_count":3},
      {"id":"emea","name":"EMEA","type":"Region","owner":"Daniel Weber","status":"Active","parent_id":"global","parent":"Global Operations","child_count":2},
      {"id":"uk","name":"United Kingdom","type":"Market","owner":"Maya Chen","status":"Active","parent_id":"emea","parent":"EMEA","child_count":0},
      {"id":"eu","name":"European Union","type":"Market","owner":"Alex Smith","status":"Active","parent_id":"emea","parent":"EMEA","child_count":0},
      {"id":"americas","name":"Americas","type":"Region","owner":"Sara Evans","status":"Active","parent_id":"global","parent":"Global Operations","child_count":1},
      {"id":"na","name":"North America","type":"Market","owner":"Sara Evans","status":"Active","parent_id":"americas","parent":"Americas","child_count":0},
      {"id":"apac","name":"Asia Pacific","type":"Region","owner":"Ken Ito","status":"Active","parent_id":"global","parent":"Global Operations","child_count":1},
      {"id":"sg","name":"Singapore","type":"Market","owner":"Ken Ito","status":"Active","parent_id":"apac","parent":"Asia Pacific","child_count":0}
    ],
    "customer-products":[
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
    "apply-price-adjustment":[
      {"execution_id":"ACT-20260907-01","affected_count":3,"status":"Committed"}
    ],
    "sales-summary":[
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
    "risks":[
      {"id":"RSK-021","title":"Manual pricing override","category":"operational","rating":"High","owner":"Maya Chen","next_review":"2026-09-18","status":"active","version":2},
      {"id":"RSK-019","title":"Market data provider latency","category":"technology","rating":"Medium","owner":"Alex Smith","next_review":"2026-09-24","status":"monitoring","version":4},
      {"id":"RSK-017","title":"Concentration in regional supplier","category":"credit","rating":"Critical","owner":"Jay Patel","next_review":"2026-09-12","status":"active","version":3},
      {"id":"RSK-014","title":"Late reconciliation feed","category":"operational","rating":"Low","owner":"Sara Evans","next_review":"2026-10-02","status":"mitigated","version":5}
    ],
    "run-limit-check":[
      {"check_id":"CHK-20260906-01","outcome":"Pass","limit":1000000,"variance":150000}
    ]
  }
};
