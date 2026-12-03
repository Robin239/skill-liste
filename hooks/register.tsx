import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'

import type { Eintrag, Gruppe } from '../types'

const PANE = 'skill-liste'
const TITEL = 'Skills'
const suche = atom({ plugin: 'skill-liste', key: 'suche' } as const, '', { shape: 'suche-1' })
const offen = atom({ plugin: 'skill-liste', key: 'offen' } as const, [] as string[], { shape: 'offen-1' })
const auswahl = atom({ plugin: 'skill-liste', key: 'auswahl' } as const, [] as string[], { shape: 'auswahl-1' })

// Welche Themen sinnvoll zusammenarbeiten (gilt in beide Richtungen; gleiches Thema passt immer).
const PASST: Record<string, string[]> = {
  'Webseite & Design': ['Texte & Verkauf', 'Conversion', 'SEO', 'Bild & Video', 'Marketing & Social', 'KI-Produkte gestalten', 'Technik & Automatisierung', 'Sicherheit'],
  'Texte & Verkauf': ['Marketing & Social', 'Anzeigen', 'Conversion', 'SEO', 'Business & Angebot', 'Bild & Video'],
  'Marketing & Social': ['Anzeigen', 'Bild & Video', 'Business & Angebot', 'Recherche & Daten', 'SEO', 'Conversion'],
  Anzeigen: ['Bild & Video', 'Conversion', 'Recherche & Daten', 'Business & Angebot'],
  SEO: ['Conversion', 'Recherche & Daten', 'Technik & Automatisierung'],
  Conversion: ['Business & Angebot'],
  'Business & Angebot': ['Recherche & Daten', 'Dokumente'],
  'Recherche & Daten': ['Dokumente', 'Technik & Automatisierung'],
  Sicherheit: ['Technik & Automatisierung'],
  'Technik & Automatisierung': ['KI-Produkte gestalten'],
  Dokumente: ['Texte & Verkauf'],
  YouTube: ['Bild & Video', 'Marketing & Social', 'Texte & Verkauf', 'SEO'],
}
// Diese Themen passen zu allem.
const UEBERALL = new Set(['Arbeitsweise & Gedächtnis', 'Neu installiert', 'Installiert'])
// Machen dasselbe auf verschiedene Art: zusammen widersprüchlich oder doppelt.
const KONFLIKT: [string, string][] = [
  ['ogilvy-copywriting', 'kennedy-copywriting'],
  ['agent-browser', 'playwright-cli'],
  ['hyperframes', 'higgsfield-generate'],
  ['copywriting', 'copy-editing'],
]

let gruppen: Gruppe[] | undefined

function ersterSatz(beschreibung: string): string {
  const satz = beschreibung.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0] ?? ''
  return satz.length > 120 ? `${satz.slice(0, 117)}…` : satz
}

