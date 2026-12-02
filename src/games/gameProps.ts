import type { ActivityCompletionMeta } from '../services/activityService';

/**
 * Shared props interface for all game/exercise/relaxing components
 * used inside ActivityPlayScreen.
 */
export interface GameProps {
  onDone: (score?: number, meta?: ActivityCompletionMeta) => void;
  onScoreUpdate: (pts: number) => void;
  onProgressMeta?: (meta: ActivityCompletionMeta) => void;
  paused: boolean;
}
