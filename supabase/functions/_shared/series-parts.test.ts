import { assertEquals } from './test-assert.ts'
import { inPart, parseJoinedShows, seasonSource, seriesParts } from './series-parts.ts'

const joined = parseJoinedShows([
  { tmdb_id: 30, title: 'Third', first_season: 4 },
  { tmdb_id: 20, title: 'Second', first_season: 2, was_title: true, rating: 8 },
  { tmdb_id: 40, title: 'Would take the first season', first_season: 1 },
  null,
])

Deno.test('parseJoinedShows keeps readable entries in season order', () => {
  assertEquals(JSON.stringify(joined.map((show) => show.tmdb_id)), '[20,30]')
  assertEquals(parseJoinedShows(null).length, 0)
  assertEquals(parseJoinedShows({}).length, 0)
})

Deno.test('every season number belongs to exactly one part', () => {
  const parts = seriesParts(10, joined)
  const owners = [1, 2, 3, 4, 9].map((n) => parts.filter((part) => inPart(part, n)).map((part) => part.tmdbId))
  assertEquals(JSON.stringify(owners), '[[10],[20],[20],[30],[30]]')
  assertEquals(seriesParts(10, []).every((part) => inPart(part, 99)), true)
})

Deno.test('seasonSource names the show and season TMDB has it under', () => {
  assertEquals(JSON.stringify(seasonSource(10, joined, 1)), '{"tmdbId":10,"seasonNumber":1}')
  assertEquals(JSON.stringify(seasonSource(10, joined, 3)), '{"tmdbId":20,"seasonNumber":2}')
  assertEquals(JSON.stringify(seasonSource(10, joined, 4)), '{"tmdbId":30,"seasonNumber":1}')
  assertEquals(JSON.stringify(seasonSource(10, joined, 0)), '{"tmdbId":10,"seasonNumber":0}')
})
