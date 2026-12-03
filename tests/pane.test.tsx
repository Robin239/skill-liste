import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'skill-liste',
  component: 'Pane',
  requestId: 'skill-liste',
  props: { title: 'Skills', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('Gruppen aufklappen und Suche filtern', async ($, on) => {
  on('command.register', () => ({ value: { command: 'skills-liste' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const texte = { 'Business & Angebot': { grilling: 'Fragt dich aus.' }, SEO: { 'seo-lokal': 'Lokal.' } }
  on('fs.read', (_, e) => {
    if (e.path.endsWith('skills.json')) return { value: JSON.stringify(texte) }
    if (e.path.endsWith('neu-skill/SKILL.md')) return { value: '---\nname: neu-skill\ndescription: Macht etwas Neues. Mehr Text.\n---' }
    throw new Error('ENOENT')
  })
  on('fs.list', () => ({ value: [{ name: 'neu-skill', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 's:grilling' })).toBeUndefined()
  await ui.press({ key: 'g:Business & Angebot' })
  expect(await ui.find({ key: 's:grilling' })).toBeDefined()

  await ui.input({ key: 'suche', text: 'seo', kind: 'change' })
  expect(await ui.find({ key: 's:seo-lokal' })).toBeDefined()
  expect(await ui.find({ key: 's:grilling' })).toBeUndefined()
  await ui.input({ key: 'suche', text: '', kind: 'change' })
  await ui.press({ key: 'g:Neu installiert' })
  expect((await ui.find({ type: 'Text', text: 'Macht etwas Neues.' }))?.text).toBe('Macht etwas Neues.')
  await ui.unmount()
})

test('Antippen füllt den Chat, Auswahl wird grün oder rot', async ($, on) => {
  on('command.register', () => ({ value: { command: 'skills-liste' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const texte = {
    'Webseite & Design': { 'design-a': 'Design.', 'bilder-b': 'Bilder.' },
    Sicherheit: { 'skill-inspector': 'Prüft.' },
    'Texte & Verkauf': { 'ogilvy-copywriting': 'O.', 'kennedy-copywriting': 'K.' },
  }
  on('fs.read', (_, e) => {
    if (e.path.endsWith('skills.json')) return { value: JSON.stringify(texte) }
    throw new Error('ENOENT')
  })
  on('fs.list', () => ({ value: [] }))
  let draft = ''
  on('prompt.read', () => ({ value: { text: draft, cursor: draft.length } }))
  on('prompt.fill', (_, e) => {
    draft = e.mode === 'append' ? draft + e.text : e.text
    return { isFilled: true }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'suche', text: '-', kind: 'change' })
  await ui.press({ key: 's:design-a' })
  await ui.press({ key: 's:bilder-b' })
  expect(draft).toBe('/design-a /bilder-b ')
  expect(await ui.find({ type: 'Text', text: 'Gute Kombination.' })).toBeDefined()

  await ui.press({ key: 's:ogilvy-copywriting' })
  await ui.press({ key: 's:kennedy-copywriting' })
  expect((await ui.find({ type: 'Text', text: /passt nicht zu ogilvy/ }))?.props.color).toBe('error')

  await ui.press({ key: 'a:kennedy-copywriting' })
  expect(draft).toBe('/design-a /bilder-b /ogilvy-copywriting ')
  await ui.press({ key: 'leeren' })
  expect(draft.trim()).toBe('')
  await ui.unmount()
})

test('Archivierte Skills ausblenden, Block-Beschreibung (>-) lesen', async ($, on) => {
  on('command.register', () => ({ value: { command: 'skills-liste' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const texte = { SEO: { 'alt-skill': 'Alt.', 'seo-audit': 'Prüft.' } }
  on('fs.read', (_, e) => {
    if (e.path.endsWith('skills.json')) return { value: JSON.stringify(texte) }
    if (e.path.endsWith('neu-block/SKILL.md'))
      return { value: '---\nname: neu-block\ndescription: >-\n  Erster Satz über\n  zwei Zeilen. Zweiter.\nlicense: MIT\n---\nText' }
    throw new Error('ENOENT')
  })
  on('fs.list', (_, e) => {
    if (e.path.endsWith('/skills-archiv')) return { value: [{ name: '2026-01-01-welle1', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
    if (e.path.endsWith('welle1')) return { value: [{ name: 'alt-skill', kind: 'other', size: 0, mtimeMs: 0, isLink: true }] }
    if (e.path.endsWith('/skills')) return { value: [{ name: 'neu-block', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
    throw new Error('ENOENT')
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'suche', text: '-', kind: 'change' })
  expect(await ui.find({ key: 's:alt-skill' })).toBeUndefined()
  expect(await ui.find({ key: 's:seo-audit' })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: 'Erster Satz über zwei Zeilen.' }))?.text).toBe('Erster Satz über zwei Zeilen.')
  await ui.unmount()
})

test('Mit Laufzeit-Liste nur vorhandene Skills zeigen', async ($, on) => {
  on('command.register', () => ({ value: { command: 'skills-liste' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const texte = { SEO: { 'seo-audit': 'Prüft.', 'seo-plan': 'Plan.' }, Technik: { loop: 'Wiederholt.' } }
  on('fs.read', (_, e) => {
    if (e.path.endsWith('skills.json')) return { value: JSON.stringify(texte) }
    throw new Error('ENOENT')
  })
  on('fs.list', () => ({ value: [] }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        window: 1000,
        breakdown: { skills: { totalSkills: 2, includedSkills: 2, tokens: 0, skillFrontmatter: [
          { name: 'loop', source: 'built-in', tokens: 1 },
          { name: 'anthropic-skills:seo-plan', source: 'syncedSkills', tokens: 1 },
        ] } },
      },
    } as never,
  }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'suche', text: 'e', kind: 'change' })
  expect(await ui.find({ key: 's:seo-audit' })).toBeUndefined()
  expect(await ui.find({ key: 's:seo-plan' })).toBeDefined()
  expect(await ui.find({ key: 's:loop' })).toBeDefined()
  await ui.unmount()
})

test('Eigene Datei unter ~/.claude/skill-liste hat Vorrang, sonst die Vorlage', async ($, on) => {
  on('command.register', () => ({ value: { command: 'skills-liste' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  let eigene: string | undefined = JSON.stringify({ 'Eigenes Thema': { 'skill-x': 'Meine Erklärung.' } })
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/.claude/skill-liste/skills.json')) {
      if (eigene === undefined) throw new Error('ENOENT')
      return { value: eigene }
    }
    if (e.path.endsWith('skills.json')) return { value: JSON.stringify({ Vorlage: { 'skill-x': 'Aus der Vorlage.' } }) }
    throw new Error('ENOENT')
  })
  on('fs.list', () => ({ value: [] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  let ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'g:Eigenes Thema' })).toBeDefined()
  expect(await ui.find({ key: 'g:Vorlage' })).toBeUndefined()
  await ui.unmount()

  eigene = undefined // ohne eigene Datei: Vorlage
  await $.command.run({ command: 'skills-liste', args: '' })
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'g:Vorlage' })).toBeDefined()
  await ui.unmount()
})
