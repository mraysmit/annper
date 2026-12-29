// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { font, theme } from '../components/theme'

const css = readFileSync('components/theme.css', 'utf8')
const reference = '../../unify/ui-mockup/presentation/workbench.css'
function palette(source: string) {
  return Object.fromEntries(Array.from(source.matchAll(/--([\w-]+):\s*([^;]+);/g), match => [match[1], match[2]]))
}

test('Ant Design and native controls use the same suite colours and font', () => {
  const tokens = palette(css)
  expect(tokens).toMatchObject({ nav: '#11223b', blue: '#2c60ce', ink: '#1b2d47', radius: '10px' })
  expect(css).toContain('font: 16px ' + font)
  expect(theme.token).toMatchObject({
    fontFamily: font, colorText: tokens.ink, colorPrimary: tokens.blue, colorError: tokens.red,
    colorErrorHover: tokens.red, controlHeight: 33, borderRadius: 6,
  })
})

// A standalone checkout builds without Unify. Compare directly when both repositories are available.
test.runIf(existsSync(reference))('matches the Unify mockup palette, fonts and focus ring', () => {
  const mockup = readFileSync(reference, 'utf8')
  const root = mockup.slice(0, mockup.indexOf('}'))
  expect(Object.keys(palette(root)).length).toBeGreaterThan(15)
  expect(palette(css)).toMatchObject(palette(root))
  expect(root).toContain('font-family: ' + font)
  for (const style of ['outline: 3px solid #75a2ff', 'outline-offset: 3px']) {
    expect(mockup).toContain(style)
    expect(css).toContain(style)
  }
  for (const colour of new Set(css.match(/#[0-9a-f]{3,8}\b/gi))) expect(mockup).toContain(colour)
})
