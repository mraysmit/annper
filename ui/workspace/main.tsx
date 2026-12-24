import { AppstoreOutlined } from '@ant-design/icons'
import { EmptyState } from '../components/Controls'
import { Shell } from '../components/Shell'
import { startApplication } from '../components/startApplication'

const workspace = {
  name: 'Workspace',
  skip: 'Skip to workspace',
  help: 'Workspace help',
  description: 'Workspace is where you use published applications.',
  empty: 'No applications yet',
  detail: 'Published applications you can use will appear here.',
}

startApplication('/workspace/', <Shell {...workspace}>
  <EmptyState icon={<AppstoreOutlined aria-hidden />} title={workspace.empty}>{workspace.detail}</EmptyState>
</Shell>)
