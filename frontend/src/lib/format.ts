/** "1 day", "2 days": the count with its noun, pluralised. Pass `plural` for irregular nouns. */
export function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`
}
