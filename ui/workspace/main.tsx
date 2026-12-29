import { Workspace } from './Workspace'
import { Shell } from '../components/Shell'
import { startApplication } from '../components/startApplication'

const workspace = {
  name: 'Workspace',
  skip: 'Skip to workspace',
  help: 'Workspace help',
  description: 'Workspace is where you use published applications.',
}

startApplication('/workspace/', <Shell {...workspace}>
  <Workspace />
</Shell>)
