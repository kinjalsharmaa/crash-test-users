const paths = {
  play: 'M6 4l14 8-14 8z', pause: 'M7 4v16M17 4v16', stop: 'M5 5h14v14H5z', tick: 'M4 13l5 5L20 6', cross: 'M5 5l14 14M19 5L5 19',
  calm: 'M4 12h16', unsure: 'M2 14c3-7 7-7 10 0s7 7 10 0', stuck: 'M5 5l14 14M19 5L5 19',
};
export const Icon = ({ name, size = 20 }: { name: keyof typeof paths; size?: number }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'} /></svg>
);
