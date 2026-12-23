/**
 * Find Your Mood: Auden's own moods (TopPickMood in the phone's TopPicks.kt), each a YouTube Music mood category and
 * the words of the playlist shelves that suit it. The first seven are Apple's Find Your Mood; the rest are the
 * activities of Show all.
 */
export interface Mood {
  id: string;
  /** The mood category's params (FEmusic_moods_and_genres_category). */
  params: string;
  /** Words in a shelf's title that make it suit the mood twice over. */
  words: readonly string[];
  /** The tile's colour and the lighter one its emblem is drawn in. */
  colour: string;
  light: string;
}

export const MOOD_CATEGORY_BROWSE_ID = 'FEmusic_moods_and_genres_category';
export const CORE_MOODS = 7;

export const MOODS: readonly Mood[] = [
  { id: 'energy', params: 'ggMPOg1uX2lRZUZiMnNrQnJW', words: [], colour: '#1EBD38', light: '#E2F6A2' },
  { id: 'relax', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['unwind', 'peaceful', 'relaxing', 'laidback'], colour: '#31AFF3', light: '#B4E9FF' },
  { id: 'feeling_blue', params: 'ggMPOg1uX0JLQ0gySWZKZVY1', words: ['sad', 'melanchol', 'lonely'], colour: '#253AB2', light: '#6CC4FF' },
  { id: 'feel_good', params: 'ggMPOg1uXzZQbDB5eThLRTQ3', words: [], colour: '#F2A900', light: '#FFE8A0' },
  { id: 'focus', params: 'ggMPOg1uX0NvNGNhWThMYWRh', words: [], colour: '#F28400', light: '#FFD6A4' },
  { id: 'heartbreak', params: 'ggMPOg1uX0JLQ0gySWZKZVY1', words: ['heartbreak', 'breakup', 'break-up', 'broken', 'heartache'], colour: '#EA3520', light: '#FFA690' },
  { id: 'love', params: 'ggMPOg1uX0FzQ2FhZWtUY211', words: [], colour: '#F34CA0', light: '#FFB8DC' },
  { id: 'after_hours', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['deep grooves', 'electronic', 'jazz', 'r&b'], colour: '#3A1F78', light: '#C9B6FF' },
  { id: 'alone_time', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['mellow', 'acoustic', 'laidback'], colour: '#2C6E8C', light: '#A9E2F5' },
  { id: 'chill', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['chill', 'chilled'], colour: '#138A86', light: '#A6F0E6' },
  { id: 'commuting', params: 'ggMPOg1uX044Z2o5WERLckpU', words: [], colour: '#17855F', light: '#A8EFD0' },
  { id: 'eating_cooking', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['coffee', 'soul', 'jazz', 'r&b'], colour: '#D9621A', light: '#FFD3A8' },
  { id: 'evening', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['unwind', 'acoustic', 'laidback', 'jazz'], colour: '#2A3A8C', light: '#B8C6FF' },
  { id: 'fitness', params: 'ggMPOg1uX09LWkhnTjRGRUJh', words: ['gym', 'cardio', 'essentials'], colour: '#8DB014', light: '#EFFFA8' },
  { id: 'gaming', params: 'ggMPOg1uX3NmUVV4Vzl3WGQ0', words: [], colour: '#239A2A', light: '#B8FFB0' },
  { id: 'home', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['coffee shop', 'chill pop', 'laidback'], colour: '#0E8A6C', light: '#A8F2DB' },
  { id: 'morning', params: 'ggMPOg1uXzZQbDB5eThLRTQ3', words: ['happy', 'confident', 'pop'], colour: '#F08C1A', light: '#FFE2A6' },
  { id: 'motivation', params: 'ggMPOg1uX2lRZUZiMnNrQnJW', words: ['motivation', 'power', 'beast'], colour: '#C01E4A', light: '#FFB3C6' },
  { id: 'outdoors', params: 'ggMPOg1uX09LWkhnTjRGRUJh', words: ['outdoor', 'running'], colour: '#4C8A1E', light: '#D4F5A8' },
  { id: 'party', params: 'ggMPOg1uX0pmQ0s2V0JRclZs', words: [], colour: '#C2287A', light: '#FFC0E0' },
  { id: 'sleep', params: 'ggMPOg1uX1MxaFQ3Z0JMZkN4', words: [], colour: '#26266E', light: '#C2C6FF' },
  { id: 'social', params: 'ggMPOg1uX0pmQ0s2V0JRclZs', words: ['party today', 'chill party', 'throwback'], colour: '#E0507A', light: '#FFD0DE' },
  { id: 'sports', params: 'ggMPOg1uX2lRZUZiMnNrQnJW', words: ['beast', 'power', 'hip-hop'], colour: '#1C6CD0', light: '#B8D8FF' },
  { id: 'summertime', params: 'ggMPOg1uXzZQbDB5eThLRTQ3', words: ['dance', 'kicking back', 'feel-good pop'], colour: '#FF8C00', light: '#FFE6A8' },
  { id: 'holiday', params: 'ggMPOg1uXzZQbDB5eThLRTQ3', words: ['throwback', 'happy'], colour: '#C62828', light: '#FFC8C8' },
  { id: 'weekend', params: 'ggMPOg1uX0pmQ0s2V0JRclZs', words: ['party today', 'dance'], colour: '#7A3CC2', light: '#E2CCFF' },
  { id: 'wellbeing', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', words: ['mindfulness', 'meditation', 'yoga'], colour: '#36A98A', light: '#C6F7E6' },
  { id: 'work', params: 'ggMPOg1uX0NvNGNhWThMYWRh', words: ['flow', 'instrumental', 'reading'], colour: '#3E63C9', light: '#C4D2FF' },
];
