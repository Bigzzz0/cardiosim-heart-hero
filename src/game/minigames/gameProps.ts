export type Report = {
  points: number;
  stats: { label: string; value: string }[];
  /** One friendly line about what to try or remember next time. */
  note: string;
};
export type MiniGameProps = {
  running: boolean;
  /** No clock and gentler rules, for players who prefer less motion or more time. */
  relaxed: boolean;
  seed: number;
  onPoints: (points: number) => void;
  onEnd: (report: Report) => void;
};