// Liest `description` aus dem YAML-Kopf, auch als Block (`>-`, `|`) über mehrere Zeilen.
export function beschreibung(md: string): string {
  const kopf = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md)?.[1] ?? ''
  const zeilen = kopf.split(/\r?\n/)
  const i = zeilen.findIndex(z => /^description:/.test(z))
  if (i < 0) return ''
  const erst = zeilen[i].replace(/^description:\s*/, '').trim()
  if (!/^[>|][-+]?$/.test(erst)) return erst.replace(/^["']|["']$/g, '')
  const block: string[] = []
  for (const z of zeilen.slice(i + 1)) {
    if (z.trim() !== '' && !/^\s/.test(z)) break
    block.push(z.trim())
  }
  return block.join(' ').replace(/\s+/g, ' ').trim()
}

// Was es wirklich gibt: lokale Ordner, claude.ai-Sync und, falls verfügbar, die Laufzeit-Liste (Plugins, eingebaute).
async function vorhandene($: EngineInterface, skillsDir: string): Promise<{ namen: Set<string>; laufzeit: boolean }> {
  const namen = new Set<string>()
  try {
    for (const bucket of await $.fs.list(`${skillsDir}/synced`)) {
      if (bucket.kind !== 'dir') continue
      try {
        const m = JSON.parse(await $.fs.read(`${skillsDir}/synced/${bucket.name}/manifest.json`)) as { skills?: { name: string }[] }
        for (const s of m.skills ?? []) namen.add(s.name)
      } catch {
        // Bucket ohne Manifest überspringen
      }
    }
  } catch {
    // kein claude.ai-Sync vorhanden
  }
  let laufzeit = false
  try {
    const u = await $.session.usage({ breakdown: 'summary' })
    const liste = u.context.breakdown?.skills?.skillFrontmatter ?? []
    for (const s of liste) {
      namen.add(s.name)
      namen.add(s.name.split(':').pop() ?? s.name)
    }
    laufzeit = liste.length > 0
  } catch {
    // ohne Laufzeit-Liste werden Plugin- und eingebaute Skills nicht gefiltert
  }
  return { namen, laufzeit }
}

async function laden($: EngineInterface): Promise<Gruppe[]> {
  if (gruppen) return gruppen
  const root = $.plugin.root
  const home = root.split('/.claude/')[0]
  const skillsDir = `${home}/.claude/skills`
  // Eigene Themen und Erklärungen: ~/.claude/skill-liste/skills.json ({"Thema": {"skill-name": "Erklärung"}}), sonst die leere Vorlage
  const json = async (pfad: string) => {
    try {
      return JSON.parse(await $.fs.read(pfad)) as Record<string, Record<string, string>>
    } catch {
      return undefined
    }
  }
  const texte = (await json(`${home}/.claude/skill-liste/skills.json`)) ?? (await json(`${root}/skills.json`)) ?? {}

  const installiert = new Map<string, string>()
  try {
    for (const ordner of await $.fs.list(skillsDir)) {
      if (ordner.kind !== 'dir' && !ordner.isLink) continue
      try {
        installiert.set(ordner.name, beschreibung(await $.fs.read(`${skillsDir}/${ordner.name}/SKILL.md`)))
      } catch {
        // Ordner ohne SKILL.md überspringen
      }
    }
  } catch {
    // Skill-Ordner nicht lesbar: nur die feste Liste zeigen
  }
  const { namen, laufzeit } = await vorhandene($, skillsDir)
  const archiviert = new Set<string>()
  try {
    for (const welle of await $.fs.list(`${home}/.claude/skills-archiv`)) {
      if (welle.kind !== 'dir' || !welle.name.includes('welle')) continue
      for (const s of await $.fs.list(`${home}/.claude/skills-archiv/${welle.name}`)) archiviert.add(s.name)
    }
  } catch {
    // kein Archiv
  }
  // Archivierte oder in claude.ai gelöschte Skills ausblenden; ohne Laufzeit-Liste nur die archivierten.
  const da = (name: string) =>
    installiert.has(name) || namen.has(name) || (!laufzeit && !archiviert.has(name))

  const bekannt = new Set<string>()
  const liste: Gruppe[] = Object.entries(texte).map(([titel, eintraege]) => ({
    titel,
    eintraege: Object.entries(eintraege)
      .filter(([name]) => {
        bekannt.add(name)
        return da(name)
      })
      .map(([name, text]) => ({ name, text })),
  }))

  const neu: Eintrag[] = [...installiert]
    .filter(([name]) => !bekannt.has(name) && name !== 'synced')
    .map(([name, desc]) => ({ name, text: ersterSatz(desc) || 'Neu installiert.' }))
  if (neu.length) liste.unshift({ titel: bekannt.size ? 'Neu installiert' : 'Installiert', eintraege: neu })

  gruppen = liste.filter(g => g.eintraege.length)
  return gruppen
}

export function filtern(liste: Gruppe[], q: string): Gruppe[] {
  const s = q.trim().toLowerCase()
  if (!s) return liste
  return liste
    .map(g => ({
      titel: g.titel,
      eintraege: g.eintraege.filter(
        x => x.name.toLowerCase().includes(s) || x.text.toLowerCase().includes(s) || g.titel.toLowerCase().includes(s),
      ),
    }))
    .filter(g => g.eintraege.length)
}

function themenPassen(a: string, b: string): boolean {
  return a === b || UEBERALL.has(a) || UEBERALL.has(b) || !!PASST[a]?.includes(b) || !!PASST[b]?.includes(a)
}

// Je Skill: passt er zu allen anderen gewählten? Sonst der erste, mit dem er sich beißt.
export function pruefen(namen: string[], themaVon: (n: string) => string): { name: string; ok: boolean; gegen?: string }[] {
  return namen.map(name => {
    const gegen = namen.find(
      o =>
        o !== name &&
        (KONFLIKT.some(([x, y]) => (x === name && y === o) || (x === o && y === name)) ||
          !themenPassen(themaVon(name), themaVon(o))),
    )
    return gegen ? { name, ok: false, gegen } : { name, ok: true }
  })
}

function ohneSkill(draft: string, name: string): string {
  return draft.replace(new RegExp(`(^|\\s)/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$) ?`), '$1')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'skills-liste', description: 'Seitenleiste mit allen Skills öffnen' })
    void $.ui.open({ id: PANE, title: TITEL })
    return next(e)
  })

  on('command.run', { command: 'skills-liste' }, async $ => {
    gruppen = undefined // neu einlesen, falls Skills dazugekommen sind
    await $.ui.open({ id: PANE, title: TITEL })
    return { text: 'Skill-Liste geöffnet.' }
  })

  // Nach dem Absenden ist die Auswahl verbraucht.
  on('prompt.submit', async ($, e, next) => {
    const r = await next(e)
    if (e.origin?.kind !== 'plugin') await update($, auswahl, () => [])
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const Input = 'Input' in els ? els.Input : undefined
    const q = await read($, suche)
    const auf = await read($, offen)
    const gewaehlt = await read($, auswahl)
    const alle = await laden($)
    const gezeigt = filtern(alle, q)
    const summe = alle.reduce((n, g) => n + g.eintraege.length, 0)
    const thema = new Map(alle.flatMap(g => g.eintraege.map(x => [x.name, g.titel] as const)))
    const ergebnis = pruefen(gewaehlt, n => thema.get(n) ?? 'Neu installiert')
    const allesOk = ergebnis.every(x => x.ok)

    const umschalten = async (name: string) => {
      const draft = (await $.prompt.read()).text
      if (gewaehlt.includes(name)) {
        await update($, auswahl, l => l.filter(n => n !== name))
        await $.prompt.fill({ text: ohneSkill(draft, name), mode: 'replace' })
      } else {
        await update($, auswahl, l => [...l, name])
        await $.prompt.fill({ text: `${draft && !/\s$/.test(draft) ? ' ' : ''}/${name} `, mode: 'append' })
      }
    }

    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>{summe} Skills · antippen = in den Chat übernehmen</Text>
        {Input && (
          <Input
            key="suche"
            placeholder="Suchen, z. B. SEO, Video, Mail …"
            value={q}
            submitLabel="suchen"
            onInput={(v: string) => void update($, suche, () => v)}
            onSubmit={(v: string) => void update($, suche, () => v)}
          />
        )}
        {gezeigt.length === 0 && <Text dimColor>Nichts gefunden.</Text>}
        {gezeigt.map(g => {
          const istAuf = q.trim() !== '' || auf.includes(g.titel)
          return (
            <Box flexDirection="column">
              <Button
                key={`g:${g.titel}`}
                plain
                label={`${istAuf ? '▾' : '▸'} ${g.titel} (${g.eintraege.length})`}
                onPress={() =>
                  void update($, offen, l => (l.includes(g.titel) ? l.filter(t => t !== g.titel) : [...l, g.titel]))
                }
              />
              {istAuf &&
                g.eintraege.map(x => (
                  <Box flexDirection="column" paddingLeft={2}>
                    <Button
                      key={`s:${x.name}`}
                      plain
                      label={`${gewaehlt.includes(x.name) ? '✓' : '+'} ${x.name}`}
                      onPress={() => void umschalten(x.name)}
                    />
                    <Text dimColor>{x.text}</Text>
                  </Box>
                ))}
            </Box>
          )
        })}

        <Box flexDirection="column" borderStyle="round" paddingX={1}>
          <Text bold>Deine Auswahl</Text>
          {gewaehlt.length === 0 && <Text dimColor>Noch nichts gewählt. Tippe oben auf einen Skill.</Text>}
          {ergebnis.map(x => (
            <Box flexDirection="column">
              <Button
                key={`a:${x.name}`}
                plain
                label={`${x.ok ? '●' : '✕'} ${x.name}`}
                onPress={() => void umschalten(x.name)}
              />
              <Text color={x.ok ? 'success' : 'error'}>
                {x.ok ? 'passt in der Kombi' : `passt nicht zu ${x.gegen}`}
              </Text>
            </Box>
          ))}
          {gewaehlt.length > 1 && (
            <Text color={allesOk ? 'success' : 'error'} bold>
              {allesOk ? 'Gute Kombination.' : 'Rote Skills besser weglassen.'}
            </Text>
          )}
          {gewaehlt.length > 0 && (
            <Button
              key="leeren"
              label="Auswahl leeren"
              onPress={async () => {
                let draft = (await $.prompt.read()).text
                for (const n of gewaehlt) draft = ohneSkill(draft, n)
                await update($, auswahl, () => [])
                await $.prompt.fill({ text: draft, mode: 'replace' })
              }}
            />
          )}
        </Box>
      </Box>
    )
  })
}
