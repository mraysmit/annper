window.ANNPER_STUDIO_METADATA = {
  "configurations":{
    "ops":{
      "draft":{"id":"ver-2026-09-3","label":"Draft 2026.09.3","basedOn":"ver-2026-09-2","owner":"Jordan Lee","created":"2026-09-06T16:45:00Z","contributors":[]},
      "publicationRevision":8,
      "applications":[
        {"id":"ops","name":"Operations Hub","shortName":"OPS","group":"business-operations","description":"Orders, customers, inventory and operational analytics","active":true,"defaultScreen":"orders","navigationStyle":"Grouped","theme":"Indigo","owner":"Operations Product","options":{"showApplicationCaption":true,"rememberLastScreen":true,"allowPersonalMenus":true}}
      ],
      "navigation":{
        "ops":[
          {
            "id":"daily",
            "label":"Daily work",
            "sequence":10,
            "items":[{"id":"nav-orders","label":"Order register","screenId":"orders","icon":"grid","sequence":10},{"id":"nav-customers","label":"Customer records","screenId":"customers","icon":"user","sequence":20},{"id":"nav-inventory","label":"Inventory by product","screenId":"inventory","icon":"table","sequence":30}]
          },
          {
            "id":"tools",
            "label":"Business tools",
            "sequence":20,
            "items":[{"id":"nav-repricing","label":"Repricing action","screenId":"repricing","icon":"action","sequence":10},{"id":"nav-regions","label":"Regional hierarchy","screenId":"regions","icon":"tree","sequence":20},{"id":"nav-associations","label":"Customer products","screenId":"associations","icon":"junction","sequence":30}]
          },
          {
            "id":"insights",
            "label":"Insights",
            "sequence":30,
            "items":[{"id":"nav-sales","label":"Sales performance","screenId":"sales","icon":"chart","sequence":10}]
          }
        ]
      },
      "screens":[
        {
          "id":"orders",
          "appId":"ops",
          "caption":"Order register",
          "description":"Review, filter and maintain current customer orders.",
          "type":"grid",
          "dataClassId":"orders",
          "reportId":"order-export",
          "icon":"grid",
          "filterMode":"server",
          "popupMode":"tab",
          "autoRefresh":30,
          "capabilities":{"insert":true,"update":true,"delete":true,"refresh":true,"filter":true,"search":true,"export":true,"print":true,"personalize":true,"detach":true},
          "fields":[
            {"id":"id","caption":"Order","binding":"id","type":"text","role":"data","group":"columns","required":false,"visible":true,"editable":false,"sequence":10,"key":true,"width":100},
            {"id":"customer","caption":"Customer","binding":"customer","type":"lookup","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":20,"valueList":"customers","width":190},
            {"id":"region","caption":"Region","binding":"region","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":30,"valueList":"regions","width":100},
            {"id":"product","caption":"Product","binding":"product","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":40,"valueList":"products","width":180},
            {"id":"orderDate","caption":"Order date","binding":"order_date","type":"date","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":50,"width":120},
            {"id":"amount","caption":"Amount","binding":"amount","type":"currency","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":60,"min":0,"width":120,"format":"GBP,0.00"},
            {"id":"status","caption":"Status","binding":"status","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":70,"valueList":"order-status","width":105},
            {"id":"owner","caption":"Owner","binding":"owner","type":"text","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":80,"width":130},
            {"id":"updatedAt","caption":"Updated","binding":"updated_at","type":"datetime","role":"data","group":"columns","required":false,"visible":true,"editable":false,"sequence":90,"width":150},
            {"id":"browseCustomers","caption":"Browse customer records","binding":"customer","type":"subscreen","role":"data","group":"editor","required":false,"visible":true,"editable":true,"sequence":100,"targetScreen":"customers","help":"Opens Customer records as a selector and returns the customer you choose."},
            {"id":"filterText","caption":"Contains","binding":"search_text","type":"text","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":110,"help":"Matches the text shown in any visible column."},
            {"id":"filterStatus","caption":"Status","binding":"status","type":"select","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":120,"valueList":"order-status"},
            {"id":"filterRegion","caption":"Region","binding":"region","type":"select","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":130,"valueList":"regions"},
            {"id":"filterCustomer","caption":"Customer","binding":"customer","type":"lookup","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":140,"valueList":"customers"},
            {"id":"orderedFrom","caption":"Ordered on or after","binding":"order_date","type":"date","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":150},
            {"id":"openOnly","caption":"Hide cancelled orders","binding":"status","type":"boolean","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":160},
            {"id":"dataScope","caption":"Data scope","binding":"user_region","type":"hidden","role":"criteria","group":"criteria","required":false,"visible":false,"editable":false,"sequence":170}
          ],
          "commands":[
            {"key":"New","scope":"screen","labelKey":"command.New","label":"Add","iconKey":"add","policy":"orders.insert","capability":"insert","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":"Alt+N"},
            {"key":"Edit","scope":"selection","labelKey":"command.Edit","label":"Edit","iconKey":"edit","policy":"orders.update","capability":"update","enableWhen":"selection.single","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""},
            {"key":"Delete","scope":"selection","labelKey":"command.Delete","label":"Delete","iconKey":"delete","policy":"orders.delete","capability":"delete","enableWhen":"selection.any","confirmation":"confirm","execution":"change","concurrency":"single-flight","shortcut":""},
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"orders.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Filter","scope":"screen","labelKey":"command.Filter","label":"Filter","iconKey":"filter","policy":"orders.read","capability":"filter","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"reentrant","shortcut":""},
            {"key":"Search","scope":"screen","labelKey":"command.Search","label":"Search","iconKey":"search","policy":"orders.read","capability":"search","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"Ctrl+F"},
            {"key":"GroupBy","scope":"screen","labelKey":"command.GroupBy","label":"Customise view","iconKey":"columns","policy":"orders.read","capability":"personalize","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"reentrant","shortcut":""},
            {"key":"Excel","scope":"screen","labelKey":"command.Excel","label":"Export","iconKey":"export","policy":"orders.export","capability":"export","enableWhen":"screen.ready","confirmation":"none","execution":"export","concurrency":"queued","shortcut":""},
            {"key":"Printer","scope":"screen","labelKey":"command.Printer","label":"Print","iconKey":"print","policy":"orders.print","capability":"print","enableWhen":"screen.ready","confirmation":"none","execution":"report","concurrency":"queued","shortcut":"Ctrl+P"},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"orders.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"customers",
          "appId":"ops",
          "caption":"Customer records",
          "description":"Maintain customer master data and service preferences.",
          "type":"field",
          "dataClassId":"customers",
          "icon":"user",
          "filterMode":"none",
          "popupMode":"tab",
          "autoRefresh":0,
          "capabilities":{"insert":true,"update":true,"delete":true,"refresh":true,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
          "fields":[
            {"id":"id","caption":"Customer ID","binding":"id","type":"text","role":"data","group":"identity","required":false,"visible":true,"editable":false,"sequence":10,"key":true},
            {"id":"name","caption":"Customer name","binding":"name","type":"text","role":"data","group":"identity","required":true,"visible":true,"editable":true,"sequence":20},
            {"id":"segment","caption":"Segment","binding":"segment","type":"select","role":"data","group":"identity","required":true,"visible":true,"editable":true,"sequence":30,"valueList":"segments"},
            {"id":"region","caption":"Region","binding":"region","type":"select","role":"data","group":"identity","required":true,"visible":true,"editable":true,"sequence":40,"valueList":"regions"},
            {"id":"email","caption":"Email","binding":"email","type":"text","role":"data","group":"contact","required":true,"visible":true,"editable":true,"sequence":50,"format":"email"},
            {"id":"phone","caption":"Telephone","binding":"phone","type":"text","role":"data","group":"contact","required":false,"visible":true,"editable":true,"sequence":60},
            {"id":"creditLimit","caption":"Credit limit","binding":"credit_limit","type":"currency","role":"data","group":"account","required":true,"visible":true,"editable":true,"sequence":70,"min":0,"format":"GBP,0"},
            {"id":"active","caption":"Active customer","binding":"active","type":"boolean","role":"data","group":"account","required":false,"visible":true,"editable":true,"sequence":80},
            {"id":"accountManager","caption":"Account manager","binding":"account_manager","type":"lookup","role":"data","group":"account","required":true,"visible":true,"editable":true,"sequence":90,"valueList":"employees"},
            {"id":"notes","caption":"Service notes","binding":"notes","type":"textarea","role":"data","group":"notes","required":false,"visible":true,"editable":true,"sequence":100,"wide":true},
            {"id":"serviceGuidance","caption":"Service notes are shown to the service desk whenever this customer makes contact.","binding":"","type":"label","role":"data","group":"notes","required":false,"visible":true,"editable":false,"sequence":110}
          ],
          "commands":[
            {"key":"Previous","scope":"screen","labelKey":"command.Previous","label":"Previous record","iconKey":"previous","policy":"customers.read","capability":"","enableWhen":"record.hasPrevious","confirmation":"none","execution":"navigation","concurrency":"single-flight","shortcut":"Alt+Left"},
            {"key":"Next","scope":"screen","labelKey":"command.Next","label":"Next record","iconKey":"next","policy":"customers.read","capability":"","enableWhen":"record.hasNext","confirmation":"none","execution":"navigation","concurrency":"single-flight","shortcut":"Alt+Right"},
            {"key":"New","scope":"screen","labelKey":"command.New","label":"Add","iconKey":"add","policy":"customers.insert","capability":"insert","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":"Alt+N"},
            {"key":"Save","scope":"screen","labelKey":"command.Save","label":"Save","iconKey":"save","policy":"customers.update","capability":"update","enableWhen":"screen.dirty","confirmation":"none","execution":"change","concurrency":"single-flight","shortcut":"Ctrl+S"},
            {"key":"Delete","scope":"selection","labelKey":"command.Delete","label":"Delete","iconKey":"delete","policy":"customers.delete","capability":"delete","enableWhen":"selection.any","confirmation":"confirm","execution":"change","concurrency":"single-flight","shortcut":""},
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"customers.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"customers.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"inventory",
          "appId":"ops",
          "caption":"Inventory by product",
          "description":"Inspect warehouse stock for each product.",
          "type":"masterDetail",
          "dataClassId":"products",
          "detailDataClassId":"stock",
          "icon":"table",
          "filterMode":"server",
          "popupMode":"tab",
          "autoRefresh":0,
          "relation":{"masterField":"id","detailParameter":"product_id"},
          "capabilities":{"insert":false,"update":true,"delete":false,"refresh":true,"filter":true,"search":false,"export":true,"print":false,"personalize":true,"detach":true},
          "fields":[
            {"id":"product","caption":"Product","binding":"id","type":"lookup","role":"data","group":"master","required":false,"visible":true,"editable":false,"sequence":10,"valueList":"products"},
            {"id":"warehouse","caption":"Warehouse","binding":"warehouse","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":20},
            {"id":"onHand","caption":"On hand","binding":"on_hand","type":"number","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":30},
            {"id":"reserved","caption":"Reserved","binding":"reserved","type":"number","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":40},
            {"id":"available","caption":"Available","binding":"available","type":"number","role":"data","group":"detail","required":false,"visible":true,"editable":true,"sequence":50,"min":0},
            {"id":"reorderAt","caption":"Reorder at","binding":"reorder_at","type":"number","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":60},
            {"id":"status","caption":"Status","binding":"status","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":70}
          ],
          "commands":[
            {"key":"Previous","scope":"screen","labelKey":"command.Previous","label":"Previous record","iconKey":"previous","policy":"inventory.read","capability":"","enableWhen":"record.hasPrevious","confirmation":"none","execution":"navigation","concurrency":"single-flight","shortcut":"Alt+Left"},
            {"key":"Next","scope":"screen","labelKey":"command.Next","label":"Next record","iconKey":"next","policy":"inventory.read","capability":"","enableWhen":"record.hasNext","confirmation":"none","execution":"navigation","concurrency":"single-flight","shortcut":"Alt+Right"},
            {"key":"Save","scope":"screen","labelKey":"command.Save","label":"Save","iconKey":"save","policy":"inventory.update","capability":"update","enableWhen":"screen.dirty","confirmation":"none","execution":"change","concurrency":"single-flight","shortcut":"Ctrl+S"},
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"inventory.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Excel","scope":"screen","labelKey":"command.Excel","label":"Export","iconKey":"export","policy":"inventory.export","capability":"export","enableWhen":"screen.ready","confirmation":"none","execution":"export","concurrency":"queued","shortcut":""},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"inventory.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"repricing",
          "appId":"ops",
          "caption":"Repricing action",
          "description":"Apply a controlled price adjustment to a selected region.",
          "type":"action",
          "dataClassId":"apply-price-adjustment",
          "icon":"action",
          "filterMode":"none",
          "popupMode":"tab",
          "autoRefresh":0,
          "capabilities":{"insert":false,"update":false,"delete":false,"refresh":false,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
          "fields":[
            {"id":"region","caption":"Region","binding":"region","type":"select","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":10,"valueList":"regions"},
            {"id":"adjustment","caption":"Adjustment percentage","binding":"adjustment","type":"number","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":20,"min":-20,"max":20,"default":2.5},
            {"id":"effectiveDate","caption":"Effective date","binding":"effective_date","type":"date","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":30,"default":"2026-09-07"},
            {"id":"reason","caption":"Business reason","binding":"reason","type":"textarea","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":40,"wide":true},
            {"id":"guidance","caption":"The adjustment applies to every active product sold in the selected region from the effective date.","binding":"","type":"label","role":"data","group":"parameters","required":false,"visible":true,"editable":false,"sequence":50},
            {"id":"run","caption":"Run action","binding":"","type":"action","role":"data","group":"parameters","required":false,"visible":true,"editable":true,"sequence":60,"command":"Run"}
          ],
          "commands":[
            {"key":"Run","scope":"screen","labelKey":"command.Run","label":"Run action","iconKey":"run","policy":"repricing.execute","capability":"","enableWhen":"form.valid","confirmation":"confirm","execution":"action","concurrency":"single-flight","shortcut":""},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"repricing.execute","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"regions",
          "appId":"ops",
          "caption":"Regional hierarchy",
          "description":"Browse the operational hierarchy and regional ownership.",
          "type":"treeDetail",
          "dataClassId":"regions",
          "icon":"tree",
          "filterMode":"none",
          "popupMode":"tab",
          "autoRefresh":0,
          "tree":{"keyField":"id","parentField":"parent_id","labelField":"name","loading":"eager"},
          "capabilities":{"insert":false,"update":false,"delete":false,"refresh":true,"filter":false,"search":false,"export":false,"print":false,"personalize":true,"detach":true},
          "fields":[
            {"id":"name","caption":"Region","binding":"name","type":"text","role":"data","group":"tree","required":false,"visible":true,"editable":false,"sequence":10},
            {"id":"id","caption":"Node ID","binding":"id","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":20,"key":true},
            {"id":"type","caption":"Type","binding":"type","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":30},
            {"id":"owner","caption":"Owner","binding":"owner","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":40},
            {"id":"status","caption":"Status","binding":"status","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":50},
            {"id":"parent","caption":"Parent","binding":"parent","type":"text","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":60},
            {"id":"childCount","caption":"Child nodes","binding":"child_count","type":"number","role":"data","group":"detail","required":false,"visible":true,"editable":false,"sequence":70}
          ],
          "commands":[
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"regions.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"regions.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"associations",
          "appId":"ops",
          "caption":"Customer products",
          "description":"Manage the products available to each customer.",
          "type":"junction",
          "dataClassId":"customer-products",
          "icon":"junction",
          "filterMode":"local",
          "popupMode":"tab",
          "autoRefresh":0,
          "junction":{"ownerField":"customer","memberField":"product"},
          "capabilities":{"insert":true,"update":false,"delete":true,"refresh":true,"filter":true,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
          "fields":[
            {"id":"customer","caption":"Customer","binding":"customer","type":"lookup","role":"data","group":"owner","required":true,"visible":true,"editable":true,"sequence":10,"valueList":"customers"},
            {"id":"product","caption":"Product","binding":"product","type":"lookup","role":"data","group":"members","required":true,"visible":true,"editable":true,"sequence":20,"valueList":"products"}
          ],
          "commands":[
            {"key":"Save","scope":"screen","labelKey":"command.Save","label":"Save","iconKey":"save","policy":"associations.insert","capability":"insert","enableWhen":"screen.dirty","confirmation":"none","execution":"change","concurrency":"single-flight","shortcut":"Ctrl+S"},
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"associations.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"associations.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"sales",
          "appId":"ops",
          "caption":"Sales performance",
          "description":"Compare actual and target sales by month.",
          "type":"chart",
          "dataClassId":"sales-summary",
          "reportId":"sales-export",
          "icon":"chart",
          "filterMode":"server",
          "popupMode":"tab",
          "autoRefresh":0,
          "chart":{"kind":"bar","category":"month","series":["actual","target"]},
          "capabilities":{"insert":false,"update":false,"delete":false,"refresh":true,"filter":true,"search":false,"export":true,"print":true,"personalize":true,"detach":true},
          "fields":[
            {"id":"month","caption":"Month","binding":"month","type":"text","role":"data","group":"category","required":false,"visible":true,"editable":false,"sequence":10},
            {"id":"actual","caption":"Actual","binding":"actual","type":"currency","role":"data","group":"series","required":false,"visible":true,"editable":false,"sequence":20,"format":"GBP,0"},
            {"id":"target","caption":"Target","binding":"target","type":"currency","role":"data","group":"series","required":false,"visible":true,"editable":false,"sequence":30,"format":"GBP,0"},
            {"id":"period","caption":"Period","binding":"period","type":"select","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":40,"valueList":"sales-period","default":"all"}
          ],
          "commands":[
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"sales.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Excel","scope":"screen","labelKey":"command.Excel","label":"Export","iconKey":"export","policy":"sales.export","capability":"export","enableWhen":"screen.ready","confirmation":"none","execution":"export","concurrency":"queued","shortcut":""},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"sales.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        }
      ],
      "dataClasses":[
        {"id":"orders","name":"Orders","appId":"ops","kind":"query","connectionId":"ops-db","operation":"view","source":"orders-view","parameters":[{"name":"user_region","type":"string","source":"session.region","required":true},{"name":"status","type":"string","source":"request","required":false},{"name":"search_text","type":"string","source":"request","required":false}],"resultFields":[{"name":"id","type":"string"},{"name":"customer","type":"string"},{"name":"region","type":"string"},{"name":"product","type":"string"},{"name":"order_date","type":"date"},{"name":"amount","type":"decimal"},{"name":"status","type":"string"},{"name":"owner","type":"string"},{"name":"updated_at","type":"datetime"},{"name":"version","type":"integer"}],"uniqueKey":["id"],"timeoutSeconds":15,"pagingMode":"server","pageSize":50,"cacheMode":"cached","cacheSeconds":30,"cacheScope":["application","parameters","security-scope"],"cacheInvalidation":["on-write","expiry","on-publication"],"writeRouting":"single-target","writeConnectionId":"ops-db","updateTarget":"orders-table","insertable":true,"updateable":true,"deleteMode":"logical","logicalDeleteField":"deleted_at","generatedKey":"server-sequence","auditFields":["updated_at","updated_by"],"concurrencyField":"version"},
        {"id":"customers","name":"Customers","appId":"ops","kind":"query","connectionId":"ops-db","operation":"procedure","source":"customers-query","parameters":[],"resultFields":[{"name":"id","type":"string"},{"name":"name","type":"string"},{"name":"segment","type":"string"},{"name":"region","type":"string"},{"name":"email","type":"string"},{"name":"phone","type":"string"},{"name":"credit_limit","type":"decimal"},{"name":"active","type":"boolean"},{"name":"account_manager","type":"string"},{"name":"notes","type":"string"},{"name":"version","type":"integer"}],"uniqueKey":["id"],"timeoutSeconds":15,"pagingMode":"server","pageSize":50,"cacheMode":"cached","cacheSeconds":60,"cacheScope":["application"],"cacheInvalidation":["on-write","expiry","on-publication"],"writeRouting":"single-target","writeConnectionId":"ops-db","updateTarget":"customers-table","insertable":true,"updateable":true,"deleteMode":"logical","logicalDeleteField":"deleted_at","generatedKey":"server-sequence","auditFields":["updated_at","updated_by"],"concurrencyField":"version"},
        {"id":"employees","name":"Employees","appId":"ops","kind":"query","connectionId":"ops-db","operation":"view","source":"employees-view","parameters":[],"resultFields":[{"name":"id","type":"string"},{"name":"name","type":"string"},{"name":"team","type":"string"}],"uniqueKey":["id"],"timeoutSeconds":10,"pagingMode":"server","pageSize":50,"cacheMode":"cached","cacheSeconds":300,"cacheScope":["application"],"cacheInvalidation":["expiry","on-publication"],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""},
        {"id":"products","name":"Products","appId":"ops","kind":"query","connectionId":"ops-db","operation":"view","source":"products-view","parameters":[],"resultFields":[{"name":"id","type":"string"},{"name":"name","type":"string"},{"name":"category","type":"string"},{"name":"price","type":"decimal"},{"name":"active","type":"boolean"}],"uniqueKey":["id"],"timeoutSeconds":10,"pagingMode":"server","pageSize":50,"cacheMode":"cached","cacheSeconds":300,"cacheScope":["application"],"cacheInvalidation":["expiry","on-publication"],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""},
        {"id":"stock","name":"Warehouse stock","appId":"ops","kind":"query","connectionId":"ops-db","operation":"procedure","source":"stock-by-product","parameters":[{"name":"product_id","type":"string","source":"master.id","required":true}],"resultFields":[{"name":"id","type":"string"},{"name":"product_id","type":"string"},{"name":"warehouse","type":"string"},{"name":"on_hand","type":"integer"},{"name":"reserved","type":"integer"},{"name":"available","type":"integer"},{"name":"reorder_at","type":"integer"},{"name":"status","type":"string"}],"uniqueKey":["id"],"timeoutSeconds":15,"pagingMode":"none","pageSize":0,"cacheMode":"always-refresh","cacheSeconds":0,"cacheScope":[],"cacheInvalidation":[],"writeRouting":"single-target","writeConnectionId":"ops-db","updateTarget":"stock-table","insertable":false,"updateable":true,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":["updated_at","updated_by"],"concurrencyField":""},
        {"id":"regions","name":"Regional hierarchy","appId":"ops","kind":"query","connectionId":"ops-db","operation":"view","source":"regions-view","parameters":[],"resultFields":[{"name":"id","type":"string"},{"name":"name","type":"string"},{"name":"type","type":"string"},{"name":"owner","type":"string"},{"name":"status","type":"string"},{"name":"parent_id","type":"string"},{"name":"parent","type":"string"},{"name":"child_count","type":"integer"}],"uniqueKey":["id"],"timeoutSeconds":15,"pagingMode":"none","pageSize":0,"cacheMode":"cached","cacheSeconds":300,"cacheScope":["application"],"cacheInvalidation":["expiry","on-publication"],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""},
        {"id":"customer-products","name":"Customer products","appId":"ops","kind":"query","connectionId":"ops-db","operation":"view","source":"customer-products-view","parameters":[],"resultFields":[{"name":"customer","type":"string"},{"name":"product","type":"string"}],"uniqueKey":["customer","product"],"timeoutSeconds":15,"pagingMode":"none","pageSize":0,"cacheMode":"always-refresh","cacheSeconds":0,"cacheScope":[],"cacheInvalidation":[],"writeRouting":"single-target","writeConnectionId":"ops-db","updateTarget":"customer-products-table","insertable":true,"updateable":true,"deleteMode":"physical","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""},
        {"id":"apply-price-adjustment","name":"Apply price adjustment","appId":"ops","kind":"action","connectionId":"ops-db","operation":"procedure","source":"apply-price-adjustment","parameters":[{"name":"region","type":"string","source":"request","required":true},{"name":"adjustment","type":"decimal","source":"request","required":true},{"name":"effective_date","type":"date","source":"request","required":true},{"name":"reason","type":"string","source":"request","required":true},{"name":"user_id","type":"string","source":"session.userId","required":true}],"resultFields":[{"name":"execution_id","type":"string"},{"name":"affected_count","type":"integer"},{"name":"status","type":"string"}],"uniqueKey":[],"timeoutSeconds":60,"pagingMode":"none","pageSize":0,"cacheMode":"always-refresh","cacheSeconds":0,"cacheScope":[],"cacheInvalidation":[],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""},
        {"id":"sales-summary","name":"Sales summary","appId":"ops","kind":"query","connectionId":"analytics-db","operation":"view","source":"sales-summary-view","parameters":[{"name":"period","type":"string","source":"request","required":false},{"name":"year","type":"integer","source":"request","required":true}],"resultFields":[{"name":"month","type":"string"},{"name":"actual","type":"decimal"},{"name":"target","type":"decimal"}],"uniqueKey":["month"],"timeoutSeconds":30,"pagingMode":"none","pageSize":0,"cacheMode":"cached","cacheSeconds":900,"cacheScope":["application","parameters"],"cacheInvalidation":["expiry","on-publication"],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""}
      ],
      "connections":[
        {"id":"ops-db","name":"Operations data","providerId":"engine-a","secretRef":"secret://annper/connections/ops-db","active":true},
        {"id":"analytics-db","name":"Analytics data","providerId":"engine-b","secretRef":"secret://annper/connections/analytics-db","active":true}
      ],
      "valueLists":[
        {"id":"order-status","name":"Order status","mode":"static","values":[{"value":"Pending","label":"Pending","active":true},{"value":"Confirmed","label":"Confirmed","active":true},{"value":"Cancelled","label":"Cancelled","active":true}]},
        {"id":"segments","name":"Customer segments","mode":"static","values":[{"value":"Enterprise","label":"Enterprise","active":true},{"value":"Mid-market","label":"Mid-market","active":true},{"value":"Small business","label":"Small business","active":true}]},
        {"id":"regions","name":"Regions","mode":"static","values":[{"value":"UK","label":"United Kingdom","active":true},{"value":"EU","label":"European Union","active":true},{"value":"NA","label":"North America","active":true},{"value":"APAC","label":"Asia Pacific","active":true}]},
        {"id":"sales-period","name":"Sales period","mode":"static","values":[{"value":"all","label":"Year to date","active":true},{"value":"6","label":"Last 6 months","active":true},{"value":"3","label":"Last 3 months","active":true}]},
        {"id":"customers","name":"Customer lookup","mode":"dataClass","dataClassId":"customers","keyField":"id","displayField":"name"},
        {"id":"products","name":"Product lookup","mode":"dataClass","dataClassId":"products","keyField":"id","displayField":"name"},
        {"id":"employees","name":"Employee lookup","mode":"dataClass","dataClassId":"employees","keyField":"id","displayField":"name"}
      ],
      "reports":[
        {"id":"order-export","name":"Order register export","appId":"ops","type":"tabular","dataClassId":"orders","title":"Order register","outputs":["xlsx","csv","pdf"],"orientation":"landscape","locale":"en-GB","maxRows":50000,"retentionDays":30,"parameters":["status"],"groupBy":[],"aggregates":[{"field":"amount","function":"sum"}],"columns":[{"field":"id","caption":"Order","format":""},{"field":"customer","caption":"Customer","format":""},{"field":"amount","caption":"Amount","format":"GBP,0.00"},{"field":"status","caption":"Status","format":""}]},
        {"id":"sales-export","name":"Sales performance report","appId":"ops","type":"chart-and-table","dataClassId":"sales-summary","title":"Sales performance","outputs":["xlsx","pdf"],"orientation":"landscape","locale":"en-GB","maxRows":1000,"retentionDays":30,"parameters":["year"],"groupBy":[],"aggregates":[{"field":"actual","function":"sum"},{"field":"target","function":"sum"}],"columns":[{"field":"month","caption":"Month","format":""},{"field":"actual","caption":"Actual","format":"GBP,0"},{"field":"target","caption":"Target","format":"GBP,0"}]}
      ],
      "roles":[
        {"id":"operations-reader","name":"Operations reader","active":true,"permissions":{"orders":{"read":true,"export":true,"print":true},"customers":{"read":true,"print":true},"inventory":{"read":true,"export":true},"regions":{"read":true},"associations":{"read":true},"sales":{"read":true,"export":true,"print":true}},"fieldPolicies":[{"screenId":"customers","fieldId":"creditLimit","read":false,"write":false}],"rowScopes":[{"dataClassId":"orders","field":"region","operator":"equals","context":"session.region"}]},
        {"id":"operations-editor","name":"Operations editor","active":true,"permissions":{"orders":{"read":true,"update":true,"insert":true,"delete":true,"export":true,"print":true},"customers":{"read":true,"update":true,"insert":true,"delete":true},"inventory":{"read":true,"update":true,"export":true},"repricing":{"execute":true},"regions":{"read":true},"associations":{"read":true,"update":true,"insert":true},"sales":{"read":true,"export":true,"print":true}},"fieldPolicies":[],"rowScopes":[{"dataClassId":"orders","field":"region","operator":"equals","context":"session.region"}]}
      ],
      "users":[
        {"subject":"alex.smith","displayName":"Alex Smith","email":"alex.smith@example.test","region":"EU","active":true,"default":true,"roles":["operations-editor"],"overrides":[]},
        {"subject":"maya.chen","displayName":"Maya Chen","email":"maya.chen@example.test","region":"UK","active":true,"default":true,"roles":["operations-editor"],"overrides":[]},
        {"subject":"jay.patel","displayName":"Jay Patel","email":"jay.patel@example.test","region":"UK","active":true,"default":false,"roles":["operations-reader"],"overrides":[]},
        {"subject":"sara.evans","displayName":"Sara Evans","email":"sara.evans@example.test","region":"NA","active":true,"default":true,"roles":["operations-editor"],"overrides":[{"screenId":"customers","permissions":{"read":true},"reason":"Read-only access during secondment"}]},
        {"subject":"daniel.weber","displayName":"Daniel Weber","email":"daniel.weber@example.test","region":"EU","active":false,"default":true,"roles":["operations-reader"],"overrides":[]},
        {"subject":"ken.ito","displayName":"Ken Ito","email":"ken.ito@example.test","region":"APAC","active":true,"default":true,"roles":[],"overrides":[]}
      ],
      "releases":[
        {
          "id":"ver-2026-09-2",
          "label":"2026.09.2",
          "status":"Published",
          "author":"Jordan Lee",
          "date":"2026-09-06T16:30:00Z",
          "summary":"Order export, amounts in pence and a cover override",
          "changesFromNext":[]
        },
        {
          "id":"ver-2026-09-1",
          "label":"2026.09.1",
          "status":"Superseded",
          "author":"Priya Raman",
          "date":"2026-09-05T16:40:00Z",
          "summary":"September application baseline",
          "changesFromNext":[{"op":"set","path":"screens.orders.fields.amount","prop":"format","value":"GBP,0"},{"op":"remove","path":"screens.orders.commands.Excel"},{"op":"set","path":"users.sara%2Eevans","prop":"overrides","value":[]}]
        },
        {
          "id":"ver-2026-08-4",
          "label":"2026.08.4",
          "status":"Superseded",
          "author":"Alex Morgan",
          "date":"2026-08-29T12:05:00Z",
          "summary":"Inventory refresh and sales chart",
          "changesFromNext":[{"op":"set","path":"screens.inventory","prop":"autoRefresh","value":60}]
        }
      ]
    },
    "risk":{
      "draft":{"id":"ver-2026-08-4","label":"Draft 2026.08.4","basedOn":"ver-2026-08-3","owner":"Jordan Lee","created":"2026-08-28T16:15:00Z","contributors":[]},
      "publicationRevision":5,
      "applications":[
        {"id":"risk","name":"Risk & Controls","shortName":"RISK","group":"risk-and-control","description":"Operational risk register and controlled limit checks","active":true,"defaultScreen":"risks","navigationStyle":"Tree","theme":"Teal","owner":"Risk Product","options":{"showApplicationCaption":true,"rememberLastScreen":false,"allowPersonalMenus":true}}
      ],
      "navigation":{
        "risk":[
          {
            "id":"monitor",
            "label":"Monitoring",
            "sequence":10,
            "items":[{"id":"nav-risks","label":"Risk register","screenId":"risks","icon":"risk","sequence":10},{"id":"nav-limits","label":"Run limit check","screenId":"limitCheck","icon":"action","sequence":20}]
          }
        ]
      },
      "screens":[
        {
          "id":"risks",
          "appId":"risk",
          "caption":"Risk register",
          "description":"Review active operational risks and control ownership.",
          "type":"grid",
          "dataClassId":"risks",
          "reportId":"risk-export",
          "icon":"risk",
          "filterMode":"server",
          "popupMode":"tab",
          "autoRefresh":0,
          "capabilities":{"insert":true,"update":true,"delete":false,"refresh":true,"filter":true,"search":true,"export":true,"print":true,"personalize":true,"detach":true},
          "fields":[
            {"id":"id","caption":"Risk","binding":"id","type":"text","role":"data","group":"columns","required":false,"visible":true,"editable":false,"sequence":10,"key":true},
            {"id":"title","caption":"Risk title","binding":"title","type":"text","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":20},
            {"id":"category","caption":"Category","binding":"category","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":30,"valueList":"risk-category"},
            {"id":"rating","caption":"Rating","binding":"rating","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":40,"valueList":"risk-rating"},
            {"id":"owner","caption":"Owner","binding":"owner","type":"text","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":50},
            {"id":"nextReview","caption":"Next review","binding":"next_review","type":"date","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":60},
            {"id":"status","caption":"Status","binding":"status","type":"select","role":"data","group":"columns","required":true,"visible":true,"editable":true,"sequence":70,"valueList":"risk-status"},
            {"id":"filterText","caption":"Contains","binding":"search_text","type":"text","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":80,"help":"Matches the text shown in any visible column."},
            {"id":"filterRating","caption":"Rating","binding":"rating","type":"select","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":90,"valueList":"risk-rating"},
            {"id":"filterStatus","caption":"Status","binding":"status","type":"select","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":100,"valueList":"risk-status"},
            {"id":"reviewBy","caption":"Review due on or before","binding":"next_review","type":"date","role":"criteria","group":"criteria","required":false,"visible":true,"editable":true,"sequence":110}
          ],
          "commands":[
            {"key":"New","scope":"screen","labelKey":"command.New","label":"Add","iconKey":"add","policy":"risks.insert","capability":"insert","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":"Alt+N"},
            {"key":"Edit","scope":"selection","labelKey":"command.Edit","label":"Edit","iconKey":"edit","policy":"risks.update","capability":"update","enableWhen":"selection.single","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""},
            {"key":"Delete","scope":"selection","labelKey":"command.Delete","label":"Delete","iconKey":"delete","policy":"risks.delete","capability":"delete","enableWhen":"selection.any","confirmation":"confirm","execution":"change","concurrency":"single-flight","shortcut":""},
            {"key":"Refresh","scope":"screen","labelKey":"command.Refresh","label":"Refresh","iconKey":"refresh","policy":"risks.read","capability":"refresh","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"F5"},
            {"key":"Filter","scope":"screen","labelKey":"command.Filter","label":"Filter","iconKey":"filter","policy":"risks.read","capability":"filter","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"reentrant","shortcut":""},
            {"key":"Search","scope":"screen","labelKey":"command.Search","label":"Search","iconKey":"search","policy":"risks.read","capability":"search","enableWhen":"screen.ready","confirmation":"none","execution":"query","concurrency":"single-flight","shortcut":"Ctrl+F"},
            {"key":"GroupBy","scope":"screen","labelKey":"command.GroupBy","label":"Customise view","iconKey":"columns","policy":"risks.read","capability":"personalize","enableWhen":"screen.ready","confirmation":"none","execution":"local","concurrency":"reentrant","shortcut":""},
            {"key":"Excel","scope":"screen","labelKey":"command.Excel","label":"Export","iconKey":"export","policy":"risks.export","capability":"export","enableWhen":"screen.ready","confirmation":"none","execution":"export","concurrency":"queued","shortcut":""},
            {"key":"Printer","scope":"screen","labelKey":"command.Printer","label":"Print","iconKey":"print","policy":"risks.print","capability":"print","enableWhen":"screen.ready","confirmation":"none","execution":"report","concurrency":"queued","shortcut":"Ctrl+P"},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"risks.read","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        },
        {
          "id":"limitCheck",
          "appId":"risk",
          "caption":"Run limit check",
          "description":"Evaluate a position against a controlled limit rule.",
          "type":"action",
          "dataClassId":"run-limit-check",
          "icon":"action",
          "filterMode":"none",
          "popupMode":"tab",
          "autoRefresh":0,
          "capabilities":{"insert":false,"update":false,"delete":false,"refresh":false,"filter":false,"search":false,"export":false,"print":false,"personalize":false,"detach":true},
          "fields":[
            {"id":"desk","caption":"Desk","binding":"desk","type":"select","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":10,"valueList":"desks"},
            {"id":"position","caption":"Position value","binding":"position","type":"currency","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":20,"min":0,"default":850000,"format":"GBP,0"},
            {"id":"jurisdiction","caption":"Jurisdiction","binding":"jurisdiction","type":"select","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":30,"valueList":"jurisdictions"},
            {"id":"asOf","caption":"As-of date","binding":"as_of","type":"date","role":"data","group":"parameters","required":true,"visible":true,"editable":true,"sequence":40,"default":"2026-09-06"},
            {"id":"run","caption":"Run action","binding":"","type":"action","role":"data","group":"parameters","required":false,"visible":true,"editable":true,"sequence":50,"command":"Run"}
          ],
          "commands":[
            {"key":"Run","scope":"screen","labelKey":"command.Run","label":"Run action","iconKey":"run","policy":"limitCheck.execute","capability":"","enableWhen":"form.valid","confirmation":"confirm","execution":"action","concurrency":"single-flight","shortcut":""},
            {"key":"Detach","scope":"screen","labelKey":"command.Detach","label":"Detach","iconKey":"detach","policy":"limitCheck.execute","capability":"detach","enableWhen":"screen.attached","confirmation":"none","execution":"local","concurrency":"single-flight","shortcut":""}
          ]
        }
      ],
      "dataClasses":[
        {"id":"risks","name":"Risk register","appId":"risk","kind":"query","connectionId":"risk-db","operation":"view","source":"risk-register-view","parameters":[{"name":"search_text","type":"string","source":"request","required":false}],"resultFields":[{"name":"id","type":"string"},{"name":"title","type":"string"},{"name":"category","type":"string"},{"name":"rating","type":"string"},{"name":"owner","type":"string"},{"name":"next_review","type":"date"},{"name":"status","type":"string"},{"name":"version","type":"integer"}],"uniqueKey":["id"],"timeoutSeconds":15,"pagingMode":"server","pageSize":50,"cacheMode":"cached","cacheSeconds":60,"cacheScope":["application","parameters"],"cacheInvalidation":["on-write","expiry","on-publication"],"writeRouting":"single-target","writeConnectionId":"risk-db","updateTarget":"risk-register-table","insertable":true,"updateable":true,"deleteMode":"none","logicalDeleteField":"","generatedKey":"server-sequence","auditFields":["updated_at","updated_by"],"concurrencyField":"version"},
        {"id":"run-limit-check","name":"Run limit check","appId":"risk","kind":"action","connectionId":"risk-db","operation":"procedure","source":"run-limit-check","parameters":[{"name":"desk","type":"string","source":"request","required":true},{"name":"position","type":"decimal","source":"request","required":true},{"name":"jurisdiction","type":"string","source":"request","required":true},{"name":"as_of","type":"date","source":"request","required":true},{"name":"user_id","type":"string","source":"session.userId","required":true}],"resultFields":[{"name":"check_id","type":"string"},{"name":"outcome","type":"string"},{"name":"limit","type":"decimal"},{"name":"variance","type":"decimal"}],"uniqueKey":[],"timeoutSeconds":45,"pagingMode":"none","pageSize":0,"cacheMode":"always-refresh","cacheSeconds":0,"cacheScope":[],"cacheInvalidation":[],"writeRouting":"none","writeConnectionId":"","updateTarget":"","insertable":false,"updateable":false,"deleteMode":"none","logicalDeleteField":"","generatedKey":"none","auditFields":[],"concurrencyField":""}
      ],
      "connections":[
        {"id":"risk-db","name":"Risk data","providerId":"engine-a","secretRef":"identity://annper/workloads/risk-reader","active":true}
      ],
      "valueLists":[
        {"id":"risk-rating","name":"Risk rating","mode":"static","values":[{"value":"Low","label":"Low","active":true},{"value":"Medium","label":"Medium","active":true},{"value":"High","label":"High","active":true},{"value":"Critical","label":"Critical","active":true}]},
        {"id":"desks","name":"Trading desks","mode":"static","values":[{"value":"LON-RATES","label":"London Rates","active":true},{"value":"EMEA-CR","label":"EMEA Credit","active":true},{"value":"global-equities","label":"Global Equities","active":true}]},
        {"id":"risk-category","name":"Risk category","mode":"static","values":[{"value":"operational","label":"Operational","active":true},{"value":"market","label":"Market","active":true},{"value":"credit","label":"Credit","active":true},{"value":"technology","label":"Technology","active":true}]},
        {"id":"risk-status","name":"Risk status","mode":"static","values":[{"value":"active","label":"Active","active":true},{"value":"monitoring","label":"Monitoring","active":true},{"value":"mitigated","label":"Mitigated","active":true}]},
        {"id":"jurisdictions","name":"Jurisdictions","mode":"static","values":[{"value":"united-kingdom","label":"United Kingdom","active":true},{"value":"european-union","label":"European Union","active":true},{"value":"united-states","label":"United States","active":true}]}
      ],
      "reports":[
        {"id":"risk-export","name":"Risk register report","appId":"risk","type":"tabular","dataClassId":"risks","title":"Risk register","outputs":["xlsx","pdf"],"orientation":"portrait","locale":"en-GB","maxRows":10000,"retentionDays":90,"parameters":[],"groupBy":["rating"],"aggregates":[],"columns":[{"field":"id","caption":"Risk","format":""},{"field":"title","caption":"Risk title","format":""},{"field":"rating","caption":"Rating","format":""}]}
      ],
      "roles":[
        {"id":"risk-reader","name":"Risk reader","active":true,"permissions":{"risks":{"read":true,"export":true,"print":true}},"fieldPolicies":[],"rowScopes":[]},
        {"id":"risk-manager","name":"Risk manager","active":true,"permissions":{"risks":{"read":true,"update":true,"insert":true,"export":true,"print":true},"limitCheck":{"execute":true}},"fieldPolicies":[],"rowScopes":[]}
      ],
      "users":[
        {"subject":"alex.smith","displayName":"Alex Smith","email":"alex.smith@example.test","region":"EU","active":true,"default":false,"roles":["risk-manager"],"overrides":[]},
        {"subject":"jay.patel","displayName":"Jay Patel","email":"jay.patel@example.test","region":"UK","active":true,"default":true,"roles":["risk-reader"],"overrides":[]}
      ],
      "releases":[
        {
          "id":"ver-2026-08-3",
          "label":"2026.08.3",
          "status":"Published",
          "author":"Jordan Lee",
          "date":"2026-08-28T16:00:00Z",
          "summary":"Export for the risk manager",
          "changesFromNext":[]
        },
        {
          "id":"ver-2026-08-2",
          "label":"2026.08.2",
          "status":"Superseded",
          "author":"Priya Raman",
          "date":"2026-08-21T15:10:00Z",
          "summary":"Risk register review cycle",
          "changesFromNext":[{"op":"unset","path":"roles.risk-manager.permissions.risks","prop":"export"}]
        },
        {
          "id":"ver-2026-07-1",
          "label":"2026.07.1",
          "status":"Superseded",
          "author":"Alex Morgan",
          "date":"2026-07-14T10:30:00Z",
          "summary":"Risk register baseline",
          "changesFromNext":[{"op":"set","path":"dataClasses.risks","prop":"cacheSeconds","value":30}]
        }
      ]
    }
  },
  "platform":{
    "settings":[
      {"id":"session-idle-minutes","name":"Session idle lifetime (minutes)","value":"30"},
      {"id":"export-inline-row-limit","name":"Largest export produced without a job (rows)","value":"5000"},
      {"id":"support-contact","name":"Support contact","value":"service-desk@example.test"}
    ],
    "messages":[
      {"id":"maintenance-window","severity":"warning","title":"Scheduled maintenance","text":"Reporting services will be unavailable Sunday 02:00-03:00 UTC.","active":true},
      {"id":"publication-notice","severity":"info","title":"Configuration published","text":"A new configuration version is active. Open screens keep working within the compatible range.","active":true}
    ]
  },
  "audit":[
    {"time":"2026-09-06T16:30:00Z","actor":"Jordan Lee","application":"ops","action":"Published version","target":"ver-2026-09-2","outcome":"Succeeded","reason":"Order export, amounts in pence and a cover override","detail":"Three checker approvals recorded","version":"ver-2026-09-2","correlation":"cfg-9"},
    {"time":"2026-09-06T15:05:00Z","actor":"Jordan Lee","application":"ops","action":"Validation passed","target":"ver-2026-09-2","outcome":"Succeeded","reason":"","detail":"0 errors, 1 warning","version":"ver-2026-09-2","correlation":"cfg-8"},
    {"time":"2026-09-06T11:22:00Z","actor":"Jordan Lee","application":"ops","action":"Updated field","target":"screens.orders.fields.amount","outcome":"Succeeded","reason":"","detail":"format: GBP,0 to GBP,0.00","version":"ver-2026-09-2","correlation":"cfg-5"},
    {"time":"2026-09-06T09:16:00Z","actor":"Jordan Lee","application":"ops","action":"Added command","target":"screens.orders.commands.Excel","outcome":"Succeeded","reason":"","detail":"Export command added to the order toolbar","version":"ver-2026-09-2","correlation":"cfg-4"},
    {"time":"2026-09-05T16:40:00Z","actor":"Priya Raman","application":"ops","action":"Published version","target":"ver-2026-09-1","outcome":"Succeeded","reason":"September application baseline","detail":"Three checker approvals recorded","version":"ver-2026-09-1","correlation":"cfg-3"},
    {"time":"2026-09-05T14:02:00Z","actor":"Priya Raman","application":"ops","action":"Validation passed","target":"ver-2026-09-1","outcome":"Succeeded","reason":"","detail":"0 errors, 1 warning","version":"ver-2026-09-1","correlation":"cfg-2"},
    {"time":"2026-08-28T16:00:00Z","actor":"Jordan Lee","application":"risk","action":"Published version","target":"ver-2026-08-3","outcome":"Succeeded","reason":"Export for the risk manager","detail":"Three checker approvals recorded","version":"ver-2026-08-3","correlation":"cfg-7"},
    {"time":"2026-08-28T15:20:00Z","actor":"Jordan Lee","application":"risk","action":"Validation passed","target":"ver-2026-08-3","outcome":"Succeeded","reason":"","detail":"0 errors, 1 warning","version":"ver-2026-08-3","correlation":"cfg-6"},
    {"time":"2026-08-21T15:10:00Z","actor":"Priya Raman","application":"risk","action":"Published version","target":"ver-2026-08-2","outcome":"Succeeded","reason":"Risk register review cycle","detail":"Three checker approvals recorded","version":"ver-2026-08-2","correlation":"cfg-1"}
  ]
};
