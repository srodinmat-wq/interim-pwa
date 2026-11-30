// Construction des liens obsidian:// et découpage des contenus trop longs.
//
// L'application n'écrit dans le coffre QUE par ces liens (ou par la feuille de
// partage iOS) : elle ne lit jamais le coffre.
//
// Deux modèles d'URI, modifiables dans les Réglages :
//  - création de note  : obsidian://new?vault={vault}&file={file}&content={content}
//    (syntaxe imposée par le cahier des charges) ;
//  - écriture dans une note existante via le plugin Advanced URI : modèle
//    NON VÉRIFIÉ (documentation inaccessible lors du développement), désactivé
//    par défaut. Voir docs/HYPOTHESES.md.

/** Remplace {variable} par sa valeur encodée (encodeURIComponent : espace → %20, / → %2F). */
export function fillTemplate(template, values) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => (
    Object.hasOwn(values, key) ? encodeURIComponent(String(values[key])) : whole
  ));
}

/** Chemin sans l'extension .md (paramètre `file` de obsidian://new). */
export const withoutMd = (path) => path.replace(/\.md$/i, '');

export function newNoteUri(obsidian, path, content) {
  return fillTemplate(obsidian.newTemplate, { vault: obsidian.vault, file: withoutMd(path), content });
}

export function advancedUri(obsidian, path, data, mode) {
  return fillTemplate(obsidian.advancedTemplate, { vault: obsidian.vault, filepath: path, data, mode });
}

const encodedLength = (s) => encodeURIComponent(s).length;
const isTableLine = (l) => l.startsWith('|');
const isSeparatorLine = (l) => /^\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(l);

/**
 * Découpe un Markdown en morceaux dont la taille *encodée* ne dépasse pas `budget`.
 *  - la coupure se fait entre deux lignes, jamais au milieu ;
 *  - le frontmatter YAML reste entier dans le premier morceau ;
 *  - chaque morceau suivant commence par une ligne vide, et, s'il démarre au
 *    milieu d'un tableau, par la répétition de l'en-tête du tableau. Le rendu
 *    reste correct que le plugin ajoute ou non un saut de ligne entre deux
 *    ajouts successifs.
 * Retourne null si une seule ligne dépasse le budget.
 */
export function splitMarkdown(content, budget) {
  const lines = content.split('\n');
  const withNl = lines.map((l, i) => (i < lines.length - 1 ? `${l}\n` : l)).filter((l) => l !== '');

  // Fin du frontmatter : ce bloc ne doit pas être coupé.
  let frontmatterEnd = -1;
  if (lines[0] === '---') frontmatterEnd = lines.indexOf('---', 1);

  const chunks = [];
  let current = '';
  let currentLen = 0;
  let headerAt = -1; // indice de la ligne d'en-tête du tableau en cours (-1 : hors tableau)
  let prevIsTable = false;

  for (let i = 0; i < withNl.length; i++) {
    const line = withNl[i];
    const raw = line.replace(/\n$/, '');
    if (isTableLine(raw)) {
      if (!prevIsTable && i + 1 < withNl.length && isSeparatorLine(withNl[i + 1].replace(/\n$/, ''))) {
        headerAt = i;
      }
      prevIsTable = true;
    } else {
      prevIsTable = false;
      headerAt = -1;
    }

    const len = encodedLength(line);
    // L'en-tête d'un tableau et sa ligne de séparation restent ensemble.
    const needed = i === headerAt ? len + encodedLength(withNl[i + 1]) : len;
    const glued = i <= frontmatterEnd || (headerAt >= 0 && i === headerAt + 1);
    if (glued || current === '' || currentLen + needed <= budget) {
      current += line;
      currentLen += len;
      if (currentLen > budget) return null;
      continue;
    }
    chunks.push(current);
    const inTableBody = headerAt >= 0 && i > headerAt + 1;
    const header = inTableBody ? withNl[headerAt] + withNl[headerAt + 1] : '';
    current = `\n${header}${line}`;
    currentLen = encodedLength(current);
    if (currentLen > budget) return null;
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Prépare l'envoi d'une note vers Obsidian.
 * @returns {{ kind: 'single' | 'split', uris: string[] }
 *          | { kind: 'too-long' } | { kind: 'no-vault' }}
 *  - 'single'   : un seul lien suffit ;
 *  - 'split'    : plusieurs liens (Advanced URI : écrasement puis ajouts) ;
 *  - 'too-long' : trop long → proposer le partage du fichier .md.
 */
export function planObsidianExport(obsidian, path, content) {
  if (!obsidian.vault) return { kind: 'no-vault' };
  const max = obsidian.maxUriLength;

  if (!obsidian.advancedEnabled) {
    // Sans le plugin, on ne peut que créer la note : pas d'ajout possible, donc pas de découpage.
    const uri = newNoteUri(obsidian, path, content);
    return uri.length <= max ? { kind: 'single', uris: [uri] } : { kind: 'too-long' };
  }

  const single = advancedUri(obsidian, path, content, obsidian.modeOverwrite);
  if (single.length <= max) return { kind: 'single', uris: [single] };

  const overhead = Math.max(
    advancedUri(obsidian, path, '', obsidian.modeOverwrite).length,
    advancedUri(obsidian, path, '', obsidian.modeAppend).length,
  );
  const budget = max - overhead;
  if (budget < 200) return { kind: 'too-long' };
  const chunks = splitMarkdown(content, budget);
  if (!chunks || chunks.length > 50) return { kind: 'too-long' };
  return {
    kind: 'split',
    uris: chunks.map((c, i) => advancedUri(obsidian, path, c, i === 0 ? obsidian.modeOverwrite : obsidian.modeAppend)),
  };
}
