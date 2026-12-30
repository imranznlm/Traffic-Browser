export interface Bang {
  /** Trigger without the leading "!" */
  t: string
  /** URL template; %s is replaced with the URL-encoded query */
  u: string
  /** Human readable name */
  d: string
}

/**
 * Built-in !bangs, resolved locally (no network round-trip).
 * Type "!w cats" in the address bar to search Wikipedia, etc.
 */
const BANGS: Bang[] = [
  { t: 'w', u: 'https://en.wikipedia.org/w/index.php?search=%s', d: 'Wikipedia' },
  { t: 'wiki', u: 'https://en.wikipedia.org/w/index.php?search=%s', d: 'Wikipedia' },
  { t: 'yt', u: 'https://www.youtube.com/results?search_query=%s', d: 'YouTube' },
  { t: 'gh', u: 'https://github.com/search?q=%s', d: 'GitHub' },
  { t: 'g', u: 'https://www.google.com/search?q=%s', d: 'Google' },
  { t: 'ddg', u: 'https://duckduckgo.com/?q=%s', d: 'DuckDuckGo' },
  { t: 'b', u: 'https://www.bing.com/search?q=%s', d: 'Bing' },
  { t: 'a', u: 'https://www.amazon.com/s?k=%s', d: 'Amazon' },
  { t: 'r', u: 'https://www.reddit.com/search/?q=%s', d: 'Reddit' },
  { t: 'so', u: 'https://stackoverflow.com/search?q=%s', d: 'Stack Overflow' },
  { t: 'mdn', u: 'https://developer.mozilla.org/en-US/search?q=%s', d: 'MDN Web Docs' },
  { t: 'npm', u: 'https://www.npmjs.com/search?q=%s', d: 'npm' },
  { t: 'pypi', u: 'https://pypi.org/search/?q=%s', d: 'PyPI' },
  { t: 'crates', u: 'https://crates.io/search?q=%s', d: 'crates.io' },
  { t: 'go', u: 'https://pkg.go.dev/search?q=%s', d: 'Go Packages' },
  { t: 'nuget', u: 'https://www.nuget.org/packages?q=%s', d: 'NuGet' },
  { t: 'docker', u: 'https://hub.docker.com/search?q=%s', d: 'Docker Hub' },
  { t: 'imdb', u: 'https://www.imdb.com/find/?q=%s', d: 'IMDb' },
  { t: 'maps', u: 'https://www.google.com/maps/search/%s', d: 'Google Maps' },
  { t: 'hn', u: 'https://hn.algolia.com/?q=%s', d: 'Hacker News' },
  { t: 'lobsters', u: 'https://lobste.rs/search?q=%s', d: 'Lobsters' },
  { t: 'x', u: 'https://x.com/search?q=%s', d: 'X' },
  { t: 'tw', u: 'https://twitter.com/search?q=%s', d: 'Twitter' },
  { t: 'reddit', u: 'https://www.reddit.com/search/?q=%s', d: 'Reddit' },
  { t: 'ig', u: 'https://www.instagram.com/explore/search/keyword/?q=%s', d: 'Instagram' },
  { t: 'pinterest', u: 'https://www.pinterest.com/search/pins/?q=%s', d: 'Pinterest' },
  { t: 'tiktok', u: 'https://www.tiktok.com/search?q=%s', d: 'TikTok' },
  { t: 'threads', u: 'https://www.threads.net/search?q=%s', d: 'Threads' },
  { t: 'linkedin', u: 'https://www.linkedin.com/search/results/all/?keywords=%s', d: 'LinkedIn' },
  { t: 'wa', u: 'https://www.wolframalpha.com/input?i=%s', d: 'Wolfram|Alpha' },
  { t: 'gpt', u: 'https://chatgpt.com/?q=%s', d: 'ChatGPT' },
  { t: 'gitlab', u: 'https://gitlab.com/search?search=%s', d: 'GitLab' },
  { t: 'arch', u: 'https://wiki.archlinux.org/index.php?search=%s', d: 'Arch Wiki' },
  { t: 'spotify', u: 'https://open.spotify.com/search/%s', d: 'Spotify' },
  { t: 'soundcloud', u: 'https://soundcloud.com/search?q=%s', d: 'SoundCloud' },
  { t: 'netflix', u: 'https://www.netflix.com/search?q=%s', d: 'Netflix' },
  { t: 'goodreads', u: 'https://www.goodreads.com/search?q=%s', d: 'Goodreads' },
  { t: 'dict', u: 'https://www.merriam-webster.com/dictionary/%s', d: 'Merriam-Webster' },
  { t: 'thesaurus', u: 'https://www.thesaurus.com/browse/%s', d: 'Thesaurus' },
  { t: 'translate', u: 'https://translate.google.com/?text=%s', d: 'Google Translate' },
  { t: 'news', u: 'https://news.google.com/search?q=%s', d: 'Google News' },
  { t: 'scholar', u: 'https://scholar.google.com/scholar?q=%s', d: 'Google Scholar' },
  { t: 'arxiv', u: 'https://arxiv.org/search/?query=%s&searchtype=all', d: 'arXiv' },
  { t: 'pubmed', u: 'https://pubmed.ncbi.nlm.nih.gov/?term=%s', d: 'PubMed' },
  { t: 'wayback', u: 'https://web.archive.org/web/*/%s', d: 'Wayback Machine' },
  { t: 'archive', u: 'https://archive.org/search?query=%s', d: 'Internet Archive' },
  { t: 'ebay', u: 'https://www.ebay.com/sch/i.html?_nkw=%s', d: 'eBay' },
  { t: 'etsy', u: 'https://www.etsy.com/search?q=%s', d: 'Etsy' },
  { t: 'walmart', u: 'https://www.walmart.com/search?q=%s', d: 'Walmart' },
  { t: 'flipkart', u: 'https://www.flipkart.com/search?q=%s', d: 'Flipkart' },
  { t: 'trustpilot', u: 'https://www.trustpilot.com/search?query=%s', d: 'Trustpilot' },
  { t: 'yelp', u: 'https://www.yelp.com/search?find_desc=%s', d: 'Yelp' },
  { t: 'tripadvisor', u: 'https://www.tripadvisor.com/Search?q=%s', d: 'Tripadvisor' },
  { t: 'airbnb', u: 'https://www.airbnb.com/s/%s', d: 'Airbnb' },
  { t: 'booking', u: 'https://www.booking.com/searchresults.html?ss=%s', d: 'Booking.com' },
  { t: 'britannica', u: 'https://www.britannica.com/search?query=%s', d: 'Britannica' },
  { t: 'fandom', u: 'https://www.fandom.com/search?query=%s', d: 'Fandom' },
  { t: 'medium', u: 'https://medium.com/search?q=%s', d: 'Medium' },
  { t: 'substack', u: 'https://substack.com/search/%s', d: 'Substack' },
  { t: 'devto', u: 'https://dev.to/search?q=%s', d: 'DEV Community' },
  { t: 'producthunt', u: 'https://www.producthunt.com/search?q=%s', d: 'Product Hunt' },
  { t: 'crunchbase', u: 'https://www.crunchbase.com/textsearch?q=%s', d: 'Crunchbase' },
  { t: 'lastfm', u: 'https://www.last.fm/search?q=%s', d: 'Last.fm' },
  { t: 'genius', u: 'https://genius.com/search?q=%s', d: 'Genius' },
  { t: 'caniuse', u: 'https://caniuse.com/?search=%s', d: 'Can I use' },
  { t: 'indeed', u: 'https://www.indeed.com/jobs?q=%s', d: 'Indeed' },
  { t: 'glassdoor', u: 'https://www.glassdoor.com/Search/results.htm?keyword=%s', d: 'Glassdoor' },
  { t: 'lichess', u: 'https://lichess.org/search?q=%s', d: 'Lichess' },
  { t: 'chess', u: 'https://www.chess.com/search?q=%s', d: 'Chess.com' },
  { t: 'doi', u: 'https://doi.org/%s', d: 'DOI' }
]

const BY_TRIGGER = new Map(BANGS.map((bang) => [bang.t.toLowerCase(), bang]))

export function findBang(trigger: string): Bang | undefined {
  return BY_TRIGGER.get(trigger.toLowerCase())
}
