# Skill-Liste

Eine Leiste für Claude Code (Desktop-App oder Terminal): alle deine installierten Skills auf einen Blick, durchsuchbar, nach Themen gruppiert. Antippen übernimmt einen Skill als `/name` ins Eingabefeld, und die Leiste sagt dir, ob deine Auswahl zusammenpasst.

*A side pane listing your installed Claude Code skills: search, tap to insert `/skill` into the prompt, and a check whether the chosen skills fit together. UI in German.*

## Was sie zeigt

- Alle Skills aus `~/.claude/skills` mit dem ersten Satz ihrer Beschreibung.
- Suche über Name, Erklärung und Thema.
- **Deine Auswahl:** grün, wenn die gewählten Skills zusammenpassen, rot, wenn zwei sich widersprechen oder doppeln.
- Nach dem Absenden ist die Auswahl wieder leer. `/skills-liste` öffnet die Leiste neu und liest frisch installierte Skills ein.

## Installieren

In einer Claude-Code-Sitzung im Terminal:

```
/plugin install skill-liste --marketplace Robin239/skill-liste
```

Mit `y` den Marktplatz hinzufügen, dann den Bereich wählen (Benutzer).

Oder in der Shell:

```bash
claude plugin install skill-liste --marketplace Robin239/skill-liste
```

In der Desktop-App, wo `/plugin` nicht läuft: auf + neben dem Eingabefeld klicken, dann Plugins, „Add marketplace“ mit `Robin239/skill-liste`, dann „Add plugin“.

## Eigene Themen und Erklärungen (optional)

Ohne weitere Einstellung stehen alle Skills unter „Installiert“. Wer sie nach Themen ordnen und mit eigenen Worten erklären will, legt `~/.claude/skill-liste/skills.json` an:

```json
{
  "SEO": { "seo-audit": "Prüft eine Website auf SEO-Fehler." },
  "Texte & Verkauf": { "copywriting": "Schreibt neue Seitentexte." }
}
```

Skills, die dort nicht stehen, erscheinen unter „Neu installiert“. Welche Themen zusammenpassen, steht oben in `hooks/register.tsx` (`PASST`, `KONFLIKT`).

## Datenschutz

Die Mod liest nur lokal und sendet nichts. Sie schreibt nur in dein Eingabefeld, wenn du einen Skill antippst.

## Lizenz

MIT
