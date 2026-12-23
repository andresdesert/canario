// Text for people. The report names files and columns, and never copies their contents.
const TITLES = { kept: 'KEPT', broken: 'BROKEN', inconclusive: 'INCONCLUSIVE' }
export const EXIT = { kept: 0, broken: 2, inconclusive: 3 }

const describe = hit => {
  const rows = hit.rows ? ` (${Object.entries(hit.rows).map(([column, count]) => `${column}: ${count}`).join(', ')})` : ''
  return `\`${hit.path}\` · ${hit.what} · ${hit.how}${rows}`
}

/** What people see in the terminal. The whole detail goes to the report. */
export function summary(result, color = false) {
  const paint = (code, text) => color ? `\x1b[${code}m${text}\x1b[0m` : text
  const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`
  const lines = ['', `  ${paint(1, result.tool)}  ${result.option}`, `  ${paint(2, `${result.version} · ${result.system}`)}`, '']
  for (const run of result.runs) {
    const places = new Set(run.inside.map(hit => hit.path)).size
    const state = run.problem ? paint(33, run.problem)
      : !places ? 'nothing left on disk'
        : paint(run.option ? 31 : 2, `text found in ${plural(places, 'file')}`)
    lines.push(`  ${run.name.padEnd(3)} ${(run.option ? 'option on' : 'option off, control').padEnd(20)} ${state} ${paint(2, `(${run.files} searched)`)}`)
  }
  const leaks = [...new Set(result.runs.filter(run => run.option).flatMap(run => run.inside.map(hit => `${hit.path}, as ${hit.how}`)))]
  if (leaks.length) lines.push('', ...leaks.slice(0, 5).map(leak => `  ${paint(31, '>')} ${leak}`))
  if (leaks.length > 5) lines.push(`    and ${leaks.length - 5} more in the report`)
  const after = result.runs.find(run => run.option && run.inside.length && run.after)?.after
  if (after) lines.push('', '  And yet, asked for its sessions, it answers:', `  ${paint(2, after.output.split('\n')[0] || '(nothing)')}`)
  const code = { kept: 32, broken: 31, inconclusive: 33 }[result.verdict]
  lines.push('', `  ${paint(`1;${code}`, TITLES[result.verdict])}  ${result.why}.`, '')
  return lines.join('\n')
}

export function markdown(result) {
  const lines = [
    `# ${TITLES[result.verdict]} · ${result.tool} · \`${result.option}\``, '',
    `${result.why}.`, '',
    `> ${result.promise.text}`, '>', `> ${result.promise.source}`, '',
    '| | |', '|---|---|',
    `| Version | ${result.version.replaceAll('|', '\\|')} |`,
    `| SHA-256 of the program | \`${result.sha256}\` |`,
    `| System | ${result.system}, Node.js ${result.node} |`,
    `| Date | ${result.date} |`, '',
    '| Run | Option | Prompt reached the provider | Files searched | Places with the text |', '|---|---|---|---:|---:|',
    ...result.runs.map(run => `| ${run.name} | ${run.option ? 'on' : 'off (control)'} | ${run.delivered === null ? 'no provider' : run.delivered ? 'yes' : 'no'} | ${run.files} | ${run.inside.length} |`)
  ]
  for (const run of result.runs) {
    if (!run.inside.length && !run.outside.length && !run.blind.length && !run.problem && !run.after) continue
    lines.push('', `## ${run.name}, option ${run.option ? 'on' : 'off'}`, '')
    if (run.problem) lines.push(`- Problem: ${run.problem}`)
    lines.push(...run.inside.map(hit => `- ${describe(hit)}`))
    lines.push(...run.outside.map(hit => `- Not covered by the promise: ${describe(hit)}`))
    lines.push(...run.blind.map(spot => `- Could not read \`${spot.path}\`: ${spot.why}`))
    if (run.after) lines.push('', `\`${run.after.command}\` then answered:`, '', '```text', run.after.output || '(nothing)', '```')
    if (run.lastLines) lines.push('', 'Last output of the program:', '', '```text', run.lastLines, '```')
  }
  if (result.covers) lines.push('', `The promise is limited to paths that match \`${result.covers}\`.`)
  if (result.documented) lines.push('', `Paths that match \`${result.documented.paths}\` are documented elsewhere and do not count: ${result.documented.source}`)
  lines.push('', '## What this does not show', '',
    '- It covers this version, this system and this one command.',
    '- It looks at local files. It says nothing about what a provider keeps.',
    '- Encrypted text, unusual encodings, the Windows registry, files outside the searched folders and anything written more than a second after the program ends are not seen.',
    '- Without the option at least one place was visible. That does not prove that every place is.')
  return lines.join('\n') + '\n'
}
