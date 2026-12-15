// Models answer in Markdown; the UI shows plain text, so drop emphasis and code markers only.
export function displayText(text: string): string {
  return text.replace(/\*\*|__|`/g, '')
}
