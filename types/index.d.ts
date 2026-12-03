export type Eintrag = { name: string; text: string }
export type Gruppe = { titel: string; eintraege: Eintrag[] }

declare module 'claude-code' {
  interface PluginState {
    'skill-liste': { suche: Shaped<string>; offen: Shaped<string[]>; auswahl: Shaped<string[]> }
  }
}
