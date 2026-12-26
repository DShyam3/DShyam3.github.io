import { assertEquals } from './test-assert.ts'
import {
  isValidEpisodeGroupId,
  normalizeEpisodeGroup,
  pickSeasonEpisodeGroup,
  readGroupedSeasons,
  shouldProbeEpisodeGroups,
  type TmdbEpisodeGroupDetail,
  type TmdbEpisodeGroupSummary,
} from './episode-groups.ts'

Deno.test('shouldProbeEpisodeGroups only triggers for single long regular season', () => {
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 1, episode_count: 59 }]), true)
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 0, episode_count: 8 }, { season_number: 1, episode_count: 24 }]), true)
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 1, episode_count: 12 }]), false)
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 1, episode_count: 24 }, { season_number: 2, episode_count: 24 }]), false)
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 1, episode_count: 59 }], 'none'), false)
  assertEquals(shouldProbeEpisodeGroups([{ season_number: 1, episode_count: 59 }], '64e8c9d01234567890abcdef'), false)
})

Deno.test('isValidEpisodeGroupId validates 16-32 hex ids', () => {
  assertEquals(isValidEpisodeGroupId('64e8c9d01234567890abcdef'), true)
  assertEquals(isValidEpisodeGroupId('none'), false)
  assertEquals(isValidEpisodeGroupId('../evil'), false)
  assertEquals(isValidEpisodeGroupId(null), false)
})

Deno.test('pickSeasonEpisodeGroup prefers Seasons over Story Arc / DVD / Absolute', () => {
  const candidates: TmdbEpisodeGroupSummary[] = [
    { id: '111111111111111111111111', name: 'Story Arcs', episode_count: 59, group_count: 6, type: 5 },
    { id: '222222222222222222222222', name: 'Blu-ray Releases', episode_count: 59, group_count: 12, type: 6 },
    { id: '333333333333333333333333', name: 'Seasons', episode_count: 59, group_count: 3, type: 6 },
    { id: '444444444444444444444444', name: 'Crunchyroll', episode_count: 59, group_count: 3, type: 4 },
  ]
  const picked = pickSeasonEpisodeGroup(candidates, 59)
  assertEquals(picked?.id, '333333333333333333333333')
})

Deno.test('pickSeasonEpisodeGroup rejects low-coverage and arc-only groups', () => {
  const candidates: TmdbEpisodeGroupSummary[] = [
    { id: '111111111111111111111111', name: 'Story Arcs', episode_count: 64, group_count: 5, type: 5 },
    { id: '222222222222222222222222', name: 'Seasons', episode_count: 20, group_count: 2, type: 6 },
  ]
  assertEquals(pickSeasonEpisodeGroup(candidates, 64), null)
})

Deno.test('normalizeEpisodeGroup splits seasons, drops Specials/TBA, and preserves source mapping', () => {
  const detail: TmdbEpisodeGroupDetail = {
    id: '333333333333333333333333',
    name: 'Seasons',
    type: 6,
    group_count: 3,
    episode_count: 5,
    groups: [
      {
        id: 'g0',
        name: 'Specials',
        order: 0,
        episodes: [
          { name: 'Recap', air_date: '2022-01-01', episode_number: 1, season_number: 0, order: 0 },
        ],
      },
      {
        id: 'g2',
        name: 'Season 2',
        order: 2,
        episodes: [
          { name: 'S2 Ep 2', air_date: '2023-07-13', episode_number: 26, season_number: 1, order: 1, runtime: 24 },
          { name: 'S2 Ep 1', air_date: '2023-07-06', episode_number: 25, season_number: 1, order: 0, runtime: 24 },
          { name: 'TBA Ep', air_date: null, episode_number: 27, season_number: 1, order: 2 },
        ],
      },
      {
        id: 'g1',
        name: 'Season 1',
        order: 1,
        episodes: [
          { name: 'S1 Ep 1', air_date: '2020-10-03', episode_number: 1, season_number: 1, order: 0, vote_average: 8.4, vote_count: 100 },
          { name: 'Sneaky Special', air_date: '2020-10-04', episode_number: 2, season_number: 0, order: 1 },
        ],
      },
    ],
  }

  const normalized = normalizeEpisodeGroup(detail, 23)
  assertEquals(normalized?.length, 2)
  assertEquals(normalized?.[0].season_number, 1)
  assertEquals(normalized?.[0].release_date, '2020-10-03')
  assertEquals(normalized?.[0].episodes.length, 1)
  assertEquals(normalized?.[0].episodes[0].episode_number, 1)
  assertEquals(normalized?.[0].episodes[0].runtime, 23)
  assertEquals(normalized?.[0].episodes[0].source_episode_number, 1)

  assertEquals(normalized?.[1].season_number, 2)
  assertEquals(normalized?.[1].release_date, '2023-07-06')
  assertEquals(
    JSON.stringify(normalized?.[1].episodes.map((e) => [e.episode_number, e.title, e.source_episode_number])),
    JSON.stringify([
      [1, 'S2 Ep 1', 25],
      [2, 'S2 Ep 2', 26],
    ]),
  )
})

Deno.test('readGroupedSeasons never falls back for a show already split by its group', async () => {
  const failed = () => Promise.reject(new Error('TMDB 503'))
  const missing = () => Promise.resolve(null)
  const outcome = (fetchDetail: () => Promise<null>, split: boolean) =>
    readGroupedSeasons(fetchDetail, split).then((seasons) => String(seasons), () => 'throws')

  assertEquals(await outcome(failed, true), 'throws')
  assertEquals(await outcome(missing, true), 'throws')
  assertEquals(await outcome(failed, false), 'null')
  assertEquals(await outcome(missing, false), 'null')
})
