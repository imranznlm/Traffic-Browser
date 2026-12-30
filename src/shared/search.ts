export interface SearchEngine {
  id: string
  name: string
  template: string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { id: 'ddg', name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s' },
  { id: 'google', name: 'Google', template: 'https://www.google.com/search?q=%s' },
  { id: 'bing', name: 'Bing', template: 'https://www.bing.com/search?q=%s' },
  { id: 'brave', name: 'Brave Search', template: 'https://search.brave.com/search?q=%s' },
  { id: 'startpage', name: 'Startpage', template: 'https://www.startpage.com/sp/search?query=%s' }
]

export const DEFAULT_SEARCH_ENGINE = 'ddg'

export function searchTemplateFor(id: string): string {
  return (SEARCH_ENGINES.find((engine) => engine.id === id) ?? SEARCH_ENGINES[0]).template
}
