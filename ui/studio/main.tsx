import { Studio } from './Studio'
import { Shell } from '../components/Shell'
import { startApplication } from '../components/startApplication'

const studio = {
  name: 'Studio',
  skip: 'Skip to studio',
  help: 'Studio help',
  description: 'Studio is where you configure, review and publish applications.',
}

startApplication('/studio/', <Shell {...studio}>
  <Studio />
</Shell>)
