# Rulesets

Diese Dateien beschreiben die Regeln, mit denen GitHub den Branch main schützt.

GitHub liest diese Dateien **nicht automatisch**. Eine Änderung hier wirkt erst,
wenn ein Admin sie von Hand an GitHub schickt.

## Ablauf bei einer Änderung

1. Datei per Pull Request ändern und prüfen lassen.
2. Nach dem Merge auf main von Hand anwenden:

       gh api --method PUT repos/C4n2z/fraenkli/rulesets/28920022 --input .github/rulesets/main-schutz.json

3. Prüfen: `gh api repos/C4n2z/fraenkli/rulesets/28920022`

## Warum nicht automatisch per Pipeline?

Dafür bräuchte die Pipeline Admin-Rechte. Dann könnte jeder Pull Request über die
Pipeline die Regeln ändern, die ihn selbst prüfen sollen.