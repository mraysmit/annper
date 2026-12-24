import { BookOutlined } from '@ant-design/icons'
import { EmptyState } from '../components/Controls'
import { Shell } from '../components/Shell'
import { startApplication } from '../components/startApplication'

const studio = {
  name: 'Studio',
  skip: 'Skip to studio',
  help: 'Studio help',
  description: 'Studio is where you configure, review and publish applications.',
  empty: 'No applications yet',
  detail: 'Applications you can configure or review will appear here.',
}

startApplication('/studio/', <Shell {...studio}>
  <EmptyState icon={<BookOutlined aria-hidden />} title={studio.empty}>{studio.detail}</EmptyState>
</Shell>)
