import { DjMood } from '../../model';

// DjScreen.kt moodColor: each mood's dot.
const COLORS: Record<DjMood, string> = {
  FOCUS: '#6FC8FF',
  CHILL: '#6FE3C0',
  ENERGY: '#FF8FA9',
  ACOUSTIC: '#FFD86B',
  PARTY: '#FF5FD2',
  WORKOUT: '#FF7A3D',
  ROMANTIC: '#FF6B8B',
  MELANCHOLY: '#7C8CFF',
  HAPPY: '#FFE15C',
  SLEEP: '#8E7CFF',
  ROAD_TRIP: '#FFA24D',
  NOSTALGIC: '#D9A066',
  LATIN: '#3DDC84',
  NIGHT: '#5B6CFF',
  COFFEE: '#C49A6C',
  RAINY: '#5FB6D9',
};

export const moodColor = (mood: DjMood | undefined | null): string => (mood ? COLORS[mood] : '#FFFFFF');
